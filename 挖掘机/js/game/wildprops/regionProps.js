// ============================================================
// 大地图分区道具（营地路灯 / 门牌 / 城市路灯 / 芦苇 / 睡莲 /
// 干草垛 / 破船 / 木料堆）
// ============================================================
const { UI } = require('../../ui/uiTheme.js');
const { ground, rrect, tired, propVariant, viOf } = require('./shared.js');

// ============================================================
// 大地图分区新增道具：营地路灯 / 门牌 / 城市路灯 / 芦苇 / 睡莲 /
// 干草垛 / 破船 / 木料堆
// ============================================================

// 营地路灯：木杆 + 暖黄灯罩，夜里发光
function campLamp(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s || 1;
  const base = r.worldToScreen(x, y, 0);
  const top = r.worldToScreen(x, y, 2.05 * s);
  ctx.save();
  ctx.lineCap = 'round';
  // 杆
  ctx.strokeStyle = '#4A3A28';
  ctx.lineWidth = Math.max(1.4, 3.2 * z * s);
  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.lineTo(top.x, top.y);
  ctx.stroke();
  // 横臂
  ctx.lineWidth = Math.max(1, 2 * z * s);
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.lineTo(top.x + 10 * z * s, top.y - 3 * z * s);
  ctx.stroke();
  // 灯罩
  const lp = { x: top.x + 10 * z * s, y: top.y - 2 * z * s };
  ctx.fillStyle = '#2E2A22';
  ctx.beginPath();
  ctx.moveTo(lp.x - 6 * z * s, lp.y - 3 * z * s);
  ctx.lineTo(lp.x + 6 * z * s, lp.y - 3 * z * s);
  ctx.lineTo(lp.x + 4 * z * s, lp.y + 3 * z * s);
  ctx.lineTo(lp.x - 4 * z * s, lp.y + 3 * z * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#FFD98A';
  ctx.fillRect(lp.x - 3 * z * s, lp.y + 1 * z * s, 6 * z * s, 2.2 * z * s);
  // 夜间光晕
  if ((r.darkK || 0) > 0.15) {
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(lp.x, lp.y, 0, lp.x, lp.y, 34 * z * s);
    g.addColorStop(0, 'rgba(255,206,120,' + (0.34 * r.darkK) + ')');
    g.addColorStop(1, 'rgba(255,180,80,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(lp.x, lp.y, 34 * z * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return true;
}

// 营地大门内门牌
function campSign(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s || 1;
  const a = r.worldToScreen(x, y, 0);
  const b = r.worldToScreen(x, y, 1.9 * s);
  ctx.save();
  ctx.strokeStyle = '#5A4228';
  ctx.lineWidth = Math.max(1.4, 2.6 * z);
  ctx.lineCap = 'round';
  for (const off of [-0.55, 0.55]) {
    const o = r.worldToScreen(x + off * s, y, 0);
    const t = r.worldToScreen(x + off * s, y, 1.9 * s);
    ctx.beginPath();
    ctx.moveTo(o.x, o.y);
    ctx.lineTo(t.x, t.y);
    ctx.stroke();
  }
  const w = 52 * z * s, h = 20 * z * s;
  ctx.fillStyle = '#C9B183';
  ctx.strokeStyle = '#6E5632';
  ctx.lineWidth = 1.4;
  ctx.fillRect(b.x - w / 2, b.y - h / 2, w, h);
  ctx.strokeRect(b.x - w / 2, b.y - h / 2, w, h);
  ctx.fillStyle = '#4A3418';
  ctx.font = UI.font((11 * z * s), true, '"PingFang SC", sans-serif');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('避难所', b.x, b.y - 1 * z);
  ctx.font = UI.font((6 * z * s), true, 'sans-serif');
  ctx.fillText('SHELTER', b.x, b.y + 7 * z * s);
  ctx.restore();
  return true;
}

// 城市路灯：灰色金属杆，灯头大多已经损坏
function streetLamp(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s || 1;
  const base = r.worldToScreen(x, y, 0);
  const top = r.worldToScreen(x, y, 3.2 * s);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#3C4044';
  ctx.lineWidth = Math.max(1.6, 3.6 * z * s);
  ctx.beginPath();
  ctx.moveTo(base.x, base.y);
  ctx.lineTo(top.x, top.y);
  ctx.stroke();
  ctx.strokeStyle = '#6E767C';
  ctx.lineWidth = Math.max(0.8, 1.6 * z * s);
  ctx.beginPath();
  ctx.moveTo(base.x - 0.8 * z, base.y);
  ctx.lineTo(top.x - 0.8 * z, top.y);
  ctx.stroke();
  // 弯臂与灯头
  ctx.strokeStyle = '#4A5054';
  ctx.lineWidth = Math.max(1, 2.2 * z * s);
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.quadraticCurveTo(top.x + 9 * z * s, top.y - 6 * z * s, top.x + 18 * z * s, top.y - 4 * z * s);
  ctx.stroke();
  const odd = (Math.abs(Math.round(x * 7) + Math.round(y * 11)) & 1) === 1;
  const vi = viOf(p);
  ctx.fillStyle = odd ? '#3A3E42' : '#5A5048';
  ctx.fillRect(top.x + 15 * z * s, top.y - 6 * z * s, 8 * z * s, 3 * z * s);
  // 灯头碎裂 / 还亮着 / 灯罩掉了，三种状态各不同
  if (vi === 0) {
    ctx.fillStyle = 'rgba(255,222,150,0.8)';
    ctx.fillRect(top.x + 16 * z * s, top.y - 5 * z * s, 6 * z * s, 1.4 * z * s);
  } else if (vi === 2) {
    ctx.fillStyle = 'rgba(30,34,36,0.9)';
    ctx.fillRect(top.x + 16 * z * s, top.y - 5 * z * s, 6 * z * s, 1.4 * z * s);
    // 碎玻璃散在地上
    for (let i = 0; i < 3; i++) {
      const gp = r.worldToScreen(x + (0.2 + i * 0.2) * s, y + 0.3 * s, 0.02);
      ctx.fillStyle = 'rgba(214,226,228,0.4)';
      ctx.beginPath();
      ctx.moveTo(gp.x, gp.y - 1.4 * z);
      ctx.lineTo(gp.x + 1.8 * z, gp.y + 1 * z);
      ctx.lineTo(gp.x - 1.4 * z, gp.y + 1 * z);
      ctx.closePath();
      ctx.fill();
    }
  }
  // 杆身上的旧告示贴纸与锈斑
  if (vi === 1 || vi === 3) {
    const sp = r.worldToScreen(x, y, 1.1 * s);
    ctx.fillStyle = 'rgba(226,214,178,0.55)';
    ctx.fillRect(sp.x - 2.4 * z, sp.y - 4 * z, 4.8 * z, 8 * z);
    ctx.fillStyle = 'rgba(90,70,44,0.4)';
    ctx.fillRect(sp.x - 1.6 * z, sp.y - 2 * z, 3.2 * z, 1.2 * z);
  }
  if (vi >= 2) {
    const rp = r.worldToScreen(x, y, 0.5 * s);
    ctx.fillStyle = 'rgba(150,92,54,0.35)';
    ctx.beginPath();
    ctx.ellipse(rp.x, rp.y, 2.4 * z, 7 * z, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 杆底脱落的检修盖板
  if (vi === 3) {
    const bp = r.worldToScreen(x + 0.3 * s, y + 0.22 * s, 0.04);
    ctx.fillStyle = '#5A5E60';
    ctx.fillRect(bp.x - 3 * z, bp.y - 2 * z, 6 * z, 4 * z);
  }
  ctx.restore();
  return true;
}

// 芦苇 / 香蒲：水边成丛
function reed(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s || 1;
  const b = r.worldToScreen(x, y, 0);
  const sway = Math.sin((r.time || 0) * 1.6 + p.rot) * (1 + (r.wind || 0.2) * 2.4) * z;
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const a = p.rot + i * 1.05;
    const len = (18 + (i % 3) * 8) * s * z;
    const cx = b.x + Math.cos(a) * 4 * z;
    ctx.strokeStyle = i % 2 ? '#6E8446' : '#7E9450';
    ctx.lineWidth = Math.max(0.8, 1.4 * z);
    ctx.beginPath();
    ctx.moveTo(cx, b.y);
    ctx.quadraticCurveTo(cx + Math.cos(a) * 3 * z + sway * 0.4, b.y - len * 0.6,
      cx + Math.cos(a) * 6 * z + sway, b.y - len);
    ctx.stroke();
    // 香蒲穗
    if (i % 3 === 0) {
      ctx.fillStyle = '#6B4A2A';
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * 6 * z + sway, b.y - len * 0.92,
        1.6 * z, 4.2 * z, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  return true;
}

// 睡莲：漂在水面的圆叶与花
function lilyPad(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s || 1;
  const b = r.worldToScreen(x, y, 0.02);
  ctx.save();
  for (let i = 0; i < 3; i++) {
    const a = p.rot + i * 2.1;
    const px = b.x + Math.cos(a) * 7 * z * s;
    const py = b.y + Math.sin(a) * 3.4 * z * s;
    ctx.fillStyle = i % 2 ? '#4E7A46' : '#5E8A4E';
    ctx.beginPath();
    ctx.ellipse(px, py, 6.5 * z * s, 3.4 * z * s, a * 0.3, 0.4, Math.PI * 2 - 0.4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,70,36,0.4)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
  ctx.fillStyle = '#E8C2D2';
  ctx.beginPath();
  ctx.arc(b.x + 2 * z, b.y - 1 * z, 2.2 * z * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return true;
}

// 干草垛：圆柱 + 捆绳
function hayBale(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s || 1;
  const vi = viOf(p);
  r.shadow(x, y, 0.62 * s, 0.34 * s, 0.4);
  r.cylinder(x, y, 0, 0.58 * s, (0.78 + (vi % 2) * 0.06) * s, '#C8A85A');
  const top = r.worldToScreen(x, y, (0.82 + (vi % 2) * 0.06) * s);
  ctx.save();
  ctx.strokeStyle = 'rgba(120,92,44,0.5)';
  ctx.lineWidth = 1.2 * z;
  ctx.beginPath();
  ctx.ellipse(top.x, top.y, 0.5 * s * z * 24, 0.24 * s * z * 24, 0, 0, Math.PI * 2);
  ctx.stroke();
  // 侧面捆绳（两/三道，位置按个体）
  const ropes = 2 + (vi % 2);
  for (let i = 1; i <= ropes; i++) {
    const rz = ((0.82 + (vi % 2) * 0.06) * i / (ropes + 1)) * s;
    const rp = r.worldToScreen(x, y, rz);
    ctx.strokeStyle = 'rgba(96,74,38,0.55)';
    ctx.lineWidth = 1.1 * z;
    ctx.beginPath();
    ctx.ellipse(rp.x, rp.y, 0.55 * s * z * 24, 0.26 * s * z * 24, 0, 0, Math.PI);
    ctx.stroke();
  }
  // 裂口露出的干草
  if (vi >= 2) {
    const gp = r.worldToScreen(x + 0.24 * s, y + 0.2 * s, 0.5 * s);
    ctx.strokeStyle = 'rgba(224,196,120,0.8)';
    ctx.lineWidth = 1 * z;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(gp.x - 4 * z + i * 2 * z, gp.y);
      ctx.lineTo(gp.x - 6 * z + i * 3 * z, gp.y + (4 + i % 3) * z);
      ctx.stroke();
    }
  }
  ctx.restore();
  // 散落在旁边的秸秆
  if (vi === 1 || vi === 3) {
    const bp = r.worldToScreen(x - 0.5 * s, y + 0.3 * s, 0.04);
    ctx.fillStyle = 'rgba(206,176,104,0.6)';
    ctx.beginPath();
    ctx.ellipse(bp.x, bp.y, 7 * z * s, 2.6 * z * s, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  return true;
}

// 破船：搁浅在湖岸的小木船
function boatWreck(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s || 1, a = p.rot;
  const ca = Math.cos(a), sa = Math.sin(a);
  const P = (u, v, h) => r.worldToScreen(x + ca * u - sa * v, y + sa * u + ca * v, h || 0);
  r.shadow(x, y, 1.0 * s, 0.5 * s, 0.42);
  ctx.save();
  // 船壳
  const hull = [
    P(-1.1 * s, -0.42 * s, 0.06), P(1.1 * s, -0.5 * s, 0.06),
    P(1.45 * s, 0, 0.34), P(1.1 * s, 0.5 * s, 0.06), P(-1.1 * s, 0.42 * s, 0.06),
    P(-0.75 * s, 0, 0.46)
  ];
  ctx.beginPath();
  ctx.moveTo(hull[0].x, hull[0].y);
  for (let i = 1; i < hull.length; i++) ctx.lineTo(hull[i].x, hull[i].y);
  ctx.closePath();
  ctx.fillStyle = '#6E5636';
  ctx.fill();
  ctx.strokeStyle = '#46341E';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // 肋条
  ctx.strokeStyle = 'rgba(58,42,24,0.55)';
  ctx.lineWidth = 1;
  for (let i = -1; i <= 1; i++) {
    const p1 = P(i * 0.55 * s, -0.34 * s, 0.12);
    const p2 = P(i * 0.55 * s, 0.34 * s, 0.12);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }
  // 断桨
  ctx.strokeStyle = '#8A6A42';
  ctx.lineWidth = Math.max(1, 1.8 * z);
  const o1 = P(-0.2 * s, -0.55 * s, 0.2);
  const o2 = P(0.9 * s, -0.9 * s, 0.08);
  ctx.beginPath();
  ctx.moveTo(o1.x, o1.y);
  ctx.lineTo(o2.x, o2.y);
  ctx.stroke();
  // 船底积水（有的船里还存着一汪雨水）
  const vi = viOf(p);
  if (vi !== 1) {
    const wp = P(0.1 * s, 0.06 * s, 0.12);
    ctx.fillStyle = 'rgba(78,96,96,0.5)';
    ctx.beginPath();
    ctx.ellipse(wp.x, wp.y, 9 * z * s, 4.4 * z * s, a, 0, Math.PI * 2);
    ctx.fill();
  }
  // 船身破洞
  if (vi >= 2) {
    const hp = P(-0.4 * s, 0.3 * s, 0.14);
    ctx.fillStyle = 'rgba(22,16,10,0.85)';
    ctx.beginPath();
    ctx.ellipse(hp.x, hp.y, 5 * z * s, 3.4 * z * s, a, 0, Math.PI * 2);
    ctx.fill();
  }
  // 系在船头的缆绳
  if (vi === 0 || vi === 3) {
    const b1 = P(1.2 * s, -0.3 * s, 0.22);
    ctx.strokeStyle = 'rgba(150,132,96,0.75)';
    ctx.lineWidth = 1.4 * z;
    ctx.beginPath();
    ctx.moveTo(b1.x, b1.y);
    ctx.quadraticCurveTo(b1.x + 10 * z, b1.y + 6 * z, b1.x + 22 * z, b1.y + 4 * z);
    ctx.stroke();
  }
  // 甩在船尾的渔网
  if (vi === 2 || vi === 3) {
    const np = P(-0.85 * s, -0.16 * s, 0.2);
    ctx.strokeStyle = 'rgba(96,88,70,0.6)';
    ctx.lineWidth = 0.9;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(np.x - 5 * z + i * 3 * z, np.y - 2 * z);
      ctx.lineTo(np.x - 2 * z + i * 3 * z, np.y + 3 * z);
      ctx.stroke();
    }
  }
  ctx.restore();
  return true;
}

// 木料堆：几根倒下的原木
function logPile(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s || 1, a = p.rot;
  const vi = viOf(p);
  r.shadow(x, y, 0.95 * s, 0.5 * s, 0.4);
  const ca = Math.cos(a), sa = Math.sin(a);
  const n = 3 + (vi % 2);
  for (let i = 0; i < n; i++) {
    const ox = (i - (n - 1) / 2) * 0.34 * s;
    const px = x + ca * ox - sa * 0.1 * s;
    const py = y + sa * ox + ca * 0.1 * s;
    r.obox(px, py, 0.08 + (i % 2) * 0.26, (1.4 + (i % 3) * 0.08) * s, 0.3 * s, 0.28 * s, a + 0.05 * i,
      i % 2 ? '#8A6A46' : '#9A7A52', { outline: '#5E4428', outlineWidth: 0.8 });
    // 树皮上的纵向裂纹
    const bp = r.worldToScreen(px - ca * 0.2 * s, py - sa * 0.2 * s - sa * 0, 0.2 + (i % 2) * 0.26);
    ctx.strokeStyle = 'rgba(66,48,30,0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(bp.x - 6 * z, bp.y - 1 * z);
    ctx.lineTo(bp.x + 6 * z, bp.y - 3 * z);
    ctx.stroke();
  }
  // 年轮断面
  const end = r.worldToScreen(x + ca * 0.78 * s, y + sa * 0.78 * s, 0.2);
  ctx.save();
  ctx.strokeStyle = 'rgba(220,190,140,0.5)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.ellipse(end.x, end.y, 4 * z, 2.4 * z, a, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  // 锯末与木屑
  if (vi >= 2) {
    const dp = r.worldToScreen(x + ca * 0.95 * s, y + sa * 0.95 * s, 0.03);
    ctx.fillStyle = 'rgba(206,180,132,0.55)';
    ctx.beginPath();
    ctx.ellipse(dp.x, dp.y, 9 * z * s, 3.4 * z * s, a, 0, Math.PI * 2);
    ctx.fill();
  }
  // 劈柴用的斧头（斧刃扎在木头上）
  if (vi === 1 || vi === 3) {
    const ap = r.worldToScreen(x - ca * 0.3 * s, y - sa * 0.3 * s, 0.4 * s);
    ctx.strokeStyle = '#8A6A42';
    ctx.lineWidth = 1.6 * z;
    ctx.beginPath();
    ctx.moveTo(ap.x, ap.y);
    ctx.lineTo(ap.x + 6 * z, ap.y - 10 * z);
    ctx.stroke();
    ctx.fillStyle = '#9AA0A2';
    ctx.fillRect(ap.x - 2 * z, ap.y - 2 * z, 4 * z, 4 * z);
  }
  return true;
}

module.exports = {
  campLamp, campSign, streetLamp, reed, lilyPad, hayBale, boatWreck, logPile
};
