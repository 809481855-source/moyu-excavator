// ============================================================
// 第二批新增建筑渲染器（中难度）：水塔 / 补给卡车 / 通讯基站 /
// 汽车影院 / 铁路调车场 / 光伏电站 / 风车水泵 / 检查站 / 搅拌站
// ============================================================
const { RENDERERS } = require('../types.js');
const {
  panelY, panelX, windowY, windowX, frontShown, claddingY, claddingX,
  corrugationY, railLine, cableLine, pipeRun, valveWheel, ladder
} = require('../prims.js');
const { roofKit, yardClutter, wallKit } = require('../shared.js');

// ============================================================
// 第二批新增建筑渲染器（中难度：独立造型）
// ============================================================

// 倒塌水塔：三条支腿 + 倒地罐体 + 积水
RENDERERS.water_tower = function (r, wx, wy, hsx, hsy) {
  const ctx = r.ctx, z = r.camZoom;
  // 支腿（一条折断）
  const legs = [[-1.05, -0.55, 2.9], [1.05, -0.5, 1.9], [0.1, 0.85, 1.0]];
  for (const L of legs) {
    r.box(wx + L[0], wy + L[1], 0.16, 0.24, 0.24, L[2], '#7A7264',
      { outline: '#4E483E', outlineWidth: 1, shadowAO: false });
  }
  // 横撑
  r.wline(wx, wy, 0.16, [-1.05, -0.55, 1.1], [1.05, -0.5, 1.1], '#5E584C', 2, 0.9);
  r.wline(wx, wy, 0.16, [1.05, -0.5, 1.7], [0.1, 0.85, 1.35], '#5E584C', 2, 0.9);
  // 交叉斜撑
  r.wline(wx, wy, 0.16, [-1.05, -0.55, 0.3], [1.05, -0.5, 1.05], '#57503F', 1.6, 0.85);
  r.wline(wx, wy, 0.16, [1.05, -0.5, 0.3], [-1.05, -0.55, 1.05], '#57503F', 1.6, 0.85);
  r.wline(wx, wy, 0.16, [1.05, -0.5, 1.1], [0.1, 0.85, 0.35], '#57503F', 1.5, 0.8);
  // 完好的那条腿上的检修梯
  ladder(r, wx + 1.16, wy - 0.62, 0.2, 2.4, 0.24, '#6A6152');

  // 倒下的罐体
  r.obox(wx + 0.55, wy + 0.75, 0.34, 2.5, 1.15, 1.05, 0.42, '#9A8E76',
    { outline: '#655C4A', outlineWidth: 1.2 });
  // 罐口
  r.obox(wx - 0.62, wy + 0.3, 0.44, 0.42, 1.05, 0.9, 0.42, '#8A7E66',
    { outline: '#5E564A', outlineWidth: 1 });
  // 断裂的水管 + 断口法兰
  r.wline(wx, wy, 0.2, [0.2, 0.2, 0.9], [-1.9, 1.45, 0.12], '#8E8270', 3, 0.9);
  r.wline(wx, wy, 0.9, [-0.06, 0.26, 0], [0.02, 0.14, 0], '#5E564A', 4, 0.9);
  // 另一根沿地支管 + 阀门
  pipeRun(r, wx + 0.75, wy + 1.25, 0.2, wx + 2.35, wy + 0.95, 0.2, '#8E8270', 2.2, 2);
  valveWheel(r, wx + 1.62, wy + 1.09, 0.42);
  // 从折断腿上垂下来的钢缆
  cableLine(r, wx - 1.05, wy - 0.55, 2.9, wx - 2.1, wy + 0.6, 0.16, 0.55,
    'rgba(74,72,64,0.85)', 1.2);
  // 地上的积水
  const pp = r.worldToScreen(wx - 1.55, wy + 1.3, 0.04);
  ctx.save();
  ctx.fillStyle = 'rgba(78,138,160,0.5)';
  ctx.beginPath();
  ctx.ellipse(pp.x, pp.y, 30 * z, 13 * z, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // 梯子横档
  for (let i = 0; i < 5; i++) {
    r.wline(wx, wy, 0.16, [-1.05, -0.44, 0.5 + i * 0.45], [-0.78, -0.44, 0.58 + i * 0.45],
      '#5A5245', 1.4, 0.85);
  }
};

// 军用补给卡车：驾驶室 + 篷布货厢 + 车轮
RENDERERS.supply_truck = function (r, wx, wy, hsx, hsy) {
  const ctx = r.ctx, z = r.camZoom, ang = 0.08;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const P = (u, v, zz) => r.localPoint(wx, wy, ang, u, v, zz);
  // 底盘
  r.obox(wx, wy, 0.3, 3.4, 1.7, 0.5, ang, '#3E4632', { outline: '#262C20', outlineWidth: 1 });
  // 驾驶室
  r.obox(wx - 1.05, wy, 0.8, 1.15, 1.62, 1.0, ang, '#5E6A46',
    { outline: '#333B28', outlineWidth: 1.1 });
  // 挡风玻璃
  r.poly([P(-1.55, -0.7, 1.06), P(-1.55, 0.7, 1.06), P(-1.5, 0.6, 1.62), P(-1.5, -0.6, 1.62)],
    '#2E3A3E', { stroke: '#1E2628', lineWidth: 1 });
  // 篷布货厢
  r.obox(wx + 0.68, wy, 0.85, 2.0, 1.66, 1.15, ang, '#6E7A52',
    { outline: '#3A422C', outlineWidth: 1.1 });
  // 篷布竖肋
  for (let i = -2; i <= 2; i++) {
    r.wline(wx, wy, 0.9,
      [ca * (0.0 + i * 0.4) - sa * -0.84, sa * (0.0 + i * 0.4) + ca * -0.84, 0],
      [ca * (0.0 + i * 0.4) - sa * -0.84, sa * (0.0 + i * 0.4) + ca * -0.84, 1.08],
      'rgba(40,48,30,0.35)', 1.2);
  }
  // 篷布顶部横向绑带 + 排气管
  for (const uu of [-0.45, 0.15, 0.75]) {
    r.wline(wx, wy, 0.9,
      [ca * uu - sa * -0.84, sa * uu + ca * -0.84, 1.98],
      [ca * uu - sa * 0.84, sa * uu + ca * 0.84, 1.98],
      'rgba(46,40,28,0.45)', 1.5);
  }
  r.wline(wx, wy, 0, [ca * -1.62 - sa * -0.78, sa * -1.62 + ca * -0.78, 0.46],
    [ca * -1.62 - sa * -0.78, sa * -1.62 + ca * -0.78, 1.52], '#4E4A42', 2);
  // 车轮
  ctx.save();
  ctx.fillStyle = '#26241E';
  for (const u of [-1.1, 0.65, 1.25]) {
    for (const v of [-0.86, 0.86]) {
      const w = r.worldToScreen(wx + ca * u - sa * v, wy + sa * u + ca * v, 0.2);
      ctx.beginPath();
      ctx.ellipse(w.x, w.y, 4.4 * z, 6.4 * z, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 车门白星
  const sp = r.worldToScreen(wx + ca * -1.05 - sa * -0.82, wy + sa * -1.05 + ca * -0.82, 1.25);
  ctx.strokeStyle = 'rgba(236,232,214,0.75)';
  ctx.lineWidth = 1.6 * z;
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a2 = -Math.PI / 2 + i * Math.PI * 4 / 5;
    const px = sp.x + Math.cos(a2) * 5 * z;
    const py = sp.y + Math.sin(a2) * 5 * z;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
  // 散落的木箱
  r.crate(wx + hsx + 0.3, wy + hsy - 0.3, 0.16, 0.5, '#8A6E48');
};

// 通讯基站：设备房 + 格子塔 + 天线锅
RENDERERS.comms_tower = function (r, wx, wy, hsx, hsy) {
  const ctx = r.ctx, z = r.camZoom;
  // 设备房
  r.box(wx - 0.55, wy - 0.35, 0.16, 1.7, 1.4, 1.5, '#9AA0A2', { outline: '#5E6466' });
  r.roofFlat(wx - 0.55, wy - 0.35, 1.66, 1.8, 1.5, '#6E7476',
    { thickness: 0.1, parapetHeight: 0.1 });
  panelX(r, wx - 0.55, wy - 0.35, 0.85, -0.32, 0.16, 0.5, 1.0, '#3A4042', '#263032');
  // 格子塔
  const bx = wx + 0.8, by = wy + 0.2, h = 4.9;
  const base = 0.62, top = 0.16;
  const corner = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const c of corner) {
    r.wline(bx, by, 0.16, [c[0] * base, c[1] * base, 0], [c[0] * top, c[1] * top, h],
      '#8A9094', 2, 0.95);
  }
  for (let i = 1; i <= 4; i++) {
    const t = i / 5;
    const k = base + (top - base) * t;
    const zz = 0.16 + h * t;
    r.wline(bx, by, zz, [-k, -k, 0], [k, -k, 0], '#7E8488', 1.3, 0.9);
    r.wline(bx, by, zz, [k, -k, 0], [k, k, 0], '#7E8488', 1.3, 0.9);
    r.wline(bx, by, zz, [k, k, 0], [-k, k, 0], '#7E8488', 1.3, 0.9);
    r.wline(bx, by, zz, [-k, k, 0], [-k, -k, 0], '#7E8488', 1.3, 0.9);
  }
  // 交叉斜撑
  for (let i = 0; i < 4; i++) {
    const t0 = i / 5, t1 = (i + 1) / 5;
    const k0 = base + (top - base) * t0, k1 = base + (top - base) * t1;
    r.wline(bx, by, 0.16 + h * t0, [-k0, -k0, 0], [k1, -k1, h * (t1 - t0)],
      'rgba(126,132,136,0.75)', 1.1, 0.9);
  }
  // 顶部天线锅
  r.dish(bx, by, 0.16 + h + 0.05, 0.75);
  // 三向拉索 + 地锚
  for (const g of [[-2.4, -1.6], [2.6, 0.5], [0.1, 2.6]]) {
    cableLine(r, bx, by, 0.16 + h - 0.15, wx + g[0], wy + g[1], 0.16, 0.08, '#4A4E50', 1.1);
    r.box(wx + g[0], wy + g[1], 0.16, 0.26, 0.26, 0.24, '#7A7466',
      { outline: '#4E483C', outlineWidth: 0.7, shadowAO: false });
  }
  // 中部检修平台 + 护栏
  const pz = 0.16 + h * 0.58;
  const pk = base + (top - base) * 0.58 + 0.26;
  r.box(bx, by, pz, pk * 2, pk * 2, 0.06, '#7E8488',
    { outline: '#565C60', outlineWidth: 0.7, shadowAO: false });
  railLine(r, bx - pk, by + pk, bx + pk, by + pk, pz + 0.06, 0.4, '#8A9094', 0.4);
  railLine(r, bx + pk, by - pk, bx + pk, by + pk, pz + 0.06, 0.4, '#8A9094', 0.4);
  // 沿塔角上行的馈线 + 卡箍
  r.wline(0, 0, 0, [bx + base, by - base, 0.2], [bx + top, by - top, 0.16 + h],
    '#2E3234', 1.5, 0.9);
  for (let i = 1; i <= 8; i++) {
    const t = i / 9;
    const k = base + (top - base) * t;
    r.box(bx + k, by - k, 0.16 + h * t, 0.09, 0.09, 0.05, '#3A3E40',
      { shadowAO: false, rim: false });
  }
  // 设备房到塔基的电缆
  cableLine(r, wx + 0.3, wy - 0.36, 0.9, bx - 0.5, by + 0.25, 0.22, 0.3, '#2E3234', 1.3);
  // 电缆
  r.wline(wx, wy, 0.2, [0.2, 0.15, 0.35], [0.2, 0.15, 0.95], '#2E3234', 1.6);
  // 航空警示灯
  const lp = r.worldToScreen(bx, by, 0.16 + h + 0.75);
  ctx.save();
  ctx.fillStyle = r.darkK > 0.2 ? '#FF5A46' : '#A84238';
  ctx.beginPath();
  ctx.arc(lp.x, lp.y, 2.6 * z, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
};

// 汽车影院：巨幕 + 放映室 + 散落轮胎
RENDERERS.drive_in = function (r, wx, wy, hsx, hsy) {
  const ctx = r.ctx, z = r.camZoom;
  // 银幕立柱
  for (const u of [-1.5, 1.5]) {
    r.box(wx + u, wy - 0.95, 0.16, 0.2, 0.2, 2.7, '#6E665A',
      { outline: '#46403A', outlineWidth: 1, shadowAO: false });
  }
  // 银幕
  r.box(wx, wy - 0.85, 1.1, 3.5, 0.16, 1.95, '#CFC7B2',
    { outline: '#8A826C', outlineWidth: 1.1 });
  // 银幕污渍与破洞
  const sp = r.worldToScreen(wx, wy - 0.76, 2.1);
  ctx.save();
  ctx.fillStyle = 'rgba(120,108,84,0.28)';
  ctx.beginPath();
  ctx.ellipse(sp.x - 22 * z, sp.y + 26 * z, 36 * z, 42 * z, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(58,48,34,0.4)';
  ctx.beginPath();
  ctx.ellipse(sp.x + 28 * z, sp.y + 40 * z, 13 * z, 17 * z, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // 放映室
  r.box(wx + 1.7, wy + 1.0, 0.16, 1.0, 0.95, 1.0, '#8A8476', { outline: '#5A5448' });
  r.roofFlat(wx + 1.7, wy + 1.0, 1.16, 1.1, 1.05, '#6A6458',
    { thickness: 0.08, parapetHeight: 0.08 });
  // 放映窗（夜里透光）
  panelX(r, wx + 1.7, wy + 1.0, 0.5, 0.2, 0.5, 0.4, 0.3,
    r.darkK > 0.25 ? '#FFCB7D' : '#2E3436', '#1E2426');
  // 银幕立柱斜撑
  for (const u of [-1.5, 1.5]) {
    r.wline(wx, wy, 0.16, [u, -0.95, 0.7], [u - 0.5, -0.1, 0.16], '#5E564A', 1.4, 0.85);
    r.wline(wx, wy, 0.16, [u, -0.95, 0.7], [u + 0.5, -0.1, 0.16], '#5E564A', 1.4, 0.85);
  }
  // 放映室到银幕的地面电缆
  cableLine(r, wx + 1.45, wy + 0.58, 0.2, wx + 0.55, wy - 0.72, 0.2, 0.05, '#2A2E30', 1.3);
  // 场地围栏
  railLine(r, wx - 2.5, wy + 2.1, wx + 2.5, wy + 2.1, 0.16, 0.45, '#7A7264', 0.85);
  // 散落的影厅座椅
  r.box(wx - 1.6, wy + 1.2, 0.16, 0.5, 0.44, 0.5, '#7A5A4A',
    { outline: '#4E362C', outlineWidth: 0.8 });
  for (let i = 0; i < 3; i++) {
    r.box(wx - 1.9 + i * 0.35, wy + 1.75, 0.02, 0.3, 0.26, 0.05, '#6A5040',
      { outline: '#463428', outlineWidth: 0.6, shadowAO: false, rim: false });
  }
  r.tires(wx - hsx + 0.5, wy + hsy - 0.4, 0.16, 2);
};

// 铁路调车场：轨道 + 棚车 + 信号灯
RENDERERS.rail_yard = function (r, wx, wy, hsx, hsy) {
  const ctx = r.ctx, z = r.camZoom;
  // 枕木
  for (let i = -6; i <= 6; i++) {
    r.box(wx + i * 0.42, wy + 0.95, 0.02, 0.18, 1.3, 0.06, '#6A5E4A',
      { outline: '#4A4034', outlineWidth: 0.5, shadowAO: false, rim: false });
  }
  // 两条铁轨
  r.box(wx, wy + 0.52, 0.09, 5.2, 0.12, 0.08, '#8E9094',
    { outline: '#5E6064', outlineWidth: 0.7, shadowAO: false });
  r.box(wx, wy + 1.42, 0.09, 5.2, 0.12, 0.08, '#8E9094',
    { outline: '#5E6064', outlineWidth: 0.7, shadowAO: false });
  // 棚车车体
  r.obox(wx - 0.25, wy + 0.97, 0.24, 3.1, 1.2, 1.5, 0.02, '#8E4E3A',
    { outline: '#5E2E20', outlineWidth: 1.1 });
  // 车顶
  r.obox(wx - 0.25, wy + 0.97, 1.74, 3.2, 1.26, 0.1, 0.02, '#7A4232',
    { outline: '#52271A', outlineWidth: 0.9, shadowAO: false });
  // 车门与滑轨
  r.obox(wx - 0.25, wy + 0.37, 0.3, 1.0, 0.06, 1.3, 0.02, '#A05A42',
    { outline: '#5E2E20', outlineWidth: 0.8, shadowAO: false });
  for (let i = -5; i <= 5; i++) {
    r.wline(wx, wy, 0.3, [-0.25 + i * 0.26, 0.37, 0], [-0.25 + i * 0.26, 0.37, 1.35],
      'rgba(60,28,18,0.35)', 1.2);
  }
  // 车轮
  ctx.save();
  ctx.fillStyle = '#2C2824';
  for (const u of [-1.0, 1.0]) {
    for (const v of [0.5, 1.45]) {
      const w = r.worldToScreen(wx + u, wy + v, 0.24);
      ctx.beginPath();
      ctx.ellipse(w.x, w.y, 3.6 * z, 5.4 * z, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  // 信号杆
  r.box(wx + 2.1, wy + 0.2, 0.16, 0.16, 0.16, 2.3, '#5E5A50',
    { outline: '#3A3832', outlineWidth: 0.8, shadowAO: false });
  // 信号电缆沿地面接回轨道
  cableLine(r, wx + 2.1, wy + 0.28, 2.1, wx + 2.5, wy + 1.55, 0.14, 0.3, '#2A2E30', 1.2);
  // 沿线电缆槽
  r.box(wx - 1.4, wy - 0.55, 0.02, 4.6, 0.16, 0.07, '#6E6658',
    { shadowAO: false, rim: false, outline: '#4A4438', outlineWidth: 0.5 });
  // 车顶走板 + 端部爬梯
  r.box(wx - 0.25, wy + 0.97, 1.84, 2.6, 0.46, 0.05, '#6E5E4E',
    { shadowAO: false, rim: false, outline: '#4A3E32', outlineWidth: 0.5 });
  ladder(r, wx - 1.72, wy + 0.66, 0.24, 1.8, 0.2, '#6E5A45');
  const lp = r.worldToScreen(wx + 2.1, wy + 0.2, 2.45);
  ctx.save();
  ctx.fillStyle = '#B84238';
  ctx.strokeStyle = '#5E2A22';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(lp.x, lp.y, 5 * z, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
};

// 光伏电站：成排倾斜硅板 + 逆变器柜
RENDERERS.solar_farm = function (r, wx, wy, hsx, hsy) {
  const rows = [-1.05, 0.2, 1.35];
  const cols = [-1.5, 0, 1.5];
  for (const v of rows) {
    for (const u of cols) {
      const P = (uu, vv, zz) => r.worldToScreen(wx + uu, wy + vv, zz);
      // 支架
      r.wline(wx, wy, 0, [u - 0.5, v - 0.28, 0.1], [u - 0.5, v - 0.28, 1.2], '#6E6A5E', 1.6);
      r.wline(wx, wy, 0, [u + 0.5, v + 0.28, 0.1], [u + 0.5, v + 0.28, 0.74], '#6E6A5E', 1.6);
      // 硅板（后高前低）
      r.poly([
        P(u - 0.54, v - 0.3, 1.26), P(u + 0.54, v - 0.3, 1.26),
        P(u + 0.54, v + 0.3, 0.76), P(u - 0.54, v + 0.3, 0.76)
      ], '#35506E', { stroke: '#22364A', lineWidth: 0.9 });
      // 反光
      r.poly([
        P(u - 0.4, v - 0.2, 1.2), P(u + 0.42, v - 0.12, 1.15),
        P(u + 0.42, v - 0.04, 1.06), P(u - 0.4, v - 0.12, 1.11)
      ], 'rgba(150,200,235,0.32)');
      // 板格线
      for (const du of [-0.18, 0.18]) {
        r.wline(wx, wy, 0, [u + du, v - 0.3, 1.26], [u + du, v + 0.3, 0.76],
          'rgba(30,50,70,0.5)', 1);
      }
    }
  }
  // 每排板下的汇流桥架
  for (const v of rows) {
    r.box(wx, wy + v + 0.4, 0.44, 4.4, 0.1, 0.07, '#8A8478',
      { shadowAO: false, rim: false, outline: '#5E584C', outlineWidth: 0.5 });
  }
  // 组串电缆：桥架 → 逆变器
  for (const v of rows) {
    cableLine(r, wx + 2.0, wy + v + 0.44, 0.46, wx + 2.0, wy + 1.42, 0.28, 0.12, '#2A2E30', 1.2);
  }
  // 逆变器柜
  r.box(wx + 2.0, wy + 1.55, 0.16, 0.8, 0.5, 1.0, '#B8B2A2',
    { outline: '#7A7468', outlineWidth: 1 });
  r.box(wx + 2.0, wy + 1.55, 1.16, 0.86, 0.56, 0.06, '#8E8878',
    { shadowAO: false, rim: false });
  // 柜体散热格栅
  for (let i = 0; i < 4; i++) {
    r.wline(wx, wy, 0.34 + i * 0.13, [1.64, 1.81, 0], [2.36, 1.81, 0], 'rgba(70,74,70,0.55)', 1.1);
  }
  // 逆变器围栏
  railLine(r, wx + 1.35, wy + 1.95, wx + 2.64, wy + 1.95, 0.16, 0.5, '#8A8478', 0.42);
  railLine(r, wx + 2.64, wy + 1.2, wx + 2.64, wy + 1.95, 0.16, 0.5, '#8A8478', 0.42);
  railLine(r, wx + 1.35, wy + 1.2, wx + 1.35, wy + 1.95, 0.16, 0.5, '#8A8478', 0.42);
  // 柜体到电缆沟的线束
  cableLine(r, wx + 2.24, wy + 1.3, 0.24, wx + 2.24, wy - 1.55, 0.1, 0.1, '#2A2E30', 1.3);
  // 电缆沟
  r.box(wx, wy - 1.6, 0.02, 4.6, 0.1, 0.05, '#6E6658',
    { shadowAO: false, rim: false, outline: '#4E4638', outlineWidth: 0.5 });
};

// 风车水泵：四腿塔架 + 旋转风轮 + 水槽
RENDERERS.wind_pump = function (r, wx, wy, hsx, hsy) {
  const ctx = r.ctx, z = r.camZoom;
  // 石砌基座
  r.box(wx - 0.6, wy - 0.2, 0.16, 1.4, 1.2, 0.5, '#9A9282', { outline: '#6A6254' });
  // 塔架
  const h = 4.2, base = 0.62, top = 0.18;
  const corner = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const c of corner) {
    r.wline(wx - 0.6, wy - 0.2, 0.6, [c[0] * base, c[1] * base, 0], [c[0] * top, c[1] * top, h],
      '#8A8272', 2, 0.95);
  }
  for (let i = 1; i <= 3; i++) {
    const t = i / 4;
    const k = base + (top - base) * t;
    const zz = 0.6 + h * t;
    r.wline(wx - 0.6, wy - 0.2, zz, [-k, -k, 0], [k, -k, 0], '#7A7264', 1.2, 0.9);
    r.wline(wx - 0.6, wy - 0.2, zz, [k, -k, 0], [k, k, 0], '#7A7264', 1.2, 0.9);
    r.wline(wx - 0.6, wy - 0.2, zz, [k, k, 0], [-k, k, 0], '#7A7264', 1.2, 0.9);
    r.wline(wx - 0.6, wy - 0.2, zz, [-k, k, 0], [-k, -k, 0], '#7A7264', 1.2, 0.9);
  }
  // 三向拉索 + 地锚
  for (const g of [[-2.2, 1.4], [1.9, -1.3], [1.2, 2.4]]) {
    cableLine(r, wx - 0.6, wy - 0.2, 0.6 + h, wx + g[0], wy + g[1], 0.16, 0.1, '#57534A', 1.1);
    r.box(wx + g[0], wy + g[1], 0.16, 0.22, 0.22, 0.2, '#7A7264',
      { outline: '#4E483E', outlineWidth: 0.6, shadowAO: false });
  }
  // 塔架爬梯
  ladder(r, wx - 0.32, wy - 0.88, 0.5, 0.6 + h - 0.35, 0.22, '#7E7666');
  // 风轮
  const hubZ = 0.6 + h + 0.12;
  const hub = r.worldToScreen(wx - 0.6, wy - 0.2, hubZ);
  ctx.save();
  ctx.translate(hub.x, hub.y);
  const rot = (r.time || 0) * 0.9;
  ctx.strokeStyle = '#6E6A5E';
  ctx.lineWidth = 2.2 * z;
  for (let i = 0; i < 12; i++) {
    const a = rot + i * Math.PI / 6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * 26 * z, Math.sin(a) * 26 * z);
    ctx.stroke();
  }
  ctx.strokeStyle = '#8A8578';
  ctx.lineWidth = 1.4 * z;
  ctx.beginPath();
  ctx.arc(0, 0, 26 * z, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#4A463C';
  ctx.beginPath();
  ctx.arc(0, 0, 4 * z, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // 尾舵
  r.box(wx + 0.65, wy + 0.5, hubZ - 0.1, 0.08, 0.8, 0.9, '#7A7464',
    { outline: '#4E483E', outlineWidth: 0.9, shadowAO: false });
  // 水槽
  r.box(wx + 1.25, wy + 1.55, 0.16, 1.6, 0.7, 0.42, '#8E8576', { outline: '#5E5648' });
  r.box(wx + 1.25, wy + 1.55, 0.5, 1.46, 0.58, 0.06, 'rgba(70,140,170,0.75)',
    { shadowAO: false, rim: false });
  // 出水管 + 阀门 + 溢流管
  r.wline(wx, wy, 0.2, [0.2, 0, 0.5], [1.2, 1.25, 0.34], '#8E8576', 2, 0.9);
  valveWheel(r, wx + 0.72, wy + 0.65, 0.44);
  pipeRun(r, wx + 1.72, wy + 1.3, 0.28, wx + 2.05, wy + 1.85, 0.06, '#8E8576', 1.8, 1);
};

// 军事检查站：岗亭 + 沙袋 + 起落杆 + 瞭望塔
RENDERERS.checkpoint = function (r, wx, wy, hsx, hsy) {
  const ctx = r.ctx, z = r.camZoom;
  // 岗亭
  r.box(wx - 1.0, wy - 0.6, 0.16, 1.5, 1.4, 2.0, '#B0A88E', { outline: '#6E6650' });
  r.roofFlat(wx - 1.0, wy - 0.6, 2.16, 1.7, 1.6, '#7E7460',
    { thickness: 0.12, parapetHeight: 0.16 });
  panelY(r, wx - 1.0, wy - 0.6, 0.7, 0, 0.9, 0.9, 0.6, '#3A4A4E', '#26343A');
  // 沙袋墙
  for (let i = 0; i < 5; i++) {
    r.box(wx + 0.1 + i * 0.5, wy + 1.0, 0.16, 0.5, 0.36, 0.3,
      i % 2 ? '#B8A179' : '#A68F68', { outline: '#7E6A4C', outlineWidth: 0.7, rim: false });
  }
  // 起落杆
  r.box(wx + 0.8, wy + 0.25, 0.16, 0.12, 0.12, 1.1, '#5E5A50',
    { outline: '#3E3A32', outlineWidth: 0.8, shadowAO: false });
  const bp = r.worldToScreen(wx + 0.8, wy + 0.25, 1.12);
  ctx.save();
  ctx.translate(bp.x, bp.y);
  ctx.rotate(0.08);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? '#2E2A22' : '#D8B23A';
    ctx.fillRect(i * 9 * z, -2.5 * z, 9 * z, 5 * z);
  }
  ctx.strokeStyle = '#3A3428';
  ctx.lineWidth = 1;
  ctx.strokeRect(0, -2.5 * z, 54 * z, 5 * z);
  ctx.restore();
  // 起落杆配重 + 铰链
  r.box(wx + 0.3, wy + 0.25, 0.5, 0.26, 0.26, 0.3, '#4E4A42',
    { outline: '#2E2A24', outlineWidth: 0.8, shadowAO: false });
  r.box(wx + 0.8, wy + 0.25, 0.98, 0.18, 0.18, 0.18, '#4E4A42',
    { outline: '#2E2A24', outlineWidth: 0.7, shadowAO: false });
  // 瞭望塔
  const tx = wx + 1.55, ty = wy - 0.95;
  r.box(tx, ty, 0.16, 0.9, 0.9, 2.4, '#8E8676', { outline: '#5E5648' });
  r.box(tx, ty, 2.56, 1.2, 1.2, 0.8, '#9A9182', { outline: '#5E5648' });
  r.roofPyramid(tx, ty, 3.36, 1.45, 1.45, 0.6, '#6E7A6C', {});
  // 塔身爬梯
  ladder(r, tx + 0.48, ty + 0.52, 0.2, 2.56, 0.22, '#6E6658');
  // 探照灯与塔顶电缆
  r.box(tx - 0.45, ty + 0.55, 3.1, 0.28, 0.28, 0.22, '#4E4A40', { shadowAO: false });
  cableLine(r, tx - 0.35, ty + 0.55, 3.1, wx - 1.0, wy - 0.34, 2.16, 0.35, '#2A2E30', 1.2);
  // 岗亭屋顶护栏 + 落水管
  railLine(r, wx - 1.78, wy - 1.28, wx - 0.22, wy - 1.28, 2.28, 0.4, '#7A7264', 0.5);
  r.wline(wx, wy, 0.16, [-1.72, 0.1, 0], [-1.72, 0.1, 2.16], '#6E6658', 1.6);
  // 岗亭侧面的进线管
  pipeRun(r, wx - 1.72, wy - 0.2, 2.1, wx - 1.28, wy + 0.4, 1.7, '#7A7264', 1.8, 1);
  // 铁丝网 + 顶部刺线
  for (let i = 0; i < 4; i++) {
    r.wline(wx, wy, 0.16, [-2.0 + i * 0.5, 1.55, 0], [-2.0 + i * 0.5, 1.55, 0.9], '#7A7468', 1.2, 0.8);
  }
  r.wline(wx, wy, 0.16, [-2.0, 1.55, 0.9], [-0.5, 1.55, 0.9], '#8A8478', 1, 0.75);
  r.wline(wx, wy, 0.16, [-2.0, 1.55, 1.0], [-0.5, 1.55, 1.0], 'rgba(150,150,140,0.55)', 1, 0.7);
};

// 混凝土搅拌站：双筒仓 + 主机房 + 斜输送带
RENDERERS.concrete_plant = function (r, wx, wy, hsx, hsy) {
  const ctx = r.ctx, z = r.camZoom;
  // 水泥筒仓
  for (const o of [[-1.45, -0.7], [-0.55, -0.95]]) {
    r.cylinder(wx + o[0], wy + o[1], 0.16, 0.62, 3.2, '#B4AE9E');
    r.cylinder(wx + o[0], wy + o[1], 3.36, 0.5, 0.35, '#9E9788');
    r.box(wx + o[0], wy + o[1], 1.3, 1.34, 1.34, 0.08, '#98917F',
      { shadowAO: false, rim: false });
  }
  // 主机房
  r.box(wx + 0.35, wy + 0.62, 0.16, 2.0, 1.7, 1.5, '#A8A292', { outline: '#6E6858' });
  r.roofFlat(wx + 0.35, wy + 0.62, 1.66, 2.2, 1.9, '#7E7A6C',
    { thickness: 0.1, parapetHeight: 0.12 });
  // 筒仓顶检修栏杆 + 爬梯
  for (const o of [[-1.45, -0.7], [-0.55, -0.95]]) {
    railLine(r, wx + o[0] - 0.55, wy + o[1] + 0.62, wx + o[0] + 0.55, wy + o[1] + 0.62,
      3.4, 0.38, '#9A9182', 0.45);
    railLine(r, wx + o[0] + 0.55, wy + o[1] - 0.5, wx + o[0] + 0.55, wy + o[1] + 0.62,
      3.4, 0.38, '#9A9182', 0.45);
  }
  ladder(r, wx - 0.86, wy - 0.78, 0.2, 3.3, 0.24, '#8A8474');
  // 筒仓出料管 + 阀门
  pipeRun(r, wx - 1.45, wy - 0.2, 0.62, wx - 0.62, wy + 0.32, 1.28, '#8E8A7C', 2.4, 2);
  pipeRun(r, wx - 0.62, wy + 0.32, 1.28, wx + 0.1, wy + 0.5, 1.5, '#8E8A7C', 2.2, 1);
  valveWheel(r, wx - 1.02, wy + 0.06, 0.94);
  // 主机房屋顶护栏
  railLine(r, wx - 0.68, wy + 1.52, wx + 1.38, wy + 1.52, 1.76, 0.4, '#7E7A6C', 0.52);
  railLine(r, wx + 1.38, wy - 0.32, wx + 1.38, wy + 1.52, 1.76, 0.4, '#7E7A6C', 0.52);
  // 斜置输送带
  r.poly([
    r.worldToScreen(wx + 2.3, wy + 1.45, 0.3),
    r.worldToScreen(wx + 2.3, wy + 0.85, 0.3),
    r.worldToScreen(wx + 0.05, wy + 0.0, 3.05),
    r.worldToScreen(wx + 0.05, wy - 0.6, 3.05)
  ], '#5E5A50', { stroke: '#3E3A32', lineWidth: 1 });
  // 料斗
  r.box(wx + 2.15, wy + 1.32, 0.3, 1.0, 1.0, 0.9, '#8E8A7C', { outline: '#5A5648' });
  // 输送带侧护栏（斜向立柱 + 扶手）
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    const px = 2.3 + (0.05 - 2.3) * t;
    const py = 1.2 + (0.0 - 1.2) * t;
    const pz = 0.34 + (3.05 - 0.34) * t;
    r.wline(wx, wy, 0, [px, py, pz], [px, py, pz + 0.36], '#6E6A5E', 1.2, 0.85);
  }
  r.wline(wx, wy, 0, [2.3, 1.2, 0.7], [0.05, 0.0, 3.41], '#6E6A5E', 1.4, 0.85);
  // 料斗电缆与气管
  cableLine(r, wx + 2.5, wy + 1.05, 1.2, wx + 1.5, wy + 2.05, 0.3, 0.2, '#2A2E30', 1.2);
  r.wline(wx, wy, 0.9, [2.5, 1.5, 0], [2.5, 1.75, 0.2], '#6E7478', 1.8);
  // 混凝土堆
  const cp = r.worldToScreen(wx + 1.9, wy + 2.0, 0.06);
  ctx.save();
  ctx.fillStyle = '#B8B0A0';
  ctx.beginPath();
  ctx.ellipse(cp.x, cp.y, 24 * z, 12 * z, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // 备用轮胎
  r.tires(wx - 2.15, wy + 1.45, 0.16, 3);
};

// ============================================================
// 第三批新增建筑渲染器（高难度地标）
// ============================================================


module.exports = RENDERERS;
