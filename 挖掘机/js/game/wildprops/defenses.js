// ============================================================
// 营地防御堆垛（沙袋墙 / 杂物堆 / 木箱 / 轮胎 / 油桶 / 车壳）
// 纯装饰，不参与碰撞与采集
// ============================================================
const { ground, rrect, tired, propVariant, viOf } = require('./shared.js');

// ============================================================
// 营地防御堆垛：沿铁丝网内外侧堆放，纯装饰（不参与碰撞与采集）
// 绘制尽量少开路径：大面积用一整块箱体 + 缝线表现单个沙袋
// ============================================================
// 防御堆垛规格：固定尺寸（便于烘焙精灵复用）+ 包围盒（世界单位）
const DEF_PILES = {
  sandbagWall: { s: 0.98, sh: [1.05, 0.52], ext: [1.5, 1.0, 0.9] },
  junkPile: { s: 0.85, sh: [0.95, 0.48], ext: [1.3, 0.95, 0.75] },
  crateStack: { s: 0.85, sh: [0.82, 0.42], ext: [1.1, 0.9, 0.8] },
  tireStack: { s: 0.82, sh: [0.5, 0.28], ext: [0.95, 0.85, 0.8] },
  barrelCluster: { s: 0.86, sh: [0.62, 0.34], ext: [1.0, 0.9, 0.9] },
  carHull: { s: 0.92, sh: [0.95, 0.5], ext: [1.55, 1.1, 0.75] },
  // 外围第二道防线与栅栏挂件
  razorWire: { s: 1.0, sh: [1.1, 0.45], ext: [1.4, 0.6, 0.6] },
  hedgehog: { s: 1.0, sh: [0.8, 0.8], ext: [1.0, 1.0, 1.15] },
  jerseyBarrier: { s: 1.0, sh: [1.0, 0.45], ext: [1.15, 0.65, 0.8] },
  woodBarricade: { s: 1.0, sh: [0.95, 0.5], ext: [1.1, 0.75, 1.15] },
  fenceSign: { s: 1.0, sh: [0.22, 0.14], ext: [0.7, 0.4, 1.35] },
  fencePatch: { s: 1.0, sh: [0.2, 0.12], ext: [0.7, 0.4, 1.3] }
};

// 堆垛是静态几何：按「种类 + 朝向」烘焙成精灵，每帧只贴一次图
function defenseSprite(r, p, def) {
  if (!r.worldSprite) return null;
  const s = def.s;
  const q = ((Math.round(p.rot / (Math.PI / 2)) % 4) + 4) % 4;
  // 相机清零后投影包围盒角点（与 fenceSprite 同样的做法）
  const sx = r.camX, sy = r.camY, sw = r.width, sh = r.height;
  r.camX = 0; r.camY = 0; r.width = 0; r.height = 0;
  const ex = def.ext[0] * s, ey = def.ext[1] * s, eh = def.ext[2] * s;
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (let i = 0; i < 4; i++) {
    const dx = (i & 1) ? ex : -ex;
    const dy = (i & 2) ? ey : -ey;
    const a = r.worldToScreen(p.x + dx, p.y + dy, 0);
    const b = r.worldToScreen(p.x + dx, p.y + dy, eh);
    if (a.x < minX) minX = a.x; if (a.x > maxX) maxX = a.x;
    if (b.x < minX) minX = b.x; if (b.x > maxX) maxX = b.x;
    if (a.y < minY) minY = a.y; if (a.y > maxY) maxY = a.y;
    if (b.y < minY) minY = b.y; if (b.y > maxY) maxY = b.y;
  }
  r.camX = sx; r.camY = sy; r.width = sw; r.height = sh;
  minX -= 6; maxX += 6; minY -= 6; maxY += 10;
  const bx = minX, by = minY, bw = maxX - minX, bh = maxY - minY;
  const key = 'def|' + p.kind + '|' + q + '|' + propVariant(p);
  const proxy = { x: p.x, y: p.y, kind: p.kind, s: s, rot: p.rot, ang: 0, vi: propVariant(p) };
  const spr = r.worldSprite(key, bx, by, bw, bh, 4, (rr) => DRAWERS[p.kind](rr, proxy));
  if (!spr) return null;
  return { canvas: spr.canvas, w: spr.w, h: spr.h, bx: bx, by: by };
}

