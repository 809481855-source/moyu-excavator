// ============================================================
// 第一批新增建筑渲染器：废墟 / 诊所 / 服务区 / 农药仓库 /
// 输油管 / 油罐 / 校车
// ============================================================
const { UI } = require('../../../ui/uiTheme.js');
const { RENDERERS } = require('../types.js');
const {
  panelY, panelX, windowY, windowX, frontShown, claddingY, claddingX,
  corrugationY, railLine, cableLine, pipeRun, valveWheel, ladder
} = require('../prims.js');
const { roofKit, yardClutter, wallKit } = require('../shared.js');

// 房屋废墟：断墙 + 残梁 + 瓦砾
// 此前无映射，会落到 RENDERERS.shop 兜底，导致废墟被画成完好的便利店（明显穿帮）
RENDERERS.house_ruin = function (r, wx, wy, hsx, hsy) {
  const wallD = '#5E5346', wall = '#8C8174', inner = '#241C14';
  const wood = '#6B4A2C', woodD = '#4A3018', rubble = '#9A8F80';

  // 残破地基
  r.box(wx, wy, 0, this.sx + 0.28, this.sy + 0.28, 0.12, '#9C9384',
    { outline: '#6E6558', outlineWidth: 1, shadowAO: false, rim: false });
  // 塌陷的室内地面
  r.box(wx, wy, 0.12, this.sx - 0.34, this.sy - 0.34, 0.03, inner,
    { outline: '#15100B', outlineWidth: 0.8, shadowAO: false, rim: false });

  // 后墙：残高 0.82，顶部呈阶梯状崩塌
  r.box(wx, wy - hsy + 0.09, 0.15, this.sx, 0.18, 0.82, wall,
    { outline: wallD, outlineWidth: 0.9 });
  r.box(wx - hsx * 0.34, wy - hsy + 0.09, 0.97, this.sx * 0.3, 0.18, 0.2, wall,
    { outline: wallD, outlineWidth: 0.9 });
  r.box(wx + hsx * 0.42, wy - hsy + 0.09, 0.97, this.sx * 0.16, 0.18, 0.13, wall,
    { outline: wallD, outlineWidth: 0.9 });

  // 右墙：只剩半截
  r.box(wx + hsx - 0.09, wy, 0.15, 0.18, this.sy, 0.54, wall,
    { outline: wallD, outlineWidth: 0.9 });
  r.box(wx + hsx - 0.09, wy - hsy * 0.34, 0.69, 0.18, this.sy * 0.28, 0.16, wall,
    { outline: wallD, outlineWidth: 0.9 });

  // 前墙：仅留墙角一段
  r.box(wx - hsx + 0.16, wy + hsy - 0.09, 0.15, 0.3, 0.18, 0.34, wall,
    { outline: wallD, outlineWidth: 0.9 });

  // 坍塌的屋梁：横搭在断墙之间
  r.box(wx, wy - hsy * 0.18, 0.86, this.sx * 0.78, 0.08, 0.09, wood,
    { outline: woodD, outlineWidth: 0.8, shadowAO: false });
  r.box(wx + hsx * 0.14, wy + hsy * 0.3, 0.6, this.sx * 0.5, 0.07, 0.08, woodD,
    { outline: '#2E1D0E', outlineWidth: 0.8, shadowAO: false });

  // 瓦砾堆：按坐标确定性散布，每栋废墟形态都不同
  const seed = Math.abs(Math.sin(wx * 12.9898 + wy * 78.233)) % 1;
  for (let i = 0; i < 5; i++) {
    const a = (i + seed) * 2.399;
    const rr = 0.25 + ((i * 0.37 + seed) % 1) * 0.6;
    const bx = wx + Math.cos(a) * hsx * rr;
    const by = wy + Math.sin(a) * hsy * rr;
    const s = 0.12 + ((i * 0.53 + seed) % 1) * 0.16;
    r.box(bx, by, 0.13, s, s * 0.8, s * 0.55, rubble,
      { outline: '#6B6255', outlineWidth: 0.7, shadowAO: false, rim: false });
  }
};

// ============================================================
// 新增建筑渲染器：复用旧渲染器，再叠加能一眼认出的标识
// ============================================================

