// ============================================================
// 第三批新增建筑渲染器（高难度地标）：斜拉桥 / 地堡 /
// 炼油厂 / 大坝泄洪闸
// ============================================================
const { UI } = require('../../../ui/uiTheme.js');
const { RENDERERS } = require('../types.js');
const {
  panelY, panelX, windowY, windowX, frontShown, claddingY, claddingX,
  corrugationY, railLine, cableLine, pipeRun, valveWheel, ladder
} = require('../prims.js');
const { roofKit, yardClutter, wallKit } = require('../shared.js');

RENDERERS.suspension_bridge = function (r, wx, wy, hsx, hsy) {
  const ctx = r.ctx, z = r.camZoom;
  // 干涸河床
  const rp = r.worldToScreen(wx, wy + 0.2, 0.03);
  ctx.save();
  ctx.fillStyle = 'rgba(150,124,90,0.35)';
  ctx.beginPath();
  ctx.ellipse(rp.x, rp.y, 3.4 * 26 * z, 1.0 * 18 * z, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // 两座桥塔
  for (const u of [-1.7, 1.7]) {
    r.box(wx + u, wy, 0.16, 0.55, 1.05, 3.1, '#9A9384',
      { outline: '#635C4E', outlineWidth: 1.1 });
    r.box(wx + u, wy, 3.26, 0.75, 1.2, 0.18, '#ADA695',
      { outline: '#635C4E', outlineWidth: 0.9, shadowAO: false });
  }
  // 左半桥面
  r.box(wx - 2.15, wy, 1.12, 1.75, 1.15, 0.18, '#8E8878',
    { outline: '#5A5448', outlineWidth: 1 });
  // 右半桥面（微倾）
  r.obox(wx + 2.1, wy, 0.94, 1.7, 1.15, 0.18, 0.05, '#8E8878',
    { outline: '#5A5448', outlineWidth: 1 });
  // 断面钢筋
  for (let i = 0; i < 4; i++) {
    r.wline(wx, wy, 1.05, [-1.28, -0.35 + i * 0.24, 0], [-1.5, -0.35 + i * 0.24, 0.18],
      '#7A4A32', 1.2, 0.9);
  }
  // 垂落的钢索
  r.wline(wx, wy, 1.2, [-1.7, 0, 2.0], [-1.0, 0, 0.5], '#4E4A42', 1.2, 0.85);
  r.wline(wx, wy, 1.2, [1.7, 0, 2.0], [1.1, 0, 0.4], '#4E4A42', 1.2, 0.85);
  // 主索与拉索
  r.wline(wx, wy, 3.3, [-1.7, 0, 0], [1.7, 0, 0], '#55504A', 1.8, 0.9);
  for (const u of [-1.7, 1.7]) {
    for (let i = 0; i < 3; i++) {
      const outer = u < 0 ? -2.6 : 2.6;
      r.wline(wx, wy, 3.25, [u, 0, 0], [outer + (u < 0 ? i * 0.16 : -i * 0.16), 0, -2.3 + i * 0.12],
        '#5E5A50', 1.1, 0.8);
      r.wline(wx, wy, 3.25, [u, 0, -0.05], [u * 0.55, 0, -2.1], '#5E5A50', 1.1, 0.8);
    }
  }
  // 桥面护栏（两截各两侧）
  for (let i = 0; i < 5; i++) {
    r.wline(wx, wy, 1.3, [-2.9 + i * 0.36, 0.55, 0], [-2.9 + i * 0.36, 0.55, 0.5],
      '#6E685C', 1.4, 0.85);
  }
  railLine(r, wx - 2.95, wy + 0.55, wx - 1.32, wy + 0.55, 1.3, 0.46, '#6E685C', 0.52);
  railLine(r, wx - 2.95, wy - 0.55, wx - 1.32, wy - 0.55, 1.3, 0.46, '#6E685C', 0.52);
  railLine(r, wx + 1.28, wy + 0.55, wx + 2.92, wy + 0.55, 1.3, 0.46, '#6E685C', 0.52);
  railLine(r, wx + 1.28, wy - 0.55, wx + 2.92, wy - 0.55, 1.3, 0.46, '#6E685C', 0.52);
  // 桥塔检修爬梯 + 平台
  ladder(r, wx - 1.96, wy + 0.6, 0.2, 3.0, 0.22, '#6E6658');
  r.box(wx + 1.72, wy, 2.62, 0.5, 0.9, 0.06, '#7E7868',
    { outline: '#544E42', outlineWidth: 0.6, shadowAO: false });
  railLine(r, wx + 1.48, wy + 0.42, wx + 1.96, wy + 0.42, 2.68, 0.4, '#7E7868', 0.3);
  // 断口间垂落的电缆
  cableLine(r, wx - 1.3, wy - 0.2, 1.44, wx + 1.25, wy - 0.2, 1.44, 0.6, '#2E3234', 1.3);
  cableLine(r, wx - 1.3, wy + 0.3, 1.44, wx + 1.25, wy + 0.3, 1.44, 0.75, '#2E3234', 1.1);
};

// 地下军事地堡：半埋混凝土掩体 + 防爆门 + 潜望镜
RENDERERS.bunker = function (r, wx, wy, hsx, hsy) {
  const ctx = r.ctx, z = r.camZoom;
  // 主掩体
  r.box(wx, wy - 0.45, 0.16, 3.6, 2.2, 1.05, '#9AA094',
    { outline: '#5E6458', outlineWidth: 1.1 });
  // 覆土与伪装网
  r.box(wx, wy - 0.45, 1.21, 3.7, 2.3, 0.16, '#8A7E5E',
    { outline: '#5E543C', outlineWidth: 0.8, shadowAO: false });
  for (let i = 0; i < 4; i++) {
    r.wline(wx, wy, 1.38, [-1.6 + i * 1.05, -0.8, 0], [0.4 + i * 0.5, 0.4, 0.28],
      'rgba(74,86,58,0.5)', 1.6);
  }
  // 入口坡道
  r.box(wx, wy + 1.05, 0.16, 1.9, 1.0, 0.26, '#A8A296',
    { outline: '#6A6458', outlineWidth: 0.9 });
  // 防爆门
  r.box(wx, wy + 0.62, 0.16, 1.35, 0.08, 0.92, '#4A5048',
    { outline: '#2A3028', outlineWidth: 1 });
  // 门上警示斜纹
  for (let i = 0; i < 4; i++) {
    r.wline(wx, wy + 0.64, 0.2, [-0.6 + i * 0.32, 0, 0], [-0.38 + i * 0.32, 0, 0.8],
      'rgba(226,178,70,0.6)', 2.2);
  }
  // 门框编号
  if (frontShown(r)) {
    const dp = r.worldToScreen(wx, wy + 0.6, 1.16);
    ctx.save();
    ctx.fillStyle = '#D8D2C0';
    ctx.font = UI.font((9 * z), true, 'sans-serif');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('B-07', dp.x, dp.y);
    ctx.restore();
  }
  // 潜望镜与天线
  r.box(wx - 1.2, wy - 0.75, 1.37, 0.16, 0.16, 0.55, '#4E5448',
    { outline: '#2E3428', outlineWidth: 0.7, shadowAO: false });
  r.wline(wx + 1.25, wy - 0.7, 1.37, [0, 0, 0], [0, 0, 1.5], '#5E6458', 1.4);
  // 通风管 + 接出掩体的排气管
  r.cylinder(wx + 0.65, wy - 0.85, 1.37, 0.22, 0.4, '#7E8478');
  pipeRun(r, wx + 0.65, wy - 0.68, 1.5, wx + 1.62, wy - 0.05, 0.5, '#7E8478', 2.2, 2);
  // 天线拉索 + 馈线
  cableLine(r, wx + 1.25, wy - 0.7, 2.87, wx - 0.35, wy - 1.55, 0.16, 0.1, '#4A4E50', 1.1);
  cableLine(r, wx + 1.25, wy - 0.7, 2.87, wx + 2.45, wy - 0.1, 0.16, 0.1, '#4A4E50', 1.1);
  cableLine(r, wx + 1.2, wy - 0.66, 1.4, wx + 0.42, wy + 0.3, 1.3, 0.12, '#2E3234', 1.2);
  // 防爆门铰链 + 门闩
  for (const hz of [0.34, 0.86]) {
    r.box(wx - 0.68, wy + 0.65, hz, 0.12, 0.1, 0.1, '#2E342E',
      { outline: '#1A201A', outlineWidth: 0.5, shadowAO: false });
  }
  r.box(wx + 0.6, wy + 0.65, 0.52, 0.16, 0.1, 0.1, '#D8C078',
    { outline: '#8E7A3A', outlineWidth: 0.5, shadowAO: false });
  // 入口坡道扶手
  railLine(r, wx - 0.95, wy + 1.55, wx + 0.95, wy + 1.55, 0.42, 0.42, '#7E8478', 0.5);
  // 沙袋与拒马
  for (let i = 0; i < 4; i++) {
    r.box(wx - 2.0 + i * 0.44, wy + 1.15, 0.16, 0.42, 0.34, 0.26,
      i % 2 ? '#A89675' : '#B6A582', { outline: '#7C6C50', outlineWidth: 0.7, rim: false });
  }
};

// 废弃炼油厂：蒸馏塔 + 球形储罐 + 火炬塔
RENDERERS.refinery = function (r, wx, wy, hsx, hsy) {
  const ctx = r.ctx, z = r.camZoom;
  // 蒸馏塔
  const cols = [
    { x: -1.7, y: -0.8, r: 0.5, h: 3.6, c: '#A8A294' },
    { x: -0.55, y: -1.05, r: 0.62, h: 4.1, c: '#B0AA9C' },
    { x: 0.65, y: -0.85, r: 0.46, h: 2.9, c: '#9E988A' }
  ];
  for (const c of cols) {
    r.cylinder(wx + c.x, wy + c.y, 0.16, c.r, c.h, c.c);
    r.cylinder(wx + c.x, wy + c.y, 0.16 + c.h, c.r * 0.85, 0.22, '#8E8878');
    // 环箍
    for (let i = 1; i <= 3; i++) {
      r.box(wx + c.x, wy + c.y, 0.16 + c.h * i / 4, c.r * 2.15, c.r * 2.15, 0.06,
        '#8E8878', { shadowAO: false, rim: false });
    }
  }
  // 塔间管道
  r.wline(wx, wy, 2.4, [-1.7, -0.8, 0], [-0.55, -1.05, 0], '#7E7466', 2.4, 0.9);
  r.wline(wx, wy, 1.4, [-0.55, -1.05, 0], [0.65, -0.85, 0], '#7E7466', 2.4, 0.9);
  r.wline(wx, wy, 0.5, [-1.7, -0.8, 0], [1.2, 0.4, 0], '#8E8474', 3, 0.9);
  // 管廊：立柱 + 多层横管
  for (let i = 0; i < 4; i++) {
    r.wline(wx, wy, 0.16, [-2.1 + i * 1.0, 0.95, 0], [-2.1 + i * 1.0, 0.95, 1.15],
      '#6E6658', 1.8, 0.9);
    r.wline(wx, wy, 0.16, [-2.1 + i * 1.0, 0.95, 1.1], [-2.1 + i * 1.0, 1.15, 1.1],
      '#6E6658', 1.4, 0.85);
  }
  pipeRun(r, wx - 2.1, wy + 0.95, 1.12, wx + 0.9, wy + 0.95, 1.12, '#8E8474', 2.6, 3);
  pipeRun(r, wx - 2.1, wy + 0.78, 0.92, wx + 0.9, wy + 0.78, 0.92, '#7E7466', 2.2, 3);
  // 主工艺管上的阀门
  valveWheel(r, wx - 0.35, wy + 0.02, 0.56);
  valveWheel(r, wx + 0.7, wy - 0.12, 0.56, '#4E7A8A');
  // 球形储罐
  r.sphere(wx + 1.85, wy + 0.15, 1.35, 0.85, '#B8B2A2');
  // 罐体支腿
  for (const d of [[-0.5, -0.4], [0.5, -0.4], [-0.5, 0.4], [0.5, 0.4]]) {
    r.wline(wx + 1.85, wy + 0.15, 0.16, [d[0], d[1], 0], [d[0] * 0.6, d[1] * 0.6, 0.75],
      '#6E6658', 1.6);
  }
  // 主机房
  r.box(wx + 0.5, wy + 1.15, 0.16, 2.2, 1.4, 1.5, '#9A9486', { outline: '#625C50' });
  r.roofFlat(wx + 0.5, wy + 1.15, 1.66, 2.4, 1.6, '#7A7466',
    { thickness: 0.1, parapetHeight: 0.1 });
  // 主机房屋顶护栏
  railLine(r, wx - 0.65, wy + 1.86, wx + 1.66, wy + 1.86, 1.76, 0.4, '#7A7466', 0.55);
  railLine(r, wx + 1.66, wy + 0.42, wx + 1.66, wy + 1.86, 1.76, 0.4, '#7A7466', 0.5);
  // 球罐爬梯
  ladder(r, wx + 1.12, wy + 0.92, 0.2, 1.42, 0.22, '#6E6658');
  // 门窗
  panelX(r, wx + 0.5, wy + 1.15, 1.1, 0.4, 0.16, 0.55, 0.95, '#3A4038', '#242A24');
  // 火炬塔
  r.cylinder(wx + 2.35, wy - 0.9, 0.16, 0.16, 4.0, '#7E7868');
  // 火炬塔拉索
  cableLine(r, wx + 2.35, wy - 0.9, 4.1, wx + 1.42, wy + 0.78, 0.16, 0.1, '#4A4E50', 1.1);
  cableLine(r, wx + 2.35, wy - 0.9, 4.1, wx + 3.35, wy - 0.15, 0.16, 0.1, '#4A4E50', 1.1);
  // 火炬火焰（夜间更亮）
  const fp = r.worldToScreen(wx + 2.35, wy - 0.9, 4.3);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const flick = 0.8 + 0.2 * Math.sin((r.time || 0) * 8);
  const fg = ctx.createRadialGradient(fp.x, fp.y, 1, fp.x, fp.y, 18 * z * flick);
  fg.addColorStop(0, 'rgba(255,190,90,0.75)');
  fg.addColorStop(1, 'rgba(255,110,40,0)');
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.arc(fp.x, fp.y, 18 * z * flick, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // 地面油桶与油污
  r.barrel(wx - 2.3, wy + 1.35, 0.16, '#8C5A3C');
  r.barrel(wx - 1.9, wy + 1.55, 0.16, '#5A6E72');
  const op = r.worldToScreen(wx - 0.8, wy + 1.7, 0.05);
  ctx.save();
  ctx.fillStyle = 'rgba(44,38,30,0.45)';
  ctx.beginPath();
  ctx.ellipse(op.x, op.y, 26 * z, 11 * z, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
};

// 大坝泄洪闸：混凝土坝体 + 三孔闸门 + 启闭机架
RENDERERS.dam_gate = function (r, wx, wy, hsx, hsy) {
  const ctx = r.ctx, z = r.camZoom;
  // 坝体
  r.box(wx, wy - 0.35, 0.16, 5.7, 1.7, 2.6, '#A8A294',
    { outline: '#67614F', outlineWidth: 1.1 });
  // 坝顶护栏
  for (let i = 0; i < 8; i++) {
    r.wline(wx, wy, 2.76, [-2.7 + i * 0.75, -1.2, 0], [-2.7 + i * 0.75, -1.2, 0.55],
      '#6A6458', 1.3, 0.85);
  }
  r.wline(wx, wy, 3.31, [-2.7, -1.2, 0], [2.7, -1.2, 0], '#6A6458', 1.3, 0.85);
  // 坝顶下游侧护栏 + 电缆槽
  railLine(r, wx - 2.7, wy + 0.5, wx + 2.7, wy + 0.5, 2.76, 0.55, '#6A6458', 0.7);
  r.box(wx, wy - 1.0, 2.76, 5.4, 0.14, 0.06, '#6E6858',
    { shadowAO: false, rim: false, outline: '#4A4438', outlineWidth: 0.5 });
  // 坝面检查爬梯
  ladder(r, wx + 2.0, wy + 0.56, 0.3, 2.72, 0.24, '#6A6458');
  // 启闭机液压管 + 控制电缆
  pipeRun(r, wx - 2.2, wy + 0.62, 3.44, wx + 2.2, wy + 0.62, 3.44, '#7A7466', 1.8, 3);
  cableLine(r, wx - 2.4, wy + 0.58, 3.36, wx + 2.4, wy + 0.58, 3.36, 0.22, '#2A2E30', 1.2);
  // 三个闸孔
  for (const u of [-1.6, 0, 1.6]) {
    // 闸孔
    r.box(wx + u, wy + 0.51, 0.16, 1.15, 0.06, 1.5, '#2E3334',
      { outline: '#1C2022', outlineWidth: 0.9, shadowAO: false });
    // 闸门钢梁
    for (let i = 0; i < 4; i++) {
      r.wline(wx + u, wy + 0.55, 0.3 + i * 0.34, [-0.5, 0, 0], [0.5, 0, 0],
        '#6E746E', 2, 0.9);
    }
    // 启闭机架
    r.wline(wx, wy, 2.76, [u - 0.42, 0.6, 0], [u - 0.42, 0.6, 0.75], '#75705F', 2);
    r.wline(wx, wy, 2.76, [u + 0.42, 0.6, 0], [u + 0.42, 0.6, 0.75], '#75705F', 2);
    r.wline(wx, wy, 3.51, [u - 0.42, 0.6, 0], [u + 0.42, 0.6, 0], '#8A8474', 2.2);
    // 吊索
    r.wline(wx, wy, 3.45, [u, 0.6, 0], [u, 0.62, 1.0], '#4E4A42', 1.2, 0.85);
  }
  // 溢流的水
  const wp = r.worldToScreen(wx, wy + 1.5, 0.05);
  ctx.save();
  const wg = ctx.createLinearGradient(wp.x, wp.y - 20 * z, wp.x, wp.y + 8 * z);
  wg.addColorStop(0, 'rgba(96,166,190,0.75)');
  wg.addColorStop(1, 'rgba(70,130,155,0.35)');
  ctx.fillStyle = wg;
  ctx.beginPath();
  ctx.ellipse(wp.x, wp.y, 2.4 * 26 * z, 0.8 * 18 * z, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // 水花
  ctx.save();
  ctx.fillStyle = 'rgba(226,244,250,0.55)';
  for (let i = 0; i < 6; i++) {
    const sx = wp.x + (i - 2.5) * 24 * z;
    ctx.beginPath();
    ctx.ellipse(sx, wp.y - 4 * z, 5 * z, 2.4 * z, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // 坝体水渍
  r.wline(wx, wy, 0.3, [-2.4, 0.52, 0], [-2.4, 0.52, 2.2], 'rgba(60,72,60,0.35)', 6);
  r.wline(wx, wy, 0.3, [1.9, 0.52, 0], [1.9, 0.52, 1.6], 'rgba(60,72,60,0.28)', 5);
};

module.exports = RENDERERS;
