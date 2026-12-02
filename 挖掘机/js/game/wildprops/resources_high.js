// ============================================================
// 高难度资源节点：坦克残骸 / 核废料桶 / 变异巢穴
// ============================================================
const { UI } = require('../../ui/uiTheme.js');
const { ground, rrect, tired, propVariant, viOf } = require('./shared.js');

function tankWreck(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = p.rot, ca = Math.cos(a), sa = Math.sin(a);
  const vi = viOf(p);
  const skin = [['#5E6244', '#6E744E'], ['#665C42', '#766A4C'],
    ['#4E5A4E', '#5E6A5A'], ['#6A6448', '#7A7454']][vi];
  ground(r, x, y, 1.6 * s, 0.85 * s, 0.46);
  // 履带（有一侧整段脱落的只剩单边）
  for (const v of [-0.72, 0.72]) {
    if (vi === 3 && v > 0) continue;
    r.obox(x, y + v * s, 0.18 * s, 2.9 * s, 0.32 * s, 0.42 * s, a, '#3A3830',
      { outline: '#221F1A', outlineWidth: 1 });
  }
  // 车体
  r.obox(x, y, 0.42 * s, 2.7 * s, 1.15 * s, 0.55 * s, a, skin[0],
    { outline: '#33361F', outlineWidth: 1.2 });
  // 炮塔（歪斜角度按个体）
  r.obox(x - 0.15 * s, y - 0.05 * s, 0.98 * s, 1.05 * s, 0.95 * s, 0.45 * s, a + 0.1 + vi * 0.06, skin[1],
    { outline: '#3A3E2A', outlineWidth: 1 });
  // 折断的炮管
  r.obox(x + 0.65 * s, y + 0.1 * s, 1.12 * s, 1.3 * s, 0.14 * s, 0.14 * s, a + 0.45, '#4A4E38',
    { outline: '#2A2C1E', outlineWidth: 0.8, shadowAO: false });
  // 车体侧裙与工具箱
  if (vi !== 2) {
    r.obox(x - 0.2 * s, y + 0.6 * s, 0.46 * s, 2.0 * s, 0.1 * s, 0.3 * s, a, '#4E5238',
      { outline: '#2E3222', outlineWidth: 0.9 });
  }
  if (vi >= 1) {
    r.box(x - 0.9 * s, y + 0.5 * s, 0.9 * s, 0.5 * s, 0.26 * s, 0.2 * s, '#55583E',
      { outline: '#2E3222', outlineWidth: 0.8 });
  }
  // 锈斑与弹孔
  const bp = r.worldToScreen(x - 0.5 * s, y - 0.55 * s, 0.7 * s);
  ctx.save();
  ctx.fillStyle = 'rgba(168,96,52,0.35)';
  ctx.beginPath();
  ctx.ellipse(bp.x, bp.y, 9 * z * s, 5 * z * s, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(28,24,18,0.55)';
  for (let i = 0; i < 2 + (vi % 3); i++) {
    ctx.beginPath();
    ctx.arc(bp.x + ((i % 3) * 7 - 3) * z * s, bp.y + (i % 2 ? 5 : -2) * z * s, 2.2 * z * s, 0, Math.PI * 2);
    ctx.fill();
  }
  // 断开垂落的履带
  ctx.strokeStyle = 'rgba(48,44,38,0.8)';
  ctx.lineWidth = 2.2 * z;
  ctx.beginPath();
  ctx.moveTo(bp.x + 20 * z * s, bp.y + 18 * z * s);
  ctx.quadraticCurveTo(bp.x + (26 + vi * 6) * z * s, bp.y + 26 * z * s, bp.x + (24 + vi * 4) * z * s, bp.y + (32 + vi * 4) * z * s);
  ctx.stroke();
  // 地面散落的履带板
  if (vi === 0 || vi === 3) {
    for (let i = 0; i < 3; i++) {
      const dp = r.worldToScreen(x + (0.6 + i * 0.26) * s, y + 0.7 * s + (i % 2) * 0.16 * s, 0.05);
      ctx.fillStyle = '#3E4236';
      ctx.fillRect(dp.x - 3 * z, dp.y - 1.5 * z, 6 * z, 3 * z);
    }
  }
  // 半埋车体的浮沙
  if (vi === 2) {
    const sp = r.worldToScreen(x + 0.9 * s, y + 0.55 * s, 0.08);
    ctx.fillStyle = 'rgba(190,166,124,0.5)';
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, 16 * z * s, 6 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return true;
}

// 核废料桶：持续发绿光的危险品
function nuclearBarrel(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  const vi = viOf(p);
  // 四套桶色：军绿 / 废料黄 / 灰旧 / 锈红
  const tones = [['#4E6E3E', '#5A7A46', '#446238'], ['#6E6A34', '#7A763A', '#5E5A2C'],
    ['#5E5A44', '#6A6450', '#50503C'], ['#6E4A36', '#7A543C', '#5E3E2E']][vi];
  ground(r, x, y, 0.7 * s, 0.4 * s, 0.42);
  const pos = [[-0.3, 0.12], [0.3, -0.04], [0.02, 0.38]];
  for (let i = 0; i < pos.length; i++) {
    r.barrel(x + pos[i][0] * s, y + pos[i][1] * s, 0, tones[i]);
    // 桶顶盖与箍圈
    const tp = r.worldToScreen(x + pos[i][0] * s, y + pos[i][1] * s, 0.72 * s);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(56,62,46,0.9)';
    ctx.beginPath();
    ctx.ellipse(tp.x, tp.y, 7 * z * s, 4 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(180,186,150,0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(tp.x, tp.y, 4.4 * z * s, 2.4 * z * s, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  // 多搬来的一只
  if (vi === 2) r.barrel(x + 0.58 * s, y + 0.24 * s, 0, tones[1]);
  // 被撞倒滚出去的一只
  if (vi === 3) {
    const lp = r.worldToScreen(x - 0.66 * s, y + 0.44 * s, 0.14);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = tones[2];
    ctx.strokeStyle = 'rgba(28,26,20,0.7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(lp.x, lp.y, 6 * z * s, 9.5 * z * s, 0.95, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(150,156,120,0.5)';
    ctx.beginPath();
    ctx.ellipse(lp.x, lp.y, 2.6 * z * s, 4.6 * z * s, 0.95, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  // 辐射标（贴在哪只桶上也不同）
  const bi = vi === 1 ? 1 : 0;
  const c = r.worldToScreen(x + pos[bi][0] * s, y + pos[bi][1] * s, 0.55 * s);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = vi === 1 ? '#C8B23A' : '#D8C43A';
  ctx.beginPath();
  ctx.arc(c.x, c.y, 6.5 * z, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2E3A24';
  for (let k = 0; k < 3; k++) {
    const ang = -Math.PI / 2 + k * Math.PI * 2 / 3;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.arc(c.x, c.y, 5.4 * z, ang - 0.42, ang + 0.42);
    ctx.closePath();
    ctx.fill();
  }
  // 警示黄带（有的缠了两道）
  ctx.strokeStyle = 'rgba(214,186,58,0.75)';
  ctx.lineWidth = 1.4 * z;
  for (let i = 0; i < (vi === 0 ? 2 : 1); i++) {
    const bp = r.worldToScreen(x + pos[bi][0] * s, y + pos[bi][1] * s, (0.22 + i * 0.22) * s);
    ctx.beginPath();
    ctx.ellipse(bp.x, bp.y, 7.4 * z, 4.2 * z, 0, 0, Math.PI);
    ctx.stroke();
  }
  // 桶身的锈痕与凹坑
  if (vi >= 2) {
    const dp = r.worldToScreen(x + pos[0][0] * s, y + pos[0][1] * s, 0.4 * s);
    ctx.fillStyle = 'rgba(140,84,46,0.35)';
    ctx.beginPath();
    ctx.ellipse(dp.x + 2 * z, dp.y, 3 * z, 5 * z, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 地面渗出的荧光液体（含毒量越高的越亮）
  const gp = r.worldToScreen(x + 0.35 * s, y + 0.55 * s, 0.03);
  const gr = (14 + vi * 4) * z * s;
  const g = ctx.createRadialGradient(gp.x, gp.y, 1, gp.x, gp.y, gr);
  g.addColorStop(0, vi === 1 ? 'rgba(220,240,90,0.5)' : 'rgba(150,255,90,0.5)');
  g.addColorStop(1, 'rgba(120,230,70,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(gp.x, gp.y, gr, gr * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // 夜间更明显的辐射光
  if (r.darkK > 0.2) r.windowGlow(x, y, 0.5 + vi * 0.05, 0.9 + vi * 0.12);
  return true;
}

// 变异巢穴
function mutantNest(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  const vi = viOf(p);
  ground(r, x, y, 1.0 * s, 0.6 * s, 0.42);
  const c = r.worldToScreen(x, y, 0.08);
  const pulse = 0.85 + 0.15 * Math.sin((r.time || 0) * 2.2 + p.rot + vi);
  const rx = (21 + vi * 1.6) * z * s;
  const ry = (12 + vi) * z * s;
  ctx.save();
  ctx.globalAlpha = a;
  // 肉瘤状巢体（大小与色调按个体）
  const tint = [['#8E4A42', '#6A3430', '#4A2422'], ['#8A5240', '#66382C', '#442420'],
    ['#7E4644', '#5E2E30', '#3E1E22'], ['#94543E', '#6E3A2C', '#4E2620']][vi];
  const g = ctx.createRadialGradient(c.x, c.y - 8 * z * s, 2, c.x, c.y, rx * 1.1);
  g.addColorStop(0, tint[0]);
  g.addColorStop(0.6, tint[1]);
  g.addColorStop(1, tint[2]);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  // 搏动的血管纹理
  ctx.strokeStyle = 'rgba(196,104,92,0.45)';
  ctx.lineWidth = 1.1 * z;
  for (let i = 0; i < 4; i++) {
    const ang = p.rot + i * 1.4 + 0.3;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - 2 * z);
    ctx.quadraticCurveTo(c.x + Math.cos(ang) * rx * 0.4, c.y + Math.sin(ang) * ry * 0.4,
      c.x + Math.cos(ang) * rx * 0.85, c.y + Math.sin(ang) * ry * 0.8);
    ctx.stroke();
  }
  // 卵囊（数量 3~6，位置随个体偏移）
  const eggs = 3 + (vi % 4);
  for (let i = 0; i < eggs; i++) {
    const ang = p.rot + i * (Math.PI * 2 / eggs);
    const ex = c.x + Math.cos(ang) * rx * 0.55;
    const ey = c.y - 6 * z * s + Math.sin(ang) * ry * 0.45;
    ctx.fillStyle = i % 2 ? '#B86A54' : '#A85A48';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 5.4 * z * s * pulse, 4.2 * z * s, ang, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(240,200,160,0.4)';
    ctx.beginPath();
    ctx.arc(ex - 1.4 * z, ey - 1.2 * z, 1.5 * z * s, 0, Math.PI * 2);
    ctx.fill();
    // 快破壳的那几颗带暗斑
    if (vi >= 2 && i % 3 === 0) {
      ctx.fillStyle = 'rgba(70,32,30,0.5)';
      ctx.beginPath();
      ctx.arc(ex + 1.2 * z, ey + 0.8 * z, 1.2 * z, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 外露的肋骨/骨刺（根数按个体）
  ctx.strokeStyle = 'rgba(226,214,190,0.8)';
  ctx.lineWidth = 1.6 * z;
  const ribs = 3 + (vi % 3);
  for (let i = 0; i < ribs; i++) {
    const ang = p.rot + 0.6 + i * (Math.PI * 2 / ribs);
    ctx.beginPath();
    ctx.moveTo(c.x + Math.cos(ang) * 8 * z * s, c.y + Math.sin(ang) * 4 * z * s);
    ctx.lineTo(c.x + Math.cos(ang) * (18 + vi * 2) * z * s, c.y + Math.sin(ang) * 11 * z * s - 6 * z);
    ctx.stroke();
  }
  // 巢边散落的碎骨
  if (vi === 0 || vi === 3) {
    ctx.strokeStyle = 'rgba(214,202,178,0.75)';
    ctx.lineWidth = 1.2 * z;
    for (let i = 0; i < 3; i++) {
      const bp = r.worldToScreen(x - 0.5 * s + i * 0.3 * s, y + 0.42 * s + (i % 2) * 0.1 * s, 0.05);
      ctx.beginPath();
      ctx.moveTo(bp.x - 4 * z, bp.y);
      ctx.lineTo(bp.x + 4 * z, bp.y - 2 * z);
      ctx.stroke();
    }
  }
  // 渗到地上的黏液
  if (vi === 1 || vi === 2) {
    const sp = r.worldToScreen(x + 0.4 * s, y + 0.44 * s, 0.04);
    ctx.fillStyle = 'rgba(126,138,84,0.35)';
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, (7 + vi) * z * s, 3.2 * z * s, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return true;
}

module.exports = {
  tankWreck, nuclearBarrel, mutantNest
};
