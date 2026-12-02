// ============================================================
// 基础建筑渲染器（上）
// ============================================================
const { UI } = require('../../../ui/uiTheme.js');
const { PALETTE } = require('../../../engine/renderer.js');
const {
  panelY, panelX, windowY, windowX, frontShown, claddingY, claddingX,
  corrugationY, railLine, cableLine, pipeRun, valveWheel, ladder
} = require('../prims.js');
const { roofKit, yardClutter, wallKit } = require('../shared.js');

module.exports = {
  // ---------- 仓库 / 车库 / 餐厅 / 集装箱堆场 / 商店 ----------
  warehouse(r, wx, wy, hsx, hsy) {
    const wood = PALETTE.wallWood;
    const metal = '#9BA4A8';
    const V = this.variant;

    // 一层金属墙
    r.box(wx, wy, 0.16, this.sx, this.sy, 1.15, metal,
      { outline: PALETTE.wallMetalD });
    corrugationY(r, wx, wy, hsy, hsx, 0.16, 1.31);

    // 二层木质墙（略内收）
    r.box(wx, wy, 1.31, this.sx - 0.14, this.sy - 0.14, 1.05, wood,
      { outline: PALETTE.wallWoodD });
    claddingY(r, wx, wy, hsy - 0.07, hsx - 0.07, 1.31, 2.36, 0.26, PALETTE.wallWoodD);
    claddingX(r, wx, wy, hsx - 0.07, hsy - 0.07, 1.31, 2.36, 0.26, PALETTE.wallWoodD);

    // 楼层分隔腰线
    r.box(wx, wy, 1.24, this.sx + 0.12, this.sy + 0.12, 0.1, '#7E5B3A',
      { outline: '#5C3F26', outlineWidth: 0.9, shadowAO: false, rim: false });

    // 一层窗（左面）
    windowY(r, wx, wy, hsy, -0.9, 0.45, 0.62, 0.52);
    windowY(r, wx, wy, hsy, 0.9, 0.45, 0.62, 0.52);
    // 一层门（右面）：卷帘 / 双开 / 敞开的货门
    if (V === 1) {
      panelX(r, wx, wy, hsx, -0.55, 0.16, 1.28, 1.05, '#3A3E40');
      for (let i = 0; i < 7; i++) {
        panelX(r, wx, wy, hsx, -0.55, 0.2 + i * 0.14, 1.2, 0.1, i % 2 ? '#4A5052' : '#2E3335');
      }
      panelX(r, wx, wy, hsx, -0.55, 1.22, 1.34, 0.12, '#5E6466');
    } else if (V === 5) {
      // 门洞敞开，内里黑暗 + 靠着的两块门板
      panelX(r, wx, wy, hsx, -0.55, 0.16, 1.3, 1.08, '#221A12');
      r.wline(wx, wy, 0, [hsx + 0.02, -0.55 - 0.62, 0.2], [hsx + 0.02, -0.55 - 0.7, 1.2],
        'rgba(140,110,70,0.85)', 2.4);
      r.wline(wx, wy, 0, [hsx + 0.02, -0.55 + 0.5, 0.2], [hsx + 0.02, -0.55 + 0.42, 1.16],
        'rgba(120,94,60,0.75)', 2.2);
    } else {
      panelX(r, wx, wy, hsx, -0.55, 0.16, 0.72, 0.95, '#3B2A1C');
      panelX(r, wx, wy, hsx, -0.55, 0.16, 0.78, 1.0, PALETTE.accent, 'rgba(60,42,20,0.6)');
      panelX(r, wx, wy, hsx, -0.55, 0.2, 0.68, 0.9, '#4A3524');
    }
    // 门侧黄黑警示条
    r.warningStripes(wx + hsx + 0.01, wy, 0.35, V === 1 ? 1.3 : 0.9, 0.26, 1, 0);

    // 二层窗
    windowY(r, wx, wy, hsy - 0.07, -0.95, 1.6, 0.58, 0.5);
    windowY(r, wx, wy, hsy - 0.07, 0.15, 1.6, 0.58, 0.5);
    windowX(r, wx, wy, hsx - 0.07, -0.7, 1.6, 0.58, 0.5);
    windowX(r, wx, wy, hsx - 0.07, 0.6, 1.6, 0.58, 0.5);

    // 屋顶
    const rise = 1.0;
    r.roofGable(wx, wy, 2.36, this.sx - 0.1, this.sy - 0.1, rise, PALETTE.roofGreen,
      { overhang: 0.22, thickness: 0.1, corrugationCount: 9 });

    // 屋顶设备（每栋楼的组合不同）—— 高度取屋脊顶面
    roofKit(r, wx, wy, hsx, hsy, 2.36 + rise + 0.04, V);

    // 入口：钢棚 / 布雨棚 / 无棚（改装卸月台）
    if (V === 1) {
      // 混凝土装卸月台 + 防撞胶垫
      r.box(wx + hsx + 0.52, wy - 0.55, 0, 1.1, 1.9, 0.62, '#A89880',
        { outline: '#7C6E58', outlineWidth: 1 });
      r.warningStripes(wx + hsx + 0.52, wy - 0.55 + 0.95, 0.6, 1.6, 0.12, 1, 0);
      r.box(wx + hsx + 1.05, wy - 0.55, 0.62, 0.14, 0.2, 0.22, '#2E2A26',
        { outline: '#1A1612', shadowAO: false, rim: false });
    } else if (V === 3 || V === 4) {
      // 钢架雨棚：立柱 + 横梁 + 条纹顶
      r.box(wx + hsx + 1.15, wy - 0.15, 0, 0.16, 0.16, 1.55, '#6E7478',
        { outline: '#494E52', outlineWidth: 0.9, shadowAO: false });
      r.box(wx + hsx + 1.15, wy - 1.55, 0, 0.16, 0.16, 1.55, '#6E7478',
        { outline: '#494E52', outlineWidth: 0.9, shadowAO: false });
      r.box(wx + hsx + 0.55, wy - 0.85, 1.5, 1.5, 1.9, 0.12, '#9AA0A2',
        { outline: '#6E7478', outlineWidth: 0.9 });
      r.stairs(wx + hsx + 0.25, wy - 0.85, 0, 1, 0, 2, 0.9, 0.1, 0.3, '#B49B78');
    } else if (V !== 5) {
      r.awning(wx + hsx - 0.15, wy + hsy - 0.1, 1.35, 1.1, 0.62, '#9A6B42', '#7E5636');
      r.stairs(wx + hsx + 0.2, wy - 0.55, 0, 1, 0, 2, 0.8, 0.09, 0.3, '#B49B78');
    }

    // 附属结构：侧接单层铁皮棚 / 外挂钢梯
    if (V === 2) {
      // 贴着一层前墙的外挂钢梯 + 二层小平台
      const lx = -hsx + 0.75;
      r.wline(wx, wy, 0, [lx, hsy + 0.07, 0.1], [lx, hsy + 0.07, 2.28], '#7E8488', 1.8, 0.95);
      r.wline(wx, wy, 0, [lx + 0.4, hsy + 0.07, 0.1], [lx + 0.4, hsy + 0.07, 2.28], '#7E8488', 1.8, 0.95);
      for (let i = 0; i < 9; i++) {
        const z = 0.2 + i * 0.24;
        r.wline(wx, wy, 0, [lx, hsy + 0.07, z], [lx + 0.4, hsy + 0.07, z], '#6E7478', 1.1);
      }
      r.box(wx + lx + 0.2, wy + hsy + 0.28, 2.24, 0.66, 0.5, 0.08, '#7E8488',
        { outline: '#565C60', outlineWidth: 0.8 });
      r.railing(wx + lx + 0.2, wy + hsy + 0.28, 2.32, 0.6, 0.46, 0.44, '#8A9296');
      // 二层门
      panelY(r, wx, wy, hsy + 0.004, lx + 0.2, 1.75, 0.5, 0.85, '#3B2A1C');
    } else if (V === 3) {
      // 侧接的铁皮披屋（贴着前墙根，斜顶）
      const pw = Math.min(this.sx * 0.62, 2.6);
      const px = wx - hsx + pw * 0.5;
      const py = wy + hsy + 0.62;
      r.box(px, py, 0, pw, 1.2, 1.15, '#9AA1A4',
        { outline: '#6E7476', outlineWidth: 1 });
      // 斜顶板
      r.wpoly(wx, wy, 0, [
        [px - wx - pw / 2, py - wy - 0.62, 1.2], [px - wx + pw / 2, py - wy - 0.62, 1.2],
        [px - wx + pw / 2, py - wy + 0.66, 1.44], [px - wx - pw / 2, py - wy + 0.66, 1.44]
      ], '#8E9698', { stroke: '#5E6466', lineWidth: 1.1 });
      // 前立柱与堆在里面的料
      for (let i = 0; i < 2; i++) {
        r.box(px - pw / 2 + 0.16 + i * (pw - 0.32), py + 0.52, 0, 0.13, 0.13, 1.16, '#6E7478',
          { outline: '#494E52', outlineWidth: 0.8, shadowAO: false });
      }
      r.crate(px - 0.25, py + 0.1, 0, 0.4);
      r.barrel(px + 0.4, py - 0.1, 0, '#5E7A86');
    }

    // 院子围栏（前方）
    if (V % 2 === 0) {
      r.fence(wx - hsx - 0.5, wy + hsy + 0.95, wx + hsx + 0.6, wy + hsy + 0.95, 0.72, '#8D979C');
    } else {
      // 半截倒塌的围栏
      r.fence(wx - hsx - 0.5, wy + hsy + 0.95, wx - hsx + 1.4, wy + hsy + 0.95, 0.72, '#8D979C');
      r.wline(wx, wy, 0, [-hsx + 1.5, hsy + 0.95, 0.1], [-hsx + 2.6, hsy + 1.15, 0.02],
        'rgba(140,150,155,0.75)', 1.8);
    }
    // 院子道具
    r.crate(wx - hsx - 0.15, wy + hsy + 0.45, 0, 0.45);
    r.barrel(wx - hsx + 0.35, wy + hsy + 0.5, 0, '#8C5A3C');
  },

  // ---------- 车库/修理厂：两层，平顶带栏杆，黄色雨棚 ----------
  garage(r, wx, wy, hsx, hsy) {
    const wall = '#A8825E';
    const V = this.variant;
    r.box(wx, wy, 0.16, this.sx, this.sy, 1.25, wall, { outline: '#7A5A3C' });
    claddingY(r, wx, wy, hsy, hsx, 0.16, 1.41, 0.22, '#7A5A3C');

    // 上层（金属灰）
    r.box(wx, wy, 1.41, this.sx - 0.1, this.sy - 0.1, 1.0, '#98A1A5', { outline: '#6E777B' });

    // 车库门：不同实例的门型与开合状态不同
    if (V === 1 || V === 4) {
      // 两个独立车位门
      for (const du of [-0.62, 0.52]) {
        panelY(r, wx, wy, hsy, du, 0.16, 1.0, 1.05, '#2E2A26');
        for (let i = 0; i < 5; i++) {
          panelY(r, wx, wy, hsy, du, 0.2 + i * 0.18, 0.92, 0.12, i % 2 ? '#3E3A34' : '#353129');
        }
      }
      panelY(r, wx, wy, hsy, -0.05, 0.16, 0.16, 1.1, '#8A6A44');
    } else if (V === 2 || V === 5) {
      // 大门拉开：露出工位、举升机与工具架
      panelY(r, wx, wy, hsy, 0.15, 0.16, 1.5, 1.15, '#221A12');
      r.box(wx - 0.45, wy + hsy - 0.45, 0.16, 1.0, 0.5, 0.22, '#4E5052',
        { outline: '#2E3032', outlineWidth: 0.9, shadowAO: false });
      r.wline(wx, wy, 0.4, [-0.95, hsy - 0.2, 0], [-0.95, hsy - 0.2, 0.9], '#5E6264', 2);
      r.wline(wx, wy, 0.4, [-0.95, hsy - 0.2, 0.9], [-0.4, hsy - 0.3, 1.0], '#5E6264', 1.6);
      // 工具架
      panelY(r, wx, wy, hsy - 0.002, 0.78, 0.3, 0.5, 0.7, 'rgba(56,42,28,0.85)');
      for (let i = 0; i < 3; i++) {
        panelY(r, wx, wy, hsy + 0.002, 0.78, 0.42 + i * 0.18, 0.42, 0.04, 'rgba(150,130,100,0.55)');
      }
    } else {
      panelY(r, wx, wy, hsy, 0.15, 0.16, 1.5, 1.05, '#2E2A26');
      for (let i = 0; i < 6; i++) {
        panelY(r, wx, wy, hsy, 0.15, 0.2 + i * 0.17, 1.42, 0.12, i % 2 ? '#3E3A34' : '#353129');
      }
    }
    // 门框警示条
    r.warningStripes(wx - hsx - 0.01, wy, 0.3, 1.6, 0.14, -1, 0);

    // 上层窗（右面）+ 阳台
    windowX(r, wx, wy, hsx - 0.05, -0.8, 1.65, 0.55, 0.5);
    windowX(r, wx, wy, hsx - 0.05, 0.4, 1.65, 0.55, 0.5);
    windowY(r, wx, wy, hsy - 0.05, -0.7, 1.65, 0.55, 0.5);
    if (V === 4) {
      // 二层外廊
      r.box(wx, wy + hsy + 0.18, 1.5, this.sx - 0.3, 0.55, 0.1, '#7E8488',
        { outline: '#565C60', outlineWidth: 0.9 });
      r.railing(wx, wy + hsy + 0.4, 1.62, this.sx - 0.3, 0.12, 0.42, '#7E8488');
    }

    // 外挂楼梯到二层
    r.stairs(wx - hsx + 0.35, wy + hsy - 0.15, 0, 0, -1, 5, 0.7, 0.16, 0.26, '#8E6E4C');
    r.railing(wx - hsx + 0.35, wy + hsy - 1.5, 0.9, 0.9, 0.9, 0.5, '#8A9296');

    // 平顶 + 女儿墙
    r.roofFlat(wx, wy, 2.41, this.sx - 0.1, this.sy - 0.1, '#8C9599',
      { thickness: 0.16, parapet: 0.11, parapetHeight: 0.34 });
    // 屋顶设备（按实例换组合）
    roofKit(r, wx, wy, hsx, hsy, 2.57, V);
    if (V === 5) {
      // 屋顶塌下的一角
      r.wpoly(wx, wy, 2.5, [
        [-hsx * 0.5, -hsy * 0.6, 0], [hsx * 0.2, -hsy * 0.5, 0.06],
        [hsx * 0.1, hsy * 0.2, -0.22], [-hsx * 0.6, hsy * 0.1, -0.3]
      ], 'rgba(46,38,30,0.55)');
    }

    // 门口雨棚：条纹布棚 / 无棚
    if (V % 3 !== 2) {
      r.awning(wx, wy + hsy - 0.02, 1.45, 1.45, 0.66,
        V % 2 ? '#C9483A' : '#E8B23C', V % 2 ? '#F2EDE2' : '#C08E22');
    }

    // 地面道具
    r.tires(wx + hsx + 0.15, wy + 0.2, 0, 2 + (V % 2));
    r.barrel(wx + hsx + 0.15, wy - 0.55, 0, V % 2 ? '#5E7A86' : '#8C5A3C');
    r.crate(wx - hsx - 0.1, wy + hsy + 0.5, 0, 0.4);
  },

  // ---------- 餐厅 DINER：长条红建筑 + 招牌 ----------
  diner(r, wx, wy, hsx, hsy) {
    const red = PALETTE.wallRed;
    const V = this.variant;
    r.box(wx, wy, 0.16, this.sx, this.sy, 2.15, red, { outline: PALETTE.wallRedD });

    // 墙面分缝
    claddingY(r, wx, wy, hsy, hsx, 0.16, 2.31, 0.5, PALETTE.wallRedD);

    // 橱窗
    windowY(r, wx, wy, hsy, -1.35, 0.55, 1.1, 0.85);
    windowY(r, wx, wy, hsy, 0.0, 0.55, 1.1, 0.85);
    windowY(r, wx, wy, hsy, 1.35, 0.55, 1.1, 0.85);
    // 橱窗内饰（桌椅剪影）
    panelY(r, wx, wy, hsy - 0.005, -1.35, 0.62, 0.9, 0.24, 'rgba(30,20,14,0.35)');
    panelY(r, wx, wy, hsy - 0.005, 0.0, 0.62, 0.9, 0.24, 'rgba(30,20,14,0.35)');
    panelY(r, wx, wy, hsy - 0.005, 1.35, 0.62, 0.9, 0.24, 'rgba(30,20,14,0.35)');
    if (V === 4) {
      // 橱窗玻璃破了一角
      panelY(r, wx, wy, hsy + 0.006, 0.55, 1.1, 0.42, 0.3, 'rgba(26,18,12,0.75)');
    }

    // 门（右面）
    panelX(r, wx, wy, hsx, 0.1, 0.16, 0.85, 1.25, '#3B2A1C');
    panelX(r, wx, wy, hsx, 0.1, 0.24, 0.68, 1.05, PALETTE.glassDark);
    panelX(r, wx, wy, hsx, 0.1, 0.24, 0.68, 0.45, PALETTE.glass);

    // 招牌：墙面灯箱 / 路边立柱招牌（两种完全不同的做法）
    const ctx = r.ctx;
    if (V % 2 === 0) {
      panelY(r, wx, wy, hsy + 0.01, 0, 1.55, 3.6, 0.62, '#3E332C');
      if (frontShown(r)) {
        const pL = r.worldToScreen(wx - 1.55, wy + hsy + 0.02, 1.86);
        const pR = r.worldToScreen(wx + 1.55, wy + hsy + 0.02, 1.86);
        ctx.save();
        ctx.translate((pL.x + pR.x) / 2, (pL.y + pR.y) / 2);
        ctx.rotate(Math.atan2(pR.y - pL.y, pR.x - pL.x));
        ctx.font = UI.font((22 * r.camZoom), true, '"Arial Black", sans-serif');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        // 文字按灯箱实际宽度缩放，避免撑出灯箱外
        const label = 'DINER';
        const tw = ctx.measureText(label).width;
        const maxW = Math.hypot(pR.x - pL.x, pR.y - pL.y) * 0.78;
        if (tw > maxW) ctx.scale(maxW / tw, 1);
        ctx.fillStyle = r.nightK > 0.25 ? '#FFCF7A' : '#F2E6C8';
        ctx.fillText(label, 0, 0);
        ctx.restore();
        if (r.nightK > 0.25) r.windowGlow(wx, wy + hsy, 1.86, 1.3);
      }
    } else {
      // 独立立柱招牌：杆 + 双面灯箱（立到楼体轮廓之外，避免压墙）
      const px = wx + hsx + 2.55, py = wy + hsy + 0.55;
      r.box(px, py, 0, 0.13, 0.13, 2.7, '#6E7478',
        { outline: '#494E52', outlineWidth: 0.8, shadowAO: false });
      r.box(px, py, 2.2, 0.9, 0.16, 0.64, '#3E332C',
        { outline: '#24201C', outlineWidth: 0.9, shadowAO: false });
      if (frontShown(r)) {
        const sp = r.worldToScreen(px, py + 0.09, 2.52);
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = r.nightK > 0.25 ? '#FFD488' : '#E8DCC0';
        ctx.font = UI.font((11 * r.camZoom), true, '"Arial Black", sans-serif');
        ctx.fillText('DINER', sp.x, sp.y);
        ctx.restore();
        if (r.nightK > 0.25) r.windowGlow(px, py, 2.52, 0.7);
      }
    }

    // 屋顶（低矮双坡 红）
    const rise = 0.72;
    r.roofGable(wx, wy, 2.31, this.sx - 0.06, this.sy - 0.06, rise, PALETTE.roofRed,
      { overhang: 0.26, thickness: 0.11, corrugationCount: 6 });

    // 屋顶设备（按实例换组合）—— 高度取屋脊顶面
    roofKit(r, wx, wy, hsx, hsy, 2.31 + rise + 0.04, V);

    // 雨棚（橱窗上方）：颜色与有无按实例区分
    if (V !== 3) {
      const aA = ['#E8B23C', '#C9483A', '#5C8C6A'][V % 3];
      const aB = V % 3 === 1 ? '#F2EDE2' : '#C08E22';
      r.awning(wx - 0.4, wy + hsy - 0.02, 1.46, 3.0, 1.0, aA, aB);
    }

    // 户外餐位：遮阳伞 + 桌椅（部分实例才有）
    if (V === 1 || V === 4) {
      const tx = wx - hsx + 1.2, ty = wy + hsy + 0.75;
      r.box(tx, ty, 0.02, 0.5, 0.5, 0.36, '#8A6A44', { outline: '#5E4628', outlineWidth: 0.9 });
      r.box(tx - 0.42, ty + 0.05, 0.02, 0.24, 0.24, 0.22, '#6E5236', { outline: '#463220', outlineWidth: 0.8 });
      r.box(tx + 0.42, ty - 0.05, 0.02, 0.24, 0.24, 0.22, '#6E5236', { outline: '#463220', outlineWidth: 0.8 });
      // 遮阳伞
      r.cylinder(tx, ty, 0.38, 0.035, 1.0, '#8A8E90');
      const up = r.worldToScreen(tx, ty, 1.42);
      ctx.save();
      ctx.fillStyle = V === 1 ? '#C9483A' : '#5C8C6A';
      ctx.strokeStyle = 'rgba(40,30,22,0.4)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(up.x - 17 * r.camZoom, up.y + 3 * r.camZoom);
      ctx.lineTo(up.x, up.y - 7 * r.camZoom);
      ctx.lineTo(up.x + 17 * r.camZoom, up.y + 3 * r.camZoom);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 门口轮胎与油桶
    r.tires(wx + hsx + 0.35, wy + 0.55, 0, 2);
    r.barrel(wx + hsx + 0.3, wy - 0.5, 0, '#8C5A3C');
    if (V % 2 === 0) {
      r.fence(wx - hsx - 0.4, wy + hsy + 0.9, wx - hsx + 1.2, wy + hsy + 0.9, 0.68, '#8D979C');
    }
  },

  // ---------- 集装箱堆叠 ----------
  stack(r, wx, wy, hsx, hsy) {
    const colors = ['#5C7C93', '#7C8C5A', '#9A6A47'];
    const V = this.variant;
    const sx = this.sx, sy = this.sy;
    r.shadow(wx, wy, 1.9, 1.5, 0.34);

    const drawContainer = (cx, cy, cz, cw, ch, chh, col, oc) => {
      r.box(cx, cy, cz, cw, ch, chh, col, { outline: oc });
      // 正面波纹
      for (let i = -cw / 2 + 0.1; i < cw / 2; i += 0.2) {
        r.wline(cx, cy, 0, [i, ch / 2 + 0.004, cz + 0.05], [i, ch / 2, cz + chh - 0.04], 'rgba(0,0,0,0.12)', 1);
        r.wline(cx, cy, 0, [i + 0.07, ch / 2 + 0.004, cz + 0.05], [i + 0.07, ch / 2, cz + chh - 0.04], 'rgba(255,255,255,0.10)', 1);
      }
      // 右侧波纹
      for (let i = -ch / 2 + 0.15; i < ch / 2; i += 0.2) {
        r.wline(cx, cy, 0, [cw / 2 + 0.004, i, cz + 0.05], [cw / 2 + 0.004, i, cz + chh - 0.04], 'rgba(0,0,0,0.12)', 1);
      }
      // 锈斑
      r.wpoly(cx, cy, 0, [
        [-cw * 0.32, ch / 2 + 0.006, cz + chh * 0.74],
        [-cw * 0.16, ch / 2 + 0.006, cz + chh * 0.58],
        [-cw * 0.2, ch / 2 + 0.006, cz + chh * 0.16],
        [-cw * 0.36, ch / 2 + 0.006, cz + chh * 0.22]
      ], 'rgba(126,74,36,0.3)');
      // 顶部前棱高光
      r.wline(cx, cy, 0, [-cw / 2, ch / 2, cz + chh], [cw / 2, ch / 2, cz + chh], 'rgba(255,255,255,0.26)', 1.1);
    };

    // 每座堆场的箱体数量与摆放完全不同
    if (V === 1) {
      // 三层高塔 + 侧边单箱
      drawContainer(wx - 0.45, wy + 0.35, 0.16, sx * 0.8, sy * 0.78, 0.95, colors[0], '#3E5566');
      drawContainer(wx - 0.45, wy + 0.35, 1.11, sx * 0.8, sy * 0.78, 0.95, colors[2], '#6E4A31');
      drawContainer(wx - 0.45, wy + 0.35, 2.06, sx * 0.8, sy * 0.78, 0.95, colors[1], '#5A6A42');
      drawContainer(wx + 1.05, wy + 0.6, 0.16, sx * 0.66, sy * 0.74, 0.95, colors[1], '#5A6A42');
    } else if (V === 2 || V === 5) {
      // L 形散放 + 敞开的箱门
      drawContainer(wx - 0.7, wy + 0.45, 0.16, sx * 0.82, sy * 0.76, 0.95, colors[2], '#6E4A31');
      drawContainer(wx + 0.9, wy + 0.45, 0.16, sx * 0.72, sy * 0.76, 0.95, colors[0], '#3E5566');
      drawContainer(wx - 0.7, wy - 1.05, 0.16, sx * 0.82, sy * 0.72, 0.95, colors[1], '#5A6A42');
      // 敞开的门：黑洞 + 斜靠门板
      r.wpoly(wx + 0.9, wy + 0.45, 0.2, [
        [-sx * 0.3, sy * 0.375 + 0.004, 0], [sx * 0.05, sy * 0.375 + 0.004, 0],
        [sx * 0.05, sy * 0.375 + 0.004, 0.78], [-sx * 0.3, sy * 0.375 + 0.004, 0.78]
      ], '#1A1612');
      r.wline(wx, wy, 0, [0.9 + sx * 0.05, sy * 0.375 + 0.01, 0.1],
        [0.9 + sx * 0.3, sy * 0.375 + 0.16, 0.86], 'rgba(70,58,44,0.9)', 2.4);
    } else if (V === 3) {
      // 一只侧翻的箱子
      r.obox(wx + 0.75, wy + 0.15, 0.16, sy * 0.8, 1.0, sx * 0.8, 0.3, colors[0],
        { outline: '#3E5566', outlineWidth: 1.1 });
      drawContainer(wx - 0.75, wy + 0.5, 0.16, sx * 0.8, sy * 0.76, 0.95, colors[2], '#6E4A31');
      drawContainer(wx - 0.75, wy + 0.5, 1.11, sx * 0.8, sy * 0.76, 0.95, colors[1], '#5A6A42');
    } else {
      drawContainer(wx - 0.55, wy + 0.5, 0.16, sx * 0.85, sy * 0.8, 1.0, colors[0], '#3E5566');
      drawContainer(wx + 0.95, wy + 0.5, 0.16, sx * 0.72, sy * 0.78, 1.0, colors[1], '#5A6A42');
      drawContainer(wx - 0.4, wy + 0.1, 1.16, sx * 0.78, sy * 0.74, 0.95, colors[2], '#6E4A31');
    }

    // 门锁杆（只在正面一层的箱子上）
    for (let i = 0; i < 4; i++) {
      r.wline(wx - 0.4, wy + 0.1, 0, [-sx * 0.39 + i * 0.34, sy * 0.37 + 0.006, 1.45],
        [-sx * 0.39 + i * 0.34, sy * 0.37 + 0.006, 2.05], 'rgba(30,24,18,0.55)', 2);
    }

    // 警示条
    r.warningStripes(wx - 0.4 - sx * 0.39, wy + 0.1, V === 3 ? 0.7 : 1.42, 0.7, 0.22, -1, 0);

    // 顶部油桶 / 木箱 / 吊钩
    if (V === 1) {
      r.crate(wx - 0.45, wy + 0.35, 3.01, 0.4);
      r.barrel(wx - 0.1, wy + 0.5, 3.01, '#5E7A86');
    } else if (V === 5) {
      // 吊车吊钩悬在箱体上方
      r.wline(wx, wy, 2.9, [0, 0, 0], [0, 0, 1.5], '#4E5254', 1.6);
      r.wline(wx, wy, 4.4, [-0.5, 0, 0], [0.5, 0, 0], '#7E8488', 2.2);
      r.wline(wx, wy, 4.4, [0, 0, 0], [0, 0.02, -1.5], '#4E5254', 1.4);
      const hp = r.worldToScreen(wx, wy + 0.02, 2.85);
      r.ctx.strokeStyle = '#9AA0A2';
      r.ctx.lineWidth = 2;
      r.ctx.beginPath();
      r.ctx.arc(hp.x, hp.y, 3.4 * r.camZoom, Math.PI * 0.15, Math.PI * 0.95);
      r.ctx.stroke();
    } else if (V !== 3) {
      r.crate(wx - 0.4, wy + 0.1, V === 0 ? 2.11 : 1.11, 0.4);
      r.barrel(wx + 0.15, wy + 0.3, V === 0 ? 2.11 : 1.11, '#5E7A86');
    }

    // 围栏
    r.fence(wx - hsx - 0.3, wy + hsy + 0.8, wx + hsx + 0.4, wy + hsy + 0.8, 0.7, '#8D979C');
    r.tires(wx + hsx + 0.4, wy - 0.1, 0, 2 + (V % 2));
  },

  // ---------- 小商店 / 售货亭 ----------
  shop(r, wx, wy, hsx, hsy) {
    r.box(wx, wy, 0.16, this.sx, this.sy, 1.7, '#C0A277', { outline: '#8E7150' });
    claddingY(r, wx, wy, hsy, hsx, 0.16, 1.86, 0.4, '#8E7150');
    const V = this.variant;

    if (V === 3 || V === 4) {
      // 停业：橱窗用木板封死 + 手写告示
      panelY(r, wx, wy, hsy + 0.004, 0, 0.5, 1.4, 0.86, '#7E5E3C');
      for (let i = 0; i < 4; i++) {
        panelY(r, wx, wy, hsy + 0.008, 0, 0.56 + i * 0.21, 1.36, 0.16,
          i % 2 ? '#8E6A44' : '#6E5032');
      }
      panelY(r, wx, wy, hsy + 0.012, 0.1, 0.98, 0.5, 0.26, '#E4DCC4');
      if (frontShown(r)) {
        const np = r.worldToScreen(wx + 0.1, wy + hsy + 0.02, 1.11);
        const nc = r.ctx;
        nc.save();
        nc.textAlign = 'center';
        nc.textBaseline = 'middle';
        nc.fillStyle = 'rgba(90,60,36,0.85)';
        nc.font = 'bold ' + (9 * r.camZoom) + 'px "PingFang SC", sans-serif';
        nc.fillText('停 业', np.x, np.y);
        nc.restore();
      }
    } else {
      // 大橱窗
      windowY(r, wx, wy, hsy, 0, 0.5, 1.3, 0.8);
      panelY(r, wx, wy, hsy - 0.005, 0, 0.56, 1.0, 0.2, 'rgba(30,22,16,0.3)');
    }

    // 条纹雨棚：一半实例是卷起的（只剩支架）
    if (V % 2 === 0) {
      r.awning(wx, wy + hsy - 0.02, 1.45, this.sx - 0.2, 0.9,
        V === 0 ? '#C9483A' : '#5C8C6A', V === 0 ? '#F2EDE2' : '#D8D0B8');
    } else {
      r.wline(wx, wy, 0, [-this.sx * 0.42, hsy + 0.12, 1.42], [this.sx * 0.42, hsy + 0.12, 1.42],
        '#6E7478', 1.8, 0.9);
      r.wline(wx, wy, 0, [-this.sx * 0.42, hsy + 0.12, 1.42], [-this.sx * 0.42, hsy + 0.04, 1.6],
        '#6E7478', 1.4, 0.85);
      r.wline(wx, wy, 0, [this.sx * 0.42, hsy + 0.12, 1.42], [this.sx * 0.42, hsy + 0.04, 1.6],
        '#6E7478', 1.4, 0.85);
    }

    // 屋顶
    r.roofGable(wx, wy, 1.86, this.sx, this.sy, 0.55, PALETTE.roofRust,
      { overhang: 0.18, corrugationCount: 5 });
    // 招牌
    panelY(r, wx, wy, hsy + 0.01, 0, 1.15, 1.0, 0.36, '#3E332C');
    if (frontShown(r)) {
      const sp2 = r.worldToScreen(wx, wy + hsy + 0.01, 1.33);
      const c2 = r.ctx;
      c2.save();
      c2.textAlign = 'center';
      c2.textBaseline = 'middle';
      c2.font = 'bold ' + (12 * r.camZoom) + 'px "PingFang SC", sans-serif';
      c2.fillStyle = r.nightK > 0.25 ? '#FFD488' : '#D9C79C';
      c2.fillText(['杂货', '五金', '食杂', '旧货', '油站', '修配'][V % 6], sp2.x, sp2.y);
      c2.restore();
      if (r.nightK > 0.25) r.windowGlow(wx, wy + hsy, 1.33, 0.6);
    }

    // 门口：冰柜 / 报刊架 / 木箱，按实例不同
    if (V === 1 || V === 4) {
      r.box(wx + hsx + 0.35, wy + 0.35, 0, 0.55, 0.4, 0.45, '#D8DCE0',
        { outline: '#9AA0A4', outlineWidth: 1 });
      r.box(wx + hsx + 0.35, wy + 0.35, 0.45, 0.5, 0.36, 0.05, '#B8BEC2',
        { outline: '#8A9094', outlineWidth: 0.8, shadowAO: false, rim: false });
    } else if (V === 2 || V === 5) {
      r.box(wx + hsx + 0.3, wy + 0.2, 0, 0.4, 0.26, 0.5, '#7E8488',
        { outline: '#565C60', outlineWidth: 0.9 });
      r.wline(wx, wy, 0.5, [hsx + 0.1, 0.2, 0], [hsx + 0.5, 0.2, 0], '#5E6468', 1.4);
      r.crate(wx + hsx + 0.3, wy - 0.45, 0, 0.32);
    } else {
      r.crate(wx + hsx + 0.3, wy + 0.3, 0, 0.35);
    }
  },

  // ---------- 房屋废墟 ----------
};
