// ============================================================
// 挖掘机结构绘制（分部件精细建模）
// ------------------------------------------------------------
// 纯绘制模块：不保存状态，姿态由 Excavator 实体传入。
// 坐标约定（车身局部坐标）：
//   u = 车头方向   v = 车身左侧（屏幕左下）   z = 高度
// 部件拆解：履带总成 / 底盘X架 / 回转支承 / 回转平台 / 配重 /
//          发动机罩 / 油箱 / 驾驶室 / 扶手与踏板 / 动臂 / 斗杆 /
//          挖斗（侧板·背板·刃口·斗齿·侧刃·耳板）/ 四连杆
// ============================================================
'use strict';

const { modelOf } = require('./excavatorModels.js');
const { ARM_V, armPose, bucketSize } = require('./excavatorRig.js');

const COL = {
  body:        '#E8B430',
  bodyTop:     '#F1C64F',
  bodyDark:    '#B78B1C',
  bodyTrim:    '#C99420',
  hood:        '#DCA91E',
  chassis:     '#4A453D',
  chassisDark: '#2B2823',
  track:       '#3A372F',
  trackDark:   '#232120',
  trackTop:    '#4E4A40',
  trackWear:   '#6B6659',
  roller:      '#6E6A5E',
  sprocket:    '#7B7568',
  steel:       '#9AA1A6',
  steelDark:   '#565D62',
  steelLight:  '#CDD3D6',
  bucket:      '#7A8085',
  bucketDark:  '#3C4145',
  bucketDeep:  '#24282B',
  bucketLight: '#AEB4B8',
  tooth:       '#34393D',
  toothTip:    '#B9C0C4',
  cab:         '#2E3B45',
  cabDark:     '#1A232A',
  glass:       '#7FBEDD',
  glassDeep:   '#3E7C9E',
  glassHi:     '#DCEFF9',
  hyd:         '#B2BBC0',
  hydDark:     '#6A7379',
  hose:        '#1D2025',
  dirt:        '#8A6239',
  dirtDark:    '#5B3C20',
  dirtLight:   '#A87C4C',
  red:         '#C4483A',
  amber:       '#F2A02A',
  lamp:        '#FFF3C0',
  black:       '#191919'
};

const clamp = (v, a, b) => (v < a ? a : (v > b ? b : v));
const trackProfiles = new WeakMap();

// ---------------- 基础几何 ----------------

function tracePoly(ctx, pts) {
  ctx.beginPath();
  appendPoly(ctx, pts);
}

function appendPoly(ctx, pts) {
  if (!pts || !pts.length) return;
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function projectedWinding(points) {
  const origin = points[0];
  let signedArea = 0;
  for (let index = 1; index + 1 < points.length; index++) {
    const from = points[index], to = points[index + 1];
    signedArea += (from.x - origin.x) * (to.y - origin.y) - (from.y - origin.y) * (to.x - origin.x);
  }
  return signedArea;
}

// 把 (u,z) 平面上的圆采样成投影后的多边形（避免非均匀变换）
function circlePoly(P, u, v, z, rad, n) {
  const out = [];
  const seg = n || 16;
  for (let i = 0; i < seg; i++) {
    const t = (i / seg) * Math.PI * 2;
    out.push(P(u + Math.cos(t) * rad, v, z + Math.sin(t) * rad));
  }
  return out;
}

// 链接局部坐标系 → 车身 (u,z)
function partFrame(ou, oz, ang) {
  const c = Math.cos(ang), s = Math.sin(ang);
  return (u, z) => [ou + u * c - z * s, oz + u * s + z * c];
}

function projectProfile(P, world, v) {
  const out = new Array(world.length);
  for (let i = 0; i < world.length; i++) out[i] = P(world[i][0], v, world[i][1]);
  return out;
}

// 侧面带朝向判定：相机方向在车身坐标约为 (0.65, 0.65, 0.57)
function bandVisible(du, dz, depthU, depthZ) {
  return dz * depthU - du * depthZ > 1e-8;
}

// 拉伸体：把 (u,z) 逆时针轮廓沿 v 方向挤出
// style: { far, side, near, outline, sideScale, nearFill(ctx,pts) }
function extrudePart(r, ctx, world, vHalf, style) {
  const P = style.P;
  const nearPts = projectProfile(P, world, vHalf);
  const farPts = projectProfile(P, world, -vHalf);

  // 远端面（背对相机，仅露出边缘一线，作为厚度暗示）
  tracePoly(ctx, farPts);
  ctx.fillStyle = style.far;
  ctx.fill();
  if (style.outline) {
    ctx.strokeStyle = style.outline;
    ctx.lineWidth = 1;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  // 侧带
  const N = world.length;
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    const du = world[j][0] - world[i][0];
    const dz = world[j][1] - world[i][1];
    if (bandVisible(du, dz, style.depthU, style.depthZ)) {
      const len = Math.hypot(du, dz) || 1;
      const nu = dz / len, nz = -du / len;
      const k = (style.sideScale == null ? 1 : style.sideScale) + 0.36 * nu - 0.32 * nz;
      ctx.beginPath();
      ctx.moveTo(nearPts[i].x, nearPts[i].y);
      ctx.lineTo(nearPts[j].x, nearPts[j].y);
      ctx.lineTo(farPts[j].x, farPts[j].y);
      ctx.lineTo(farPts[i].x, farPts[i].y);
      ctx.closePath();
      ctx.fillStyle = r.shade(style.side, k);
      ctx.fill();
      if (style.outline) {
        ctx.strokeStyle = style.outline;
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
    }
  }

  // 近端面
  tracePoly(ctx, nearPts);
  if (style.nearFill) style.nearFill(ctx, nearPts);
  else ctx.fillStyle = style.near;
  if (!style.nearFill) ctx.fill();
  if (style.outline) {
    ctx.strokeStyle = style.outline;
    ctx.lineWidth = 1.1;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  return { near: nearPts, far: farPts };
}

// 管状件（油缸 / 连杆 / 扶手 / 软管）
function tube(ctx, p1, p2, w, fill, outline, hi) {
  const dx = p2.x - p1.x, dy = p2.y - p1.y;
  const L = Math.hypot(dx, dy) || 1;
  const px = -dy / L, py = dx / L;
  ctx.lineCap = 'round';
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = w + 2.0;
    ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
  }
  ctx.strokeStyle = fill;
  ctx.lineWidth = w;
  ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
  if (hi !== false) {
    ctx.strokeStyle = 'rgba(255,255,255,0.30)';
    ctx.lineWidth = Math.max(0.7, w * 0.26);
    ctx.beginPath();
    ctx.moveTo(p1.x + px * w * 0.24, p1.y + py * w * 0.24);
    ctx.lineTo(p2.x + px * w * 0.24, p2.y + py * w * 0.24);
    ctx.stroke();
  }
}

// 液压缸：缸筒 + 活塞杆 + 端盖
function hydraulicCylinder(ctx, base, tip, w, dirSign) {
  const dx = tip.x - base.x, dy = tip.y - base.y;
  const L = Math.hypot(dx, dy) || 1;
  const ux = dx / L, uy = dy / L;
  const barrelLen = Math.min(L * 0.62, L - w * 1.6);
  const mid = { x: base.x + ux * barrelLen, y: base.y + uy * barrelLen };
  // 缸筒
  tube(ctx, base, mid, w, COL.steelDark, '#2E3336', true);
  // 端盖
  const g1 = { x: base.x + ux * w * 0.5, y: base.y + uy * w * 0.5 };
  tube(ctx, g1, { x: g1.x + ux * w * 0.42, y: g1.y + uy * w * 0.42 }, w * 1.42, COL.hydDark, '#2E3336', false);
  const g2 = { x: mid.x - ux * w * 0.42, y: mid.y - uy * w * 0.42 };
  tube(ctx, g2, mid, w * 1.30, COL.hydDark, '#2E3336', false);
  // 活塞杆
  tube(ctx, mid, tip, w * 0.52, COL.hyd, '#5C6469', true);
  // 杆端耳环
  return mid;
}

// 两连杆 IK：已知固定点 a、目标点 b、两段长度，求肘点（取 z 较大的一侧）
function solveLinkElbow(a, b, l1, l2) {
  let dx = b[0] - a[0], dz = b[1] - a[1];
  let d = Math.hypot(dx, dz);
  if (d < 1e-4) { d = 1e-4; dx = 1e-4; }
  const dmax = l1 + l2 - 1e-3;
  if (d > dmax) { const k = dmax / d; dx *= k; dz *= k; d = dmax; }
  const dmin = Math.abs(l1 - l2) + 1e-3;
  if (d < dmin) { const k = dmin / d; dx *= k; dz *= k; d = dmin; }
  const ux = dx / d, uz = dz / d;
  const aLen = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - aLen * aLen));
  const mx = a[0] + ux * aLen, mz = a[1] + uz * aLen;
  // 垂直方向取 z 分量为正的一侧
  let pxn = -uz, pzn = ux;
  if (pzn < 0) { pxn = -pxn; pzn = -pzn; }
  return [mx + pxn * h, mz + pzn * h];
}

// ---------------- 轮廓数据 ----------------

