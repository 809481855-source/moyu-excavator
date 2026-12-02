// ============================================================
// 大件废墟道具（上）：集装箱 / 广告牌 / 电塔 / 骨架 / 公交亭 /
// 沙埋钢琴 / 抛锚摩托 / 婴儿车
// ============================================================
const { UI } = require('../../ui/uiTheme.js');
const { ground, rrect, tired, propVariant, viOf } = require('./shared.js');

function container(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const vi = viOf(p);
  ground(r, x, y, 1.15 * s, 0.62 * s, 0.45);
  // 颜色按位置固定，避免旋转时变颜色；四种箱型/涂装各不相同
  const pal = [
    ['#8C5A44', '#5E382A'], ['#4E6E78', '#34505A'],
    ['#6E7A52', '#48522E'], ['#9A6A36', '#6A4620']
  ][vi];
  const c = pal[0], cd = pal[1];
  const len = (vi === 2 ? 1.7 : 2.15) * s;
  r.obox(x, y, 0.04, len, 1.02 * s, 0.94 * s, p.rot, c, { outline: cd, outlineWidth: 1.1 });
  // 波纹钢板竖肋
  const a = p.rot, cs = Math.cos(a), sn = Math.sin(a);
  const ribs = vi === 2 ? 3 : 4;
  for (let i = -ribs; i <= ribs; i++) {
    const u = i * (len / (ribs * 2 + 1)) * s;
    const p1 = r.worldToScreen(x + cs * u - sn * 0.52 * s, y + sn * u + cs * 0.52 * s, 0.12 * s);
    const p2 = r.worldToScreen(x + cs * u - sn * 0.52 * s, y + sn * u + cs * 0.52 * s, 0.9 * s);
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
  }
  // 门缝与把手（有的箱门敞开、有的锁杆锈死）
  if (vi === 1 || vi === 3) {
    const dp = r.worldToScreen(x + cs * (len / 2) * 0.98, y + sn * (len / 2) * 0.98, 0.5 * s);
    ctx.fillStyle = 'rgba(18,14,10,0.85)';
    ctx.fillRect(dp.x - 2 * z, dp.y - 9 * z, 4 * z, 20 * z);
    for (let i = 0; i < 3; i++) {
      const lp = r.worldToScreen(x + cs * (len / 2 - 0.18 - i * 0.2) * s, y + sn * (len / 2 - 0.18 - i * 0.2) * s, 0.5 * s);
      ctx.strokeStyle = 'rgba(40,32,24,0.7)';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(lp.x, lp.y - 8 * z); ctx.lineTo(lp.x, lp.y + 9 * z); ctx.stroke();
    }
  } else {
    const d = r.worldToScreen(x + cs * 0.75 * s, y + sn * 0.75 * s, 0.5 * s);
    ctx.strokeStyle = 'rgba(20,16,12,0.5)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(d.x, d.y - 6 * z); ctx.lineTo(d.x, d.y + 10 * z); ctx.stroke();
  }
  // 编号喷字 + 锈斑
  if (vi === 0) {
    const np = r.worldToScreen(x - cs * 0.2 * s, y - sn * 0.2 * s, 0.66 * s);
    ctx.save();
    ctx.fillStyle = 'rgba(232,226,210,0.5)';
    ctx.font = UI.font((9 * z * s), true, 'sans-serif');
    ctx.textAlign = 'center';
    ctx.fillText('CS-04', np.x, np.y);
    ctx.restore();
  }
  return true;
}

