// 开发者模式：对象清单 / 属性面板 / 世界布局编辑
// 由主文件按功能块拆出：方法原样迁移，install() 挂到原型上，行为不变
const { UI } = require('./uiTheme.js');
const { TILE_W, TILE_H } = require('../engine/renderer.js');
const { GameState } = require('../engine/config.js');
const { normAngle } = require('../engine/util.js');
const { Building } = require('../entities/building.js');
const { ResourceDrop } = require('../entities/resource.js');
const { BUILDING_LIST, PROP_LIST, RESOURCE_LIST, buildingLabel, propLabel, resourceLabel, saveWorldLayout } = require('../game/devLayout.js');

class DevMode {
  // ========================================================
  // 开发者模式（营地外的荒野摆放）
  //  - 点选并拖动建筑 / 地面道具 / 资源掉落
  //  - 复制、删除、添加建筑 / 道具 / 资源
  //  - 空白处拖动画布，WASD / 方向键平移
  //  - 改动自动保存，世界生成时自动套用
  // ========================================================
  toggleDevMode() {
    if (!this.devMode && this.state !== GameState.PLAYING) return;
    if (!this.devMode && this.editMode) this.toggleCampEditor();
    this.devMode = !this.devMode;
    this.input.editMode = this.devMode || this.editMode;
    this.input.pointer.down = false;
    this._ptDown = false;
    this.devDrag = null;
    this.devPan = null;
    this.devRotDrag = false;
    this.devPalette = null;
    this.devSelected = null;
    this.devMsg = '';
    if (this.devMode) {
      this.ui.showShelterPanel = false;
      this.ui.showGarage = false;
      this.ui.showModelPanel = false;
      this.ui.confirmRestart = false;
      for (const k in this.actions) this.actions[k] = false;
      this.devResetHistory();
      this.renderer.camZoom = 0.65 * this.devZoom;
      this.devClampCamera();
      this.devAttachWheel();
      this.toast('🛠 开发者模式：拖动摆放，Ctrl+Z 撤销 / Ctrl+Y 重做', 3);
    } else {
      this.saveDevLayout();
      // 退出时恢复常规镜头
      this.renderer.camZoom = 0.65;
      this.toast('✅ 荒野摆放已保存', 2);
    }
  }

  // 滚轮缩放（浏览器）；小游戏里没有滚轮，用按钮 / 键盘即可
  devAttachWheel() {
    if (this._devWheel) return;
    this._devWheel = true;
    try {
      const cv = this.canvas;
      if (!cv || !cv.addEventListener) return;
      cv.addEventListener('wheel', (e) => {
        if (!this.devMode) return;
        e.preventDefault();
        this.devZoomStep(e.deltaY < 0 ? 1 : -1);
      }, { passive: false });
    } catch (e) { /* ignore */ }
  }

  updateDevMode(dt) {
    this.gameTime += dt;
    this.messages = this.messages.filter(m => { m.time -= dt; return m.time > 0; });
    if (this.devMsgT > 0) this.devMsgT -= dt;

    // 键盘平移镜头
    const k = this.input.keys;
    const r = this.renderer;
    const pan = 520 * dt / (r.camZoom || 0.65);
    if (k['ArrowLeft'] || k['KeyA']) r.camX -= pan;
    if (k['ArrowRight'] || k['KeyD']) r.camX += pan;
    if (k['ArrowUp'] || k['KeyW']) r.camY -= pan;
    if (k['ArrowDown'] || k['KeyS']) r.camY += pan;
    this.devClampCamera();

    // 键盘缩放：+ / - 逐档，0 回到 1×
    const zin = !!k['Equal'] || !!k['NumpadAdd'];
    const zout = !!k['Minus'] || !!k['NumpadSubtract'];
    const zreset = !!k['Digit0'] || !!k['Numpad0'];
    if (zin && !this._devZoomKey) this.devZoomStep(1);
    if (zout && !this._devZoomKey) this.devZoomStep(-1);
    if (zreset && !this._devZoomKey) { this.devSetZoom(1, true); }
    this._devZoomKey = zin || zout || zreset;
  }

  devClampCamera() {
    const r = this.renderer;
    const half = this.world.width / 2;
    const maxX = half * TILE_W;
    const maxY = half * TILE_H + 200;
    r.camX = Math.max(-maxX, Math.min(maxX, r.camX));
    r.camY = Math.max(-maxY, Math.min(maxY, r.camY));
  }

  devSay(text, dur) {
    this.devMsg = text;
    this.devMsgT = dur || 1.6;
  }

