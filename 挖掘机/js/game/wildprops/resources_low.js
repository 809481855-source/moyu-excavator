// ============================================================
// 低难度资源节点：仙人掌 / 沙棘 / 废铁 / 医疗箱 / 电池 / 布料 /
// 电子元件 / 净水片 / 罐头
// ============================================================
const { UI } = require('../../ui/uiTheme.js');
const { ground, rrect, tired, propVariant, viOf } = require('./shared.js');

function cactusFruit(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  const vi = viOf(p);
  ground(r, x, y, 0.45 * s, 0.28 * s, 0.36);
  ctx.save();
  ctx.globalAlpha = a;
  const c = r.worldToScreen(x, y, 0);
  const th = (32 + vi * 5) * z * s;
  ctx.fillStyle = vi === 3 ? '#55804A' : '#5E8A4E';
  ctx.strokeStyle = '#3E6234';
  ctx.lineWidth = 1.2;
  // 主干
  rrect(ctx, c.x - 6 * z * s, c.y - th, 12 * z * s, th, 6 * z * s);
  ctx.fill(); ctx.stroke();
  // 纵向棱线
  ctx.strokeStyle = 'rgba(52,88,46,0.5)';
  ctx.lineWidth = 0.9;
  for (const dx of [-2.6, 0, 2.6]) {
    ctx.beginPath();
    ctx.moveTo(c.x + dx * z * s, c.y - th + 5 * z * s);
    ctx.lineTo(c.x + dx * z * s, c.y - 4 * z * s);
    ctx.stroke();
  }
  // 硬刺
  ctx.strokeStyle = 'rgba(226,218,188,0.65)';
  ctx.lineWidth = 0.8;
  for (let i = 1; i <= 4; i++) {
    const sy = c.y - th * (i / 5);
    ctx.beginPath();
    ctx.moveTo(c.x - 6 * z * s, sy); ctx.lineTo(c.x - 9 * z * s, sy - 1.5 * z);
    ctx.moveTo(c.x + 6 * z * s, sy); ctx.lineTo(c.x + 9 * z * s, sy - 1.5 * z);
    ctx.stroke();
  }
  // 两侧枝
  for (const d of [-1, 1]) {
    const bx = c.x + d * 8 * z * s;
    const by = c.y - th * 0.58;
    ctx.fillStyle = vi === 3 ? '#55804A' : '#5E8A4E';
    rrect(ctx, bx - 4 * z * s, by - 6 * z * s, 8 * z * s, 16 * z * s, 4 * z * s);
    ctx.fill(); ctx.stroke();
  }
  // 个别植株多长出一节侧枝
  if (vi >= 2) {
    const d = vi === 3 ? -1 : 1;
    const bx = c.x + d * 12 * z * s, by = c.y - th * 0.86;
    ctx.fillStyle = '#5E8A4E';
    rrect(ctx, bx - 3.4 * z * s, by - 4 * z * s, 6.8 * z * s, 12 * z * s, 3.4 * z * s);
    ctx.fill(); ctx.stroke();
  }
  // 果实（颗数与位置按个体）
  if (p.ready !== false) {
    const fn = 2 + (vi % 3);
    ctx.fillStyle = '#D8543E';
    for (let i = 0; i < fn; i++) {
      const ang = -1.3 + i * 0.8;
      ctx.beginPath();
      ctx.arc(c.x + Math.cos(ang) * 7 * z * s, c.y - th + 5 * z * s + Math.sin(ang) * 3 * z * s,
        2.6 * z * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(240,200,120,0.8)';
    for (let i = 0; i < fn; i++) {
      const ang = -1.3 + i * 0.8;
      ctx.beginPath();
      ctx.arc(c.x + Math.cos(ang) * 7 * z * s - 0.8 * z, c.y - th + 5 * z * s + Math.sin(ang) * 3 * z * s - 0.8 * z,
        0.9 * z * s, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // 采过的植株：只剩干花萼
    ctx.fillStyle = 'rgba(150,132,96,0.7)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(c.x + (i - 1) * 6 * z * s, c.y - th + 4 * z * s, 1.6 * z * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 根部堆沙与落石
  if (vi === 3) {
    const gp = r.worldToScreen(x + 0.18 * s, y + 0.12 * s, 0.04);
    ctx.fillStyle = 'rgba(196,168,120,0.55)';
    ctx.beginPath();
    ctx.ellipse(gp.x, gp.y, 9 * z * s, 3.6 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(120,110,96,0.75)';
    ctx.beginPath();
    ctx.ellipse(gp.x - 6 * z * s, gp.y - 1 * z, 2 * z, 1.4 * z, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return true;
}

// 沙棘丛
function seaberry(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  const vi = viOf(p);
  ground(r, x, y, 0.42 * s, 0.24 * s, 0.34);
  const c = r.worldToScreen(x, y, 0.16 * s);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = vi === 2 ? '#6E7448' : '#7A7E52';
  ctx.strokeStyle = '#565A38';
  ctx.lineWidth = 1;
  // 叶簇数量与张开角度按个体
  const leaves = 4 + (vi % 3);
  for (let i = 0; i < leaves; i++) {
    const ang = -Math.PI / 2 + (i - (leaves - 1) / 2) * 0.38;
    ctx.beginPath();
    ctx.ellipse(c.x + Math.cos(ang) * 7 * z * s, c.y + Math.sin(ang) * (7 + vi) * z * s,
      (5.4 + (i % 2) * 1.2) * z * s, 4 * z * s, ang, 0, Math.PI * 2);
    ctx.fill();
  }
  // 探出的枯枝
  ctx.strokeStyle = 'rgba(110,88,58,0.7)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 2 + (vi % 2); i++) {
    const ang = -1.9 + i * 0.85 + p.rot * 0.2;
    ctx.beginPath();
    ctx.moveTo(c.x, c.y + 3 * z * s);
    ctx.lineTo(c.x + Math.cos(ang) * 11 * z * s, c.y + Math.sin(ang) * 6 * z * s - 4 * z * s);
    ctx.stroke();
  }
  // 浆果（成熟的几串位置与数量都不同）
  if (p.ready !== false) {
    ctx.fillStyle = '#E09A3E';
    const bn = 4 + (vi % 3);
    for (let i = 0; i < bn; i++) {
      const ang = i * 1.1 + p.rot;
      ctx.beginPath();
      ctx.arc(c.x + Math.cos(ang) * (6 + (i % 2) * 2) * z * s, c.y + Math.sin(ang) * 6 * z * s, 1.8 * z * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(246,214,150,0.7)';
    for (let i = 0; i < 2; i++) {
      const ang = i * 2.2 + p.rot;
      ctx.beginPath();
      ctx.arc(c.x + Math.cos(ang) * 6 * z * s - 0.6 * z, c.y + Math.sin(ang) * 6 * z * s - 0.6 * z, 0.7 * z * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 地上掉落的浆果与干枝
  if (vi === 1 || vi === 3) {
    const gp = r.worldToScreen(x + 0.24 * s, y + 0.18 * s, 0.04);
    ctx.fillStyle = 'rgba(196,132,60,0.7)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(gp.x + (i - 1) * 3 * z, gp.y + (i % 2) * 2 * z, 1.1 * z, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(120,96,62,0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gp.x - 6 * z, gp.y + 2 * z);
    ctx.lineTo(gp.x + 5 * z, gp.y - 1 * z);
    ctx.stroke();
  }
  ctx.restore();
  return true;
}

// 废铁堆
function scrapPile(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  const vi = viOf(p);
  ground(r, x, y, 0.7 * s, 0.4 * s, 0.4);
  ctx.save();
  ctx.globalAlpha = a;
  // 几块交叠的铁板：数量、角度、锈色按个体
  const tints = [['#7A6A5A', '#8A7664', '#6A5A4C'],
    ['#6E6258', '#7E6A54', '#5E5348'],
    ['#8A7058', '#7A5E48', '#68503C'],
    ['#706A60', '#827666', '#615A50']][vi];
  const plates = [
    [-0.2, 0.05, 0.7, 0.12, tints[0]],
    [0.15, -0.08, 0.55, 0.3, tints[1]],
    [-0.02, 0.12, 0.4, 0.2, tints[2]]
  ];
  if (vi >= 2) plates.push([0.3, 0.16, 0.34, 0.06, tints[1]]);
  for (const q of plates) {
    const c = r.worldToScreen(x + q[0] * s, y + q[1] * s, q[3] * s);
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(q[0] * 1.5 + p.rot * 0.2 + vi * 0.08);
    ctx.fillStyle = q[4];
    ctx.strokeStyle = '#4A3E32';
    ctx.lineWidth = 1;
    ctx.fillRect(-q[2] * 18 * z * s, -3 * z, q[2] * 36 * z * s, 7 * z);
    ctx.strokeRect(-q[2] * 18 * z * s, -3 * z, q[2] * 36 * z * s, 7 * z);
    // 板上的锈斑
    ctx.fillStyle = 'rgba(160,92,48,0.35)';
    ctx.beginPath();
    ctx.ellipse(-q[2] * 6 * z * s, 0, q[2] * 7 * z * s, 2.4 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // 断管（长度与朝向按个体）
  ctx.strokeStyle = vi === 2 ? '#9E7A5A' : '#8E7A62';
  ctx.lineWidth = 2.4 * z;
  ctx.beginPath();
  ctx.moveTo(x - 0.5 * s, y + 0.32 * s);
  ctx.lineTo(x + (0.2 + vi * 0.09) * s, y + (0.2 - vi * 0.04) * s);
  ctx.stroke();
  // 管口法兰
  ctx.fillStyle = '#6E6258';
  ctx.beginPath();
  ctx.ellipse(x - 0.5 * s + (0.2 + vi * 0.09) * s, y + 0.32 * s + (0.2 - vi * 0.04) * s - 0.12 * s, 2.4 * z, 1.4 * z, 0, 0, Math.PI * 2);
  ctx.fill();
  // 半埋的齿轮
  if (vi >= 2) {
    const gp = r.worldToScreen(x - 0.42 * s, y - 0.1 * s, 0.1 * s);
    ctx.fillStyle = '#6E665C';
    ctx.beginPath();
    ctx.arc(gp.x, gp.y, 5 * z, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(40,36,30,0.8)';
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      ctx.fillRect(gp.x + Math.cos(ang) * 5.4 * z - 0.7 * z, gp.y + Math.sin(ang) * 5.4 * z - 0.7 * z, 1.4 * z, 1.4 * z);
    }
    ctx.fillStyle = 'rgba(150,146,138,0.7)';
    ctx.beginPath();
    ctx.arc(gp.x, gp.y, 1.6 * z, 0, Math.PI * 2);
    ctx.fill();
  }
  // 散落的螺栓与螺母
  if (vi === 0 || vi === 3) {
    for (let i = 0; i < 3; i++) {
      const bp = r.worldToScreen(x + (0.2 + i * 0.16) * s, y + 0.3 * s + (i % 2) * 0.08 * s, 0.04);
      ctx.fillStyle = 'rgba(120,116,108,0.85)';
      ctx.fillRect(bp.x - 1 * z, bp.y - 1 * z, 2 * z, 2 * z);
    }
  }
  ctx.restore();
  return true;
}

// 医疗箱
function medbox(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  const vi = viOf(p);
  const body = ['#DCD6C6', '#D2D8CE', '#E0D6C2', '#CFCAB8'][vi];
  ground(r, x, y, 0.34 * s, 0.2 * s, 0.35);
  r.box(x, y, 0, 0.6 * s, 0.42 * s, 0.34 * s, body, { outline: '#8E8674', outlineWidth: 1 });
  // 箱盖：闭合的那只压着一条胶带，掀开的那只斜靠在箱边
  if (vi >= 2) {
    r.box(x + 0.34 * s, y + 0.05 * s, 0, 0.1 * s, 0.4 * s, 0.3 * s, body,
      { outline: '#8E8674', outlineWidth: 0.9, shadowAO: false });
  } else {
    const tp = r.worldToScreen(x, y, 0.34 * s);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(196,186,164,0.9)';
    ctx.fillRect(tp.x - 13 * z * s, tp.y - 3 * z * s, 26 * z * s, 4 * z * s);
    ctx.restore();
    r.box(x, y, 0.34 * s, 0.06 * s, 0.42 * s, 0.02 * s, '#B8AE92', { shadowAO: false, rim: false });
  }
  const c = r.worldToScreen(x, y, 0.35 * s);
  ctx.save();
  ctx.globalAlpha = a;
  // 红十字 / 绿十字（军用医疗箱）
  ctx.fillStyle = vi === 3 ? '#3E7A4E' : '#C6402E';
  ctx.fillRect(c.x - 2.2 * z * s, c.y - 7 * z * s, 4.4 * z * s, 14 * z * s);
  ctx.fillRect(c.x - 7 * z * s, c.y - 2.2 * z * s, 14 * z * s, 4.4 * z * s);
  // 标签与封条
  ctx.fillStyle = 'rgba(70,64,52,0.55)';
  ctx.fillRect(c.x - 6 * z * s, c.y + 8 * z * s, 12 * z * s, 2 * z);
  if (vi === 1) {
    ctx.strokeStyle = 'rgba(200,190,160,0.8)';
    ctx.lineWidth = 1.2 * z;
    ctx.beginPath();
    ctx.moveTo(c.x - 9 * z * s, c.y - 11 * z * s);
    ctx.lineTo(c.x + 9 * z * s, c.y - 9 * z * s);
    ctx.stroke();
  }
  ctx.restore();
  // 掉出来的绷带卷与药瓶
  if (vi === 1 || vi === 3) {
    for (let i = 0; i < 2; i++) {
      const bp = r.worldToScreen(x + (0.34 + i * 0.14) * s, y + 0.3 * s, 0.05);
      ctx.fillStyle = i ? '#E2DCCC' : '#D6CEBA';
      ctx.beginPath();
      ctx.ellipse(bp.x, bp.y, 3 * z * s, 1.8 * z * s, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    const vp = r.worldToScreen(x - 0.36 * s, y + 0.28 * s, 0.07);
    ctx.fillStyle = '#C8CEDA';
    ctx.fillRect(vp.x - 1.4 * z, vp.y - 3 * z, 2.8 * z, 4 * z);
    ctx.fillStyle = '#C6402E';
    ctx.fillRect(vp.x - 1.4 * z, vp.y - 1.6 * z, 2.8 * z, 1.2 * z);
  }
  return true;
}

// 汽车电池组
function batteryPack(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  const vi = viOf(p);
  const shell = ['#3C4148', '#36423A', '#4A4A44', '#2E3A44'][vi];
  ground(r, x, y, 0.36 * s, 0.22 * s, 0.36);
  const boxes = vi >= 2
    ? [[-0.16, 0.02], [0.18, 0.1]]
    : [[0, 0]];
  for (let i = 0; i < boxes.length; i++) {
    const bx = x + boxes[i][0] * s, by = y + boxes[i][1] * s;
    r.box(bx, by, 0, (vi >= 2 ? 0.4 : 0.52) * s, 0.34 * s, 0.4 * s, shell,
      { outline: '#22262A', outlineWidth: 1 });
    const c = r.worldToScreen(bx, by, 0.4 * s);
    ctx.save();
    ctx.globalAlpha = a;
    // 正负极桩头
    ctx.fillStyle = i % 2 ? '#B8A048' : '#C9A63E';
    ctx.fillRect(c.x - 4 * z * s, c.y - 2 * z, 5 * z * s, 3 * z);
    ctx.fillStyle = '#9A9A96';
    ctx.fillRect(c.x + 2 * z * s, c.y - 2 * z, 5 * z * s, 3 * z);
    // 铭牌
    ctx.fillStyle = 'rgba(216,210,196,0.85)';
    ctx.fillRect(c.x - 3 * z, c.y + 1 * z, 6 * z, 4 * z);
    ctx.restore();
  }
  // 搭铁电缆（有的还挂在桩头上）
  if (vi === 0 || vi === 3) {
    const c = r.worldToScreen(x, y, 0.42 * s);
    ctx.strokeStyle = 'rgba(40,36,32,0.8)';
    ctx.lineWidth = 1.4 * z;
    ctx.beginPath();
    ctx.moveTo(c.x + 4 * z * s, c.y - 1 * z);
    ctx.quadraticCurveTo(c.x + 16 * z * s, c.y + 4 * z * s, c.x + 22 * z * s, c.y + 12 * z * s);
    ctx.stroke();
    ctx.fillStyle = '#A8442E';
    ctx.fillRect(c.x + 2 * z * s, c.y - 3 * z, 3 * z, 4 * z);
  }
  // 漏出的电解液
  if (vi === 2) {
    const sp = r.worldToScreen(x + 0.3 * s, y + 0.26 * s, 0.04);
    ctx.fillStyle = 'rgba(120,130,104,0.35)';
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, 7 * z * s, 3 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return true;
}

// 布料卷
function clothRoll(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  const vi = viOf(p);
  ground(r, x, y, 0.4 * s, 0.24 * s, 0.34);
  const cols = [
    ['#8E6A4E', '#6E7A5E', '#9E8A6A'],
    ['#7E6A4E', '#8E7A5E', '#A08C6E', '#5E6A52'],
    ['#9A7A58', '#6E6E5A'],
    ['#8A7458', '#7A6A4E', '#9E8E6E', '#6A5A44']
  ][vi];
  for (let i = 0; i < cols.length; i++) {
    const c = r.worldToScreen(x + (i - (cols.length - 1) / 2) * 0.19 * s, y + (i % 2) * 0.12 * s, 0.14 * s);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(c.x, c.y);
    ctx.rotate(0.12 + i * 0.05);
    ctx.fillStyle = cols[i];
    ctx.strokeStyle = 'rgba(50,40,30,0.7)';
    ctx.lineWidth = 1;
    if (vi === 2 && i === 0) {
      // 立着放的一卷
      rrect(ctx, -4.5 * z * s, -12 * z * s, 9 * z * s, 22 * z * s, 4.2 * z * s);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(230,220,200,0.35)';
      ctx.beginPath();
      ctx.ellipse(0.5 * z, -12 * z * s, 4 * z * s, 2 * z * s, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      rrect(ctx, -9 * z * s, -5 * z * s, 18 * z * s, 10 * z * s, 5 * z * s);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(230,220,200,0.35)';
      ctx.beginPath();
      ctx.arc(-4 * z * s, 0, 2.2 * z * s, 0, Math.PI * 2);
      ctx.fill();
      // 松开的布头
      if (i % 2 === 0) {
        ctx.strokeStyle = 'rgba(60,50,38,0.55)';
        ctx.beginPath();
        ctx.moveTo(8 * z * s, 2 * z * s);
        ctx.quadraticCurveTo(13 * z * s, 4 * z * s, 15 * z * s, 1 * z * s);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  // 撕下来的碎布片
  if (vi === 1 || vi === 3) {
    const bp = r.worldToScreen(x - 0.38 * s, y + 0.3 * s, 0.04);
    ctx.fillStyle = 'rgba(180,164,132,0.6)';
    ctx.beginPath();
    ctx.moveTo(bp.x - 3 * z, bp.y);
    ctx.lineTo(bp.x + 2 * z, bp.y - 2 * z);
    ctx.lineTo(bp.x + 3 * z, bp.y + 2 * z);
    ctx.closePath();
    ctx.fill();
  }
  return true;
}

// 电子元件箱
function electronics(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  const vi = viOf(p);
  const caseC = ['#8A7A5E', '#7E8272', '#94846A', '#78766A'][vi];
  ground(r, x, y, 0.42 * s, 0.24 * s, 0.36);
  r.box(x, y, 0, 0.62 * s, 0.44 * s, 0.3 * s, caseC, { outline: '#5A4E3A', outlineWidth: 1 });
  // 露出的电路板：有的掀开箱盖、有的摞了两块
  const boards = vi === 2 ? 2 : 1;
  for (let b = 0; b < boards; b++) {
    const c = r.worldToScreen(x + b * 0.12 * s, y - 0.02 * s - b * 0.1 * s, (0.36 + b * 0.05) * s);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(c.x, c.y);
    ctx.rotate(-0.1 + b * 0.12 + vi * 0.03);
    ctx.fillStyle = vi === 3 ? '#2E5E6A' : '#2E6A4E';
    ctx.strokeStyle = '#1E4834';
    ctx.lineWidth = 1;
    ctx.fillRect(-10 * z * s, -5 * z * s, 20 * z * s, 10 * z * s);
    ctx.strokeRect(-10 * z * s, -5 * z * s, 20 * z * s, 10 * z * s);
    // 芯片与排针
    ctx.fillStyle = '#C9A63E';
    for (let i = 0; i < 4; i++) ctx.fillRect(-7 * z * s + i * 4 * z * s, -2 * z, 2 * z, 3 * z);
    ctx.fillStyle = '#2A2E30';
    ctx.fillRect(-7 * z * s, 2 * z, 6 * z * s, 2 * z * s);
    // 板边排线
    ctx.strokeStyle = 'rgba(180,180,170,0.6)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(10 * z * s, -2 * z * s);
    ctx.lineTo(14 * z * s, -1 * z * s);
    ctx.stroke();
    ctx.restore();
  }
  // 掀开的箱盖
  if (vi >= 2) {
    const lp = r.worldToScreen(x - 0.34 * s, y + 0.06 * s, 0.02);
    ctx.fillStyle = caseC;
    ctx.strokeStyle = '#5A4E3A';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(lp.x, lp.y);
    ctx.lineTo(lp.x + 7 * z * s, lp.y - 4 * z * s);
    ctx.lineTo(lp.x + 8 * z * s, lp.y + 8 * z * s);
    ctx.lineTo(lp.x + 1 * z * s, lp.y + 11 * z * s);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  }
  // 散落的螺丝与电阻
  for (let i = 0; i < 3; i++) {
    const sp = r.worldToScreen(x + (0.24 + i * 0.14) * s, y + 0.3 * s + (i % 2) * 0.08 * s, 0.04);
    ctx.fillStyle = i === 1 ? '#B87A48' : 'rgba(140,136,128,0.85)';
    ctx.fillRect(sp.x - 1.4 * z, sp.y - 1 * z, 2.8 * z, 2 * z);
  }
  return true;
}

// 净水片
function waterTablets(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  const vi = viOf(p);
  ground(r, x, y, 0.26 * s, 0.16 * s, 0.3);
  const bottles = vi >= 2 ? 2 : 1;
  for (let b = 0; b < bottles; b++) {
    const c = r.worldToScreen(x + b * 0.16 * s, y + b * 0.08 * s, 0.16 * s);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(c.x, c.y);
    ctx.rotate(b ? 0.16 : -0.06);
    ctx.fillStyle = vi === 3 ? '#CFD6D2' : '#D8DCE0';
    ctx.strokeStyle = '#7E868C';
    ctx.lineWidth = 1;
    rrect(ctx, -5 * z * s, -8 * z * s, 10 * z * s, 16 * z * s, 2 * z * s);
    ctx.fill(); ctx.stroke();
    // 标签（蓝/红/绿三种）
    ctx.fillStyle = ['#3E86C0', '#C04A3A', '#3E9A6E'][vi % 3];
    ctx.fillRect(-5 * z * s, -2 * z * s, 10 * z * s, 7 * z * s);
    // 瓶盖
    ctx.fillStyle = '#B8BEC2';
    ctx.fillRect(-2.6 * z * s, -9.6 * z * s, 5.2 * z * s, 2 * z * s);
    ctx.restore();
  }
  // 倒出来的药片
  if (vi === 1 || vi === 3) {
    const c = r.worldToScreen(x - 0.18 * s, y + 0.24 * s, 0.05);
    ctx.fillStyle = '#E8ECEC';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(c.x + (i - 1) * 2.6 * z, c.y + (i % 2) * 2 * z, 1.3 * z, 0.8 * z, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return true;
}

// 罐头堆
function cans(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  const vi = viOf(p);
  ground(r, x, y, 0.3 * s, 0.18 * s, 0.3);
  ctx.save();
  ctx.globalAlpha = a;
  // 码放方式按个体：平排 / 两层 / 散成一圈
  const layouts = [
    [[-0.44, 0.1], [0, 0.1], [0.44, 0.1], [-0.22, -0.04], [0.22, -0.04]],
    [[-0.3, 0.12], [0.1, 0.12], [-0.1, -0.02], [0.3, -0.02], [-0.1, 0.12]],
    [[-0.36, 0.06], [0, 0.14], [0.36, 0.06], [0, -0.06]],
    [[-0.5, 0.14], [-0.16, 0.06], [0.18, 0.14], [0.5, 0.06], [0.02, -0.02]]
  ];
  const stack = layouts[vi];
  const label = ['#C88A5E', '#B8A46A', '#C86A4E', '#A8A46A'][vi];
  for (let i = 0; i < stack.length; i++) {
    const c = r.worldToScreen(x + stack[i][0] * s, y + stack[i][1] * s, 0.08 + (i > 2 && vi === 1 ? 0.1 : 0));
    ctx.fillStyle = i % 2 ? '#B8A46A' : label;
    ctx.strokeStyle = '#6E5A3A';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 4.4 * z * s, 5.4 * z * s, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    // 罐身标签环
    ctx.fillStyle = 'rgba(240,232,210,0.55)';
    ctx.fillRect(c.x - 4.4 * z * s, c.y - 1 * z, 8.8 * z * s, 2 * z);
    if (vi === 3) {
      ctx.fillStyle = 'rgba(120,80,50,0.5)';
      ctx.fillRect(c.x - 1.2 * z, c.y - 5 * z * s, 2.4 * z, 10 * z * s);
    }
  }
  // 倒在地上的一罐
  if (vi === 0 || vi === 2) {
    const c = r.worldToScreen(x + 0.5 * s, y + 0.3 * s, 0.06);
    ctx.fillStyle = label;
    ctx.strokeStyle = '#6E5A3A';
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 5.2 * z * s, 2.6 * z * s, 0.5, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  ctx.restore();
  return true;
}

module.exports = {
  cactusFruit, seaberry, scrapPile, medbox, batteryPack, clothRoll,
  electronics, waterTablets, cans
};
