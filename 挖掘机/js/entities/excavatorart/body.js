// ============================================================
// 挖掘机主体：履带 / 底盘 / 回转平台 / 动臂 / 斗杆 / 整机入口
// ============================================================
const { modelOf } = require('../excavatorModels.js');
const { ARM_V, armPose, bucketSize } = require('../excavatorRig.js');
const {
  COL, clamp, trackProfiles, tracePoly, appendPoly, projectedWinding, circlePoly, partFrame,
  projectProfile, bandVisible, extrudePart, tube, hydraulicCylinder,
  solveLinkElbow, stadiumProfile,
  BOOM_PROFILE, STICK_PROFILE, BUCKET_OUTER,
  BUCKET_MOUTH_START, BUCKET_MOUTH_END, TOOTH_PROFILE
} = require('./shared.js');
const {
  panel, drawServiceHull, drawCab, drawDeck, drawDozer, drawRipper,
  drawSpikes, drawCage, drawRoofRack, drawLightBar, drawTanks, drawFlag
} = require('./hull.js');
const { drawBucket, drawBucketMouth, drawBucketTeeth, drawBucketHardware } = require('./bucket.js');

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

module.exports = { drawExcavatorCore, drawWorkingArm, drawFrontLamps, drawExcavator };
