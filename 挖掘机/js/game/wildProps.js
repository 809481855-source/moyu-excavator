// ============================================================
// 荒野新增道具与资源节点（第一批低难度资产）
// ------------------------------------------------------------
// 与 world.renderProp 解耦：world 渲染时先交给本模块尝试绘制。
// 每个绘制函数返回 true 表示已处理，false 交回给原有道具逻辑。
// NODE_DEFS 描述可采集节点：产出类型 / 数量 / 再生时间。
// ============================================================

// 资源节点定义（kind -> 产出）
const { UI } = require('../ui/uiTheme.js');
const NODE_DEFS = {
  cactusFruit: { type: 'food', amount: [1, 3], regrow: 120, label: '仙人掌果' },
  seaberry: { type: 'food', amount: [1, 3], regrow: 120, label: '沙棘丛' },
  scrapPile: { type: 'material', amount: [3, 6], regrow: 180, label: '废铁堆' },
  medbox: { type: 'medicine', amount: [2, 4], regrow: 240, label: '医疗箱' },
  batteryPack: { type: 'fuel', amount: [1, 3], regrow: 240, label: '电池组' },
  clothRoll: { type: 'material', amount: [2, 4], regrow: 180, label: '布料卷' },
  electronics: { type: 'material', amount: [3, 6], regrow: 240, label: '电子元件' },
  waterTablets: { type: 'water', amount: [2, 4], regrow: 180, label: '净水片' },
  cans: { type: 'food', amount: [3, 6], regrow: 180, label: '罐头堆' },

  // ---- 第二批（中难度）资源节点 ----
  oilShale: { outputs: [{ type: 'oil', amount: [8, 15] }], regrow: 300, label: '油页岩露头' },
  aquifer: { outputs: [{ type: 'water', amount: [12, 20] }], regrow: 300, label: '地下水脉' },
  ammoBox: {
    outputs: [{ type: 'material', amount: [5, 9] }, { type: 'medicine', amount: [1, 3] }],
    regrow: 360, label: '军火箱'
  },
  chemicalBarrel: { outputs: [{ type: 'material', amount: [8, 14] }], regrow: 360, label: '化学品桶' },
  seedPack: { outputs: [{ type: 'food', amount: [4, 8] }], regrow: 360, label: '种子包' },
  // 可搜刮的大件残骸：产出多、再生慢
  tankerTruck: {
    outputs: [{ type: 'oil', amount: [8, 15] }, { type: 'fuel', amount: [3, 6] }],
    regrow: 900, label: '侧翻油罐车'
  },
  armoredCar: {
    outputs: [{ type: 'material', amount: [6, 10] }, { type: 'medicine', amount: [1, 3] }],
    regrow: 900, label: '报废装甲车'
  },
  helicopterWreck: {
    outputs: [{ type: 'medicine', amount: [2, 4] }, { type: 'material', amount: [3, 6] }],
    regrow: 900, label: '直升机残骸'
  },

  // ---- 第三批（高难度）资源节点 ----
  tankWreck: {
    outputs: [{ type: 'material', amount: [10, 18] }, { type: 'fuel', amount: [2, 5] }],
    regrow: 1200, label: '坦克残骸'
  },
  // 靠近会持续受到辐射伤害
  nuclearBarrel: {
    outputs: [{ type: 'material', amount: [8, 12] }, { type: 'medicine', amount: [2, 4] }],
    regrow: 900, hazard: true, label: '核废料桶'
  },
  // 采集后会惊醒巢穴里的丧尸
  mutantNest: {
    outputs: [{ type: 'food', amount: [10, 18] }, { type: 'medicine', amount: [2, 5] }],
    regrow: 600, spawnZombie: 2, label: '变异巢穴'
  }
};

const NODE_KINDS = Object.keys(NODE_DEFS);

// 生成权重：常见节点重复出现，大件残骸保持稀有
const NODE_SPAWN = [
  'cactusFruit', 'cactusFruit', 'seaberry', 'seaberry', 'scrapPile', 'scrapPile', 'scrapPile',
  'medbox', 'batteryPack', 'clothRoll', 'electronics', 'waterTablets', 'cans', 'cans',
  'oilShale', 'oilShale', 'aquifer', 'aquifer', 'ammoBox', 'ammoBox',
  'chemicalBarrel', 'chemicalBarrel', 'seedPack', 'seedPack',
  'tankerTruck', 'armoredCar', 'helicopterWreck',
  'tankWreck', 'nuclearBarrel', 'mutantNest'
];

// ---------- 小工具 ----------
function ground(r, x, y, rx, ry, a) {
  r.shadow(x, y, rx, ry, a);
}

