// 营地布局编辑器：选点 / 摆放 / 旋转 / 网格与手柄绘制
// 由主文件按功能块拆出：方法原样迁移，install() 挂到原型上，行为不变
const { UI } = require('./uiTheme.js');
const { TILE_W, TILE_H } = require('../engine/renderer.js');
const { GameState } = require('../engine/config.js');
const { defaultOf, validatePlacement, saveLayoutList } = require('../game/campLayout.js');
const { normAngle } = require('../engine/util.js');

class CampEditor {
  // 把选中的建筑放到指定屏幕位置（点按放置）
  placeSelected(pt) {
    let s = null;
    for (const o of this.world.campStructures) {
      if (o.id === this.editSel) { s = o; break; }
    }
    if (!s) return;
    const uv = this.pointerUV(pt.x, pt.y);
    const u = Math.round(uv.u / 0.5) * 0.5;
    const v = Math.round(uv.v / 0.5) * 0.5;
    const reason = validatePlacement(s.id, u, v, this.layoutList());
    if (reason) {
      this._editMsg = reason;
      this._editMsgT = 1.4;
      return;
    }
    this.world.moveStructure(s, u, v);
    this._editMsg = '';
  }

  // 底部建筑选择栏：建筑变多后自动换行，窄屏缩小卡片
  cardBarRect() {
    const W = this.layout.W, H = this.layout.H;
    const n = this.world.campStructures.length;
    const w = W < 460 ? 54 : 64, h = W < 460 ? 72 : 84, gap = 4;
    const perRow = Math.max(1, Math.floor((W - 24) / (w + gap)));
    const rows = Math.ceil(n / perRow);
    const totalH = rows * h + (rows - 1) * gap;
    return { w: w, h: h, gap: gap, perRow: perRow, rows: rows, totalH: totalH, top: H - 104 - totalH };
  }

  // 建筑选择卡片的屏幕位置
  editorCards() {
    const W = this.layout.W;
    const bar = this.cardBarRect();
    const n = this.world.campStructures.length;
    return this.world.campStructures.map((s, i) => {
      const row = Math.floor(i / bar.perRow);
      const col = i % bar.perRow;
      const rowN = Math.min(bar.perRow, n - row * bar.perRow);
      const rowW = rowN * bar.w + (rowN - 1) * bar.gap;
      const x0 = (W - rowW) / 2;
      return {
        id: s.id, s: s,
        x: x0 + col * (bar.w + bar.gap),
        y: bar.top + row * (bar.h + bar.gap),
        w: bar.w, h: bar.h
      };
    });
  }

  onPointerDrag(pt) {
    if (this.devMode) { this.onDevDrag(pt); return; }
    // 拖朝向箭头：营地建筑跟手转任意角度（不吸附），荒野建筑仍按 90° 吸附
    if (this._faceDrag) {
      const f = this._faceDrag;
      if (!f.moved) {
        if (Math.hypot(pt.x - f.sx, pt.y - f.sy) < 10) return;
        f.moved = true;
      }
      if (f.kind === 'camp') {
        f.s.rot = normAngle(this.angleFromPoint(f.s, 'camp', pt.x, pt.y));
      } else {
        f.s.rotation = this.snapQuarter(this.angleFromPoint(f.s, 'dev', pt.x, pt.y));
      }
      return;
    }
    const d = this._editDrag;
    if (!d) return;
    const uv = this.pointerUV(pt.x, pt.y);
    const snap = 0.5;
    const u = Math.round((uv.u + d.du) / snap) * snap;
    const v = Math.round((uv.v + d.dv) / snap) * snap;
    if (u === d.s.u && v === d.s.v) return;
    const reason = validatePlacement(d.s.id, u, v, this.layoutList());
    if (reason) {
      this._editMsg = reason;
      this._editMsgT = 1.1;
      return;
    }
    this.world.moveStructure(d.s, u, v);
    this._editMsg = '';
  }

  // 校验用的建筑清单（带尺寸和中文名）
  layoutList() {
    return this.world.campStructures.map((o) => {
      const def = defaultOf(o.id);
      return {
        id: o.id, u: o.u, v: o.v,
        w: def ? def.w : 2.2, d: def ? def.d : 1.7,
        name: def ? def.name : o.id
      };
    });
  }

  structureAt(sx, sy) {
    const r = this.renderer;
    const rad = 64 * (r.camZoom / 0.82);
    let best = null, bestD = 1e9;
    for (const s of this.world.campStructures) {
      const p = r.worldToScreen(s.x, s.y, 0.7);
      const d = Math.hypot(p.x - sx, p.y - sy);
      if (d < rad && d < bestD) { best = s; bestD = d; }
    }
    return best;
  }