// 扁平等距箱体：顶面 + 两个受光侧面，纯色多边形，不用渐变（营地内堆垛数量多，省开销）
function isoBox(r, x, y, z0, a, hx, hy, h, cTop, cA, cB) {
  const ca = Math.cos(a), sa = Math.sin(a);
  const P = (u, v, dz) => r.worldToScreen(x + ca * u - sa * v, y + sa * u + ca * v, z0 + dz);
  const t0 = P(-hx, -hy, h), t1 = P(hx, -hy, h), t2 = P(hx, hy, h), t3 = P(-hx, hy, h);
  const b0 = P(-hx, -hy, 0), b1 = P(hx, -hy, 0), b2 = P(hx, hy, 0), b3 = P(-hx, hy, 0);
  r.poly([t0, t1, t2, t3], cTop);
  // 朝向屏幕下方的两个侧面才可见
  if (ca + sa > 0) r.poly([t0, t1, b1, b0], cA);
  else r.poly([t2, t3, b3, b2], cA);
  if (-sa + ca > 0) r.poly([t1, t2, b2, b1], cB);
  else r.poly([t3, t0, b0, b3], cB);
}

// 沙袋墙（沿栅栏方向的长条堆叠；每段的层数、顶部配件不同）
function sandbagWall(r, p) {
  const { ctx } = r;
  const x = p.x, y = p.y, s = p.s, a = p.rot;
  const ca = Math.cos(a), sa = Math.sin(a);
  const vi = viOf(p);
  const h = 0.23 * s;
  isoBox(r, x, y, 0.02, a, 0.9 * s, 0.25 * s, h, '#CDBA92', '#B39A6E', '#9C855E');
  // 上层交错退后
  const z1 = h + 0.02;
  isoBox(r, x - ca * 0.1 * s, y - sa * 0.1 * s, z1, a, 0.66 * s, 0.22 * s, h * 0.85,
    '#D6C49C', '#BFA77A', '#A78F66');
  let zt = z1 + h * 0.85;
  // 有的堆到三层
  if (vi >= 2) {
    isoBox(r, x - ca * 0.22 * s, y - sa * 0.22 * s, zt, a, 0.34 * s, 0.2 * s, h * 0.8,
      '#DCCCA6', '#C4AD80', '#AC946C');
    zt += h * 0.8;
  }
  // 袋缝（顶面几道）
  ctx.strokeStyle = 'rgba(94,76,52,0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = -2; i <= 2; i++) {
    const u = i * 0.34 * s;
    const p1 = r.worldToScreen(x + ca * u - sa * 0.21 * s, y + sa * u + ca * 0.21 * s, zt);
    const p2 = r.worldToScreen(x + ca * u + sa * 0.21 * s, y + sa * u - ca * 0.21 * s, zt);
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
  }
  ctx.stroke();
  // 正面袋缝（竖线，读作一层层码放的沙袋）
  const vy = (-sa + ca > 0) ? 1 : -1;
  ctx.strokeStyle = 'rgba(94,76,52,0.3)';
  ctx.beginPath();
  for (let i = -2; i <= 2; i++) {
    const u = i * 0.34 * s;
    const q1 = r.worldToScreen(x + ca * u - sa * (vy * 0.245 * s), y + sa * u + ca * (vy * 0.245 * s), 0.03);
    const q2 = r.worldToScreen(x + ca * u - sa * (vy * 0.245 * s), y + sa * u + ca * (vy * 0.245 * s), zt);
    ctx.moveTo(q1.x, q1.y);
    ctx.lineTo(q2.x, q2.y);
  }
  ctx.stroke();
  // 顶部配件：弹药箱 / 沙袋破口 / 铁丝网卷 / 木牌
  if (vi === 1) {
    r.wline(x, y, zt + 0.02, [-0.55, 0, 0], [0.55, 0, 0], 'rgba(170,178,182,0.8)', 1.2);
    for (let i = -2; i <= 2; i++) {
      const c = r.worldToScreen(x + ca * i * 0.2 * s, y + sa * i * 0.2 * s, zt + 0.1);
      ctx.strokeStyle = 'rgba(186,194,198,0.7)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 3.2 * r.camZoom, 4.6 * r.camZoom, 0.3, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (vi === 3) {
    // 插在沙袋上的木牌
    r.wline(x, y, zt, [0.2, 0, 0], [0.2, 0, 0.7], '#8A6A44', 1.6);
    const sp = r.worldToScreen(x + ca * 0.2 * s, y + sa * 0.2 * s, zt + 0.62);
    ctx.save();
    ctx.fillStyle = '#C9B183';
    ctx.strokeStyle = '#7A6440';
    ctx.lineWidth = 1;
    ctx.fillRect(sp.x - 7 * r.camZoom, sp.y - 4 * r.camZoom, 14 * r.camZoom, 8 * r.camZoom);
    ctx.strokeRect(sp.x - 7 * r.camZoom, sp.y - 4 * r.camZoom, 14 * r.camZoom, 8 * r.camZoom);
    ctx.restore();
  } else if (sa > 0 && vi === 0) {
    isoBox(r, x + ca * 0.3 * s, y + sa * 0.3 * s, zt, a, 0.15 * s, 0.11 * s, 0.15 * s,
      '#8E8058', '#6E6242', '#5E5338');
  }
  return true;
}