// 废弃诊所：便利店 + 屋顶红十字灯箱
RENDERERS.clinic = function (r, wx, wy, hsx, hsy) {
  RENDERERS.shop.call(this, r, wx, wy, hsx, hsy);
  const ctx = r.ctx, z = r.camZoom;
  // 灯箱支架
  r.box(wx + hsx * 0.15, wy - hsy - 0.05, this.height - 0.02, 0.08, 0.08, 0.44, '#6E665A',
    { outline: '#4E483E', outlineWidth: 0.7, shadowAO: false });
  const p = r.worldToScreen(wx + hsx * 0.15, wy - hsy - 0.05, this.height + 0.42);
  const w = 26 * z, h = 22 * z;
  ctx.save();
  ctx.fillStyle = '#E9E3D5';
  ctx.strokeStyle = '#8C8474';
  ctx.lineWidth = 1.4;
  ctx.fillRect(p.x - w / 2, p.y - h / 2, w, h);
  ctx.strokeRect(p.x - w / 2, p.y - h / 2, w, h);
  ctx.fillStyle = '#C63E2C';
  ctx.fillRect(p.x - 2.6 * z, p.y - 8 * z, 5.2 * z, 16 * z);
  ctx.fillRect(p.x - 8 * z, p.y - 2.6 * z, 16 * z, 5.2 * z);
  ctx.restore();
  if (r.nightK > 0.25) r.windowGlow(wx + hsx * 0.15, wy - hsy, this.height + 0.42, 0.8);
  // 入口坡道扶手
  railLine(r, wx - 0.8, wy + hsy + 0.55, wx + 0.55, wy + hsy + 0.55, 0.16, 0.42, '#7E8C94', 0.55);
  // 外挂空调机组
  if (frontShown(r)) r.acUnit(wx + hsx * 0.55, wy + hsy + 0.28, 0, 0.32);
  // 灯箱供电电缆
  cableLine(r, wx + hsx * 0.15, wy - hsy - 0.05, this.height + 0.26,
    wx + hsx * 0.5, wy - hsy + 0.6, this.height - 0.06, 0.08, '#2A2E30', 1.2);
};

// 沙埋服务区：路边餐厅 + 半埋沙堆 + 歪倒招牌
RENDERERS.rest_stop = function (r, wx, wy, hsx, hsy) {
  RENDERERS.diner.call(this, r, wx, wy, hsx, hsy);
  // 前墙根堆积的沙
  r.poly([
    r.worldToScreen(wx - hsx, wy + hsy, 0.02),
    r.worldToScreen(wx + hsx, wy + hsy, 0.02),
    r.worldToScreen(wx + hsx * 0.9, wy + hsy - 0.9, 0.42),
    r.worldToScreen(wx - hsx * 0.85, wy + hsy - 0.7, 0.3)
  ], '#C6A87A', { stroke: '#A88C60', lineWidth: 0.9 });
  // 歪掉的立柱招牌
  if (frontShown(r)) {
    const sp = r.worldToScreen(wx + hsx + 0.5, wy + hsy - 0.2, 1.5);
    const ctx = r.ctx, z = r.camZoom;
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.rotate(0.16);
    ctx.fillStyle = '#5E5040';
    ctx.fillRect(-2 * z, 0, 4 * z, 24 * z);
    ctx.fillStyle = '#C9B183';
    ctx.strokeStyle = '#7A6440';
    ctx.lineWidth = 1.2;
    ctx.fillRect(-13 * z, -13 * z, 26 * z, 16 * z);
    ctx.strokeRect(-13 * z, -13 * z, 26 * z, 16 * z);
    ctx.fillStyle = '#6E4A22';
    ctx.font = UI.font((9 * z), true, '"PingFang SC", sans-serif');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('服务区', 0, -5 * z);
    ctx.restore();
  }
  // 被沙埋的车道木桩护栏
  for (let i = 0; i < 4; i++) {
    r.wline(0, 0, 0, [wx - hsx + 0.4 + i * 0.88, wy + hsy + 1.55, 0.02],
      [wx - hsx + 0.4 + i * 0.88, wy + hsy + 1.55, 0.56], '#6E5A3E', 1.6);
  }
  r.wline(0, 0, 0, [wx - hsx + 0.4, wy + hsy + 1.55, 0.5],
    [wx + hsx - 0.24, wy + hsy + 1.55, 0.5], '#7A6442', 1.2, 0.9);
  // 招牌立柱斜撑 + 供电电缆
  r.wline(0, 0, 0, [wx + hsx + 0.5, wy + hsy - 0.02, 0.16],
    [wx + hsx + 0.5, wy + hsy - 0.2, 0.95], '#5E5040', 1.6);
  cableLine(r, wx + hsx + 0.5, wy + hsy - 0.2, 1.32, wx + hsx - 0.32, wy + hsy + 0.1, 0.9,
    0.18, '#2A2E30', 1.2);
};

