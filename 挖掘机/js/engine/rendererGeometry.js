// 由 renderer.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { TILE_W, TILE_H, Z_UNIT, PALETTE, clamp } = require('./rendererConsts.js');
// ============================================================
// 等距投影几何图元：多边形 / 线段 / 立方体 / 屋顶 / 圆柱 / 球
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  // ==========================================================
  // 基础图元
  // ==========================================================
  poly(pts, fill, opts = {}) {
    if (!pts || pts.length < 2) return;
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (opts.stroke) {
      ctx.strokeStyle = opts.stroke;
      ctx.lineWidth = opts.lineWidth == null ? this.outlineWidth : opts.lineWidth;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  },
  // 世界坐标多边形：pts = [[dx,dy,dz], ...]
  wpoly(wx, wy, wz, pts, fill, opts = {}) {
    const s = pts.map(p => this.worldToScreen(wx + p[0], wy + p[1], wz + (p[2] || 0)));
    this.poly(s, fill, opts);
  },
  wline(wx, wy, wz, a, b, color, width, alpha) {
    const ctx = this.ctx;
    const p1 = this.worldToScreen(wx + a[0], wy + a[1], wz + (a[2] || 0));
    const p2 = this.worldToScreen(wx + b[0], wy + b[1], wz + (b[2] || 0));
    ctx.save();
    if (alpha != null) ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.restore();
  },
  gradientFace(p1, p2, from, to, vertical = true) {
    const ctx = this.ctx;
    const g = vertical
      ? ctx.createLinearGradient(0, Math.min(p1.y, p2.y), 0, Math.max(p1.y, p2.y))
      : ctx.createLinearGradient(p1.x, p1.y, p2.x, p2.y);
    g.addColorStop(0, from);
    g.addColorStop(1, to);
    return g;
  },
  // ==========================================================
  // 立方体 / 墙体
  // opt: { top, left, right, outline, shadowAO, rim, noOutline }
  // ==========================================================
  box(wx, wy, wz, sx, sy, h, baseColor, opt = {}) {
    const ctx = this.ctx;
    const hx = sx / 2, hy = sy / 2;
    const P = (dx, dy, dz) => this.worldToScreen(wx + dx, wy + dy, wz + dz);

    const bFL = P(-hx, -hy, 0), bFR = P(hx, -hy, 0);
    const bBL = P(-hx, hy, 0), bBR = P(hx, hy, 0);
    const tFL = P(-hx, -hy, h), tFR = P(hx, -hy, h);
    const tBL = P(-hx, hy, h), tBR = P(hx, hy, h);

    const topC = opt.top || this.shade(baseColor, this.faceTop || 1.05);
    const leftC = opt.left || this.shade(baseColor, this.faceL || 0.78);   // x- 面（屏幕左，迎光）
    const rightC = opt.right || this.shade(baseColor, this.faceR || 0.72);  // x+ 面（屏幕右，背光）

    const oc = opt.outline === false ? null : (opt.outline || this.shade(baseColor, 0.6));
    const ow = opt.outlineWidth == null ? this.outlineWidth : opt.outlineWidth;

    // 左面（带竖向 AO 渐变）
    ctx.beginPath();
    ctx.moveTo(bFL.x, bFL.y); ctx.lineTo(bBL.x, bBL.y);
    ctx.lineTo(tBL.x, tBL.y); ctx.lineTo(tFL.x, tFL.y);
    ctx.closePath();
    ctx.fillStyle = this.gradientFace(tFL, bFL, this.shade(leftC, 1.06), this.shade(leftC, 0.84));
    ctx.fill();
    if (oc) { ctx.strokeStyle = oc; ctx.lineWidth = ow; ctx.lineJoin = 'round'; ctx.stroke(); }

    // 右面
    ctx.beginPath();
    ctx.moveTo(bFR.x, bFR.y); ctx.lineTo(bBR.x, bBR.y);
    ctx.lineTo(tBR.x, tBR.y); ctx.lineTo(tFR.x, tFR.y);
    ctx.closePath();
    ctx.fillStyle = this.gradientFace(tFR, bFR, this.shade(rightC, 1.04), this.shade(rightC, 0.86));
    ctx.fill();
    if (oc) { ctx.strokeStyle = oc; ctx.lineWidth = ow; ctx.stroke(); }

    // 顶面
    ctx.beginPath();
    ctx.moveTo(tFL.x, tFL.y); ctx.lineTo(tFR.x, tFR.y);
    ctx.lineTo(tBR.x, tBR.y); ctx.lineTo(tBL.x, tBL.y);
    ctx.closePath();
    ctx.fillStyle = topC;
    ctx.fill();
    if (oc) { ctx.strokeStyle = oc; ctx.lineWidth = ow; ctx.stroke(); }

    // 顶部前棱高光
    if (opt.rim !== false) {
      ctx.strokeStyle = this.rgba(this.lighten(baseColor, 0.45), 0.55);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(tFL.x, tFL.y);
      ctx.lineTo(tBL.x, tBL.y);
      ctx.lineTo(tBR.x, tBR.y);
      ctx.stroke();
    }

    // 底部 AO
    if (opt.shadowAO !== false && h > 0.1) {
      const hh = Math.min(0.22, h * 0.28);
      const ab = P(-hx, -hy, 0), ab2 = P(hx, -hy, 0);
      const al = P(-hx, hy, 0), ar = P(hx, hy, 0);
      const a1 = P(-hx, hy, hh), a2 = P(hx, hy, hh);
      const a3 = P(hx, -hy, hh);
      // 左面底部
      const gL = ctx.createLinearGradient(0, al.y, 0, al.y - hh * Z_UNIT * this.camZoom);
      gL.addColorStop(0, 'rgba(40,22,8,0.30)');
      gL.addColorStop(1, 'rgba(40,22,8,0)');
      ctx.fillStyle = gL;
      ctx.beginPath();
      ctx.moveTo(al.x, al.y); ctx.lineTo(a1.x, a1.y);
      ctx.lineTo(a2.x, a2.y); ctx.lineTo(ar.x, ar.y);
      ctx.closePath(); ctx.fill();
      // 右面底部
      const gR = ctx.createLinearGradient(0, ar.y, 0, ar.y - hh * Z_UNIT * this.camZoom);
      gR.addColorStop(0, 'rgba(40,22,8,0.24)');
      gR.addColorStop(1, 'rgba(40,22,8,0)');
      ctx.fillStyle = gR;
      ctx.beginPath();
      ctx.moveTo(ar.x, ar.y); ctx.lineTo(a2.x, a2.y);
      ctx.lineTo(a3.x, a3.y); ctx.lineTo(ab2.x, ab2.y);
      ctx.closePath(); ctx.fill();
    }
  },
  // ==========================================================
  // 双坡屋顶（屋脊沿局部 X 轴）
  // opt: { overhang, thickness, corrugation, ridge, angle }
  // angle：绕屋顶中心整体旋转（建筑朝向），屋脊/坡面/檐口一起转
  // ==========================================================
  roofGable(wx, wy, wz, sx, sy, rise, color, opt = {}) {
    const ctx = this.ctx;
    const ang = opt.angle || 0;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const ox = opt.overhang == null ? 0.16 : opt.overhang;
    const hx = sx / 2 + ox;
    const hy = sy / 2 + ox;
    const th = opt.thickness == null ? 0.1 : opt.thickness;
    // 局部坐标 (u,v) 先绕中心旋转再投影，和墙体保持同一朝向
    const P = (u, v, dz) => this.worldToScreen(
      wx + u * ca - v * sa, wy + u * sa + v * ca, wz + (dz || 0));

    const roofC = color;
    const oc = this.shade(roofC, 0.5);
    // 近侧坡面 / 山墙（近侧细节：檐口、落水管、投影都挂在这两侧）
    const visV = ca - sa > 0 ? 1 : -1;
    const visU = ca + sa > 0 ? 1 : -1;

    const eL = P(-hx, visV * hy, 0), eR = P(hx, visV * hy, 0);
    const rL = P(-hx, 0, rise), rR = P(hx, 0, rise);

    // 四个屋面（两坡 + 两山墙）按远近从后往前画；
    // 建筑转到斜角时两侧坡面会同时露出，只画一侧会缺一块屋顶
    const faces = [
      { gable: false, v: 1, d: hy * (ca - sa) },
      { gable: false, v: -1, d: -hy * (ca - sa) },
      { gable: true, u: 1, d: hx * (ca + sa) },
      { gable: true, u: -1, d: -hx * (ca + sa) }
    ];
    faces.sort((a, b) => a.d - b.d);
    for (const f of faces) {
      if (f.gable) {
        const u = f.u * hx;
        this.poly(u > 0
          ? [P(u, -hy, 0), P(u, hy, 0), P(u, 0, rise)]
          : [P(u, hy, 0), P(u, -hy, 0), P(u, 0, rise)],
          this.shade(roofC, 0.7), { stroke: oc, lineWidth: this.outlineWidth });
        continue;
      }
      const p0 = P(-hx, f.v * hy, 0), p1 = P(hx, f.v * hy, 0);
      const g = ctx.createLinearGradient(0, p0.y, 0, rL.y);
      g.addColorStop(0, this.shade(roofC, 1.16));
      g.addColorStop(1, this.shade(roofC, 0.86));
      this.poly([p0, p1, rR, rL], g, { stroke: oc, lineWidth: this.outlineWidth });

      // 波纹
      if (opt.corrugation !== false) {
        const n = opt.corrugationCount || 7;
        ctx.save();
        ctx.strokeStyle = this.rgba(this.shade(roofC, 0.58), 0.55);
        ctx.lineWidth = 1;
        for (let i = 1; i < n; i++) {
          const t = i / n;
          const vv = f.v * hy * (1 - t);
          const zz = rise * t;
          const a = P(-hx, vv, zz), b = P(hx, vv, zz);
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 近侧檐口厚度
    const f1 = P(-hx, visV * hy, -th), f2 = P(hx, visV * hy, -th);
    this.poly([eL, eR, f2, f1], this.shade(roofC, 0.62), { stroke: oc, lineWidth: this.outlineWidth });

    // 檐沟 + 两侧落水管
    ctx.strokeStyle = this.rgba(this.shade(roofC, 0.38), 0.85);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(f1.x, f1.y + 1.4);
    ctx.lineTo(f2.x, f2.y + 1.4);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(88,78,64,0.5)';
    ctx.lineWidth = 1.8;
    const ey = visV * (hy - 0.04);
    const gA = P(-hx + 0.1, ey, -th), gB = P(-hx + 0.1, ey, -1.05);
    const gC = P(hx - 0.1, ey, -th), gD = P(hx - 0.1, ey, -0.9);
    ctx.beginPath();
    ctx.moveTo(gA.x, gA.y); ctx.lineTo(gB.x, gB.y);
    ctx.moveTo(gC.x, gC.y); ctx.lineTo(gD.x, gD.y);
    ctx.stroke();

    // 檐口在墙上的投影（只落在朝向相机的两面墙上）
    const sh = Math.min(0.5, ox * 2.6);
    const wV = visV * sy / 2, wU = visU * sx / 2;
    const wY1 = P(-sx / 2, wV, -sh), wY2 = P(sx / 2, wV, -sh);
    const wX1 = P(wU, sy / 2, -sh), wX2 = P(wU, -sy / 2, -sh);
    const gy = ctx.createLinearGradient(0, eL.y, 0, wY1.y);
    gy.addColorStop(0, 'rgba(40,24,10,0.28)');
    gy.addColorStop(1, 'rgba(40,24,10,0)');
    this.poly([P(-sx / 2, wV, 0), P(sx / 2, wV, 0), wY2, wY1], gy);
    const gx = ctx.createLinearGradient(0, eR.y, 0, wX1.y);
    gx.addColorStop(0, 'rgba(40,24,10,0.22)');
    gx.addColorStop(1, 'rgba(40,24,10,0)');
    this.poly([P(wU, sy / 2, 0), P(wU, -sy / 2, 0), wX2, wX1], gx);

    // 屋脊盖
    ctx.strokeStyle = this.shade(roofC, 1.22);
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(rL.x, rL.y); ctx.lineTo(rR.x, rR.y); ctx.stroke();
    ctx.strokeStyle = oc;
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // 檐口高光
    ctx.strokeStyle = this.rgba(this.lighten(roofC, 0.5), 0.75);
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(eL.x, eL.y); ctx.lineTo(eR.x, eR.y); ctx.stroke();
  },
  // ==========================================================
  // 四坡屋顶（opt.angle 可随建筑朝向整体旋转）
  // ==========================================================
  roofPyramid(wx, wy, wz, sx, sy, rise, color, opt = {}) {
    const ctx = this.ctx;
    const ang = opt.angle || 0;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const ox = opt.overhang == null ? 0.14 : opt.overhang;
    const hx = sx / 2 + ox, hy = sy / 2 + ox;
    const P = (u, v, dz) => this.worldToScreen(
      wx + u * ca - v * sa, wy + u * sa + v * ca, wz + (dz || 0));
    const apex = P(0, 0, rise);
    const oc = this.shade(color, 0.5);

    // 四个坡面按远近从后往前画（凸体，背面会被近面盖住，斜角时不会缺口）
    const faces = [
      { n: [0, 1], e: [[-hx, hy], [hx, hy]], k: 1.08 },
      { n: [1, 0], e: [[hx, hy], [hx, -hy]], k: 0.88 },
      { n: [0, -1], e: [[hx, -hy], [-hx, -hy]], k: 1.02 },
      { n: [-1, 0], e: [[-hx, -hy], [-hx, hy]], k: 0.8 }
    ];
    for (const f of faces) {
      f.ny = f.n[0] * sa + f.n[1] * ca;
      f.d = ((f.e[0][0] + f.e[1][0]) / 2) * (ca + sa)
        + ((f.e[0][1] + f.e[1][1]) / 2) * (ca - sa);
    }
    const order = faces.slice().sort((a, b) => a.d - b.d);
    for (const f of order) {
      const p0 = P(f.e[0][0], f.e[0][1], 0), p1 = P(f.e[1][0], f.e[1][1], 0);
      this.poly([p0, p1, apex], this.shade(color, f.k),
        { stroke: oc, lineWidth: this.outlineWidth });
    }

    // 檐口（画在最靠近相机的一条檐边上）
    const byNy = faces.slice().sort((a, b) => b.ny - a.ny);
    const front = byNy[0];
    this.poly([P(front.e[0][0], front.e[0][1], 0), P(front.e[1][0], front.e[1][1], 0),
      P(front.e[1][0], front.e[1][1], -0.08), P(front.e[0][0], front.e[0][1], -0.08)],
      this.shade(color, 0.7), { stroke: oc, lineWidth: this.outlineWidth });

    // 棱线高光（两个最朝向相机坡面的公共檐角 → 顶点）
    let cu = null, cv = null;
    for (const a of byNy[0].e) {
      if (byNy[1].e.some(b => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6)) {
        cu = a[0]; cv = a[1]; break;
      }
    }
    if (cu != null) {
      const cp = P(cu, cv, 0);
      ctx.strokeStyle = this.rgba(this.lighten(color, 0.4), 0.5);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(apex.x, apex.y);
      ctx.lineTo(cp.x, cp.y);
      ctx.stroke();
    }
  },
  // ==========================================================
  // 平顶 + 女儿墙（opt.angle 可随建筑朝向整体旋转）
  // ==========================================================
  roofFlat(wx, wy, wz, sx, sy, color, opt = {}) {
    const th = opt.thickness == null ? 0.16 : opt.thickness;
    const pw = opt.parapet == null ? 0.1 : opt.parapet;   // 女儿墙宽
    const ph = opt.parapetHeight == null ? 0.3 : opt.parapetHeight;
    const ang = opt.angle || 0;
    if (ang) {
      // 旋转平顶：用 obox 画屋面板与四边女儿墙，朝向/遮挡与墙体一致
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const oc = this.shade(color, 0.5);
      const put = (u, v) => ({ x: wx + u * ca - v * sa, y: wy + u * sa + v * ca });
      this.obox(wx, wy, wz, sx, sy, th, ang, color, { outline: oc });
      if (ph > 0) {
        const pV = put(0, sy / 2 - pw / 2), nV = put(0, -sy / 2 + pw / 2);
        const pU = put(sx / 2 - pw / 2, 0), nU = put(-sx / 2 + pw / 2, 0);
        // 先画远端女儿墙，再画近端，避免遮挡顺序错误
        this.obox(nV.x, nV.y, wz + th, sx, pw, ph, ang, this.shade(color, 0.9), { outline: oc });
        this.obox(nU.x, nU.y, wz + th, pw, sy, ph, ang, this.shade(color, 0.94), { outline: oc });
        this.obox(pV.x, pV.y, wz + th, sx, pw, ph, ang, this.shade(color, 1.08), { outline: oc });
        this.obox(pU.x, pU.y, wz + th, pw, sy, ph, ang, this.shade(color, 0.96), { outline: oc });
      }
      return;
    }
    this.box(wx, wy, wz, sx, sy, th, color, { outline: this.shade(color, 0.5) });
    if (ph > 0) {
      // 前(y+)与右(x+)两侧女儿墙
      this.box(wx, wy + sy / 2 - pw / 2, wz + th, sx, pw, ph, this.shade(color, 1.08),
        { outline: this.shade(color, 0.5) });
      this.box(wx + sx / 2 - pw / 2, wy, wz + th, pw, sy, ph, this.shade(color, 0.96),
        { outline: this.shade(color, 0.5) });
    }
  },
  // ==========================================================
  // 任意朝向立方体（车辆等可旋转物体）
  // ==========================================================
  obox(wx, wy, wz, sx, sy, h, ang, baseColor, opt = {}) {
    const ctx = this.ctx;
    const c = Math.cos(ang), s = Math.sin(ang);
    const hx = sx / 2, hy = sy / 2;
    const L = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]];
    const W = L.map(p => [wx + p[0] * c - p[1] * s, wy + p[0] * s + p[1] * c]);
    const B = W.map(p => this.worldToScreen(p[0], p[1], wz));
    const T = W.map(p => this.worldToScreen(p[0], p[1], wz + h));

    const normals = [[s, -c], [c, s], [-s, c], [-c, -s]];
    const faces = [];
    for (let i = 0; i < 4; i++) {
      const n = normals[i];
      if (n[0] + n[1] <= 0.001) continue;      // 背面剔除
      const j = (i + 1) % 4;
      const depth = (W[i][0] + W[i][1] + W[j][0] + W[j][1]) / 2;
      const bright = 0.78 + 0.12 * n[0] - 0.04 * n[1];
      faces.push({ i, j, depth, bright });
    }
    faces.sort((a, b) => a.depth - b.depth);

    const oc = opt.outline === false ? null
      : (opt.outline || this.shade(baseColor, 0.52));
    const ow = opt.outlineWidth == null ? this.outlineWidth : opt.outlineWidth;

    for (const f of faces) {
      const col = this.shade(baseColor, f.bright);
      const g = ctx.createLinearGradient(0, T[f.i].y, 0, B[f.i].y);
      g.addColorStop(0, this.shade(col, 1.06));
      g.addColorStop(1, this.shade(col, 0.86));
      ctx.beginPath();
      ctx.moveTo(B[f.i].x, B[f.i].y);
      ctx.lineTo(B[f.j].x, B[f.j].y);
      ctx.lineTo(T[f.j].x, T[f.j].y);
      ctx.lineTo(T[f.i].x, T[f.i].y);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      if (oc) { ctx.strokeStyle = oc; ctx.lineWidth = ow; ctx.lineJoin = 'round'; ctx.stroke(); }
    }

    // 顶面
    ctx.beginPath();
    ctx.moveTo(T[0].x, T[0].y); ctx.lineTo(T[1].x, T[1].y);
    ctx.lineTo(T[2].x, T[2].y); ctx.lineTo(T[3].x, T[3].y);
    ctx.closePath();
    ctx.fillStyle = opt.top || baseColor;
    ctx.fill();
    if (oc) { ctx.strokeStyle = oc; ctx.lineWidth = ow; ctx.stroke(); }

    if (opt.rim !== false) {
      ctx.strokeStyle = this.rgba(this.lighten(baseColor, 0.42), 0.5);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(T[3].x, T[3].y); ctx.lineTo(T[2].x, T[2].y);
      ctx.stroke();
    }
  },
  // 旋转坐标系下的点投影：u/v 为局部坐标
  localPoint(wx, wy, ang, u, v, z) {
    const c = Math.cos(ang), s = Math.sin(ang);
    return this.worldToScreen(wx + u * c - v * s, wy + u * s + v * c, z);
  },
  // ==========================================================
  // 圆柱
  // ==========================================================
  cylinder(wx, wy, wz, radius, height, color, opt = {}) {
    const ctx = this.ctx;
    const z = this.camZoom;
    const base = this.worldToScreen(wx, wy, wz);
    const top = this.worldToScreen(wx, wy, wz + height);
    const rx = radius * (TILE_W / 2) * z;
    const ry = radius * (TILE_H / 2) * z;
    const oc = this.shade(color, 0.5);

    // 侧面
    const g = ctx.createLinearGradient(base.x - rx, 0, base.x + rx, 0);
    g.addColorStop(0, this.shade(color, 0.72));
    g.addColorStop(0.35, this.shade(color, 1.0));
    g.addColorStop(0.75, this.shade(color, 0.9));
    g.addColorStop(1, this.shade(color, 0.68));
    ctx.beginPath();
    ctx.moveTo(base.x - rx, base.y);
    ctx.lineTo(top.x - rx, top.y);
    ctx.lineTo(top.x + rx, top.y);
    ctx.lineTo(base.x + rx, base.y);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = oc; ctx.lineWidth = this.outlineWidth; ctx.lineJoin = 'round'; ctx.stroke();

    // 顶面
    ctx.beginPath();
    ctx.ellipse(top.x, top.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = opt.top || this.shade(color, 1.14);
    ctx.fill();
    ctx.strokeStyle = oc; ctx.stroke();
  },
  // ==========================================================
  // 球
  // ==========================================================
  sphere(wx, wy, wz, radius, color) {
    const ctx = this.ctx;
    const p = this.worldToScreen(wx, wy, wz);
    const r = radius * (TILE_W / 2) * this.camZoom * 0.62;
    const g = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.4, r * 0.12, p.x, p.y, r * 1.15);
    g.addColorStop(0, this.lighten(color, 0.45));
    g.addColorStop(0.55, color);
    g.addColorStop(1, this.darken(color, 0.42));
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = this.shade(color, 0.5);
    ctx.lineWidth = this.outlineWidth;
    ctx.stroke();
  }
    });
  }
};
