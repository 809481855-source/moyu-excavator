// ============================================================
// 基础建筑渲染器（下）
// ============================================================
const { PALETTE } = require('../../../engine/renderer.js');
const {
  panelY, panelX, windowY, windowX, frontShown, claddingY, claddingX,
  corrugationY, railLine, cableLine, pipeRun, valveWheel, ladder
} = require('../prims.js');
const { roofKit, yardClutter, wallKit } = require('../shared.js');

module.exports = {
  // ---------- 房屋废墟 / 加油站 / 飞机 / 高铁 / 农具棚 ----------
  ruin(r, wx, wy, hsx, hsy) {
    const w = '#B39A78';
    const V = this.variant;
    // 主墙（矮）
    r.box(wx, wy, 0.16, this.sx, this.sy, 1.0, w, { outline: '#7E6A4E' });
    claddingY(r, wx, wy, hsy, hsx, 0.16, 1.16, 0.3, '#7E6A4E');
    // 残破上墙：每栋的残墙位置不同（左 / 右 / 前后两段）
    if (V === 1 || V === 4) {
      r.box(wx + 0.4, wy, 1.16, this.sx * 0.5, this.sy, 0.68, '#A88E6C',
        { outline: '#7E6A4E' });
    } else if (V === 2 || V === 5) {
      r.box(wx - 0.4, wy, 1.16, this.sx * 0.42, this.sy, 0.82, '#A88E6C',
        { outline: '#7E6A4E' });
      r.box(wx + 0.55, wy - 0.4, 1.16, this.sx * 0.28, this.sy * 0.6, 0.5, '#A1866A',
        { outline: '#7E6A4E' });
    } else {
      r.box(wx - 0.35, wy, 1.16, this.sx * 0.55, this.sy, 0.75, '#A88E6C',
        { outline: '#7E6A4E' });
    }
    // 破洞
    panelY(r, wx, wy, hsy + 0.004, V % 2 ? -0.5 : 0.5, 0.4, 0.7, 0.6, '#2A2018');
    // 断裂屋顶板
    if (V !== 3) {
      r.wpoly(wx, wy, 0, [
        [-hsx, hsy, 1.95], [hsx * 0.3, hsy, 1.7], [hsx * 0.3, 0, 1.95], [-hsx, 0, 2.2]
      ], '#9A6A47', { stroke: '#6E4A31', lineWidth: 1.2 });
    }
    // 掉落的瓦片 / 碎砖
    for (let i = 0; i < 4 + (V % 3); i++) {
      const a = i * 1.3;
      r.box(wx + Math.cos(a) * 1.6, wy + Math.sin(a) * 1.10, 0.16, 0.22, 0.16, 0.1, '#8E6E4C',
        { outline: '#6A4E32', outlineWidth: 0.8, shadowAO: false, rim: false });
    }
    // 裸露钢筋
    r.wline(wx - 0.35 + hsx * 0.3, wy, 0, [0, 0, 0.6], [0.1, 0, 0.95], '#6A5A4A', 1.6);
    // 每栋废墟的「遗留物」不同
    if (V === 2) {
      // 半埋的车头
      r.obox(wx + hsx + 0.75, wy + hsy + 0.35, 0.02, 1.5, 0.9, 0.5, 0.3, '#8A8272',
        { outline: '#5E5648', outlineWidth: 1 });
      r.poly([
        r.worldToScreen(wx + hsx + 0.2, wy + hsy + 0.6, 0.5),
        r.worldToScreen(wx + hsx + 1.2, wy + hsy + 0.5, 0.5),
        r.worldToScreen(wx + hsx + 1.1, wy + hsy + 0.2, 0.02),
        r.worldToScreen(wx + hsx + 0.3, wy + hsy + 0.25, 0.02)
      ], 'rgba(150,132,102,0.55)');
    } else if (V === 4) {
      // 残墙里长出的枯树
      r.wline(wx, wy, 1.6, [-hsx * 0.4, 0.2, 0], [-hsx * 0.5, 0.35, 1.1], '#6E5236', 2.2);
      for (let i = 0; i < 4; i++) {
        r.wline(wx, wy, 2.2 + i * 0.1, [-hsx * 0.5, 0.35, 0],
          [-hsx * 0.5 + (i % 2 ? 0.34 : -0.3), 0.42, 0.34], '#6E5236', 1.2);
      }
    } else if (V === 5) {
      // 坍塌的二楼楼板斜靠
      r.wpoly(wx, wy, 0, [
        [-hsx * 0.9, hsy * 0.2, 0.35], [hsx * 0.15, hsy, 0.12],
        [hsx * 0.2, -hsy * 0.2, 0.9], [-hsx * 0.7, -hsy * 0.1, 1.2]
      ], 'rgba(180,166,140,0.9)', { stroke: '#7E6A4E', lineWidth: 1.1 });
    }
  },

  // ---------- 加油站 ----------
  gas(r, wx, wy, hsx, hsy) {
    const V = this.variant;
    // 便利店小屋
    r.box(wx - 1.1, wy - 0.6, 0.16, 2.2, 1.9, 1.9, '#B98E62', { outline: '#87653F' });
    windowY(r, wx - 1.1, wy - 0.6, 0.95, 0, 0.6, 1.2, 0.7);
    r.roofFlat(wx - 1.1, wy - 0.6, 2.06, 2.2, 1.9, '#8C9599', { parapetHeight: 0.22 });

    if (V === 1) {
      // 加油棚塌了：只剩两根柱子和斜挂的棚角
      r.cylinder(wx - 0.6, wy + 1.0, 0.16, 0.11, 2.3, '#C8CDD0');
      r.cylinder(wx + 1.3, wy + 1.0, 0.16, 0.11, 1.2, '#B8BEC2');
      r.wpoly(wx, wy, 2.1, [
        [-0.9, 0.05, 0], [1.35, -0.05, 0.15], [1.1, 1.0, 0.55], [-1.2, 1.0, 0.28]
      ], '#C8CDD0', { stroke: '#8E9698', lineWidth: 1.1 });
      r.wline(wx, wy, 0.16, [-0.6, 1.0, 2.2], [0.9, 1.0, 0.55], '#7E8488', 1.6);
    } else if (V === 5) {
      // 没有大棚：只在加油机上方架了一块铁皮
      r.cylinder(wx - 0.35, wy + 0.9, 0.16, 0.09, 2.0, '#9AA0A2');
      r.cylinder(wx + 0.55, wy + 0.9, 0.16, 0.09, 2.0, '#9AA0A2');
      r.box(wx + 0.1, wy + 0.9, 2.16, 1.7, 1.2, 0.1, '#B8BEC2',
        { outline: '#8E9698', outlineWidth: 1 });
    } else {
      // 加油棚
      for (const p of [[-0.6, 1.0], [1.3, 1.0]]) {
        r.cylinder(wx + p[0], wy + p[1], 0.16, 0.11, 2.3, '#C8CDD0');
      }
      r.box(wx + 0.35, wy + 1.0, 2.46, 3.0, 2.0, 0.26, '#D9DDDF', { outline: '#9AA2A6' });
      // 棚顶红条
      panelY(r, wx + 0.35, wy + 1.0, 1.0, 0, 2.62, 3.0, 0.16, '#C9483A');
    }

    // 加油机：两台 / 四台
    r.box(wx - 0.25, wy + 0.55, 0.16, 0.4, 0.32, 0.9, '#E2E6E8', { outline: '#9AA2A6' });
    r.box(wx + 0.35, wy + 0.55, 0.16, 0.4, 0.32, 0.9, '#E2E6E8', { outline: '#9AA2A6' });
    if (V === 0 || V === 3) {
      r.box(wx - 0.25, wy + 1.35, 0.16, 0.4, 0.32, 0.9, '#DDE1E4', { outline: '#9AA2A6' });
      r.box(wx + 0.35, wy + 1.35, 0.16, 0.4, 0.32, 0.9, '#DDE1E4', { outline: '#9AA2A6' });
    }
    // 加油机输油管 + 油枪软管 + 防撞柱
    pipeRun(r, wx + 0.05, wy + 0.62, 0.18, wx + 2.4, wy + 0.72, 0.12, '#9AA0A2', 1.8, 3);
    r.cylinder(wx + 2.4, wy + 0.72, 0.1, 0.24, 0.05, '#7E8284');
    r.cylinder(wx + 2.4, wy + 0.72, 0.15, 0.09, 0.08, '#8E9294');
    cableLine(r, wx - 0.25, wy + 0.72, 0.9, wx - 0.02, wy + 0.98, 0.42, 0.14, '#2E3234', 1.3);
    cableLine(r, wx + 0.35, wy + 0.72, 0.9, wx + 0.12, wy + 0.98, 0.42, 0.14, '#2E3234', 1.3);
    for (const u of [-0.62, 0.72]) {
      r.cylinder(wx + u, wy + 0.72, 0.16, 0.09, 0.52, '#C8A03A');
      r.cylinder(wx + u, wy + 0.72, 0.68, 0.115, 0.05, '#A8812A');
    }

    // 停加油机旁的车（部分实例）
    if (V === 2 || V === 4) {
      r.obox(wx + 0.15, wy + 1.5, 0.16, 2.0, 1.05, 0.55, 0.12, '#8C5A4A',
        { outline: '#5E3A2E', outlineWidth: 1 });
      r.obox(wx + 0.15, wy + 1.5, 0.71, 1.1, 0.95, 0.36, 0.12, '#9AA2A6',
        { outline: '#6E7478', outlineWidth: 0.9 });
    }

    // 立式招牌（夜里发光）
    r.box(wx + 2.15, wy + 1.85, 0.16, 0.16, 0.16, 2.55, '#8C9296',
      { outline: '#5E6468', shadowAO: false, rim: false });
    if (frontShown(r)) {
      const sp3 = r.worldToScreen(wx + 2.15, wy + 1.85, 2.72);
      const c3 = r.ctx;
      const pw = 30 * r.camZoom, phh = 20 * r.camZoom;
      c3.save();
      const lit = r.nightK > 0.25;
      c3.fillStyle = lit ? '#F6C064' : '#4A423A';
      c3.strokeStyle = '#E2C27A';
      c3.lineWidth = 1.4;
      c3.fillRect(sp3.x - pw / 2, sp3.y - phh / 2, pw, phh);
      c3.strokeRect(sp3.x - pw / 2, sp3.y - phh / 2, pw, phh);
      c3.fillStyle = lit ? '#3A2410' : '#D9C79C';
      c3.textAlign = 'center';
      c3.textBaseline = 'middle';
      c3.font = 'bold ' + (12 * r.camZoom) + 'px sans-serif';
      c3.fillText('GAS', sp3.x, sp3.y);
      c3.restore();
      if (lit) r.windowGlow(wx + 2.15, wy + 1.85, 2.72, 0.7);
    }

    // 警示条 + 道具
    r.warningStripes(wx - 0.25 + 0.2, wy + 0.55, 0.6, 0.32, 0.14, 1, 0);
    r.barrel(wx + 1.75, wy + 0.5, 0, V % 2 ? '#8C5A3C' : '#B8622E');
    r.tires(wx + 1.75, wy - 0.2, 0, 1 + (V % 3));
    // 漏油污渍
    if (V === 0 || V === 3) {
      const op = r.worldToScreen(wx + 0.05, wy + 0.95, 0.02);
      r.ctx.save();
      r.ctx.fillStyle = 'rgba(44,36,26,0.3)';
      r.ctx.beginPath();
      r.ctx.ellipse(op.x, op.y, 20 * r.camZoom, 9 * r.camZoom, 0, 0, Math.PI * 2);
      r.ctx.fill();
      r.ctx.restore();
    }
  },

  // ---------- 飞机机身残骸 ----------
  plane(r, wx, wy, hsx, hsy) {
    const ang = 0.52;
    const V = this.variant;
    const c = Math.cos(ang), s = Math.sin(ang);
    const C = (u, v) => ({ x: wx + u * c - v * s, y: wy + u * s + v * c });
    const P = (u, v, z) => r.localPoint(wx, wy, ang, u, v, z);

    // 整体投影
    r.shadow(wx + 0.3, wy - 0.3, 2.5, 1.7, 0.34);

    // 断裂机翼：带厚度的板件（先画，压在机身下）
    const wing1 = C(0.3, -1.6);
    r.obox(wing1.x, wing1.y, 0.12, 2.2, 2.1, 0.26, ang, '#A9B2B5', { outline: '#77828A' });
    const wing2 = C(0.3, 1.45);
    r.obox(wing2.x, wing2.y, 0.12, 2.2, 1.9, 0.26, ang, '#B1B9BC', { outline: '#77828A' });
    // 翼面污渍与蒙皮分缝
    r.poly([P(-0.5, -2.5, 0.39), P(1.2, -2.6, 0.38), P(1.2, -2.0, 0.38), P(-0.5, -1.9, 0.39)],
      'rgba(96,78,56,0.16)');
    r.poly([P(-0.6, 0.6, 0.39), P(1.2, 0.7, 0.38), P(1.2, 1.6, 0.38), P(-0.6, 1.5, 0.39)],
      'rgba(96,78,56,0.13)');
    for (let i = -1; i <= 1; i++) {
      r.poly([P(i * 0.65 - 0.02, -2.55, 0.39), P(i * 0.65 + 0.02, -2.55, 0.39),
        P(i * 0.65 + 0.02, -0.55, 0.39), P(i * 0.65 - 0.02, -0.55, 0.39)],
        'rgba(70,78,82,0.28)');
    }

    // 机身
    r.obox(wx, wy, 0.2, 3.9, 1.1, 1.0, ang, '#BFC7CA', { outline: '#828C90' });
    // 机身分缝（环形）
    for (let i = -2; i <= 1; i++) {
      r.poly([P(i * 0.9 - 0.015, -0.55, 0.28), P(i * 0.9 + 0.015, -0.55, 0.28),
        P(i * 0.9 + 0.015, -0.55, 1.16), P(i * 0.9 - 0.015, -0.55, 1.16)],
        'rgba(78,88,92,0.30)');
    }
    // 腹部积尘 / 锈迹
    r.poly([P(-1.9, -0.57, 0.22), P(1.6, -0.57, 0.22), P(1.6, -0.57, 0.44), P(-1.9, -0.57, 0.44)],
      'rgba(104,82,54,0.30)');
    r.poly([P(0.4, -0.58, 0.34), P(0.62, -0.58, 0.34), P(0.55, -0.58, 0.98), P(0.38, -0.58, 0.9)],
      'rgba(150,88,46,0.22)');
    r.poly([P(-1.3, -0.58, 0.3), P(-1.16, -0.58, 0.3), P(-1.22, -0.58, 0.72), P(-1.34, -0.58, 0.68)],
      'rgba(150,88,46,0.18)');

    // 蓝色腰线
    r.poly([P(-1.9, -0.56, 0.55), P(1.9, -0.56, 0.55), P(1.9, -0.56, 0.78), P(-1.9, -0.56, 0.78)],
      '#3E6E96');
    // 舷窗
    for (let i = -3; i <= 3; i++) {
      r.poly([P(i * 0.45 - 0.11, -0.575, 0.86), P(i * 0.45 + 0.11, -0.575, 0.86),
        P(i * 0.45 + 0.11, -0.575, 1.0), P(i * 0.45 - 0.11, -0.575, 1.0)], '#4E6C7E');
    }
    // 机头（楔形）
    r.poly([P(1.95, -0.55, 0.2), P(1.95, 0.55, 0.2), P(1.95, 0.55, 1.2), P(1.95, -0.55, 1.2)],
      '#C2C9CD', { stroke: '#8A9296', lineWidth: 1.2 });
    r.poly([P(1.95, -0.55, 0.3), P(3.0, -0.1, 0.28), P(1.95, 0.55, 0.3)], '#B4BCC0',
      { stroke: '#7E888C', lineWidth: 1.1 });

    // 尾翼（根部压在机身后段顶面上，向后悬出）
    r.poly([P(-1.55, 0, 1.19), P(-1.55, 0, 2.3), P(-2.4, 0, 1.95), P(-2.4, 0, 1.12)],
      '#C8CFD3', { stroke: '#8A9296', lineWidth: 1.1 });

    // 破损焦痕
    r.poly([P(0.2, -0.57, 0.4), P(0.9, -0.57, 0.4), P(0.9, -0.57, 0.75), P(0.2, -0.57, 0.75)],
      'rgba(60,40,28,0.45)');

    // 每架残骸的破坏方式不同
    if (V === 1 || V === 4) {
      // 发动机短舱脱落在地
      const e = C(1.0, -2.3);
      r.obox(e.x, e.y, 0.14, 0.95, 0.85, 0.8, ang + 0.4, '#9AA2A6',
        { outline: '#6E777C', outlineWidth: 1.1 });
      r.poly([P(0.55, -1.6, 0.6), P(0.95, -1.5, 0.62), P(0.9, -1.35, 0.9), P(0.6, -1.42, 0.86)],
        'rgba(46,52,56,0.55)');
    } else if (V === 2 || V === 5) {
      // 货舱门炸开 + 散落行李
      r.poly([P(-0.4, -0.58, 0.28), P(0.5, -0.58, 0.28), P(0.5, -0.58, 0.62), P(-0.4, -0.58, 0.62)],
        '#1E1A16');
      for (let i = 0; i < 4; i++) {
        const bx = C(-0.2 - i * 0.4, -1.3 - (i % 2) * 0.35);
        r.box(bx.x, bx.y, 0.16, 0.32, 0.24, 0.2, i % 2 ? '#6E5A44' : '#8A6E4C',
          { outline: '#4A3A28', outlineWidth: 0.8 });
      }
    } else if (V === 3) {
      // 尾段断裂，蒙皮翻卷
      r.poly([P(-1.95, -0.56, 0.3), P(-1.95, -0.56, 1.15), P(-2.5, -0.9, 1.0), P(-2.3, -1.1, 0.4)],
        '#AEB6BA', { stroke: '#7E888C', lineWidth: 1 });
    }

    // 机身腹部液压管与电缆束（沿机身纵向，带卡箍）
    const lp = (u, v, z) => { const q = C(u, v); return [q.x, q.y, z]; };
    const belly = [-1.8, -0.95, -0.1, 0.75, 1.6];
    for (let i = 0; i < belly.length - 1; i++) {
      r.wline(0, 0, 0, lp(belly[i], 0.5, 0.245), lp(belly[i + 1], 0.5, 0.245), '#4A4642', 1.6, 0.9);
      r.wline(0, 0, 0, lp(belly[i], 0.41, 0.275), lp(belly[i + 1], 0.41, 0.275), '#6E6250', 1.3, 0.85);
    }
    for (let i = 0; i < belly.length; i++) {
      r.wline(0, 0, 0, lp(belly[i], 0.55, 0.22), lp(belly[i], 0.37, 0.28), '#7A7E80', 1.2, 0.85);
    }
    // 机翼检修踏板
    for (let i = 0; i < 3; i++) {
      const wp = C(0.1, -1.68 - i * 0.34);
      r.box(wp.x, wp.y, 0.39, 0.36, 0.26, 0.05, '#7E868A',
        { outline: '#5A6266', outlineWidth: 0.7, shadowAO: false });
    }
    // 断口垂下的液压软管（挂在腹部下方）
    cableLine(r, C(0.55, 0.5).x, C(0.55, 0.5).y, 0.3, C(0.9, 0.62).x, C(0.9, 0.62).y, 0.05,
      0.06, '#3A3834', 1.5);

    r.crate(wx + 2.2, wy + 1.6, 0.16, 0.42);
    r.tires(wx - 2.3, wy + 1.4, 0, 1 + (V % 3));
  },

  // ---------- 高铁车厢 ----------
  rail(r, wx, wy, hsx, hsy) {
    const V = this.variant;
    // 车体
    r.box(wx, wy, 0.28, this.sx, this.sy, 1.9, '#B7C0C6', { outline: '#7E888E' });
    // 蓝色腰线
    panelY(r, wx, wy, hsy, 0, 0.7, this.sx, 0.28, '#3E6E96');
    panelX(r, wx, wy, hsx, 0, 0.7, this.sy, 0.28, '#356083');
    // 车窗带
    for (let i = -2; i <= 2; i++) {
      windowY(r, wx, wy, hsy, i * 0.82, 1.18, 0.56, 0.42);
    }
    for (let i = -1; i <= 1; i++) {
      windowX(r, wx, wy, hsx, i * 0.8, 1.18, 0.5, 0.4);
    }
    // 车厢门：有的敞开、有的变形（开在靠车端的长侧墙上）
    if (V === 2 || V === 5) {
      panelY(r, wx, wy, hsy + 0.002, -1.6, 0.28, 0.86, 1.75, '#1E2428');
      r.wline(wx, wy, 0, [-1.6 - 0.47, hsy + 0.05, 0.3], [-1.6 - 0.54, hsy + 0.05, 1.9],
        'rgba(120,130,136,0.85)', 2.4);
    } else {
      panelY(r, wx, wy, hsy + 0.002, -1.6, 0.28, 0.8, 1.7, '#8A9298');
      panelY(r, wx, wy, hsy + 0.006, -1.6, 0.28, 0.62, 0.9, 'rgba(62,110,150,0.55)');
    }
    // 车顶
    r.box(wx, wy, 2.18, this.sx - 0.1, this.sy - 0.1, 0.2, '#9AA3A9', { outline: '#6E777C' });
    // 受电弓：升起 / 折断 / 无
    if (V === 0 || V === 3) {
      r.wline(wx, wy, 0, [0, -0.6, 2.38], [0, 0.2, 2.9], '#6E777C', 2);
      r.wline(wx, wy, 0, [0, 0.2, 2.9], [0, -0.3, 2.95], '#6E777C', 2);
    } else if (V === 1 || V === 4) {
      // 倒伏的受电弓
      r.wline(wx, wy, 0, [0.2, -0.9, 2.38], [0.9, 0.6, 2.52], '#6E777C', 2);
      r.wline(wx, wy, 0, [0.9, 0.6, 2.52], [0.4, 1.0, 2.4], '#6E777C', 1.6);
    }
    // 车顶空调 / 通风器
    if (V % 2 === 0) {
      r.box(wx - 1.3, wy, 2.38, 0.9, 0.7, 0.16, '#8A9296', { outline: '#5E6468', outlineWidth: 0.8 });
      r.box(wx + 1.5, wy, 2.38, 0.7, 0.6, 0.14, '#8A9296', { outline: '#5E6468', outlineWidth: 0.8 });
    }
    // 轮组
    for (let i = -1; i <= 1; i += 2) {
      r.cylinder(wx + i * 1.2, wy + hsy - 0.1, 0.02, 0.22, 0.18, '#3A3A3A');
    }
    // 车底设备箱：制动柜 / 蓄电池箱 / 变流器，尺寸各不相同
    r.box(wx - 1.62, wy + hsy * 0.34, 0.05, 1.02, 0.6, 0.34, '#5C6466',
      { outline: '#3A4042', outlineWidth: 0.9, shadowAO: false });
    r.box(wx + 0.42, wy + hsy * 0.5, 0.05, 0.74, 0.48, 0.26, '#6E7678',
      { outline: '#42484A', outlineWidth: 0.9, shadowAO: false });
    r.box(wx + 1.85, wy + hsy * 0.3, 0.05, 0.58, 0.44, 0.3, '#545C5E',
      { outline: '#363C3E', outlineWidth: 0.9, shadowAO: false });
    // 车底走线槽与制动风管
    pipeRun(r, wx - hsx + 0.22, wy + hsy * 0.64, 0.19, wx + hsx - 0.22, wy + hsy * 0.64, 0.19,
      '#767C7E', 1.6, 6);
    pipeRun(r, wx - hsx + 0.22, wy + hsy * 0.16, 0.15, wx + hsx - 0.22, wy + hsy * 0.16, 0.15,
      '#8A7260', 1.4, 5);
    // 车侧裙板与检修盖板
    panelY(r, wx, wy, hsy + 0.004, 1.45, 0.32, 0.92, 0.3, '#9AA3A9', '#6E777C');
    panelY(r, wx, wy, hsy + 0.004, -2.15, 0.32, 0.68, 0.27, '#9AA3A9', '#6E777C');
    claddingY(r, wx, wy, hsy + 0.004, hsx - 0.1, 0.4, 0.62, 0.22, 'rgba(66,74,78,0.32)');
    // 车门两级踏步与侧扶手
    r.box(wx - 1.6, wy + hsy + 0.16, 0.02, 0.88, 0.34, 0.15, '#8A9298',
      { outline: '#5E6468', outlineWidth: 0.8, shadowAO: false });
    r.box(wx - 1.6, wy + hsy + 0.3, 0.02, 0.8, 0.26, 0.1, '#7E868C',
      { outline: '#545A5E', outlineWidth: 0.8, shadowAO: false });
    r.wline(wx, wy, 0, [-1.6 - 0.44, hsy + 0.34, 0.3], [-1.6 - 0.44, hsy + 0.34, 2.02], '#6E777C', 1.6, 0.9);
    r.wline(wx, wy, 0, [-1.6 + 0.44, hsy + 0.34, 0.3], [-1.6 + 0.44, hsy + 0.34, 2.02], '#6E777C', 1.6, 0.9);
    // 车端车钩与总风管
    r.box(wx + hsx + 0.12, wy, 0.3, 0.24, 0.48, 0.2, '#4E5658',
      { outline: '#2E3638', outlineWidth: 1, shadowAO: false });
    pipeRun(r, wx + hsx + 0.02, wy + 0.28, 0.52, wx + hsx + 0.34, wy + 1.0, 0.34, '#3A3A38', 1.6, 0);
    pipeRun(r, wx + hsx + 0.02, wy - 0.28, 0.52, wx + hsx + 0.34, wy - 0.98, 0.34, '#3A3A38', 1.4, 0);
    // 车顶高压电缆槽 + 受电弓基座线缆
    r.box(wx, wy - 0.7, 2.38, this.sx - 0.8, 0.16, 0.1, '#6E7678',
      { outline: '#4A5052', outlineWidth: 0.7, shadowAO: false });
    cableLine(r, wx - 1.6, wy - 0.7, 2.46, wx + 1.75, wy - 0.7, 2.46, 0.06, '#3E3E3C', 1.5);
    cableLine(r, wx - 0.02, wy - 0.7, 2.46, wx - 0.02, wy + 0.2, 2.88, 0.04, '#4A4A48', 1.6);
  },

  // ---------- 农具棚 ----------
  shed(r, wx, wy, hsx, hsy) {
    const V = this.variant;
    r.box(wx, wy, 0.16, this.sx, this.sy, 1.5, '#9A7A55', { outline: '#75593C' });
    claddingY(r, wx, wy, hsy, hsx, 0.16, 1.66, 0.3, '#75593C');
    // 敞开式门洞
    panelY(r, wx, wy, hsy + 0.002, 0, 0.16, 1.5, 1.2, '#2C2119');
    r.roofGable(wx, wy, 1.66, this.sx, this.sy, 0.68, PALETTE.roofRust,
      { overhang: 0.24, corrugationCount: 6 });
    // 棚内停放的东西：拖拉机 / 拖车 / 空棚
    if (V === 1 || V === 4) {
      // 挂车 + 犁具
      r.box(wx + 0.05, wy, 0.16, 1.1, 0.55, 0.3, '#6E7A52', { outline: '#3A422C', shadowAO: false });
      r.wline(wx, wy, 0.16, [-0.5, 0.25, 0.4], [0.6, 0.2, 0.42], '#5E6468', 1.8);
      r.tires(wx - 0.9, wy + 0.1, 0.16, 2);
    } else if (V === 2 || V === 5) {
      // 空棚：只有散落的农具
      r.wline(wx, wy, 0.16, [-0.4, 0.2, 0], [-0.2, 0.3, 1.1], '#7A5A3E', 1.6);
      r.box(wx + 0.3, wy - 0.1, 0.16, 0.5, 0.4, 0.3, '#8A6E48',
        { outline: '#5E4A2E', outlineWidth: 0.9 });
    } else {
      // 棚内拖拉机剪影
      r.box(wx + 0.1, wy, 0.16, 0.9, 0.6, 0.45, '#C9483A', { outline: '#8E2F24', shadowAO: false });
      r.box(wx + 0.1, wy, 0.55, 0.5, 0.45, 0.4, '#3A3A3A', { outline: '#22201C', shadowAO: false });
      r.tires(wx - 0.55, wy + 0.05, 0.16, 2);
    }
    // 侧接草料棚
    if (V === 0 || V === 3) {
      r.box(wx + hsx + 0.75, wy + 0.1, 0, 1.3, 1.4, 1.1, '#A88E66',
        { outline: '#775E3E', outlineWidth: 1 });
      r.wline(wx, wy, 1.1, [hsx + 0.12, -0.6, 0.1], [hsx + 1.4, -0.6, 0.16], '#8E7450', 2.2);
      r.crate(wx + hsx + 0.7, wy - 0.35, 0, 0.4);
    }
    r.barrel(wx + hsx + 0.25, wy, 0, '#5E7A86');
  }
};