// 农药仓库：仓库 + 绿色药剂桶 + 警示三角
RENDERERS.pesticide_depot = function (r, wx, wy, hsx, hsy) {
  RENDERERS.warehouse.call(this, r, wx, wy, hsx, hsy);
  r.barrel(wx + hsx - 0.5, wy + hsy + 0.15, 0, '#4E7A3E');
  r.barrel(wx + hsx - 1.1, wy + hsy + 0.35, 0, '#5E8A46');
  if (frontShown(r)) {
    const p = r.worldToScreen(wx, wy + hsy + 0.01, 1.0);
    const ctx = r.ctx, z = r.camZoom;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = '#D8B23A';
    ctx.strokeStyle = '#4A3A14';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -10 * z); ctx.lineTo(9 * z, 7 * z); ctx.lineTo(-9 * z, 7 * z);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2A2418';
    ctx.font = UI.font((9 * z), true, 'sans-serif');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('☠', 0, 1 * z);
    ctx.restore();
  }
  // 药剂桶区的围栏 + 集液沟
  railLine(r, wx + hsx - 1.55, wy + hsy + 0.8, wx + hsx - 0.05, wy + hsy + 0.8, 0.16, 0.45, '#8A7A4E', 0.5);
  railLine(r, wx + hsx - 1.55, wy + hsy - 0.05, wx + hsx - 1.55, wy + hsy + 0.8, 0.16, 0.45, '#8A7A4E', 0.5);
  r.box(wx + hsx - 0.8, wy + hsy + 0.6, 0.02, 1.5, 0.12, 0.06, '#5E6658',
    { shadowAO: false, rim: false, outline: '#3E463A', outlineWidth: 0.5 });
  // 从仓库接出的加药管
  pipeRun(r, wx + hsx - 0.15, wy + hsy, 0.95, wx + hsx - 0.72, wy + hsy + 0.5, 0.4,
    '#5E7A46', 1.8, 1);
  valveWheel(r, wx + hsx - 0.42, wy + hsy + 0.24, 0.7, '#4E7A3E');
};

// 输油管节点：农具棚外壳 + 地面输油管 + 阀门
RENDERERS.pipe_node = function (r, wx, wy, hsx, hsy) {
  RENDERERS.shed.call(this, r, wx, wy, hsx, hsy);
  // 沿 x 方向的粗管道
  r.box(wx, wy + hsy + 0.55, 0.22, this.sx + 0.9, 0.34, 0.34, '#8E7A5E',
    { outline: '#5E4E3A', outlineWidth: 1 });
  r.box(wx, wy + hsy + 0.55, 0.56, this.sx + 0.9, 0.16, 0.06, 'rgba(220,190,140,0.35)',
    { shadowAO: false, rim: false });
  // 阀门轮
  const p = r.worldToScreen(wx - hsx - 0.1, wy + hsy + 0.55, 0.75);
  const ctx = r.ctx, z = r.camZoom;
  ctx.save();
  ctx.strokeStyle = '#B8483A';
  ctx.lineWidth = 2 * z;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 6.5 * z, 0, Math.PI * 2);
  ctx.moveTo(p.x - 6.5 * z, p.y); ctx.lineTo(p.x + 6.5 * z, p.y);
  ctx.moveTo(p.x, p.y - 6.5 * z); ctx.lineTo(p.x, p.y + 6.5 * z);
  ctx.stroke();
  ctx.restore();
  // 管道支墩
  for (const u of [-hsx + 0.25, 0, hsx - 0.25]) {
    r.wline(0, 0, 0, [wx + u, wy + hsy + 0.55, 0.02], [wx + u, wy + hsy + 0.55, 0.24],
      '#6E6658', 2.6);
  }
  // 并行支管 + 端部法兰
  pipeRun(r, wx - hsx - 0.55, wy + hsy + 0.78, 0.58, wx + hsx + 0.85, wy + hsy + 0.78, 0.58,
    '#7A6A50', 1.6, 3);
  r.wline(0, 0, 0, [wx - hsx - 0.57, wy + hsy + 0.55, 0.26], [wx - hsx - 0.57, wy + hsy + 0.55, 0.74],
    '#5E4E3A', 3);
  // 压力表
  const gp = r.worldToScreen(wx + hsx * 0.45, wy + hsy + 0.55, 0.8);
  ctx.save();
  ctx.beginPath();
  ctx.arc(gp.x, gp.y, 3.4 * z, 0, Math.PI * 2);
  ctx.fillStyle = '#E4DCC6';
  ctx.fill();
  ctx.strokeStyle = '#5E4E3A';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(gp.x, gp.y);
  ctx.lineTo(gp.x + 1.8 * z, gp.y - 2 * z);
  ctx.stroke();
  ctx.restore();
};