  pointerUV(sx, sy) {
    const c = this.world.camp;
    const w = this.renderer.screenToWorld(sx, sy);
    return { u: (w.x - c.x) + (w.y - c.y), v: (w.x - c.x) - (w.y - c.y) };
  }

  campStructureById(id) {
    for (const s of this.world.campStructures) {
      if (s.id === id) return s;
    }
    return null;
  }

  // ========================================================
  // 朝向箭头手柄：建筑选中的时候围着它画一个朝向箭头，
  // 点箭头按步进角转一步，按住箭头拖动可以任意角度调向。
  // ========================================================
  // 正面在局部坐标的基准角：营地建筑的门画在 +y 面，荒野建筑多在 +x 面
  facingBase(kind) { return kind === 'camp' ? Math.PI / 2 : 0; }

  // 朝向角 → 世界方向单位向量
  facingWorld(a, kind) {
    if (kind === 'camp') return { x: -Math.sin(a), y: Math.cos(a) };
    return { x: Math.cos(a), y: Math.sin(a) };
  }

  // 手柄几何：中心、半径、屏幕方向、箭头尖位置
  facingHandle(s, kind) {
    const r = this.renderer, z = r.camZoom;
    const c = r.worldToScreen(s.x, s.y, 0);
    let half;
    if (kind === 'camp') {
      const def = defaultOf(s.id);
      half = (def ? def.w : 2.2) * 0.5;
    } else {
      half = (s.size || 3) * 0.5;
    }
    const rad = Math.max(48, half * 60 * z + 34);
    const a = isFinite(s.ang) ? s.ang : (isFinite(s.rot) ? s.rot : (s.rotation || 0));
    const fw = this.facingWorld(a, kind);
    const dxs = (fw.x - fw.y) * 48 * z, dys = (fw.x + fw.y) * 24 * z;
    const dl = Math.hypot(dxs, dys) || 1;
    const ux = dxs / dl, uy = dys / dl;
    return {
      cx: c.x, cy: c.y, rad: rad, ux: ux, uy: uy,
      tipX: c.x + ux * rad, tipY: c.y + uy * rad
    };
  }

  // 手柄命中：箭头尖的手柄圆点，或箭头杆
  hitFacing(h, pt) {
    if (Math.hypot(pt.x - h.tipX, pt.y - h.tipY) < 30) return true;
    const ax = pt.x - h.cx, ay = pt.y - h.cy;
    const t = Math.max(0, Math.min(1, (ax * h.ux + ay * h.uy) / h.rad));
    const px = h.cx + h.ux * h.rad * t;
    const py = h.cy + h.uy * h.rad * t;
    return Math.hypot(pt.x - px, pt.y - py) < 14;
  }

  // 屏幕点 → 建筑朝向（扣掉正面基准角，未吸附）
  angleFromPoint(s, kind, px, py) {
    const r = this.renderer, z = r.camZoom;
    const c = r.worldToScreen(s.x, s.y, 0);
    const dxs = px - c.x, dys = py - c.y;
    const wx = (dxs / (48 * z) + dys / (24 * z)) / 2;
    const wy = (dys / (24 * z) - dxs / (48 * z)) / 2;
    return normAngle(Math.atan2(wy, wx) - this.facingBase(kind));
  }

  // 建筑只有 90° 朝向，拖到哪就吸到最近的象限
  snapQuarter(ang) {
    const q = Math.PI / 2;
    return normAngle(Math.round(ang / q) * q);
  }