  // ---------- 镜头缩放（0.5× ~ 2×，仅开发者模式） ----------
  // 放在顶部说明条下方右侧：缩小 / 当前倍数(点击复位) / 放大
  devZoomButtons() {
    const W = this.layout.W;
    const bw = 54, gap = 8, y = 104, h = 42;
    const x0 = W - 16 - (bw * 3 + gap * 2);
    return [
      { id: 'zoomOut', label: '−', x: x0, y: y, w: bw, h: h },
      { id: 'zoomReset', label: this.devZoomLabel(), x: x0 + bw + gap, y: y, w: bw + 8, h: h },
      { id: 'zoomIn', label: '＋', x: x0 + bw * 2 + gap * 2 + 8, y: y, w: bw, h: h }
    ];
  }

  devZoomLabel() {
    const z = this.devZoom;
    const s = Math.abs(z - Math.round(z)) < 0.03 ? String(Math.round(z)) : z.toFixed(2).replace(/0$/, '');
    return s + '×';
  }

  // 设置缩放倍数（相对常规镜头 1×，最大 2×，最小 0.5×）
  devSetZoom(z, say) {
    const nz = Math.max(0.5, Math.min(2, isFinite(z) ? z : 1));
    if (Math.abs(nz - this.devZoom) < 0.001) {
      if (say) this.devSay('画面 ' + this.devZoomLabel(), 1.2);
      return;
    }
    this.devZoom = nz;
    this.renderer.camZoom = 0.65 * nz;
    this.devClampCamera();
    if (say) this.devSay('画面 ' + this.devZoomLabel(), 1.2);
  }

  // 逐档缩放：0.5 / 0.65 / 0.8 / 1 / 1.25 / 1.5 / 1.75 / 2
  devZoomStep(dir) {
    const steps = [0.5, 0.65, 0.8, 1, 1.25, 1.5, 1.75, 2];
    let best = 0, bd = 99;
    for (let i = 0; i < steps.length; i++) {
      const d = Math.abs(steps[i] - this.devZoom);
      if (d < bd) { bd = d; best = i; }
    }
    const next = best + (dir > 0 ? 1 : -1);
    if (next < 0) { this.devSay('已缩到最小 0.5×', 1.3); return; }
    if (next >= steps.length) { this.devSay('已放到最大 2×', 1.3); return; }
    this.devSetZoom(steps[next], true);
  }

  devButtons() {
    const W = this.layout.W, H = this.layout.H;
    const gap = 12, bw = (W - 32 - gap * 2) / 3, bh = 52;
    const defs = [
      { id: 'undo', label: '↶ 撤销', color: this.devCanUndo() ? '#E8D79B' : 'rgba(232,215,155,0.35)' },
      { id: 'redo', label: '↷ 重做', color: this.devCanRedo() ? '#E8D79B' : 'rgba(232,215,155,0.35)' },
      { id: 'rotate', label: '↻ 旋转15°', color: '#9AD0F5' },
      { id: 'copy', label: '⧉ 复制', color: '#9BE28F' },
      { id: 'delete', label: '🗑 删除', color: '#E8A08C' },
      { id: 'exit', label: '退出', color: '#CBB48C' },
      { id: 'addBuilding', label: '＋ 建筑', color: '#F0C976' },
      { id: 'addProp', label: '＋ 道具', color: '#F0C976' },
      { id: 'addResource', label: '＋ 资源', color: '#F0C976' }
    ];
    const out = [];
    for (let i = 0; i < defs.length; i++) {
      const col = i % 3, row = Math.floor(i / 3);
      out.push({
        id: defs[i].id, label: defs[i].label, color: defs[i].color,
        x: 16 + col * (bw + gap), y: H - 204 + row * (bh + 12), w: bw, h: bh
      });
    }
    return out;
  }