// 履带：圆角矩形（CCW）
function stadiumProfile(len, h, rad) {
  const pts = [];
  const hx = len / 2 - rad;
  const seg = 4;
  // 底边
  pts.push([-hx, 0]);
  pts.push([hx, 0]);
  // 右下弧
  for (let i = 1; i <= seg; i++) {
    const t = -Math.PI / 2 + (Math.PI / 2) * (i / seg);
    pts.push([hx + Math.cos(t) * rad, rad + Math.sin(t) * rad]);
  }
  // 右上弧
  for (let i = 1; i <= seg; i++) {
    const t = (Math.PI / 2) * (i / seg);
    pts.push([hx + Math.cos(t) * rad, h - rad + Math.sin(t) * rad]);
  }
  // 顶边
  pts.push([-hx, h]);
  // 左上弧
  for (let i = 1; i <= seg; i++) {
    const t = Math.PI / 2 + (Math.PI / 2) * (i / seg);
    pts.push([-hx + Math.cos(t) * rad, h - rad + Math.sin(t) * rad]);
  }
  // 左下弧
  for (let i = 1; i <= seg; i++) {
    const t = Math.PI + (Math.PI / 2) * (i / seg);
    pts.push([-hx + Math.cos(t) * rad, rad + Math.sin(t) * rad]);
  }
  return pts;
}

// 动臂（CCW，局部 +u 沿动臂方向）
const BOOM_PROFILE = [
  [-0.06, -0.13],
  [0.10, -0.25],
  [0.37, -0.36],
  [0.76, -0.33],
  [1.10, -0.21],
  [1.26, -0.10],
  [1.32, -0.02],
  [1.30, 0.07],
  [1.12, 0.13],
  [0.82, 0.16],
  [0.46, 0.27],
  [0.24, 0.31],
  [0.10, 0.25],
  [-0.06, 0.15]
];

// 斗杆（CCW）
const STICK_PROFILE = [
  [-0.07, -0.12],
  [0.10, -0.21],
  [0.42, -0.23],
  [0.76, -0.20],
  [1.06, -0.13],
  [1.24, -0.06],
  [1.30, 0.01],
  [1.27, 0.08],
  [1.06, 0.13],
  [0.70, 0.19],
  [0.34, 0.23],
  [0.07, 0.21],
  [-0.07, 0.09]
];

// 挖斗外轮廓（CCW）：斗销在 (0,0)，+u 指向斗齿，+z 指向斗口
const BUCKET_OUTER = [
  [-0.17, 0.02],
  [-0.15, -0.18],
  [-0.04, -0.32],
  [0.14, -0.40],
  [0.34, -0.38],
  [0.50, -0.30],
  [0.62, -0.18],
  [0.70, -0.06],
  [0.72, 0.06],
  [0.56, 0.15],
  [0.36, 0.21],
  [0.14, 0.22],
  [-0.02, 0.17],
  [-0.12, 0.10]
];

const BUCKET_MOUTH_START = 8;
const BUCKET_MOUTH_END = 13;

// 斗齿（局部，+u 为齿尖方向）
const TOOTH_PROFILE = [
  [0.00, -0.055],
  [0.055, -0.065],
  [0.135, -0.048],
  [0.205, -0.020],
  [0.225, 0.000],
  [0.205, 0.020],
  [0.135, 0.048],
  [0.055, 0.062],
  [0.00, 0.052]
];

