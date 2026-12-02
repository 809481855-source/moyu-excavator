// ============================================================
// 大件废墟道具（下）：沙袋路障 / 警示牌 / 帐篷群 / 晾衣绳 /
// 燃烧油桶 / 卫星天线 / 红绿灯 / 售货机
// ============================================================
const { UI } = require('../../ui/uiTheme.js');
const { ground, rrect, tired, propVariant, viOf } = require('./shared.js');

function sandbags(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const vi = viOf(p);
  ground(r, x, y, 0.85 * s, 0.4 * s, 0.4);
  const rows = [[-0.42, 0.12], [0.0, 0.12], [0.42, 0.12], [-0.21, -0.02], [0.21, -0.02]];
  for (let i = 0; i < rows.length; i++) {
    // 个别路障被人搬走了一袋，留下缺口
    if (vi === 1 && i === 1) continue;
    const o = rows[i];
    const w = (0.52 - (vi === 2 && i % 2 ? 0.04 : 0)) * s;
    r.box(x + o[0] * s, y + o[1] * s, i < 3 ? 0.02 : 0.18, w, 0.3 * s, 0.2 * s,
      i % 2 ? '#B8A179' : '#A68F68', { outline: '#7E6A4C', outlineWidth: 0.9, rim: false });
  }
  // 有的堆到第三层
  if (vi >= 2) {
    r.box(x - 0.12 * s, y + 0.06 * s, 0.38, 0.42 * s, 0.26 * s, 0.19 * s, '#C2AC84',
      { outline: '#7E6A4C', outlineWidth: 0.9, rim: false });
  }
  // 破袋漏出的沙
  if (vi === 3) {
    const sp = r.worldToScreen(x + 0.34 * s, y + 0.3 * s, 0.04);
    ctx.fillStyle = 'rgba(190,166,124,0.75)';
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, 11 * z * s, 4.5 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 背后插着的支撑木桩
  if (vi === 0 || vi === 3) {
    r.box(x - 0.5 * s, y - 0.16 * s, 0, 0.06 * s, 0.06 * s, 0.6 * s, '#7A5A3A',
      { outline: '#4E3824', outlineWidth: 0.7, shadowAO: false });
    r.box(x + 0.5 * s, y - 0.16 * s, 0, 0.06 * s, 0.06 * s, 0.52 * s, '#7A5A3A',
      { outline: '#4E3824', outlineWidth: 0.7, shadowAO: false });
  }
  // 横拉的警戒带
  if (vi === 1 || vi === 2) {
    const b1 = r.worldToScreen(x - 0.5 * s, y - 0.16 * s, 0.52 * s);
    const b2 = r.worldToScreen(x + 0.5 * s, y - 0.16 * s, 0.46 * s);
    ctx.strokeStyle = 'rgba(206,178,72,0.7)';
    ctx.lineWidth = 1.4 * z;
    ctx.beginPath();
    ctx.moveTo(b1.x, b1.y);
    ctx.quadraticCurveTo((b1.x + b2.x) / 2, (b1.y + b2.y) / 2 + 4 * z, b2.x, b2.y);
    ctx.stroke();
  }
  return true;
}

// 辐射警示牌
function radSign(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const vi = viOf(p);
  ground(r, x, y, 0.25 * s, 0.16 * s, 0.3);
  const lean = [-0.06, 0.05, -0.12, 0.1][vi];
  const poleH = (1.2 + vi * 0.05) * s;
  // 立杆
  r.box(x, y, 0, 0.08 * s, 0.08 * s, poleH, '#7A7468',
    { outline: '#4E4A40', outlineWidth: 0.8, shadowAO: false });
  // 三脚斜撑（有的只剩两根）
  if (vi >= 1) {
    const legs = vi === 3 ? 2 : 3;
    for (let i = 0; i < legs; i++) {
      const ang2 = (i / legs) * Math.PI * 2 + 0.4;
      r.wline(x, y, 0.02, [Math.cos(ang2) * 0.3 * s, Math.sin(ang2) * 0.3 * s, 0],
        [Math.cos(ang2) * 0.06 * s, Math.sin(ang2) * 0.06 * s, 0.42 * s], '#6E6A60', 1.4, 0.9);
    }
  }
  // 杆脚压着砖块
  if (vi === 2) {
    r.box(x + 0.16 * s, y + 0.1 * s, 0, 0.26 * s, 0.18 * s, 0.12 * s, '#8A7E64',
      { outline: '#5A5038', outlineWidth: 0.8, shadowAO: false });
  }
  // 杆身锈迹
  const rp = r.worldToScreen(x, y, 0.6 * s);
  ctx.fillStyle = 'rgba(150,90,50,0.32)';
  ctx.beginPath();
  ctx.ellipse(rp.x, rp.y, 2 * z, 9 * z, 0, 0, Math.PI * 2);
  ctx.fill();
  const tp = r.worldToScreen(x, y, poleH + 0.12 * s);
  ctx.save();
  ctx.translate(tp.x, tp.y);
  ctx.rotate(lean);
  const R = 12 * z * s;
  ctx.fillStyle = '#D8B23A';
  ctx.strokeStyle = '#4A3A14';
  ctx.lineWidth = 1.4;
  // 牌面：三角 / 圆 / 三角 / 菱形
  if (vi === 1) {
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.95, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  } else if (vi === 3) {
    ctx.beginPath();
    ctx.moveTo(0, -R); ctx.lineTo(R, 0); ctx.lineTo(0, R); ctx.lineTo(-R, 0);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(0, -R); ctx.lineTo(R * 0.95, R * 0.7); ctx.lineTo(-R * 0.95, R * 0.7);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  }
  // 三叶符号
  ctx.fillStyle = '#2A2418';
  for (let k = 0; k < 3; k++) {
    const ang = -Math.PI / 2 + k * Math.PI * 2 / 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, R * 0.5, ang - 0.36, ang + 0.36);
    ctx.closePath();
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.14, 0, Math.PI * 2);
  ctx.fillStyle = '#D8B23A';
  ctx.fill();
  // 底部反光条
  if (vi !== 1) {
    ctx.fillStyle = 'rgba(232,226,210,0.45)';
    ctx.fillRect(-R * 0.55, R * 0.72, R * 1.1, 1.6 * z);
  }
  // 牌背的固定卡箍
  ctx.strokeStyle = 'rgba(70,64,52,0.8)';
  ctx.lineWidth = 1.4 * z;
  ctx.beginPath();
  ctx.moveTo(-3 * z, R * 0.5);
  ctx.lineTo(-3 * z, R * 1.1);
  ctx.moveTo(3 * z, R * 0.5);
  ctx.lineTo(3 * z, R * 1.1);
  ctx.stroke();
  ctx.restore();
  return true;
}