  onDevPointerDown(pt) {
    // 调色板打开时拦截其它点击
    if (this.devPalette) {
      for (const b of this.devPaletteButtons || []) {
        if (this.inRect(pt, b)) { this.onDevPalettePick(b.id); return; }
      }
      const p = this.devPaletteRect;
      if (p && (pt.x < p.x || pt.x > p.x + p.w || pt.y < p.y || pt.y > p.y + p.h)) {
        this.devPalette = null;
      }
      return;
    }
    // 旋转步进按钮：点一下选中物体就按该角度转过去
    for (const a of this.devAngleButtons()) {
      if (this.inRect(pt, a)) {
        this.devRotDeg = a.deg;
        if (this.devSelectedAngle() != null) {
          this.setDevAngle(this.devSelectedAngle() + a.deg * Math.PI / 180);
          this.saveDevLayout();
          this.devCommitHistory();
          this.devSay('旋转 ' + a.deg + '°', 1.2);
        } else {
          this.devSay('步进 ' + a.deg + '°，先点选要旋转的物体', 1.6);
        }
        return;
      }
    }
    // 朝向滑杆：可拖到任意角度
    if (this.devSelectedAngle() != null) {
      const row = this.devRotRow();
      if (this.inRect(pt, row)) {
        this.devRotDrag = true;
        this.devDrag = null;
        this.devPan = null;
        this.devDirty = true;
        this.devSetAngleFromX(pt.x);
        this.saveDevLayout();
        return;
      }
    }
    for (const b of this.devZoomButtons()) {
      if (this.inRect(pt, b)) { this.onDevButton(b.id); return; }
    }
    for (const b of this.devButtons()) {
      if (this.inRect(pt, b)) { this.onDevButton(b.id); return; }
    }
    // 朝向箭头手柄：点一下转 90°，按住可拖着调向
    if (this.devSelected && this.devSelected.kind === 'building') {
      const bs = this.devSelected.obj;
      if (this.hitFacing(this.facingHandle(bs, 'dev'), pt)) {
        this._faceDrag = { s: bs, kind: 'dev', moved: false, sx: pt.x, sy: pt.y };
        this.devDrag = null;
        this.devPan = null;
        this.devRotDrag = false;
        return;
      }
    }
    const hit = this.devPick(pt.x, pt.y);
    if (hit) {
      this.devSelected = hit;
      const w = this.renderer.screenToWorld(pt.x, pt.y);
      this.devDrag = { hit: hit, ox: hit.obj.x - w.x, oy: hit.obj.y - w.y };
      this.devPan = null;
      this.devRotDrag = false;
      this.devMsg = '';
      return;
    }
    // 空白处：拖动画布
    this.devSelected = null;
    this.devDrag = null;
    this.devRotDrag = false;
    this.devPan = { sx: pt.x, sy: pt.y, camX: this.renderer.camX, camY: this.renderer.camY };
  }

  onDevDrag(pt) {
    const r = this.renderer;
    // 拖朝向箭头：建筑 / 道具都按指针方向连续旋转到任意角度
    if (this._faceDrag && this._faceDrag.kind === 'dev') {
      const f = this._faceDrag;
      if (!f.moved) {
        if (Math.hypot(pt.x - f.sx, pt.y - f.sy) < 10) return;
        f.moved = true;
      }
      f.s.rotation = this.angleFromPoint(f.s, 'dev', pt.x, pt.y);
      this.devDirty = true;
      return;
    }
    if (this.devPan) {
      const z = r.camZoom;
      r.camX = this.devPan.camX - (pt.x - this.devPan.sx) / z;
      r.camY = this.devPan.camY - (pt.y - this.devPan.sy) / z;
      this.devClampCamera();
      return;
    }
    if (this.devRotDrag) {
      this.devSetAngleFromX(pt.x);
      this.devDirty = true;
      return;
    }
    const d = this.devDrag;
    if (!d) return;
    const w = r.screenToWorld(pt.x, pt.y);
    const nx = w.x + d.ox, ny = w.y + d.oy;
    if (this.world.inCamp(nx, ny, 0)) {
      this.devSay('营地内不能摆放，请拖到营地外', 1.2);
      return;
    }
    const p = this.world.clampToPlayArea(nx, ny);
    d.hit.obj.x = p.x;
    d.hit.obj.y = p.y;
    this.devDirty = true;
  }

  devPick(sx, sy) {
    const r = this.renderer;
    const z = r.camZoom;
    let best = null, bestD = 1e9;
    const consider = (obj, kind, zOff, rad) => {
      const p = r.worldToScreen(obj.x, obj.y, zOff);
      const dd = Math.hypot(p.x - sx, p.y - sy);
      if (dd < rad && dd < bestD) { bestD = dd; best = { obj: obj, kind: kind }; }
    };
    for (const b of this.world.buildings) {
      consider(b, 'building', 0.2, Math.max(50, (b.size || 3) * 26 * z + 20));
    }
    for (const p of this.world.props) {
      consider(p, 'prop', 0.1, Math.max(28, 24 * z * (p.s || 1) + 14));
    }
    for (const d of this.world.resourceDrops) {
      consider(d, 'drop', 0.2, Math.max(26, 22 * z + 12));
    }
    return best;
  }