// 圆角矩形路径（避免依赖 ctx.roundRect，兼容小游戏 canvas）
function rrect(ctx, x, y, w, h, rad) {
  const r = Math.min(rad, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function tired(p, alpha) {
  // 再生中的节点稍微褪色
  return p.ready === false ? Math.max(0.35, alpha * 0.5) : alpha;
}

// ============================================================
// 大件废墟道具
// ============================================================

// 集装箱
function container(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  ground(r, x, y, 1.15 * s, 0.62 * s, 0.45);
  // 颜色按位置固定，避免旋转时变颜色
  const odd = (Math.abs(Math.round(x * 5) + Math.round(y * 7)) & 1) === 1;
  const c = odd ? '#8C5A44' : '#4E6E78';
  const cd = odd ? '#5E382A' : '#34505A';
  r.obox(x, y, 0.04, 2.15 * s, 1.02 * s, 0.94 * s, p.rot, c, { outline: cd, outlineWidth: 1.1 });
  // 波纹钢板竖肋
  const a = p.rot, cs = Math.cos(a), sn = Math.sin(a);
  for (let i = -4; i <= 4; i++) {
    const u = i * 0.23 * s;
    const p1 = r.worldToScreen(x + cs * u - sn * 0.52 * s, y + sn * u + cs * 0.52 * s, 0.12 * s);
    const p2 = r.worldToScreen(x + cs * u - sn * 0.52 * s, y + sn * u + cs * 0.52 * s, 0.9 * s);
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
  }
  // 门缝与把手
  const d = r.worldToScreen(x + cs * 0.75 * s, y + sn * 0.75 * s, 0.5 * s);
  ctx.strokeStyle = 'rgba(20,16,12,0.5)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(d.x, d.y - 6 * z); ctx.lineTo(d.x, d.y + 10 * z); ctx.stroke();
  return true;
}

// 断裂广告牌
function billboard(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  ground(r, x, y, 1.0 * s, 0.45 * s, 0.4);
  // 两根立柱
  r.box(x - 0.86 * s, y + 0.1 * s, 0, 0.16 * s, 0.16 * s, 2.6 * s, '#6E6A60',
    { outline: '#49463F', outlineWidth: 1, shadowAO: false });
  r.box(x + 0.86 * s, y - 0.1 * s, 0, 0.16 * s, 0.16 * s, 2.2 * s, '#6E6A60',
    { outline: '#49463F', outlineWidth: 1, shadowAO: false });
  // 面板（略歪）
  const tp = r.worldToScreen(x, y, 2.35 * s);
  ctx.save();
  ctx.translate(tp.x, tp.y);
  ctx.rotate(-0.09);
  const pw = 94 * z * s, ph = 46 * z * s;
  ctx.fillStyle = '#C8B58A';
  ctx.strokeStyle = '#5E4E36';
  ctx.lineWidth = 2;
  ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
  ctx.strokeRect(-pw / 2, -ph / 2, pw, ph);
  ctx.fillStyle = 'rgba(140,102,60,0.35)';
  ctx.fillRect(-pw / 2, -ph * 0.1, pw, ph * 0.26);
  // 剥落的字
  ctx.fillStyle = 'rgba(90,62,34,0.75)';
  ctx.font = UI.font((13 * z), true, '"PingFang SC", sans-serif');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('沙漠旅馆', 0, -ph * 0.22);
  ctx.font = UI.font((8 * z), true, 'sans-serif');
  ctx.fillText('MOTEL · 24H', 0, ph * 0.2);
  // 破洞
  ctx.fillStyle = 'rgba(78,62,42,0.55)';
  ctx.beginPath();
  ctx.ellipse(pw * 0.28, ph * 0.05, 9 * z, 6 * z, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return true;
}

// 倒塌高压电塔
function powerPole(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  ground(r, x, y, 1.4 * s, 0.7 * s, 0.4);
  const lean = 0.75;
  const top = r.worldToScreen(x + Math.cos(p.rot) * 0.7 * s, y + Math.sin(p.rot) * 0.7 * s, 1.1 * s);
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
  // 拖在地上的电线
  ctx.strokeStyle = 'rgba(46,42,34,0.6)';
  ctx.lineWidth = 1.2 * z;
  ctx.beginPath();
  ctx.moveTo(top.x - 26 * z * s, top.y - 6 * z);
  ctx.quadraticCurveTo(base.x - 40 * z, base.y + 6 * z, base.x - 70 * z, base.y + 12 * z);
  ctx.stroke();
  return true;
}

// 骆驼骨架
function camelBones(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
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
  for (let i = 0; i < 5; i++) {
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
  ctx.restore();
  return true;
}

// 废弃公交候车亭
function busStop(r, p) {
  const x = p.x, y = p.y, s = p.s;
  ground(r, x, y, 1.1 * s, 0.55 * s, 0.4);
  // 顶棚
  r.box(x, y, 1.5 * s, 1.9 * s, 1.0 * s, 0.1 * s, '#8C8A80', { outline: '#5A5850', outlineWidth: 1 });
  // 后墙广告板
  r.box(x - 0.1 * s, y - 0.55 * s, 0, 1.7 * s, 0.08 * s, 1.5 * s, '#B8B0A0',
    { outline: '#7A7264', outlineWidth: 1 });
  // 立柱
  for (const dx of [-0.85, 0.85]) {
    r.box(x + dx * s, y + 0.35 * s, 0, 0.1 * s, 0.1 * s, 1.5 * s, '#6E6A60',
      { outline: '#49463F', outlineWidth: 0.8, shadowAO: false });
  }
  // 长椅
  r.box(x, y + 0.1 * s, 0.42 * s, 1.5 * s, 0.34 * s, 0.08 * s, '#7A5A3A', { outline: '#4E3824', outlineWidth: 0.8 });
  r.box(x - 0.6 * s, y + 0.1 * s, 0, 0.08 * s, 0.3 * s, 0.42 * s, '#5A5248', { shadowAO: false, rim: false, outline: '#3A342C' });
  r.box(x + 0.6 * s, y + 0.1 * s, 0, 0.08 * s, 0.3 * s, 0.42 * s, '#5A5248', { shadowAO: false, rim: false, outline: '#3A342C' });
  return true;
}

// 沙埋钢琴
function piano(r, p) {
  const x = p.x, y = p.y, s = p.s;
  ground(r, x, y, 0.8 * s, 0.45 * s, 0.4);
  r.obox(x, y, 0.04, 1.4 * s, 0.9 * s, 0.5 * s, p.rot, '#4E4238', { outline: '#2E261E', outlineWidth: 1 });
  // 掀开的琴盖
  const p0 = r.worldToScreen(x, y, 0.54 * s);
  const p1 = r.worldToScreen(x + 0.25 * s, y - 0.15 * s, 1.05 * s);
  const p2 = r.worldToScreen(x + 1.0 * s, y - 0.1 * s, 0.86 * s);
  r.poly([p0, p1, p2], '#3A3028', { stroke: '#241E18', lineWidth: 1 });
  // 琴键
  const kb = r.worldToScreen(x - 0.15 * s, y + 0.36 * s, 0.42 * s);
  const kw = 30 * r.camZoom * s, kh = 7 * r.camZoom * s;
  const ctx = r.ctx;
  ctx.save();
  ctx.fillStyle = '#E6DFCC';
  ctx.fillRect(kb.x - kw / 2, kb.y - kh / 2, kw, kh);
  ctx.fillStyle = '#2A2420';
  for (let i = 0; i < 6; i++) ctx.fillRect(kb.x - kw / 2 + (i + 0.5) * kw / 6 - 1, kb.y - kh / 2, 2, kh * 0.6);
  // 积沙
  ctx.fillStyle = 'rgba(196,164,120,0.45)';
  ctx.beginPath();
  ctx.ellipse(kb.x, kb.y + kh * 0.2, kw * 0.45, kh * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return true;
}

// 抛锚摩托
function motorcycle(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  ground(r, x, y, 0.75 * s, 0.4 * s, 0.4);
  const a = p.rot, cs = Math.cos(a), sn = Math.sin(a);
  // 车身侧倒
  const c = r.worldToScreen(x, y, 0.18 * s);
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(-0.28);
  ctx.fillStyle = '#5E3A2A';
  rrect(ctx, -22 * z * s, -4 * z * s, 44 * z * s, 9 * z * s, 4 * z * s);
  ctx.fill();
  ctx.strokeStyle = '#3A2418';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // 油箱
  ctx.fillStyle = '#7E4A32';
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
  // 车把
  ctx.strokeStyle = '#9A968C';
  ctx.lineWidth = 1.6 * z;
  ctx.beginPath();
  ctx.moveTo(14 * z * s, -6 * z * s);
  ctx.lineTo(22 * z * s, -18 * z * s);
  ctx.stroke();
  ctx.restore();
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

// 沙袋路障
function sandbags(r, p) {
  const x = p.x, y = p.y, s = p.s;
  ground(r, x, y, 0.85 * s, 0.4 * s, 0.4);
  const rows = [[-0.42, 0.12], [0.0, 0.12], [0.42, 0.12], [-0.21, -0.02], [0.21, -0.02]];
  for (let i = 0; i < rows.length; i++) {
    const o = rows[i];
    r.box(x + o[0] * s, y + o[1] * s, i < 3 ? 0.02 : 0.18, 0.52 * s, 0.3 * s, 0.2 * s,
      i % 2 ? '#B8A179' : '#A68F68', { outline: '#7E6A4C', outlineWidth: 0.9, rim: false });
  }
  return true;
}

// 辐射警示牌
function radSign(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  ground(r, x, y, 0.25 * s, 0.16 * s, 0.3);
  r.box(x, y, 0, 0.08 * s, 0.08 * s, 1.25 * s, '#7A7468',
    { outline: '#4E4A40', outlineWidth: 0.8, shadowAO: false });
  const tp = r.worldToScreen(x, y, 1.28 * s);
  ctx.save();
  ctx.translate(tp.x, tp.y);
  ctx.rotate(-0.06);
  const R = 12 * z * s;
  ctx.fillStyle = '#D8B23A';
  ctx.strokeStyle = '#4A3A14';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -R); ctx.lineTo(R * 0.95, R * 0.7); ctx.lineTo(-R * 0.95, R * 0.7);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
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
  ctx.restore();
  return true;
}

// 破旧帐篷群
function tentCamp(r, p) {
  const x = p.x, y = p.y, s = p.s;
  ground(r, x, y, 1.3 * s, 0.65 * s, 0.42);
  const tents = [
    { ox: -0.55, oy: 0.15, w: 1.0, h: 0.62, c: '#9E8E72' },
    { ox: 0.55, oy: -0.1, w: 0.85, h: 0.52, c: '#7E8A72' }
  ];
  for (const t of tents) {
    const tx = x + t.ox * s, ty = y + t.oy * s;
    const a = r.worldToScreen(tx, ty, 0);
    const b = r.worldToScreen(tx + t.w * 0.5 * s, ty - t.w * 0.4 * s, 0);
    const c = r.worldToScreen(tx, ty - t.w * 0.6 * s, t.h * s);
    r.poly([a, b, c], t.c, { stroke: '#5A4E38', lineWidth: 1 });
    // 门帘阴影
    const d = r.worldToScreen(tx + t.w * 0.05 * s, ty - t.w * 0.22 * s, 0);
    const e = r.worldToScreen(tx + t.w * 0.05 * s, ty - t.w * 0.22 * s, t.h * 0.6 * s);
    r.poly([d, e, c], 'rgba(40,32,22,0.35)');
    // 固定绳
    const g1 = r.worldToScreen(tx + t.w * 0.8 * s, ty + t.w * 0.3 * s, 0.02);
    const ctx = r.ctx;
    ctx.strokeStyle = 'rgba(70,60,44,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(g1.x, g1.y); ctx.stroke();
  }
  return true;
}

// 晾衣绳
function clothesline(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  ground(r, x, y, 1.0 * s, 0.3 * s, 0.3);
  const a = r.worldToScreen(x - 0.9 * s, y + 0.1 * s, 0);
  const b = r.worldToScreen(x + 0.9 * s, y - 0.1 * s, 0);
  // 立柱
  r.box(x - 0.9 * s, y + 0.1 * s, 0, 0.08 * s, 0.08 * s, 1.25 * s, '#6E6455',
    { outline: '#463E32', outlineWidth: 0.8, shadowAO: false });
  r.box(x + 0.9 * s, y - 0.1 * s, 0, 0.08 * s, 0.08 * s, 1.25 * s, '#6E6455',
    { outline: '#463E32', outlineWidth: 0.8, shadowAO: false });
  const ta = r.worldToScreen(x - 0.9 * s, y + 0.1 * s, 1.22 * s);
  const tb = r.worldToScreen(x + 0.9 * s, y - 0.1 * s, 1.22 * s);
  ctx.save();
  ctx.strokeStyle = 'rgba(60,50,38,0.7)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(ta.x, ta.y);
  ctx.quadraticCurveTo((ta.x + tb.x) / 2, (ta.y + tb.y) / 2 + 6 * z, tb.x, tb.y);
  ctx.stroke();
  // 挂着的布
  const cols = ['#C9BFA8', '#8E9A8E', '#B48A6A'];
  const wind = r.wind || 0.2;
  for (let i = 0; i < 3; i++) {
    const t = 0.22 + i * 0.28;
    const hx = ta.x + (tb.x - ta.x) * t;
    const hy = ta.y + (tb.y - ta.y) * t + Math.sin(t * Math.PI) * 6 * z;
    const sway = Math.sin(r.time * (1.6 + wind * 2) + i) * (2 + wind * 5) * z;
    ctx.fillStyle = cols[i];
    ctx.beginPath();
    ctx.moveTo(hx - 5 * z, hy);
    ctx.lineTo(hx + 5 * z, hy);
    ctx.quadraticCurveTo(hx + 6 * z + sway, hy + 16 * z, hx + 2 * z, hy + 20 * z);
    ctx.lineTo(hx - 4 * z, hy + 17 * z);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  return true;
}

// 燃烧油桶（夜间光源）
function fireBarrel(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  ground(r, x, y, 0.42 * s, 0.26 * s, 0.4);
  r.cylinder(x, y, 0, 0.3 * s, 0.82 * s, '#6E4A36');
  r.cylinder(x, y, 0.82 * s, 0.31 * s, 0.05 * s, '#4A3024');
  // 桶身锈斑
  const bp = r.worldToScreen(x, y, 0.45 * s);
  ctx.save();
  ctx.fillStyle = 'rgba(160,92,48,0.4)';
  ctx.beginPath();
  ctx.ellipse(bp.x, bp.y, 8 * z * s, 10 * z * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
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
  ctx.restore();
  return true;
}

// 卫星天线锅
function satelliteDish(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  ground(r, x, y, 0.55 * s, 0.3 * s, 0.38);
  r.cylinder(x, y, 0, 0.07 * s, 1.0 * s, '#6E6E64');
  const c = r.worldToScreen(x, y, 1.05 * s);
  ctx.save();
  ctx.translate(c.x, c.y);
  // 锅面
  ctx.fillStyle = '#C9CCC6';
  ctx.strokeStyle = '#7A7E78';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 20 * z * s, 26 * z * s, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 内部凹面
  ctx.fillStyle = 'rgba(110,116,112,0.55)';
  ctx.beginPath();
  ctx.ellipse(2 * z, 1 * z, 14 * z * s, 19 * z * s, -0.5, 0, Math.PI * 2);
  ctx.fill();
  // 馈源杆
  ctx.strokeStyle = '#8E928C';
  ctx.lineWidth = 1.6 * z;
  ctx.beginPath();
  ctx.moveTo(4 * z * s, 2 * z * s);
  ctx.lineTo(18 * z * s, -12 * z * s);
  ctx.stroke();
  ctx.fillStyle = '#5E625C';
  ctx.beginPath();
  ctx.arc(18 * z * s, -12 * z * s, 2.6 * z, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return true;
}

// 沙埋红绿灯
function trafficLight(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  ground(r, x, y, 0.5 * s, 0.28 * s, 0.32);
  // 倒下的信号灯
  const c = r.worldToScreen(x, y, 0.16);
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(-0.3);
  ctx.fillStyle = '#3C3A34';
  ctx.strokeStyle = '#22201C';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  rrect(ctx, -6 * z * s, -16 * z * s, 12 * z * s, 30 * z * s, 4 * z * s);
  ctx.fill();
  ctx.stroke();
  // 三颗灯
  const lamps = [['#5E2020', -10], ['#5E4A20', -1], ['#2E4E2A', 8]];
  for (const l of lamps) {
    ctx.fillStyle = l[0];
    ctx.beginPath();
    ctx.arc(0, l[1] * z * s, 3.4 * z * s, 0, Math.PI * 2);
    ctx.fill();
  }
  // 灯壳裂口
  ctx.fillStyle = 'rgba(196,164,120,0.4)';
  ctx.beginPath();
  ctx.ellipse(0, 10 * z * s, 6 * z * s, 4 * z * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // 断掉的立杆
  r.box(x + 0.35 * s, y - 0.15 * s, 0, 0.1 * s, 0.1 * s, 0.9 * s, '#6E6C62',
    { outline: '#48463E', outlineWidth: 0.8, shadowAO: false });
  return true;
}

// 废弃售货机
function vendingMachine(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  ground(r, x, y, 0.5 * s, 0.3 * s, 0.4);
  r.box(x, y, 0, 0.9 * s, 0.55 * s, 1.55 * s, '#B0463A', { outline: '#6E2A22', outlineWidth: 1 });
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
        ctx.fillStyle = cols[(row + i) % 4];
        ctx.fillRect(front.x - 13 * z * s + i * 7 * z * s, front.y - 22 * z * s + row * 11 * z * s, 4 * z * s, 7 * z * s);
      }
    }
    // 裂纹
    ctx.strokeStyle = 'rgba(230,240,240,0.45)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(front.x - 4 * z, front.y - 24 * z);
    ctx.lineTo(front.x + 3 * z, front.y - 8 * z);
    ctx.lineTo(front.x - 2 * z, front.y + 6 * z);
    ctx.stroke();
    ctx.restore();
    // 出货口
    r.box(x, y + 0.3 * s, 0.1 * s, 0.62 * s, 0.06 * s, 0.22 * s, '#241E1A',
      { outline: '#4A3A2E', outlineWidth: 0.8, shadowAO: false, rim: false });
  }
  return true;
}

// ============================================================
// 资源节点（可采集）
// ============================================================

// 仙人掌（带果）
function cactusFruit(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  ground(r, x, y, 0.45 * s, 0.28 * s, 0.36);
  ctx.save();
  ctx.globalAlpha = a;
  const c = r.worldToScreen(x, y, 0);
  ctx.fillStyle = '#5E8A4E';
  ctx.strokeStyle = '#3E6234';
  ctx.lineWidth = 1.2;
  // 主干
  rrect(ctx, c.x - 6 * z * s, c.y - 34 * z * s, 12 * z * s, 34 * z * s, 6 * z * s);
  ctx.fill(); ctx.stroke();
  // 两侧枝
  for (const d of [-1, 1]) {
    const bx = c.x + d * 8 * z * s;
    const by = c.y - 20 * z * s;
    rrect(ctx, bx - 4 * z * s, by - 6 * z * s, 8 * z * s, 16 * z * s, 4 * z * s);
    ctx.fill(); ctx.stroke();
  }
  // 果实
  if (p.ready !== false) {
    ctx.fillStyle = '#D8543E';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(c.x + (i - 1) * 7 * z * s, c.y - 30 * z * s - (i % 2) * 4 * z * s, 2.6 * z * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  return true;
}

// 沙棘丛
function seaberry(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  ground(r, x, y, 0.42 * s, 0.24 * s, 0.34);
  const c = r.worldToScreen(x, y, 0.16 * s);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = '#7A7E52';
  ctx.strokeStyle = '#565A38';
  ctx.lineWidth = 1;
  for (let i = 0; i < 5; i++) {
    const ang = -Math.PI / 2 + (i - 2) * 0.42;
    ctx.beginPath();
    ctx.ellipse(c.x + Math.cos(ang) * 7 * z * s, c.y + Math.sin(ang) * 8 * z * s,
      6 * z * s, 4 * z * s, ang, 0, Math.PI * 2);
    ctx.fill();
  }
  if (p.ready !== false) {
    ctx.fillStyle = '#E09A3E';
    for (let i = 0; i < 6; i++) {
      const ang = i * 1.1;
      ctx.beginPath();
      ctx.arc(c.x + Math.cos(ang) * 7 * z * s, c.y + Math.sin(ang) * 6 * z * s, 1.8 * z * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  return true;
}

// 废铁堆
function scrapPile(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  ground(r, x, y, 0.7 * s, 0.4 * s, 0.4);
  ctx.save();
  ctx.globalAlpha = a;
  // 几块交叠的铁板
  const plates = [[-0.2, 0.05, 0.7, 0.12, '#7A6A5A'], [0.15, -0.08, 0.55, 0.3, '#8A7664'], [-0.02, 0.12, 0.4, 0.2, '#6A5A4C']];
  for (const q of plates) {
    const c = r.worldToScreen(x + q[0] * s, y + q[1] * s, q[3] * s);
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(q[0] * 1.5 + p.rot * 0.2);
    ctx.fillStyle = q[4];
    ctx.strokeStyle = '#4A3E32';
    ctx.lineWidth = 1;
    ctx.fillRect(-q[2] * 18 * z * s, -3 * z, q[2] * 36 * z * s, 7 * z);
    ctx.strokeRect(-q[2] * 18 * z * s, -3 * z, q[2] * 36 * z * s, 7 * z);
    ctx.restore();
  }
  // 断管
  ctx.strokeStyle = '#8E7A62';
  ctx.lineWidth = 2.4 * z;
  ctx.beginPath();
  ctx.moveTo(x - 0.5, y + 0.32);
  ctx.lineTo(x + 0.35, y + 0.2);
  ctx.stroke();
  ctx.restore();
  return true;
}

// 医疗箱
function medbox(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  ground(r, x, y, 0.34 * s, 0.2 * s, 0.35);
  r.box(x, y, 0, 0.6 * s, 0.42 * s, 0.34 * s, '#DCD6C6', { outline: '#8E8674', outlineWidth: 1 });
  const c = r.worldToScreen(x, y, 0.35 * s);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = '#C6402E';
  ctx.fillRect(c.x - 2.2 * z * s, c.y - 7 * z * s, 4.4 * z * s, 14 * z * s);
  ctx.fillRect(c.x - 7 * z * s, c.y - 2.2 * z * s, 14 * z * s, 4.4 * z * s);
  ctx.restore();
  return true;
}

// 汽车电池组
function batteryPack(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  ground(r, x, y, 0.36 * s, 0.22 * s, 0.36);
  r.box(x, y, 0, 0.52 * s, 0.34 * s, 0.4 * s, '#3C4148', { outline: '#22262A', outlineWidth: 1 });
  const c = r.worldToScreen(x, y, 0.4 * s);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = '#C9A63E';
  ctx.fillRect(c.x - 8 * z * s, c.y - 2 * z, 5 * z * s, 3 * z);
  ctx.fillRect(c.x + 3 * z * s, c.y - 2 * z, 5 * z * s, 3 * z);
  ctx.fillStyle = '#D8D2C4';
  ctx.fillRect(c.x - 5 * z, c.y + 1 * z, 10 * z, 4 * z);
  ctx.restore();
  return true;
}

// 布料卷
function clothRoll(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  ground(r, x, y, 0.4 * s, 0.24 * s, 0.34);
  const cols = ['#8E6A4E', '#6E7A5E', '#9E8A6A'];
  for (let i = 0; i < 3; i++) {
    const c = r.worldToScreen(x + (i - 1) * 0.2 * s, y + (i % 2) * 0.12 * s, 0.14 * s);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(c.x, c.y);
    ctx.rotate(0.12);
    ctx.fillStyle = cols[i];
    ctx.strokeStyle = 'rgba(50,40,30,0.7)';
    ctx.lineWidth = 1;
    rrect(ctx, -9 * z * s, -5 * z * s, 18 * z * s, 10 * z * s, 5 * z * s);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(230,220,200,0.35)';
    ctx.beginPath();
    ctx.arc(-4 * z * s, 0, 2.2 * z * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  return true;
}

// 电子元件箱
function electronics(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  ground(r, x, y, 0.42 * s, 0.24 * s, 0.36);
  r.box(x, y, 0, 0.62 * s, 0.44 * s, 0.3 * s, '#8A7A5E', { outline: '#5A4E3A', outlineWidth: 1 });
  // 露出的电路板
  const c = r.worldToScreen(x, y - 0.02 * s, 0.36 * s);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(c.x, c.y);
  ctx.rotate(-0.1);
  ctx.fillStyle = '#2E6A4E';
  ctx.strokeStyle = '#1E4834';
  ctx.lineWidth = 1;
  ctx.fillRect(-10 * z * s, -5 * z * s, 20 * z * s, 10 * z * s);
  ctx.strokeRect(-10 * z * s, -5 * z * s, 20 * z * s, 10 * z * s);
  ctx.fillStyle = '#C9A63E';
  for (let i = 0; i < 4; i++) ctx.fillRect(-7 * z * s + i * 4 * z * s, -2 * z, 2 * z, 3 * z);
  ctx.restore();
  return true;
}

// 净水片
function waterTablets(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  ground(r, x, y, 0.26 * s, 0.16 * s, 0.3);
  const c = r.worldToScreen(x, y, 0.16 * s);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = '#D8DCE0';
  ctx.strokeStyle = '#7E868C';
  ctx.lineWidth = 1;
  rrect(ctx, c.x - 5 * z * s, c.y - 8 * z * s, 10 * z * s, 16 * z * s, 2 * z * s);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#3E86C0';
  ctx.fillRect(c.x - 5 * z * s, c.y - 2 * z * s, 10 * z * s, 7 * z * s);
  ctx.restore();
  return true;
}

// 罐头堆
function cans(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  ground(r, x, y, 0.3 * s, 0.18 * s, 0.3);
  ctx.save();
  ctx.globalAlpha = a;
  const stack = [[-0.44, 0.1], [0, 0.1], [0.44, 0.1], [-0.22, -0.04], [0.22, -0.04]];
  for (let i = 0; i < stack.length; i++) {
    const c = r.worldToScreen(x + stack[i][0], y + stack[i][1], 0.08 + (i > 2 ? 0.1 : 0));
    ctx.fillStyle = i % 2 ? '#B8A46A' : '#C88A5E';
    ctx.strokeStyle = '#6E5A3A';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 4.4 * z * s, 5.4 * z * s, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(240,232,210,0.55)';
    ctx.fillRect(c.x - 4.4 * z * s, c.y - 1 * z, 8.8 * z * s, 2 * z);
  }
  ctx.restore();
  return true;
}

// ============================================================
// 第二批（中难度）资源节点
// ============================================================

// 油页岩露头：层叠页岩 + 油光
function oilShale(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  ground(r, x, y, 0.72 * s, 0.42 * s, 0.38);
  ctx.save();
  ctx.globalAlpha = a;
  for (let i = 0; i < 3; i++) {
    const c = r.worldToScreen(x + (i - 1) * 0.26 * s, y + (i % 2) * 0.16 * s, 0.05 + i * 0.14 * s);
    ctx.fillStyle = i % 2 ? '#4A423A' : '#5A5046';
    ctx.strokeStyle = '#2E2822';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(c.x - 16 * z * s, c.y + 2 * z);
    ctx.lineTo(c.x - 6 * z * s, c.y - 8 * z * s);
    ctx.lineTo(c.x + 12 * z * s, c.y - 6 * z * s);
    ctx.lineTo(c.x + 16 * z * s, c.y + 3 * z);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // 页岩上的油光
    ctx.fillStyle = 'rgba(34,66,76,0.4)';
    ctx.beginPath();
    ctx.ellipse(c.x + 2 * z * s, c.y - 1 * z, 7 * z * s, 3 * z * s, 0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return true;
}

// 地下水脉：小水洼 + 芦苇
function aquifer(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  ground(r, x, y, 0.78 * s, 0.5 * s, 0.34);
  const c = r.worldToScreen(x, y, 0.02);
  ctx.save();
  ctx.globalAlpha = a;
  // 水面
  ctx.fillStyle = 'rgba(64,150,190,0.78)';
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, 20 * z * s, 11 * z * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(38,108,146,0.8)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // 反光
  ctx.fillStyle = 'rgba(206,242,255,0.4)';
  ctx.beginPath();
  ctx.ellipse(c.x - 4 * z * s, c.y - 3 * z, 7 * z * s, 2.2 * z, 0, 0, Math.PI * 2);
  ctx.fill();
  // 围石
  ctx.fillStyle = '#8E8270';
  for (const o of [[-0.62, 0.18], [0.55, -0.16], [0.34, 0.36]]) {
    const sp = r.worldToScreen(x + o[0] * s, y + o[1] * s, 0.06);
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, 4.4 * z * s, 3 * z * s, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  // 芦苇
  ctx.strokeStyle = '#7E8A4E';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 4; i++) {
    const rx = c.x + (i - 1.5) * 7 * z * s;
    const wind = Math.sin((r.time || 0) * 1.6 + i) * 2 * z;
    ctx.beginPath();
    ctx.moveTo(rx, c.y + 4 * z);
    ctx.quadraticCurveTo(rx + wind, c.y - 8 * z, rx + wind * 1.6, c.y - 16 * z * s);
    ctx.stroke();
  }
  ctx.restore();
  return true;
}

// 军火箱
function ammoBox(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  ground(r, x, y, 0.5 * s, 0.3 * s, 0.38);
  r.box(x, y, 0, 0.86 * s, 0.5 * s, 0.42 * s, '#5A6640', { outline: '#38402A', outlineWidth: 1 });
  r.box(x, y, 0.42 * s, 0.9 * s, 0.54 * s, 0.08 * s, '#6E7A4E',
    { outline: '#38402A', outlineWidth: 0.8, shadowAO: false });
  const c = r.worldToScreen(x, y - 0.25 * s, 0.2 * s);
  ctx.save();
  ctx.globalAlpha = a;
  // 黄色识别带
  ctx.fillStyle = '#D8B23A';
  ctx.fillRect(c.x - 11 * z * s, c.y - 2 * z * s, 22 * z * s, 4 * z * s);
  // 弹药刻印
  ctx.fillStyle = '#2E2A1C';
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(c.x - 8 * z * s + i * 6 * z * s, c.y + 4 * z * s, 3 * z * s, 5 * z * s);
  }
  ctx.restore();
  return true;
}

// 化学品桶
function chemicalBarrel(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  ground(r, x, y, 0.64 * s, 0.38 * s, 0.4);
  r.barrel(x - 0.24 * s, y + 0.1 * s, 0, '#C9A63E');
  r.barrel(x + 0.28 * s, y - 0.08 * s, 0, '#B8933A');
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
  // 渗漏的化学液
  ctx.fillStyle = 'rgba(150,160,50,0.45)';
  ctx.beginPath();
  ctx.ellipse(c.x + 17 * z, c.y + 10 * z, 9 * z, 4 * z, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return true;
}

// 种子包
function seedPack(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  ground(r, x, y, 0.36 * s, 0.24 * s, 0.32);
  const c = r.worldToScreen(x, y, 0.16 * s);
  ctx.save();
  ctx.globalAlpha = a;
  const cols = ['#C9B98E', '#B7A87E', '#D2C49A'];
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.translate(c.x + (i - 1) * 9 * z * s, c.y + (i % 2) * 3 * z);
    ctx.rotate((i - 1) * 0.15);
    ctx.fillStyle = cols[i];
    ctx.strokeStyle = '#8A7A58';
    ctx.lineWidth = 1;
    rrect(ctx, -7 * z * s, -10 * z * s, 14 * z * s, 20 * z * s, 2 * z * s);
    ctx.fill();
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
    ctx.restore();
  }
  ctx.restore();
  return true;
}

// 侧翻油罐车
function tankerTruck(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = p.rot, ca = Math.cos(a), sa = Math.sin(a);
  ground(r, x, y, 1.55 * s, 0.82 * s, 0.45);
  // 卧倒的罐体
  r.obox(x + 0.15 * s, y - 0.1 * s, 0.3 * s, 2.5 * s, 1.05 * s, 0.95 * s, a, '#B8AE92',
    { outline: '#6E6650', outlineWidth: 1.2 });
  // 罐体箍带
  for (const u of [-0.7, 0.1, 0.9]) {
    r.obox(x + ca * u * s, y + sa * u * s, 0.42 * s, 0.12 * s, 1.1 * s, 0.5 * s, a, '#8E856C',
      { outline: '#5E5644', outlineWidth: 0.8, shadowAO: false });
  }
  // 车头
  r.obox(x - 1.55 * s, y + 0.15 * s, 0.16 * s, 0.95 * s, 0.9 * s, 0.82 * s, a, '#7E6A4A',
    { outline: '#4E402C', outlineWidth: 1.1 });
  // 车轮
  ctx.save();
  ctx.fillStyle = '#2C2824';
  for (const u of [-1.5, -0.8, 0.7, 1.2]) {
    for (const v of [-0.62, 0.62]) {
      const w = r.worldToScreen(x + ca * u * s - sa * v * s, y + sa * u * s + ca * v * s, 0.2 * s);
      ctx.beginPath();
      ctx.ellipse(w.x, w.y, 4.2 * z * s, 6 * z * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 漏到地上的油
  const op = r.worldToScreen(x + 0.9 * s, y + 0.7 * s, 0.03);
  ctx.fillStyle = 'rgba(40,34,26,0.5)';
  ctx.beginPath();
  ctx.ellipse(op.x, op.y, 22 * z * s, 9 * z * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return true;
}

// 报废装甲车
function armoredCar(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = p.rot, ca = Math.cos(a), sa = Math.sin(a);
  ground(r, x, y, 1.25 * s, 0.72 * s, 0.44);
  // 车体
  r.obox(x, y, 0.2 * s, 2.3 * s, 1.15 * s, 0.72 * s, a, '#5E6646',
    { outline: '#343A26', outlineWidth: 1.2 });
  // 上部舱体
  r.obox(x - 0.15 * s, y, 0.92 * s, 1.2 * s, 0.9 * s, 0.5 * s, a, '#6E7652',
    { outline: '#3A422C', outlineWidth: 1 });
  // 炮塔
  r.obox(x + 0.45 * s, y - 0.05 * s, 1.4 * s, 0.72 * s, 0.62 * s, 0.32 * s, a, '#79815C',
    { outline: '#3A422C', outlineWidth: 1 });
  // 折断的炮管
  r.box(x + 0.45 * s, y - 0.05 * s, 1.66 * s, 1.0 * s, 0.1 * s, 0.1 * s, '#4E5440',
    { outline: '#2E3424', outlineWidth: 0.8, shadowAO: false });
  // 车轮
  ctx.save();
  ctx.fillStyle = '#26241E';
  for (const u of [-0.85, 0.85]) {
    for (const v of [-0.62, 0.62]) {
      const w = r.worldToScreen(x + ca * u * s - sa * v * s, y + sa * u * s + ca * v * s, 0.2 * s);
      ctx.beginPath();
      ctx.ellipse(w.x, w.y, 4.4 * z * s, 6.2 * z * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 侧面白星标识
  const sp = r.worldToScreen(x - 0.1 * s, y - 0.58 * s, 0.62 * s);
  ctx.strokeStyle = 'rgba(232,228,210,0.75)';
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
  ctx.restore();
  return true;
}

// 直升机残骸
function helicopterWreck(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = p.rot;
  ground(r, x, y, 1.5 * s, 0.8 * s, 0.44);
  // 机身
  r.obox(x, y, 0.32 * s, 2.2 * s, 0.95 * s, 0.85 * s, a, '#4E5A42',
    { outline: '#2E3626', outlineWidth: 1.1 });
  // 尾梁
  r.obox(x - 1.35 * s, y + 0.1 * s, 0.3 * s, 1.4 * s, 0.3 * s, 0.3 * s, a, '#5A664A',
    { outline: '#2E3626', outlineWidth: 0.9 });
  // 折断的主旋翼横在地上
  r.obox(x + 0.35 * s, y + 0.72 * s, 0.05, 3.2 * s, 0.16 * s, 0.05, a + 0.5, '#3A3E34',
    { shadowAO: false, rim: false });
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
  ctx.stroke();
  // 起落橇
  ctx.strokeStyle = '#3E4438';
  ctx.lineWidth = 1.8 * z;
  ctx.beginPath();
  ctx.moveTo(gp.x - 18 * z * s, gp.y + 12 * z * s);
  ctx.lineTo(gp.x + 6 * z * s, gp.y + 12 * z * s);
  ctx.stroke();
  ctx.restore();
  return true;
}

// ============================================================
// 第三批（高难度）资源节点
// ============================================================

// 坦克残骸
function tankWreck(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = p.rot, ca = Math.cos(a), sa = Math.sin(a);
  ground(r, x, y, 1.6 * s, 0.85 * s, 0.46);
  // 履带
  for (const v of [-0.72, 0.72]) {
    r.obox(x, y + v * s, 0.18 * s, 2.9 * s, 0.32 * s, 0.42 * s, a, '#3A3830',
      { outline: '#221F1A', outlineWidth: 1 });
  }
  // 车体
  r.obox(x, y, 0.42 * s, 2.7 * s, 1.15 * s, 0.55 * s, a, '#5E6244',
    { outline: '#33361F', outlineWidth: 1.2 });
  // 炮塔（歪斜）
  r.obox(x - 0.15 * s, y - 0.05 * s, 0.98 * s, 1.05 * s, 0.95 * s, 0.45 * s, a + 0.18, '#6E744E',
    { outline: '#3A3E2A', outlineWidth: 1 });
  // 折断的炮管
  r.obox(x + 0.65 * s, y + 0.1 * s, 1.12 * s, 1.3 * s, 0.14 * s, 0.14 * s, a + 0.45, '#4A4E38',
    { outline: '#2A2C1E', outlineWidth: 0.8, shadowAO: false });
  // 锈斑与弹孔
  const bp = r.worldToScreen(x - 0.5 * s, y - 0.55 * s, 0.7 * s);
  ctx.save();
  ctx.fillStyle = 'rgba(168,96,52,0.35)';
  ctx.beginPath();
  ctx.ellipse(bp.x, bp.y, 9 * z * s, 5 * z * s, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(28,24,18,0.55)';
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.arc(bp.x + (i * 7 - 3) * z * s, bp.y + (i ? 5 : -2) * z * s, 2.2 * z * s, 0, Math.PI * 2);
    ctx.fill();
  }
  // 断开垂落的履带
  ctx.strokeStyle = 'rgba(48,44,38,0.8)';
  ctx.lineWidth = 2.2 * z;
  ctx.beginPath();
  ctx.moveTo(bp.x + 20 * z * s, bp.y + 18 * z * s);
  ctx.quadraticCurveTo(bp.x + 34 * z * s, bp.y + 26 * z * s, bp.x + 30 * z * s, bp.y + 36 * z * s);
  ctx.stroke();
  ctx.restore();
  return true;
}

// 核废料桶：持续发绿光的危险品
function nuclearBarrel(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  ground(r, x, y, 0.7 * s, 0.4 * s, 0.42);
  // 三只废料桶
  r.barrel(x - 0.3 * s, y + 0.12 * s, 0, '#4E6E3E');
  r.barrel(x + 0.3 * s, y - 0.04 * s, 0, '#5A7A46');
  r.barrel(x + 0.02 * s, y + 0.38 * s, 0, '#446238');
  // 辐射标
  const c = r.worldToScreen(x - 0.3 * s, y + 0.12 * s, 0.55 * s);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = '#D8C43A';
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
  // 地面渗出的荧光液体
  const gp = r.worldToScreen(x + 0.35 * s, y + 0.55 * s, 0.03);
  const g = ctx.createRadialGradient(gp.x, gp.y, 1, gp.x, gp.y, 18 * z * s);
  g.addColorStop(0, 'rgba(150,255,90,0.5)');
  g.addColorStop(1, 'rgba(120,230,70,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(gp.x, gp.y, 18 * z * s, 9 * z * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // 夜间更明显的辐射光
  if (r.darkK > 0.2) r.windowGlow(x, y, 0.5, 0.9);
  return true;
}

// 变异巢穴
function mutantNest(r, p) {
  const ctx = r.ctx, z = r.camZoom;
  const x = p.x, y = p.y, s = p.s;
  const a = tired(p, 1);
  ground(r, x, y, 1.0 * s, 0.6 * s, 0.42);
  const c = r.worldToScreen(x, y, 0.08);
  const pulse = 0.85 + 0.15 * Math.sin((r.time || 0) * 2.2 + p.rot);
  ctx.save();
  ctx.globalAlpha = a;
  // 肉瘤状巢体
  const g = ctx.createRadialGradient(c.x, c.y - 8 * z * s, 2, c.x, c.y, 26 * z * s);
  g.addColorStop(0, '#8E4A42');
  g.addColorStop(0.6, '#6A3430');
  g.addColorStop(1, '#4A2422');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, 24 * z * s, 14 * z * s, 0, 0, Math.PI * 2);
  ctx.fill();
  // 卵囊
  for (let i = 0; i < 4; i++) {
    const ang = p.rot + i * 1.57;
    const ex = c.x + Math.cos(ang) * 13 * z * s;
    const ey = c.y - 6 * z * s + Math.sin(ang) * 6 * z * s;
    ctx.fillStyle = i % 2 ? '#B86A54' : '#A85A48';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 5.4 * z * s * pulse, 4.2 * z * s, ang, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(240,200,160,0.4)';
    ctx.beginPath();
    ctx.arc(ex - 1.4 * z, ey - 1.2 * z, 1.5 * z * s, 0, Math.PI * 2);
    ctx.fill();
  }
  // 外露的肋骨/骨刺
  ctx.strokeStyle = 'rgba(226,214,190,0.8)';
  ctx.lineWidth = 1.6 * z;
  for (let i = 0; i < 4; i++) {
    const ang = p.rot + 0.6 + i * 1.1;
    ctx.beginPath();
    ctx.moveTo(c.x + Math.cos(ang) * 8 * z * s, c.y + Math.sin(ang) * 4 * z * s);
    ctx.lineTo(c.x + Math.cos(ang) * 20 * z * s, c.y + Math.sin(ang) * 12 * z * s - 6 * z);
    ctx.stroke();
  }
  ctx.restore();
  return true;
}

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
  const key = 'def|' + p.kind + '|' + q;
  const proxy = { x: p.x, y: p.y, kind: p.kind, s: s, rot: p.rot, ang: 0 };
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

// 沙袋墙（沿栅栏方向的长条堆叠）
function sandbagWall(r, p) {
  const { ctx } = r;
  const x = p.x, y = p.y, s = p.s, a = p.rot;
  const ca = Math.cos(a), sa = Math.sin(a);
  const h = 0.23 * s;
  isoBox(r, x, y, 0.02, a, 0.9 * s, 0.25 * s, h, '#CDBA92', '#B39A6E', '#9C855E');
  // 上层交错退后
  const z1 = h + 0.02;
  isoBox(r, x - ca * 0.1 * s, y - sa * 0.1 * s, z1, a, 0.66 * s, 0.22 * s, h * 0.85,
    '#D6C49C', '#BFA77A', '#A78F66');
  // 袋缝（顶面几道）
  const zt = z1 + h * 0.85;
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
  // 墙顶偶尔压一只弹药箱
  if (sa > 0) {
    isoBox(r, x + ca * 0.3 * s, y + sa * 0.3 * s, zt, a, 0.15 * s, 0.11 * s, 0.15 * s,
      '#8E8058', '#6E6242', '#5E5338');
  }
  return true;
}

// 盖着破防水布的杂物堆
function junkPile(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const c = r.worldToScreen(x, y, 0.02);
  const w = 32 * s * z, hh = 16 * s * z;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(Math.sin(p.rot) > 0 ? 0.12 : -0.1);
  ctx.fillStyle = '#6F6A5C';
  ctx.strokeStyle = '#4A463C';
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
  // 露出来的箱角
  ctx.fillStyle = '#8A6A44';
  ctx.strokeStyle = '#57401F';
  ctx.fillRect(w * 0.18, -hh * 0.44, 10 * s * z, 8 * s * z);
  ctx.strokeRect(w * 0.18, -hh * 0.44, 10 * s * z, 8 * s * z);
  ctx.restore();
  // 旁边靠着的轮胎
  r.tires(x - 0.36 * s, y + 0.16 * s, 0.02, 1);
  return true;
}

// 木箱 / 木板堆
function crateStack(r, p) {
  const { ctx } = r;
  const x = p.x, y = p.y, s = p.s, a = p.rot;
  const ca = Math.cos(a), sa = Math.sin(a);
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
  return true;
}

// 废弃轮胎堆
function tireStack(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  r.tires(x, y, 0.02, 2);
  // 斜靠的一只
  const c = r.worldToScreen(x + 0.34 * s, y + 0.08 * s, 0.26 * s);
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(-0.45);
  ctx.strokeStyle = '#26231F';
  ctx.lineWidth = 4.2 * z * s;
  ctx.beginPath();
  ctx.ellipse(0, 0, 8 * z * s, 8 * z * s, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#4A4640';
  ctx.lineWidth = 1.4 * z * s;
  ctx.beginPath();
  ctx.ellipse(0, 0, 5 * z * s, 5 * z * s, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  return true;
}

// 油桶组（部分倒地）
function barrelCluster(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const odd = Math.sin(p.rot) > 0;
  r.barrel(x - 0.26 * s, y + 0.08 * s, 0.02, odd ? '#8C5A3C' : '#6E7A5A');
  r.barrel(x + 0.24 * s, y - 0.06 * s, 0.02, odd ? '#6E7A5A' : '#8C5A3C');
  // 倒地的一只
  const c = r.worldToScreen(x + 0.08 * s, y + 0.32 * s, 0.2 * s);
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(0.25);
  ctx.fillStyle = odd ? '#7A4C32' : '#5E6A4E';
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
  isoBox(r, x, y, 0.02, a, 0.75 * s, 0.39 * s, 0.32 * s, '#8A7060', '#6E5748', '#5C4738');
  // 塌掉的车顶
  isoBox(r, x - ca * 0.08 * s, y - sa * 0.08 * s, 0.33 * s, a, 0.37 * s, 0.3 * s, 0.14 * s,
    '#6E5B4A', '#574538', '#49382C');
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
  // 轮毂
  for (let k = -1; k <= 1; k += 2) {
    const wp = r.worldToScreen(x + ca * 0.42 * s * k - sa * 0.3 * s,
      y + sa * 0.42 * s * k + ca * 0.3 * s, 0.12 * s);
    ctx.fillStyle = '#2A2620';
    ctx.beginPath();
    ctx.ellipse(wp.x, wp.y, 4 * z * s, 5.6 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return true;
}

// ============================================================
// 外围防御细节：蛇腹铁丝网 / 拒马 / 隔离墩 / 木路障 / 栅栏挂件
// ============================================================

// 蛇腹形铁丝网（铺在栅栏外侧地面）
function razorWire(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s, a = p.rot;
  const ca = Math.cos(a), sa = Math.sin(a);
  const c = r.worldToScreen(x, y, 0.12);
  const e = r.worldToScreen(x + ca, y + sa, 0.12);
  const ang = Math.atan2(e.y - c.y, e.x - c.x);
  const half = Math.max(10, Math.hypot(e.x - c.x, e.y - c.y) * 1.05 * s);
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(ang);
  // 一圈圈弹簧状线圈
  ctx.strokeStyle = 'rgba(186,194,198,0.82)';
  ctx.lineWidth = Math.max(0.9, 1.1 * z);
  const step = Math.max(3.2, half / 6);
  for (let i = -6; i <= 6; i++) {
    ctx.beginPath();
    ctx.ellipse(i * step * 0.58, -3 * z, 3.0 * z, 8.2 * z, i % 2 ? 0.3 : -0.3, 0, Math.PI * 2);
    ctx.stroke();
  }
  // 贴地的双绞线
  ctx.strokeStyle = 'rgba(152,160,164,0.7)';
  ctx.lineWidth = Math.max(0.8, 1 * z);
  ctx.beginPath();
  ctx.moveTo(-half, 1.6 * z);
  ctx.lineTo(half, 1.6 * z);
  ctx.stroke();
  // 顶部倒刺
  ctx.strokeStyle = 'rgba(198,206,210,0.62)';
  ctx.lineWidth = Math.max(0.7, 0.8 * z);
  ctx.beginPath();
  for (let i = -4; i <= 4; i += 2) {
    const bx = i * step * 0.58;
    ctx.moveTo(bx, -10 * z);
    ctx.lineTo(bx + 2.4 * z, -13 * z);
  }
  ctx.stroke();
  ctx.restore();
  return true;
}

// 反坦克拒马（三向交叉钢梁）
function hedgehog(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s, a = p.rot;
  const ca = Math.cos(a), sa = Math.sin(a);
  const P = (u, v, h) => r.worldToScreen(x + ca * u - sa * v, y + sa * u + ca * v, h);
  const dirs = [[1, 0], [-0.5, 0.86], [-0.5, -0.86]];
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const d = dirs[i];
    const pa = P(d[0] * 0.62 * s, d[1] * 0.62 * s, 0.12);
    const pb = P(-d[0] * 0.62 * s, -d[1] * 0.62 * s, 0.98 * s);
    ctx.strokeStyle = '#55584F';
    ctx.lineWidth = Math.max(2, 3.6 * z * s);
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
    // 钢梁高光棱
    ctx.strokeStyle = 'rgba(188,194,196,0.45)';
    ctx.lineWidth = Math.max(0.8, 1.1 * z * s);
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y - 1.4 * z);
    ctx.lineTo(pb.x, pb.y - 1.4 * z);
    ctx.stroke();
  }
  // 中心焊点
  const c = P(0, 0, 0.52 * s);
  ctx.fillStyle = '#6E716E';
  ctx.beginPath();
  ctx.arc(c.x, c.y, 2.6 * z * s, 0, Math.PI * 2);
  ctx.fill();
  return true;
}

// 混凝土隔离墩（下宽上窄，带警示斜纹）
function jerseyBarrier(r, p) {
  const { ctx } = r;
  const x = p.x, y = p.y, s = p.s, a = p.rot;
  const ca = Math.cos(a), sa = Math.sin(a);
  isoBox(r, x, y, 0.02, a, 0.95 * s, 0.34 * s, 0.3 * s, '#CFC9BA', '#ADA79A', '#989285');
  isoBox(r, x, y, 0.32, a, 0.88 * s, 0.2 * s, 0.2 * s, '#D6D0C1', '#B6B0A1', '#A29C8D');
  // 正面红色警示斜纹
  const vy = (-sa + ca > 0) ? 1 : -1;
  const P = (u, h) => r.worldToScreen(x + ca * u - sa * (vy * 0.34 * s),
    y + sa * u + ca * (vy * 0.34 * s), h);
  for (let i = -2; i <= 1; i++) {
    const u0 = i * 0.34 * s;
    r.poly([P(u0, 0.06), P(u0 + 0.15 * s, 0.06), P(u0 + 0.19 * s, 0.28), P(u0 + 0.04 * s, 0.28)],
      'rgba(188,72,46,0.72)');
  }
  return true;
}

// 木制路障（A 字支架 + 红白反光横板）
function woodBarricade(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s, a = p.rot;
  const ca = Math.cos(a), sa = Math.sin(a);
  const P = (u, v, h) => r.worldToScreen(x + ca * u - sa * v, y + sa * u + ca * v, h);
  ctx.lineCap = 'round';
  // 四条斜腿
  ctx.strokeStyle = '#6E5433';
  ctx.lineWidth = Math.max(1.6, 2.6 * z * s);
  ctx.beginPath();
  for (const sd of [-1, 1]) {
    const pa = P(-0.5 * s, sd * 0.24 * s, 0);
    const pb = P(0.18 * s, sd * 0.1 * s, 0.86 * s);
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    const qa = P(0.5 * s, sd * 0.24 * s, 0);
    const qb = P(-0.18 * s, sd * 0.1 * s, 0.86 * s);
    ctx.moveTo(qa.x, qa.y);
    ctx.lineTo(qb.x, qb.y);
  }
  ctx.stroke();
  // 两块横板 + 反光条
  const vy = (-sa + ca > 0) ? 1 : -1;
  for (const hh of [0.5, 0.74]) {
    const zt = (hh + 0.1) * s, zb = (hh - 0.01) * s;
    r.poly([P(-0.6 * s, 0.13 * s, zt), P(0.6 * s, 0.13 * s, zt),
      P(0.6 * s, -0.13 * s, zt), P(-0.6 * s, -0.13 * s, zt)], '#DCD3BF');
    const vf = vy * 0.132 * s;
    for (let i = -2; i <= 1; i++) {
      const u0 = i * 0.3 * s;
      r.poly([P(u0, vf, zt - 0.015 * s), P(u0 + 0.13 * s, vf, zt - 0.015 * s),
        P(u0 + 0.17 * s, vf, zb), P(u0 + 0.04 * s, vf, zb)], 'rgba(192,68,46,0.85)');
    }
  }
  return true;
}

// 栅栏上的警示牌（禁区）
function fenceSign(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const base = r.worldToScreen(x, y, 0.58);
  const top = r.worldToScreen(x, y, 1.14);
  const w = 32 * z * s, h = 22 * z * s;
  ctx.save();
  ctx.translate(base.x, (base.y + top.y) / 2);
  // 绑扎铁丝
  ctx.strokeStyle = 'rgba(158,164,168,0.8)';
  ctx.lineWidth = Math.max(0.8, 1 * z);
  ctx.beginPath();
  ctx.moveTo(-w * 0.3, -h * 0.44);
  ctx.lineTo(-w * 0.5, -h * 0.72);
  ctx.moveTo(w * 0.3, -h * 0.44);
  ctx.lineTo(w * 0.5, -h * 0.72);
  ctx.stroke();
  // 牌面
  ctx.fillStyle = '#D9C98B';
  ctx.strokeStyle = '#6E5A2E';
  ctx.lineWidth = 1.4;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  // 顶部黑黄警示条
  ctx.fillStyle = '#C6A02A';
  for (let i = 0; i < 4; i++) ctx.fillRect(-w / 2 + 2 + i * (w / 4.4), -h / 2 + 2, w / 10, 3.5 * z);
  // 文字
  ctx.fillStyle = '#3A2C14';
  ctx.font = UI.font((9 * z), true, '"PingFang SC", sans-serif');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('禁区', 0, 0.5 * z);
  ctx.font = UI.font((5 * z), true, 'sans-serif');
  ctx.fillText('KEEP OUT', 0, h * 0.28);
  // 四角螺栓
  ctx.fillStyle = 'rgba(90,76,44,0.7)';
  for (const bx of [-1, 1]) {
    for (const by of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(bx * (w / 2 - 3 * z), by * (h / 2 - 3 * z), 1.2 * z, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  return true;
}

// 栅栏上的铁皮补丁
function fencePatch(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const c = r.worldToScreen(x, y, 0.82);
  const w = 26 * z * s, h = 22 * z * s;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(0.07);
  // 不规则铁皮
  ctx.fillStyle = '#8A6C4E';
  ctx.strokeStyle = '#5A422C';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-w / 2, -h / 2 + 2 * z);
  ctx.lineTo(w / 2 - 2 * z, -h / 2);
  ctx.lineTo(w / 2, h / 2 - 3 * z);
  ctx.lineTo(-w / 2 + 3 * z, h / 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // 波纹与锈斑
  ctx.strokeStyle = 'rgba(90,66,44,0.4)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = -1; i <= 1; i++) {
    ctx.moveTo(-w / 2 + 2 * z, i * 6 * z);
    ctx.lineTo(w / 2 - 2 * z, i * 6 * z);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(168,96,52,0.42)';
  ctx.beginPath();
  ctx.ellipse(w * 0.18, -h * 0.1, 5 * z, 3.4 * z, 0.4, 0, Math.PI * 2);
  ctx.fill();
  // 绑丝
  ctx.strokeStyle = 'rgba(160,166,170,0.75)';
  ctx.lineWidth = Math.max(0.8, 1 * z);
  ctx.beginPath();
  ctx.moveTo(-w * 0.36, -h * 0.3);
  ctx.lineTo(-w * 0.5, -h * 0.6);
  ctx.moveTo(w * 0.36, -h * 0.3);
  ctx.lineTo(w * 0.5, -h * 0.6);
  ctx.stroke();
  ctx.restore();
  return true;
}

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
  ctx.fillStyle = odd ? '#3A3E42' : '#5A5048';
  ctx.fillRect(top.x + 15 * z * s, top.y - 6 * z * s, 8 * z * s, 3 * z * s);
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
  r.shadow(x, y, 0.62 * s, 0.34 * s, 0.4);
  r.cylinder(x, y, 0, 0.58 * s, 0.82 * s, '#C8A85A');
  const top = r.worldToScreen(x, y, 0.84 * s);
  ctx.save();
  ctx.strokeStyle = 'rgba(120,92,44,0.5)';
  ctx.lineWidth = 1.2 * z;
  ctx.beginPath();
  ctx.ellipse(top.x, top.y, 0.5 * s * z * 24, 0.24 * s * z * 24, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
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
  ctx.restore();
  return true;
}

// 木料堆：几根倒下的原木
function logPile(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s || 1, a = p.rot;
  r.shadow(x, y, 0.95 * s, 0.5 * s, 0.4);
  const ca = Math.cos(a), sa = Math.sin(a);
  for (let i = 0; i < 4; i++) {
    const ox = (i - 1.5) * 0.34 * s;
    const px = x + ca * ox - sa * 0.1 * s;
    const py = y + sa * ox + ca * 0.1 * s;
    r.obox(px, py, 0.08 + (i % 2) * 0.26, 1.5 * s, 0.3 * s, 0.28 * s, a + 0.05 * i,
      i % 2 ? '#8A6A46' : '#9A7A52', { outline: '#5E4428', outlineWidth: 0.8 });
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
  return true;
}

// ============================================================
// 统一绘制入口：返回 true 表示本模块已绘制
// ============================================================
const DRAWERS = {
  container, billboard, powerPole, camelBones, busStop, piano, motorcycle,
  stroller, sandbags, radSign, tentCamp, clothesline, fireBarrel,
  satelliteDish, trafficLight, vendingMachine,
  cactusFruit, seaberry, scrapPile, medbox, batteryPack, clothRoll,
  electronics, waterTablets, cans,
  // 第二批（中难度）资源节点
  oilShale, aquifer, ammoBox, chemicalBarrel, seedPack,
  tankerTruck, armoredCar, helicopterWreck,
  // 第三批（高难度）资源节点
  tankWreck, nuclearBarrel, mutantNest,
  // 营地钢丝网内外的防御堆垛
  sandbagWall, junkPile, crateStack, tireStack, barrelCluster, carHull,
  // 外围第二道防线与栅栏挂件
  razorWire, hedgehog, jerseyBarrier, woodBarricade, fenceSign, fencePatch,
  // 大地图分区新增道具
  campLamp, campSign, streetLamp, reed, lilyPad, hayBale, boatWreck, logPile
};

function renderWildProp(r, p) {
  const fn = DRAWERS[p.kind];
  if (!fn) return false;
  const def = DEF_PILES[p.kind];
  if (def) {
    // 影子随昼夜与天气变化，不能烘进精灵，每帧单独贴一次
    ground(r, p.x, p.y, def.sh[0] * def.s, def.sh[1] * def.s, 0.42);
    const spr = defenseSprite(r, p, def);
    if (spr && r.ctx && r.ctx.drawImage) {
      r.drawWorldSprite(spr, spr.bx, spr.by);
      return true;
    }
    fn(r, { x: p.x, y: p.y, kind: p.kind, s: def.s, rot: p.rot, ang: 0 });
    return true;
  }
  fn(r, p);
  return true;
}

module.exports = { renderWildProp, NODE_DEFS, NODE_KINDS, NODE_SPAWN, DEF_PILES };