  drawFacingHandle(s, kind) {
    const ctx = this.ctx;
    const h = this.facingHandle(s, kind);
    ctx.save();
    // 地面的朝向环（等距椭圆）
    ctx.strokeStyle = 'rgba(154,208,245,0.55)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.ellipse(h.cx, h.cy, h.rad, h.rad * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 箭头杆：先描一道深色底，保证在沙地/屋顶上都看得清
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(24,16,8,0.78)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(h.cx + h.ux * h.rad * 0.3, h.cy + h.uy * h.rad * 0.3);
    ctx.lineTo(h.cx + h.ux * (h.rad - 15), h.cy + h.uy * (h.rad - 15));
    ctx.stroke();
    ctx.strokeStyle = '#FFD24A';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(h.cx + h.ux * h.rad * 0.3, h.cy + h.uy * h.rad * 0.3);
    ctx.lineTo(h.cx + h.ux * (h.rad - 15), h.cy + h.uy * (h.rad - 15));
    ctx.stroke();

    // 箭头尖
    const tx = h.tipX, ty = h.tipY;
    const nx = -h.uy, ny = h.ux;
    const tri = (grow, fill) => {
      ctx.beginPath();
      ctx.moveTo(tx + h.ux * (8 + grow), ty + h.uy * (8 + grow));
      ctx.lineTo(tx - h.ux * (7 + grow) + nx * (10 + grow), ty - h.uy * (7 + grow) + ny * (10 + grow));
      ctx.lineTo(tx - h.ux * (7 + grow) - nx * (10 + grow), ty - h.uy * (7 + grow) - ny * (10 + grow));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };
    tri(3, 'rgba(24,16,8,0.8)');
    tri(0, '#FFD24A');

    // 手柄圆点（点一下按步进转，按住可拖着转向任意角度）
    ctx.beginPath();
    ctx.arc(tx, ty, 16, 0, Math.PI * 2);
    ctx.fillStyle = '#FFD24A';
    ctx.fill();
    ctx.strokeStyle = '#5A4318';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = '#3A2A12';
    ctx.font = UI.font(16, true, '"PingFang SC", sans-serif');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('↻', tx, ty + 1);
    ctx.restore();
  }

  // 旋转步进：15/30/45/60/90°，选中建筑后点一下按该角度转一步
  campAngleButtons() {
    const W = this.layout.W;
    const degs = [15, 30, 45, 60, 90];
    const gap = 8, h = 36;
    const w = Math.min(78, Math.floor((W - 32 - gap * (degs.length - 1)) / degs.length));
    const x0 = (W - (w * degs.length + gap * (degs.length - 1))) / 2;
    const y = Math.max(104, this.cardBarRect().top - 46);
    return degs.map((d, i) => ({ deg: d, x: x0 + i * (w + gap), y: y, w: w, h: h }));
  }

  editorButtons() {
    const W = this.layout.W, H = this.layout.H;
    const bw = 142, bh = 52, gap = 10;
    const defs = [
      { id: 'rotate', label: '旋转 ' + (this.campRotDeg || 90) + '°', color: '#9CC7FF' },
      { id: 'save', label: '保存布局', color: '#9BE28F' },
      { id: 'reset', label: '恢复默认', color: '#F0C976' },
      { id: 'exit', label: '放弃退出', color: '#E8A08C' }
    ];
    let x = (W - (bw * defs.length + gap * (defs.length - 1))) / 2;
    const y = H - 92;
    return defs.map((d) => {
      const b = { id: d.id, label: d.label, color: d.color, x: x, y: y, w: bw, h: bh };
      x += bw + gap;
      return b;
    });
  }

  onEditorButton(id) {
    if (id === 'rotate') {
      this.rotateSelected();
      return;
    }
    if (id === 'save') {
      saveLayoutList(this.world.campStructures.map(s => ({ id: s.id, u: s.u, v: s.v, rot: s.rot || 0 })));
      this._editBackup = null;
      this.toggleCampEditor();
      this.toast('✅ 营地布局已保存', 2);
      return;
    }
    if (id === 'reset') {
      for (const s of this.world.campStructures) {
        const def = defaultOf(s.id);
        if (def) {
          this.world.moveStructure(s, def.u, def.v);
          s.rot = 0;
        }
      }
      this._editMsg = '已恢复默认布局，点「保存布局」才会持久保存';
      this._editMsgT = 2.4;
      return;
    }
    // 放弃：还原进入编辑前的摆放
    if (this._editBackup) {
      for (const s of this.world.campStructures) {
        for (const o of this._editBackup) {
          if (o.id === s.id) {
            this.world.moveStructure(s, o.u, o.v);
            s.rot = o.rot || 0;
            break;
          }
        }
      }
    }
    this._editBackup = null;
    this.toggleCampEditor();
  }

  // 旋转当前选中的建筑（按当前步进角，默认 90°）
  rotateSelected() {
    if (!this.editSel) {
      this._editMsg = '先在下方选中一栋建筑';
      this._editMsgT = 1.5;
      return;
    }
    let s = null;
    for (const o of this.world.campStructures) {
      if (o.id === this.editSel) { s = o; break; }
    }
    if (s) {
      const deg = this.campRotDeg || 90;
      this.world.rotateStructure(s, deg * Math.PI / 180);
      this._editMsg = '';
    }
  }