  onDevButton(id) {
    if (id === 'exit') { this.toggleDevMode(); return; }
    if (id === 'undo') { this.devUndo(); return; }
    if (id === 'redo') { this.devRedo(); return; }
    if (id === 'zoomIn') { this.devZoomStep(1); return; }
    if (id === 'zoomOut') { this.devZoomStep(-1); return; }
    if (id === 'zoomReset') { this.devSetZoom(1, true); return; }
    if (id === 'rotate') { this.devRotate(); return; }
    if (id === 'copy') { this.devCopy(); return; }
    if (id === 'delete') { this.devDelete(); return; }
    if (id === 'addBuilding') { this.devPalette = 'building'; this.devPaletteButtons = null; return; }
    if (id === 'addProp') { this.devPalette = 'prop'; this.devPaletteButtons = null; return; }
    if (id === 'addResource') { this.devPalette = 'resource'; this.devPaletteButtons = null; return; }
  }

  // 选中物体旋转（道具按当前步进 15/30/45/60/90°；建筑只能 90° 步进）
  devRotate(delta) {
    const sel = this.devSelected;
    if (!sel) { this.devSay('先点选要旋转的物体', 1.6); return; }
    if (this.devSelectedAngle() == null) {
      this.devSay('资源掉落没有朝向，不用旋转', 1.6);
      return;
    }
    let ang;
    if (sel.kind === 'building') {
      // 建筑按等距投影绘制，只支持直角朝向
      const dir = (isFinite(delta) && delta < 0) ? -1 : 1;
      ang = this.setDevAngle(this.devSelectedAngle() + dir * Math.PI / 2);
    } else {
      const step = isFinite(delta) ? delta : (this.devRotDeg || 15) * Math.PI / 180;
      ang = this.setDevAngle(this.devSelectedAngle() + step);
    }
    if (ang == null) return;
    this.saveDevLayout();
    this.devCommitHistory();
    this.devSay((sel.kind === 'building' ? '建筑朝向 ' : '道具朝向 ') + Math.round(ang * 180 / Math.PI) + '°', 1.2);
  }

  // 选中物体当前朝向（建筑用 rotation，道具用 ang），不可旋转返回 null
  devSelectedAngle() {
    const sel = this.devSelected;
    if (!sel) return null;
    if (sel.kind === 'building') return normAngle(sel.obj.rotation);
    if (sel.kind === 'prop') return normAngle(sel.obj.ang);
    return null;
  }

  // 写入朝向，返回归一化后的角度（建筑吸附 90°，道具任意角度）
  setDevAngle(ang) {
    const sel = this.devSelected;
    if (!sel) return null;
    if (sel.kind === 'building') {
      const q = Math.PI / 2;
      sel.obj.rotation = normAngle(Math.round(ang / q) * q);
    } else if (sel.kind === 'prop') {
      sel.obj.ang = normAngle(ang);
    } else return null;
    return this.devSelectedAngle();
  }

  // 朝向滑杆的几何位置（选中建筑/道具时显示）
  devRotRow() {
    const W = this.layout.W, H = this.layout.H;
    const x = 16, y = H - 264, w = W - 32, h = 52;
    return { x, y, w, h, x0: x + 118, x1: x + w - 20, cy: y + h / 2 };
  }

  devSetAngleFromX(px) {
    const row = this.devRotRow();
    const t = Math.max(0, Math.min(1, (px - row.x0) / Math.max(1, row.x1 - row.x0)));
    this.setDevAngle(t * Math.PI * 2);
  }

  // 旋转步进按钮：15° / 30° / 45° / 60° / 90°
  devAngleButtons() {
    const W = this.layout.W, H = this.layout.H;
    const degs = [15, 30, 45, 60, 90];
    const gap = 8, m = 16, h = 34;
    const w = (W - m * 2 - gap * (degs.length - 1)) / degs.length;
    const y = H - 264 - h - 10;
    const out = [];
    for (let i = 0; i < degs.length; i++) {
      out.push({
        deg: degs[i], active: this.devRotDeg === degs[i],
        x: m + i * (w + gap), y: y, w: w, h: h
      });
    }
    return out;
  }

  devPaletteItems() {
    if (this.devPalette === 'building') return BUILDING_LIST;
    if (this.devPalette === 'prop') return PROP_LIST;
    if (this.devPalette === 'resource') return RESOURCE_LIST;
    return [];
  }

  devPaletteTitle() {
    return { building: '添加建筑', prop: '添加道具', resource: '添加资源' }[this.devPalette] || '';
  }

  onDevPalettePick(id) {
    if (id === 'cancel') { this.devPalette = null; return; }
    const kind = this.devPalette;
    this.devPalette = null;
    if (kind === 'building') this.devAddBuilding(id);
    else if (kind === 'prop') this.devAddProp(id);
    else if (kind === 'resource') this.devAddResource(id);
  }

