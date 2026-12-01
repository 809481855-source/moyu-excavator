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
      // 绕建筑中心按整角度旋转屋顶，屋脊方向与旋转后的墙体一致
      return r.roofGable(p.x, p.y, wz, sx, sy, rise, col,
        Object.assign({}, opt, { angle: step * Math.PI / 2 }));
    };
    o.roofFlat = (wx, wy, wz, sx, sy, col, opt) => {
      const p = P(wx, wy);
      return r.roofFlat(p.x, p.y, wz, sx, sy, col,
        Object.assign({}, opt, { angle: step * Math.PI / 2 }));
    };
    o.roofPyramid = (wx, wy, wz, sx, sy, rise, col, opt) => {
      const p = P(wx, wy);
      return r.roofPyramid(p.x, p.y, wz, sx, sy, rise, col,
        Object.assign({}, opt, { angle: step * Math.PI / 2 }));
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
      // 屋顶几何随建筑朝向一起转（不能只换尺寸，否则屋脊方向会错）
      return r.roofGable(q.x, q.y, wz, sx, sy, rise, col, Object.assign({}, opt, { angle: ang }));
    };
    o.roofFlat = (wx, wy, wz, sx, sy, col, opt) => {
      const q = P(wx, wy);
      return r.roofFlat(q.x, q.y, wz, sx, sy, col, Object.assign({}, opt, { angle: ang }));
    };
    o.roofPyramid = (wx, wy, wz, sx, sy, rise, col, opt) => {
      const q = P(wx, wy);
      return r.roofPyramid(q.x, q.y, wz, sx, sy, rise, col, Object.assign({}, opt, { angle: ang }));
    };
    o.awning = (wx, wy, wz, sx, depth, a1, a2) => {
      const q = P(wx, wy);
      if (near90) return r.awning(q.x, q.y, wz, odd ? depth : sx, odd ? sx : depth, a1, a2);
      return r.awning(q.x, q.y, wz, sx, depth, a1, a2, { angle: ang });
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
    const showRight = r.faceShown ? r.faceShown('up') : true;

    // ---------- 细节绘制小工具（局部坐标，自动跟随建筑朝向） ----------
    // +v 墙面上的矩形：dy 为该墙面在局部 y 上的位置
    const faceY = (dy, u1, u2, z1, z2, fill, o) => r.wpoly(x, y, 0, [
      [u1, dy + (o || 0.006), z1], [u2, dy + (o || 0.006), z1],
      [u2, dy + (o || 0.006), z2], [u1, dy + (o || 0.006), z2]
    ], fill);
    // +u 墙面上的矩形
    const faceX = (dx, v1, v2, z1, z2, fill, o) => r.wpoly(x, y, 0, [
      [dx + (o || 0.006), v1, z1], [dx + (o || 0.006), v2, z1],
      [dx + (o || 0.006), v2, z2], [dx + (o || 0.006), v1, z2]
    ], fill);
    // 墙面竖线 / 横线
    const ribY = (dy, u, z1, z2, col, w) =>
      r.wline(x, y, 0, [u, dy + 0.005, z1], [u, dy + 0.005, z2], col, w);
    const ribX = (dx, v, z1, z2, col, w) =>
      r.wline(x, y, 0, [dx + 0.005, v, z1], [dx + 0.005, v, z2], col, w);
    // 地面污渍 / 车辙
    const stain = (wx, wy, rx, ry, col) => {
      const p = r.worldToScreen(wx, wy, 0.014);
      ctx.save();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rx * TILE_W * 0.5 * r.camZoom,
        ry * TILE_H * 0.5 * r.camZoom, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    // 墙面文字（门牌 / 箱号）
    const label = (wx, wy, wz, txt, col, size) => {
      const p = r.worldToScreen(wx, wy, wz);
      ctx.save();
      ctx.font = UI.font(Math.round((size || 8) * r.camZoom), true, '"PingFang SC", sans-serif');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = col || '#E8D6AE';
      ctx.fillText(txt, p.x, p.y);
      ctx.restore();
    };

    switch (s.kind) {
      // ---------- 工坊：金属棚 + 卷帘门 + 檐口 + 烟囱 + 屋顶通风 ----------
      case 'workshop': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.4, 1.75);
        r.shadow(x, y, hsx * 1.08, hsy * 1.08, 0.4, 0);
        // 混凝土散水地坪（比棚体大一圈，边缘是压出来的）
        r.box(x, y, 0, w + 0.45, d + 0.45, 0.1, '#9C968B',
          { outline: '#6C665C', outlineWidth: 1, rim: false });
        r.wline(x, y, 0, [-hsx - 0.2, hsy + 0.22, 0.1], [hsx + 0.2, hsy + 0.22, 0.1],
          'rgba(70,64,56,0.35)', 1.4);
        // 棚体
        r.box(x, y, 0.1, w, d, 1.3, '#8C9498', { outline: '#616A6E' });
        // 波纹板竖纹 / 墙裙 / 墙裙亮边
        for (let i = -4; i <= 4; i++) ribY(hsy, i * 0.25, 0.16, 1.36, 'rgba(26,30,32,0.13)', 1);
        faceY(hsy, -hsx, hsx, 0.12, 0.44, 'rgba(92,100,104,0.55)');
        faceY(hsy, -hsx, hsx, 0.44, 0.475, 'rgba(232,234,230,0.25)');
        // 双坡屋顶 + 檐口木条 + 屋脊压条
        r.roofGable(x, y, 1.4, w, d, 0.52, '#8D6A46', { overhang: 0.24, corrugationCount: 5 });
        r.wline(x, y, 0, [-hsx - 0.12, hsy + 0.12, 1.4], [hsx + 0.12, hsy + 0.12, 1.4],
          'rgba(76,54,32,0.7)', 1.8);
        r.wline(x, y, 0, [-hsx - 0.12, hsy + 0.12, 1.5], [hsx + 0.12, hsy + 0.12, 1.5],
          'rgba(48,34,20,0.42)', 1.2);
        // 屋顶通风帽 + 排气管
        r.cylinder(x - 0.62, y - 0.3, 1.66, 0.17, 0.3, '#8E979B');
        r.cylinder(x - 0.62, y - 0.3, 1.96, 0.23, 0.07, '#69737A');
        r.wline(x, y, 0, [0.52, -0.5, 1.42], [0.52, -0.5, 1.86], '#7E878B', 1.6);
        // 烟囱 + 管帽 + 拉索
        r.box(x + 0.8, y - 0.42, 1.7, 0.22, 0.22, 0.95, '#6E7478', { outline: '#4C5256' });
        r.box(x + 0.8, y - 0.42, 2.65, 0.32, 0.32, 0.08, '#4E5458',
          { outline: '#33383C', outlineWidth: 0.8, rim: false });
        r.wline(x, y, 0, [0.8, -0.42, 2.42], [1.28, -0.06, 1.42], 'rgba(70,76,80,0.72)', 1);
        // 卷帘门：门框立柱 + 门楣 + 帘片 + 门牌
        faceY(hsy, -0.86, -0.8, 0.12, 0.92, '#62696D');
        faceY(hsy, -0.1, -0.04, 0.12, 0.92, '#62696D');
        faceY(hsy, -0.86, -0.04, 0.92, 0.96, '#525A5E');
        door(hsy, -0.45, 0.74, 0.78, '#33261A');
        for (let z = 0.22; z < 0.8; z += 0.12) {
          faceY(hsy, -0.79, -0.11, z, z + 0.032, 'rgba(18,14,10,0.24)', 0.008);
        }
        // 卷帘门上的门头字（直接刷在门帘上，不会因朝向变化跑位）
        faceY(hsy, -0.8, -0.1, 0.58, 0.64, 'rgba(20,16,12,0.35)', 0.01);
        label(x - 0.45, y + hsy + 0.02, 0.49, '工坊', '#E8CF9A', 7);
        // 窗 + 窗上雨棚
        win(hsy, 0.62, 0.5, 0.4, 0.62, lit);
        r.awning(x + 0.62, y + hsy - 0.02, 1.06, 0.62, 0.3, '#57696E', '#3E4C51');
        // 门灯
        r.box(x - 0.02, y + hsy - 0.14, 1.3, 0.14, 0.16, 0.12, '#C8B26A',
          { outline: '#8E7A3A', outlineWidth: 0.6, rim: false });
        if (lit) r.windowGlow(x - 0.02, y + hsy + 0.06, 1.3, 0.7);
        // 右墙外挂配电箱 + 落水管
        if (showRight) {
          r.box(x + hsx + 0.07, y - 0.3, 0.62, 0.14, 0.34, 0.42, '#7E888C',
            { outline: '#525A5E' });
          faceX(hsx + 0.14, -0.42, -0.18, 0.7, 0.94, 'rgba(228,230,224,0.28)');
          r.wline(x, y, 0, [hsx + 0.1, -0.3, 0.42], [hsx + 0.02, -0.3, 0.14],
            'rgba(48,52,54,0.7)', 1.4);
        }
        r.wline(x, y, 0, [hsx + 0.03, hsy + 0.02, 0.12], [hsx + 0.03, hsy + 0.02, 1.36],
          '#5A646A', 1.8);
        // 地面：油渍 / 工作台 / 轮胎 / 木料堆
        stain(x - 0.4, y + hsy + 0.55, 0.72, 0.34, 'rgba(46,42,36,0.2)');
        r.box(x - hsx - 0.52, y + 0.42, 0, 0.92, 0.54, 0.46, '#9A7448',
          { outline: '#6A4C2A' });
        r.wline(x, y, 0.46, [-hsx - 0.98, 0.42, 0], [-hsx - 0.06, 0.42, 0],
          'rgba(58,44,28,0.55)', 1.4);
        r.box(x - hsx - 0.52, y + 1.05, 0, 0.86, 0.34, 0.1, '#A8815A',
          { outline: '#6E5030', outlineWidth: 0.7, rim: false });
        r.tires(x + hsx + 0.52, y + 0.68, 0, 2);
        r.crate(x + hsx + 0.64, y - 0.4, 0, 0.4);
        break;
      }
      // ---------- 仓库：两只集装箱叠放 + 角柱 + 锁杆 + 托盘货 ----------
      case 'storage': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.4, 1.95);
        r.shadow(x, y, hsx * 1.09, hsy * 1.09, 0.4, 0);
        // 碎石堆场地坪
        r.box(x, y, 0, w + 0.45, d + 0.45, 0.08, '#8E877A',
          { outline: '#645E52', outlineWidth: 0.9, rim: false });
        // 下层集装箱
        r.box(x - 0.1, y + 0.25, 0.08, 2.3, 1.5, 1.04, '#7E8C64', { outline: '#5A6448' });
        for (let i = -3; i <= 3; i++) ribY(1.0, i * 0.3, 0.14, 1.1, 'rgba(30,38,24,0.16)', 1.1);
        // 两端角柱 + 顶角吊件
        faceY(1.0, -1.26, -1.16, 0.1, 1.12, 'rgba(52,60,42,0.8)');
        faceY(1.0, 0.96, 1.06, 0.1, 1.12, 'rgba(52,60,42,0.8)');
        for (const cu of [-1.2, 1.0]) {
          r.box(x - 0.1 + cu, y + 0.25, 1.12, 0.14, 0.14, 0.09, '#5A6244',
            { outline: '#3E442E', outlineWidth: 0.7, rim: false });
        }
        // 箱门锁杆 + 锁扣
        for (const u of [-0.64, -0.14]) {
          ribY(1.0, u, 0.16, 1.1, '#5C6650', 2);
          r.box(x - 0.1 + u, y + 1.0, 0.5, 0.06, 0.1, 0.16, '#4E5642',
            { outline: '#333A28', outlineWidth: 0.5, rim: false });
        }
        r.wline(x, y, 0, [-0.88, 1.005, 0.14], [-0.88, 1.005, 1.09],
          'rgba(28,34,22,0.55)', 1);
        // 上层集装箱
        r.box(x + 0.2, y - 0.55, 1.12, 2.0, 1.25, 0.95, '#A2653C', { outline: '#74472A' });
        for (let i = -3; i <= 3; i++) {
          ribY(0.075, 0.2 + i * 0.28, 1.16, 2.02, 'rgba(58,30,14,0.15)', 1.1);
        }
        // 上层箱体与下层顶面的接触阴影
        r.wline(x, y, 1.122, [-0.8, 0.075, 0], [1.2, 0.075, 0],
          'rgba(28,36,22,0.42)', 2.6);
        // 箱号牌
        faceY(0.085, -0.28, 0.66, 1.5, 1.7, '#3E2A18', 0.01);
        label(x + 0.2, y + 0.09, 1.6, 'CS-118', '#E4CB9C', 7);
        // 顶部吊角件
        for (const cu of [-0.76, 1.16]) {
          r.box(x + 0.2 + cu, y - 0.55, 2.07, 0.13, 0.13, 0.08, '#7A4A2C',
            { outline: '#4E2C16', outlineWidth: 0.6, rim: false });
        }
        // 托盘 + 缠膜货垛
        r.box(x + 1.74, y + 0.55, 0.02, 0.72, 0.56, 0.12, '#8A6A44',
          { outline: '#5A4228', outlineWidth: 0.7, rim: false });
        r.cylinder(x + 1.74, y + 0.55, 0.14, 0.3, 0.5, '#C8CFC8');
        r.cylinder(x + 1.74, y + 0.55, 0.64, 0.2, 0.06, '#B4BCB4');
        // 散货：木箱 + 油桶
        r.crate(x + hsx + 0.18, y - 0.5, 0, 0.4);
        r.crate(x + hsx + 0.34, y + 1.02, 0, 0.34);
        r.barrel(x - hsx - 0.42, y - 0.1, 0, '#8C5A3C');
        r.barrel(x - hsx - 0.46, y + 0.34, 0, '#5E7A86');
        // 叉车辙 + 油污
        stain(x + 0.3, y + 1.62, 0.94, 0.3, 'rgba(60,54,44,0.13)');
        stain(x - 0.6, y + 1.5, 0.4, 0.2, 'rgba(42,38,32,0.16)');
        break;
      }
      // ---------- 宿舍：木屋 + 亮窗 + 门廊 ----------
      case 'dorm': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.4, 1.85);
        r.shadow(x, y, hsx * 1.07, hsy * 1.07, 0.4, 0);
        // 木地台
        r.box(x, y, 0, w + 0.2, d + 0.2, 0.1, '#8A6A48',
          { outline: '#5C4228', outlineWidth: 0.9, rim: false });
        r.box(x, y, 0.1, w - 0.15, d - 0.1, 1.25, '#B08A60', { outline: '#84633F' });
        // 木板横缝 + 两端角柱
        for (let z = 0.34; z < 1.34; z += 0.24) {
          r.wline(x, y, 0, [-hsx + 0.08, hsy - 0.046, z], [hsx - 0.08, hsy - 0.05, z],
            'rgba(90,64,38,0.3)', 1);
        }
        faceY(hsy - 0.05, -hsx + 0.04, -hsx + 0.14, 0.1, 1.35, 'rgba(122,88,52,0.85)');
        faceY(hsy - 0.05, hsx - 0.14, hsx - 0.04, 0.1, 1.35, 'rgba(122,88,52,0.85)');
        // 屋顶 + 檐口压条
        r.roofGable(x, y, 1.35, w, d, 0.62, '#A65B45', { overhang: 0.26, corrugationCount: 6 });
        r.wline(x, y, 0, [-hsx - 0.13, hsy + 0.09, 1.35], [hsx + 0.13, hsy + 0.09, 1.35],
          'rgba(70,42,28,0.62)', 1.7);
        // 屋顶烟管
        r.cylinder(x + 0.56, y - 0.5, 1.7, 0.1, 0.42, '#8E7A64');
        r.cylinder(x + 0.56, y - 0.5, 2.12, 0.14, 0.06, '#6A5A48');
        // 窗 + 窗台花箱
        win(hsy - 0.05, 0.55, 0.56, 0.44, 0.58, lit);
        r.box(x + 0.55, y + hsy + 0.05, 0.46, 0.62, 0.2, 0.16, '#7A5A3C',
          { outline: '#4E3A24', outlineWidth: 0.7 });
        for (let i = -1; i <= 1; i++) {
          r.box(x + 0.55 + i * 0.18, y + hsy + 0.07, 0.62, 0.1, 0.1, 0.14, '#5E8B3A',
            { outline: '#3E6024', outlineWidth: 0.5, rim: false, shadowAO: false });
        }
        // 门 + 门框 + 门楣 + 台阶
        faceY(hsy - 0.05, -0.89, -0.83, 0.1, 1.12, '#6E4E32');
        faceY(hsy - 0.05, -0.27, -0.21, 0.1, 1.12, '#6E4E32');
        faceY(hsy - 0.05, -0.89, -0.21, 1.12, 1.19, '#5E4128');
        door(hsy - 0.05, -0.55, 0.62, 1.02, '#4A3524');
        r.stairs(x - 0.55, y + hsy + 0.5, 0, 0, -1, 2, 0.72, 0.08, 0.18, '#9C8464');
        // 门廊：立柱 + 柱脚
        for (const px of [-0.34, 0.34]) {
          r.box(x + px, y + hsy + 0.44, 0, 0.1, 0.1, 1.14, '#8B6B44',
            { outline: '#5C4224', outlineWidth: 0.6 });
          r.box(x + px, y + hsy + 0.44, 0, 0.18, 0.18, 0.08, '#6E5436',
            { outline: '#4A3622', outlineWidth: 0.6, rim: false });
        }
        // 门廊雨棚
        r.awning(x, y + hsy - 0.05, 1.2, 0.7, 0.52, '#C8AE82', '#9C7A52');
        // 门灯
        r.box(x + 0.02, y + hsy - 0.14, 1.26, 0.12, 0.14, 0.12, '#C8B26A',
          { outline: '#8E7A3A', outlineWidth: 0.6, rim: false });
        if (lit) r.windowGlow(x + 0.02, y + hsy + 0.06, 1.26, 0.62);
        // 晾衣绳：两根木桩 + 衣物
        r.wline(x, y, 0, [-hsx - 0.42, hsy + 0.9, 0], [-hsx - 0.42, hsy + 0.9, 1.24],
          '#6E5638', 1.8);
        r.wline(x, y, 0, [hsx + 0.5, hsy + 1.0, 0], [hsx + 0.5, hsy + 1.0, 1.18],
          '#6E5638', 1.8);
        r.wline(x, y, 0, [-hsx - 0.42, hsy + 0.9, 1.22], [hsx + 0.5, hsy + 1.0, 1.16],
          'rgba(214,206,184,0.65)', 1);
        const cloths = [
          [-0.5, '#C8B88E', 0.26], [-0.06, '#7E94A0', 0.22], [0.34, '#B2705E', 0.24]
        ];
        for (const cth of cloths) {
          faceY(hsy + 0.95, cth[0] - cth[2] / 2, cth[0] + cth[2] / 2, 0.9, 1.18, cth[1], 0.002);
          r.wline(x, y, 0, [cth[0] - 0.06, hsy + 0.95, 1.18], [cth[0] - 0.06, hsy + 0.95, 1.23],
            'rgba(180,170,150,0.7)', 1.1);
          r.wline(x, y, 0, [cth[0] + 0.06, hsy + 0.95, 1.18], [cth[0] + 0.06, hsy + 0.95, 1.22],
            'rgba(180,170,150,0.7)', 1.1);
        }
        r.barrel(x - hsx - 0.34, y + 0.66, 0, '#5A6E72');
        r.crate(x - hsx - 0.62, y + 1.5, 0, 0.36);
        break;
      }
      // ---------- 厨房：棚子 + 烟囱 + 长桌 ----------
      case 'kitchen': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.4, 1.62);
        r.shadow(x, y, hsx * 1.07, hsy * 1.07, 0.4, 0);
        // 砖砌地台 + 墙身 + 砖缝
        r.box(x, y, 0, 2.6, 1.95, 0.1, '#9A8A70',
          { outline: '#6A5C46', outlineWidth: 0.9, rim: false });
        r.box(x, y, 0.1, 2.4, 1.8, 1.15, '#C2A276', { outline: '#8E7048' });
        for (let z = 0.28; z < 1.24; z += 0.19) {
          r.wline(x, y, 0, [-1.2, hsy + 0.004, z], [1.2, hsy, z], 'rgba(122,92,58,0.22)', 1);
        }
        // 错缝砖的竖缝
        for (let row = 0; row < 6; row++) {
          const z0 = 0.1 + row * 0.19;
          for (let u = -1.08 + (row % 2) * 0.14; u < 1.14; u += 0.28) {
            ribY(hsy, u, z0, z0 + 0.19, 'rgba(122,92,58,0.16)', 1);
          }
        }
        // 平屋顶 + 女儿墙
        r.roofFlat(x, y, 1.25, 2.5, 1.9, '#8E6A45', { thickness: 0.1, parapetHeight: 0.14 });
        // 屋面：排油烟罩 + 风管 + 水箱
        r.box(x + 0.58, y - 0.28, 1.37, 0.52, 0.42, 0.34, '#8A9296', { outline: '#5A6266' });
        r.cylinder(x + 0.58, y - 0.28, 1.71, 0.12, 0.36, '#7A8488');
        r.cylinder(x + 0.58, y - 0.28, 2.07, 0.16, 0.06, '#5E686C');
        r.cylinder(x - 0.58, y - 0.4, 1.37, 0.32, 0.46, '#B2B8BA');
        r.cylinder(x - 0.58, y - 0.4, 1.83, 0.2, 0.05, '#939B9E');
        // 门 + 门框 + 菜单牌
        faceY(hsy, 0.02, 0.08, 0.1, 1.2, '#6A4C2C');
        faceY(hsy, -0.28, -0.22, 0.1, 1.2, '#6A4C2C');
        faceY(hsy, -0.28, 0.08, 1.2, 1.26, '#5A3E22');
        door(hsy, -0.1, 0.76, 0.96, '#33261A');
        faceY(hsy, 0.16, 0.66, 0.9, 1.08, '#33302A', 0.012);
        label(x + 0.41, y + hsy + 0.02, 0.99, '食堂', '#F0D79B', 7);
        // 门面雨棚
        r.awning(x, y + hsy - 0.05, 1.16, 1.9, 0.5, '#D8B24C', '#B68A2A');
        // 挂灯串：檐下一串灯泡
        r.wline(x, y, 0, [-1.24, hsy + 0.06, 1.28], [1.24, hsy + 0.06, 1.28],
          'rgba(52,42,30,0.7)', 1);
        for (let i = -2; i <= 2; i++) {
          const bp = r.worldToScreen(x + i * 0.5, y + hsy + 0.07, 1.22);
          ctx.beginPath();
          ctx.arc(bp.x, bp.y, Math.max(1.4, 2.4 * r.camZoom), 0, Math.PI * 2);
          ctx.fillStyle = lit ? '#FFD98A' : '#E4D2A6';
          ctx.fill();
        }
        // 前场：长桌 + 两条长凳
        r.box(x + 0.3, y + 2.0, 0.66, 1.12, 0.56, 0.08, '#A8815A',
          { outline: '#6E5030', outlineWidth: 0.8 });
        for (const tx of [-0.2, 0.8]) {
          for (const ty of [1.78, 2.22]) {
            r.box(x + 0.3 + tx, y + ty, 0, 0.06, 0.06, 0.66, '#7A5A3C',
              { outline: '#4E3A24', outlineWidth: 0.5, rim: false });
          }
        }
        r.box(x + 0.3, y + 1.5, 0.4, 1.04, 0.22, 0.06, '#9C7A52',
          { outline: '#66492C', outlineWidth: 0.7, rim: false });
        r.box(x + 0.3, y + 2.48, 0.4, 1.04, 0.22, 0.06, '#9C7A52',
          { outline: '#66492C', outlineWidth: 0.7, rim: false });
        // 洗菜桶 + 来自墙面的水管 + 水渍
        r.barrel(x - hsx - 0.42, y + 0.7, 0, '#5A8E9C');
        r.wline(x, y, 0, [-hsx - 0.42, 1.02, 0.72], [-hsx - 0.06, 1.02, 0.9], '#7E878B', 1.4);
        r.wline(x, y, 0, [-hsx - 0.42, 1.02, 0.55], [-hsx - 0.42, 1.02, 0.6], '#5E686C', 1.2);
        stain(x - 0.85, y + 1.5, 0.48, 0.22, 'rgba(52,60,58,0.18)');
        // 菜筐 + 木箱
        r.box(x + hsx + 0.55, y + 0.45, 0, 0.9, 0.55, 0.4, '#9A7448', { outline: '#6A4C2A' });
        r.box(x - hsx - 0.45, y + 1.55, 0, 0.5, 0.5, 0.34, '#8C9498', { outline: '#606A6E' });
        break;
      }
      // ---------- 菜园：围栏 + 土垄 + 幼苗 ----------
      case 'garden': {
        r.shadow(x, y, hsx * 1.12, hsy * 1.12, 0.3, 0);
        // 抬高的木框苗床
        r.box(x, y, 0, 2.5, 1.9, 0.12, '#6E5232',
          { outline: '#4C3820', outlineWidth: 0.8, rim: false });
        r.box(x, y, 0.12, 2.4, 1.8, 0.1, '#8A6A44',
          { outline: '#60482C', outlineWidth: 0.8, rim: false });
        // 苗床四周的木挡板
        r.box(x, y + hsy, 0, 2.5, 0.12, 0.24, '#9A7448',
          { outline: '#66492C', outlineWidth: 0.7, rim: false });
        r.box(x - hsx, y, 0, 0.12, 1.9, 0.24, '#8A6A44',
          { outline: '#5C4228', outlineWidth: 0.7, rim: false });
        r.box(x + hsx, y, 0, 0.12, 1.9, 0.24, '#A07A4C',
          { outline: '#6A4C2A', outlineWidth: 0.7, rim: false });
        for (let i = -1; i <= 1; i++) {
          r.box(x, y + i * 0.5, 0.22, 2.15, 0.3, 0.1, '#6E5232',
            { outline: '#4C3820', outlineWidth: 0.7, rim: false, shadowAO: false });
          for (let k = -2; k <= 2; k++) {
            r.box(x + k * 0.42, y + i * 0.5, 0.32, 0.16, 0.16, 0.14, '#5E8B3A',
              { outline: '#3E6024', outlineWidth: 0.6, rim: false, shadowAO: false });
          }
        }
        // 豆架：竹竿 + 横杆（中间那条垄）
        for (const bu of [-0.42, 0, 0.42]) {
          r.wline(x, y, 0.3, [bu, 0, 0], [bu + 0.04, 0, 1.05], '#C8B078', 1.4);
        }
        r.wline(x, y, 0.95, [-0.46, 0, 0], [0.48, 0, 0], '#C8B078', 1.2);
        r.wline(x, y, 0.7, [-0.46, 0, 0], [0.48, 0, 0], '#C8B078', 1.1);
        // 铁丝网围栏（后左两面）
        r.fence(x - hsx, y - hsy, x - hsx, y + hsy, 0.72, '#8E9AA0');
        r.fence(x + hsx, y - hsy, x + hsx, y + hsy, 0.72, '#8E9AA0');
        // 前侧围栏留出入口 + 木门框
        r.fence(x - hsx, y + hsy, x - 0.5, y + hsy, 0.72, '#8E9AA0');
        r.fence(x + 0.62, y + hsy, x + hsx, y + hsy, 0.72, '#8E9AA0');
        for (const gu of [-0.5, 0.62]) {
          r.box(x + gu, y + hsy, 0, 0.1, 0.1, 0.86, '#8B6B44',
            { outline: '#5C4224', outlineWidth: 0.6 });
          r.box(x + gu, y + hsy, 0.86, 0.14, 0.14, 0.07, '#6E5436',
            { outline: '#4A3622', outlineWidth: 0.5, rim: false });
        }
        // 半开的木栅门（沿门轴外摆）
        r.wline(x, y, 0.1, [0.62, hsy, 0], [0.62, hsy + 0.62, 0], '#8B6B44', 2.2);
        r.wline(x, y, 0.62, [0.62, hsy, 0], [0.62, hsy + 0.62, 0], '#8B6B44', 1.8);
        r.wline(x, y, 0.36, [0.62, hsy, 0], [0.62, hsy + 0.62, 0], '#8B6B44', 1.4);
        r.wline(x, y, 0.1, [0.62, hsy + 0.05, 0], [0.62, hsy + 0.55, 0.54], 'rgba(94,68,42,0.9)', 1.2);
        // 木牌：菜园
        r.wline(x, y, 0, [-hsx - 0.32, hsy + 0.35, 0], [-hsx - 0.32, hsy + 0.35, 1.15],
          '#7A5A3A', 2);
        r.wpoly(x, y, 0, [
          [-hsx - 0.72, hsy + 0.35, 0.82], [-hsx + 0.08, hsy + 0.35, 0.82],
          [-hsx + 0.08, hsy + 0.35, 1.12], [-hsx - 0.72, hsy + 0.35, 1.12]
        ], '#A8815A', { stroke: '#66492C', lineWidth: 0.9 });
        label(x - hsx - 0.32, y + hsy + 0.36, 0.97, '菜园', '#3E2C18', 7);
        // 洒水壶 + 水管 + 水桶
        r.cylinder(x + hsx + 0.42, y + 0.42, 0, 0.16, 0.34, '#8A9498');
        r.wline(x, y, 0.28, [hsx + 0.42, 0.42, 0], [hsx + 0.78, 0.42, 0.42], '#8A9498', 1.4);
        r.barrel(x - hsx - 0.4, y + 0.7, 0, '#5A8E9C');
        r.wline(x, y, 0.04, [-hsx - 0.4, 0.7, 0], [-hsx - 0.1, 1.2, 0.02], 'rgba(58,74,78,0.75)', 1.2);
        // 堆肥箱 + 锄头
        r.crate(x + hsx + 0.62, y - 0.75, 0, 0.46, '#6E5232');
        r.box(x + hsx + 0.62, y - 0.75, 0.4, 0.5, 0.5, 0.08, '#54401F',
          { outline: '#33260F', outlineWidth: 0.6, rim: false });
        r.wline(x, y, 0, [-hsx - 0.5, hsy - 0.35, 0], [-hsx - 0.62, hsy - 0.35, 0.92],
          '#7A5A3A', 1.4);
        r.box(x - hsx - 0.63, y + hsy - 0.35, 0.92, 0.2, 0.1, 0.08, '#6E7478',
          { outline: '#4C5256', outlineWidth: 0.5, rim: false });
        break;
      }
      // ---------- 医疗室：白墙 + 红十字 + 屋顶灯箱 + 担架 + 氧气瓶 ----------
      case 'infirmary': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.4, 1.7);
        r.shadow(x, y, hsx * 1.07, hsy * 1.07, 0.4, 0);
        // 混凝土台阶地坪
        r.box(x, y, 0, 2.6, 2.1, 0.1, '#B4AC9C',
          { outline: '#847C6C', outlineWidth: 0.9, rim: false });
        r.box(x, y, 0.1, 2.4, 1.9, 1.2, '#E4DDCE', { outline: '#A89E8C' });
        // 下部浅蓝墙裙
        faceY(hsy, -hsx, hsx, 0.1, 0.44, 'rgba(150,176,186,0.55)');
        faceY(hsy, -hsx, hsx, 0.44, 0.475, 'rgba(238,242,244,0.5)');
        // 屋顶 + 檐口 + 屋脊
        r.roofGable(x, y, 1.3, 2.4, 1.9, 0.46, '#B9524A',
          { overhang: 0.22, corrugationCount: 5 });
        r.wline(x, y, 0, [-hsx - 0.11, hsy + 0.12, 1.3], [hsx + 0.11, hsy + 0.12, 1.3],
          'rgba(88,38,32,0.5)', 1.6);
        // 红十字
        faceY(hsy, -0.1, 0.1, 0.62, 1.02, '#C8433A', 0.008);
        faceY(hsy, -0.26, 0.26, 0.74, 0.9, '#C8433A', 0.007);
        faceY(hsy, -0.29, 0.29, 0.6, 1.04, 'rgba(240,236,228,0.5)', 0.004);
        // 屋顶十字灯箱
        r.box(x - 0.55, y - 0.4, 1.68, 0.3, 0.26, 0.3, '#F2EEE4',
          { outline: '#B0A896', outlineWidth: 0.7 });
        faceY(-0.26, -0.72, -0.38, 1.72, 1.92, 'rgba(200,67,58,0.9)', 0.008);
        if (lit) r.windowGlow(x - 0.55, y - 0.4, 1.84, 1.2);
        // 门 + 门框 + 台阶
        faceY(hsy, 0.46, 0.52, 0.1, 1.12, '#7E8C94');
        faceY(hsy, 1.08, 1.14, 0.1, 1.12, '#7E8C94');
        faceY(hsy, 0.46, 1.14, 1.12, 1.2, '#6E7C84');
        door(hsy, 0.78, 0.6, 1.0, '#4A5A62');
        faceY(hsy, 0.62, 0.94, 0.28, 0.5, 'rgba(190,214,222,0.5)', 0.01);
        r.stairs(x + 0.78, y + hsy + 0.58, 0, 0, -1, 2, 0.86, 0.07, 0.18, '#B4AC9C');
        // 门头雨棚 + 门灯
        r.awning(x, y + hsy - 0.05, 1.2, 0.7, 0.5, '#DCE4E8', '#AEBCC4');
        r.box(x + 1.22, y + hsy - 0.12, 1.22, 0.12, 0.14, 0.12, '#C8B26A',
          { outline: '#8E7A3A', outlineWidth: 0.6, rim: false });
        // 外挂空调 + 落水管
        if (showRight) {
          r.acUnit(x + hsx + 0.11, y - 0.1, 0.62, 0.34);
          r.wline(x, y, 0, [hsx + 0.05, -0.42, 0.1], [hsx + 0.05, -0.42, 1.24],
            '#8E9498', 1.6);
        }
        // 靠墙的折叠担架
        r.box(x - hsx - 0.34, y + 0.1, 0.56, 0.1, 1.0, 0.06, '#C8C2B4',
          { outline: '#8E8778', outlineWidth: 0.7, rim: false });
        r.wline(x, y, 0.56, [-hsx - 0.34, -0.4, 0], [-hsx - 0.34, 0.42, 0], 'rgba(120,124,128,0.9)', 1.6);
        r.wline(x, y, 0, [-hsx - 0.34, 0.46, 0], [-hsx - 0.34, 0.46, 0.9], '#9AA0A4', 1.4);
        r.wline(x, y, 0, [-hsx - 0.34, -0.44, 0], [-hsx - 0.34, -0.44, 0.9], '#9AA0A4', 1.4);
        // 两只氧气瓶 + 医疗废物桶
        r.cylinder(x + hsx + 0.34, y + 0.72, 0, 0.12, 0.72, '#5E8E7A');
        r.cylinder(x + hsx + 0.34, y + 0.72, 0.72, 0.06, 0.12, '#8E9498');
        r.cylinder(x + hsx + 0.62, y + 0.62, 0, 0.12, 0.62, '#6A9A86');
        r.barrel(x + hsx + 0.2, y + 1.2, 0, '#B24A3C');
        stain(x - 0.9, y + hsy + 0.5, 0.4, 0.2, 'rgba(60,64,66,0.13)');
        break;
      }
      // ---------- 水塔：四腿 + 斜撑 + 平台护栏 + 爬梯 + 管路阀门 ----------
      case 'water': {
        r.castShadow(x - 1, y - 1, x + 1, y + 1, 0.35, 2.6);
        r.shadow(x, y, 1.05, 0.85, 0.35, 0);
        // 四个混凝土独立基础
        for (const sx2 of [-1, 1]) {
          for (const sy2 of [-1, 1]) {
            r.box(x + sx2 * 0.62, y + sy2 * 0.62, 0, 0.34, 0.34, 0.24, '#A8A294',
              { outline: '#726C60', outlineWidth: 0.8, rim: false });
          }
        }
        // 塔腿
        for (const sx2 of [-1, 1]) {
          for (const sy2 of [-1, 1]) {
            r.wline(x, y, 0, [sx2 * 0.62, sy2 * 0.62, 0.2], [sx2 * 0.5, sy2 * 0.5, 2.1], '#6E6252', 2.4);
          }
        }
        // 两道水平箍 + 交叉斜撑
        for (const zz of [0.8, 1.5]) {
          const k = 1 - (zz / 2.1) * 0.16;
          r.wline(x, y, zz, [-0.62 * k, -0.62 * k, 0], [0.62 * k, -0.62 * k, 0], 'rgba(96,86,72,0.75)', 1.2);
          r.wline(x, y, zz, [-0.62 * k, 0.62 * k, 0], [0.62 * k, 0.62 * k, 0], 'rgba(96,86,72,0.75)', 1.2);
          r.wline(x, y, zz, [-0.62 * k, -0.62 * k, 0], [-0.62 * k, 0.62 * k, 0], 'rgba(96,86,72,0.55)', 1.1);
          r.wline(x, y, zz, [0.62 * k, -0.62 * k, 0], [0.62 * k, 0.62 * k, 0], 'rgba(96,86,72,0.55)', 1.1);
        }
        r.wline(x, y, 0, [-0.6, 0.6, 0.24], [0.6, -0.6, 1.9], 'rgba(88,78,64,0.7)', 1.3);
        r.wline(x, y, 0, [0.6, 0.6, 0.24], [-0.6, -0.6, 1.9], 'rgba(88,78,64,0.7)', 1.3);
        // 平台 + 护栏
        r.box(x, y, 2.1, 1.6, 1.6, 0.1, '#7E7262', { outline: '#544A3C', outlineWidth: 0.8 });
        r.railing(x, y + 0.72, 2.2, 1.5, 0.1, 0.48, '#7A7160');
        r.railing(x + 0.72, y, 2.2, 0.1, 1.5, 0.42, '#7A7160');
        // 水箱 + 箍带 + 顶盖 + 通气帽
        r.cylinder(x, y, 2.2, 0.72, 1.0, '#AEB6BA');
        for (const zz of [2.46, 2.76, 3.06]) {
          r.wline(x, y, zz, [-0.7, 0, 0], [0.7, 0, 0], 'rgba(92,102,106,0.55)', 1.4);
        }
        r.cylinder(x, y, 3.2, 0.52, 0.16, '#8E979B');
        r.cylinder(x, y, 3.36, 0.12, 0.14, '#6E777B');
        // 出水立管 + 阀门手轮
        r.wline(x + 0.66, y + 0.34, 0, [0, 0, 2.24], [0, 0, 0.5], '#6E7478', 2.2);
        r.wline(x + 0.66, y + 0.34, 0.5, [0, 0, 0], [0.44, 0.3, 0], '#6E7478', 2);
        const vp = r.worldToScreen(x + 0.66, y + 0.36, 1.1);
        ctx.beginPath();
        ctx.arc(vp.x, vp.y, Math.max(2.2, 3.4 * r.camZoom), 0, Math.PI * 2);
        ctx.strokeStyle = '#B84A3A';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        // 水位标尺
        faceY(0.74, -0.16, -0.06, 2.3, 3.1, 'rgba(236,238,232,0.8)', 0.01);
        for (let i = 0; i < 6; i++) {
          faceY(0.74, -0.16, i % 2 ? -0.11 : -0.08, 2.35 + i * 0.12, 2.39 + i * 0.12,
            'rgba(52,58,60,0.8)', 0.012);
        }
        // 地面水渍 + 水桶
        stain(x + 0.1, y + 1.15, 0.6, 0.26, 'rgba(48,66,70,0.16)');
        r.barrel(x - 0.95, y + 0.75, 0, '#5A8E9C');
        break;
      }
      // ---------- 炼油：卧式罐 + 管道 + 火光 ----------
      case 'refinery': {
        r.castShadow(x - hsx, y - hsy, x + hsx, y + hsy, 0.42, 1.62);
        r.shadow(x, y, hsx * 1.07, hsy * 1.07, 0.4, 0);
        // 带围堰的混凝土台
        r.box(x, y, 0, 2.4, 1.8, 0.2, '#8A7C64', { outline: '#5E5442', outlineWidth: 0.9 });
        r.box(x, y + hsy, 0, 2.4, 0.12, 0.34, '#9A8C74',
          { outline: '#66594A', outlineWidth: 0.7, rim: false });
        r.box(x, y - hsy, 0, 2.4, 0.12, 0.34, '#7E7058',
          { outline: '#57493A', outlineWidth: 0.7, rim: false });
        // 卧式储罐 ×2：罐身 + 加强环 + 鞍座
        r.cylinder(x - 0.45, y + 0.1, 0.2, 0.62, 1.0, '#8E7BA0');
        r.cylinder(x + 0.6, y - 0.2, 0.2, 0.5, 0.8, '#7E6A94');
        for (const zz of [0.45, 0.75]) {
          r.wline(x, y, zz, [-1.03, 0.1, 0], [-0.13, 0.1, 0], 'rgba(58,48,70,0.45)', 1.2);
        }
        r.box(x - 0.45, y + 0.1, 0.2, 0.3, 1.1, 0.14, '#6E6252',
          { outline: '#4A4038', outlineWidth: 0.6, rim: false });
        r.box(x + 0.6, y - 0.2, 0.2, 0.26, 0.95, 0.12, '#6E6252',
          { outline: '#4A4038', outlineWidth: 0.6, rim: false });
        // 罐顶人孔
        r.cylinder(x - 0.45, y + 0.1, 1.2, 0.16, 0.1, '#6A5E78');
        r.cylinder(x + 0.6, y - 0.2, 1.0, 0.14, 0.09, '#5E5470');
        // 管路：主管 + 支管 + 法兰
        r.wline(x, y, 0, [-0.45, 0.1, 0.8], [0.6, -0.2, 1.4], '#6E7478', 2.2);
        r.wline(x, y, 0, [0.6, -0.2, 1.4], [1.15, -0.4, 0.5], '#6E7478', 2.2);
        r.wline(x, y, 0, [1.15, -0.4, 0.5], [1.15, 0.7, 0.5], '#666C70', 2);
        r.wline(x, y, 0, [1.15, 0.7, 0.5], [1.15, 0.7, 0.22], '#666C70', 2);
        for (const f of [[0.05, -0.05, 1.1], [0.88, -0.3, 0.95]]) {
          r.wline(x, y, 0, [f[0], f[1], f[2] - 0.05], [f[0], f[1], f[2] + 0.05], '#8E9498', 3.4);
        }
        // 阀门手轮
        const wh = r.worldToScreen(x + 1.15, y + 0.7, 0.72);
        ctx.beginPath();
        ctx.arc(wh.x, wh.y, Math.max(2.4, 3.6 * r.camZoom), 0, Math.PI * 2);
        ctx.strokeStyle = '#B84A3A';
        ctx.lineWidth = 1.8;
        ctx.stroke();
        // 检修平台 + 四根支柱 + 护栏 + 爬梯
        r.box(x + 0.35, y - 0.1, 1.36, 0.9, 0.7, 0.08, '#7E7262',
          { outline: '#544A3C', outlineWidth: 0.7, rim: false });
        for (const pgx of [-0.38, 0.38]) {
          for (const pgy of [-0.28, 0.28]) {
            r.box(x + 0.35 + pgx, y - 0.1 + pgy, 0.2, 0.08, 0.08, 1.16, '#6E6454',
              { outline: '#464034', outlineWidth: 0.5, rim: false });
          }
        }
        r.wline(x, y, 0.55, [-0.03, -0.38, 0], [0.73, -0.38, 0], 'rgba(90,82,66,0.6)', 1.1);
        r.wline(x, y, 0.55, [-0.03, 0.18, 0], [0.73, 0.18, 0], 'rgba(90,82,66,0.6)', 1.1);
        r.railing(x + 0.35, y - 0.1, 1.44, 0.86, 0.62, 0.42, '#7A7160');
        r.wline(x, y, 0, [0.86, 0.28, 0.22], [0.86, 0.28, 1.36], '#6E6A62', 1.4);
        r.wline(x, y, 0, [0.66, 0.28, 0.22], [0.66, 0.28, 1.36], '#6E6A62', 1.4);
        for (let i = 1; i < 6; i++) {
          r.wline(x, y, 0.22 + i * 0.19, [0.66, 0.28, 0], [0.86, 0.28, 0], '#6E6A62', 1.1);
        }
        // 警示条纹 + 桶堆
        r.warningStripes(x - 0.9, y + 0.92, 0, 0.6, 0.2, 0, 1);
        r.barrel(x - hsx - 0.42, y + 1.0, 0, '#8E5A3C');
        r.barrel(x - hsx - 0.12, y + 1.34, 0, '#6E7A52');
        // 地面油污
        stain(x + 0.5, y + 1.5, 0.72, 0.3, 'rgba(40,34,28,0.22)');
        stain(x - 0.9, y + 1.5, 0.4, 0.22, 'rgba(34,30,24,0.24)');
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
        // 平台横梁 + 底脚垫木
        for (const zz of [0.92, 1.72]) {
          r.wline(x, y, zz, [-lx, -ly, 0], [lx, -ly, 0], 'rgba(90,70,42,0.72)', 1.7);
          r.wline(x, y, zz, [-lx, ly, 0], [lx, ly, 0], 'rgba(90,70,42,0.72)', 1.7);
          r.wline(x, y, zz, [-lx, -ly, 0], [-lx, ly, 0], 'rgba(90,70,42,0.5)', 1.3);
        }
        for (const L of legs) {
          r.box(x + L[0] * lx, y + L[1] * ly, 0, 0.36, 0.36, 0.12, '#6E6450',
            { outline: '#4A4232', outlineWidth: 0.6, rim: false });
        }
        // 上塔楼梯（从地面外挂到平台）
        r.stairs(x, y + 1.9, 0, 0, -1, 5, 0.7, 0.5, 0.34, '#8B6E42');
        // 平台踢脚板
        r.box(x, y - 0.88, H + 0.16, 2.1, 0.06, 0.12, '#7A5F38',
          { outline: '#553F22', outlineWidth: 0.5, rim: false });
        r.box(x + 0.9, y, H + 0.16, 0.06, 1.8, 0.12, '#7A5F38',
          { outline: '#553F22', outlineWidth: 0.5, rim: false });
        // 平台上的弹药箱 + 水壶
        r.box(x - 0.38, y + 0.42, gz, 0.34, 0.26, 0.22, '#6D6B3E',
          { outline: '#4A4826', outlineWidth: 0.6 });
        r.box(x - 0.38, y + 0.42, gz + 0.22, 0.1, 0.26, 0.04, '#8E8A56',
          { outline: '#4A4826', outlineWidth: 0.4, rim: false });
        r.cylinder(x - 0.7, y - 0.42, gz, 0.09, 0.2, '#5E7A66');
        // 角上的风向袋
        r.wline(x - 0.95, y - 0.9, H + 0.2, [0, 0, 0], [0, 0, 1.1], '#7E7A72', 1.4);
        r.wpoly(x, y, H + 1.2, [
          [-0.95, -0.9, 0], [-0.95, -0.9 + 0.62, 0.1],
          [-0.95, -0.9 + 0.62, -0.1], [-0.95, -0.9, -0.14]
        ], '#D87A3A', { stroke: '#9E5226', lineWidth: 0.7 });
        // 塔底杂物
        r.crate(x - 1.05, y + 0.7, 0, 0.4);
        r.barrel(x + 1.0, y + 0.9, 0, '#6E7A52');
        break;
      }
      // ---------- 防御工事：沙袋掩体 + 机枪架 + 探照灯 ----------
      default: {
        r.castShadow(x - 0.85, y - 0.85, x + 0.85, y + 0.85, 0.38, 1.1);
        r.shadow(x, y, 0.88, 0.74, 0.35, 0);
        // 掩体前的沙土袋台
        r.box(x, y, 0, 1.9, 1.6, 0.1, '#8E8471',
          { outline: '#655F4E', outlineWidth: 0.8, rim: false });
        // 半圆沙袋（两层错缝）
        for (let i = -2; i <= 2; i++) {
          const a = i * 0.42;
          const bx = x + Math.sin(a) * 0.85;
          const by = y + Math.cos(a) * 0.85;
          const hh = 0.42 + (i === 0 ? 0.12 : 0);
          r.box(bx, by, 0, 0.46, 0.36, hh,
            i % 2 ? '#A89675' : '#B6A582',
            { outline: '#7C6C50', outlineWidth: 0.7, rim: false });
          if (i !== 0 && i !== 2) {
            r.box(bx, by, hh, 0.42, 0.32, 0.3,
              i % 2 ? '#B6A582' : '#A89675',
              { outline: '#7C6C50', outlineWidth: 0.6, rim: false });
          }
        }
        // 射击台 + 台前挡板
        r.box(x, y - 0.15, 0, 1.0, 0.85, 0.55, '#8C8578', { outline: '#635E52' });
        faceY(0.28, -0.5, 0.5, 0.42, 0.55, 'rgba(62,58,50,0.45)');
        // 机枪
        r.wline(x, y - 0.15, 0.62, [0, 0, 0], [0, 0, 0.42], '#5A5A56', 2);
        r.wline(x, y - 0.15, 1.0, [-0.1, 0.55, 0], [0.55, 0.9, 0], '#4A4A46', 2.2);
        // 弹链箱 + 弹药箱
        r.box(x - 0.28, y - 0.28, 0.55, 0.3, 0.24, 0.18, '#6D6B3E',
          { outline: '#4A4826', outlineWidth: 0.6, rim: false });
        r.box(x - 0.62, y + 0.42, 0, 0.34, 0.28, 0.22, '#7A6E3E',
          { outline: '#4E4826', outlineWidth: 0.6 });
        // 探照灯 + 电缆
        r.wline(x + 0.5, y - 0.5, 0, [0, 0, 0], [0, 0, 1.6], '#6E6A62', 1.6);
        r.box(x + 0.5, y - 0.5, 1.6, 0.26, 0.26, 0.2, '#C8B26A',
          { outline: '#8E7A3A', outlineWidth: 0.7 });
        r.wline(x, y, 0.04, [0.5, -0.5, 0], [0.5, 0.75, 0], 'rgba(40,38,32,0.7)', 1.1);
        // 两侧铁丝网桩
        for (const sgn of [-1, 1]) {
          r.wline(x, y, 0, [sgn * 1.0, -0.55, 0], [sgn * 1.0, -0.5, 0.72], '#8A7A5E', 1.5);
          r.wline(x, y, 0.3, [sgn * 1.0, -0.55, 0], [sgn * 1.0, 0.3, 0.05], 'rgba(200,206,210,0.5)', 1);
          r.wline(x, y, 0.62, [sgn * 1.0, -0.55, 0], [sgn * 1.0, 0.3, 0.05], 'rgba(200,206,210,0.4)', 1);
        }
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