  toggleCampEditor() {
    if (this.devMode) return;
    if (!this.editMode && this.state !== GameState.PLAYING) return;
    this.editMode = !this.editMode;
    this.input.editMode = this.editMode;
    this.input.pointer.down = false;
    this._editDrag = null;
    this.editSel = null;
    this._editMsg = '';

    if (this.editMode) {
      this.ui.showShelterPanel = false;
      this.ui.showGarage = false;
      this.ui.showModelPanel = false;
      for (const k in this.actions) this.actions[k] = false;
      this._editBackup = this.world.campStructures.map(s => ({ id: s.id, u: s.u, v: s.v, rot: s.rot || 0 }));
      this._editClock = this.clock;
      // 固定白天光照，镜头对准营地中心，整块营地都能看清
      this.renderer.setClock(0.42);
      const c = this.world.camp;
      const midU = (c.uMin + c.uMax) / 2;
      const cx = c.x + midU / 2, cy = c.y + midU / 2;
      this.renderer.camX = (cx - cy) * (TILE_W / 2);
      this.renderer.camY = (cx + cy) * (TILE_H / 2) - this.layout.H * 0.06;
      this.toast('🏗 布局编辑：拖动建筑，改完点「保存布局」', 2.4);
    } else {
      this.renderer.setClock(this.clock);
      this._editBackup = null;
    }
  }

  updateEditMode(dt) {
    if (this._editMsgT > 0) this._editMsgT -= dt;
    if (this._editMsgT <= 0 && this._editMsg) this._editMsg = '';
  }

  drawCampEditor() {
    const r = this.renderer, ctx = this.ctx;
    const L = this.layout, W = L.W, H = L.H;
    const c = this.world.camp;
    if (!c) return;

    ctx.save();
    const P = (u, v, z) => r.worldToScreen(c.x + (u + v) / 2, c.y + (u - v) / 2, z || 0);
    const quad = (u1, v1, u2, v2, fill, stroke, lw) => {
      const a = P(u1, v1), b = P(u1, v2), d = P(u2, v2), e = P(u2, v1);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      ctx.lineTo(d.x, d.y); ctx.lineTo(e.x, e.y);
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1.5; ctx.stroke(); }
    };