  devSpawnPos(need) {
    const c = this.renderer.screenToWorld(this.layout.W / 2, this.layout.H * 0.42);
    return this.devFreeSpot(c.x, c.y, need || 2.6);
  }

  // 在目标点附近找一块空地（营地外、不压到已有物体）
  devFreeSpot(x, y, need) {
    const offsets = [
      [0, 0], [3, 3], [-3, 3], [3, -3], [-3, -3],
      [6, 0], [0, 6], [-6, 0], [0, -6],
      [8, 8], [-8, 8], [8, -8], [-8, -8],
      [12, 0], [0, 12], [-12, 0], [0, -12],
      [14, 14], [-14, 14], [14, -14], [-14, -14]
    ];
    for (const o of offsets) {
      const nx = x + o[0], ny = y + o[1];
      if (this.world.inCamp(nx, ny, 0)) continue;
      const p = this.world.clampToPlayArea(nx, ny);
      if (Math.abs(p.x - nx) > 0.001 || Math.abs(p.y - ny) > 0.001) continue;
      let ok = true;
      for (const b of this.world.buildings) {
        if (Math.hypot(b.x - p.x, b.y - p.y) < (b.size || 3) * 0.55 + need * 0.5) { ok = false; break; }
      }
      if (ok) {
        for (const pr of this.world.props) {
          if (Math.hypot(pr.x - p.x, pr.y - p.y) < 1.2) { ok = false; break; }
        }
      }
      if (ok) return p;
    }
    return this.world.clampToPlayArea(x, y);
  }

  devAddBuilding(type) {
    const spot = this.devSpawnPos(3);
    const b = new Building(spot.x, spot.y, type);
    this.world.buildings.push(b);
    this.devSelected = { obj: b, kind: 'building' };
    this.saveDevLayout();
    this.devCommitHistory();
    this.toast('已添加 ' + buildingLabel(type), 1.6);
  }

  devAddProp(kind) {
    const spot = this.devSpawnPos(1.8);
    const p = {
      x: spot.x, y: spot.y, kind: kind,
      s: 0.85 + Math.random() * 0.5,
      rot: Math.random() * Math.PI * 2,
      ang: 0
    };
    this.world.props.push(p);
    this.devSelected = { obj: p, kind: 'prop' };
    this.saveDevLayout();
    this.devCommitHistory();
    this.toast('已添加 ' + propLabel(kind), 1.6);
  }

  devAddResource(type) {
    const spot = this.devSpawnPos(1.5);
    const d = new ResourceDrop(spot.x, spot.y, type, 3);
    d.x = spot.x;
    d.y = spot.y;
    d.dev = true;                 // 标记：开发者摆放的掉落，重开后保留
    this.world.resourceDrops.push(d);
    this.devSelected = { obj: d, kind: 'drop' };
    this.saveDevLayout();
    this.devCommitHistory();
    this.toast('已添加 ' + resourceLabel(type), 1.6);
  }

  devCopy() {
    const sel = this.devSelected;
    if (!sel) { this.devSay('先点选要复制的物体', 1.6); return; }
    const o = sel.obj;
    const spot = this.devFreeSpot(o.x + 2.4, o.y + 2.4, sel.kind === 'building' ? 3 : 1.6);
    let copy = null;
    if (sel.kind === 'building') {
      copy = new Building(spot.x, spot.y, o.type);
      copy.searched = o.searched;
      copy.rotation = o.rotation || 0;
      copy.hp = o.hp;
      this.world.buildings.push(copy);
    } else if (sel.kind === 'prop') {
      copy = { x: spot.x, y: spot.y, kind: o.kind, s: o.s, rot: o.rot, ang: o.ang || 0 };
      this.world.props.push(copy);
    } else {
      copy = new ResourceDrop(spot.x, spot.y, o.type, o.amount);
      copy.x = spot.x;
      copy.y = spot.y;
      copy.dev = true;
      this.world.resourceDrops.push(copy);
    }
    this.devSelected = { obj: copy, kind: sel.kind };
    this.saveDevLayout();
    this.devCommitHistory();
    this.toast('已复制', 1.5);
  }

  devDelete() {
    const sel = this.devSelected;
    if (!sel) { this.devSay('先点选要删除的物体', 1.6); return; }
    const arr = sel.kind === 'building' ? this.world.buildings
      : (sel.kind === 'prop' ? this.world.props : this.world.resourceDrops);
    const i = arr.indexOf(sel.obj);
    if (i >= 0) arr.splice(i, 1);
    this.devSelected = null;
    this.saveDevLayout();
    this.devCommitHistory();
    this.toast('已删除', 1.5);
  }