// ============================================================
// 主绘制入口
// ============================================================
function drawExcavatorCore(r, ex) {
  const ctx = r.ctx;
  const M = modelOf(ex);
  const G = M.geom;
  const bScale = bucketSize(ex, M);
  const x = ex.x, y = ex.y, a = ex.rotation;
  const bob = (ex.bodyBob || 0) * 0.004;
  const P = (u, v, z) => r.localPoint(x, y, a, u, v, z + bob);
  const P0 = (u, v, z) => r.localPoint(x, y, a, u, v, z);
  const cosA = Math.cos(a), sinA = Math.sin(a);
  const W2 = (u, v) => ({ x: x + u * cosA - v * sinA, y: y + u * sinA + v * cosA });
  const SC = (c, k) => r.shade(c, k);

  // 每单位 u / z 在屏幕上的像素长度（不硬编码 renderer 常量）
  const org = r.worldToScreen(0, 0, 0);
  const worldU = r.worldToScreen(1, 0, 0);
  const unitU = Math.abs(worldU.x - org.x) || 1;
  const unitZ = Math.abs(r.worldToScreen(0, 0, 1).y - org.y) || 1;
  const depthZ = 2 * (worldU.y - org.y) / unitZ;
  const PX = (w) => w * unitU;              // 世界宽度 → 屏幕像素

  ctx.save();

  // ---------- 灯光锥（夜间） ----------
  if (r.darkK > 0.18) {
    const ctxL = ctx;
    const p0 = P(G.cabU + G.cabW * 0.32, G.cabV, G.cabZ1 + 0.08);
    const p1 = P(5.4, 2.4, 0);
    const p2 = P(5.4, -2.4, 0);
    const R = Math.abs(p1.x - p0.x) + Math.abs(p1.y - p0.y) + 30;
    ctxL.save();
    const g = ctxL.createRadialGradient(p0.x, p0.y, 0, p0.x, p0.y, R * 0.75);
    g.addColorStop(0, 'rgba(255,240,196,' + (0.42 * r.darkK) + ')');
    g.addColorStop(0.6, 'rgba(255,228,164,' + (0.16 * r.darkK) + ')');
    g.addColorStop(1, 'rgba(255,228,164,0)');
    ctxL.fillStyle = g;
    ctxL.beginPath();
    ctxL.moveTo(p0.x, p0.y);
    ctxL.lineTo(p1.x, p1.y);
    ctxL.lineTo(p2.x, p2.y);
    ctxL.closePath();
    ctxL.fill();
    ctxL.restore();
  }

  // ---------- 行驶尘土 ----------
  if (ex.trackEffort > 0.02) {
    ctx.save();
    for (const side of [-1, 1]) {
      const p = P0(-G.trackLen * 0.43, side * G.trackV, 0.02);
      const R = PX(0.52);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
      g.addColorStop(0, 'rgba(214,192,158,' + ex.trackEffort * 0.42 + ')');
      g.addColorStop(1, 'rgba(214,192,158,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, R, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ==========================================================
  // 一、履带总成
  // ==========================================================
  const TRK_V = G.trackV;      // 履带中心到中线距离
  const TRK_W = G.trackW;      // 履带宽度
  const TRK_LEN = G.trackLen;
  const TRK_H = G.trackH;
  if (!trackProfiles.has(M)) trackProfiles.set(M, stadiumProfile(TRK_LEN, TRK_H, TRK_H / 2));
  const trackPts = trackProfiles.get(M);

  const depthV = cosA - sinA;
  const depthU = cosA + sinA;
  const H = { P, P0, W2, PX, SC, a, depthU, depthV, depthZ };
  const halfFoot = (TRK_LEN - TRK_H) * 0.50;
  for (const side of [-TRK_V, TRK_V]) {
    const half = TRK_W * 0.58;
    tracePoly(ctx, [[-halfFoot, -half], [halfFoot, -half], [halfFoot, half], [-halfFoot, half]].map(([u, v]) => P0(u, v + side, 0)));
    ctx.fillStyle = 'rgba(30,25,20,0.32)';
    ctx.fill();
  }
  if (M.acc.dozer && depthU < 0) drawDozer(r, ctx, M, H);
  if (M.acc.ripper && depthU >= 0) drawRipper(r, ctx, M, H);
  const trackSides = depthV >= 0 ? [-TRK_V, TRK_V] : [TRK_V, -TRK_V];
  const nearSide = depthV >= 0 ? 1 : -1;
  const drawTrack = (sv) => {
    const vHalf = TRK_W / 2;
    const faceV = sv + (depthV >= 0 ? vHalf : -vHalf);
    const backV = sv - (depthV >= 0 ? vHalf : -vHalf);
    // 左右履带各用各的转动量：转向时内外侧速度不同
    const tanim = sv > 0
      ? (ex.trackAnimR != null ? ex.trackAnimR : (ex.trackAnimation || 0))
      : (ex.trackAnimL != null ? ex.trackAnimL : (ex.trackAnimation || 0));
    // 履带本体（无 bob，贴地）
    const nearPts = trackPts.map(p => P0(p[0], faceV, p[1]));
    const farPts = trackPts.map(p => P0(p[0], backV, p[1]));

    // 远端
    tracePoly(ctx, farPts);
    ctx.fillStyle = COL.trackDark;
    ctx.fill();

    // 侧带
    for (let i = 0; i < trackPts.length; i++) {
      const j = (i + 1) % trackPts.length;
      const du = trackPts[j][0] - trackPts[i][0];
      const dz = trackPts[j][1] - trackPts[i][1];
      if (!bandVisible(du, dz, depthU, depthZ)) continue;
      const len = Math.hypot(du, dz) || 1;
      const k = 1 + 0.34 * (dz / len) + 0.30 * (du / len);
      ctx.beginPath();
      ctx.moveTo(nearPts[i].x, nearPts[i].y);
      ctx.lineTo(nearPts[j].x, nearPts[j].y);
      ctx.lineTo(farPts[j].x, farPts[j].y);
      ctx.lineTo(farPts[i].x, farPts[i].y);
      ctx.closePath();
      ctx.fillStyle = SC(COL.trackTop, clamp(k, 0.6, 1.35));
      ctx.fill();
    }

    // 外侧板面
    tracePoly(ctx, nearPts);
    const gT = ctx.createLinearGradient(
      nearPts[0].x, P0(0, faceV, TRK_H).y,
      nearPts[0].x, P0(0, faceV, 0).y);
    gT.addColorStop(0, SC(COL.track, 1.18));
    gT.addColorStop(0.55, COL.track);
    gT.addColorStop(1, SC(COL.track, 0.72));
    ctx.fillStyle = gT;
    ctx.fill();
    ctx.strokeStyle = '#15140F';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // 履带板（履齿）——沿底面与顶面均布
    const small = PX(TRK_LEN) < 112;
    const shoeN = small ? 8 : Math.round(TRK_LEN * 5.4);
    const shoeShift = ((tanim * 0.09) % 1 + 1) % 1;
    ctx.save();
    tracePoly(ctx, nearPts);
    ctx.clip();
    for (let i = 0; i < shoeN; i++) {
      const t = ((i + shoeShift) / shoeN);
      const uu = -TRK_LEN / 2 + 0.12 + t * (TRK_LEN - 0.24);
      // 底部履齿
      const b1 = P0(uu, faceV, 0.02);
      const b2 = P0(uu, faceV, 0.13);
      tube(ctx, b1, b2, 1.5, SC(COL.trackWear, 0.95), null, false);
      // 顶部履齿
      const t1 = P0(uu, faceV, TRK_H - 0.13);
      const t2 = P0(uu, faceV, TRK_H - 0.02);
      tube(ctx, t1, t2, 1.4, SC(COL.trackWear, 1.05), null, false);
    }
    ctx.restore();

    for (let i = 0; i < shoeN; i++) {
      const t = ((i + ((shoeShift % 1) + 1) % 1) % shoeN) / shoeN;
      const uu = -TRK_LEN / 2 + 0.22 + t * (TRK_LEN - 0.44);
      tube(ctx, P0(uu, backV, TRK_H + 0.004), P0(uu, faceV, TRK_H + 0.004),
        3.2, SC(COL.trackWear, 1.05), '#27251f', false);
      tube(ctx, P0(uu + 0.035, backV, TRK_H + 0.012), P0(uu + 0.035, faceV, TRK_H + 0.012),
        0.9, '#9a8870', null, false);
    }

    // 上下履带之间暗缝
    const s1 = P0(-TRK_LEN / 2 + 0.20, faceV, TRK_H * 0.52);
    const s2 = P0(TRK_LEN / 2 - 0.20, faceV, TRK_H * 0.52);
    ctx.strokeStyle = 'rgba(10,10,8,0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();

    // 驱动轮（后）
    const spC = P0(-halfFoot, faceV, TRK_H * 0.5);
    const spR = TRK_H * 0.36;
    const spPoly = circlePoly(P0, -halfFoot, faceV, TRK_H * 0.5, spR, 14);
    const gS = ctx.createRadialGradient(spC.x - PX(spR) * 0.3, spC.y - PX(spR) * 0.3, PX(spR) * 0.1, spC.x, spC.y, PX(spR));
    gS.addColorStop(0, SC(COL.sprocket, 1.28));
    gS.addColorStop(0.7, COL.sprocket);
    gS.addColorStop(1, SC(COL.sprocket, 0.62));
    tracePoly(ctx, spPoly);
    ctx.fillStyle = gS; ctx.fill();
    ctx.strokeStyle = '#26241E'; ctx.lineWidth = 1; ctx.stroke();
    // 驱动轮齿
    const spokes = small ? 4 : 8;
    for (let i = 0; i < spokes; i++) {
      const t = (i / spokes) * Math.PI * 2 + tanim * 0.4;
      const p1 = P0(-halfFoot + Math.cos(t) * spR * 0.62, faceV, TRK_H * 0.5 + Math.sin(t) * spR * 0.62);
      const p2 = P0(-halfFoot + Math.cos(t) * spR * 1.02, faceV, TRK_H * 0.5 + Math.sin(t) * spR * 1.02);
      tube(ctx, p1, p2, 2.0, SC(COL.sprocket, 0.78), null, false);
    }
    // 驱动轮轴心
    tracePoly(ctx, circlePoly(P0, -halfFoot, faceV, TRK_H * 0.5, 0.045, 10));
    ctx.fillStyle = '#3A362E'; ctx.fill();

    // 导向轮（前）
    const idC = P0(halfFoot, faceV, TRK_H * 0.5);
    const idPoly = circlePoly(P0, halfFoot, faceV, TRK_H * 0.5, TRK_H * 0.33, 14);
    const gI = ctx.createRadialGradient(idC.x - PX(0.045), idC.y - PX(0.045), PX(0.02), idC.x, idC.y, PX(0.150));
    gI.addColorStop(0, SC(COL.roller, 1.30));
    gI.addColorStop(0.72, COL.roller);
    gI.addColorStop(1, SC(COL.roller, 0.60));
    tracePoly(ctx, idPoly);
    ctx.fillStyle = gI; ctx.fill();
    ctx.strokeStyle = '#26241E'; ctx.lineWidth = 1; ctx.stroke();
    tracePoly(ctx, circlePoly(P0, halfFoot, faceV, TRK_H * 0.5, 0.042, 10));
    ctx.fillStyle = '#3A362E'; ctx.fill();

    // 支重轮
    const rollerCount = Math.max(4, Math.round(TRK_LEN * 1.9));
    for (let i = 0; i < rollerCount; i++) {
      const ru = halfFoot * (i / (rollerCount - 1) - 0.5) * 1.43;
      const rc = P0(ru, faceV, 0.115);
      const rp = circlePoly(P0, ru, faceV, 0.115, 0.085, 10);
      const gg = ctx.createRadialGradient(rc.x - PX(0.025), rc.y - PX(0.025), PX(0.01), rc.x, rc.y, PX(0.085));
      gg.addColorStop(0, SC(COL.roller, 1.34));
      gg.addColorStop(0.7, COL.roller);
      gg.addColorStop(1, SC(COL.roller, 0.58));
      tracePoly(ctx, rp);
      ctx.fillStyle = gg; ctx.fill();
      ctx.strokeStyle = 'rgba(24,22,18,0.85)'; ctx.lineWidth = 0.8; ctx.stroke();
    }
    const skirtV = faceV + (depthV >= 0 ? 0.009 : -0.009);
    panel(ctx, [[-0.70, 0.14], [0.70, 0.14], [0.82, 0.22], [0.71, 0.30], [-0.68, 0.30], [-0.81, 0.22]].map(([u, z]) =>
      P0(u * halfFoot, skirtV, z * TRK_H / 0.39)), SC(COL.chassis, M.armorStyle === 'slat' ? 0.84 : 1.30), COL.chassisDark);

    // 行走马达护罩（后上方）
    const mm = W2(-0.90, sv);
    r.obox(mm.x, mm.y, TRK_H - 0.02, 0.34, TRK_W * 0.86, 0.16, a, SC(COL.chassis, 1.05),
      { outline: '#1C1A15', outlineWidth: 0.8, shadowAO: false, rim: false });

    // 挡泥板
    const mp = W2(0.86, sv);
    r.obox(mp.x, mp.y, TRK_H - 0.01, 0.30, 0.10, 0.12, a, SC(COL.chassis, 0.92),
      { outline: '#1C1A15', outlineWidth: 0.8, shadowAO: false, rim: false });

    // 托链轮（压在上行履带内侧）
    for (const cu of [-0.28, 0.34]) {
      const cp2 = P0(cu, faceV, TRK_H + 0.025);
      tracePoly(ctx, circlePoly(P0, cu, faceV, TRK_H + 0.025, 0.056, 8));
      const gc = ctx.createRadialGradient(cp2.x - PX(0.018), cp2.y - PX(0.018), PX(0.008), cp2.x, cp2.y, PX(0.056));
      gc.addColorStop(0, SC(COL.roller, 1.26));
      gc.addColorStop(1, SC(COL.roller, 0.62));
      ctx.fillStyle = gc;
      ctx.fill();
      ctx.strokeStyle = 'rgba(24,22,18,0.8)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
    // 护轨板（盖在履带上方，防止脱轨）
    const rg = W2(-0.02, sv);
    r.obox(rg.x, rg.y, TRK_H + 0.035, 1.30, 0.21, 0.04, a, SC(COL.chassis, 0.88),
      { outline: '#181612', outlineWidth: 0.8, shadowAO: false, rim: false });

    // 前端履带张紧油缸（导向轮后面那根短缸）
    tube(ctx, P0(0.56, sv, TRK_H * 0.46), P0(0.78, sv, TRK_H * 0.46), 3.4,
      SC(COL.steelDark, 1.08), 'rgba(20,20,16,0.85)', false);
    tracePoly(ctx, circlePoly(P0, 0.56, sv, TRK_H * 0.46, 0.048, 8));
    ctx.fillStyle = SC(COL.steelLight, 0.8); ctx.fill();
    tracePoly(ctx, circlePoly(P0, 0.78, sv, TRK_H * 0.46, 0.048, 8));
    ctx.fillStyle = SC(COL.steelLight, 0.8); ctx.fill();
  };

  // ==========================================================
  // 二、底盘 X 架 + 回转支承
  // ==========================================================
  drawTrack(trackSides[0]);
  const fc = W2(0, 0);
  r.obox(fc.x, fc.y, 0.30, 1.62, 0.72, 0.20, a, COL.chassis, { outline: COL.chassisDark, outlineWidth: 0.9 });
  // 横梁
  const cb1 = W2(0.42, 0);
  r.obox(cb1.x, cb1.y, 0.30, 0.30, 1.62, 0.16, a, SC(COL.chassis, 1.06),
    { outline: COL.chassisDark, outlineWidth: 0.8, shadowAO: false });
  drawTrack(trackSides[1]);

  // 回转支承环
  const ringPoly = Array.from({ length: 26 }, (_, i) => {
    const t = i * Math.PI * 2 / 26;
    return P0(Math.cos(t) * 0.60, Math.sin(t) * 0.60, 0.50);
  });
  tracePoly(ctx, ringPoly);
  const gR = ctx.createLinearGradient(0, P0(0, 0, 0.50).y - PX(0.60) * 0.5, 0, P0(0, 0, 0.50).y + PX(0.60) * 0.5);
  gR.addColorStop(0, SC(COL.steelDark, 1.24));
  gR.addColorStop(1, SC(COL.steelDark, 0.78));
  ctx.fillStyle = gR;
  ctx.fill();
  ctx.strokeStyle = '#2A2E31';
  ctx.lineWidth = 1;
  ctx.stroke();
  // 回转支承螺栓
  for (let i = 0; i < 14; i++) {
    const t = (i / 14) * Math.PI * 2;
    tracePoly(ctx, Array.from({ length: 6 }, (_, j) => {
      const b = j * Math.PI * 2 / 6;
      return P0(Math.cos(t) * 0.545 + Math.cos(b) * 0.022, Math.sin(t) * 0.545 + Math.sin(b) * 0.022, 0.505);
    }));
    ctx.fillStyle = SC(COL.steel, 0.9);
    ctx.fill();
  }

  // ==========================================================
  // 三、回转平台
  // ==========================================================
  if (M.acc.spikes) drawSpikes(ctx, H, -nearSide);
  const dk = W2(-0.02, 0);
  r.obox(dk.x, dk.y, 0.54, G.hullLen, G.hullW, 0.15, a, COL.body, { outline: COL.bodyDark, outlineWidth: 1.0 });
  // 平台侧边缘条
  ctx.save();
  const eg1 = P(1.00, -0.76, 0.72), eg2 = P(1.00, 0.76, 0.72);
  ctx.strokeStyle = 'rgba(255,236,170,0.42)';
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(eg1.x, eg1.y); ctx.lineTo(eg2.x, eg2.y); ctx.stroke();
  ctx.restore();

  // 平台前角反光贴片
  ctx.save();
  for (const vv of [-0.60, 0.60]) {
    const r1 = P(1.02, vv - 0.09, 0.60), r2 = P(1.02, vv + 0.09, 0.60);
    const r3 = P(1.02, vv + 0.09, 0.70), r4 = P(1.02, vv - 0.09, 0.70);
    ctx.beginPath();
    ctx.moveTo(r1.x, r1.y); ctx.lineTo(r2.x, r2.y);
    ctx.lineTo(r3.x, r3.y); ctx.lineTo(r4.x, r4.y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(196,62,42,0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,236,224,0.5)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
  // 机身上的液压高压警示贴纸
  const lbl1 = P(0.16, -0.712, 0.86), lbl2 = P(0.40, -0.712, 0.86);
  const lbl3 = P(0.40, -0.712, 0.99), lbl4 = P(0.16, -0.712, 0.99);
  ctx.beginPath();
  ctx.moveTo(lbl1.x, lbl1.y); ctx.lineTo(lbl2.x, lbl2.y);
  ctx.lineTo(lbl3.x, lbl3.y); ctx.lineTo(lbl4.x, lbl4.y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(226,196,72,0.9)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,34,20,0.8)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  // 贴纸上的黑色警示斜纹
  ctx.strokeStyle = 'rgba(36,30,18,0.75)';
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 4; i++) {
    const s1 = P(0.18 + i * 0.06, -0.713, 0.87);
    const s2 = P(0.21 + i * 0.06, -0.713, 0.98);
    ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke();
  }
  ctx.restore();

  drawServiceHull(r, ctx, M, H);
  drawDeck(r, ctx, M, H, depthV);
  if (M.acc.ripper && depthU < 0) drawRipper(r, ctx, M, H);
  if (depthU > 0) drawFrontLamps(ctx, ex, H);

  const drawCabAssembly = () => {
    if (M.acc.cage) drawCage(ctx, M, H, false);
    drawCab(r, ctx, M, H);
    if (M.acc.cage) drawCage(ctx, M, H, true);
    if (M.acc.roofRack) drawRoofRack(r, ctx, M, H);
    if (M.acc.lightBar) drawLightBar(r, ctx, M, H);
  };
  if (M.acc.tanks && depthU >= 0) drawTanks(r, ctx, M, H);
  if (M.acc.flag && depthU >= 0) drawFlag(r, ctx, M, H);
  if (ex.renderWeaponMounts) ex.renderWeaponMounts(r, H, false);
  if (depthV < 0) drawCabAssembly();
  drawWorkingArm(r, ctx, ex, M, H, bScale);
  if (depthV >= 0) drawCabAssembly();
  if (M.acc.tanks && depthU < 0) drawTanks(r, ctx, M, H);
  if (M.acc.flag && depthU < 0) drawFlag(r, ctx, M, H);
  if (ex.renderWeaponMounts) ex.renderWeaponMounts(r, H, true);
  if (M.acc.spikes) drawSpikes(ctx, H, nearSide);
  ctx.restore();
}

function drawWorkingArm(r, ctx, ex, M, H, bScale) {
  const G = M.geom;
  const { W2, PX, SC, a, depthU, depthV, depthZ } = H;
  const BOOM_FOOT_U = G.boomFootU, BOOM_FOOT_Z = G.boomFootZ;
  const BOOM_LEN = G.boomLen, STICK_LEN = G.stickLen;
  const { boom: boomA, stick: stickA, bucket: bucketA, boomTip, stickTip } = armPose(ex, M);
  const bladeAhead = stickTip[0] + Math.cos(bucketA) * 0.32 * bScale < G.trackLen / 2 + 0.18;
  if (M.acc.dozer && depthU >= 0 && !bladeAhead) drawDozer(r, ctx, M, H);

  const fBoom = partFrame(BOOM_FOOT_U, BOOM_FOOT_Z, boomA);
  const fStick = partFrame(boomTip[0], boomTip[1], stickA);
  const fBucket = partFrame(stickTip[0], stickTip[1], bucketA);
  const side = depthV >= 0 ? 1 : -1;
  const P = (u, v, z) => H.P(u, ARM_V + v * side, z);

  // 动臂销座（机身上的立板）
  const py = W2(BOOM_FOOT_U - 0.04, ARM_V);
  r.obox(py.x, py.y, 0.72, 0.30, 0.34, 0.34, a, SC(COL.body, 0.94),
    { outline: COL.bodyDark, outlineWidth: 0.9 });

  // ---------- 动臂（远端油缸 → 动臂 → 近端油缸） ----------
  const boomVHalf = 0.20;
  const drawBoomCyl = (vv) => {
    const b0 = P(0.46, vv, 0.72);
    const b1 = P(fBoom(0.50, -0.30)[0], vv, fBoom(0.50, -0.30)[1]);
    hydraulicCylinder(ctx, b0, b1, PX(0.085));
  };
  drawBoomCyl(-0.27);   // 远端

  const boomWorld = BOOM_PROFILE.map(p => fBoom(p[0] * BOOM_LEN / 1.32, p[1] + 0.10 * Math.sin(Math.PI * Math.max(0, p[0]) / 1.32)));
  extrudePart(r, ctx, boomWorld, boomVHalf, {
    P: (u, v, z) => P(u, v, z),
    depthU, depthZ,
    far: SC(COL.body, 0.62),
    side: COL.body,
    near: COL.body,
    outline: COL.bodyDark,
    nearFill: (c, pts) => {
      const top = Math.min(pts[0].y, pts[5].y);
      const bot = Math.max(pts[5].y, pts[11].y);
      const g = c.createLinearGradient(0, top, 0, bot);
      g.addColorStop(0, COL.bodyTop);
      g.addColorStop(0.45, COL.body);
      g.addColorStop(1, SC(COL.body, 0.76));
      c.fillStyle = g;
      c.fill();
    }
  });

  const ribs = [[0.32, 0.13], [0.81, 0.12], [1.10, 0.055], [0.94, -0.070], [0.47, -0.12]];
  panel(ctx, ribs.map(([along, outward]) => {
    const [u, z] = fBoom(along * BOOM_LEN / 1.32, outward);
    return P(u, boomVHalf + 0.011, z);
  }), SC(COL.chassis, 1.35), SC(COL.bodyDark, 0.72));

  // 动臂焊缝 + 加强板
  ctx.save();
  const wl1 = P(fBoom(0.30, 0.16)[0], boomVHalf + 0.003, fBoom(0.30, 0.16)[1]);
  const wl2 = P(fBoom(1.16, 0.06)[0], boomVHalf + 0.003, fBoom(1.16, 0.06)[1]);
  ctx.strokeStyle = 'rgba(120,88,10,0.45)';
  ctx.lineWidth = 0.9;
  ctx.beginPath(); ctx.moveTo(wl1.x, wl1.y); ctx.lineTo(wl2.x, wl2.y); ctx.stroke();
  ctx.restore();

  drawBoomCyl(0.27);    // 近端

  // 动臂根销
  tracePoly(ctx, circlePoly(P, fBoom(0, 0)[0], boomVHalf + 0.006, fBoom(0, 0)[1], 0.055, 10));
  ctx.fillStyle = SC(COL.steelDark, 1.15); ctx.fill();
  ctx.strokeStyle = '#2A2E31'; ctx.lineWidth = 0.8; ctx.stroke();

  // ---------- 斗杆油缸（动臂上表面） ----------
  const scBase = [fBoom(0.26, 0.25)[0], fBoom(0.26, 0.25)[1]];
  const scTip = [fStick(0.24, 0.20)[0], fStick(0.24, 0.20)[1]];
  hydraulicCylinder(ctx, P(scBase[0], 0.23, scBase[1]), P(scTip[0], 0.23, scTip[1]), PX(0.095));
  // 油缸销座
  tracePoly(ctx, circlePoly(P, scBase[0], 0, scBase[1], 0.045, 8));
  ctx.fillStyle = COL.steelDark; ctx.fill();

  ctx.save();
  tracePoly(ctx, projectProfile(P, boomWorld, boomVHalf + 0.02));
  ctx.clip();
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const off = -0.10 + i * 0.045;
    const hz = [];
    for (let s = 0; s <= 1.0001; s += 0.125) {
      const point = fBoom(0.16 + s * 1.08, 0.18 + Math.sin(s * Math.PI) * 0.08 + off * 0.3);
      hz.push(P(point[0], boomVHalf + 0.02, point[1]));
    }
    ctx.strokeStyle = '#121418';
    ctx.lineWidth = 2.6 * r.camZoom * 1.4;
    ctx.beginPath();
    ctx.moveTo(hz[0].x, hz[0].y);
    for (let k = 1; k < hz.length; k++) ctx.lineTo(hz[k].x, hz[k].y);
    ctx.stroke();
    ctx.strokeStyle = '#60686e';
    ctx.lineWidth = 1.1 * r.camZoom * 1.4;
    ctx.stroke();
  }
  ctx.restore();

  const idlerPivot = fStick(0.96, 0.12);
  const cylBase = fStick(0.30, 0.19);
  const bLinkPin = fBucket(-0.02 * bScale, 0.24 * bScale);
  const elbow = solveLinkElbow(idlerPivot, bLinkPin, 0.30, 0.40);
  const drawLink = (vv) => {
    tube(ctx, P(idlerPivot[0], vv, idlerPivot[1]), P(elbow[0], vv, elbow[1]),
      3.4 * r.camZoom * 1.6, SC(COL.steelDark, 1.05), '#2A2E31', false);
    tube(ctx, P(elbow[0], vv, elbow[1]), P(bLinkPin[0], vv, bLinkPin[1]),
      3.0 * r.camZoom * 1.6, SC(COL.steelDark, 0.95), '#2A2E31', false);
  };
  const drawStickAndLinkage = () => {
  drawLink(-0.18);
  // ---------- 斗杆 ----------
  const stickVHalf = 0.16;
  const stickWorld = STICK_PROFILE.map(p => fStick(p[0] * STICK_LEN / 1.30, p[1]));
  extrudePart(r, ctx, stickWorld, stickVHalf, {
    P: (u, v, z) => P(u, v, z),
    depthU, depthZ,
    far: SC(COL.body, 0.60),
    side: COL.bodyTrim,
    near: COL.bodyTrim,
    outline: '#8E6A14',
    nearFill: (c, pts) => {
      const top = Math.min(pts[0].y, pts[6].y);
      const bot = Math.max(pts[2].y, pts[10].y);
      const g = c.createLinearGradient(0, top, 0, bot);
      g.addColorStop(0, SC(COL.bodyTrim, 1.20));
      g.addColorStop(0.5, COL.bodyTrim);
      g.addColorStop(1, SC(COL.bodyTrim, 0.74));
      c.fillStyle = g;
      c.fill();
    }
  });
  // 斗杆根部销
  tracePoly(ctx, circlePoly(P, boomTip[0], stickVHalf + 0.006, boomTip[1], 0.052, 10));
  ctx.fillStyle = SC(COL.steelDark, 1.2); ctx.fill();
  ctx.strokeStyle = '#2A2E31'; ctx.lineWidth = 0.8; ctx.stroke();

  drawLink(0.18);
  // 三个铰点销
  for (const pt of [idlerPivot, elbow, bLinkPin]) {
    tracePoly(ctx, circlePoly(P, pt[0], 0.185, pt[1], 0.038, 8));
    ctx.fillStyle = SC(COL.steel, 1.12); ctx.fill();
    ctx.strokeStyle = '#2A2E31'; ctx.lineWidth = 0.7; ctx.stroke();
  }
  // 斗杆油缸本体
  hydraulicCylinder(ctx, P(cylBase[0], 0.19, cylBase[1]), P(elbow[0], 0.19, elbow[1]), PX(0.10));
  };

  // ---------- 挖斗 ----------
  const depth = (pt) => depthU * pt[0] + depthZ * pt[1];
  const stickCenter = fStick(STICK_LEN * 0.86, 0);
  const bucketCenter = fBucket(0.28 * bScale, -0.08 * bScale);
  if (depth(bucketCenter) < depth(stickCenter)) {
    drawBucket(r, ctx, P, fBucket, ex, PX, depthU, depthZ, bScale);
    drawStickAndLinkage();
  } else {
    drawStickAndLinkage();
    drawBucket(r, ctx, P, fBucket, ex, PX, depthU, depthZ, bScale);
  }

  if (M.acc.dozer && depthU >= 0 && bladeAhead) drawDozer(r, ctx, M, H);
}

function drawFrontLamps(ctx, ex, { P, PX }) {
  for (const vv of [-0.26, 0.26]) {
    const lp = P(0.90, vv, 0.78);
    ctx.beginPath();
    ctx.arc(lp.x, lp.y, Math.max(1.6, PX(0.052)), 0, Math.PI * 2);
    ctx.fillStyle = ex.fuel > 0 ? COL.lamp : '#8A8A8A';
    ctx.fill();
    ctx.strokeStyle = '#3A332A';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }

}

// ============================================================
// 车型外观入口：按车型临时替换色板，绘制结束后立刻还原
// （绘制是同步的，同帧内多台不同车型也不会串色）
// ============================================================
function drawExcavator(r, ex) {
  const M = modelOf(ex);
  const saved = {};
  for (const k in M.palette) {
    saved[k] = COL[k];
    COL[k] = M.palette[k];
  }
  try {
    drawExcavatorCore(r, ex);
  } finally {
    for (const k in saved) COL[k] = saved[k];
  }
}

// ============================================================
// 车型附加部件（推铲 / 松土器 / 尖刺 / 防滚架 / 行李架 / 射灯 / 罐体 / 旗帜）
// H 为绘制上下文：{ P, P0, W2, PX, SC, a, cabU, cabV, cabW, cabD, cabZ0, cabZ1 }
// ============================================================

// 前置推土铲：装在车头最前方，贴地刮平
function panel(ctx, points, color, outline, width = 0.85) {
  tracePoly(ctx, points);
  ctx.fillStyle = color;
  ctx.fill();
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

function drawServiceHull(r, ctx, M, H) {
  const { P, W2, PX, SC, a, depthV, depthU, depthZ } = H;
  const { geom: G, armorStyle: style } = M;
  const sign = depthV >= 0 ? 1 : -1;
  const half = G.hullW * 0.48, rear = -G.hullLen * 0.54, front = rear + G.tailLen;
  const base = 0.67, roof = base + G.tailH;
  const nose = style === 'patch' ? 0.10 : style === 'slat' ? 0.25 : 0.18;
  const back = style === 'panel' ? 0.16 : style === 'vent' ? 0.08 : 0.11;
  const outline = [[rear + 0.08, base], [front + 0.08, base], [front + 0.10, roof - 0.22],
    [front - nose, roof], [rear + back, roof], [rear, roof - 0.13], [rear, base + 0.11]];
  extrudePart(r, ctx, outline, half, { P: (u, v, z) => P(u, v * sign, z), depthU, depthZ,
    near: COL.body, far: SC(COL.body, 0.56), side: COL.bodyTrim, outline: COL.chassisDark });
  const side = (u, z) => P(u, sign * (half + 0.006), z);
  const armor = [[rear + 0.05, base + 0.04], [front + 0.04, base + 0.04], [front + 0.04, base + 0.17],
    [front - nose - 0.07, base + 0.20], [rear + (style === 'patch' ? 0.30 : 0.22), roof - 0.14], [rear + 0.05, roof - 0.19]];
  panel(ctx, armor.map(([u, z]) => side(u, z)), SC(COL.chassis, 1.32), COL.chassisDark);
  const gap = style === 'slat' ? 0.042 : 0.053;
  for (let i = 0; i < (style === 'vent' ? 5 : 3); i++) {
    const z = roof - 0.08 - i * gap;
    tube(ctx, side(rear + 0.25, z), side(front - 0.23, z), PX(0.026), COL.cabDark, null, false);
  }
  for (const [u, z] of armor.slice(0, 4)) {
    const p = side(u - 0.027 * Math.sign(u - (rear + front) / 2), z + 0.028);
    ctx.fillStyle = COL.steelDark;
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.6, PX(0.015)), 0, Math.PI * 2); ctx.fill();
  }
  const chips = [[0.20, 0.31], [0.72, 0.10], [0.92, 0.34], [0.34, 0.08]];
  for (const [ratio, lift] of chips) {
    const u = rear + ratio * G.tailLen, z = base + lift * G.tailH / 0.53;
    panel(ctx, [side(u - 0.056, z + 0.02), side(u - 0.018, z + 0.034), side(u + 0.041, z + 0.01),
      side(u + 0.027, z - 0.023), side(u - 0.016, z - 0.013)], M.wear);
  }
  if (depthU < -0.08) {
    const grille = (v, z) => P(rear - 0.008, v, z);
    const top = roof - 0.14, bottom = base + 0.12;
    panel(ctx, [grille(-half * 0.64, bottom), grille(half * 0.64, bottom), grille(half * 0.64, top), grille(-half * 0.64, top)], COL.cabDark, COL.bucket);
    for (let i = 1; i <= 4; i++) {
      const z = bottom + (top - bottom) * i / 5;
      tube(ctx, grille(-half * 0.59, z), grille(half * 0.59, z), Math.max(0.7, PX(0.015)), COL.steelDark, null, false);
    }
    for (const v of [-half * 0.83, half * 0.83]) {
      tube(ctx, grille(v - 0.058, base + 0.18), grille(v + 0.058, base + 0.18), PX(0.047), '#B45A42', COL.cabDark, false);
    }
  }
  const exPos = W2(-0.46, -0.69);
  r.cylinder(exPos.x, exPos.y, 0.88, 0.064, 0.86, '#464849');
  tube(ctx, P(-0.46, -0.69, 1.72), P(-0.53, -0.69, 1.79), PX(0.11), '#373B3C', COL.cabDark, false);
  if (M.acc.dualPipe) {
    const second = W2(-0.67, -0.60);
    r.cylinder(second.x, second.y, 0.90, 0.058, 0.72, '#565655');
    tube(ctx, P(-0.67, -0.60, 1.60), P(-0.73, -0.60, 1.65), PX(0.10), '#414343', COL.cabDark, false);
  }
}

function drawCab(r, ctx, M, H) {
  const { P, W2, PX, SC, a, depthV, depthU, depthZ } = H;
  const { cabU, cabV, cabW, cabD, cabZ0, cabZ1 } = M.geom;
  const face = depthV >= 0 ? 1 : -1;
  const rear = cabU - cabW / 2, front = cabU + cabW / 2, vh = cabD / 2;
  const rise = cabZ1 - cabZ0, brow = cabZ1 - 0.16 * rise;
  const shape = [[rear + 0.06, cabZ0], [front - 0.06, cabZ0], [front, cabZ0 + 0.15 * rise],
    [front, brow], [front - 0.15, cabZ1], [rear + 0.055, cabZ1], [rear, cabZ1 - 0.12]];
  extrudePart(r, ctx, shape, vh, { P: (u, v, z) => P(u, cabV + v * face, z), depthU, depthZ,
    near: COL.cab, far: COL.cabDark, side: COL.cab, outline: COL.cabDark });
  const zTop = cabZ0 + rise * 0.77, zLow = cabZ0 + rise * 0.39;
  const window = points => {
    const top = Math.min(...points.map(p => p.y)), bottom = Math.max(top + 1, ...points.map(p => p.y));
    const fill = ctx.createLinearGradient(0, top, 0, bottom);
    fill.addColorStop(0, COL.glassHi);
    fill.addColorStop(0.27, COL.glass);
    fill.addColorStop(1, COL.glassDeep);
    panel(ctx, points, fill, '#24282B', 1.2);
  };
  const side = (u, z) => P(u, cabV + (vh + 0.005) * face, z);
  window([side(rear + 0.10, zLow), side(front - 0.095, zLow), side(front - 0.095, zTop), side(rear + 0.10, zTop)]);
  tube(ctx, side(cabU - 0.08, zLow), side(cabU - 0.08, zTop), PX(0.045), COL.cabDark, null, false);
  panel(ctx, [side(rear + 0.10, cabZ0 + 0.08), side(front - 0.11, cabZ0 + 0.08),
    side(front - 0.11, zLow - 0.06), side(rear + 0.17, zLow - 0.06)], COL.bodyTrim, COL.cabDark);
  tube(ctx, side(rear + 0.19, zLow - 0.035), side(rear + 0.28, zLow - 0.035), PX(0.025), COL.steelLight, null, false);
  if (depthU > 0.03) {
    const windscreen = (v, z) => P(front + 0.006, cabV + v, z);
    const left = -vh * 0.76, right = vh * 0.76;
    window([windscreen(left, zLow), windscreen(right, zLow), windscreen(right, zTop), windscreen(left, zTop)]);
    tube(ctx, windscreen(left * 0.75, zLow + 0.027), windscreen(right * 0.39, zTop - 0.06), PX(0.018), COL.cabDark, null, false);
  }
  const roof = W2(cabU - 0.055, cabV);
  r.obox(roof.x, roof.y, cabZ1 - 0.016, cabW - 0.12, cabD + 0.06, 0.055, a, SC(COL.cab, 1.28),
    { outline: COL.cabDark, outlineWidth: 0.9, shadowAO: false });
  const step = W2(cabU + 0.03, cabV + vh + 0.035);
  r.obox(step.x, step.y, cabZ0 - 0.09, cabW * 0.62, 0.16, 0.065, a, COL.steelDark,
    { outline: COL.cabDark, outlineWidth: 0.7, shadowAO: false });
  for (const v of [cabV - vh * 0.58, cabV + vh * 0.58]) {
    const lamp = W2(cabU + cabW * 0.32, v);
    r.obox(lamp.x, lamp.y, cabZ1 + 0.035, 0.11, 0.12, 0.075, a, r.darkK > 0.18 ? COL.lamp : '#BDBAA5',
      { outline: COL.cabDark, outlineWidth: 0.8, shadowAO: false });
  }
}

function drawDeck(r, ctx, M, H, depthV) {
  const { P, W2, PX, SC, a } = H;
  const { hullW, hullLen } = M.geom;
  const side = depthV >= 0 ? 1 : -1, half = hullW / 2;
  const length = hullLen * 0.47;
  const rail = (u, z) => P(u, (half + 0.02) * side, z);
  panel(ctx, [rail(-0.14, 0.55), rail(length, 0.55), rail(length, 0.64), rail(0.80 * length, 0.74),
    rail(0.32, 0.74), rail(0.23, 0.68), rail(-0.14, 0.67)], SC(COL.chassis, 1.28), COL.chassisDark);
  for (const u of [0.36, 0.61, length - 0.11]) {
    tube(ctx, rail(u, 0.59), rail(u, 0.66), Math.max(0.7, PX(0.018)), COL.steelDark, null, false);
  }
  const step = W2(0.42, -0.59);
  r.obox(step.x, step.y, 0.69, 0.60, 0.20, 0.10, a, SC(COL.chassis, 1.05), { outline: COL.chassisDark, shadowAO: false });
  for (const v of [-0.44, -0.54]) {
    const a0 = P(-0.36, v, 0.86), elbow = P(-0.16, v, 0.84), a1 = P(0.42, v, 0.78);
    tube(ctx, a0, elbow, PX(0.038), COL.steelDark, COL.chassisDark, false);
    tube(ctx, elbow, a1, PX(0.038), COL.steelDark, COL.chassisDark, false);
  }
}

function drawDozer(r, ctx, M, H) {
  const { P0, W2, SC, a, depthU, depthV, depthZ } = H;
  const { geom: G } = M;
  const u = G.trackLen / 2 + 0.14, z0 = G.bladeLift, z1 = z0 + G.bladeH;
  const half = G.bladeW / 2;
  const near = depthV >= 0 ? 1 : -1;
  const sheet = [[u + 0.13, z0], [u + 0.17, z0 + 0.08], [u + 0.02, z0 + G.bladeH * 0.48],
    [u - 0.055, z1 - 0.07], [u + 0.015, z1], [u - 0.11, z1], [u - 0.19, z1 - 0.10], [u - 0.11, z0 + 0.12]];
  for (const vv of [-0.73 * half, 0.73 * half]) {
    tube(ctx, P0(0.66, vv, 0.32), P0(u - 0.12, vv, z0 + 0.21), H.PX(0.10), COL.steelDark, COL.chassisDark, false);
  }
  extrudePart(r, ctx, sheet, half, { P: (pos, v, z) => P0(pos, v * near, z), depthU, depthZ,
    near: SC(COL.bucket, 0.87), far: COL.bucketDark, side: COL.bucket, outline: COL.chassisDark });
  // 铲刃（底部加厚耐磨条）
  const edge = W2(u + 0.12, 0);
  r.obox(edge.x, edge.y, z0, 0.14, G.bladeW + 0.04, 0.08, a, SC(COL.steelDark, 1.10),
    { outline: '#22262A', outlineWidth: 0.7, shadowAO: false, rim: false });
  if (depthU > 0) for (const ratio of [-0.82, -0.54, -0.26, 0.02, 0.30, 0.58, 0.86]) {
    const vv = ratio * half;
    const bolt = P0(u + 0.197, vv, z0 + 0.050);
    ctx.fillStyle = M.wear;
    ctx.beginPath(); ctx.arc(bolt.x, bolt.y, Math.max(0.65, r.camZoom), 0, Math.PI * 2); ctx.fill();
    const corner = W2(u + 0.16, vv);
    r.obox(corner.x, corner.y, Math.max(0, z0 - 0.033), 0.09, 0.085, 0.068, a, COL.bucketDark,
      { outline: COL.chassisDark, outlineWidth: 0.7, shadowAO: false, rim: false });
  }
}

// 后置松土器：车尾横梁 + 两根齿杆
function drawRipper(r, ctx, M, H) {
  const { P0, W2, SC, a } = H;
  const beam = W2(-1.28, 0);
  r.obox(beam.x, beam.y, 0.44, 0.20, 0.96, 0.15, a, SC(COL.chassis, 1.04),
    { outline: '#1B1913', outlineWidth: 0.8 });
  for (const vv of [-0.36, 0.36]) {
    const bar = W2(-1.36, vv);
    r.obox(bar.x, bar.y, 0.08, 0.13, 0.17, 0.40, a, SC(COL.steelDark, 1.12),
      { outline: '#22262A', outlineWidth: 0.7, shadowAO: false, rim: false });
    // 齿尖（向外下方伸出的三角）
    const t0 = P0(-1.52, vv - 0.10, 0.02);
    const t1 = P0(-1.40, vv, 0.20);
    const t2 = P0(-1.52, vv + 0.10, 0.02);
    ctx.beginPath();
    ctx.moveTo(t0.x, t0.y); ctx.lineTo(t1.x, t1.y); ctx.lineTo(t2.x, t2.y);
    ctx.closePath();
    ctx.fillStyle = SC(COL.steelLight, 0.72);
    ctx.fill();
    ctx.strokeStyle = '#20242A';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
}

// 侧装甲尖刺：沿回转平台外挑的三角刺
function drawSpikes(ctx, { P, SC }, side) {
  const z0 = 0.50, z1 = 0.88, zm = 0.70;
  for (const uu of [-0.56, -0.14, 0.28]) {
    const v0 = side * 0.76;
    const b1 = P(uu - 0.10, v0, z0);
    const b2 = P(uu + 0.10, v0, z0);
    const b3 = P(uu + 0.10, v0, z1);
    const b4 = P(uu - 0.10, v0, z1);
    const tip = P(uu, side * 1.14, zm);
    for (const [face, color] of [
      [[b1, b2, b3, b4], SC(COL.chassisDark, 1.45)],
      [[b2, b1, tip], SC(COL.steelDark, 0.82)],
      [[b3, b2, tip], SC(COL.steelDark, 1.04)],
      [[b4, b3, tip], SC(COL.steel, 1.02)],
      [[b1, b4, tip], SC(COL.steelDark, 1.04)]
    ]) {
      if (projectedWinding(face) * side > 1e-8) panel(ctx, face, color, '#171A1D', 0.8);
    }
  }
}

// 驾驶室防滚架
function drawCage(ctx, M, H, foreground) {
  const { P, depthU, depthV, PX } = H;
  const { cabU, cabV, cabW, cabD, cabZ1 } = M.geom;
  const u0 = cabU - cabW / 2 - 0.03, u1 = cabU + cabW / 2 + 0.03;
  const v0 = cabV - cabD / 2 - 0.03, v1 = cabV + cabD / 2 + 0.03;
  const z0 = 0.74, z1 = cabZ1 + 0.24;
  const col = '#AEB4B8';
  const edge = 'rgba(30,34,38,0.62)';
  for (const [u, v] of [[u0, v0], [u1, v0], [u0, v1], [u1, v1]]) {
    const front = (u - cabU) * depthU > 1e-8 || (v - cabV) * depthV > 1e-8;
    if (front === foreground) tube(ctx, P(u, v, z0), P(u, v, z1), PX(0.042), col, edge, false);
  }
  if ((depthV > 1e-8) === foreground) {
    const zm = (z0 + z1) / 2;
    tube(ctx, P(u0, v1, zm), P(u1, v1, zm), PX(0.034), col, edge, false);
  }
  if (!foreground) return;
  tube(ctx, P(u0, v0, z1), P(u1, v0, z1), 1.9, col, edge, false);
  tube(ctx, P(u0, v1, z1), P(u1, v1, z1), 1.9, col, edge, false);
  tube(ctx, P(u0, v0, z1), P(u0, v1, z1), 1.9, col, edge, false);
  tube(ctx, P(u1, v0, z1), P(u1, v1, z1), 1.9, col, edge, false);
}

// 车顶行李架 + 备件箱
function drawRoofRack(r, ctx, M, H) {
  const { P, SC, a, W2 } = H;
  const { cabU, cabV, cabW, cabD, cabZ1 } = M.geom;
  const z0 = cabZ1 + 0.055;
  const rack = W2(cabU, cabV);
  r.obox(rack.x, rack.y, z0, cabW + 0.10, cabD + 0.12, 0.045, a, SC(COL.chassis, 1.06),
    { outline: '#1C1A15', outlineWidth: 0.7, shadowAO: false, rim: false });
  // 护栏
  const u0 = cabU - cabW / 2 - 0.02, u1 = cabU + cabW / 2 + 0.02;
  const v0 = cabV - cabD / 2 - 0.03, v1 = cabV + cabD / 2 + 0.03;
  const zr = z0 + 0.16;
  for (const c of [[u0, v0], [u1, v0], [u0, v1], [u1, v1]]) {
    tube(ctx, P(c[0], c[1], z0), P(c[0], c[1], zr), 1.5, '#C3C9CC', 'rgba(30,34,38,0.55)', false);
  }
  tube(ctx, P(u0, v0, zr), P(u1, v0, zr), 1.5, '#C3C9CC', 'rgba(30,34,38,0.55)', false);
  tube(ctx, P(u0, v1, zr), P(u1, v1, zr), 1.5, '#C3C9CC', 'rgba(30,34,38,0.55)', false);
  // 备件箱
  const box = W2(cabU - 0.10, cabV + 0.02);
  r.obox(box.x, box.y, z0 + 0.045, 0.22, 0.20, 0.16, a, SC(COL.bodyDark, 1.05),
    { outline: '#1C1A15', outlineWidth: 0.6, shadowAO: false, rim: false });
}

// 车顶长条射灯
function drawLightBar(r, ctx, M, H) {
  const { P, W2, a, PX, depthU } = H;
  const { cabU, cabV, cabW, cabD, cabZ1 } = M.geom;
  const bar = W2(cabU + cabW / 2 - 0.06, cabV);
  r.obox(bar.x, bar.y, cabZ1 + 0.07, 0.13, Math.min(0.52, cabD + 0.02), 0.075, a, '#33383C',
    { outline: '#15181A', outlineWidth: 0.6, shadowAO: false, rim: false });
  if (depthU <= 0) return;
  const lit = (r.darkK || 0) > 0.18;
  for (let i = 0; i < 3; i++) {
    const vv = cabV - 0.17 + i * 0.17;
    const p = P(cabU + cabW / 2 - 0.005, vv, cabZ1 + 0.105);
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(1.5, PX(0.042)), 0, Math.PI * 2);
    ctx.fillStyle = lit ? '#EAF6FF' : '#B9C6CC';
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,24,28,0.8)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }
}

// 后置罐体（消毒液 / 副油箱）
function drawTanks(r, ctx, M, H) {
  const { W2, P, SC, depthV } = H;
  const near = depthV >= 0 ? 0.42 : -0.42;
  for (const vv of [-near, near]) {
    const c = W2(-0.82, vv);
    r.cylinder(c.x, c.y, 0.72, 0.145, 0.54, COL.bodyTrim, { top: SC(COL.steelLight, 0.92) });
    // 箍带 + 阀门
    tube(ctx, P(-0.82, vv, 0.84), P(-0.82, vv, 0.94), 1.6, SC(COL.steelDark, 1.08), null, false);
    r.cylinder(c.x, c.y, 1.26, 0.05, 0.08, COL.steelDark);
  }
}

// 车尾旗帜（布面随时间摆动）
function drawFlag(r, ctx, M, H) {
  const { P } = H;
  const pu = -1.02, pv = 0.62;
  const base = P(pu, pv, 1.14);
  const top = P(pu, pv, 2.04);
  tube(ctx, base, top, 1.6, '#B9BFC2', 'rgba(28,32,36,0.6)', false);
  const seg = 7;
  const topPts = [], botPts = [];
  const cloth = M.flagColor || M.accent;
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const wob = Math.sin((r.time || 0) * 6 - t * 3.2) * 0.05 * t;
    const uu = pu + 0.05 + t * 0.46;
    topPts.push(P(uu, pv + wob, 2.00 - t * 0.05));
    botPts.push(P(uu, pv + wob, 1.72 + t * 0.09));
  }
  ctx.beginPath();
  ctx.moveTo(topPts[0].x, topPts[0].y);
  for (let i = 1; i < topPts.length; i++) ctx.lineTo(topPts[i].x, topPts[i].y);
  for (let i = botPts.length - 1; i >= 0; i--) ctx.lineTo(botPts[i].x, botPts[i].y);
  ctx.closePath();
  const g = ctx.createLinearGradient(topPts[0].x, topPts[0].y, botPts[0].x, botPts[0].y);
  g.addColorStop(0, r.shade(cloth, 1.16));
  g.addColorStop(1, r.shade(cloth, 0.74));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(28,24,20,0.75)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  // 旗面暗纹
  ctx.strokeStyle = 'rgba(40,30,20,0.28)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(topPts[2].x, topPts[2].y);
  ctx.lineTo(botPts[2].x, botPts[2].y);
  ctx.stroke();
}

// 车型附加部件总入口（画在驾驶室之后、动臂之前）
// 挖斗宽度（随斗容升级略变宽，保持“改装”可感知）
function bucketVHalf(ex) {
  const lv = (ex.upgrades && ex.upgrades.bucket) || 0;
  return modelOf(ex).geom.bucketWidth * 0.5 + lv * 0.006;
}

// ============================================================
// 挖斗：侧板 + 背板 + 刃口 + 斗齿 + 侧刃 + 耳板
// ============================================================
function drawBucket(r, ctx, P, fB0, ex, PX, depthU, depthZ, bScale) {
  const SC = (c, k) => r.shade(c, k);
  const BUCKET_SCALE = bScale || 0.90;
  const fB = (u, z) => fB0(u * BUCKET_SCALE, z * BUCKET_SCALE);
  const vHalf = bucketVHalf(ex);
  const outerWorld = BUCKET_OUTER.map(p => fB(p[0], p[1]));
  const farPts = projectProfile(P, outerWorld, -vHalf);
  const nearPts = projectProfile(P, outerWorld, vHalf);

  const yMin = (arr) => Math.min.apply(null, arr.map(q => q.y));
  const yMax = (arr) => Math.max.apply(null, arr.map(q => q.y));

  // ---------- 1. 远侧板：斗体厚度（背向相机的一侧） ----------
  tracePoly(ctx, farPts);
  {
    const g = ctx.createLinearGradient(0, yMin(farPts), 0, yMax(farPts));
    g.addColorStop(0, '#3A4045');
    g.addColorStop(1, '#1B1F22');
    ctx.fillStyle = g;
  }
  ctx.fill();
  ctx.strokeStyle = '#0E1113';
  ctx.lineWidth = 1;
  ctx.stroke();

  // ---------- 2. 外轮廓侧带（斗体钢板厚度） ----------
  const mouth = [];
  const N = outerWorld.length;
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    const du = outerWorld[j][0] - outerWorld[i][0];
    const dz = outerWorld[j][1] - outerWorld[i][1];
    if (!bandVisible(du, dz, depthU, depthZ)) continue;
    const face = [nearPts[i], nearPts[j], farPts[j], farPts[i]];
    if (i >= BUCKET_MOUTH_START && i < BUCKET_MOUTH_END) {
      mouth.push(face);
      continue;
    }
    const len = Math.hypot(du, dz) || 1;
    const nu = dz / len, nz = -du / len;
    const k = 0.86 + 0.26 * nu - 0.24 * nz;
    tracePoly(ctx, face);
    ctx.fillStyle = SC(COL.bucket, clamp(k, 0.55, 1.15));
    ctx.fill();
    ctx.strokeStyle = '#1A1D20';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }

  if (mouth.length) drawBucketMouth(ctx, P, fB, PX, mouth, ex);
  drawBucketTeeth(ctx, P, fB, ex, vHalf);

  // ---------- 3. 近侧板（整块钢板，实心） ----------
  tracePoly(ctx, nearPts);
  const gPl = ctx.createLinearGradient(0, yMin(nearPts), 0, yMax(nearPts));
  gPl.addColorStop(0, '#CBD1D4');
  gPl.addColorStop(0.30, '#A8AFB3');
  gPl.addColorStop(0.68, '#868C92');
  gPl.addColorStop(1, '#666D73');
  ctx.fillStyle = gPl;
  ctx.fill();
  ctx.strokeStyle = '#22262A';
  ctx.lineWidth = 1.3;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 侧板分块焊缝
  ctx.save();
  tracePoly(ctx, nearPts);
  ctx.clip();
  ctx.strokeStyle = 'rgba(72,78,84,0.35)';
  ctx.lineWidth = 1;
  for (const seg of [
    [fB(-0.10, -0.14), fB(0.16, -0.31)],
    [fB(0.16, -0.31), fB(0.46, -0.27)],
    [fB(0.46, -0.27), fB(0.64, -0.14)]
  ]) {
    const a1 = P(seg[0][0], vHalf + 0.004, seg[0][1]);
    const a2 = P(seg[1][0], vHalf + 0.004, seg[1][1]);
    ctx.beginPath(); ctx.moveTo(a1.x, a1.y); ctx.lineTo(a2.x, a2.y); ctx.stroke();
  }
  ctx.restore();

  // ---------- 6. 刃口加强板（沿斗口，厚钢板高光） ----------
  const lipA = fB(0.685, -0.055), lipB = fB(0.655, 0.065);
  const lp1 = P(lipA[0], vHalf + 0.006, lipA[1]);
  const lp2 = P(lipB[0], vHalf + 0.006, lipB[1]);
  tube(ctx, lp1, lp2, PX(0.042), '#D7DDE0', '#22252A', true);

  // ---------- 7. 侧刃（可换耐磨板 + 螺栓） ----------
  const cutPts = [
    P(fB(0.56, -0.24)[0], vHalf + 0.008, fB(0.56, -0.24)[1]),
    P(fB(0.665, -0.135)[0], vHalf + 0.008, fB(0.665, -0.135)[1]),
    P(fB(0.700, -0.075)[0], vHalf + 0.008, fB(0.700, -0.075)[1]),
    P(fB(0.610, -0.060)[0], vHalf + 0.008, fB(0.610, -0.060)[1])
  ];
  tracePoly(ctx, cutPts);
  ctx.fillStyle = SC(COL.steelLight, 0.80);
  ctx.fill();
  ctx.strokeStyle = '#25292C';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  for (const bu of [0.605, 0.665]) {
    tracePoly(ctx, circlePoly(P, fB(bu, -0.14)[0], vHalf + 0.012, fB(bu, -0.14)[1], 0.016, 6));
    ctx.fillStyle = '#3E4448';
    ctx.fill();
  }

  drawBucketHardware(ctx, P, fB, PX, SC, vHalf, nearPts);
}