// 地下油罐：加油站外壳 + 半埋油罐 + 手摇泵
RENDERERS.fuel_cistern = function (r, wx, wy, hsx, hsy) {
  RENDERERS.gas.call(this, r, wx, wy, hsx, hsy);
  // 半埋的卧式油罐
  r.obox(wx - hsx - 0.7, wy + hsy + 0.2, 0.05, 2.6, 1.0, 0.75, 0.12, '#9A8A6E',
    { outline: '#6A5C46', outlineWidth: 1 });
  // 露出的罐顶锈斑
  r.poly([
    r.worldToScreen(wx - hsx - 1.3, wy + hsy + 0.2, 0.8),
    r.worldToScreen(wx - hsx - 0.4, wy + hsy + 0.1, 0.8),
    r.worldToScreen(wx - hsx - 0.6, wy + hsy + 0.5, 0.72),
    r.worldToScreen(wx - hsx - 1.5, wy + hsy + 0.6, 0.72)
  ], 'rgba(168,96,52,0.35)');
  // 手摇泵
  r.box(wx - hsx - 2.2, wy + hsy + 0.4, 0, 0.22, 0.22, 0.9, '#4E5A5E',
    { outline: '#2E383C', outlineWidth: 1 });
  const p = r.worldToScreen(wx - hsx - 2.2, wy + hsy + 0.4, 1.0);
  const ctx = r.ctx, z = r.camZoom;
  ctx.save();
  ctx.strokeStyle = '#8E989C';
  ctx.lineWidth = 1.8 * z;
  ctx.beginPath();
  ctx.moveTo(p.x - 5 * z, p.y); ctx.lineTo(p.x + 5 * z, p.y - 4 * z);
  ctx.stroke();
  ctx.restore();
  // 罐体呼吸立管 + 管帽
  pipeRun(r, wx - hsx - 1.05, wy + hsy + 0.25, 0.74, wx - hsx - 1.05, wy + hsy + 0.25, 1.55,
    '#8E8272', 2, 1);
  r.cylinder(wx - hsx - 1.05, wy + hsy + 0.25, 1.55, 0.12, 0.09, '#6E6454');
  r.cylinder(wx - hsx - 1.05, wy + hsy + 0.25, 1.64, 0.17, 0.05, '#565044');
  // 罐体到加油机的地面输油管
  pipeRun(r, wx - hsx - 0.1, wy + hsy + 0.6, 0.32, wx + 1.3, wy + hsy + 0.2, 0.32,
    '#8E8272', 2, 2);
  // 防溢围堰
  r.box(wx - hsx - 1.9, wy + hsy + 0.75, 0.16, 2.7, 0.16, 0.18, '#A89A82',
    { outline: '#6E6450', outlineWidth: 0.7, rim: false });
  r.box(wx - hsx - 3.2, wy + hsy + 0.1, 0.16, 0.16, 1.4, 0.18, '#A89A82',
    { outline: '#6E6450', outlineWidth: 0.7, rim: false });
  // 手摇泵软管
  cableLine(r, wx - hsx - 2.2, wy + hsy + 0.4, 0.82, wx - hsx - 2.75, wy + hsy + 0.95, 0.12,
    0.16, '#3A3A38', 1.6);
};