// 盖着破防水布的杂物堆（布色、露出物、旁边配件各不相同）
function junkPile(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const vi = viOf(p);
  const cloth = [['#6F6A5C', '#4A463C'], ['#5E6A62', '#3E4844'], ['#8A7248', '#5E4A28'], ['#6A5E6E', '#443C4C']][vi];
  const c = r.worldToScreen(x, y, 0.02);
  const w = 32 * s * z, hh = 16 * s * z;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(vi % 2 ? 0.12 : -0.1);
  ctx.fillStyle = cloth[0];
  ctx.strokeStyle = cloth[1];
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-w, 0);
  ctx.quadraticCurveTo(-w * 0.92, -hh * 1.05, -w * 0.25, -hh * 1.25);
  ctx.quadraticCurveTo(w * 0.28, -hh * 1.45, w * 0.56, -hh * 0.58);
  ctx.quadraticCurveTo(w * 0.95, -hh * 0.32, w, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // 布面褶皱
  ctx.strokeStyle = 'rgba(38,36,30,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-w * 0.45, -hh * 0.18);
  ctx.quadraticCurveTo(-w * 0.1, -hh * 0.9, w * 0.2, -hh * 0.5);
  ctx.moveTo(w * 0.12, -hh * 0.12);
  ctx.quadraticCurveTo(w * 0.4, -hh * 0.55, w * 0.7, -hh * 0.2);
  ctx.stroke();
  // 露出来的东西：箱角 / 管口 / 轮毂
  if (vi === 1) {
    ctx.strokeStyle = '#7E7466';
    ctx.lineWidth = 3.4 * s * z;
    ctx.beginPath();
    ctx.moveTo(-w * 0.55, -hh * 0.16);
    ctx.lineTo(-w * 0.05, -hh * 0.34);
    ctx.stroke();
  } else if (vi === 3) {
    ctx.strokeStyle = '#3A362E';
    ctx.lineWidth = 4 * s * z;
    ctx.beginPath();
    ctx.arc(w * 0.42, -hh * 0.12, 4.2 * s * z, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#8A6A44';
    ctx.strokeStyle = '#57401F';
    ctx.fillRect(w * 0.18, -hh * 0.44, 10 * s * z, 8 * s * z);
    ctx.strokeRect(w * 0.18, -hh * 0.44, 10 * s * z, 8 * s * z);
  }
  // 捆布的铁丝
  ctx.strokeStyle = 'rgba(90,86,78,0.6)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-w * 0.5, -hh * 0.2);
  ctx.quadraticCurveTo(0, -hh * 1.0, w * 0.5, -hh * 0.2);
  ctx.stroke();
  ctx.restore();
  // 旁边靠着的轮胎 / 木箱（个体差异）
  if (vi % 2 === 0) r.tires(x - 0.36 * s, y + 0.16 * s, 0.02, 1);
  else r.crate(x - 0.42 * s, y + 0.2 * s, 0.02, 0.28 * s);
  return true;
}

// 木箱 / 木板堆（每处堆法不同）
function crateStack(r, p) {
  const { ctx } = r;
  const x = p.x, y = p.y, s = p.s, a = p.rot;
  const ca = Math.cos(a), sa = Math.sin(a);
  const vi = viOf(p);
  if (vi === 1) {
    // 品字形三箱
    isoBox(r, x - 0.26 * s, y + 0.04 * s, 0.02, a, 0.26 * s, 0.22 * s, 0.34 * s, '#C09562', '#A37A48', '#8A643C');
    isoBox(r, x + 0.28 * s, y - 0.02 * s, 0.02, a + 0.12, 0.26 * s, 0.22 * s, 0.34 * s, '#B08A58', '#916D40', '#7A5A34');
    isoBox(r, x + 0.01 * s, y + 0.02 * s, 0.36 * s, a + 0.06, 0.24 * s, 0.2 * s, 0.28 * s,
      '#C49A68', '#A78050', '#8C6840');
  } else if (vi === 2) {
    // 开盖的大箱 + 散落罐头
    isoBox(r, x, y, 0.02, a, 0.34 * s, 0.28 * s, 0.36 * s, '#B98F5C', '#9C7444', '#846038');
    isoBox(r, x - 0.3 * s, y - 0.12 * s, 0.4 * s, a + 0.5, 0.3 * s, 0.24 * s, 0.05 * s,
      '#D4B07C', '#B08A5C', '#94724A');
    for (let i = 0; i < 3; i++) {
      const c = r.worldToScreen(x + (0.34 + i * 0.1) * s, y + (0.18 - i * 0.12) * s, 0.1 * s);
      ctx.fillStyle = i % 2 ? '#9AA2A6' : '#C8B656';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 2.4 * r.camZoom * s, 3.2 * r.camZoom * s, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (vi === 3) {
    // 箱 + 盘起来的绳圈 + 酒筐
    isoBox(r, x - 0.18 * s, y + 0.06 * s, 0.02, a, 0.3 * s, 0.24 * s, 0.4 * s, '#C09562', '#A37A48', '#8A643C');
    const c = r.worldToScreen(x + 0.42 * s, y + 0.12 * s, 0.06 * s);
    ctx.strokeStyle = '#9A8A62';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.ellipse(c.x, c.y - i * 1.6, (9 - i * 2) * r.camZoom * s, (4.4 - i * 0.8) * r.camZoom * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    isoBox(r, x + 0.24 * s, y - 0.3 * s, 0.02, a + 0.35, 0.16 * s, 0.2 * s, 0.22 * s,
      '#6E7A52', '#58633C', '#48522E');
  } else {
    isoBox(r, x - 0.2 * s, y + 0.05 * s, 0.02, a, 0.3 * s, 0.24 * s, 0.4 * s,
      '#C09562', '#A37A48', '#8A643C');
    isoBox(r, x + 0.26 * s, y - 0.05 * s, 0.02, a + 0.5, 0.22 * s, 0.2 * s, 0.3 * s,
      '#B08A58', '#916D40', '#7A5A34');
    // 斜靠在箱上的木板
    const p1 = r.worldToScreen(x - ca * 0.1 * s, y - sa * 0.1 * s, 0.02);
    const p2 = r.worldToScreen(x + ca * 0.55 * s, y + sa * 0.55 * s, 0.66 * s);
    ctx.strokeStyle = '#A08050';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }
  return true;
}

// 废弃轮胎堆
function tireStack(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const vi = viOf(p);
  r.tires(x, y, 0.02, 1 + vi);
  // 斜靠的轮胎（方向按个体不同）
  const lean = vi % 2 ? -0.45 : 0.5;
  const c = r.worldToScreen(x + (vi % 2 ? 0.34 : -0.36) * s, y + 0.08 * s, 0.26 * s);
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(lean);
  ctx.strokeStyle = '#26231F';
  ctx.lineWidth = 4.2 * z * s;
  ctx.beginPath();
  ctx.ellipse(0, 0, 8 * z * s, 8 * z * s, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = vi === 2 ? '#6E6A5E' : '#4A4640';
  ctx.lineWidth = 1.4 * z * s;
  ctx.beginPath();
  ctx.ellipse(0, 0, 5 * z * s, 5 * z * s, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  if (vi === 3) {
    // 旁边滚落的半只轮胎 + 泥
    const c2 = r.worldToScreen(x + 0.5 * s, y + 0.34 * s, 0.06 * s);
    ctx.fillStyle = 'rgba(52,48,42,0.9)';
    ctx.beginPath();
    ctx.ellipse(c2.x, c2.y, 5 * z * s, 2.6 * z * s, 0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  return true;
}

// 油桶组（每处的桶数、颜色、倒地方式不同）
function barrelCluster(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const vi = viOf(p);
  const cols = [['#8C5A3C', '#6E7A5A'], ['#B8622E', '#5E7A86'], ['#7A6A46', '#8C5A3C'], ['#5E7A86', '#6E7A5A']];
  const c0 = cols[vi][0], c1 = cols[vi][1];
  r.barrel(x - 0.26 * s, y + 0.08 * s, 0.02, c0);
  r.barrel(x + 0.24 * s, y - 0.06 * s, 0.02, c1);
  if (vi >= 2) r.barrel(x - 0.02 * s, y - 0.3 * s, 0.02, vi === 3 ? '#B8622E' : c0);
  // 倒地的一只
  const c = r.worldToScreen(x + 0.08 * s, y + 0.32 * s, 0.2 * s);
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(vi % 2 ? 0.25 : -0.32);
  ctx.fillStyle = c1;
  ctx.strokeStyle = 'rgba(30,22,14,0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(0, 0, 11 * s * z, 6 * s * z, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(230,200,150,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 6 * s * z, 3.2 * s * z, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  return true;
}

// 烧毁的车壳（横在栅栏边当掩体）
function carHull(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s, a = p.rot;
  const ca = Math.cos(a), sa = Math.sin(a);
  const vi = viOf(p);
  const body = vi === 1 ? ['#7E6A5A', '#61503F', '#4E4034']
    : vi === 2 ? ['#8A7A62', '#6E6050', '#5A4E3E']
      : vi === 3 ? ['#8A6E66', '#6E5750', '#5C473E']
        : ['#8A7060', '#6E5748', '#5C4738'];
  isoBox(r, x, y, 0.02, a, 0.75 * s, 0.39 * s, 0.32 * s, body[0], body[1], body[2]);
  // 车顶塌陷程度不同
  if (vi !== 2) {
    isoBox(r, x - ca * 0.08 * s, y - sa * 0.08 * s, 0.33 * s, a, 0.37 * s, 0.3 * s, 0.14 * s,
      '#6E5B4A', '#574538', '#49382C');
  } else {
    // 车顶被掀掉，只剩座椅骨架
    isoBox(r, x - ca * 0.08 * s, y - sa * 0.08 * s, 0.33 * s, a, 0.34 * s, 0.28 * s, 0.05 * s,
      '#4E4238', '#3E342C', '#322A24');
    for (let i = -1; i <= 1; i += 2) {
      isoBox(r, x + ca * 0.16 * s * i, y + sa * 0.16 * s * i, 0.36 * s, a, 0.1 * s, 0.18 * s, 0.2 * s,
        '#5E4A3C', '#4A392E', '#3C2E24');
    }
  }
  // 窗洞与烧痕
  const w1 = r.worldToScreen(x + ca * 0.42 * s - sa * 0.02 * s, y + sa * 0.42 * s + ca * 0.02 * s, 0.24 * s);
  ctx.fillStyle = 'rgba(24,20,16,0.75)';
  ctx.beginPath();
  ctx.ellipse(w1.x, w1.y, 9 * z * s, 5 * z * s, 0, 0, Math.PI * 2);
  ctx.fill();
  const so = r.worldToScreen(x, y, 0.3 * s);
  ctx.fillStyle = 'rgba(28,24,20,0.32)';
  ctx.beginPath();
  ctx.ellipse(so.x, so.y, 16 * z * s, 7 * z * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // 轮毂：有的还剩两只，有的已被拆走
  for (let k = -1; k <= 1; k += 2) {
    if (vi === 2 && k > 0) continue;
    const wp = r.worldToScreen(x + ca * 0.42 * s * k - sa * 0.3 * s,
      y + sa * 0.42 * s * k + ca * 0.3 * s, 0.12 * s);
    ctx.fillStyle = '#2A2620';
    ctx.beginPath();
    ctx.ellipse(wp.x, wp.y, 4 * z * s, 5.6 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 车头堆着的沙袋 / 轮胎（个体差异）
  if (vi === 3) {
    isoBox(r, x + ca * 0.62 * s, y + sa * 0.62 * s, 0.02, a, 0.2 * s, 0.2 * s, 0.2 * s,
      '#CDBA92', '#B39A6E', '#9C855E');
  }
  return true;
}

module.exports = {
  DEF_PILES, defenseSprite, sandbagWall, junkPile, crateStack,
  tireStack, barrelCluster, carHull
};