function drawBucketMouth(ctx, P, fB, PX, mouth, ex) {
  const ys = mouth.flat().map(point => point.y);
  const top = Math.min(...ys), bottom = Math.max(...ys);
  const inner = ctx.createLinearGradient(0, top, 0, bottom);
  inner.addColorStop(0, COL.bucketDark);
  inner.addColorStop(1, COL.bucketDeep);
  ctx.beginPath();
  for (const face of mouth) appendPoly(ctx, face);
  ctx.fillStyle = inner;
  ctx.fill();
  const fill = Math.min(1, Math.max(ex.dirt || 0, (ex.totalCarried || 0) / 60));
  if (fill <= 0.02) return;
  ctx.save();
  ctx.clip();
  const [u, z] = fB(0.34, 0.13);
  const center = P(u, 0, z);
  const dirt = ctx.createLinearGradient(0, top, 0, bottom);
  dirt.addColorStop(0, COL.dirtLight);
  dirt.addColorStop(1, COL.dirtDark);
  ctx.beginPath();
  ctx.ellipse(center.x, center.y, PX(0.25 + fill * 0.24), PX(0.05 + fill * 0.18), 0, 0, Math.PI * 2);
  ctx.fillStyle = dirt;
  ctx.fill();
  ctx.restore();
}

