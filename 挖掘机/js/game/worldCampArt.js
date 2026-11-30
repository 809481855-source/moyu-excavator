// 营地/山体/栅栏/营地设施的美术绘制与精灵烘焙
// 由主文件按功能块拆出：方法原样迁移，install() 挂到原型上，行为不变
const { UI } = require('../ui/uiTheme.js');
const { TILE_W, TILE_H } = require('../engine/renderer.js');

class WorldCampArt {
  // ============================================================
  // 避难所背后：四层山脊（前低后高），不再是垂直的“一堵墙”
  //  - 最近一层是营地后墙外的岩坡，再往后逐层抬升
  //  - 每层顶脊用正弦叠加做自然起伏，近层带树线
  // ============================================================
  buildMountains() {
    const layers = [
      { u: -5.2,  depth: 2.4, base: 1.00, amp: 0.46,
        near: '#A8906E', far: '#6E5B41', top: '#CBB38C', trees: 8 },
      { u: -10.2, depth: 3.2, base: 2.85, amp: 1.00,
        near: '#97805F', far: '#5E4F3A', top: '#B69E7C', trees: 6 },
      { u: -16.4, depth: 4.8, base: 5.10, amp: 1.55,
        near: '#8C8068', far: '#574E3F', top: '#AA9D83', trees: 3 },
      { u: -24.5, depth: 6.6, base: 7.90, amp: 2.15,
        near: '#8C93A0', far: '#59616D', top: '#C3CCD8', trees: 0 }
    ];
    let seed = 90731;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

    // 山脊横向跨度覆盖整张放大后的地图（含视口余量）
    const vSpan = this.width * 1.15;
    const vStep = this.width > 100 ? 1.7 : 1.35;

    for (const L of layers) {
      L.phase = rnd() * 6.283;
      L.phase2 = rnd() * 6.283;
      L.pts = [];
      for (let v = -vSpan; v <= vSpan; v += vStep) {
        L.pts.push({ v: v, h: this.ridgeH(L, v) });
      }
      L.treeList = [];
      for (let i = 0; i < L.trees * 7 * this.scale; i++) {
        const v = -vSpan * 0.62 + rnd() * vSpan * 1.24;
        // 树根落在山脊线上，稍微往前一点，避免悬空
        const u = L.u - L.depth + rnd() * 0.55;
        L.treeList.push({
          x: (u + v) / 2, y: (u - v) / 2,
          z0: this.ridgeH(L, v) - 0.18,
          h: 0.9 + rnd() * 1.5,
          tone: rnd()
        });
      }
    }
    this.ridges = layers;

    // 山脚的大块岩体：让「山」读起来是岩石而不是沙丘
    this.crags = [];
    let cs = 24107;
    const crnd = () => { cs = (cs * 16807) % 2147483647; return cs / 2147483647; };
    const cragSpan = 14 * this.scale;
    for (let v = -cragSpan; v <= cragSpan; v += 4.2) {
      const u = -6.6 - crnd() * 1.4;
      const jv = v + (crnd() - 0.5) * 2.2;
      this.crags.push({
        x: (u + jv) / 2, y: (u - jv) / 2,
        r: 0.85 + crnd() * 0.75,
        h: 1.1 + crnd() * 1.5,
        tone: crnd()
      });
    }
  }

  // 山脊高度（v 是屏幕横向坐标）：宽峰 + 碎岩起伏，避免像一堵平滑的墙
  ridgeH(L, v) {
    const peak = Math.abs(Math.sin(v * 0.105 + L.phase));
    return L.base + L.amp * (
      0.55 * Math.pow(peak, 0.75) - 0.22 +
      0.22 * Math.sin(v * 0.47 + L.phase2) +
      0.10 * Math.sin(v * 1.9 + L.phase * 0.7)
    );
  }