  // 当前荒野摆放的快照数据（建筑 / 道具 / 资源掉落）
  devSnapshot() {
    return {
      buildings: this.world.buildings.map(b => ({
        type: b.type, x: Math.round(b.x * 100) / 100, y: Math.round(b.y * 100) / 100,
        searched: !!b.searched, hp: b.hp,
        rot: Math.round((b.rotation || 0) * 1000) / 1000
      })),
      // 资源节点由世界重新生成，不写进布局，避免重开后出现重复或失效的节点
      props: this.world.props.filter(p => p && !p.node).map(p => ({
        kind: p.kind, x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100,
        s: p.s, rot: p.rot, ang: Math.round((p.ang || 0) * 1000) / 1000
      })),
      resourceDrops: this.world.resourceDrops.filter(d => d && d.dev).map(d => ({
        type: d.type, x: Math.round(d.x * 100) / 100, y: Math.round(d.y * 100) / 100,
        amount: d.amount
      }))
    };
  }

  saveDevLayout() {
    return saveWorldLayout(Object.assign({ v: 2 }, this.devSnapshot()));
  }

  // ---------- 撤销 / 重做 ----------
  devResetHistory() {
    const snap = this.devSnapshot();
    this.devHistory = [{ sig: JSON.stringify(snap), snap: snap }];
    this.devHistoryIdx = 0;
    this.devDirty = false;
  }

  // 一次改动完成后调用：记录当前状态（重做分支会被丢弃）
  devCommitHistory() {
    if (!this.devMode) return;
    const snap = this.devSnapshot();
    const sig = JSON.stringify(snap);
    const top = this.devHistory[this.devHistoryIdx];
    if (top && top.sig === sig) return;
    this.devHistory = this.devHistory.slice(0, this.devHistoryIdx + 1);
    this.devHistory.push({ sig: sig, snap: snap });
    if (this.devHistory.length > 40) this.devHistory.shift();
    this.devHistoryIdx = this.devHistory.length - 1;
  }

  devCanUndo() { return this.devMode && this.devHistoryIdx > 0; }
  devCanRedo() { return this.devMode && this.devHistoryIdx >= 0 && this.devHistoryIdx < this.devHistory.length - 1; }

  devUndo() {
    if (!this.devCanUndo()) { this.devSay('没有可撤销的操作', 1.3); return; }
    this.devHistoryIdx--;
    this.devApplySnapshot(this.devHistory[this.devHistoryIdx].snap);
    this.devSay('↶ 已撤销（' + (this.devHistoryIdx + 1) + '/' + this.devHistory.length + '）', 1.4);
  }

  devRedo() {
    if (!this.devCanRedo()) { this.devSay('没有可重做的操作', 1.3); return; }
    this.devHistoryIdx++;
    this.devApplySnapshot(this.devHistory[this.devHistoryIdx].snap);
    this.devSay('↷ 已重做（' + (this.devHistoryIdx + 1) + '/' + this.devHistory.length + '）', 1.4);
  }

  // 把快照写回世界（不记录历史）
  devApplySnapshot(snap) {
    if (!snap) return;
    this.world.buildings = snap.buildings.map((b) => {
      const o = new Building(b.x, b.y, b.type);
      o.searched = !!b.searched;
      if (isFinite(b.rot)) o.rotation = b.rot;
      if (typeof b.hp === 'number' && b.hp > 0) o.hp = Math.min(b.hp, o.maxHp);
      return o;
    });
    this.world.props = snap.props.map(p => ({
      x: p.x, y: p.y, kind: p.kind, s: p.s,
      rot: p.rot, ang: p.ang || 0
    }));
    // 资源节点属于玩法资源，撤销/重做时补回渲染列表，避免节点消失
    for (const n of (this.world.resourceNodes || [])) {
      if (this.world.props.some(p => Math.hypot(p.x - n.x, p.y - n.y) < 0.6)) continue;
      this.world.props.push(n);
    }
    this.world.resourceDrops = snap.resourceDrops.map((d) => {
      const o = new ResourceDrop(d.x, d.y, d.type, d.amount);
      o.x = d.x;
      o.y = d.y;
      o.dev = true;
      return o;
    });
    this.devSelected = null;
    this.devDrag = null;
    this.devPan = null;
    this.devRotDrag = false;
    this.devDirty = false;
    this.saveDevLayout();
  }