// 断裂广告牌（每块的立柱、面板、内容都不一样）
function billboard(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const vi = viOf(p);
  ground(r, x, y, 1.0 * s, 0.45 * s, 0.4);
  // 两根立柱（歪斜程度与高度按个体）
  const h1 = (2.55 + vi * 0.06) * s, h2 = (2.2 - vi * 0.05) * s;
  r.box(x - 0.86 * s, y + 0.1 * s, 0, 0.16 * s, 0.16 * s, h1, '#6E6A60',
    { outline: '#49463F', outlineWidth: 1, shadowAO: false });
  r.box(x + 0.86 * s, y - 0.1 * s, 0, 0.16 * s, 0.16 * s, h2, '#6E6A60',
    { outline: '#49463F', outlineWidth: 1, shadowAO: false });
  // 面板（歪角按个体不同）
  const tp = r.worldToScreen(x, y, 2.35 * s);
  ctx.save();
  ctx.translate(tp.x, tp.y);
  ctx.rotate([-0.09, 0.07, -0.16, 0.03][vi]);
  const pw = 94 * z * s, ph = 46 * z * s;
  ctx.fillStyle = ['#C8B58A', '#B8C4C8', '#C8B48A', '#C2AE96'][vi];
  ctx.strokeStyle = '#5E4E36';
  ctx.lineWidth = 2;
  ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
  ctx.strokeRect(-pw / 2, -ph / 2, pw, ph);
  ctx.fillStyle = 'rgba(140,102,60,0.35)';
  if (vi !== 1) ctx.fillRect(-pw / 2, -ph * 0.1, pw, ph * 0.26);
  else ctx.fillRect(-pw / 2, -ph * 0.34, pw, ph * 0.2);
  // 剥落的字
  const texts = [['沙漠旅馆', 'MOTEL · 24H'], ['加油站', 'FUEL · NEXT 2KM'],
    ['汽车影院', 'DRIVE-IN'], ['修理', 'REPAIR SHOP']];
  ctx.fillStyle = 'rgba(90,62,34,0.75)';
  ctx.font = UI.font((13 * z), true, '"PingFang SC", sans-serif');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(texts[vi][0], 0, -ph * 0.22);
  ctx.font = UI.font((8 * z), true, 'sans-serif');
  ctx.fillText(texts[vi][1], 0, ph * 0.2);
  // 破洞与撕裂
  ctx.fillStyle = 'rgba(78,62,42,0.55)';
  ctx.beginPath();
  ctx.ellipse((vi % 2 ? -1 : 1) * pw * 0.28, ph * 0.05, 9 * z, 6 * z, 0.2, 0, Math.PI * 2);
  ctx.fill();
  if (vi === 3) {
    ctx.fillStyle = 'rgba(78,62,42,0.35)';
    ctx.beginPath();
    ctx.moveTo(-pw * 0.5, ph * 0.5);
    ctx.lineTo(-pw * 0.3, ph * 0.5);
    ctx.lineTo(-pw * 0.42, ph * 0.16);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // 一只掉落的灯牌或散落的立柱底座
  if (vi === 2) r.crate(x - 1.2 * s, y + 0.5 * s, 0, 0.28 * s);
  return true;
}

// 倒塌高压电塔
function powerPole(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const vi = viOf(p);
  ground(r, x, y, 1.4 * s, 0.7 * s, 0.4);
  const top = r.worldToScreen(x + Math.cos(p.rot) * 0.7 * s, y + Math.sin(p.rot) * 0.7 * s, (1.1 + vi * 0.06) * s);
  const base = r.worldToScreen(x, y, 0.06);
  // 斜倒的塔身
  const tread = '#6C6658';
  ctx.strokeStyle = tread;
  ctx.lineWidth = 2.2 * z;
  ctx.beginPath();
  ctx.moveTo(base.x - 12 * z * s, base.y);
  ctx.lineTo(top.x, top.y);
  ctx.moveTo(base.x + 12 * z * s, base.y);
  ctx.lineTo(top.x, top.y);
  ctx.stroke();
  // 斜撑
  ctx.lineWidth = 1.1 * z;
  for (let i = 1; i <= 3; i++) {
    const t = i / 4;
    const ax = base.x - 12 * z * s + (top.x - base.x + 12 * z * s) * t;
    const bx = base.x + 12 * z * s + (top.x - base.x - 12 * z * s) * t;
    const ay = base.y + (top.y - base.y) * t;
    ctx.beginPath();
    ctx.moveTo(ax, ay); ctx.lineTo(bx, ay);
    ctx.stroke();
  }
  // 横担与绝缘子
  ctx.strokeStyle = '#8A8474';
  ctx.lineWidth = 2 * z;
  ctx.beginPath();
  ctx.moveTo(top.x - 30 * z * s, top.y - 6 * z);
  ctx.lineTo(top.x + 30 * z * s, top.y - 6 * z);
  ctx.stroke();
  ctx.fillStyle = '#B8B2A2';
  for (let i = -1; i <= 1; i += 2) {
    ctx.beginPath();
    ctx.arc(top.x + i * 26 * z * s, top.y - 6 * z, 2.4 * z, 0, Math.PI * 2);
    ctx.fill();
  }
  // 第二道横担：歪斜程度与高度各不相同，有的塔只剩半截
  if (vi >= 1) {
    const dy = (11 + vi * 3) * z;
    ctx.strokeStyle = 'rgba(138,132,116,0.92)';
    ctx.lineWidth = 1.7 * z;
    ctx.beginPath();
    ctx.moveTo(top.x - 22 * z * s, top.y + dy);
    ctx.lineTo(top.x + (vi === 2 ? 8 : 20) * z * s, top.y + dy + 3 * z);
    ctx.stroke();
    if (vi !== 2) {
      ctx.fillStyle = '#B8B2A2';
      for (let i = -1; i <= 1; i += 2) {
        ctx.beginPath();
        ctx.arc(top.x + i * 18 * z * s, top.y + dy, 1.9 * z, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // 塔身上的黄色警示牌
  if (vi === 0 || vi === 3) {
    const sp = r.worldToScreen(x, y, 0.5 * s);
    ctx.fillStyle = '#D8B23A';
    ctx.strokeStyle = '#4A3A14';
    ctx.lineWidth = 1;
    ctx.fillRect(sp.x - 5 * z, sp.y - 4 * z, 10 * z, 8 * z);
    ctx.strokeRect(sp.x - 5 * z, sp.y - 4 * z, 10 * z, 8 * z);
    ctx.fillStyle = 'rgba(42,36,24,0.75)';
    ctx.fillRect(sp.x - 2 * z, sp.y - 1 * z, 4 * z, 1.4 * z);
  }
  // 塔基散落的绝缘子碎片（有的塔脚下干净，有的碎了一地）
  if (vi >= 2) {
    for (let i = 0; i < 3; i++) {
      const bp = r.worldToScreen(x + (i - 1) * 0.32 * s, y + 0.34 * s + (i % 2) * 0.1 * s, 0.04);
      ctx.fillStyle = 'rgba(206,200,186,0.8)';
      ctx.beginPath();
      ctx.ellipse(bp.x, bp.y, 2.2 * z, 1.4 * z, i * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 拖在地上的电线（有的断成两根）
  ctx.strokeStyle = 'rgba(46,42,34,0.6)';
  ctx.lineWidth = 1.2 * z;
  ctx.beginPath();
  ctx.moveTo(top.x - 26 * z * s, top.y - 6 * z);
  ctx.quadraticCurveTo(base.x - 40 * z, base.y + 6 * z, base.x - 70 * z, base.y + 12 * z);
  ctx.stroke();
  if (vi % 2 === 1) {
    ctx.beginPath();
    ctx.moveTo(top.x + 26 * z * s, top.y - 6 * z);
    ctx.quadraticCurveTo(base.x + 20 * z, base.y + 10 * z, base.x + 44 * z, base.y + 16 * z);
    ctx.stroke();
  }
  return true;
}

// 骆驼骨架
function camelBones(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const vi = viOf(p);
  ground(r, x, y, 1.0 * s, 0.4 * s, 0.32);
  const b = r.worldToScreen(x, y, 0.06);
  ctx.save();
  ctx.strokeStyle = 'rgba(236,228,206,0.9)';
  ctx.lineCap = 'round';
  // 脊柱
  ctx.lineWidth = 2.4 * s * z;
  ctx.beginPath();
  ctx.moveTo(b.x - 22 * z * s, b.y + 2 * z);
  ctx.quadraticCurveTo(b.x, b.y - 6 * z * s, b.x + 24 * z * s, b.y + 1 * z);
  ctx.stroke();
  // 肋骨
  ctx.lineWidth = 1.5 * s * z;
  for (let i = 0; i < 4 + (vi % 3); i++) {
    const px = b.x - 12 * z * s + i * 7 * z * s;
    ctx.beginPath();
    ctx.moveTo(px, b.y - 2 * z);
    ctx.quadraticCurveTo(px + 2 * z * s, b.y + 8 * z * s, px - 3 * z * s, b.y + 11 * z * s);
    ctx.stroke();
  }
  // 头骨与颈骨
  ctx.lineWidth = 2 * s * z;
  ctx.beginPath();
  ctx.moveTo(b.x + 24 * z * s, b.y + 1 * z);
  ctx.lineTo(b.x + 34 * z * s, b.y - 10 * z * s);
  ctx.stroke();
  ctx.fillStyle = '#EFE8D6';
  ctx.beginPath();
  ctx.ellipse(b.x + 37 * z * s, b.y - 12 * z * s, 5 * z * s, 3.2 * z * s, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3A2A1C';
  ctx.beginPath();
  ctx.arc(b.x + 38.5 * z * s, b.y - 12.6 * z * s, 1 * z * s, 0, Math.PI * 2);
  ctx.fill();
  // 散落的椎骨段
  ctx.fillStyle = 'rgba(232,224,202,0.85)';
  for (let i = 0; i < 2 + (vi % 2); i++) {
    const vp = r.worldToScreen(x - 0.34 * s + i * 0.16 * s, y + 0.3 * s + (i % 2) * 0.08 * s, 0.05);
    ctx.beginPath();
    ctx.ellipse(vp.x, vp.y, 2.4 * z * s, 1.6 * z * s, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // 旁边甩出去的腿骨
  if (vi === 1 || vi === 3) {
    ctx.strokeStyle = 'rgba(236,228,206,0.85)';
    ctx.lineWidth = 1.8 * s * z;
    const lb = r.worldToScreen(x + 0.3 * s, y + 0.32 * s, 0.05);
    ctx.beginPath();
    ctx.moveTo(lb.x - 8 * z, lb.y);
    ctx.lineTo(lb.x + 8 * z, lb.y - 3 * z);
    ctx.moveTo(lb.x - 6 * z, lb.y + 4 * z);
    ctx.lineTo(lb.x + 9 * z, lb.y + 2 * z);
    ctx.stroke();
  }
  // 风积沙盖住后半段骨架
  if (vi >= 2) {
    const sp = r.worldToScreen(x - 0.22 * s, y + 0.02 * s, 0.09);
    ctx.fillStyle = 'rgba(196,170,124,0.5)';
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, 13 * z * s, 5 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return true;
}

// 废弃公交候车亭
function busStop(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const vi = viOf(p);
  ground(r, x, y, 1.1 * s, 0.55 * s, 0.4);
  // 顶棚（有的塌了一角，边缘挂下来一截）
  r.box(x, y, 1.5 * s, 1.9 * s, 1.0 * s, 0.1 * s, '#8C8A80', { outline: '#5A5850', outlineWidth: 1 });
  if (vi === 2) {
    const rp = r.worldToScreen(x - 0.9 * s, y + 0.1 * s, 1.55 * s);
    ctx.fillStyle = '#7E7C74';
    ctx.beginPath();
    ctx.moveTo(rp.x, rp.y);
    ctx.lineTo(rp.x + 10 * z * s, rp.y + 2 * z * s);
    ctx.lineTo(rp.x + 6 * z * s, rp.y + 14 * z * s);
    ctx.closePath();
    ctx.fill();
  }
  // 后墙广告板
  r.box(x - 0.1 * s, y - 0.55 * s, 0, 1.7 * s, 0.08 * s, 1.5 * s, '#B8B0A0',
    { outline: '#7A7264', outlineWidth: 1 });
  // 广告板内容：褪色海报 / 涂鸦 / 撕开的破洞
  const ap = r.worldToScreen(x - 0.1 * s, y - 0.5 * s, 0.72 * s);
  ctx.save();
  if (vi === 0) {
    ctx.fillStyle = 'rgba(196,120,86,0.5)';
    ctx.fillRect(ap.x - 12 * z * s, ap.y - 11 * z * s, 24 * z * s, 21 * z * s);
    ctx.fillStyle = 'rgba(232,226,210,0.5)';
    ctx.fillRect(ap.x - 9 * z * s, ap.y - 7 * z * s, 18 * z * s, 4 * z * s);
    ctx.fillRect(ap.x - 9 * z * s, ap.y + 1 * z * s, 12 * z * s, 3 * z * s);
  } else if (vi === 1) {
    ctx.strokeStyle = 'rgba(70,58,44,0.6)';
    ctx.lineWidth = 1.4 * z;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(ap.x - 12 * z * s, ap.y - 8 * z * s + i * 7 * z * s);
      ctx.quadraticCurveTo(ap.x, ap.y - 13 * z * s + i * 7 * z * s, ap.x + 12 * z * s, ap.y - 6 * z * s + i * 7 * z * s);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = 'rgba(30,26,22,0.5)';
    ctx.beginPath();
    ctx.ellipse(ap.x + 4 * z * s, ap.y + 2 * z * s, 7 * z * s, 6 * z * s, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // 立柱
  for (const dx of [-0.85, 0.85]) {
    r.box(x + dx * s, y + 0.35 * s, 0, 0.1 * s, 0.1 * s, 1.5 * s, '#6E6A60',
      { outline: '#49463F', outlineWidth: 0.8, shadowAO: false });
  }
  // 长椅
  r.box(x, y + 0.1 * s, 0.42 * s, 1.5 * s, 0.34 * s, 0.08 * s, '#7A5A3A', { outline: '#4E3824', outlineWidth: 0.8 });
  r.box(x - 0.6 * s, y + 0.1 * s, 0, 0.08 * s, 0.3 * s, 0.42 * s, '#5A5248', { shadowAO: false, rim: false, outline: '#3A342C' });
  r.box(x + 0.6 * s, y + 0.1 * s, 0, 0.08 * s, 0.3 * s, 0.42 * s, '#5A5248', { shadowAO: false, rim: false, outline: '#3A342C' });
  // 椅面杂物：旧报纸 / 空瓶
  if (vi === 1 || vi === 3) {
    const np = r.worldToScreen(x - 0.3 * s, y + 0.08 * s, 0.5 * s);
    ctx.fillStyle = 'rgba(230,226,214,0.7)';
    ctx.fillRect(np.x - 4 * z * s, np.y - 2 * z * s, 8 * z * s, 3 * z * s);
  }
  if (vi === 3) {
    const bp = r.worldToScreen(x + 0.26 * s, y + 0.1 * s, 0.5 * s);
    ctx.fillStyle = 'rgba(92,132,112,0.8)';
    ctx.fillRect(bp.x - 1 * z * s, bp.y - 4 * z * s, 2 * z * s, 4 * z * s);
  }
  // 站牌立柱（新一点的候车亭还立着线路牌）
  if (vi === 0 || vi === 2) {
    r.box(x + 0.95 * s, y + 0.45 * s, 0, 0.07 * s, 0.07 * s, 1.15 * s, '#6E6A60',
      { outline: '#49463F', outlineWidth: 0.7, shadowAO: false });
    const bp = r.worldToScreen(x + 0.95 * s, y + 0.45 * s, 1.05 * s);
    ctx.fillStyle = '#C8C4B4';
    ctx.fillRect(bp.x - 4 * z * s, bp.y - 5 * z * s, 8 * z * s, 10 * z * s);
    ctx.fillStyle = '#4A6A8A';
    ctx.fillRect(bp.x - 3 * z * s, bp.y - 3.5 * z * s, 6 * z * s, 3 * z * s);
  }
  // 地上的碎玻璃
  for (let i = 0; i < 3; i++) {
    const gp = r.worldToScreen(x + (-0.55 + i * 0.5) * s, y + 0.55 * s + (i % 2) * 0.12 * s, 0.02);
    ctx.fillStyle = 'rgba(210,230,226,0.45)';
    ctx.beginPath();
    ctx.moveTo(gp.x, gp.y - 1.6 * z);
    ctx.lineTo(gp.x + 2 * z, gp.y + 1 * z);
    ctx.lineTo(gp.x - 1.6 * z, gp.y + 1 * z);
    ctx.closePath();
    ctx.fill();
  }
  return true;
}

// 沙埋钢琴
function piano(r, p) {
  const x = p.x, y = p.y, s = p.s;
  const vi = viOf(p);
  const ctx = r.ctx;
  ground(r, x, y, 0.8 * s, 0.45 * s, 0.4);
  r.obox(x, y, 0.04, 1.4 * s, 0.9 * s, 0.5 * s, p.rot, '#4E4238', { outline: '#2E261E', outlineWidth: 1 });
  // 掀开的琴盖（开合角度按个体不同）
  const lift = [1.05, 0.92, 1.16, 0.86][vi];
  const p0 = r.worldToScreen(x, y, 0.54 * s);
  const p1 = r.worldToScreen(x + 0.25 * s, y - 0.15 * s, lift * s);
  const p2 = r.worldToScreen(x + 1.0 * s, y - 0.1 * s, (lift - 0.2) * s);
  r.poly([p0, p1, p2], '#3A3028', { stroke: '#241E18', lineWidth: 1 });
  // 侧板裂口（有的琴身已经裂开）
  if (vi >= 2) {
    const cp = r.worldToScreen(x + 0.66 * s, y + 0.3 * s, 0.3 * s);
    ctx.fillStyle = 'rgba(22,18,14,0.75)';
    ctx.beginPath();
    ctx.moveTo(cp.x - 3 * r.camZoom, cp.y - 8 * r.camZoom);
    ctx.lineTo(cp.x + 4 * r.camZoom, cp.y - 2 * r.camZoom);
    ctx.lineTo(cp.x - 1 * r.camZoom, cp.y + 6 * r.camZoom);
    ctx.closePath();
    ctx.fill();
  }
  // 琴键
  const kb = r.worldToScreen(x - 0.15 * s, y + 0.36 * s, 0.42 * s);
  const kw = 30 * r.camZoom * s, kh = 7 * r.camZoom * s;
  ctx.save();
  ctx.fillStyle = '#E6DFCC';
  ctx.fillRect(kb.x - kw / 2, kb.y - kh / 2, kw, kh);
  ctx.fillStyle = '#2A2420';
  for (let i = 0; i < 6; i++) ctx.fillRect(kb.x - kw / 2 + (i + 0.5) * kw / 6 - 1, kb.y - kh / 2, 2, kh * 0.6);
  // 积沙（有的埋得深，有的只剩薄薄一层）
  ctx.fillStyle = 'rgba(196,164,120,' + (vi === 0 ? 0.55 : vi === 1 ? 0.42 : 0.3) + ')';
  ctx.beginPath();
  ctx.ellipse(kb.x, kb.y + kh * 0.2, kw * (0.4 + (vi % 2) * 0.12), kh * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // 散落的琴键
  if (vi === 1 || vi === 3) {
    for (let i = 0; i < 3; i++) {
      const sp = r.worldToScreen(x + (0.3 + i * 0.22) * s, y + 0.44 * s + (i % 2) * 0.12 * s, 0.06);
      ctx.fillStyle = 'rgba(226,220,204,0.75)';
      ctx.fillRect(sp.x - 1.6 * r.camZoom, sp.y - 2.6 * r.camZoom, 3.2 * r.camZoom, 2.2 * r.camZoom);
    }
  }
  ctx.restore();
  // 琴凳（有的还在，有的被沙埋掉）
  if (vi === 0 || vi === 2) {
    r.box(x - 0.55 * s, y + 0.85 * s, 0, 0.5 * s, 0.32 * s, 0.34 * s, '#5E4A38',
      { outline: '#362A20', outlineWidth: 0.8 });
  }
  return true;
}

// 抛锚摩托
function motorcycle(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const vi = viOf(p);
  ground(r, x, y, 0.75 * s, 0.4 * s, 0.4);
  // 车身涂装按个体：军绿 / 酒红 / 灰蓝 / 土黄
  const paint = ['#5E3A2A', '#6E3430', '#3E4E5A', '#7A6438'][vi];
  const paintD = ['#3A2418', '#431E1C', '#26323C', '#4C3E20'][vi];
  // 侧倒角度也各不相同
  const tilt = [-0.28, -0.44, -0.16, -0.36][vi];
  const c = r.worldToScreen(x, y, 0.18 * s);
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(tilt);
  // 车身
  ctx.fillStyle = paint;
  rrect(ctx, -22 * z * s, -4 * z * s, 44 * z * s, 9 * z * s, 4 * z * s);
  ctx.fill();
  ctx.strokeStyle = paintD;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // 油箱
  ctx.fillStyle = paint;
  ctx.beginPath();
  ctx.ellipse(-4 * z * s, -7 * z * s, 13 * z * s, 6 * z * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // 轮子
  ctx.fillStyle = '#26221E';
  for (const dx of [-19, 19]) {
    ctx.beginPath();
    ctx.ellipse(dx * z * s, 2 * z * s, 6 * z * s, 9 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 辐条（有的轮子已经散架）
  ctx.strokeStyle = 'rgba(150,146,136,0.75)';
  ctx.lineWidth = 0.9 * z;
  for (const dx of [-19, 19]) {
    const spokes = vi === 2 ? 2 : 4;
    for (let i = 0; i < spokes; i++) {
      const ang = (i / spokes) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(dx * z * s - Math.cos(ang) * 5 * z * s, 2 * z * s - Math.sin(ang) * 7.6 * z * s);
      ctx.lineTo(dx * z * s + Math.cos(ang) * 5 * z * s, 2 * z * s + Math.sin(ang) * 7.6 * z * s);
      ctx.stroke();
    }
  }
  // 车把
  ctx.strokeStyle = '#9A968C';
  ctx.lineWidth = 1.6 * z;
  ctx.beginPath();
  ctx.moveTo(14 * z * s, -6 * z * s);
  ctx.lineTo(22 * z * s, -18 * z * s);
  ctx.stroke();
  // 后视镜（断了一侧的那台没有）
  if (vi !== 1) {
    ctx.fillStyle = '#B8B4AA';
    ctx.beginPath();
    ctx.arc(21 * z * s, -20 * z * s, 2 * z, 0, Math.PI * 2);
    ctx.fill();
  }
  // 排气管（有的还挂在车上）
  if (vi === 0 || vi === 3) {
    ctx.strokeStyle = '#7E7A70';
    ctx.lineWidth = 1.5 * z;
    ctx.beginPath();
    ctx.moveTo(-6 * z * s, 3 * z * s);
    ctx.lineTo(-24 * z * s, 6 * z * s);
    ctx.stroke();
  }
  // 车牌
  if (vi === 0 || vi === 2) {
    ctx.fillStyle = '#C8B88A';
    ctx.fillRect(16 * z * s, 2 * z * s, 6 * z * s, 4 * z * s);
  }
  ctx.restore();
  // 漏出的机油渍
  if (vi >= 2) {
    const op = r.worldToScreen(x + 0.2 * s, y + 0.28 * s, 0.02);
    ctx.fillStyle = 'rgba(38,32,26,0.32)';
    ctx.beginPath();
    ctx.ellipse(op.x, op.y, 12 * z * s, 5 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 掉在车旁的头盔
  if (vi === 3) {
    const hp = r.worldToScreen(x - 0.45 * s, y + 0.34 * s, 0.08);
    ctx.fillStyle = '#3E4A46';
    ctx.beginPath();
    ctx.ellipse(hp.x, hp.y, 5 * z * s, 3.4 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(160,190,180,0.4)';
    ctx.beginPath();
    ctx.ellipse(hp.x - 1 * z, hp.y - 1 * z, 2 * z * s, 1.2 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return true;
}

// 婴儿车
function stroller(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  ground(r, x, y, 0.4 * s, 0.26 * s, 0.35);
  const c = r.worldToScreen(x, y, 0.1);
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(0.18);
  // 车斗
  ctx.fillStyle = '#4E7E86';
  ctx.strokeStyle = '#2F545A';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-9 * z * s, -4 * z * s);
  ctx.quadraticCurveTo(-11 * z * s, -15 * z * s, 2 * z * s, -16 * z * s);
  ctx.quadraticCurveTo(9 * z * s, -16 * z * s, 10 * z * s, -4 * z * s);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // 遮阳篷
  ctx.fillStyle = '#3E6A72';
  ctx.beginPath();
  ctx.moveTo(-10 * z * s, -14 * z * s);
  ctx.quadraticCurveTo(-2 * z * s, -24 * z * s, 6 * z * s, -15 * z * s);
  ctx.lineTo(-10 * z * s, -14 * z * s);
  ctx.fill();
  // 轮子
  ctx.fillStyle = '#24201C';
  for (const dx of [-7, 7]) {
    ctx.beginPath();
    ctx.ellipse(dx * z * s, 0, 3.4 * z * s, 3.4 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return true;
}

module.exports = {
  container, billboard, powerPole, camelBones, busStop, piano, motorcycle, stroller
};
