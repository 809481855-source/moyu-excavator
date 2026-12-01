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

// 道具个体编号（0..3）：同一坐标恒定，不同坐标互不重样
// 让同一种道具在场上不再是复制品（箱堆码法、油桶色、轮胎数各不相同）
function propVariant(p) {
  const v = Math.sin(p.x * 73.13 + p.y * 41.71) * 43758.5453;
  const f = v - Math.floor(v);
  return Math.floor(f * 4) % 4;
}

function viOf(p) {
  return p.vi == null ? propVariant(p) : p.vi;
}

// ============================================================
// 大件废墟道具
// ============================================================

// 集装箱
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

// 沙袋路障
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

// ============================================================
// 资源节点（可采集）
// ============================================================

// 仙人掌（带果）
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

// ============================================================
// 第二批（中难度）资源节点
// ============================================================

// 油页岩露头：层叠页岩 + 油光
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

// ============================================================
// 第三批（高难度）资源节点
// ============================================================

// 坦克残骸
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

// ============================================================
// 外围防御细节：蛇腹铁丝网 / 拒马 / 隔离墩 / 木路障 / 栅栏挂件
// ============================================================

// 蛇腹形铁丝网（铺在栅栏外侧地面）
function razorWire(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s, a = p.rot;
  const vi = viOf(p);
  const ca = Math.cos(a), sa = Math.sin(a);
  const c = r.worldToScreen(x, y, 0.12);
  const e = r.worldToScreen(x + ca, y + sa, 0.12);
  const ang = Math.atan2(e.y - c.y, e.x - c.x);
  const half = Math.max(10, Math.hypot(e.x - c.x, e.y - c.y) * 1.05 * s);
  // 镀锌的新网 / 锈蚀的旧网
  const wireC = vi === 2 ? 'rgba(176,138,104,0.82)' : 'rgba(186,194,198,0.82)';
  const coilR = vi === 3 ? 7.2 : 8.2;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(ang);
  // 一圈圈弹簧状线圈（松紧与圈数按个体）
  ctx.strokeStyle = wireC;
  ctx.lineWidth = Math.max(0.9, 1.1 * z);
  const step = Math.max(3.2, half / (5 + vi));
  const n = 5 + vi;
  for (let i = -n; i <= n; i++) {
    ctx.beginPath();
    ctx.ellipse(i * step * 0.58, -3 * z, 3.0 * z, coilR * z, i % 2 ? 0.3 : -0.3, 0, Math.PI * 2);
    ctx.stroke();
  }
  // 被压塌的一段（贴着地面变扁）
  if (vi === 1 || vi === 3) {
    ctx.strokeStyle = 'rgba(170,178,182,0.65)';
    ctx.beginPath();
    for (let i = -2; i <= 2; i++) {
      ctx.ellipse(i * step * 0.58 + step * 1.2, 1.2 * z, 3.2 * z, 3.4 * z, 0.05, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  // 贴地的双绞线
  ctx.strokeStyle = vi === 2 ? 'rgba(150,118,88,0.7)' : 'rgba(152,160,164,0.7)';
  ctx.lineWidth = Math.max(0.8, 1 * z);
  ctx.beginPath();
  ctx.moveTo(-half, 1.6 * z);
  ctx.lineTo(half, 1.6 * z);
  ctx.stroke();
  // 顶部倒刺
  ctx.strokeStyle = wireC;
  ctx.lineWidth = Math.max(0.7, 0.8 * z);
  ctx.beginPath();
  for (let i = -4; i <= 4; i += 2) {
    const bx = i * step * 0.58;
    ctx.moveTo(bx, -10 * z);
    ctx.lineTo(bx + 2.4 * z, -13 * z);
  }
  ctx.stroke();
  // 被剪断后拖在地上的断头
  if (vi >= 2) {
    ctx.strokeStyle = wireC;
    ctx.lineWidth = Math.max(0.8, 1 * z);
    ctx.beginPath();
    ctx.moveTo(half - 4 * z, 1.6 * z);
    ctx.quadraticCurveTo(half + 6 * z, 12 * z, half + (vi === 2 ? 2 : 12) * z, 22 * z);
    ctx.stroke();
  }
  ctx.restore();
  // 两端压住铁网的木桩/砖块
  if (vi === 0 || vi === 3) {
    for (const d of [-1, 1]) {
      const bp = r.worldToScreen(x + ca * d * 1.02 * s, y + sa * d * 1.02 * s, 0.05);
      ctx.fillStyle = vi === 0 ? '#7A5E3C' : '#8A8578';
      ctx.fillRect(bp.x - 3 * z, bp.y - 2 * z, 6 * z, 4 * z);
    }
  }
  return true;
}

// 反坦克拒马（三向交叉钢梁）
function hedgehog(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s, a = p.rot;
  const vi = viOf(p);
  const ca = Math.cos(a), sa = Math.sin(a);
  const P = (u, v, h) => r.worldToScreen(x + ca * u - sa * v, y + sa * u + ca * v, h);
  const dirs = [[1, 0], [-0.5, 0.86], [-0.5, -0.86]];
  const steel = ['#55584F', '#5E5A46', '#4A4E46', '#6A5E4E'][vi];
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const d = dirs[i];
    // 有一根梁被撞弯/截短，长度按个体不同
    const bend = (vi === 3 && i === 1) ? 0.72 : 1;
    const pa = P(d[0] * 0.62 * s, d[1] * 0.62 * s, 0.12);
    const pb = P(-d[0] * 0.62 * s * bend, -d[1] * 0.62 * s * bend, 0.98 * s * (bend === 1 ? 1 : 0.82));
    ctx.strokeStyle = steel;
    ctx.lineWidth = Math.max(2, 3.6 * z * s);
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
    // 钢梁高光棱
    ctx.strokeStyle = 'rgba(188,194,196,' + (vi === 2 ? 0.3 : 0.45) + ')';
    ctx.lineWidth = Math.max(0.8, 1.1 * z * s);
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y - 1.4 * z);
    ctx.lineTo(pb.x, pb.y - 1.4 * z);
    ctx.stroke();
    // 梁端的切割斜口/锈斑
    if (vi >= 1) {
      ctx.fillStyle = 'rgba(150,88,48,0.5)';
      ctx.beginPath();
      ctx.arc(pb.x, pb.y, 2.4 * z * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 中心焊点（有的焊了一圈加强板）
  const c = P(0, 0, 0.52 * s);
  ctx.fillStyle = '#6E716E';
  ctx.beginPath();
  ctx.arc(c.x, c.y, 2.6 * z * s, 0, Math.PI * 2);
  ctx.fill();
  if (vi === 1 || vi === 2) {
    ctx.strokeStyle = 'rgba(120,124,120,0.85)';
    ctx.lineWidth = Math.max(0.8, 1.1 * z);
    ctx.beginPath();
    ctx.arc(c.x, c.y, 5.2 * z * s, 0, Math.PI * 2);
    ctx.stroke();
    // 焊渣飞溅
    ctx.fillStyle = 'rgba(110,110,102,0.7)';
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(c.x + (i - 1) * 7 * z * s, c.y + (i % 2 ? 4 : -3) * z * s, 1.6 * z, 1.6 * z);
    }
  }
  // 半埋在沙里的支座
  if (vi === 2) {
    const sp = P(0, 0.3 * s, 0.04);
    ctx.fillStyle = 'rgba(190,166,124,0.5)';
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, 13 * z * s, 5 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 挂在上面的警示小牌
  if (vi === 0) {
    const tp = P(0.1 * s, 0.06 * s, 0.66 * s);
    ctx.fillStyle = '#C8B24A';
    ctx.fillRect(tp.x - 3 * z, tp.y - 4 * z, 6 * z, 5 * z);
    ctx.strokeStyle = '#5A4A1E';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(tp.x - 3 * z, tp.y - 4 * z, 6 * z, 5 * z);
  }
  return true;
}

// 混凝土隔离墩（下宽上窄，带警示斜纹）
function jerseyBarrier(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s, a = p.rot;
  const vi = viOf(p);
  const ca = Math.cos(a), sa = Math.sin(a);
  // 四套混凝土色：新浇的 / 泛黄的 / 起皮的 / 雨水泡深的
  const tones = [
    ['#CFC9BA', '#ADA79A', '#989285'],
    ['#CBC2AC', '#A89F8A', '#948B77'],
    ['#C6C2B6', '#A29E92', '#8E8A7E'],
    ['#BEB8AC', '#9A9488', '#868074']
  ][vi];
  isoBox(r, x, y, 0.02, a, 0.95 * s, 0.34 * s, 0.3 * s, tones[0], tones[1], tones[2]);
  isoBox(r, x, y, 0.32, a, 0.88 * s, 0.2 * s, 0.2 * s, tones[0], tones[1], tones[2]);
  // 正面红色警示斜纹
  const vy = (-sa + ca > 0) ? 1 : -1;
  const P = (u, h) => r.worldToScreen(x + ca * u - sa * (vy * 0.34 * s),
    y + sa * u + ca * (vy * 0.34 * s), h);
  for (let i = -2; i <= 1; i++) {
    const u0 = i * 0.34 * s;
    r.poly([P(u0, 0.06), P(u0 + 0.15 * s, 0.06), P(u0 + 0.19 * s, 0.28), P(u0 + 0.04 * s, 0.28)],
      vi === 2 ? 'rgba(168,80,56,0.5)' : 'rgba(188,72,46,0.72)');
  }
  // 顶部被撞掉的缺口
  if (vi === 2) {
    r.poly([P(-0.1 * s, 0.52), P(0.16 * s, 0.52), P(0.1 * s, 0.4), P(-0.02 * s, 0.42)],
      'rgba(120,114,102,0.9)');
  }
  // 侧面的细裂纹
  if (vi >= 1) {
    const cp = P(-0.24 * s, 0.24);
    ctx.strokeStyle = 'rgba(96,90,80,0.5)';
    ctx.lineWidth = Math.max(0.7, 0.9 * z);
    ctx.beginPath();
    ctx.moveTo(cp.x + 4 * z, cp.y - 6 * z);
    ctx.lineTo(cp.x - 1 * z, cp.y + 2 * z);
    ctx.lineTo(cp.x + 2 * z, cp.y + 8 * z);
    if (vi === 3) {
      ctx.moveTo(cp.x - 1 * z, cp.y + 2 * z);
      ctx.lineTo(cp.x - 7 * z, cp.y + 5 * z);
    }
    ctx.stroke();
  }
  // 顶部反光片（有的贴了，有的被刮掉一半）
  if (vi === 0 || vi === 3) {
    const tp = r.worldToScreen(x + ca * 0.2 * s, y + sa * 0.2 * s, 0.53 * s);
    ctx.fillStyle = 'rgba(226,214,150,0.7)';
    ctx.fillRect(tp.x - 4 * z, tp.y - 2 * z, 8 * z, 3 * z);
    if (vi === 3) {
      ctx.fillStyle = 'rgba(120,112,96,0.5)';
      ctx.fillRect(tp.x - 4 * z, tp.y - 2 * z, 4 * z, 3 * z);
    }
  }
  // 侧面喷的编号
  if (vi === 1) {
    const np = P(0.28 * s, 0.16);
    ctx.fillStyle = 'rgba(60,56,48,0.55)';
    ctx.font = UI.font(6 * z * s, true, 'sans-serif');
    ctx.textAlign = 'center';
    ctx.fillText('B-' + (3 + vi), np.x, np.y);
  }
  // 墩脚的积沙与落叶
  if (vi === 3) {
    const sp = r.worldToScreen(x + ca * 0.3 * s, y + sa * 0.3 * s + 0.24 * s, 0.04);
    ctx.fillStyle = 'rgba(190,166,124,0.45)';
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, 11 * z * s, 4 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return true;
}

// 木制路障（A 字支架 + 红白反光横板）
function woodBarricade(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s, a = p.rot;
  const vi = viOf(p);
  const ca = Math.cos(a), sa = Math.sin(a);
  const P = (u, v, h) => r.worldToScreen(x + ca * u - sa * v, y + sa * u + ca * v, h);
  const wood = ['#6E5433', '#7A5C38', '#65502F', '#7E6440'][vi];
  ctx.lineCap = 'round';
  // 四条斜腿（有一副断了一条腿）
  ctx.strokeStyle = wood;
  ctx.lineWidth = Math.max(1.6, 2.6 * z * s);
  ctx.beginPath();
  for (const sd of [-1, 1]) {
    if (vi === 2 && sd === 1) continue;
    const lean = 0.18 + vi * 0.012;
    const pa = P(-0.5 * s, sd * 0.24 * s, 0);
    const pb = P(lean * s, sd * 0.1 * s, (0.86 - (vi === 1 ? 0.06 : 0)) * s);
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    const qa = P(0.5 * s, sd * 0.24 * s, 0);
    const qb = P(-lean * s, sd * 0.1 * s, (0.86 - (vi === 1 ? 0.06 : 0)) * s);
    ctx.moveTo(qa.x, qa.y);
    ctx.lineTo(qb.x, qb.y);
  }
  ctx.stroke();
  // 横撑（有一条横木被撞掉了）
  if (vi !== 3) {
    const lp = P(0, -0.06 * s, 0.3 * s);
    ctx.strokeStyle = wood;
    ctx.lineWidth = Math.max(1.2, 1.8 * z * s);
    ctx.beginPath();
    ctx.moveTo(lp.x - 9 * z * s, lp.y);
    ctx.lineTo(lp.x + 9 * z * s, lp.y);
    ctx.stroke();
  } else {
    // 掉在地上的一根横木
    const dp = r.worldToScreen(x + ca * 0.5 * s, y + sa * 0.5 * s + 0.3 * s, 0.05);
    ctx.strokeStyle = wood;
    ctx.lineWidth = Math.max(1.4, 2 * z * s);
    ctx.beginPath();
    ctx.moveTo(dp.x - 8 * z, dp.y);
    ctx.lineTo(dp.x + 8 * z, dp.y - 2 * z);
    ctx.stroke();
  }
  // 横板 + 反光条（撞歪的那块整体下移一点）
  const vy = (-sa + ca > 0) ? 1 : -1;
  const sag = vi === 1 ? 0.05 : 0;
  const bars = vi === 3 ? [0.74] : [0.5, 0.74];
  const stripe = vi === 2 ? 'rgba(152,64,44,0.7)' : 'rgba(192,68,46,0.85)';
  for (const hh of bars) {
    const zt = (hh + 0.1 - sag) * s, zb = (hh - 0.01 - sag) * s;
    r.poly([P(-0.6 * s, 0.13 * s, zt), P(0.6 * s, 0.13 * s, zt),
      P(0.6 * s, -0.13 * s, zt), P(-0.6 * s, -0.13 * s, zt)],
      vi === 3 ? '#CEC3AC' : '#DCD3BF');
    const vf = vy * 0.132 * s;
    for (let i = -2; i <= 1; i++) {
      const u0 = i * 0.3 * s;
      r.poly([P(u0, vf, zt - 0.015 * s), P(u0 + 0.13 * s, vf, zt - 0.015 * s),
        P(u0 + 0.17 * s, vf, zb), P(u0 + 0.04 * s, vf, zb)], stripe);
    }
    // 板上的钉头与木纹
    const np = P(-0.5 * s, vy * 0.14 * s, zt - 0.02 * s);
    ctx.fillStyle = 'rgba(70,58,44,0.7)';
    ctx.fillRect(np.x - 1 * z, np.y - 1 * z, 2 * z, 2 * z);
    ctx.strokeStyle = 'rgba(120,98,66,0.35)';
    ctx.lineWidth = Math.max(0.6, 0.8 * z);
    ctx.beginPath();
    ctx.moveTo(np.x + 6 * z, np.y + 2 * z);
    ctx.lineTo(np.x + 20 * z, np.y + 1 * z);
    ctx.stroke();
  }
  // 压腿的沙袋 / 地上的木屑
  if (vi === 0 || vi === 3) {
    const bp = r.worldToScreen(x - ca * 0.42 * s, y - sa * 0.42 * s + 0.26 * s, 0.12);
    ctx.fillStyle = '#B8A179';
    ctx.beginPath();
    ctx.ellipse(bp.x, bp.y, 6 * z * s, 3 * z * s, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  if (vi === 1) {
    const dp = r.worldToScreen(x + ca * 0.62 * s, y + sa * 0.62 * s + 0.2 * s, 0.03);
    ctx.fillStyle = 'rgba(206,180,132,0.5)';
    ctx.beginPath();
    ctx.ellipse(dp.x, dp.y, 8 * z * s, 2.8 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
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