  // 多层山脊：由远到近绘制，近层压住远层山脚，形成自然山势
  renderMountains(r) {
    const ctx = r.ctx;
    const W = r.width;

    for (let li = this.ridges.length - 1; li >= 0; li--) {
      const L = this.ridges[li];
      const topU = L.u - L.depth;
      const botU = li === 0 ? L.u : L.u + L.depth * 1.12;

      // ---- 坡面 ----
      for (let i = 0; i < L.pts.length - 1; i++) {
        const a = L.pts[i], b = L.pts[i + 1];
        const paT = r.worldToScreen((topU + a.v) / 2, (topU - a.v) / 2, a.h);
        const pbT = r.worldToScreen((topU + b.v) / 2, (topU - b.v) / 2, b.h);
        const paB = r.worldToScreen((botU + a.v) / 2, (botU - a.v) / 2, 0);
        const pbB = r.worldToScreen((botU + b.v) / 2, (botU - b.v) / 2, 0);
        if (paT.x < -120 && pbT.x < -120) continue;
        if (paT.x > W + 120 && pbT.x > W + 120) continue;

        const t = 0.5 + 0.5 * Math.sin(a.v * 0.17 + L.phase);
        ctx.beginPath();
        ctx.moveTo(paB.x, paB.y);
        ctx.lineTo(pbB.x, pbB.y);
        ctx.lineTo(pbT.x, pbT.y);
        ctx.lineTo(paT.x, paT.y);
        ctx.closePath();
        const g = ctx.createLinearGradient(0, paT.y, 0, paB.y);
        g.addColorStop(0, r.mix(L.top, '#FFF3DA', 0.08));
        g.addColorStop(0.32, r.mix(L.near, L.far, 0.12 + t * 0.34));
        g.addColorStop(1, L.far);
        ctx.fillStyle = g;
        ctx.fill();

        // 岩层横纹
        if (i % 3 === 0) {
          ctx.strokeStyle = 'rgba(58,48,36,0.15)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(paB.x, paB.y);
          ctx.lineTo(paT.x + (pbT.x - paT.x) * 0.18, paT.y);
          ctx.stroke();
        }
      }

      // ---- 顶脊亮边 ----
      ctx.beginPath();
      for (let i = 0; i < L.pts.length; i++) {
        const a = L.pts[i];
        const p = r.worldToScreen((topU + a.v) / 2, (topU - a.v) / 2, a.h);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = 'rgba(255,245,222,' + Math.max(0.08, 0.34 - li * 0.06) + ')';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // ---- 树线 ----
      for (const t of L.treeList) this.drawRidgeTree(r, t);

      // ---- 最近一层：山脚岩体 ----
      if (li === 0) {
        for (const c of this.crags) this.drawCrag(r, c);
      }

      // ---- 最近一层的山脚碎石带（打散笔直的接缝） ----
      if (li === 0) {
        for (let v = -26; v <= 26; v += 2.0) {
          const jv = v + Math.sin(v * 3.1) * 0.55;
          const u = L.u - 0.15 + (Math.sin(v * 5.3) + 1) * 0.3;
          const wxv = (u + jv) / 2, wyv = (u - jv) / 2;
          const p = r.worldToScreen(wxv, wyv, 0);
          if (p.x < -40 || p.x > W + 40) continue;
          const sc = 0.62 + (Math.sin(v * 7.7) + 1) * 0.3;
          const rr = 13 * sc * r.camZoom;
          r.shadow(wxv, wyv, 0.3 * sc, 0.22 * sc, 0.32);
          ctx.beginPath();
          ctx.ellipse(p.x, p.y - rr * 0.3, rr, rr * 0.64, 0, 0, Math.PI * 2);
          const gr = ctx.createLinearGradient(p.x, p.y - rr, p.x, p.y + rr * 0.3);
          gr.addColorStop(0, '#B6A283');
          gr.addColorStop(1, '#756349');
          ctx.fillStyle = gr;
          ctx.fill();
          ctx.strokeStyle = 'rgba(58,46,32,0.45)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }
    }
  }

  // 山脚岩块：暗面 + 受光亮面 + 底部压暗，读作岩石而不是沙丘
  drawCrag(r, c) {
    const ctx = r.ctx;
    const z = r.camZoom;
    const p = r.worldToScreen(c.x, c.y, 0);
    if (p.x < -80 || p.x > r.width + 80 || p.y < -180 || p.y > r.height + 80) return;
    const R = c.r * 30 * z;
    const Hh = c.h * 44 * z;
    const light = c.tone > 0.5 ? '#BCA886' : '#B09C7C';
    const mid = c.tone > 0.5 ? '#8E7B5D' : '#857254';
    const dark = '#5F4E36';

    r.shadow(c.x, c.y, c.r * 0.95, c.r * 0.62, 0.34);

    ctx.save();
    // 暗面主体
    ctx.beginPath();
    ctx.moveTo(p.x - R, p.y);
    ctx.lineTo(p.x - R * 0.62, p.y - Hh * 0.72);
    ctx.lineTo(p.x - R * 0.12, p.y - Hh);
    ctx.lineTo(p.x + R * 0.55, p.y - Hh * 0.66);
    ctx.lineTo(p.x + R, p.y - Hh * 0.06);
    ctx.closePath();
    ctx.fillStyle = mid;
    ctx.fill();
    // 左侧受光亮面
    ctx.beginPath();
    ctx.moveTo(p.x - R, p.y);
    ctx.lineTo(p.x - R * 0.62, p.y - Hh * 0.72);
    ctx.lineTo(p.x - R * 0.12, p.y - Hh);
    ctx.lineTo(p.x - R * 0.02, p.y - Hh * 0.32);
    ctx.closePath();
    ctx.fillStyle = light;
    ctx.fill();
    // 底部压暗
    ctx.beginPath();
    ctx.moveTo(p.x - R, p.y);
    ctx.lineTo(p.x - R * 0.02, p.y - Hh * 0.32);
    ctx.lineTo(p.x + R, p.y - Hh * 0.06);
    ctx.lineTo(p.x + R * 0.42, p.y + R * 0.14);
    ctx.closePath();
    ctx.fillStyle = dark;
    ctx.globalAlpha = 0.5;
    ctx.fill();
    ctx.globalAlpha = 1;
    // 顶棱高光
    ctx.beginPath();
    ctx.moveTo(p.x - R * 0.62, p.y - Hh * 0.72);
    ctx.lineTo(p.x - R * 0.12, p.y - Hh);
    ctx.strokeStyle = 'rgba(255,244,222,0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  // 山脊上的针叶树
  drawRidgeTree(r, t) {
    const ctx = r.ctx;
    const W = r.width, H = r.height;
    const z = r.camZoom;
    const b = r.worldToScreen(t.x, t.y, t.z0 || 0);
    if (b.x < -60 || b.x > W + 60 || b.y < -240 || b.y > H + 60) return;
    const hp = t.h * 34 * z;
    const wp = hp * 0.42;
    const dark = t.tone > 0.5 ? '#2F4735' : '#354E3A';
    const mid = t.tone > 0.5 ? '#3A563F' : '#405B44';
    const lit = t.tone > 0.5 ? '#47654A' : '#4E6B4F';
    ctx.save();
    ctx.strokeStyle = '#43331F';
    ctx.lineWidth = Math.max(1, 1.8 * z);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x, b.y - hp * 0.3);
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const yy = b.y - hp * (0.22 + i * 0.24);
      const ww = wp * (1 - i * 0.24);
      const hh = hp * 0.48;
      ctx.beginPath();
      ctx.moveTo(b.x, yy - hh);
      ctx.lineTo(b.x + ww, yy);
      ctx.lineTo(b.x - ww, yy);
      ctx.closePath();
      ctx.fillStyle = i === 0 ? dark : (i === 1 ? mid : lit);
      ctx.fill();
    }
    ctx.restore();
  }

  // 营地地面：踩实的黄土大院 + 主街 + 各建筑地坪，先于实体绘制
  renderCampGround(r) {
    const c = this.camp;
    if (!c) return;
    const ctx = r.ctx;
    const P = (u, v, z) => r.worldToScreen(c.x + (u + v) / 2, c.y + (u - v) / 2, z || 0);
    const quad = (u1, v1, u2, v2, fill, stroke, lw) => {
      const a = P(u1, v1), b = P(u1, v2), d = P(u2, v2), e = P(u2, v1);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(d.x, d.y);
      ctx.lineTo(e.x, e.y);
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1.5; ctx.stroke(); }
    };

    ctx.save();
    // 大院夯土地面（比沙地略深一点，不要像一块浮起来的白板）
    quad(c.uMin, -c.V, c.uMax, c.V, 'rgba(196,150,104,0.45)', null);
    // 山脚落影，让山体和营地咬合
    quad(c.uMin - 0.6, -c.V, c.uMin + 0.35, c.V, 'rgba(74,54,34,0.26)', null);
    // 主街：大门 → 避难所前广场（压实的深色土路）
    quad(3.0, -1.5, c.uMax, 1.5, 'rgba(176,138,96,0.5)', null);
    // 避难所前广场
    quad(-1.4, -4.6, 5.4, 4.6, 'rgba(186,150,108,0.42)', null);
    // 主街车辙
    quad(4.0, -0.95, c.uMax, -0.55, 'rgba(150,118,80,0.26)', null);
    quad(4.0, 0.55, c.uMax, 0.95, 'rgba(150,118,80,0.26)', null);

    // 每栋营地建筑的地坪 + 门口小路
    for (const s of this.campStructures) {
      const pad = 1.35;
      quad(s.u - pad, s.v - pad, s.u + pad, s.v + pad,
        'rgba(184,150,110,0.4)', null);
      const v0 = s.v > 0 ? 1.6 : -1.6;
      quad(s.u - 0.55, Math.min(s.v, v0), s.u + 0.55, Math.max(s.v, v0),
        'rgba(208,178,136,0.75)', null);
    }

    // 大门外车辙：沿 +u 方向延伸出营地
    ctx.globalAlpha = 0.3;
    for (const off of [-1.2, 1.2]) {
      quad(c.uMax + 0.4, off - 0.55, c.uMax + 7.5, off + 0.55, '#9C7A52', null);
    }
    ctx.restore();
  }

  // ============================================================
  // 营地建筑（固定槽位）：按功能画不同的小体量建筑
  // ============================================================
  // 把渲染器包一层“绕建筑中心旋转”：建筑内部所有绘制坐标、尺寸、朝向
  // 都会跟着 s.rot 一起转，90° 一步（轴对齐盒子旋转后仍是轴对齐盒子）。
  rotatedRenderer(r, s) {
    // 营地建筑用 s.rot，荒野建筑用 b.rotation
    const ang = isFinite(s.rot) ? s.rot : (s.rotation || 0);
    const step = Math.round(ang / (Math.PI / 2)) & 3;
    const quarter = Math.abs(ang - step * Math.PI / 2) < 1e-4;
    if (quarter) return this.rotatedRenderer90(r, s, step);
    return this.rotatedRendererFree(r, s, ang);
  }

  // 任意角度：复用道具的通用旋转包装（盒子用 obox 画斜盒），
  // 再补上营地建筑的墙面剔除，背面门窗/装饰不会穿帮。
  rotatedRendererFree(r, s, ang) {
    const base = this.spinRenderer(r, { x: s.x, y: s.y, ang: ang });
    const c = Math.cos(ang), sn = Math.sin(ang);
    const vis = {
      up: c + sn > 0.02, un: -c - sn > 0.02,
      vp: c - sn > 0.02, vn: sn - c > 0.02
    };
    const hsx = s.hsx || 0, hsy = s.hsy || 0;
    const o = Object.create(base);
    o.faceShown = (face) => (vis[face] === undefined ? true : vis[face]);

    // 判断一段墙面属于哪一面（局部坐标与旋转无关，和 90° 版本同一套规则）
    const faceOf = (pts) => {
      if (!hsx || !hsy || !pts || pts.length < 2) return null;
      const u0 = pts[0][0], v0 = pts[0][1];
      let sameU = true, sameV = true;
      for (let i = 1; i < pts.length; i++) {
        if (Math.abs(pts[i][0] - u0) > 0.03) sameU = false;
        if (Math.abs(pts[i][1] - v0) > 0.03) sameV = false;
      }
      if (sameV && Math.abs(Math.abs(v0) - hsy) < 0.24) return v0 >= 0 ? 'vp' : 'vn';
      if (sameU && Math.abs(Math.abs(u0) - hsx) < 0.24) return u0 >= 0 ? 'up' : 'un';
      return null;
    };
    const hiddenLine = (a, b) => {
      if (!hsx || !hsy) return false;
      if (Math.abs(a[1] - b[1]) < 0.03 && Math.abs(Math.abs(a[1]) - hsy) < 0.24) {
        return !vis[a[1] >= 0 ? 'vp' : 'vn'];
      }
      if (Math.abs(a[0] - b[0]) < 0.03 && Math.abs(Math.abs(a[0]) - hsx) < 0.24) {
        return !vis[a[0] >= 0 ? 'up' : 'un'];
      }
      return false;
    };
    o.wpoly = (wx, wy, wz, pts, fill, opts) => {
      const f = faceOf(pts);
      if (f && !vis[f]) return;
      return base.wpoly(wx, wy, wz, pts, fill, opts);
    };
    o.wline = (wx, wy, wz, a, b, col, w, al) => {
      if (hiddenLine(a, b)) return;
      return base.wline(wx, wy, wz, a, b, col, w, al);
    };
    o.awning = (wx, wy, wz, sx, depth, a1, a2) => {
      const dx = wx - s.x, dy = wy - s.y;
      const face = Math.abs(dy) >= Math.abs(dx) ? (dy >= 0 ? 'vp' : 'vn') : (dx >= 0 ? 'up' : 'un');
      if (!vis[face]) return;
      return base.awning(wx, wy, wz, sx, depth, a1, a2);
    };
    return o;
  }

  rotatedRenderer90(r, s, step) {
    if (!step) return r;
    const cx = s.x, cy = s.y;
    const c = Math.cos(step * Math.PI / 2), sn = Math.sin(step * Math.PI / 2);
    const odd = (step & 1) === 1;
    const P = (wx, wy) => {
      const dx = wx - cx, dy = wy - cy;
      return { x: cx + dx * c - dy * sn, y: cy + dx * sn + dy * c };
    };
    const L = (lx, ly) => ({ x: lx * c - ly * sn, y: lx * sn + ly * c });

    const o = Object.create(r);
    o.worldToScreen = (wx, wy, wz) => { const p = P(wx, wy); return r.worldToScreen(p.x, p.y, wz || 0); };

    // ---- 旋转后的可见性剔除 ----
    // 建筑背面/侧面的门窗、墙面装饰如果转到相机背面，仍然会被画出来
    // 并浮在建筑正面之上（穿帮）。这里按“点所在墙面”判断朝向并跳过。
    const hsx = s.hsx || 0, hsy = s.hsy || 0, hz = s.hz || 2.0;
    const vis = {
      up: c + sn > 0.02, un: -c - sn > 0.02,
      vp: c - sn > 0.02, vn: sn - c > 0.02
    };
    const faceOf = (pts) => {
      if (!hsx || !hsy || !pts || pts.length < 2) return null;
      const u0 = pts[0][0], v0 = pts[0][1];
      let sameU = true, sameV = true;
      for (let i = 1; i < pts.length; i++) {
        if (Math.abs(pts[i][0] - u0) > 0.03) sameU = false;
        if (Math.abs(pts[i][1] - v0) > 0.03) sameV = false;
      }
      if (sameV && Math.abs(Math.abs(v0) - hsy) < 0.24) return v0 >= 0 ? 'vp' : 'vn';
      if (sameU && Math.abs(Math.abs(u0) - hsx) < 0.24) return u0 >= 0 ? 'up' : 'un';
      return null;
    };
    const hidden = (pts) => { const f = faceOf(pts); return f ? !vis[f] : false; };
    // 线段版本：避免每帧为墙线分配临时数组
    const hiddenLine = (a, b) => {
      if (!hsx || !hsy) return false;
      if (Math.abs(a[1] - b[1]) < 0.03 && Math.abs(Math.abs(a[1]) - hsy) < 0.24) {
        return !vis[a[1] >= 0 ? 'vp' : 'vn'];
      }
      if (Math.abs(a[0] - b[0]) < 0.03 && Math.abs(Math.abs(a[0]) - hsx) < 0.24) {
        return !vis[a[0] >= 0 ? 'up' : 'un'];
      }
      return false;
    };
    const behind = (px, py, wz) => {
      if (!hsx || !hsy) return false;
      const dx = px - cx, dy = py - cy;
      if ((dx + dy) >= -(hsx + hsy) * 0.55) return false;
      // 从建筑侧面探出的道具仍然要画，不能整件丢掉
      if (Math.abs(dx - dy) > (hsx + hsy) * 0.95) return false;
      return (wz || 0) < hz * 0.62;
    };

    o.box = (wx, wy, wz, sx, sy, h, col, opt) => {
      const p = P(wx, wy);
      if (behind(p.x, p.y, wz) && sx < hsx * 1.7 && sy < hsy * 1.7) return;
      return r.box(p.x, p.y, wz, odd ? sy : sx, odd ? sx : sy, h, col, opt);
    };
    o.obox = (wx, wy, wz, sx, sy, h, ang, col, opt) => {
      const p = P(wx, wy);
      return r.obox(p.x, p.y, wz, odd ? sy : sx, odd ? sx : sy, h, (ang || 0) + step * Math.PI / 2, col, opt);
    };
    o.roofGable = (wx, wy, wz, sx, sy, rise, col, opt) => {
      const p = P(wx, wy);
      return r.roofGable(p.x, p.y, wz, odd ? sy : sx, odd ? sx : sy, rise, col, opt);
    };
    o.roofFlat = (wx, wy, wz, sx, sy, col, opt) => {
      const p = P(wx, wy);
      return r.roofFlat(p.x, p.y, wz, odd ? sy : sx, odd ? sx : sy, col, opt);
    };
    o.awning = (wx, wy, wz, sx, depth, a1, a2) => {
      const dx = wx - cx, dy = wy - cy;
      const face = Math.abs(dy) >= Math.abs(dx) ? (dy >= 0 ? 'vp' : 'vn') : (dx >= 0 ? 'up' : 'un');
      if (!vis[face]) return;
      const p = P(wx, wy);
      return r.awning(p.x, p.y, wz, odd ? depth : sx, odd ? sx : depth, a1, a2);
    };
    // 供建筑渲染器判断“这个朝向的细节是否该画”
    o.faceShown = (face) => !!vis[face];
    // 窗光也必须跟着墙面剔除，否则转到背面会留下一团浮空光晕；
    // 屋顶以上的灯（招牌、信标）不受墙面剔除影响
    o.windowGlow = (wx, wy, wz, rad) => {
      if (!(wz && hz && wz > hz * 0.92)) {
        const dx = wx - cx, dy = wy - cy;
        const face = Math.abs(dy) >= Math.abs(dx) ? (dy >= 0 ? 'vp' : 'vn') : (dx >= 0 ? 'up' : 'un');
        if (!vis[face]) return;
      }
      const p = P(wx, wy);
      return r.windowGlow(p.x, p.y, wz, rad);
    };
    o.shadow = (wx, wy, rx, ry, st, off) => {
      const p = P(wx, wy);
      return r.shadow(p.x, p.y, odd ? ry : rx, odd ? rx : ry, st, off);
    };
    o.castShadow = (x1, y1, x2, y2, st, h) => {
      const a = P(x1, y1), b = P(x2, y2);
      return r.castShadow(Math.min(a.x, b.x), Math.min(a.y, b.y),
        Math.max(a.x, b.x), Math.max(a.y, b.y), st, h);
    };
    o.wpoly = (wx, wy, wz, pts, fill, opts) => {
      if (hidden(pts)) return;
      const p = P(wx, wy);
      return r.wpoly(p.x, p.y, wz, pts.map(q => [q[0] * c - q[1] * sn, q[0] * sn + q[1] * c, q[2]]), fill, opts);
    };
    o.wline = (wx, wy, wz, a, b, col, w, al) => {
      if (hiddenLine(a, b)) return;
      const p = P(wx, wy);
      const a2 = L(a[0], a[1]), b2 = L(b[0], b[1]);
      return r.wline(p.x, p.y, wz, [a2.x, a2.y, a[2]], [b2.x, b2.y, b[2]], col, w, al);
    };
    o.fence = (x1, y1, x2, y2, h, col, opt) => {
      const a = P(x1, y1), b = P(x2, y2);
      return r.fence(a.x, a.y, b.x, b.y, h, col, opt);
    };
    o.warningStripes = (wx, wy, wz, sx, sz, nx, ny) => {
      const nwx = (nx || 0) * c - (ny || 0) * sn;
      const nwy = (nx || 0) * sn + (ny || 0) * c;
      if (nwx + nwy < 0.02) return;
      const p = P(wx, wy);
      return r.warningStripes(p.x, p.y, wz, sx, sz, odd ? ny : nx, odd ? nx : ny);
    };
    // 圆形/摆件类只挪位置
    o.crate = (wx, wy, wz, sz2, col) => {
      const p = P(wx, wy);
      if (behind(p.x, p.y, wz)) return;
      return r.crate(p.x, p.y, wz, sz2, col);
    };
    o.barrel = (wx, wy, wz, col) => {
      const p = P(wx, wy);
      if (behind(p.x, p.y, wz)) return;
      return r.barrel(p.x, p.y, wz, col);
    };
    o.cylinder = (wx, wy, wz, rad, h, col, opt) => {
      const p = P(wx, wy);
      if (behind(p.x, p.y, wz)) return;
      return r.cylinder(p.x, p.y, wz, rad, h, col, opt);
    };
    o.tires = (wx, wy, wz, n) => {
      const p = P(wx, wy);
      if (behind(p.x, p.y, wz)) return;
      return r.tires(p.x, p.y, wz, n);
    };
    o.fence = (x1, y1, x2, y2, h, col, opt) => {
      const a = P(x1, y1), b = P(x2, y2);
      if (hsx > 0 && hsy > 0 &&
        (((a.x + b.x) / 2 - cx) + ((a.y + b.y) / 2 - cy)) < -(hsx + hsy) * 0.9) return;
      return r.fence(a.x, a.y, b.x, b.y, h, col, opt);
    };
    return o;
  }

  // ============================================================
  // 地表道具任意角度旋转：p.ang 是玩家设定的朝向（15/30/45/60/90° 步进），
  // 把渲染器包一层绕道具中心旋转；轴对齐盒子在非 90° 时改用 obox 画斜盒。
  // ============================================================
  spinRenderer(r, p) {
    const ang = p.ang || 0;
    if (!ang) return r;
    const cx = p.x, cy = p.y;
    const c = Math.cos(ang), sn = Math.sin(ang);
    const step = Math.round(ang / (Math.PI / 2));
    const near90 = Math.abs(ang - step * Math.PI / 2) < 0.004;
    const odd = near90 && (step & 1) === 1;
    const P = (wx, wy) => {
      const dx = wx - cx, dy = wy - cy;
      return { x: cx + dx * c - dy * sn, y: cy + dx * sn + dy * c };
    };
    const L = (lx, ly) => ({ x: lx * c - ly * sn, y: lx * sn + ly * c });

    const o = Object.create(r);
    o.worldToScreen = (wx, wy, wz) => { const q = P(wx, wy); return r.worldToScreen(q.x, q.y, wz || 0); };
    // 道具朝向的正面可见性（供招牌/显示屏等平面细节使用）
    o.faceShown = (face) => {
      if (face === 'up') return c + sn > 0.02;
      if (face === 'un') return -c - sn > 0.02;
      if (face === 'vp') return c - sn > 0.02;
      if (face === 'vn') return sn - c > 0.02;
      return true;
    };
    o.box = (wx, wy, wz, sx, sy, h, col, opt) => {
      const q = P(wx, wy);
      if (near90) return r.box(q.x, q.y, wz, odd ? sy : sx, odd ? sx : sy, h, col, opt);
      return r.obox(q.x, q.y, wz, sx, sy, h, ang, col, opt);
    };
    o.obox = (wx, wy, wz, sx, sy, h, a, col, opt) => {
      const q = P(wx, wy);
      return r.obox(q.x, q.y, wz, sx, sy, h, (a || 0) + ang, col, opt);
    };
    o.roofGable = (wx, wy, wz, sx, sy, rise, col, opt) => {
      const q = P(wx, wy);
      return r.roofGable(q.x, q.y, wz, odd ? sy : sx, odd ? sx : sy, rise, col, opt);
    };
    o.roofFlat = (wx, wy, wz, sx, sy, col, opt) => {
      const q = P(wx, wy);
      return r.roofFlat(q.x, q.y, wz, odd ? sy : sx, odd ? sx : sy, col, opt);
    };
    o.awning = (wx, wy, wz, sx, depth, a1, a2) => {
      const q = P(wx, wy);
      return r.awning(q.x, q.y, wz, odd ? depth : sx, odd ? sx : depth, a1, a2);
    };
    o.shadow = (wx, wy, rx, ry, st, off) => {
      const q = P(wx, wy);
      return r.shadow(q.x, q.y, odd ? ry : rx, odd ? rx : ry, st, off);
    };
    o.castShadow = (x1, y1, x2, y2, st, h) => {
      const a = P(x1, y1), b = P(x2, y2);
      return r.castShadow(Math.min(a.x, b.x), Math.min(a.y, b.y),
        Math.max(a.x, b.x), Math.max(a.y, b.y), st, h);
    };
    o.wpoly = (wx, wy, wz, pts, fill, opts) => {
      const q = P(wx, wy);
      return r.wpoly(q.x, q.y, wz, pts.map(t => [t[0] * c - t[1] * sn, t[0] * sn + t[1] * c, t[2]]), fill, opts);
    };
    o.wline = (wx, wy, wz, a, b, col, w, al) => {
      const q = P(wx, wy);
      const a2 = L(a[0], a[1]), b2 = L(b[0], b[1]);
      return r.wline(q.x, q.y, wz, [a2.x, a2.y, a[2]], [b2.x, b2.y, b[2]], col, w, al);
    };
    o.warningStripes = (wx, wy, wz, sx, sz, nx, ny) => {
      const q = P(wx, wy);
      return r.warningStripes(q.x, q.y, wz, sx, sz, odd ? ny : nx, odd ? nx : ny);
    };
    // 圆形/摆件类只挪位置
    o.crate = (wx, wy, wz, sz, col) => { const q = P(wx, wy); return r.crate(q.x, q.y, wz, sz, col); };
    o.barrel = (wx, wy, wz, col) => { const q = P(wx, wy); return r.barrel(q.x, q.y, wz, col); };
    o.cylinder = (wx, wy, wz, rad, h, col, opt) => { const q = P(wx, wy); return r.cylinder(q.x, q.y, wz, rad, h, col, opt); };
    o.tires = (wx, wy, wz, n) => { const q = P(wx, wy); return r.tires(q.x, q.y, wz, n); };
    return o;
  }

  // 营地设施：静态美术烘焙成精灵，每帧一次 drawImage
  drawCampStructure(r, s) {
    const spr = this.campSprite(r, s);
    if (spr && r.ctx.drawImage) {
      r.drawWorldSprite(spr, spr.bx, spr.by);
      return;
    }
    this.renderCampStructure(r, s);
  }

  // 预烘焙营地建筑：开局一次性生成白天/夜晚贴图，避免开过去才临时烘焙
  preloadCampSprites(r) {
    if (!r || !r.worldSprite || !this.campStructures) return 0;
    const dk = r.darkK, nk = r.nightK;
    let n = 0;
    for (const s of this.campStructures) {
      if (!s) continue;
      r.darkK = 0; r.nightK = 0;
      if (this.campSprite(r, s)) n++;
      r.darkK = 1; r.nightK = 1;
      if (this.campSprite(r, s)) n++;
    }
    r.darkK = dk; r.nightK = nk;
    return n;
  }

  campSprite(r, s) {
    if (!r.worldSprite) return null;
    // 任意角度不走精灵缓存（缓存按角度分桶会串帧），直接实时绘制
    const ang = isFinite(s.rot) ? s.rot : (s.rotation || 0);
    const q = ang / (Math.PI / 2);
    if (Math.abs(q - Math.round(q)) > 0.001) return null;
    const z = r.camZoom;
    const HW = TILE_W / 2 * z, HH = TILE_H / 2 * z, ZU = 54 * z;
    // 保守包围盒（考虑到 90° 旋转与夜间灯光外溢）
    const ex = 1.75 * (HW + HH) + 18;
    const top = 3.6 * ZU + 18;
    const bot = 1.75 * (HW + HH) + 14;
    const cx = (s.x - s.y) * HW;
    const cy = (s.x + s.y) * HH;
    const night = (r.darkK || 0) > 0.25 ? 'n' : 'd';
    const rot = Math.round(((s.rot || 0) % (Math.PI * 2)) * 4) % 8;
    const key = 'camp|' + s.id + '|' + rot + '|' + (this.structureBuilt(s) ? 1 : 0) + '|' + night;
    const bx = cx - ex, by = cy - top;
    const spr = r.worldSprite(key, bx, by, ex * 2, top + bot, 6,
      (rr) => this.renderCampStructure(rr, s));
    if (!spr) return null;
    return { canvas: spr.canvas, w: spr.w, h: spr.h, bx: bx, by: by };
  }

  renderCampStructure(r, s) {
    const x = s.x, y = s.y;
    const w = 2.2, d = 1.7;
    const hsx = w / 2, hsy = d / 2;
    const raw = r;
    const ang = isFinite(s.rot) ? s.rot : (s.rotation || 0);
    // 局部旋转：建筑朝向由 s.rot 决定（编辑器里可 90° 调向）
    r = this.rotatedRenderer(r, { x: x, y: y, rot: ang, hsx: hsx, hsy: hsy, hz: 2.0 });
    const built = this.structureBuilt(s);
    const ctx = r.ctx;

    const door = (dy, u, ww, hh, col) => {
      r.wpoly(x, y, 0, [
        [u - ww / 2, dy + 0.004, 0.04], [u + ww / 2, dy + 0.004, 0.04],
        [u + ww / 2, dy + 0.004, hh], [u - ww / 2, dy + 0.004, hh]
      ], col || '#3B2A1C');
    };
    const win = (dy, u, ww, hh, zz, lit) => {
      r.wpoly(x, y, 0, [
        [u - ww / 2, dy + 0.004, zz], [u + ww / 2, dy + 0.004, zz],
        [u + ww / 2, dy + 0.004, zz + hh], [u - ww / 2, dy + 0.004, zz + hh]
      ], lit ? '#FFCB7D' : '#5F93AE');
      r.wpoly(x, y, 0, [
        [u - ww / 2 - 0.05, dy + 0.006, zz - 0.06], [u + ww / 2 + 0.05, dy + 0.006, zz - 0.06],
        [u + ww / 2 + 0.05, dy + 0.006, zz], [u - ww / 2 - 0.05, dy + 0.006, zz]
      ], 'rgba(244,234,214,0.55)');
    };

    if (!built) {
      // 未建造：虚线地基 + 加号
      const a = r.worldToScreen(x - hsx, y - hsy, 0);
      const b = r.worldToScreen(x + hsx, y - hsy, 0);
      const c2 = r.worldToScreen(x + hsx, y + hsy, 0);
      const d2 = r.worldToScreen(x - hsx, y + hsy, 0);
      ctx.save();
      ctx.setLineDash && ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(84,62,40,0.5)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      ctx.lineTo(c2.x, c2.y); ctx.lineTo(d2.x, d2.y);
      ctx.closePath();
      ctx.stroke();
      ctx.setLineDash && ctx.setLineDash([]);
      const p = r.worldToScreen(x, y, 0.1);
      ctx.fillStyle = 'rgba(84,62,40,0.6)';
      ctx.font = UI.font((14 * r.camZoom), true, 'sans-serif');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('+', p.x, p.y);
      ctx.restore();
      return;
    }

    const lit = r.darkK > 0.25;

    switch (s.kind) {
      // ---------- 工坊：金属棚 + 烟囱 + 工作台 ----------
      case 'workshop': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.4, 1.6);
        r.shadow(x, y, hsx * 1.05, hsy * 1.05, 0.4, 0);
        r.box(x, y, 0, w, d, 1.4, '#8C9498', { outline: '#616A6E' });
        r.roofGable(x, y, 1.4, w, d, 0.52, '#8D6A46', { overhang: 0.22, corrugationCount: 5 });
        r.box(x + 0.8, y - 0.42, 1.7, 0.22, 0.22, 0.95, '#6E7478', { outline: '#4C5256' });
        door(hsy, -0.45, 0.7, 1.05, '#33261A');
        win(hsy, 0.62, 0.46, 0.36, 0.62, lit);
        r.box(x - hsx - 0.4, y + 0.35, 0, 0.85, 0.5, 0.42, '#9A7448', { outline: '#6A4C2A' });
        r.tires(x + hsx + 0.5, y + 0.6, 0, 2);
        break;
      }
      // ---------- 仓库：两只集装箱 + 木箱 ----------
      case 'storage': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.4, 1.5);
        r.shadow(x, y, hsx * 1.05, hsy * 1.05, 0.4, 0);
        r.box(x - 0.1, y + 0.25, 0, 2.3, 1.5, 1.1, '#7E8C64', { outline: '#5A6448' });
        r.box(x + 0.2, y - 0.55, 1.1, 2.0, 1.25, 0.95, '#A2653C', { outline: '#74472A' });
        for (let i = -3; i <= 3; i++) {
          r.wline(x - 1.25, y + 0.25, 0.02, [i * 0.3, 0.75, 0], [i * 0.3, 0.75, 1.05], 'rgba(40,34,24,0.22)', 1);
        }
        r.crate(x + hsx + 0.3, y + 0.55, 0, 0.42);
        r.crate(x + hsx + 0.15, y + 0.85, 0.42, 0.34);
        r.barrel(x - hsx - 0.35, y - 0.1, 0, '#8C5A3C');
        break;
      }
      // ---------- 宿舍：木屋 + 亮窗 + 门廊 ----------
      case 'dorm': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.4, 1.7);
        r.shadow(x, y, hsx * 1.05, hsy * 1.05, 0.4, 0);
        r.box(x, y, 0, w - 0.15, d - 0.1, 1.35, '#B08A60', { outline: '#84633F' });
        for (let z = 0.3; z < 1.3; z += 0.28) {
          r.wline(x, y, 0, [-hsx + 0.08, hsy - 0.05, z], [hsx - 0.08, hsy - 0.05, z], 'rgba(90,64,38,0.3)', 1);
        }
        r.roofGable(x, y, 1.35, w, d, 0.62, '#A65B45', { overhang: 0.24, corrugationCount: 6 });
        win(hsy - 0.05, 0.55, 0.52, 0.42, 0.55, lit);
        door(hsy - 0.05, -0.55, 0.62, 1.0, '#4A3524');
        // 门廊
        r.awning(x, y + hsy - 0.05, 1.2, 0.7, 0.52, '#C8AE82', '#9C7A52');
        r.barrel(x - hsx - 0.3, y + 0.7, 0, '#5A6E72');
        break;
      }
      // ---------- 厨房：棚子 + 烟囱 + 长桌 ----------
      case 'kitchen': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.4, 1.5);
        r.shadow(x, y, hsx * 1.05, hsy * 1.05, 0.4, 0);
        r.box(x, y, 0, 2.4, 1.8, 1.25, '#C2A276', { outline: '#8E7048' });
        r.roofFlat(x, y, 1.25, 2.5, 1.9, '#8E6A45', { thickness: 0.1, parapetHeight: 0.08 });
        r.box(x + 0.7, y - 0.35, 1.34, 0.2, 0.2, 0.55, '#6E7478', { outline: '#4C5256' });
        door(hsy, 0.15, 0.8, 1.0, '#33261A');
        r.awning(x, y + hsy - 0.05, 1.9, 0.85, 0.34, '#D8B24C', '#B68A2A');
        r.box(x + hsx + 0.55, y + 0.45, 0, 0.9, 0.55, 0.4, '#9A7448', { outline: '#6A4C2A' });
        r.box(x - hsx - 0.45, y + 0.55, 0, 0.5, 0.5, 0.34, '#8C9498', { outline: '#606A6E' });
        break;
      }
      // ---------- 菜园：围栏 + 土垄 + 幼苗 ----------
      case 'garden': {
        r.shadow(x, y, hsx * 1.1, hsy * 1.1, 0.3, 0);
        r.box(x, y, 0, 2.4, 1.8, 0.16, '#8A6A44', { outline: '#60482C', outlineWidth: 0.8, rim: false });
        for (let i = -1; i <= 1; i++) {
          r.box(x, y + i * 0.5, 0.16, 2.15, 0.3, 0.1, '#6E5232',
            { outline: '#4C3820', outlineWidth: 0.7, rim: false, shadowAO: false });
          for (let k = -2; k <= 2; k++) {
            r.box(x + k * 0.42, y + i * 0.5, 0.26, 0.16, 0.16, 0.14, '#5E8B3A',
              { outline: '#3E6024', outlineWidth: 0.6, rim: false, shadowAO: false });
          }
        }
        r.fence(x - hsx, y + hsy, x + hsx, y + hsy, 0.6, '#8E9AA0');
        r.fence(x - hsx, y - hsy, x - hsx, y + hsy, 0.6, '#8E9AA0');
        r.fence(x + hsx, y - hsy, x + hsx, y + hsy, 0.6, '#8E9AA0');
        r.barrel(x + hsx + 0.4, y + 0.5, 0, '#5A8E9C');
        break;
      }
      // ---------- 医疗室：白墙 + 红十字 ----------
      case 'infirmary': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.4, 1.6);
        r.shadow(x, y, hsx * 1.05, hsy * 1.05, 0.4, 0);
        r.box(x, y, 0, 2.4, 1.9, 1.3, '#E4DDCE', { outline: '#A89E8C' });
        r.roofGable(x, y, 1.3, 2.4, 1.9, 0.46, '#B9524A', { overhang: 0.2, corrugationCount: 5 });
        // 红十字
        r.wpoly(x, y, 0, [
          [-0.1, hsy + 0.006, 0.62], [0.1, hsy + 0.006, 0.62],
          [0.1, hsy + 0.006, 1.02], [-0.1, hsy + 0.006, 1.02]
        ], '#C8433A');
        r.wpoly(x, y, 0, [
          [-0.26, hsy + 0.005, 0.74], [0.26, hsy + 0.005, 0.74],
          [0.26, hsy + 0.005, 0.9], [-0.26, hsy + 0.005, 0.9]
        ], '#C8433A');
        door(hsy, 0.78, 0.6, 1.0, '#4A5A62');
        r.awning(x, y + hsy - 0.05, 1.2, 0.7, 0.5, '#DCE4E8', '#AEBCC4');
        break;
      }
      // ---------- 水塔：四腿 + 水箱 ----------
      case 'water': {
        r.castShadow(x - 1, y - 1, x + 1, y + 1, 0.35, 2.5);
        r.shadow(x, y, 1.0, 0.8, 0.35, 0);
        for (const sx2 of [-1, 1]) {
          for (const sy2 of [-1, 1]) {
            r.wline(x, y, 0, [sx2 * 0.62, sy2 * 0.62, 0], [sx2 * 0.5, sy2 * 0.5, 2.1], '#6E6252', 2.4);
          }
        }
        r.box(x, y, 2.1, 1.55, 1.55, 0.1, '#7E7262', { outline: '#544A3C', outlineWidth: 0.8 });
        r.cylinder(x, y, 2.2, 0.72, 1.0, '#AEB6BA');
        r.cylinder(x, y, 3.2, 0.5, 0.18, '#8E979B');
        r.warningStripes(x, y + 0.78, 2.3, 1.4, 0.3, 1, 0);
        break;
      }
      // ---------- 炼油：卧式罐 + 管道 + 火光 ----------
      case 'refinery': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.42, 1.5);
        r.shadow(x, y, hsx * 1.05, hsy * 1.05, 0.4, 0);
        r.box(x, y, 0, 2.3, 1.7, 0.22, '#8A7C64', { outline: '#5E5442', outlineWidth: 0.9 });
        r.cylinder(x - 0.45, y + 0.1, 0.22, 0.62, 1.0, '#8E7BA0');
        r.cylinder(x + 0.6, y - 0.2, 0.22, 0.5, 0.8, '#7E6A94');
        r.wline(x, y, 0, [-0.45, 0.1, 0.8], [0.6, -0.2, 1.4], '#6E7478', 2.2);
        r.wline(x, y, 0, [0.6, -0.2, 1.4], [1.15, -0.4, 0.5], '#6E7478', 2.2);
        // 炼油炉火
        const fp = r.worldToScreen(x + 0.15, y + 0.55, 0.24);
        const fl = 0.7 + 0.3 * Math.sin(r.time * 9);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const fg = ctx.createRadialGradient(fp.x, fp.y, 0, fp.x, fp.y, 26 * r.camZoom * fl);
        fg.addColorStop(0, 'rgba(255,178,86,0.65)');
        fg.addColorStop(1, 'rgba(255,120,40,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(fp.x, fp.y, 26 * r.camZoom * fl, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        break;
      }
      // ---------- 眺望塔：四腿高台 + 沙袋护栏 + 重型机枪 ----------
      case 'guard': {
        const H = 2.5;                 // 平台高度
        const lx = 0.66, ly = 0.56;
        r.castShadow(x - 1.0, y - 1.0, x + 1.0, y + 1.0, 0.42, 1.9);
        r.shadow(x, y, 1.0, 0.95, 0.38, 0);
        // 四根承重腿
        const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        for (let i = 0; i < 4; i++) {
          const sx = legs[i][0], sy = legs[i][1];
          r.box(x + sx * lx, y + sy * ly, 0, 0.26, 0.26, H,
            sx * sy > 0 ? '#7A5F38' : '#8B6E42',
            { outline: '#553F22', outlineWidth: 0.6 });
        }
        // 交叉斜撑
        r.wline(x, y, 0, [-lx, -ly, 0.28], [lx, -ly, H - 0.38], '#6A5230', 1.4);
        r.wline(x, y, 0, [lx, -ly, 0.28], [-lx, -ly, H - 0.38], '#6A5230', 1.4);
        r.wline(x, y, 0, [-lx, ly, 0.28], [lx, ly, H - 0.38], '#6A5230', 1.4);
        r.wline(x, y, 0, [lx, ly, 0.28], [-lx, ly, H - 0.38], '#6A5230', 1.4);
        // 平台
        r.box(x, y, H, 2.1, 1.8, 0.24, '#9C7C4E', { outline: '#6A5230' });
        // 四边沙袋护栏
        const bagCols = ['#A89675', '#B6A582'];
        for (let i = -2; i <= 2; i++) {
          const t = i * 0.38;
          r.box(x + t, y - 0.82, H + 0.24, 0.34, 0.24, 0.36, bagCols[(i + 4) % 2],
            { outline: '#7C6C50', outlineWidth: 0.6 });
          r.box(x + t, y + 0.82, H + 0.24, 0.34, 0.24, 0.36, bagCols[(i + 5) % 2],
            { outline: '#7C6C50', outlineWidth: 0.6 });
        }
        for (let i = -1; i <= 1; i++) {
          const t = i * 0.42;
          r.box(x - 0.86, y + t, H + 0.24, 0.24, 0.34, 0.36, bagCols[(i + 4) % 2],
            { outline: '#7C6C50', outlineWidth: 0.6 });
          r.box(x + 0.86, y + t, H + 0.24, 0.24, 0.34, 0.36, bagCols[(i + 5) % 2],
            { outline: '#7C6C50', outlineWidth: 0.6 });
        }
        // 塔顶照明灯
        r.wline(x - 0.86, y - 0.82, H + 0.24, [0, 0, 0], [0, 0, 0.62], '#6E6A62', 1.4);
        r.box(x - 0.86, y - 0.82, H + 0.86, 0.24, 0.24, 0.2, '#C8B26A',
          { outline: '#8E7A3A', outlineWidth: 0.6 });
        // 重型机枪：枪座 + 弹箱 + 双枪管
        const gz = H + 0.24;
        r.box(x + 0.15, y - 0.1, gz, 0.5, 0.42, 0.26, '#5E5E5A',
          { outline: '#3E3E3A', outlineWidth: 0.6 });
        r.box(x - 0.26, y + 0.22, gz + 0.02, 0.34, 0.3, 0.22, '#6D6B3E',
          { outline: '#4A4826', outlineWidth: 0.6 });
        r.wline(x + 0.15, y - 0.1, gz + 0.24, [0, 0, 0], [0.95, 0.02, 0.1], '#3F413E', 2.4);
        r.wline(x + 0.15, y - 0.1, gz + 0.3, [-0.1, 0.2, 0], [0.82, 0.22, 0.08], '#33352F', 1.8);
        break;
      }
      // ---------- 防御工事：沙袋掩体 + 机枪架 + 探照灯 ----------
      default: {
        r.castShadow(x - 0.85, y - 0.85, x + 0.85, y + 0.85, 0.38, 1.1);
        r.shadow(x, y, 0.85, 0.7, 0.35, 0);
        // 半圆沙袋
        for (let i = -2; i <= 2; i++) {
          const a = i * 0.42;
          const bx = x + Math.sin(a) * 0.85;
          const by = y + Math.cos(a) * 0.85;
          r.box(bx, by, 0, 0.46, 0.36, 0.42 + (i === 0 ? 0.12 : 0),
            i % 2 ? '#A89675' : '#B6A582',
            { outline: '#7C6C50', outlineWidth: 0.7, rim: false });
        }
        // 射击台
        r.box(x, y - 0.15, 0, 1.0, 0.85, 0.55, '#8C8578', { outline: '#635E52' });
        // 机枪
        r.wline(x, y - 0.15, 0.62, [0, 0, 0], [0, 0, 0.42], '#5A5A56', 2);
        r.wline(x, y - 0.15, 1.0, [-0.1, 0.55, 0], [0.55, 0.9, 0], '#4A4A46', 2.2);
        // 探照灯
        r.wline(x + 0.5, y - 0.5, 0, [0, 0, 0], [0, 0, 1.6], '#6E6A62', 1.6);
        r.box(x + 0.5, y - 0.5, 1.6, 0.26, 0.26, 0.2, '#C8B26A', { outline: '#8E7A3A', outlineWidth: 0.7 });
        break;
      }
    }

    // 背立面补全：旋转到背面时也有完整的窗、通风口、落水管，而不是一面空墙
    if (['workshop', 'storage', 'dorm', 'kitchen', 'infirmary'].indexOf(s.kind) >= 0) {
      raw.backFacadeDetail(x, y, hsx, hsy, ang, 1.55, true);
    }

    // 槽位名牌（夜里亮一点）
    if (r.darkK > 0.3) {
      const p = r.worldToScreen(x, y, 1.9);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255,196,110,' + (0.16 * r.darkK) + ')';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 26 * r.camZoom, 13 * r.camZoom, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 营地铁丝网分件绘制（参与深度排序）：菱形网面 + 金属立柱 + 顶部刺铁丝
  drawFencePiece(r, piece) {
    // 栅栏是静态无动画的，烘焙成精灵后每段只需一次 drawImage
    const spr = this.fenceSprite(r, piece);
    if (spr && r.ctx.drawImage) {
      r.drawWorldSprite(spr, spr.bx, spr.by);
      return;
    }
    this.drawFenceArt(r, piece);
  }

  fenceSprite(r, piece) {
    if (!r.worldSprite) return null;
    const a = piece.a, b = piece.b;
    // 用相机局部坐标算包围盒（临时清零相机后投影四个角，避免网面被裁掉）
    const sx = r.camX, sy = r.camY, sw = r.width, sh = r.height;
    r.camX = 0; r.camY = 0; r.width = 0; r.height = 0;
    const a0 = r.worldToScreen(a.x, a.y, 0);
    const b0 = r.worldToScreen(b.x, b.y, 0);
    const a1 = r.worldToScreen(a.x, a.y, 1.7);
    const b1 = r.worldToScreen(b.x, b.y, 1.7);
    r.camX = sx; r.camY = sy; r.width = sw; r.height = sh;
    const minX = Math.min(a0.x, b0.x, a1.x, b1.x) - 5;
    const maxX = Math.max(a0.x, b0.x, a1.x, b1.x) + 5;
    const minY = Math.min(a0.y, b0.y, a1.y, b1.y) - 5;
    const maxY = Math.max(a0.y, b0.y, a1.y, b1.y) + 5;
    const bx = minX, by = minY, bw = maxX - minX, bh = maxY - minY;
    // 同长度 + 同朝向的栅栏共用一张精灵
    const len = Math.round(Math.hypot(b.x - a.x, b.y - a.y) * 4);
    const dx = Math.round((b.x - a.x) * 4), dy = Math.round((b.y - a.y) * 4);
    const key = 'fence|' + dx + '|' + dy + '|' + len;
    const spr = r.worldSprite(key, bx, by, bw, bh, 6, (rr) => this.drawFenceArt(rr, piece));
    if (!spr) return null;
    return { canvas: spr.canvas, w: spr.w, h: spr.h, bx: bx, by: by };
  }

  drawFenceArt(r, piece) {
    const ctx = r.ctx;
    const z = r.camZoom;
    const a = piece.a, b = piece.b;
    const H0 = 0.08;          // 网面底高
    const H = 1.16;           // 网面顶高
    const postH = 1.42;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const P = (t, h) => r.worldToScreen(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, h);

    ctx.save();
    ctx.lineCap = 'round';

    // ---- 网面整体淡淡一层，给铁丝网“面”的密度感 ----
    const pA = P(0, H), pB = P(1, H), pC = P(1, H0), pD = P(0, H0);
    ctx.beginPath();
    ctx.moveTo(pA.x, pA.y); ctx.lineTo(pB.x, pB.y);
    ctx.lineTo(pC.x, pC.y); ctx.lineTo(pD.x, pD.y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(190,200,206,0.09)';
    ctx.fill();

    // ---- 菱形交叉铁丝 ----
    const cols = Math.max(2, Math.round(len / 0.3));
    const run = Math.max(1, Math.round(cols * (H - H0) / len));
    ctx.strokeStyle = 'rgba(176,188,196,0.58)';
    ctx.lineWidth = Math.max(0.8, 1.15 * z);
    ctx.beginPath();
    for (let i = 0; i + run <= cols; i++) {
      const t0 = i / cols, t1 = (i + run) / cols;
      let p = P(t0, H0), q = P(t1, H);
      ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y);
      p = P(t0, H); q = P(t1, H0);
      ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y);
    }
    ctx.stroke();

    // ---- 上下横杆 ----
    for (const h of [H0, H]) {
      const p1 = P(0, h), p2 = P(1, h);
      ctx.strokeStyle = '#3E484D';
      ctx.lineWidth = Math.max(1.4, 2.4 * z);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      ctx.strokeStyle = '#A3B0B7';
      ctx.lineWidth = Math.max(0.7, 1.1 * z);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y - 0.6 * z); ctx.lineTo(p2.x, p2.y - 0.6 * z); ctx.stroke();
    }

    // ---- 顶部双股刺铁丝 + 倒刺 ----
    for (const h of [1.26, 1.36]) {
      const p1 = P(0, h), p2 = P(1, h);
      ctx.strokeStyle = 'rgba(206,214,218,0.75)';
      ctx.lineWidth = Math.max(0.6, 0.9 * z);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(214,222,226,0.7)';
    ctx.lineWidth = Math.max(0.5, 0.8 * z);
    ctx.beginPath();
    for (let i = 1; i < 6; i++) {
      const t = i / 6;
      const q1 = P(t, 1.24), q2 = P(t, 1.38);
      ctx.moveTo(q1.x - 2 * z, q1.y + 2 * z); ctx.lineTo(q2.x + 2 * z, q2.y - 2 * z);
      ctx.moveTo(q2.x - 2 * z, q2.y + 2 * z); ctx.lineTo(q1.x + 2 * z, q1.y - 2 * z);
    }
    ctx.stroke();

    // ---- 末端金属立柱 ----
    const base = r.worldToScreen(b.x, b.y, 0);
    const top = r.worldToScreen(b.x, b.y, postH);
    ctx.strokeStyle = '#3A4247';
    ctx.lineWidth = Math.max(1.6, 4.4 * z);
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    ctx.strokeStyle = '#8E9BA2';
    ctx.lineWidth = Math.max(0.8, 2.2 * z);
    ctx.beginPath();
    ctx.moveTo(base.x - 0.7 * z, base.y);
    ctx.lineTo(top.x - 0.7 * z, top.y);
    ctx.stroke();
    // 柱帽
    const cap = r.worldToScreen(b.x, b.y, postH + 0.05);
    ctx.beginPath();
    ctx.arc(cap.x, cap.y, Math.max(1.4, 2.6 * z), 0, Math.PI * 2);
    ctx.fillStyle = '#5C686E';
    ctx.fill();
    ctx.strokeStyle = '#2F363A';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  // 大门门柱：金属门柱 + 混凝土基座，顶端挂灯
  // ============================================================
  // 营地自动门：两扇金属推拉门叶
  // ============================================================
  drawCampGate(r) {
    const c = this.camp;
    if (!c || !c.gateA || !c.gateB) return;
    const open = Math.max(0, Math.min(1, this.gateOpen || 0));
    this.drawGateLeaf(r, c.gate, c.gateA, open);
    this.drawGateLeaf(r, c.gate, c.gateB, open);
    // 地面门槛警戒线
    if (open < 0.15) {
      const a = c.gateA, b = c.gateB;
      r.wline(0, 0, 0, [a.x, a.y, 0.05], [b.x, b.y, 0.05], 'rgba(220,180,60,0.75)', 2.2);
      r.wline(0, 0, 0, [a.x, a.y, 0.06], [b.x, b.y, 0.06], 'rgba(30,26,20,0.5)', 0.9);
    }
  }

  drawGateLeaf(r, G, P, open) {
    const dx = P.x - G.x, dy = P.y - G.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) return;
    const ux = dx / len, uy = dy / len;
    const t = open * (len - 0.05);
    const ix = G.x + ux * t, iy = G.y + uy * t;
    const ox = G.x + ux * (t + len), oy = G.y + uy * (t + len);
    const H = 1.72, Z0 = 0.24;
    const line = (x1, y1, z1, x2, y2, z2, col, w) =>
      r.wline(0, 0, 0, [x1, y1, z1], [x2, y2, z2], col, w);

    // 上下横梁
    line(ix, iy, Z0, ox, oy, Z0, '#3C464B', 3.4);
    line(ix, iy, H, ox, oy, H, '#465258', 3.2);
    line(ix, iy, H + 0.05, ox, oy, H + 0.05, 'rgba(180,196,202,0.5)', 1.2);
    // 竖栅
    for (let i = 0; i <= 6; i++) {
      const f = i / 6;
      const x = ix + (ox - ix) * f, y = iy + (oy - iy) * f;
      line(x, y, Z0, x, y, H, '#394348', 1.5);
    }
    // 中横杆 + 斜撑
    line(ix, iy, H * 0.55, ox, oy, H * 0.55, '#394348', 1.2);
    line(ix, iy, Z0 + 0.05, ox, oy, H - 0.05, 'rgba(92,104,110,0.85)', 1.3);
    // 门叶内侧的红色反光条，夜间更容易看清门是否关闭
    if (open < 0.4) {
      const a = 0.18 + open * 0.4;
      line(ix + (ox - ix) * a, iy + (oy - iy) * a, H * 0.68,
        ix + (ox - ix) * (a + 0.12), iy + (oy - iy) * (a + 0.12), H * 0.68,
        'rgba(224,74,58,0.85)', 2.4);
    }
  }

  // ============================================================
  // 营地加油点：油泵 + 标牌
  // ============================================================
  drawFuelPoint(r) {
    const p = this.fuelPoint;
    if (!p) return;
    const x = p.x, y = p.y;
    r.shadow(x, y, 1.15, 0.85, 0.42, 0);
    // 混凝土台
    r.box(x, y, 0, 1.6, 1.05, 0.12, '#8C8578', { outline: '#5E5A50', outlineWidth: 1 });
    // 加油机
    r.box(x - 0.32, y, 0.12, 0.56, 0.44, 1.0, '#D8B24C', { outline: '#8A6A1E' });
    r.box(x - 0.32, y, 0.78, 0.42, 0.05, 0.22, '#2A2620', { outline: '#141210', outlineWidth: 0.6, shadowAO: false });
    r.box(x + 0.32, y, 0.12, 0.46, 0.4, 0.62, '#B84A3A', { outline: '#7A2E26' });
    // 油管
    r.wline(x - 0.05, y + 0.26, 0.8, [0, 0, 0], [0.32, 0.42, -0.28], '#26261F', 2.4);
    // 标牌
    r.wline(x + 0.78, y - 0.58, 0, [0, 0, 0], [0, 0, 1.95], '#6E6A62', 2.2);
    r.box(x + 0.78, y - 0.58, 1.95, 0.94, 0.12, 0.58, '#3B2A1C', { outline: '#1F1710' });
    // 指示文字
    const lp = r.worldToScreen(x + 0.78, y - 0.6, 2.24);
    const ctx = r.ctx, z = r.camZoom;
    ctx.save();
    ctx.font = UI.font(Math.round(11 * z), true, '"PingFang SC", sans-serif');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFD86A';
    ctx.fillText('⛽ 加油', lp.x, lp.y);
    ctx.restore();
    if (r.nightK > 0.25) r.windowGlow(x + 0.78, y - 0.6, 2.15, 1.2);
  }

  // 眺望塔曳光弹 / 枪口闪光 / 命中火花（每发只活 0.12 秒）
  drawTowerShot(r, sh) {
    const ctx = r.ctx;
    const z = r.camZoom;
    const k = Math.max(0, sh.life / (sh.max || 0.12));
    const a = r.worldToScreen(sh.x0, sh.y0, sh.z0);
    const b = r.worldToScreen(sh.x1, sh.y1, 0.75);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // 曳光弹
    ctx.strokeStyle = 'rgba(255,232,150,' + (0.9 * k) + ')';
    ctx.lineWidth = 2.2 * z;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    // 枪口闪光
    const r1 = 15 * z;
    const g1 = ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, r1);
    g1.addColorStop(0, 'rgba(255,244,190,' + (0.95 * k) + ')');
    g1.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = g1;
    ctx.beginPath();
    ctx.arc(a.x, a.y, r1, 0, Math.PI * 2);
    ctx.fill();
    // 命中火花
    const r2 = 9 * z;
    const g2 = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, r2);
    g2.addColorStop(0, 'rgba(255,214,120,' + (0.85 * k) + ')');
    g2.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = g2;
    ctx.beginPath();
    ctx.arc(b.x, b.y, r2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawGatePost(r, g) {
    const ctx = r.ctx;
    const z = r.camZoom;
    const base = r.worldToScreen(g.x, g.y, 0);
    const top = r.worldToScreen(g.x, g.y, 1.95);
    ctx.save();
    ctx.lineCap = 'round';
    // 混凝土基座
    const fb = r.worldToScreen(g.x, g.y, 0.18);
    ctx.fillStyle = '#9B958A';
    ctx.beginPath();
    ctx.ellipse(base.x, fb.y, 7 * z, 3.6 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6E685E';
    ctx.lineWidth = 1;
    ctx.stroke();
    // 金属柱身
    ctx.strokeStyle = '#2E363B';
    ctx.lineWidth = 6.5 * z;
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    ctx.strokeStyle = '#96A3AA';
    ctx.lineWidth = 4.0 * z;
    ctx.beginPath();
    ctx.moveTo(base.x - 0.9 * z, base.y);
    ctx.lineTo(top.x - 0.9 * z, top.y);
    ctx.stroke();
    // 柱顶的刺铁丝箍
    const hoop = r.worldToScreen(g.x, g.y, 1.72);
    ctx.strokeStyle = 'rgba(214,222,226,0.8)';
    ctx.lineWidth = Math.max(0.8, 1.1 * z);
    ctx.beginPath();
    ctx.ellipse(hoop.x, hoop.y, 4.2 * z, 1.9 * z, 0, 0, Math.PI * 2);
    ctx.stroke();
    // 挂灯：绿色=已开，红色闪烁=识别到丧尸且关闭，琥珀=待机/动作中
    const lp = r.worldToScreen(g.x, g.y, 2.1);
    let lamp = '#FFE9A8';
    if ((this.gateOpen || 0) > 0.85) lamp = '#8FE38A';
    else if ((this.gateZombies || 0) > 0) {
      lamp = (Math.sin((this.clock || 0) * 9) > 0) ? '#FF5A4A' : '#7A2E26';
    }
    ctx.beginPath();
    ctx.arc(lp.x, lp.y, 4.4 * z, 0, Math.PI * 2);
    ctx.fillStyle = lamp;
    ctx.fill();
    ctx.strokeStyle = '#4A3220';
    ctx.lineWidth = 1.4 * z;
    ctx.stroke();
    ctx.restore();
  }

}

module.exports = { install(Target) {
  const src = WorldCampArt.prototype;
  const keys = Object.getOwnPropertyNames(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'constructor') Target.prototype[k] = src[k];
  }
} };