function drawBucketTeeth(ctx, P, fB, ex, vHalf) {
  const span = vHalf * 2 - 0.14;
  const toothShape = [
    [0.640, -0.062], [0.760, -0.052], [0.870, -0.014],
    [0.870, 0.014], [0.760, 0.046], [0.640, 0.054]
  ];
  const tipShape = [
    [0.800, -0.036], [0.870, -0.014], [0.870, 0.014], [0.800, 0.032]
  ];
  const teeth = modelOf(ex).geom.teeth;
  for (let i = 0; i < teeth; i++) {
    const vv = -vHalf + 0.07 + i * span / (teeth - 1);
    const pts = toothShape.map(q => {
      const w = fB(q[0], q[1]);
      return P(w[0], vv, w[1]);
    });
    tracePoly(ctx, pts);
    const ys = pts.map(point => point.y);
    const gT = ctx.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys));
    gT.addColorStop(0, '#79818A');
    gT.addColorStop(0.42, '#484E53');
    gT.addColorStop(1, '#1D2124');
    ctx.fillStyle = gT;
    ctx.fill();
    ctx.strokeStyle = '#131517';
    ctx.lineWidth = 1;
    ctx.lineJoin = 'round';
    ctx.stroke();
    // 齿尖硬质合金
    const tipPts = tipShape.map(q => {
      const w = fB(q[0], q[1]);
      return P(w[0], vv + 0.004, w[1]);
    });
    tracePoly(ctx, tipPts);
    ctx.fillStyle = '#C2C8CC';
    ctx.fill();
    // 齿座销
    const pinW = fB(0.700, 0);
    tracePoly(ctx, circlePoly(P, pinW[0], vv + 0.006, pinW[1], 0.013, 6));
    ctx.fillStyle = '#525A5F';
    ctx.fill();
  }

}

