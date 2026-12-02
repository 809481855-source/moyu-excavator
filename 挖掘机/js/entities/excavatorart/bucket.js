// ============================================================
// 挖斗：外轮廓 / 斗口 / 斗齿 / 耳板硬件
// ============================================================
const { modelOf } = require('../excavatorModels.js');
const {
  COL, clamp, tracePoly, appendPoly, projectedWinding, circlePoly, partFrame,
  projectProfile, bandVisible, extrudePart, tube,
  BUCKET_OUTER, BUCKET_MOUTH_START, BUCKET_MOUTH_END, TOOTH_PROFILE
} = require('./shared.js');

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

module.exports = {
  bucketVHalf, drawBucket, drawBucketMouth, drawBucketTeeth, drawBucketHardware
};
