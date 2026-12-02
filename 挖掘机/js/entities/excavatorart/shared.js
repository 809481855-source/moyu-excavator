// ============================================================
// 挖掘机绘制共用：色板 / 轮廓与挤压工具 / 液压件 / 臂架与挖斗轮廓
// ============================================================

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

module.exports = {
  COL, clamp, trackProfiles, tracePoly, appendPoly, projectedWinding, circlePoly, partFrame,
  projectProfile, bandVisible, extrudePart, tube, hydraulicCylinder,
  solveLinkElbow, stadiumProfile,
  BOOM_PROFILE, STICK_PROFILE, BUCKET_OUTER,
  BUCKET_MOUTH_START, BUCKET_MOUTH_END, TOOTH_PROFILE
};