function drawBucketHardware(ctx, P, fB, PX, SC, vHalf, nearPts) {
  for (const ev of [-0.10, 0.10]) {
    const earPts = [
      fB(-0.12, 0.10), fB(-0.02, 0.24), fB(0.10, 0.22), fB(0.12, 0.10), fB(-0.02, 0.02)
    ].map(q => P(q[0], ev, q[1]));
    tracePoly(ctx, earPts);
    ctx.fillStyle = SC(COL.bucket, 0.84);
    ctx.fill();
    ctx.strokeStyle = '#22252A';
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }
  const pin = fB(0, 0);
  const pnA = P(pin[0], -vHalf - 0.02, pin[1]), pnB = P(pin[0], vHalf + 0.02, pin[1]);
  tube(ctx, pnA, pnB, PX(0.046), SC(COL.steel, 0.98), '#2A2E31', true);
  tracePoly(ctx, circlePoly(P, pin[0], vHalf + 0.03, pin[1], 0.036, 10));
  ctx.fillStyle = SC(COL.steelDark, 1.15);
  ctx.fill();
  ctx.strokeStyle = '#2A2E31';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // ---------- 10. 斗底耐磨条 ----------
  ctx.save();
  tracePoly(ctx, nearPts);
  ctx.clip();
  for (const bv of [-0.15, 0.0, 0.15]) {
    const a1 = fB(0.12, -0.330), a2 = fB(0.42, -0.305);
    tube(ctx, P(a1[0], bv, a1[1]), P(a2[0], bv, a2[1]), PX(0.030),
      SC(COL.steelLight, 0.66), null, false);
  }
  ctx.restore();
}

module.exports = { drawExcavator, bucketVHalf, projectedWinding };