// 校车残骸：黄色车身 + 黑腰线 + 破窗
RENDERERS.school_bus = function (r, wx, wy, hsx, hsy) {
  const ang = 0.16;
  const P = (u, v, z) => r.localPoint(wx, wy, ang, u, v, z);
  const ctx = r.ctx, z = r.camZoom;
  r.shadow(wx, wy, 1.75, 0.95, 0.42);
  // 车身
  r.obox(wx, wy, 0.22, 3.0, 1.9, 1.0, ang, '#D9A63C',
    { outline: '#9A7220', outlineWidth: 1.1 });
  // 车顶
  r.obox(wx, wy, 1.22, 2.9, 1.78, 0.1, ang, '#C8983A',
    { outline: '#8E6C22', outlineWidth: 0.9, shadowAO: false });
  // 两侧的车窗与黑色腰线
  for (const v of [-0.96, 0.96]) {
    for (let i = -2; i <= 2; i++) {
      r.poly([
        P(i * 0.52 - 0.2, v, 0.64), P(i * 0.52 + 0.2, v, 0.64),
        P(i * 0.52 + 0.2, v, 1.02), P(i * 0.52 - 0.2, v, 1.02)
      ], i === 1 ? '#1E262A' : '#3E4A50', { stroke: '#2A3438', lineWidth: 0.8 });
    }
    r.poly([
      P(-1.5, v, 0.38), P(1.5, v, 0.38),
      P(1.5, v, 0.46), P(-1.5, v, 0.46)
    ], '#2A2620');
  }
  // 车轮
  ctx.save();
  ctx.fillStyle = '#2C2824';
  const ca = Math.cos(ang), sa = Math.sin(ang);
  for (const u of [-0.95, 0.95]) {
    for (const v of [-0.95, 0.95]) {
      const p = r.worldToScreen(wx + ca * u - sa * v, wy + sa * u + ca * v, 0.24);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 4.6 * z, 6.4 * z, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 车头撞瘪的凹陷
  const hp = r.worldToScreen(wx + ca * 1.52, wy + sa * 1.52, 0.6);
  ctx.fillStyle = 'rgba(120,78,26,0.55)';
  ctx.beginPath();
  ctx.ellipse(hp.x, hp.y, 5 * z, 9 * z, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // 车顶警示灯
  for (const u of [-0.95, 0.95]) {
    r.obox(wx + u, wy, 1.32, 0.16, 0.16, 0.13, ang, '#B8442E',
      { outline: '#7A2A1E', outlineWidth: 0.6, shadowAO: false });
  }
  // 车顶通风格栅
  r.obox(wx - 0.5, wy, 1.32, 0.66, 1.1, 0.05, ang, '#8E8A80',
    { outline: '#605C54', outlineWidth: 0.6, shadowAO: false, rim: false });
  for (let i = 0; i < 4; i++) {
    const gu = -0.75 + i * 0.17;
    r.wline(0, 0, 1.37, [ca * gu - sa * -0.5, sa * gu + ca * -0.5, 0],
      [ca * gu - sa * 0.5, sa * gu + ca * 0.5, 0], 'rgba(70,68,62,0.6)', 1);
  }
  // 尾部排气管 + 车头后视镜支架
  r.wline(0, 0, 0, [ca * -1.45 - sa * 0.9, sa * -1.45 + ca * 0.9, 0.3],
    [ca * -1.45 - sa * 0.9, sa * -1.45 + ca * 0.9, 1.52], '#4E4A42', 2);
  r.wline(0, 0, 0, [ca * 1.34 - sa * -0.98, sa * 1.34 + ca * -0.98, 1.0],
    [ca * 1.5 - sa * -1.14, sa * 1.5 + ca * -1.14, 1.3], '#4E4A42', 1.4);
  r.wline(0, 0, 0, [ca * 1.34 - sa * 0.98, sa * 1.34 + ca * 0.98, 1.0],
    [ca * 1.5 - sa * 1.14, sa * 1.5 + ca * 1.14, 1.3], '#4E4A42', 1.4);
};

module.exports = RENDERERS;
