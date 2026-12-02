// ============================================================
// 中难度资源节点：油页岩 / 地下水脉 / 军火箱 / 化学品桶 /
// 种子包 / 油罐车 / 装甲车 / 直升机残骸
// ============================================================
const { UI } = require('../../ui/uiTheme.js');
const { ground, rrect, tired, propVariant, viOf } = require('./shared.js');

function oilShale(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  const vi = viOf(p);
  ground(r, x, y, 0.72 * s, 0.42 * s, 0.38);
  ctx.save();
  ctx.globalAlpha = a;
  // 页岩层数 2~4 层，越厚的露头越宽
  const layers = 2 + (vi % 3);
  const wide = 0.86 + vi * 0.08;
  const tones = [['#4A423A', '#5A5046'], ['#52483C', '#63584A'],
    ['#443E36', '#554C42'], ['#5A4E40', '#6A5C4C']][vi];
  for (let i = 0; i < layers; i++) {
    const c = r.worldToScreen(x + (i - (layers - 1) / 2) * 0.24 * s, y + (i % 2) * 0.14 * s, 0.05 + i * 0.13 * s);
    ctx.fillStyle = i % 2 ? tones[0] : tones[1];
    ctx.strokeStyle = '#2E2822';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(c.x - 16 * z * s * wide, c.y + 2 * z);
    ctx.lineTo(c.x - 6 * z * s, c.y - 8 * z * s);
    ctx.lineTo(c.x + 12 * z * s, c.y - 6 * z * s);
    ctx.lineTo(c.x + 16 * z * s * wide, c.y + 3 * z);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 页岩上的油光（含油量越高的层越亮）
    ctx.fillStyle = 'rgba(34,66,76,' + (0.24 + vi * 0.08) + ')';
    ctx.beginPath();
    ctx.ellipse(c.x + 2 * z * s, c.y - 1 * z, (6 + vi) * z * s, 3 * z * s, 0.1, 0, Math.PI * 2);
    ctx.fill();
    // 层间缝隙
    ctx.strokeStyle = 'rgba(26,22,18,0.55)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(c.x - 14 * z * s, c.y + 1 * z);
    ctx.lineTo(c.x + 14 * z * s, c.y + 2 * z);
    ctx.stroke();
  }
  // 从层缝里渗出的油迹
  if (vi >= 2) {
    const op = r.worldToScreen(x + 0.2 * s, y + 0.34 * s, 0.04);
    ctx.fillStyle = 'rgba(30,40,38,0.45)';
    ctx.beginPath();
    ctx.ellipse(op.x, op.y, (8 + vi * 2) * z * s, 3.4 * z * s, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // 敲下来的碎页岩
  if (vi === 0 || vi === 3) {
    for (let i = 0; i < 3; i++) {
      const sp = r.worldToScreen(x - 0.5 * s + i * 0.22 * s, y + 0.36 * s + (i % 2) * 0.1 * s, 0.04);
      ctx.fillStyle = i % 2 ? '#4E463C' : '#5E5448';
      ctx.beginPath();
      ctx.moveTo(sp.x - 3 * z, sp.y);
      ctx.lineTo(sp.x, sp.y - 2 * z);
      ctx.lineTo(sp.x + 3.4 * z, sp.y + 0.6 * z);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
  return true;
}

// 地下水脉：小水洼 + 芦苇
function aquifer(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  const vi = viOf(p);
  ground(r, x, y, 0.78 * s, 0.5 * s, 0.34);
  const c = r.worldToScreen(x, y, 0.02);
  ctx.save();
  ctx.globalAlpha = a;
  // 水洼大小与形状：有的快干了、有的积成一片
  const rx = (16 + vi * 3) * z * s;
  const ry = (10 + (vi % 3) * 2) * z * s;
  // 泥圈（水退下去留下的湿泥边）
  ctx.fillStyle = 'rgba(120,100,74,0.45)';
  ctx.beginPath();
  ctx.ellipse(c.x, c.y + 1 * z, rx * 1.22, ry * 1.22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(64,150,190,0.78)';
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(38,108,146,0.8)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // 反光
  ctx.fillStyle = 'rgba(206,242,255,0.4)';
  ctx.beginPath();
  ctx.ellipse(c.x - 4 * z * s, c.y - 3 * z, rx * 0.34, 2.2 * z, 0, 0, Math.PI * 2);
  ctx.fill();
  // 风吹出的细波纹
  ctx.strokeStyle = 'rgba(190,232,246,0.32)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 2 + (vi % 2); i++) {
    ctx.beginPath();
    ctx.ellipse(c.x + (i - 0.5) * 5 * z, c.y - 1 * z + i * 2 * z, rx * (0.5 - i * 0.12), ry * (0.34 - i * 0.06), 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // 围石 2~4 块
  const rocks = [[-0.62, 0.18], [0.55, -0.16], [0.34, 0.36], [-0.28, -0.3]];
  for (let i = 0; i < 2 + (vi % 3); i++) {
    const o = rocks[i];
    const sp = r.worldToScreen(x + o[0] * s, y + o[1] * s, 0.06);
    ctx.fillStyle = i % 2 ? '#8E8270' : '#9A8E7C';
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, (4.4 - i * 0.4) * z * s, (3 - i * 0.2) * z * s, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // 岸边水草
  if (vi === 1 || vi === 3) {
    ctx.strokeStyle = 'rgba(106,132,74,0.75)';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 3; i++) {
      const gx = c.x - rx * 0.8 + i * 3 * z;
      ctx.beginPath();
      ctx.moveTo(gx, c.y + ry * 0.5);
      ctx.quadraticCurveTo(gx - 2 * z, c.y + ry * 0.2, gx + 1 * z, c.y);
      ctx.stroke();
    }
  }
  // 芦苇（根数与高度按个体）
  const reeds = 3 + (vi % 4);
  for (let i = 0; i < reeds; i++) {
    ctx.strokeStyle = i % 2 ? '#7E8A4E' : '#8E9A5A';
    ctx.lineWidth = 1.4;
    const rx2 = c.x + (i - (reeds - 1) / 2) * 6 * z * s;
    const wind = Math.sin((r.time || 0) * 1.6 + i + vi) * 2 * z;
    const hh = (14 + (i % 3) * 5) * z * s;
    ctx.beginPath();
    ctx.moveTo(rx2, c.y + 4 * z);
    ctx.quadraticCurveTo(rx2 + wind, c.y - hh * 0.5, rx2 + wind * 1.6, c.y - hh);
    ctx.stroke();
    // 穗
    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(158,142,92,0.8)';
      ctx.beginPath();
      ctx.ellipse(rx2 + wind * 1.6, c.y - hh - 2 * z, 1.4 * z, 2.6 * z, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 来喝水的小动物脚印
  if (vi === 0 || vi === 2) {
    ctx.fillStyle = 'rgba(70,58,42,0.4)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(c.x + (12 + i * 3) * z, c.y + (6 - i * 2) * z, 1.4 * z, 1 * z, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  return true;
}

// 军火箱
function ammoBox(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  const vi = viOf(p);
  const body = ['#5A6640', '#56603E', '#63684A', '#4E5A3A'][vi];
  ground(r, x, y, 0.5 * s, 0.3 * s, 0.38);
  r.box(x, y, 0, 0.86 * s, 0.5 * s, 0.42 * s, body, { outline: '#38402A', outlineWidth: 1 });
  // 箱盖：有的合着，有的掀开靠在一边并露出弹链
  if (vi >= 2) {
    // 箱盖掀起来立在箱后，箱里露出弹药
    r.obox(x, y - 0.42 * s, 0.02 * s, 0.86 * s, 0.07 * s, 0.36 * s, 0.05, body,
      { outline: '#38402A', outlineWidth: 0.9 });
    r.box(x, y, 0.42 * s, 0.8 * s, 0.44 * s, 0.02 * s, '#26241C',
      { shadowAO: false, rim: false });
    const sp = r.worldToScreen(x, y, 0.46 * s);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = '#8A7A46';
    for (let i = 0; i < 4; i++) ctx.fillRect(sp.x - 9 * z * s + i * 5 * z * s, sp.y - 2 * z, 3 * z, 5 * z);
    ctx.restore();
  } else {
    r.box(x, y, 0.42 * s, 0.9 * s, 0.54 * s, 0.08 * s, '#6E7A4E',
      { outline: '#38402A', outlineWidth: 0.8, shadowAO: false });
  }
  const c = r.worldToScreen(x, y - 0.25 * s, 0.2 * s);
  ctx.save();
  ctx.globalAlpha = a;
  // 黄色识别带
  ctx.fillStyle = '#D8B23A';
  ctx.fillRect(c.x - 11 * z * s, c.y - 2 * z * s, 22 * z * s, 4 * z * s);
  // 口径刻印
  ctx.fillStyle = '#2E2A1C';
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(c.x - 8 * z * s + i * 6 * z * s, c.y + 4 * z * s, 3 * z * s, 5 * z * s);
  }
  // 两侧搭扣
  ctx.fillStyle = 'rgba(58,56,46,0.9)';
  ctx.fillRect(c.x - 12 * z * s, c.y - 6 * z * s, 3 * z, 9 * z);
  ctx.fillRect(c.x + 9 * z * s, c.y - 6 * z * s, 3 * z, 9 * z);
  // 箱角包铁
  ctx.strokeStyle = 'rgba(74,78,62,0.8)';
  ctx.lineWidth = 1.4 * z;
  ctx.beginPath();
  ctx.moveTo(c.x - 18 * z * s, c.y + 9 * z * s);
  ctx.lineTo(c.x - 13 * z * s, c.y + 9 * z * s);
  ctx.moveTo(c.x + 18 * z * s, c.y + 9 * z * s);
  ctx.lineTo(c.x + 13 * z * s, c.y + 9 * z * s);
  ctx.stroke();
  // 标签
  ctx.fillStyle = 'rgba(226,218,196,0.8)';
  ctx.fillRect(c.x + 3 * z * s, c.y - 8 * z * s, 8 * z * s, 4 * z * s);
  ctx.restore();
  // 洒在箱边的弹壳
  if (vi === 0 || vi === 3) {
    for (let i = 0; i < 3; i++) {
      const sp2 = r.worldToScreen(x + (0.3 + i * 0.14) * s, y + 0.34 * s, 0.04);
      ctx.fillStyle = '#B8963E';
      ctx.fillRect(sp2.x - 1 * z, sp2.y - 3 * z, 2 * z, 5 * z);
    }
  }
  return true;
}

// 化学品桶
function chemicalBarrel(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  const vi = viOf(p);
  const tints = [['#C9A63E', '#B8933A'], ['#B8A046', '#A88E38'],
    ['#C4A63E', '#B0903A'], ['#CE9E3C', '#B68432']][vi];
  ground(r, x, y, 0.64 * s, 0.38 * s, 0.4);
  r.barrel(x - 0.24 * s, y + 0.1 * s, 0, tints[0]);
  r.barrel(x + 0.28 * s, y - 0.08 * s, 0, tints[1]);
  // 多出来的一只
  if (vi === 2) r.barrel(x + 0.3 * s, y + 0.4 * s, 0, tints[0]);
  // 被撞倒滚出去的一只（桶身横躺 + 端盖）
  if (vi === 3) {
    const lp = r.worldToScreen(x - 0.62 * s, y + 0.44 * s, 0.18);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(lp.x, lp.y);
    ctx.rotate(0.28);
    ctx.fillStyle = tints[1];
    ctx.strokeStyle = '#6E5A28';
    ctx.lineWidth = 1;
    rrect(ctx, -9 * z * s, -5.4 * z * s, 18 * z * s, 10.8 * z * s, 2.2 * z * s);
    ctx.fill();
    ctx.stroke();
    // 端盖
    ctx.fillStyle = 'rgba(150,124,44,0.95)';
    ctx.beginPath();
    ctx.ellipse(9 * z * s, 0, 2.4 * z * s, 5.4 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // 桶箍
    ctx.strokeStyle = 'rgba(90,74,32,0.7)';
    ctx.beginPath();
    ctx.moveTo(-3 * z * s, -5.4 * z * s);
    ctx.lineTo(-3 * z * s, 5.4 * z * s);
    ctx.stroke();
    ctx.restore();
  }
  // 桶顶盖与内圈
  for (const o of [[-0.24, 0.1], [0.28, -0.08]]) {
    const tp = r.worldToScreen(x + o[0] * s, y + o[1] * s, 0.72 * s);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(150,124,44,0.95)';
    ctx.beginPath();
    ctx.ellipse(tp.x, tp.y, 7 * z * s, 3.8 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,76,34,0.7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(tp.x, tp.y, 4.2 * z * s, 2.2 * z * s, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  const c = r.worldToScreen(x - 0.24 * s, y + 0.1 * s, 0.52 * s);
  ctx.save();
  ctx.globalAlpha = a;
  // 菱形危险标
  ctx.fillStyle = '#E8DCC0';
  ctx.beginPath();
  ctx.moveTo(c.x, c.y - 7 * z);
  ctx.lineTo(c.x + 5 * z, c.y);
  ctx.lineTo(c.x, c.y + 7 * z);
  ctx.lineTo(c.x - 5 * z, c.y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#B0402E';
  ctx.fillRect(c.x - 1.4 * z, c.y - 3.4 * z, 2.8 * z, 6.8 * z);
  // 桶身色带与批次号
  ctx.fillStyle = 'rgba(190,64,40,0.7)';
  ctx.fillRect(c.x - 7 * z * s, c.y + 9 * z * s, 14 * z * s, 2 * z);
  ctx.fillStyle = 'rgba(60,50,26,0.6)';
  ctx.fillRect(c.x - 6 * z * s, c.y + 13 * z * s, 9 * z * s, 1.6 * z);
  // 渗漏的化学液（泄漏量按个体）
  ctx.fillStyle = 'rgba(150,160,50,0.45)';
  ctx.beginPath();
  ctx.ellipse(c.x + 17 * z, c.y + 10 * z, (9 + vi * 3) * z, (4 + vi) * z, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // 掉在地上的胶手套
  if (vi === 1) {
    const gp = r.worldToScreen(x + 0.34 * s, y + 0.36 * s, 0.05);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = '#C8C4A8';
    ctx.beginPath();
    ctx.ellipse(gp.x, gp.y, 3.4 * z, 2.2 * z, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(gp.x + 1 * z, gp.y + 1 * z, 1.8 * z, 3 * z);
    ctx.restore();
  }
  return true;
}

// 种子包
function seedPack(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  const vi = viOf(p);
  ground(r, x, y, 0.36 * s, 0.24 * s, 0.32);
  // 底下垫的木托盘
  if (vi >= 2) {
    r.box(x, y + 0.08 * s, 0, 0.7 * s, 0.46 * s, 0.06 * s, '#6E5A3C',
      { outline: '#463A26', outlineWidth: 0.8, shadowAO: false });
  }
  const c = r.worldToScreen(x, y, 0.16 * s);
  ctx.save();
  ctx.globalAlpha = a;
  const cols = [['#C9B98E', '#B7A87E', '#D2C49A'], ['#C4B486', '#B0A076', '#CDBE92'],
    ['#CFC098', '#BAAA80', '#D6C8A0'], ['#C2B289', '#AEA076', '#CBBE95']][vi];
  const n = vi === 3 ? 2 : 3;
  for (let i = 0; i < n; i++) {
    ctx.save();
    ctx.translate(c.x + (i - (n - 1) / 2) * 9 * z * s, c.y + (i % 2) * 3 * z);
    ctx.rotate((i - 1) * 0.15 + (vi === 1 ? 0.07 : 0));
    ctx.fillStyle = cols[i % cols.length];
    ctx.strokeStyle = '#8A7A58';
    ctx.lineWidth = 1;
    rrect(ctx, -7 * z * s, -10 * z * s, 14 * z * s, 20 * z * s, 2 * z * s);
    ctx.fill();
    ctx.stroke();
    // 袋口收拢的麻绳
    ctx.strokeStyle = 'rgba(118,96,58,0.9)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-6 * z * s, -8 * z * s);
    ctx.lineTo(6 * z * s, -8 * z * s);
    ctx.stroke();
    // 嫩芽图案
    ctx.strokeStyle = '#4E7A2E';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 2 * z);
    ctx.quadraticCurveTo(0, -5 * z, 3 * z, -7 * z);
    ctx.stroke();
    ctx.fillStyle = '#5E8A3E';
    ctx.beginPath();
    ctx.ellipse(3.4 * z, -7.4 * z, 3 * z, 1.8 * z, -0.5, 0, Math.PI * 2);
    ctx.fill();
    // 品种标签
    ctx.fillStyle = vi === 2 ? 'rgba(116,148,80,0.8)' : 'rgba(198,92,58,0.75)';
    ctx.fillRect(-4 * z * s, 4 * z * s, 8 * z * s, 3 * z * s);
    ctx.restore();
  }
  // 破袋洒出来的种子
  if (vi === 1 || vi === 3) {
    ctx.fillStyle = 'rgba(150,124,72,0.85)';
    for (let i = 0; i < 5; i++) {
      const sp = r.worldToScreen(x - 0.3 * s + i * 0.14 * s, y + 0.3 * s + (i % 2) * 0.08 * s, 0.04);
      ctx.fillRect(sp.x - 1 * z, sp.y - 1 * z, 2 * z, 1.6 * z);
    }
    ctx.strokeStyle = 'rgba(196,180,140,0.8)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(c.x + 8 * z * s, c.y + 4 * z);
    ctx.lineTo(c.x + 14 * z * s, c.y + 9 * z);
    ctx.stroke();
  }
  ctx.restore();
  return true;
}

// 侧翻油罐车
function tankerTruck(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = p.rot, ca = Math.cos(a), sa = Math.sin(a);
  const vi = viOf(p);
  const tankC = ['#B8AE92', '#A8A088', '#C0B49A', '#9E9682'][vi];
  ground(r, x, y, 1.55 * s, 0.82 * s, 0.45);
  // 卧倒的罐体
  r.obox(x + 0.15 * s, y - 0.1 * s, 0.3 * s, 2.5 * s, 1.05 * s, 0.95 * s, a, tankC,
    { outline: '#6E6650', outlineWidth: 1.2 });
  // 罐体箍带（道数与位置按个体）
  const bands = vi === 2 ? [-0.82, 0.62] : [-0.7, 0.1, 0.9];
  for (const u of bands) {
    r.obox(x + ca * u * s, y + sa * u * s, 0.42 * s, 0.12 * s, 1.1 * s, 0.5 * s, a, '#8E856C',
      { outline: '#5E5644', outlineWidth: 0.8, shadowAO: false });
  }
  // 罐顶人孔盖与短爬梯
  if (vi >= 1) {
    r.cylinder(x + ca * 0.3 * s - sa * 0.2 * s, y + sa * 0.3 * s + ca * 0.2 * s, 1.25 * s, 0.17 * s, 0.09 * s, '#8E856C');
    const lp1 = r.worldToScreen(x + ca * 0.66 * s, y + sa * 0.66 * s, 0.4 * s);
    ctx.strokeStyle = 'rgba(110,104,88,0.9)';
    ctx.lineWidth = 1.3 * z;
    for (const dx of [-3 * z, 3 * z]) {
      ctx.beginPath();
      ctx.moveTo(lp1.x + dx, lp1.y);
      ctx.lineTo(lp1.x + dx, lp1.y - 24 * z * s);
      ctx.stroke();
    }
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(lp1.x - 3 * z, lp1.y - i * 7 * z * s);
      ctx.lineTo(lp1.x + 3 * z, lp1.y - i * 7 * z * s);
      ctx.stroke();
    }
  }
  // 罐体侧面的裂口
  if (vi === 3) {
    const cp = r.worldToScreen(x + ca * 0.2 * s, y + sa * 0.2 * s - 0.5 * s, 0.8 * s);
    ctx.fillStyle = 'rgba(26,22,18,0.7)';
    ctx.beginPath();
    ctx.moveTo(cp.x - 5 * z, cp.y - 6 * z);
    ctx.lineTo(cp.x + 2 * z, cp.y);
    ctx.lineTo(cp.x - 2 * z, cp.y + 7 * z);
    ctx.closePath();
    ctx.fill();
  }
  // 车头（有的被炸断甩在一边）
  if (vi === 3) {
    r.obox(x - 2.35 * s, y + 0.55 * s, 0.16 * s, 0.95 * s, 0.9 * s, 0.82 * s, a + 0.6, '#7E6A4A',
      { outline: '#4E402C', outlineWidth: 1.1 });
  } else {
    r.obox(x - 1.55 * s, y + 0.15 * s, 0.16 * s, 0.95 * s, 0.9 * s, 0.82 * s, a, '#7E6A4A',
      { outline: '#4E402C', outlineWidth: 1.1 });
    // 前保险杠与车灯
    r.box(x - 1.95 * s, y + 0.15 * s, 0.2 * s, 0.12 * s, 0.82 * s, 0.16 * s, '#5E5644',
      { outline: '#3A3428', outlineWidth: 0.8, shadowAO: false });
  }
  // 车轮（缺一只的那台只剩三只）
  ctx.save();
  ctx.fillStyle = '#2C2824';
  for (const u of [-1.5, -0.8, 0.7, 1.2]) {
    if (vi === 2 && u === 0.7) continue;
    for (const v of [-0.62, 0.62]) {
      const w = r.worldToScreen(x + ca * u * s - sa * v * s, y + sa * u * s + ca * v * s, 0.2 * s);
      ctx.beginPath();
      ctx.ellipse(w.x, w.y, 4.2 * z * s, 6 * z * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 漏到地上的油（泄漏量按个体）
  const op = r.worldToScreen(x + 0.9 * s, y + 0.7 * s, 0.03);
  ctx.fillStyle = 'rgba(40,34,26,0.5)';
  ctx.beginPath();
  ctx.ellipse(op.x, op.y, (14 + vi * 6) * z * s, (6 + vi * 3) * z * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // 地面上的油桶残片
  if (vi === 0) {
    const dp = r.worldToScreen(x + 1.5 * s, y + 0.1 * s, 0.05);
    ctx.fillStyle = '#6E5A3A';
    ctx.beginPath();
    ctx.ellipse(dp.x, dp.y, 4 * z * s, 2.4 * z * s, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return true;
}

// 报废装甲车
function armoredCar(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = p.rot, ca = Math.cos(a), sa = Math.sin(a);
  const vi = viOf(p);
  const skin = [['#5E6646', '#6E7652', '#79815C'], ['#6A6046', '#7A7052', '#847A5C'],
    ['#4E5A52', '#5E6A5E', '#6A766A'], ['#5A5442', '#6A6450', '#746E5A']][vi];
  ground(r, x, y, 1.25 * s, 0.72 * s, 0.44);
  // 车体
  r.obox(x, y, 0.2 * s, 2.3 * s, 1.15 * s, 0.72 * s, a, skin[0],
    { outline: '#343A26', outlineWidth: 1.2 });
  // 上部舱体
  r.obox(x - 0.15 * s, y, 0.92 * s, 1.2 * s, 0.9 * s, 0.5 * s, a, skin[1],
    { outline: '#3A422C', outlineWidth: 1 });
  // 炮塔（歪斜角度按个体）
  r.obox(x + 0.45 * s, y - 0.05 * s, 1.4 * s, 0.72 * s, 0.62 * s, 0.32 * s, a + 0.06 * vi, skin[2],
    { outline: '#3A422C', outlineWidth: 1 });
  // 折断的炮管
  r.box(x + 0.45 * s, y - 0.05 * s, 1.66 * s, 1.0 * s, 0.1 * s, 0.1 * s, '#4E5440',
    { outline: '#2E3424', outlineWidth: 0.8, shadowAO: false });
  // 车顶天线（断了一截的那台只剩短杆）
  if (vi >= 1) {
    const ap = r.worldToScreen(x - 0.4 * s, y - 0.1 * s, 1.42 * s);
    ctx.strokeStyle = '#3E4432';
    ctx.lineWidth = 1.2 * z;
    ctx.beginPath();
    ctx.moveTo(ap.x, ap.y);
    ctx.lineTo(ap.x - 2 * z, ap.y - (vi === 2 ? 8 : 18) * z * s);
    ctx.stroke();
  }
  // 侧裙附加装甲板
  if (vi !== 2) {
    r.obox(x, y + 0.56 * s, 0.34 * s, 1.9 * s, 0.1 * s, 0.34 * s, a, '#545C40',
      { outline: '#2E3424', outlineWidth: 0.9 });
  }
  // 车轮（被炸掉一只的只剩三只）
  ctx.save();
  ctx.fillStyle = '#26241E';
  for (const u of [-0.85, 0.85]) {
    for (const v of [-0.62, 0.62]) {
      if (vi === 3 && u > 0 && v > 0) continue;
      const w = r.worldToScreen(x + ca * u * s - sa * v * s, y + sa * u * s + ca * v * s, 0.2 * s);
      ctx.beginPath();
      ctx.ellipse(w.x, w.y, 4.4 * z * s, 6.2 * z * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 迷彩斑块
  ctx.fillStyle = 'rgba(52,58,40,0.35)';
  for (let i = 0; i < 3; i++) {
    const cp = r.worldToScreen(x + ca * (-0.8 + i * 0.7) * s, y + sa * (-0.8 + i * 0.7) * s - 0.55 * s, 0.6 * s);
    ctx.beginPath();
    ctx.ellipse(cp.x, cp.y, 7 * z * s, 3.4 * z * s, i * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // 弹孔
  const hp = r.worldToScreen(x + 0.3 * s, y - 0.58 * s, 0.55 * s);
  ctx.fillStyle = 'rgba(22,20,16,0.7)';
  for (let i = 0; i < 2 + (vi % 2); i++) {
    ctx.beginPath();
    ctx.arc(hp.x + (i * 6 - 4) * z * s, hp.y + (i % 2 ? 4 : -2) * z * s, 1.8 * z * s, 0, Math.PI * 2);
    ctx.fill();
  }
  // 侧面白星标识（有的涂掉了只剩残影）
  const sp = r.worldToScreen(x - 0.1 * s, y - 0.58 * s, 0.62 * s);
  ctx.strokeStyle = vi === 2 ? 'rgba(232,228,210,0.35)' : 'rgba(232,228,210,0.75)';
  ctx.lineWidth = 1.6 * z;
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const ang = -Math.PI / 2 + i * Math.PI * 4 / 5;
    const px = sp.x + Math.cos(ang) * 5 * z * s;
    const py = sp.y + Math.sin(ang) * 5 * z * s;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
  // 车体编号
  if (vi !== 3) {
    ctx.fillStyle = 'rgba(226,222,204,0.6)';
    ctx.font = UI.font(6 * z * s, true, 'sans-serif');
    ctx.textAlign = 'center';
    ctx.fillText('A-0' + (2 + vi), sp.x + 12 * z * s, sp.y + 9 * z * s);
  }
  // 掉在地上的履带板
  if (vi === 0) {
    const dp = r.worldToScreen(x + 0.9 * s, y + 0.75 * s, 0.05);
    ctx.fillStyle = '#3E4236';
    ctx.fillRect(dp.x - 4 * z, dp.y - 1.5 * z, 8 * z, 3 * z);
  }
  ctx.restore();
  return true;
}

// 直升机残骸
function helicopterWreck(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = p.rot;
  const vi = viOf(p);
  const skin = ['#4E5A42', '#56604A', '#465244', '#5E6648'][vi];
  ground(r, x, y, 1.5 * s, 0.8 * s, 0.44);
  // 机身
  r.obox(x, y, 0.32 * s, 2.2 * s, 0.95 * s, 0.85 * s, a, skin,
    { outline: '#2E3626', outlineWidth: 1.1 });
  // 尾梁（有的被压弯、有的整根断掉）
  if (vi === 2) {
    r.obox(x - 1.2 * s, y + 0.5 * s, 0.16 * s, 1.1 * s, 0.3 * s, 0.3 * s, a + 0.7, '#5A664A',
      { outline: '#2E3626', outlineWidth: 0.9 });
  } else {
    r.obox(x - 1.35 * s, y + 0.1 * s, 0.3 * s, 1.4 * s, 0.3 * s, 0.3 * s, a, '#5A664A',
      { outline: '#2E3626', outlineWidth: 0.9 });
    // 尾桨
    if (vi !== 3) {
      const tp = r.worldToScreen(x - 2.05 * s, y + 0.1 * s, 0.44 * s);
      ctx.strokeStyle = '#3A3E34';
      ctx.lineWidth = 1.4 * z;
      for (let i = 0; i < 2; i++) {
        const ang = i * Math.PI * 0.5 + 0.4;
        ctx.beginPath();
        ctx.moveTo(tp.x, tp.y);
        ctx.lineTo(tp.x + Math.cos(ang) * 7 * z, tp.y + Math.sin(ang) * 3 * z);
        ctx.stroke();
      }
    }
  }
  // 折断的主旋翼横在地上（有的还剩两段）
  r.obox(x + 0.35 * s, y + 0.72 * s, 0.05, 3.2 * s, 0.16 * s, 0.05, a + 0.5, '#3A3E34',
    { shadowAO: false, rim: false });
  if (vi >= 2) {
    r.obox(x + 1.35 * s, y - 0.5 * s, 0.05, 1.6 * s, 0.14 * s, 0.05, a - 0.7, '#3A3E34',
      { shadowAO: false, rim: false });
  }
  // 座舱玻璃（碎裂）
  const gp = r.worldToScreen(x + 0.7 * s, y - 0.35 * s, 0.75 * s);
  ctx.save();
  ctx.fillStyle = 'rgba(92,120,120,0.75)';
  ctx.strokeStyle = '#2E3630';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(gp.x, gp.y, 8 * z * s, 6 * z * s, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(230,240,240,0.55)';
  ctx.beginPath();
  ctx.moveTo(gp.x - 4 * z, gp.y - 3 * z);
  ctx.lineTo(gp.x + 2 * z, gp.y + 1 * z);
  ctx.lineTo(gp.x - 1 * z, gp.y + 4 * z);
  if (vi === 1 || vi === 3) {
    ctx.moveTo(gp.x + 4 * z, gp.y - 4 * z);
    ctx.lineTo(gp.x - 1 * z, gp.y - 1 * z);
  }
  ctx.stroke();
  // 起落橇（断了一侧的那台只剩单边）
  ctx.strokeStyle = '#3E4438';
  ctx.lineWidth = 1.8 * z;
  ctx.beginPath();
  ctx.moveTo(gp.x - 18 * z * s, gp.y + 12 * z * s);
  ctx.lineTo(gp.x + 6 * z * s, gp.y + 12 * z * s);
  if (vi !== 3) {
    ctx.moveTo(gp.x - 16 * z * s, gp.y + 4 * z * s);
    ctx.lineTo(gp.x - 16 * z * s, gp.y + 12 * z * s);
  }
  ctx.stroke();
  // 侧舱门（有的开着、有的整个掉在地上）
  if (vi === 1 || vi === 3) {
    const dp = r.worldToScreen(x - 0.55 * s, y + 0.62 * s, 0.06);
    ctx.fillStyle = skin;
    ctx.strokeStyle = '#2E3626';
    ctx.lineWidth = 0.9;
    ctx.fillRect(dp.x - 7 * z * s, dp.y - 3 * z * s, 14 * z * s, 5 * z * s);
    ctx.strokeRect(dp.x - 7 * z * s, dp.y - 3 * z * s, 14 * z * s, 5 * z * s);
  } else {
    const dp = r.worldToScreen(x - 0.3 * s, y + 0.44 * s, 0.55 * s);
    ctx.fillStyle = 'rgba(24,26,22,0.75)';
    ctx.fillRect(dp.x - 5 * z * s, dp.y - 6 * z * s, 10 * z * s, 12 * z * s);
  }
  // 弹孔与焦痕
  ctx.fillStyle = 'rgba(22,20,16,0.6)';
  for (let i = 0; i < 2 + vi; i++) {
    ctx.beginPath();
    ctx.arc(gp.x - 12 * z * s + i * 5 * z * s, gp.y + 7 * z * s + (i % 2) * 3 * z * s, 1.6 * z * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(40,36,30,0.4)';
  ctx.beginPath();
  ctx.ellipse(gp.x - 6 * z * s, gp.y - 9 * z * s, 9 * z * s, 4 * z * s, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return true;
}

module.exports = {
  oilShale, aquifer, ammoBox, chemicalBarrel, seedPack,
  tankerTruck, armoredCar, helicopterWreck
};