  // ---------- 开发者模式画面 ----------
  drawDevOverlay() {
    const r = this.renderer, ctx = this.ctx;
    const W = this.layout.W, H = this.layout.H;

    // 选中高亮
    if (this.devSelected) {
      const o = this.devSelected.obj;
      const p = r.worldToScreen(o.x, o.y, 0.06);
      const z = r.camZoom;
      let rad = 26, name = '';
      if (this.devSelected.kind === 'building') {
        rad = (o.size || 3) * 30 * z + 10;
        name = buildingLabel(o.type);
      } else if (this.devSelected.kind === 'prop') {
        rad = 26 * z * (o.s || 1) + 10;
        name = propLabel(o.kind);
      } else {
        rad = 22 * z + 8;
        name = resourceLabel(o.type) + ' ×' + o.amount;
      }
      ctx.save();
      ctx.strokeStyle = '#FFD86A';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rad, rad * 0.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = UI.font(12, true, '"PingFang SC", sans-serif');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(24,16,10,0.9)';
      ctx.lineWidth = 3;
      let deg = '';
      if (this.devSelected.kind === 'building') deg = '  ↻' + Math.round(((o.rotation || 0) * 180 / Math.PI) % 360) + '°';
      else if (this.devSelected.kind === 'prop') deg = '  ↻' + Math.round(((o.ang || 0) * 180 / Math.PI) % 360) + '°';
      const label = name + '  (' + o.x.toFixed(1) + ', ' + o.y.toFixed(1) + ')' + deg;
      ctx.strokeText(label, p.x, p.y - rad * 0.7 - 12);
      ctx.fillStyle = '#FFE9A8';
      ctx.fillText(label, p.x, p.y - rad * 0.7 - 12);
      ctx.restore();

      // 朝向箭头手柄（点一下转 90°，按住可拖着调向）
      if (this.devSelected.kind === 'building') this.drawFacingHandle(o, 'dev');
    }

    // 顶部说明
    this.chip(16, 16, W - 32, 76, 'rgba(44,28,16,0.92)', 'rgba(78,143,184,0.9)', 2, 14);
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(19, true, '"PingFang SC", sans-serif');
    ctx.fillStyle = '#BFE2F5';
    ctx.fillText('🛠 开发者模式', 34, 44);
    ctx.font = UI.font(12, false, '"PingFang SC", sans-serif');
    ctx.fillStyle = 'rgba(222,238,248,0.82)';
    ctx.fillText('拖动摆放 · 建筑上的 ↻ 箭头调朝向 · 步进/滑杆调角度 · Ctrl+Z 撤销', 34, 70);
    ctx.restore();

    // 缩放按钮：缩小 / 当前倍数（点击回 1×）/ 放大
    ctx.save();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(12, true, '"PingFang SC", sans-serif');
    ctx.fillStyle = 'rgba(222,238,248,0.75)';
    ctx.fillText('🔍 画面缩放（滚轮 / + - / 0 复位）', W - 18, 96);
    for (const b of this.devZoomButtons()) {
      const isLabel = b.id === 'zoomReset';
      r.roundRect(b.x, b.y, b.w, b.h, 10,
        isLabel ? 'rgba(154,208,245,0.92)' : 'rgba(44,28,16,0.9)',
        isLabel ? '#EAF6FF' : 'rgba(154,208,245,0.6)', 1.4);
      ctx.textAlign = 'center';
      ctx.font = UI.font((isLabel ? 16 : 22), true, '"PingFang SC", sans-serif');
      ctx.fillStyle = isLabel ? '#20303C' : '#CFE8FA';
      ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2);
    }
    ctx.restore();

    // 旋转步进按钮：15° / 30° / 45° / 60° / 90°
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(14, true, '"PingFang SC", sans-serif');
    for (const a of this.devAngleButtons()) {
      const on = a.active;
      r.roundRect(a.x, a.y, a.w, a.h, 10,
        on ? 'rgba(154,208,245,0.92)' : 'rgba(44,28,16,0.86)',
        on ? '#EAF6FF' : 'rgba(154,208,245,0.45)', 1.4);
      ctx.fillStyle = on ? '#20303C' : '#CFE8FA';
      ctx.fillText(a.deg + '°', a.x + a.w / 2, a.y + a.h / 2);
    }
    ctx.restore();

