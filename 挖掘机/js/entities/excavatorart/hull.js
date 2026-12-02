// ============================================================
// 车型附加部件：发动机罩 / 驾驶室 / 甲板 / 推铲 / 松土器 /
// 尖刺 / 防滚架 / 行李架 / 射灯 / 罐体 / 旗帜
// ============================================================
const {
  COL, clamp, tracePoly, appendPoly, projectedWinding, circlePoly, partFrame,
  projectProfile, bandVisible, extrudePart, tube, hydraulicCylinder,
  solveLinkElbow, stadiumProfile
} = require('./shared.js');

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

module.exports = {
  panel, drawServiceHull, drawCab, drawDeck, drawDozer, drawRipper,
  drawSpikes, drawCage, drawRoofRack, drawLightBar, drawTanks, drawFlag
};