// 破旧帐篷群（帐篷数量、配色、补丁各不相同）
function tentCamp(r, p) {
  const x = p.x, y = p.y, s = p.s;
  const vi = viOf(p);
  ground(r, x, y, 1.3 * s, 0.65 * s, 0.42);
  const palette = [
    ['#9E8E72', '#7E8A72'], ['#A88C6E', '#8A7A5E'],
    ['#8E9A8E', '#9E8A6A'], ['#A89078', '#7A8478']
  ][vi];
  const sets = [
    [{ ox: -0.55, oy: 0.15, w: 1.0, h: 0.62, c: palette[0] },
      { ox: 0.55, oy: -0.1, w: 0.85, h: 0.52, c: palette[1] }],
    [{ ox: -0.35, oy: 0.1, w: 1.15, h: 0.7, c: palette[0] },
      { ox: 0.75, oy: -0.18, w: 0.72, h: 0.46, c: palette[1] }],
    [{ ox: -0.6, oy: 0.05, w: 0.9, h: 0.54, c: palette[0] },
      { ox: 0.3, oy: -0.12, w: 0.95, h: 0.6, c: palette[1] },
      { ox: 1.05, oy: 0.2, w: 0.6, h: 0.4, c: palette[0] }],
    [{ ox: 0.05, oy: 0.12, w: 1.2, h: 0.74, c: palette[0] }]
  ][vi];
  for (const t of sets) {
    const tx = x + t.ox * s, ty = y + t.oy * s;
    const a = r.worldToScreen(tx, ty, 0);
    const b = r.worldToScreen(tx + t.w * 0.5 * s, ty - t.w * 0.4 * s, 0);
    const c = r.worldToScreen(tx, ty - t.w * 0.6 * s, t.h * s);
    r.poly([a, b, c], t.c, { stroke: '#5A4E38', lineWidth: 1 });
    // 门帘阴影
    const d = r.worldToScreen(tx + t.w * 0.05 * s, ty - t.w * 0.22 * s, 0);
    const e = r.worldToScreen(tx + t.w * 0.05 * s, ty - t.w * 0.22 * s, t.h * 0.6 * s);
    r.poly([d, e, c], 'rgba(40,32,22,0.35)');
    // 补丁与缝线
    const mid = r.worldToScreen(tx + t.w * 0.18 * s, ty - t.w * 0.3 * s, t.h * 0.45 * s);
    const ctx = r.ctx;
    if (vi >= 2) {
      ctx.fillStyle = 'rgba(150,120,80,0.45)';
      ctx.beginPath();
      ctx.ellipse(mid.x, mid.y, 4.2 * r.camZoom * s, 3.2 * r.camZoom * s, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    // 固定绳
    const g1 = r.worldToScreen(tx + t.w * 0.8 * s, ty + t.w * 0.3 * s, 0.02);
    ctx.strokeStyle = 'rgba(70,60,44,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(g1.x, g1.y); ctx.stroke();
    // 扎进地里的地钉
    ctx.strokeStyle = 'rgba(84,74,56,0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(g1.x, g1.y);
    ctx.lineTo(g1.x + 2 * r.camZoom, g1.y - 3 * r.camZoom);
    ctx.stroke();
    // 掀起来搭在一边的门帘
    if (vi === 1 || vi === 3) {
      const dp = r.worldToScreen(tx + t.w * 0.05 * s, ty - t.w * 0.22 * s, t.h * 0.55 * s);
      ctx.fillStyle = t.c;
      ctx.beginPath();
      ctx.moveTo(dp.x, dp.y);
      ctx.lineTo(dp.x + 6 * r.camZoom * s, dp.y + 2 * r.camZoom);
      ctx.lineTo(dp.x + 3 * r.camZoom * s, dp.y + 10 * r.camZoom);
      ctx.closePath();
      ctx.fill();
    }
    // 布面上的破洞
    if (vi === 3 && t === sets[0]) {
      ctx.fillStyle = 'rgba(28,24,18,0.6)';
      ctx.beginPath();
      ctx.ellipse(mid.x - 3 * r.camZoom, mid.y + 3 * r.camZoom, 3 * r.camZoom, 2 * r.camZoom, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 营地配件：篝火石圈 / 水桶 / 背包
  if (vi === 1 || vi === 3) {
    const fp = r.worldToScreen(x - 0.1 * s, y + 0.55 * s, 0.04);
    const ctx = r.ctx;
    ctx.fillStyle = 'rgba(60,52,44,0.5)';
    for (let i = 0; i < 6; i++) {
      const a2 = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(fp.x + Math.cos(a2) * 7 * r.camZoom, fp.y + Math.sin(a2) * 3.4 * r.camZoom,
        2 * r.camZoom, 1.5 * r.camZoom, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    r.barrel(x - 0.5 * s, y + 0.5 * s, 0, '#5E7A86');
    // 帐篷门口脱下的靴子
    const ctx2 = r.ctx;
    const bp = r.worldToScreen(x + 0.18 * s, y + 0.46 * s, 0.05);
    ctx2.fillStyle = '#4E4236';
    ctx2.fillRect(bp.x - 4 * r.camZoom, bp.y - 2 * r.camZoom, 3 * r.camZoom, 4 * r.camZoom);
    ctx2.fillRect(bp.x + 1 * r.camZoom, bp.y - 2 * r.camZoom, 3 * r.camZoom, 4 * r.camZoom);
  }
  return true;
}

// 晾衣绳
function clothesline(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const vi = viOf(p);
  ground(r, x, y, 1.0 * s, 0.3 * s, 0.3);
  const hL = (1.25 - (vi % 2) * 0.1) * s;
  const hR = (1.22 + (vi % 3) * 0.05) * s;
  const ta = r.worldToScreen(x - 0.9 * s, y + 0.1 * s, 0);
  const tb = r.worldToScreen(x + 0.9 * s, y - 0.1 * s, 0);
  // 立柱（有的已经歪了）
  r.box(x - 0.9 * s, y + 0.1 * s, 0, 0.08 * s, 0.08 * s, hL, '#6E6455',
    { outline: '#463E32', outlineWidth: 0.8, shadowAO: false });
  r.box(x + 0.9 * s, y - 0.1 * s, 0, 0.08 * s, 0.08 * s, hR, '#6E6455',
    { outline: '#463E32', outlineWidth: 0.8, shadowAO: false });
  const sa = r.worldToScreen(x - 0.9 * s, y + 0.1 * s, hL);
  const sb = r.worldToScreen(x + 0.9 * s, y - 0.1 * s, hR);
  // 横撑（个别用木条钉住）
  if (vi >= 2) {
    ctx.strokeStyle = 'rgba(96,84,66,0.8)';
    ctx.lineWidth = 1.4 * z;
    ctx.beginPath();
    ctx.moveTo(sa.x, sa.y);
    ctx.lineTo(sb.x, sb.y);
    ctx.stroke();
  }
  ctx.save();
  // 绳（松紧不同，下垂量按个体）
  ctx.strokeStyle = 'rgba(60,50,38,0.7)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(sa.x, sa.y);
  ctx.quadraticCurveTo((sa.x + sb.x) / 2, (sa.y + sb.y) / 2 + (5 + vi * 2) * z, sb.x, sb.y);
  ctx.stroke();
  // 挂着的布（块数与配色按个体）
  const palette = [
    ['#C9BFA8', '#8E9A8E', '#B48A6A'],
    ['#B8AE96', '#9A8A72', '#C49A7A', '#7E8E8A'],
    ['#C4B49A', '#8E8A7E'],
    ['#CBBBA2', '#A88E6E', '#8E9A8E', '#B49A82']
  ][vi];
  const wind = r.wind || 0.2;
  for (let i = 0; i < palette.length; i++) {
    const t = 0.18 + i * (0.66 / palette.length);
    const hx = sa.x + (sb.x - sa.x) * t;
    const hy = sa.y + (sb.y - sa.y) * t + Math.sin(t * Math.PI) * (5 + vi * 2) * z;
    const sway = Math.sin(r.time * (1.6 + wind * 2) + i) * (2 + wind * 5) * z;
    const wid = (4 + (i % 2)) * z;
    ctx.fillStyle = palette[i];
    ctx.beginPath();
    ctx.moveTo(hx - wid, hy);
    ctx.lineTo(hx + wid, hy);
    ctx.quadraticCurveTo(hx + wid + sway, hy + 16 * z, hx + 2 * z, hy + 20 * z);
    ctx.lineTo(hx - 4 * z, hy + 17 * z);
    ctx.closePath();
    ctx.fill();
    // 衣夹
    ctx.fillStyle = 'rgba(122,96,64,0.85)';
    ctx.fillRect(hx - 1 * z, hy - 1.6 * z, 2 * z, 2.4 * z);
  }
  ctx.restore();
  // 掉在地上的一件衣服
  if (vi === 1 || vi === 3) {
    const gp = r.worldToScreen(x + 0.3 * s, y + 0.38 * s, 0.04);
    ctx.fillStyle = 'rgba(160,148,126,0.75)';
    ctx.beginPath();
    ctx.ellipse(gp.x, gp.y, 6 * z * s, 3.4 * z * s, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // 柱脚的洗衣盆
  if (vi === 0 || vi === 2) {
    const bp = r.worldToScreen(x - 0.72 * s, y + 0.42 * s, 0.1);
    ctx.fillStyle = '#6E7A7E';
    ctx.beginPath();
    ctx.ellipse(bp.x, bp.y, 5 * z * s, 2.6 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(120,140,140,0.5)';
    ctx.beginPath();
    ctx.ellipse(bp.x, bp.y - 0.6 * z, 4 * z * s, 1.8 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return true;
}

// 燃烧油桶（夜间光源；桶型、铁架、柴堆各不相同）
function fireBarrel(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const vi = viOf(p);
  ground(r, x, y, 0.42 * s, 0.26 * s, 0.4);
  const body = ['#6E4A36', '#5E5A52', '#7A5232', '#4E5A5E'][vi];
  r.cylinder(x, y, 0, 0.3 * s, 0.82 * s, body);
  // 桶口：有的加了一圈铁丝网/铁板
  if (vi % 2 === 0) {
    r.cylinder(x, y, 0.82 * s, 0.31 * s, 0.05 * s, '#4A3024');
  } else {
    r.cylinder(x, y, 0.82 * s, 0.33 * s, 0.06 * s, '#3E3832');
    for (let i = 0; i < 4; i++) {
      const a2 = (i / 4) * Math.PI * 2;
      r.wline(x, y, 0.86 * s, [Math.cos(a2) * 0.3 * s, Math.sin(a2) * 0.3 * s, 0],
        [Math.cos(a2) * 0.1 * s, Math.sin(a2) * 0.1 * s, 0.02], '#6E665C', 1.1);
    }
  }
  // 桶身锈斑
  const bp = r.worldToScreen(x, y, 0.45 * s);
  ctx.save();
  ctx.fillStyle = 'rgba(160,92,48,0.4)';
  ctx.beginPath();
  ctx.ellipse(bp.x, bp.y, 8 * z * s, 10 * z * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // 桶箍与底部通风孔
  ctx.strokeStyle = 'rgba(28,24,20,0.45)';
  ctx.lineWidth = 1.6 * z;
  for (const hh of [0.22, 0.55]) {
    const hp = r.worldToScreen(x, y, hh * s);
    ctx.beginPath();
    ctx.ellipse(hp.x, hp.y, 7.4 * z * s, 3.8 * z * s, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(20,16,12,0.7)';
  for (let i = 0; i < 3; i++) {
    const vp = r.worldToScreen(x - 0.16 * s + i * 0.16 * s, y + 0.28 * s, 0.16 * s);
    ctx.fillRect(vp.x - 1.6 * z, vp.y - 2 * z, 3.2 * z, 4 * z);
  }
  // 桶边的灰烬堆
  const ap = r.worldToScreen(x + 0.1 * s, y + 0.34 * s, 0.03);
  ctx.fillStyle = 'rgba(60,54,48,0.45)';
  ctx.beginPath();
  ctx.ellipse(ap.x, ap.y, 13 * z * s, 6 * z * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // 掉在一旁的桶盖
  if (vi === 0 || vi === 2) {
    const cp = r.worldToScreen(x - 0.42 * s, y + 0.3 * s, 0.05);
    ctx.fillStyle = '#4E4438';
    ctx.beginPath();
    ctx.ellipse(cp.x, cp.y, 5.4 * z * s, 4 * z * s, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(180,150,110,0.3)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  // 旁边的柴火 / 石圈（个体差异）
  if (vi >= 2) {
    for (let i = 0; i < 3; i++) {
      r.wline(x, y, 0.04, [0.34 * s, 0.1 * s - i * 0.08 * s, 0],
        [0.62 * s, 0.24 * s - i * 0.1 * s, 0.06 * s], '#6E5236', 1.8);
    }
  } else if (vi === 1) {
    const sp = r.worldToScreen(x - 0.42 * s, y + 0.16 * s, 0.04);
    ctx.fillStyle = 'rgba(120,108,92,0.75)';
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, 3.2 * z * s, 2.2 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 火焰
  const fp = r.worldToScreen(x, y, 1.0 * s);
  const fl = 0.7 + Math.sin((r.time || 0) * 9 + p.rot) * 0.15;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(fp.x, fp.y, 1, fp.x, fp.y, 26 * z * s);
  g.addColorStop(0, 'rgba(255,200,90,0.85)');
  g.addColorStop(0.45, 'rgba(255,120,40,0.45)');
  g.addColorStop(1, 'rgba(255,80,20,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(fp.x, fp.y, 26 * z * s, 0, Math.PI * 2);
  ctx.fill();
  // 火舌
  ctx.fillStyle = 'rgba(255,210,110,0.9)';
  ctx.beginPath();
  ctx.moveTo(fp.x - 5 * z * s, fp.y + 4 * z);
  ctx.quadraticCurveTo(fp.x - 3 * z, fp.y - 13 * z * fl, fp.x + 1 * z, fp.y - 4 * z);
  ctx.quadraticCurveTo(fp.x + 5 * z, fp.y - 15 * z * fl, fp.x + 6 * z * s, fp.y + 4 * z);
  ctx.closePath();
  ctx.fill();
  // 飞散的火星
  ctx.fillStyle = 'rgba(255,186,86,0.85)';
  for (let i = 0; i < 4; i++) {
    const t = ((r.time || 0) * 0.8 + i * 0.37 + vi * 0.2) % 1;
    const sx = fp.x + Math.sin(i * 2.7 + (r.time || 0)) * (6 + t * 10) * z;
    const sy = fp.y - t * 26 * z;
    ctx.fillRect(sx, sy, 1.4 * z, 1.4 * z);
  }
  ctx.restore();
  return true;
}

// 卫星天线锅（口径、朝向、支架倾斜按个体）
function satelliteDish(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const vi = viOf(p);
  ground(r, x, y, 0.55 * s, 0.3 * s, 0.38);
  const mastH = (0.85 + vi * 0.09) * s;
  r.cylinder(x, y, 0, 0.07 * s, mastH, '#6E6E64');
  // 底座配重与电缆
  if (vi >= 2) {
    r.box(x, y, 0, 0.42 * s, 0.42 * s, 0.16 * s, '#8A8E88',
      { outline: '#5E625C', outlineWidth: 0.9, shadowAO: false });
  }
  // 三脚支架与地脚螺栓
  for (let i = 0; i < 3; i++) {
    const ang2 = (i / 3) * Math.PI * 2 + 0.5;
    r.wline(x, y, 0.02, [Math.cos(ang2) * 0.36 * s, Math.sin(ang2) * 0.36 * s, 0],
      [Math.cos(ang2) * 0.05 * s, Math.sin(ang2) * 0.05 * s, 0.5 * s], '#6E6A5E', 1.5, 0.9);
    const bp2 = r.worldToScreen(x + Math.cos(ang2) * 0.36 * s, y + Math.sin(ang2) * 0.36 * s, 0.04);
    ctx.fillStyle = '#5E5A50';
    ctx.beginPath();
    ctx.ellipse(bp2.x, bp2.y, 2.2 * z, 1.4 * z, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 杆身接线盒与下引馈线
  r.box(x + 0.1 * s, y, 0.34 * s, 0.16 * s, 0.12 * s, 0.2 * s, '#7E7A6E',
    { outline: '#4E4A40', outlineWidth: 0.8, shadowAO: false });
  const cbp = r.worldToScreen(x + 0.1 * s, y, 0.36 * s);
  const gbp = r.worldToScreen(x + 0.2 * s, y + 0.18 * s, 0.04);
  ctx.strokeStyle = 'rgba(40,38,34,0.6)';
  ctx.lineWidth = 1.2 * z;
  ctx.beginPath();
  ctx.moveTo(cbp.x, cbp.y);
  ctx.quadraticCurveTo(cbp.x + 4 * z, cbp.y + 10 * z, gbp.x, gbp.y);
  ctx.stroke();
  const c = r.worldToScreen(x, y, mastH + 0.05 * s);
  const tilt = [-0.5, -0.92, -0.28, 0.42][vi];
  const R = (0.85 + vi * 0.1);
  ctx.save();
  ctx.translate(c.x, c.y);
  // 锅面
  ctx.fillStyle = vi === 3 ? '#B8B4A6' : '#C9CCC6';
  ctx.strokeStyle = '#7A7E78';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 20 * z * s * R, 26 * z * s * R, tilt, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 内部凹面
  ctx.fillStyle = 'rgba(110,116,112,0.55)';
  ctx.beginPath();
  ctx.ellipse(2 * z, 1 * z, 14 * z * s * R, 19 * z * s * R, tilt, 0, Math.PI * 2);
  ctx.fill();
  // 锅底积的沙（有的已经半埋）
  if (vi >= 2) {
    ctx.fillStyle = 'rgba(196,170,126,0.42)';
    ctx.beginPath();
    ctx.ellipse(-4 * z, 10 * z * s, 9 * z * s, 4 * z * s, tilt, 0, Math.PI * 2);
    ctx.fill();
  }
  // 锅面铆钉
  ctx.fillStyle = 'rgba(120,124,118,0.6)';
  for (let i = 0; i < 6; i++) {
    const ang2 = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(Math.cos(ang2) * 17 * z * s * R, Math.sin(ang2) * 22 * z * s * R, 1 * z, 0, Math.PI * 2);
    ctx.fill();
  }
  // 馈源杆
  ctx.strokeStyle = '#8E928C';
  ctx.lineWidth = 1.6 * z;
  ctx.beginPath();
  ctx.moveTo(4 * z * s, 2 * z * s);
  ctx.lineTo(18 * z * s * (vi % 2 ? -1 : 1), -12 * z * s);
  ctx.stroke();
  ctx.fillStyle = '#5E625C';
  ctx.beginPath();
  ctx.arc(18 * z * s * (vi % 2 ? -1 : 1), -12 * z * s, 2.6 * z, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // 拖在地上的信号线
  ctx.strokeStyle = 'rgba(44,42,38,0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  const lp = r.worldToScreen(x + 0.1 * s, y + 0.1 * s, 0.04);
  ctx.moveTo(lp.x, lp.y);
  ctx.quadraticCurveTo(lp.x + 12 * z, lp.y + 8 * z, lp.x + 26 * z, lp.y + 14 * z);
  ctx.stroke();
  return true;
}

// 沙埋红绿灯
function trafficLight(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const vi = viOf(p);
  ground(r, x, y, 0.5 * s, 0.28 * s, 0.32);
  // 倒下的信号灯
  const c = r.worldToScreen(x, y, 0.16);
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate([-0.3, -0.5, -0.18, -0.42][vi]);
  ctx.fillStyle = vi === 3 ? '#4A463E' : '#3C3A34';
  ctx.strokeStyle = '#22201C';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  rrect(ctx, -6 * z * s, -16 * z * s, 12 * z * s, 30 * z * s, 4 * z * s);
  ctx.fill();
  ctx.stroke();
  // 三颗灯（个别灯壳已经碎裂、少一颗）
  const lamps = [['#5E2020', -10], ['#5E4A20', -1], ['#2E4E2A', 8]];
  for (let i = 0; i < lamps.length; i++) {
    const l = lamps[i];
    if (vi === 2 && i === 1) continue;
    ctx.fillStyle = l[0];
    ctx.beginPath();
    ctx.arc(0, l[1] * z * s, 3.4 * z * s, 0, Math.PI * 2);
    ctx.fill();
    // 遮光罩
    ctx.strokeStyle = 'rgba(28,26,22,0.9)';
    ctx.lineWidth = 1.1 * z;
    ctx.beginPath();
    ctx.arc(0, l[1] * z * s, 4.2 * z * s, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();
  }
  // 灯壳裂口
  ctx.fillStyle = 'rgba(196,164,120,0.4)';
  ctx.beginPath();
  ctx.ellipse(0, 10 * z * s, 6 * z * s, 4 * z * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // 背面的接线口
  ctx.fillStyle = 'rgba(24,22,18,0.8)';
  ctx.fillRect(-3 * z * s, -17 * z * s, 6 * z * s, 3 * z * s);
  ctx.restore();
  // 断掉的立杆
  r.box(x + 0.35 * s, y - 0.15 * s, 0, 0.1 * s, 0.1 * s, 0.9 * s, '#6E6C62',
    { outline: '#48463E', outlineWidth: 0.8, shadowAO: false });
  // 杆底法兰与地脚螺栓
  if (vi !== 1) {
    r.box(x + 0.35 * s, y - 0.15 * s, 0, 0.24 * s, 0.24 * s, 0.06 * s, '#5E5C54',
      { outline: '#3C3A34', outlineWidth: 0.7, shadowAO: false });
  }
  // 掉下来的信号机控制箱
  if (vi >= 2) {
    r.box(x - 0.5 * s, y + 0.16 * s, 0, 0.34 * s, 0.24 * s, 0.26 * s, '#5A5850',
      { outline: '#37352F', outlineWidth: 0.8 });
    for (let i = 0; i < 3; i++) {
      const g = r.worldToScreen(x - 0.5 * s, y + 0.29 * s, 0.06 + i * 0.06 * s);
      ctx.fillStyle = 'rgba(20,18,14,0.55)';
      ctx.fillRect(g.x - 4 * z, g.y, 8 * z, 1.2 * z);
    }
  }
  // 悬垂的钢缆（从杆顶拖到灯头）
  ctx.strokeStyle = 'rgba(52,48,40,0.65)';
  ctx.lineWidth = 1.1 * z;
  const pc = r.worldToScreen(x + 0.35 * s, y - 0.15 * s, 0.9 * s);
  const pe = r.worldToScreen(x + 0.12 * s, y + 0.06 * s, 0.3 * s);
  ctx.beginPath();
  ctx.moveTo(pc.x, pc.y);
  ctx.quadraticCurveTo(pc.x + 6 * z, pc.y + 8 * z, pe.x, pe.y);
  ctx.stroke();
  // 地上的碎灯片
  for (let i = 0; i < 2 + (vi % 2); i++) {
    const gp = r.worldToScreen(x + (-0.3 + i * 0.26) * s, y + 0.3 * s + (i % 2) * 0.1 * s, 0.02);
    ctx.fillStyle = 'rgba(150,60,50,0.5)';
    ctx.beginPath();
    ctx.moveTo(gp.x, gp.y - 1.6 * z);
    ctx.lineTo(gp.x + 2 * z, gp.y + 1 * z);
    ctx.lineTo(gp.x - 1.5 * z, gp.y + 1 * z);
    ctx.closePath();
    ctx.fill();
  }
  return true;
}

// 废弃售货机
function vendingMachine(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const vi = viOf(p);
  ground(r, x, y, 0.5 * s, 0.3 * s, 0.4);
  // 机身涂装：红 / 蓝 / 绿 / 米白
  const skin = [['#B0463A', '#6E2A22'], ['#3E6A8C', '#24425A'],
    ['#4E7A52', '#2E4C32'], ['#B8AE96', '#6E6656']][vi];
  r.box(x, y, 0, 0.9 * s, 0.55 * s, 1.55 * s, skin[0], { outline: skin[1], outlineWidth: 1 });
  // 顶部灯箱（有的灯管已经黑了）
  r.box(x, y, 1.55 * s, 0.86 * s, 0.5 * s, 0.16 * s, vi === 3 ? '#7A7466' : '#D6D2C4',
    { outline: '#8E8878', outlineWidth: 0.8, shadowAO: false });
  // 玻璃窗与货架（只在前脸朝向相机时绘制，避免转到背面显示在机器背后）
  if (!r.faceShown || r.faceShown('vp')) {
    const front = r.worldToScreen(x, y + 0.28 * s, 0.5 * s);
    ctx.save();
    ctx.fillStyle = '#2A2E2E';
    ctx.fillRect(front.x - 16 * z * s, front.y - 26 * z * s, 32 * z * s, 40 * z * s);
    // 货架与饮料
    const cols = ['#D8B24A', '#4E9AD8', '#D86A4A', '#7FBF6A'];
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 4; i++) {
        // 有的机器已经被搬空了大半
        if (vi === 1 && (row + i) % 3 === 0) continue;
        if (vi === 2 && row === 2 && i > 1) continue;
        ctx.fillStyle = cols[(row + i) % 4];
        ctx.fillRect(front.x - 13 * z * s + i * 7 * z * s, front.y - 22 * z * s + row * 11 * z * s, 4 * z * s, 7 * z * s);
      }
    }
    // 层板
    ctx.fillStyle = 'rgba(180,190,190,0.35)';
    for (let row = 0; row < 3; row++) {
      ctx.fillRect(front.x - 15 * z * s, front.y - 14 * z * s + row * 11 * z * s, 30 * z * s, 1.2 * z);
    }
    // 裂纹
    ctx.strokeStyle = 'rgba(230,240,240,0.45)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(front.x - 4 * z, front.y - 24 * z);
    ctx.lineTo(front.x + 3 * z, front.y - 8 * z);
    ctx.lineTo(front.x - 2 * z, front.y + 6 * z);
    if (vi >= 2) {
      ctx.moveTo(front.x + 12 * z, front.y - 20 * z);
      ctx.lineTo(front.x + 5 * z, front.y - 4 * z);
    }
    ctx.stroke();
    // 投币面板与按钮
    ctx.fillStyle = '#3E4242';
    ctx.fillRect(front.x + 15 * z * s, front.y - 6 * z * s, 5 * z * s, 12 * z * s);
    ctx.fillStyle = vi === 0 ? '#C8B24A' : '#7E8686';
    ctx.fillRect(front.x + 16 * z * s, front.y - 4 * z * s, 3 * z * s, 2 * z * s);
    ctx.restore();
    // 出货口
    r.box(x, y + 0.3 * s, 0.1 * s, 0.62 * s, 0.06 * s, 0.22 * s, '#241E1A',
      { outline: '#4A3A2E', outlineWidth: 0.8, shadowAO: false, rim: false });
  }
  // 侧面的旧广告贴纸
  const adp = r.worldToScreen(x + 0.46 * s, y + 0.1 * s, 0.95 * s);
  ctx.save();
  ctx.fillStyle = vi === 1 ? 'rgba(226,206,150,0.45)' : 'rgba(232,226,210,0.35)';
  ctx.fillRect(adp.x - 3 * z * s, adp.y - 10 * z * s, 6 * z * s, 16 * z * s);
  ctx.fillStyle = 'rgba(70,60,44,0.4)';
  ctx.fillRect(adp.x - 2 * z * s, adp.y - 6 * z * s, 4 * z * s, 2 * z * s);
  ctx.fillRect(adp.x - 2 * z * s, adp.y - 2 * z * s, 4 * z * s, 2 * z * s);
  ctx.restore();
  // 背后断掉的电源线
  ctx.strokeStyle = 'rgba(40,36,32,0.6)';
  ctx.lineWidth = 1.1 * z;
  const w1 = r.worldToScreen(x - 0.3 * s, y - 0.28 * s, 0.16 * s);
  ctx.beginPath();
  ctx.moveTo(w1.x, w1.y);
  ctx.quadraticCurveTo(w1.x - 14 * z, w1.y + 6 * z, w1.x - 26 * z, w1.y + 4 * z);
  ctx.stroke();
  // 滚到地上的易拉罐
  if (vi === 0 || vi === 3) {
    for (let i = 0; i < 2; i++) {
      const cp = r.worldToScreen(x + (0.2 + i * 0.24) * s, y + 0.42 * s, 0.06);
      ctx.fillStyle = i ? '#B84A3A' : '#4E9A6A';
      ctx.fillRect(cp.x - 1.6 * z, cp.y - 3 * z, 3.2 * z, 4.4 * z);
    }
  }
  return true;
}

module.exports = {
  sandbags, radSign, tentCamp, clothesline, fireBarrel,
  satelliteDish, trafficLight, vendingMachine
};