    // 朝向滑杆：选中建筑 / 道具时出现，可拖到任意角度
    const selAng = this.devSelectedAngle();
    if (selAng != null) {
      const row = this.devRotRow();
      r.roundRect(row.x, row.y, row.w, row.h, 14, 'rgba(44,28,16,0.9)', 'rgba(154,208,245,0.8)', 1.6);
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = UI.font(11, true, '"PingFang SC", sans-serif');
      ctx.fillStyle = '#9FC6DC';
      ctx.fillText('↻ 朝向', row.x + 16, row.cy - 9);
      ctx.font = UI.font(17, true, '"PingFang SC", sans-serif');
      ctx.fillStyle = '#EAF6FF';
      ctx.fillText(Math.round(selAng * 180 / Math.PI) + '°', row.x + 16, row.cy + 10);

      // 轨道 + 进度（轨道加宽，拖动更细）
      const tx0 = row.x0, tx1 = row.x1;
      r.roundRect(tx0, row.cy - 5, tx1 - tx0, 10, 5, 'rgba(255,240,210,0.16)');
      r.roundRect(tx0, row.cy - 5, (tx1 - tx0) * (selAng / (Math.PI * 2)), 10, 5, '#9AD0F5');

      // 0 / 90 / 180 / 270 刻度
      ctx.strokeStyle = 'rgba(234,246,255,0.45)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 4; i++) {
        const gx = tx0 + (tx1 - tx0) * i / 4;
        ctx.beginPath();
        ctx.moveTo(gx, row.cy - 9);
        ctx.lineTo(gx, row.cy + 9);
        ctx.stroke();
      }

      // 滑块
      const kx = tx0 + (tx1 - tx0) * (selAng / (Math.PI * 2));
      ctx.beginPath();
      ctx.arc(kx, row.cy, 14, 0, Math.PI * 2);
      ctx.fillStyle = '#EAF6FF';
      ctx.fill();
      ctx.strokeStyle = '#5E93B8';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }

    // 底部按钮
    for (const b of this.devButtons()) {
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

    if (this.devMsgT > 0 && this.devMsg) this.drawBottomTip(this.devMsg, this.layout.H - 360);
    this.drawMessages();
    if (this.devPalette) this.drawDevPalette();
  }

  drawDevPalette() {
    const r = this.renderer, ctx = this.ctx;
    const W = this.layout.W, H = this.layout.H;
    const items = this.devPaletteItems();
    ctx.save();
    ctx.fillStyle = 'rgba(12,8,4,0.62)';
    ctx.fillRect(0, 0, W, H);

    const pw = W - 72, px = 36;
    const rows = Math.ceil(items.length / 3);
    const ph = Math.min(H - 180, 150 + rows * 72);
    const py = (H - ph) / 2;
    this.devPaletteRect = { x: px, y: py, w: pw, h: ph };

    r.roundRect(px, py, pw, ph, 22, '#F6EBD4', '#8A6A44', 3);
    r.roundRect(px, py, pw, 62, 22, '#3B2A1C');
    ctx.fillStyle = '#3B2A1C';
    ctx.fillRect(px, py + 42, pw, 20);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(20, true, '"PingFang SC", sans-serif');
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText(this.devPaletteTitle(), px + pw / 2, py + 31);

    const cols = 3, gap = 10;
    const iw = (pw - 48 - gap * (cols - 1)) / cols, ih = 56;
    this.devPaletteButtons = [];
    for (let i = 0; i < items.length; i++) {
      const col = i % cols, row = Math.floor(i / cols);
      const x = px + 24 + col * (iw + gap);
      const y = py + 82 + row * 66;
      r.roundRect(x, y, iw, ih, 12, 'rgba(232,178,60,0.16)', 'rgba(138,106,68,0.55)', 1.6);
      ctx.font = UI.font(14, true, '"PingFang SC", sans-serif');
      ctx.fillStyle = '#4A3620';
      ctx.fillText(items[i].label, x + iw / 2, y + ih / 2);
      this.devPaletteButtons.push({ id: items[i].id, x: x, y: y, w: iw, h: ih });
    }

    const bw = 200, bh = 52;
    const bx = px + (pw - bw) / 2, by = py + ph - 72;
    r.roundRect(bx, by, bw, bh, 16, '#E6D3B0', '#8A6A44', 2);
    ctx.fillStyle = '#4A3620';
    ctx.font = UI.font(17, true, '"PingFang SC", sans-serif');
    ctx.fillText('取消', bx + bw / 2, by + bh / 2);
    this.devPaletteButtons.push({ id: 'cancel', x: bx, y: by, w: bw, h: bh });
    ctx.restore();
  }

  updateCamera(dt) {
    const ex = this.world.excavator;
    if (!ex) return;
    const r = this.renderer;
    const tx = (ex.x - ex.y) * (TILE_W / 2);
    const ty = (ex.x + ex.y) * (TILE_H / 2) - this.layout.H * 0.07;
    const k = Math.min(1, dt * 6);
    r.camX += (tx - r.camX) * k;
    r.camY += (ty - r.camY) * k;
  }

  // ========================================================

}

module.exports = { install(Target) {
  const src = DevMode.prototype;
  const keys = Object.getOwnPropertyNames(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'constructor') Target.prototype[k] = src[k];
  }
} };