    ctx.save();
    // 等距网格：1 格 = 1 个世界单位，方便对齐
    ctx.strokeStyle = 'rgba(255,222,160,0.16)';
    ctx.lineWidth = 1;
    for (let u = Math.ceil(c.uMin); u <= c.uMax; u++) {
      const a = P(u, -c.V), b = P(u, c.V);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    for (let v = -Math.floor(c.V); v <= c.V; v++) {
      const a = P(c.uMin, v), b = P(c.uMax, v);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    // 必须留空的区域：主街 + 避难所前广场
    quad(3.0, -1.5, c.uMax, 1.5, 'rgba(255,214,120,0.10)', null);
    quad(-1.4, -4.6, 5.4, 4.6, 'rgba(255,214,120,0.08)', null);

    // 每座建筑的可拖动范围
    for (const s of this.world.campStructures) {
      const pad = 1.5;
      const drag = this._editDrag && this._editDrag.s === s;
      const sel = this.editSel === s.id;
      quad(s.u - pad, s.v - pad, s.u + pad, s.v + pad,
        drag ? 'rgba(255,226,150,0.30)' : (sel ? 'rgba(255,226,150,0.22)' : 'rgba(255,214,120,0.12)'),
        drag ? 'rgba(255,236,170,0.95)' : (sel ? 'rgba(255,226,150,0.92)' : 'rgba(232,178,60,0.72)'),
        drag || sel ? 2.6 : 1.6);

      const def = defaultOf(s.id);
      const lp = r.worldToScreen(s.x, s.y, 2.4);
      ctx.font = UI.font(13, true, '"PingFang SC", sans-serif');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(24,16,10,0.88)';
      ctx.lineWidth = 4;
      const label = (def ? def.name : s.id) + '  ' + s.u.toFixed(1) + ',' + s.v.toFixed(1);
      ctx.strokeText(label, lp.x, lp.y);
      ctx.fillStyle = drag ? '#FFF0B8' : '#F3DFAE';
      ctx.fillText(label, lp.x, lp.y);
    }
    ctx.restore();

    // 选中建筑的朝向箭头手柄（点一下按步进转，按住可拖着调向任意角度）
    const handleS = this.editSel ? this.campStructureById(this.editSel) : null;
    if (handleS) this.drawFacingHandle(handleS, 'camp');

    // 顶部标题
    ctx.save();
    this.chip(16, 16, W - 32, 76, 'rgba(44,28,16,0.92)', 'rgba(232,178,60,0.75)', 2, 14);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(19, true, '"PingFang SC", sans-serif');
    ctx.fillStyle = '#F6E3B4';
    ctx.fillText('🏗 营地布局编辑', 34, 44);
    ctx.font = UI.font(12, false, '"PingFang SC", sans-serif');
    ctx.fillStyle = 'rgba(243,223,174,0.82)';
    ctx.fillText('拖动建筑移位 · 拖 ↻ 箭头可任意角度调向 · 点箭头按步进转 · 改完点保存', 34, 70);
    const selS = this.editSel ? this.world.campStructures.find(o => o.id === this.editSel) : null;
    if (selS) {
      const def = defaultOf(selS.id);
      ctx.textAlign = 'right';
      ctx.font = UI.font(13, true, '"PingFang SC", sans-serif');
      ctx.fillStyle = '#FFE7A8';
      ctx.fillText('已选：' + (def ? def.name : selS.id) + '  ' + selS.u.toFixed(1) + ',' + selS.v.toFixed(1), W - 34, 48);
    }
    if (this._editMsg) {
      ctx.font = UI.font(13, true, '"PingFang SC", sans-serif');
      ctx.textAlign = 'right';
      ctx.fillStyle = '#FFB99B';
      ctx.fillText(this._editMsg, W - 34, 70);
    }
    ctx.restore();

    // 旋转步进 chips（选中建筑时点一下按该角度转一步）
    const hasSel = !!this.editSel;
    for (const b of this.campAngleButtons()) {
      const on = (this.campRotDeg || 90) === b.deg;
      this.chip(b.x, b.y, b.w, b.h,
        on ? 'rgba(122,84,32,0.96)' : 'rgba(40,26,15,0.9)',
        on ? 'rgba(255,214,120,0.95)' : 'rgba(214,176,110,0.45)',
        on ? 2.2 : 1.2, 10);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = UI.font(14, true, '"PingFang SC", sans-serif');
      ctx.fillStyle = on ? '#FFF3C8' : (hasSel ? '#EFDCB4' : 'rgba(228,206,170,0.5)');
      ctx.fillText('↻' + b.deg + '°', b.x + b.w / 2, b.y + b.h / 2);
    }

    // 建筑选择栏（点选后可点地面放置）
    for (const c of this.editorCards()) {
      const sel = this.editSel === c.id;
      const def = defaultOf(c.id);
      const built = this.world.structureBuilt(c.s);
      this.chip(c.x, c.y, c.w, c.h,
        sel ? 'rgba(122,84,32,0.96)' : 'rgba(40,26,15,0.9)',
        sel ? 'rgba(255,214,120,0.95)' : 'rgba(214,176,110,0.45)',
        sel ? 2.2 : 1.2, 10);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = UI.font(13, true, '"PingFang SC", sans-serif');
      ctx.fillStyle = sel ? '#FFF3C8' : '#EFDCB4';
      ctx.fillText(def ? def.name : c.id, c.x + c.w / 2, c.y + 22);
      ctx.font = UI.font(10, false, '"PingFang SC", sans-serif');
      ctx.fillStyle = built ? 'rgba(150,220,140,0.9)' : 'rgba(214,180,132,0.75)';
      ctx.fillText(built ? '已建成' : '待建', c.x + c.w / 2, c.y + 42);
      ctx.fillStyle = 'rgba(228,206,170,0.5)';
      const deg = Math.round(((c.s.rot || 0) * 180 / Math.PI)) % 360;
      ctx.fillText(c.s.u.toFixed(0) + ',' + c.s.v.toFixed(0) + (deg ? ' ↻' + deg : ''),
        c.x + c.w / 2, c.y + 62);
    }

    // 底部按钮
    for (const b of this.editorButtons()) {
      const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
      g.addColorStop(0, 'rgba(74,52,30,0.96)');
      g.addColorStop(1, 'rgba(36,23,13,0.96)');
      r.roundRect(b.x, b.y, b.w, b.h, 14, g, b.color, 2);
      ctx.font = UI.font(17, true, '"PingFang SC", sans-serif');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = b.color;
      ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2);
    }
    ctx.restore();
  }

}

module.exports = { install(Target) {
  const src = CampEditor.prototype;
  const keys = Object.getOwnPropertyNames(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'constructor') Target.prototype[k] = src[k];
  }
} };
