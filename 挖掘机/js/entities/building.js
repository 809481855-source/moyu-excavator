// ============================================================
// 建筑实体 v4 — 参考图式多层等距建筑
// 结构拆分：地基 / 墙身(分层材质) / 窗门 / 雨棚 / 屋顶 / 屋顶设备
//           / 地面道具(围栏、油桶、木箱、轮胎)
// ============================================================
const { UI } = require('../ui/uiTheme.js');
const { PALETTE, TILE_W, TILE_H, Z_UNIT } = require('../engine/renderer.js');

// ---------- 墙面开口（窗/门）辅助 ----------
// 在 y+ 面（屏幕左面）贴一个矩形：u 为沿 x 的偏移，z 为高度
function panelY(r, wx, wy, halfY, u, z, w, h, color, stroke) {
  r.wpoly(wx, wy, 0, [
    [u - w / 2, halfY, z],
    [u + w / 2, halfY, z],
    [u + w / 2, halfY, z + h],
    [u - w / 2, halfY, z + h]
  ], color, stroke ? { stroke: stroke, lineWidth: 1 } : {});
}

// 在 x+ 面（屏幕右面）贴一个矩形：u 为沿 y 的偏移
// 朝向判断：旋转后的渲染器会提供 faceShown；未旋转时始终为真
function frontShown(r, face) {
  return !r.faceShown || r.faceShown(face || 'vp');
}

function panelX(r, wx, wy, halfX, u, z, w, h, color, stroke) {
  r._uDecor = true; // 右侧墙已有细节，旋转补全时不再重复加窗
  r.wpoly(wx, wy, 0, [
    [halfX, u - w / 2, z],
    [halfX, u + w / 2, z],
    [halfX, u + w / 2, z + h],
    [halfX, u - w / 2, z + h]
  ], color, stroke ? { stroke: stroke, lineWidth: 1 } : {});
}

// 夜间亮窗判定：由窗户位置决定，避免每帧闪烁
function windowLit(u, z) {
  const v = Math.sin(u * 12.9898 + z * 7.233) * 43758.5453;
  return (v - Math.floor(v)) > 0.42;
}

// 窗户（带窗框、玻璃分色、高光；夜里亮灯）
function windowY(r, wx, wy, halfY, u, z, w, h) {
  const lit = r.darkK > 0.25 && windowLit(u, z);
  panelY(r, wx, wy, halfY, u, z, w, h, '#2E241B');
  panelY(r, wx, wy, halfY, u, z + 0.045, w - 0.07, h - 0.09, lit ? '#4E3418' : PALETTE.glassDark);
  panelY(r, wx, wy, halfY, u, z + h * 0.52, w - 0.07, h * 0.4, lit ? '#FFCB7D' : PALETTE.glass);
  r.wpoly(wx, wy, 0, [
    [u - w / 2 + 0.03, halfY + 0.004, z + h * 0.55],
    [u - w / 2 + 0.03, halfY + 0.004, z + h - 0.07],
    [u - w / 2 + w * 0.3, halfY + 0.004, z + h - 0.07],
    [u - w / 2 + w * 0.16, halfY + 0.004, z + h * 0.55]
  ], lit ? 'rgba(255,240,200,0.55)' : 'rgba(255,255,255,0.35)');
  // 窗台与窗楣阴影
  panelY(r, wx, wy, halfY, u, z - 0.038, w + 0.08, 0.045, 'rgba(244,234,214,0.55)');
  panelY(r, wx, wy, halfY, u, z + h, w + 0.06, 0.028, 'rgba(28,18,10,0.32)');
  // 窗棂
  panelY(r, wx, wy, halfY, u, z, 0.035, h, 'rgba(46,36,27,0.85)');
  if (lit) r.windowGlow(wx + u, wy + halfY, z + h * 0.5, w * 0.95);
}

function windowX(r, wx, wy, halfX, u, z, w, h) {
  const lit = r.darkK > 0.25 && windowLit(u, z);
  panelX(r, wx, wy, halfX, u, z, w, h, '#2E241B');
  panelX(r, wx, wy, halfX, u, z + 0.045, w - 0.07, h - 0.09, lit ? '#4E3418' : PALETTE.glassDark);
  panelX(r, wx, wy, halfX, u, z + h * 0.52, w - 0.07, h * 0.4, lit ? '#FFCB7D' : PALETTE.glass);
  r.wpoly(wx, wy, 0, [
    [halfX + 0.004, u - w / 2 + 0.03, z + h * 0.55],
    [halfX + 0.004, u - w / 2 + 0.03, z + h - 0.07],
    [halfX + 0.004, u - w / 2 + w * 0.3, z + h - 0.07],
    [halfX + 0.004, u - w / 2 + w * 0.16, z + h * 0.55]
  ], lit ? 'rgba(255,240,200,0.5)' : 'rgba(255,255,255,0.32)');
  // 窗台与窗楣阴影
  panelX(r, wx, wy, halfX, u, z - 0.038, w + 0.08, 0.045, 'rgba(244,234,214,0.5)');
  panelX(r, wx, wy, halfX, u, z + h, w + 0.06, 0.028, 'rgba(28,18,10,0.3)');
  panelX(r, wx, wy, halfX, u, z, 0.035, h, 'rgba(46,36,27,0.85)');
  if (lit) r.windowGlow(wx + halfX, wy + u, z + h * 0.5, w * 0.95);
}

// 墙面横向板材分缝
function claddingY(r, wx, wy, halfY, halfX, z0, z1, step, color) {
  for (let z = z0 + step; z < z1 - 0.02; z += step) {
    r.wline(wx, wy, 0, [-halfX, halfY + 0.004, z], [halfX, halfY, z], color, 1, 0.35);
  }
}
function claddingX(r, wx, wy, halfX, halfY, z0, z1, step, color) {
  r._uDecor = true;
  for (let z = z0 + step; z < z1 - 0.02; z += step) {
    r.wline(wx, wy, 0, [halfX + 0.004, -halfY, z], [halfX, halfY, z], color, 1, 0.3);
  }
}

// 波纹板竖纹
function corrugationY(r, wx, wy, halfY, halfX, z0, z1) {
  for (let x = -halfX + 0.1; x < halfX; x += 0.22) {
    r.wline(wx, wy, 0, [x, halfY + 0.004, z0 + 0.05], [x, halfY, z1 - 0.03],
      'rgba(0,0,0,0.10)', 1);
    r.wline(wx, wy, 0, [x + 0.08, halfY + 0.004, z0 + 0.05], [x + 0.08, halfY, z1 - 0.03],
      'rgba(255,255,255,0.10)', 1);
  }
}

// ============================================================
// 建筑涂装变体：同类型建筑不再千篇一律
//  - trim 墙裙 / band 腰线 / roof 檐口 / graffiti 涂鸦
// ============================================================
const BUILDING_ACCENTS = [
  { trim: '#6E5A46', band: '#8C4A3A', roof: '#4E5A50', graffiti: 'rgba(120,150,90,0.62)' },
  { trim: '#4E5E66', band: '#C08A4A', roof: '#5A4A3E', graffiti: 'rgba(190,120,80,0.55)' },
  { trim: '#7A6A5A', band: '#5C7C6A', roof: '#6A5A48', graffiti: 'rgba(90,150,140,0.55)' },
  { trim: '#5A4A42', band: '#9A5A4A', roof: '#4A525A', graffiti: 'rgba(200,170,90,0.55)' },
  { trim: '#6A6250', band: '#C0A070', roof: '#585044', graffiti: 'rgba(150,110,160,0.5)' },
  { trim: '#4A5A5E', band: '#7A8A6A', roof: '#5C4E42', graffiti: 'rgba(110,140,190,0.5)' },
  { trim: '#73604C', band: '#B07A52', roof: '#4E5E5A', graffiti: 'rgba(190,190,170,0.45)' }
];

// 没有连续外墙的建筑：墙面挂件会浮空，直接跳过
const WALLKIT_SKIP = {
  water_tower: 1, comms_tower: 1, wind_pump: 1, solar_farm: 1, drive_in: 1,
  rail_yard: 1, suspension_bridge: 1, dam_gate: 1, concrete_plant: 1,
  refinery: 1, supply_truck: 1, school_bus: 1, airplane_fuselage: 1,
  highspeed_rail: 1, gas_station: 1, pipe_node: 1, fuel_cistern: 1, bunker: 1
};

function buildingSeed(x, y) {
  const a = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
  const b = Math.abs(Math.sin(x * 39.3468 + y * 11.135) * 24634.6345) % 1;
  // 场地模板另用一组哈希，避免与涂装/高度相关
  const c = Math.abs(Math.sin(x * 57.317 + y * 91.173) * 84358.5453) % 1;
  const d = Math.abs(Math.sin(x * 21.771 + y * 33.419) * 57391.113) % 1;
  return { a, b, c, d };
}

// ============================================================
// 独立个体：屋顶设备 / 墙面挂件 / 院子杂物
// ------------------------------------------------------------
// 每栋楼按自身位置取一套「构件组合」，同款建筑不再是复制品：
//   屋顶：卫星锅、水箱、空调、太阳能板、格构桅杆、通风管、杂物
//   墙面：外挂爬梯、空调外机、配电箱、铁皮补丁、横幅、外灯
//   院子：货箱托盘、轮胎工具车、沙袋哨位、半埋车件、油桶补给、电缆盘
// 绘制全部使用世界坐标，直接进入建筑贴图烘焙流程。
// ============================================================

// 位置哈希（0..1），用于细部随机
function siteRand(x, y, i) {
  const v = Math.sin(x * 91.73 + y * 47.19 + i * 13.577) * 43758.5453;
  return v - Math.floor(v);
}

// 屋顶设备组（六套互不相同的组合）
function roofKit(r, wx, wy, hu, hv, z, v) {
  const ctx = r.ctx, k = r.camZoom;
  const L = wx - hu * 0.5, R = wx + hu * 0.5;
  // 设备贴着屋脊布置：双坡屋顶上只有屋脊一条是水平最高面，
  // 放在坡面上的水平设备必然会一侧悬空、一侧陷入屋顶
  const F = wy - hv * 0.20, B = wy + hv * 0.20;
  switch (v % 6) {
    case 0: // 通讯 + 储水
      r.dish(L + hu * 0.16, F + hv * 0.18, z, 0.9);
      r.waterTank(R - hu * 0.18, F + hv * 0.2, z + 0.1, 0.38, 0.6);
      r.cylinder(wx, B - hv * 0.1, z, 0.09, 0.5, '#8A9296');
      break;
    case 1: { // 太阳能板阵列 + 蓄电池
      for (let i = 0; i < 3; i++) {
        const px = L + hu * 0.22 + i * hu * 0.28;
        r.box(px, F + hv * 0.26, z + 0.06, 0.86, 0.56, 0.07, '#2E4A66',
          { outline: '#1E3448', outlineWidth: 0.8, shadowAO: false, rim: false });
        for (let g = 0; g < 3; g++) {
          r.wline(wx, wy, z + 0.14, [px - wx - 0.38, F + hv * 0.26 - wy + g * 0.18, 0],
            [px - wx + 0.38, F + hv * 0.26 - wy + g * 0.18, 0], 'rgba(170,210,236,0.28)', 0.8);
        }
      }
      r.box(R - hu * 0.2, B - hv * 0.15, z, 0.34, 0.28, 0.34, '#6E7678',
        { outline: '#4A5254', outlineWidth: 0.8 });
      break;
    }
    case 2: // 空调机组 + 风管
      r.acUnit(L + hu * 0.2, F + hv * 0.2, z, 0.48);
      r.acUnit(wx + hu * 0.08, B - hv * 0.2, z, 0.42);
      r.cylinder(R - hu * 0.22, F + hv * 0.1, z, 0.1, 0.62, '#7E878B');
      r.wline(wx, wy, z + 0.3, [L + hu * 0.2 - wx, F + hv * 0.2 - wy, 0],
        [wx + hu * 0.08 - wx, B - hv * 0.2 - wy, 0], 'rgba(60,66,68,0.5)', 2);
      break;
    case 3: { // 格构桅杆 + 航标灯
      const mx = wx + hu * 0.26, my = wy - hv * 0.1;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.4;
        r.wline(wx, wy, z, [mx - wx + Math.cos(a) * 0.14, my - wy + Math.sin(a) * 0.14, 0],
          [mx - wx, my - wy, 1.05], '#7E8488', 1.5, 0.95);
      }
      for (let i = 1; i <= 3; i++) {
        const t = i / 4;
        r.wline(wx, wy, z + 1.05 * t, [mx - wx - 0.1, my - wy, 0], [mx - wx + 0.1, my - wy, 0],
          'rgba(126,132,136,0.8)', 1.1);
      }
      const bp = r.worldToScreen(mx, my, z + 1.1);
      ctx.fillStyle = '#C4483A';
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, Math.max(1.6, 2.5 * k), 0, Math.PI * 2);
      ctx.fill();
      r.dish(L + hu * 0.14, B - hv * 0.16, z, 0.7);
      break;
    }
    case 4: // 大水箱 + 管路
      r.waterTank(wx - hu * 0.1, wy - hv * 0.05, z + 0.16, 0.5, 0.72);
      r.wline(wx, wy, z + 0.1, [-hu * 0.45, hv * 0.3, 0], [-hu * 0.1, -hv * 0.05, 0],
        'rgba(90,96,98,0.75)', 2.2);
      r.wline(wx, wy, z + 0.1, [-hu * 0.1, -hv * 0.05, 0], [R - wx - 0.1, hv * 0.34, 0],
        'rgba(90,96,98,0.75)', 2.2);
      r.cylinder(R - hu * 0.16, B - hv * 0.12, z, 0.08, 0.44, '#8A9296');
      break;
    default: { // 屋顶杂物：废轮胎、木箱、铁皮
      r.tires(R - hu * 0.2, F + hv * 0.22, z, 2);
      r.crate(L + hu * 0.22, B - hv * 0.18, z, 0.38);
      r.wpoly(wx, wy, z, [
        [-hu * 0.05, -hv * 0.3, 0.02], [hu * 0.3, -hv * 0.18, 0.06],
        [hu * 0.26, hv * 0.06, 0.02], [-hu * 0.02, hv * 0.02, 0]
      ], '#9AA0A2', { stroke: '#6E7476', lineWidth: 0.9 });
      break;
    }
  }
}

// 院子杂物（六套：货运 / 修理 / 哨位 / 废弃 / 补给 / 杂物）
function yardClutter(r, wx, wy, hu, hv, v, flags) {
  const ctx = r.ctx, k = r.camZoom;
  const fx = wx - hu * 0.62, fy = wy + hv + 0.55;      // 前左院
  const gx = wx + hu + 0.55, gy = wy + hv * 0.15;      // 前右院
  switch (v % 6) {
    case 0: // 货运装卸：木箱 + 托盘 + 油桶
      r.crate(fx, fy, 0, 0.5);
      r.crate(fx + 0.52, fy + 0.12, 0, 0.42);
      r.crate(fx + 0.24, fy - 0.45, 0, 0.36);
      r.barrel(gx, gy + 0.35, 0, '#8C5A3C');
      r.barrel(gx + 0.28, gy + 0.6, 0, '#5E7A86');
      break;
    case 1: // 修理场：轮胎 + 工具车 + 铁桶
      r.tires(fx, fy, 0, 3);
      r.barrel(fx + 0.7, fy + 0.2, 0, '#5E7A86');
      r.box(gx, gy + 0.25, 0, 0.62, 0.42, 0.5, '#7A5A3E',
        { outline: '#4E3A26', outlineWidth: 1 });
      r.wline(wx, wy, 0.52, [gx - wx - 0.3, gy + 0.25 - wy, 0], [gx - wx + 0.3, gy + 0.25 - wy, 0],
        'rgba(60,48,34,0.5)', 1.6);
      break;
    case 2: // 哨位：沙袋 + 弹药箱 + 探照灯
      r.poly([
        r.worldToScreen(fx - 0.55, fy - 0.3, 0.02), r.worldToScreen(fx + 0.55, fy - 0.3, 0.02),
        r.worldToScreen(fx + 0.5, fy + 0.32, 0.34), r.worldToScreen(fx - 0.5, fy + 0.3, 0.34)
      ], '#C6B48C', { stroke: '#9A8A66', lineWidth: 0.9 });
      for (let i = 0; i < 3; i++) {
        r.wline(wx, wy, 0.2 + i * 0.12, [fx - wx - 0.5, fy - wy - 0.28, 0],
          [fx - wx + 0.5, fy - wy - 0.28, 0], 'rgba(110,94,66,0.45)', 1);
      }
      r.box(fx + 0.72, fy + 0.1, 0, 0.36, 0.28, 0.28, '#6E6444',
        { outline: '#4A422C', outlineWidth: 0.9 });
      r.box(gx, gy + 0.3, 0, 0.14, 0.14, 1.25, '#5A5E60',
        { outline: '#3A3E40', outlineWidth: 0.8, shadowAO: false });
      const lp = r.worldToScreen(gx, gy + 0.3, 1.3);
      ctx.fillStyle = '#E8DCB0';
      ctx.beginPath();
      ctx.ellipse(lp.x, lp.y, Math.max(1.6, 2.4 * k), Math.max(1.2, 1.8 * k), 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    case 3: // 废弃：半埋车件 + 破木板 + 枯草
      r.obox(fx + 0.2, fy - 0.15, 0.02, 1.3, 0.85, 0.42, 0.24, '#8A8272',
        { outline: '#5E5648', outlineWidth: 1 });
      r.wline(wx, wy, 0.44, [fx - wx - 0.3, fy - wy - 0.1, 0], [fx - wx + 0.4, fy - wy + 0.2, 0],
        'rgba(120,110,94,0.8)', 3);
      for (let i = 0; i < 4; i++) {
        const a = siteRand(wx, wy, i + 3) * Math.PI * 2;
        r.wline(wx, wy, 0.05, [fx - wx + 0.8 + Math.cos(a) * 0.2, fy - wy + 0.4 + Math.sin(a) * 0.2, 0],
          [fx - wx + 0.8 + Math.cos(a) * 0.34, fy - wy + 0.4 + Math.sin(a) * 0.34, 0.22 + siteRand(wx, wy, i + 9) * 0.2],
          '#8E7B4C', 1.2);
      }
      r.crate(gx, gy + 0.4, 0, 0.34);
      break;
    case 4: // 燃料补给：油桶组 + 手摇泵 + 警示牌
      r.barrel(gx, gy - 0.15, 0, '#B8622E');
      r.barrel(gx + 0.26, gy + 0.16, 0, '#8C5A3C');
      r.barrel(gx - 0.2, gy + 0.4, 0, '#5E7A86');
      r.warningStripes(gx, gy + 0.72, 0.02, 0.55, 0.18, 1, 0);
      r.wline(wx, wy, 0.02, [gx - wx - 0.3, gy - wy - 0.3, 0], [gx - wx, gy - wy, 0.55],
        'rgba(70,70,70,0.7)', 1.6);
      r.barrel(fx, fy, 0, '#8C5A3C');
      break;
    default: // 杂物：电缆盘 + 铁皮 + 塑料筐
      r.cylinder(fx, fy, 0, 0.32, 0.14, '#7A6A52');
      r.cylinder(fx, fy, 0.14, 0.16, 0.16, '#5E5040');
      r.poly([
        r.worldToScreen(fx + 0.5, fy - 0.1, 0.02), r.worldToScreen(fx + 1.05, fy - 0.05, 0.02),
        r.worldToScreen(fx + 1.0, fy + 0.4, 0.16), r.worldToScreen(fx + 0.5, fy + 0.35, 0.14)
      ], '#9AA0A2', { stroke: '#6E7476', lineWidth: 0.9 });
      r.crate(gx, gy + 0.25, 0, 0.32, '#5E7A86');
      r.tires(gx + 0.42, gy - 0.3, 0, 1);
      break;
  }
  if (flags & 1) {
    // 侧院多一架靠墙的破梯子
    r.wline(wx, wy, 0, [hu - 0.05, hv - 0.75, 0.02], [hu - 0.05, hv - 0.2, 1.5],
      'rgba(126,102,70,0.9)', 2.2);
    r.wline(wx, wy, 0, [hu - 0.05, hv - 0.55, 0.02], [hu - 0.05, hv - 0.02, 1.5],
      'rgba(126,102,70,0.75)', 1.6);
  }
}

// 墙面挂件（六套）：只作用在朝向相机的两个立面
function wallKit(r, wx, wy, hu, hv, H, v) {
  const ctx = r.ctx, k = r.camZoom;
  if (H < 0.9) return;
  switch (v % 6) {
    case 0: // 外挂钢梯（右立面）
      if (H > 1.5) {
        const z0 = 0.2, z1 = H - 0.25;
        r.wline(wx, wy, 0, [hu + 0.03, -0.32, z0], [hu + 0.03, -0.32, z1], '#7E8488', 1.6, 0.95);
        r.wline(wx, wy, 0, [hu + 0.03, -0.62, z0], [hu + 0.03, -0.62, z1], '#7E8488', 1.6, 0.95);
        const n = Math.max(3, Math.floor((z1 - z0) / 0.26));
        for (let i = 1; i < n; i++) {
          const z = z0 + (z1 - z0) * (i / n);
          r.wline(wx, wy, 0, [hu + 0.03, -0.32, z], [hu + 0.03, -0.62, z], '#6E7478', 1.1, 0.9);
        }
      }
      break;
    case 1: // 空调外机 + 电线（左立面）
      if (H > 1.2) {
        panelY(r, wx, wy, hv + 0.05, -hu * 0.45, H * 0.52, 0.44, 0.34, '#A8AEB0');
        panelY(r, wx, wy, hv + 0.06, -hu * 0.45, H * 0.52 + 0.04, 0.34, 0.2, '#7E8488');
        r.wline(wx, wy, 0, [-hu * 0.45, hv + 0.08, H * 0.52], [-hu * 0.05, hv + 0.08, H - 0.2],
          'rgba(48,44,40,0.45)', 1.2);
        panelX(r, wx, wy, hu + 0.05, hv * 0.3, H * 0.44, 0.4, 0.3, '#9AA0A2');
      }
      break;
    case 2: // 配电箱 + 电缆 + 接地线
      panelY(r, wx, wy, hv + 0.05, hu * 0.4, 0.75, 0.34, 0.46, '#8A8E88');
      panelY(r, wx, wy, hv + 0.06, hu * 0.4, 0.86, 0.26, 0.16, '#5E6260');
      r.wline(wx, wy, 0, [hu * 0.4, hv + 0.08, 0.72], [hu * 0.4, hv + 0.08, 0.06],
        'rgba(40,38,34,0.5)', 2.2);
      r.wline(wx, wy, 0, [hu * 0.4, hv + 0.08, 1.2], [hu * 0.85, hv + 0.08, 1.9],
        'rgba(40,38,34,0.4)', 1.4);
      break;
    case 3: // 铁皮补丁 + 破窗 + 铆钉
      panelY(r, wx, wy, hv + 0.05, -hu * 0.1, H * 0.3, 0.72, 0.56, '#7E8488');
      for (let i = 0; i < 6; i++) {
        const u = -hu * 0.1 - 0.32 + (i % 3) * 0.32;
        const z = H * 0.3 + 0.1 + Math.floor(i / 3) * 0.36;
        panelY(r, wx, wy, hv + 0.06, u, z, 0.05, 0.05, 'rgba(60,64,66,0.8)');
      }
      panelX(r, wx, wy, hu + 0.05, -hv * 0.2, H * 0.34, 0.5, 0.42, '#2A221A');
      break;
    case 4: // 横幅 / 旧招牌
      panelY(r, wx, wy, hv + 0.06, 0, H * 0.66, Math.min(hu * 1.5, 1.8), 0.34, '#C8B58A');
      if (frontShown(r) && H > 1.4) {
        const p = r.worldToScreen(wx, wy + hv + 0.07, H * 0.66 + 0.17);
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(70,52,34,0.8)';
        ctx.font = 'bold ' + (Math.max(6, 9 * k)) + 'px "PingFang SC", sans-serif';
        ctx.fillText(['停业', '清仓', '危险', '休息中', '危房'][Math.floor(siteRand(wx, wy, 21) * 5) % 5], p.x, p.y);
        ctx.restore();
      }
      break;
    default: // 消防梯挂件 + 外灯 + 挂钩
      if (H > 1.6) {
        r.wline(wx, wy, 0, [-hu + 0.12, hv + 0.05, H * 0.5], [-hu + 0.12, hv + 0.05, H - 0.3],
          '#6E7478', 2, 0.9);
        for (let i = 0; i < 3; i++) {
          r.wline(wx, wy, 0, [-hu + 0.12, hv + 0.05, H * 0.55 + i * 0.3],
            [-hu + 0.5, hv + 0.05, H * 0.55 + i * 0.3], '#6E7478', 1.6, 0.85);
        }
      }
      panelY(r, wx, wy, hv + 0.05, hu * 0.3, H * 0.78, 0.1, 0.1, '#4A4640');
      const ep = r.worldToScreen(wx + hu * 0.3, wy + hv + 0.06, H * 0.78);
      ctx.fillStyle = r.darkK > 0.25 ? '#FFE1A0' : '#C8C2B0';
      ctx.beginPath();
      ctx.ellipse(ep.x, ep.y, Math.max(1.4, 2.2 * k), Math.max(1.1, 1.7 * k), 0, 0, Math.PI * 2);
      ctx.fill();
      break;
  }

  // ---------- 檐口雨水槽 + 落水管（所有实心房屋通用） ----------
  if (H > 1.2) {
    // 檐沟：沿前墙檐口一条，带两端堵头
    r.wline(wx, wy, 0, [-hu + 0.06, hv + 0.07, H + 0.01], [hu - 0.06, hv + 0.07, H + 0.01],
      '#8A9296', 2.4, 0.92);
    r.wline(wx, wy, 0, [hu - 0.06, hv + 0.07, H + 0.01], [hu - 0.06, hv + 0.02, H - 0.03],
      '#8A9296', 2.2, 0.9);
    // 竖管：贴右下墙角，两道卡箍 + 底部弯头与水簸箕
    const dx = hu - 0.05, dy = hv + 0.05;
    r.box(wx + dx, wy + dy, 0.2, 0.075, 0.075, H - 0.24, '#8A9296',
      { outline: '#5E6468', outlineWidth: 0.7, shadowAO: false, rim: false });
    for (const zz of [0.55, 1.2]) {
      if (zz > H - 0.35) continue;
      r.wline(wx, wy, 0, [dx - 0.06, dy + 0.02, zz], [dx + 0.06, dy + 0.02, zz],
        '#6E7478', 1.6, 0.9);
    }
    r.wline(wx, wy, 0, [dx, dy, 0.22], [dx + 0.26, dy + 0.1, 0.14], '#8A9296', 2.2, 0.9);
    r.box(wx + dx + 0.3, wy + dy + 0.14, 0, 0.28, 0.22, 0.06, '#A8AEB0',
      { outline: '#6E7478', outlineWidth: 0.7, shadowAO: false, rim: false });
    // 檐沟里的落叶与积水
    if (v % 3 === 0) {
      r.wline(wx, wy, 0, [-hu * 0.5, hv + 0.07, H + 0.03], [-hu * 0.4, hv + 0.07, H + 0.03],
        'rgba(70,60,36,0.55)', 2.4, 0.7);
    }
  }
}

// ============================================================
class Building {
  constructor(x, y, type) {
    this.x = x;
    this.y = y;
    this.z = 0;
    this.type = type;
    this.hitFlash = 0;
    this.rotation = 0;

    const cfg = BUILDING_TYPES[type] || BUILDING_TYPES.shop;
    this.sx = cfg.sx;
    this.sy = cfg.sy;
    this.size = Math.max(cfg.sx, cfg.sy) * 0.9;   // 碰撞用
    // 每栋楼的高度、涂装、腰线/涂鸦做确定性变化（同一位置每次生成一致）
    const sd = buildingSeed(x, y);
    this.height = +(cfg.height * (0.84 + sd.b * 0.38)).toFixed(2);
    this.styleId = Math.floor(sd.a * BUILDING_ACCENTS.length);
    this.accent = BUILDING_ACCENTS[this.styleId];
    this.hasBand = sd.b > 0.42;
    this.hasGraffiti = sd.a > 0.56;
    this.accentSeed = sd.a;
    // 独立个体：六套场地模板 + 三位挂件开关（同一坐标恒定，不同坐标不重样）
    this.variant = Math.floor(sd.c * 6) % 6;
    this.vFlags = Math.floor(sd.d * 8) % 8;
    this.hp = cfg.hp;
    this.maxHp = cfg.hp;
    this.name = cfg.name;
    this.hasHiddenResources = !!cfg.loot;
    this.lootTable = cfg.loot || null;
    this.searchProgress = 0;      // 0..1 搜刮进度
    this.searched = false;
  }

  isSolid() { return this.hp > 0; }

  takeDamage(amount) {
    this.hp -= amount;
    this.hitFlash = 0.15;
    return this.hp <= 0;
  }

  update(dt) {
    this.hitFlash = Math.max(0, this.hitFlash - dt);
  }

  // 风化细节：檐口雨渍、墙面裂缝、墙根碎石
  weathering(r, wx, wy, hsx, hsy) {
    const seed = Math.abs(this.x * 12.9898 + this.y * 78.233);
    const rnd = (i) => {
      const v = Math.sin(seed + i * 12.345) * 43758.5453;
      return v - Math.floor(v);
    };
    const H = this.height;
    for (let i = 0; i < 4; i++) {
      const u = -hsx + 0.35 + rnd(i) * Math.max(0.2, this.sx - 0.7);
      const top = H - 0.1 - rnd(i + 7) * 0.25;
      const len = 0.45 + rnd(i + 13) * Math.min(1.6, H * 0.55);
      r.wline(wx, wy, 0, [u, hsy + 0.006, top], [u + 0.02, hsy + 0.006, Math.max(0.2, top - len)],
        'rgba(66,48,30,0.22)', 1.6);
    }
    for (let i = 0; i < 3; i++) {
      const u = -hsy + 0.3 + rnd(i + 31) * Math.max(0.2, this.sy - 0.6);
      const top = H - 0.15 - rnd(i + 41) * 0.3;
      const len = 0.4 + rnd(i + 53) * Math.min(1.4, H * 0.45);
      r.wline(wx, wy, 0, [hsx + 0.006, u, top], [hsx + 0.006, u + 0.02, Math.max(0.2, top - len)],
        'rgba(60,44,28,0.2)', 1.4);
    }
    // 底部裂缝
    const cx0 = -hsx + rnd(3) * this.sx;
    r.wline(wx, wy, 0, [cx0, hsy + 0.008, 0.5], [cx0 + 0.25, hsy + 0.008, 0.22], 'rgba(44,30,18,0.4)', 1.2);
    r.wline(wx, wy, 0, [cx0 + 0.25, hsy + 0.008, 0.22], [cx0 + 0.5, hsy + 0.008, 0.34], 'rgba(44,30,18,0.32)', 1);
    // 墙根碎石
    for (let i = 0; i < 5; i++) {
      const u = -hsx + rnd(i + 61) * this.sx;
      const v = hsy + 0.1 + rnd(i + 71) * 0.28;
      r.wpoly(wx, wy, 0, [
        [u, v, 0], [u + 0.17, v + 0.03, 0], [u + 0.1, v + 0.01, 0.11]
      ], i % 2 ? '#B09A7A' : '#98836A');
    }
  }

  // 每栋建筑的涂装层：墙裙、腰线、檐口、涂鸦
  //  - 只画在可见的正面/侧面，旋转后仍跟着楼体一起转
  accentDetail(r, wx, wy, hsx, hsy) {
    const a = this.accent;
    if (!a) return;
    const H = this.height;
    const z0 = 0.18;
    // 墙裙
    r.wline(wx, wy, 0, [-hsx + 0.06, hsy + 0.014, z0], [hsx - 0.06, hsy + 0.014, z0],
      a.trim, Math.max(1.4, 2.8 * r.camZoom), 0.85);
    r.wline(wx, wy, 0, [hsx + 0.014, -hsy + 0.06, z0], [hsx + 0.014, hsy - 0.06, z0],
      a.trim, Math.max(1.2, 2.2 * r.camZoom), 0.7);
    // 檐口
    r.wline(wx, wy, 0, [-hsx, hsy + 0.018, H - 0.12], [hsx, hsy + 0.018, H - 0.12],
      a.roof, Math.max(1.2, 2.4 * r.camZoom), 0.75);
    // 腰线
    if (this.hasBand) {
      const z = Math.max(0.55, Math.min(1.8, H * 0.52));
      r.wline(wx, wy, 0, [-hsx + 0.04, hsy + 0.016, z], [hsx - 0.04, hsy + 0.016, z],
        a.band, Math.max(1.4, 2.8 * r.camZoom), 0.72);
    }
    // 侧墙落水管
    r.wline(wx, wy, 0, [hsx + 0.02, -hsy + 0.25, 0.15], [hsx + 0.02, -hsy + 0.25, H - 0.22],
      'rgba(58,54,50,0.48)', Math.max(1, 1.3 * r.camZoom));
    // 涂鸦
    if (this.hasGraffiti && this.sy > 2.2) {
      const u0 = -hsx + 0.45 + this.accentSeed * Math.max(0.2, this.sx - 1.4);
      const z = 0.42 + (1 - this.accentSeed) * 0.35;
      r.wpoly(wx, wy, 0, [
        [u0, hsy + 0.02, z],
        [u0 + 0.72, hsy + 0.02, z + 0.06],
        [u0 + 0.56, hsy + 0.02, z + 0.46],
        [u0 + 0.08, hsy + 0.02, z + 0.34]
      ], a.graffiti);
    }
  }

  totalHeight() { return this.height + (BUILDING_TYPES[this.type] || {}).rise || this.height; }

  render(renderer, excavator) {
    if (this.hp <= 0) return;
    const r = renderer;
    const wx = this.x, wy = this.y;
    const hsx = this.sx / 2, hsy = this.sy / 2;

    // 投影（长度由楼体高度决定）
    r.castShadow(wx - hsx, wy - hsy, wx + hsx, wy + hsy, 0.5, this.height + 0.8);
    // 贴地接触阴影（墙脚 AO，避免建筑像贴纸浮在沙面上）
    r.shadow(wx, wy, hsx * 1.08, hsy * 1.08, 0.44, 0);

    // 建筑本体是静态的，烘焙成精灵后每帧只需一次 drawImage
    const spr = this.artSprite(r);
    if (spr) {
      r.drawWorldSprite(spr, spr.bx, spr.by);
    } else {
      this.drawArt(r, wx, wy, hsx, hsy);
    }

    // 受击闪白
    if (this.hitFlash > 0) {
      const p = r.worldToScreen(wx, wy, this.height * 0.5);
      r.ctx.save();
      r.ctx.globalAlpha = this.hitFlash * 2.2;
      r.ctx.globalCompositeOperation = 'lighter';
      r.ctx.fillStyle = 'rgba(255,120,90,0.5)';
      r.ctx.beginPath();
      r.ctx.ellipse(p.x, p.y, hsx * 66, this.height * 30, 0, 0, Math.PI * 2);
      r.ctx.fill();
      r.ctx.restore();
    }

    // 损坏状态：裂纹 / 焦痕 / 低耐久冒烟
    if (this.hp < this.maxHp) this.renderDamage(r);

    // 血条：受损时必显；完好建筑只在玩家附近显示，避免整座营地挂满绿条
    const ratio = this.hp / this.maxHp;
    let showBar = ratio < 0.999;
    if (!showBar && excavator) {
      const dx = excavator.x - this.x, dy = excavator.y - this.y;
      showBar = dx * dx + dy * dy < 12;
    }
    if (showBar) {
      r.healthBar(wx, wy, this.height + 0.6, this.hp, this.maxHp, Math.max(40, this.sx * 20));
    }
  }

  // 损坏状态叠加层：随耐久下降逐步加深
  renderDamage(r) {
    const ctx = r.ctx;
    if (!ctx || this.hp <= 0) return;
    const ratio = Math.max(0, Math.min(1, this.hp / this.maxHp));
    if (ratio >= 0.999) return;
    const z = r.camZoom || 1;
    const base = r.worldToScreen(this.x, this.y, 0);
    const halfW = Math.max(18, Math.min(150, (this.sx + this.sy) * 0.5 * 25 * z));
    const H = Math.max(28, this.height * 46 * z);
    let v = ((Math.round(this.x * 97) * 73856093) ^ (Math.round(this.y * 131) * 19349663)) >>> 0;
    const rnd = () => {
      v = (Math.imul(v, 1664525) + 1013904223) >>> 0;
      return v / 4294967296;
    };
    const hits = ratio < 0.3 ? 10 : ratio < 0.62 ? 6 : 3;
    ctx.save();
    ctx.lineCap = 'round';
    const topY = base.y - H * 0.95;
    for (let i = 0; i < hits; i++) {
      let xx = base.x + (rnd() - 0.5) * halfW * 1.6;
      let yy = base.y - 2 - rnd() * H * 0.35;
      ctx.strokeStyle = ratio < 0.35 ? 'rgba(24,14,8,0.68)' : 'rgba(46,30,18,0.5)';
      ctx.lineWidth = (0.8 + rnd() * 1.1) * Math.max(0.7, z);
      ctx.beginPath();
      ctx.moveTo(xx, yy);
      const seg = 2 + Math.floor(rnd() * 3);
      for (let k = 0; k < seg; k++) {
        xx += (rnd() - 0.5) * halfW * 0.36;
        yy -= (0.22 + rnd() * 0.5) * H * 0.16;
        if (xx < base.x - halfW) xx = base.x - halfW;
        if (xx > base.x + halfW) xx = base.x + halfW;
        if (yy < topY) yy = topY;
        ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    }
    // 墙脚焦黑 / 坍塌阴影
    ctx.fillStyle = 'rgba(26,16,10,' + (0.12 + (1 - ratio) * 0.2).toFixed(2) + ')';
    ctx.beginPath();
    ctx.ellipse(base.x, base.y, halfW * 0.92, Math.max(5, H * 0.07), 0, 0, Math.PI * 2);
    ctx.fill();
    const time = r.time || 0;
    // 起火：耐久越低，火点越多、火势越大
    const fireLevel = ratio < 0.2 ? 3 : ratio < 0.42 ? 2 : ratio < 0.64 ? 1 : 0;
    if (fireLevel > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const fcount = 1 + fireLevel;
      for (let i = 0; i < fcount; i++) {
        const fx = base.x + (rnd() - 0.5) * halfW * 1.35;
        const fy = base.y - H * (0.08 + rnd() * 0.5);
        const R = (16 + fireLevel * 9) * z;
        const g = ctx.createRadialGradient(fx, fy - R * 0.35, R * 0.04, fx, fy - R * 0.35, R);
        g.addColorStop(0, 'rgba(255,196,96,' + (0.30 + fireLevel * 0.08).toFixed(2) + ')');
        g.addColorStop(0.5, 'rgba(255,126,42,' + (0.16 + fireLevel * 0.05).toFixed(2) + ')');
        g.addColorStop(1, 'rgba(255,100,30,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(fx, fy - R * 0.2, R, R * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
        if (r.flame) {
          const fw = Math.max(4, halfW * (0.07 + fireLevel * 0.015));
          const fh = Math.max(10, H * (0.10 + fireLevel * 0.045));
          r.flame(fx, fy, fw, fh, 0.55 + fireLevel * 0.12, i * 3.1 + 1.7);
        }
        // 火星 / 余烬
        for (let s = 0; s < fireLevel + 1; s++) {
          const ph = (time * (0.7 + s * 0.18) + i * 0.37 + s * 0.23) % 1;
          const sx = fx + Math.sin(time * 2.2 + s * 2.1) * halfW * 0.12;
          const sy = fy - ph * H * 0.5;
          ctx.fillStyle = 'rgba(255,' + (170 + s * 20) + ',80,' + (0.7 * (1 - ph)).toFixed(2) + ')';
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(1, (1.4 + s * 0.4) * z), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
      // 濒临倒塌：间歇性小型爆燃
      if (ratio < 0.22) {
        const cyc = (time * 1.1 + this.x * 0.37 + this.y * 0.11) % 1;
        if (cyc < 0.08) {
          const a = cyc / 0.08;
          const px = base.x + Math.sin(time * 0.9 + this.x) * halfW * 0.5;
          const py = base.y - H * (0.18 + ((this.y * 0.31) % 1) * 0.32);
          const R = (10 + a * 24) * z;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const g = ctx.createRadialGradient(px, py, R * 0.05, px, py, R);
          g.addColorStop(0, 'rgba(255,246,204,' + (0.75 * (1 - a)).toFixed(2) + ')');
          g.addColorStop(0.35, 'rgba(255,168,58,' + (0.55 * (1 - a)).toFixed(2) + ')');
          g.addColorStop(1, 'rgba(200,60,20,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(px, py, R, R * 0.8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }
    // 受损墙体的碎屑/尘土持续掉落
    if (ratio < 0.62) {
      const chips = ratio < 0.3 ? 4 : 2;
      for (let i = 0; i < chips; i++) {
        const ph = (time * 0.4 + i * 0.31 + Math.abs(this.x * 0.07)) % 1;
        const dx = base.x + Math.sin(i * 2.3 + this.y) * halfW * 0.75;
        const startY = base.y - H * (0.7 + (i % 3) * 0.06);
        const dy = startY + ph * H * 0.65;
        ctx.fillStyle = 'rgba(70,54,40,' + (0.55 * (1 - ph)).toFixed(2) + ')';
        ctx.fillRect(dx, dy, Math.max(1.5, 2.6 * z), Math.max(2, 3.6 * z));
      }
    }
    // 烟雾：受损即起烟，濒毁时浓烟
    if (ratio < 0.6) {
      const heavy = ratio < 0.35;
      const topY = base.y - H * 0.86;
      const puffs = heavy ? 4 : 2;
      for (let i = 0; i < puffs; i++) {
        const ph = (time * (heavy ? 0.5 : 0.34) + i * 0.29) % 1;
        const sx = base.x + (i - (puffs - 1) / 2) * halfW * 0.36 + Math.sin(time * 1.4 + i) * 3 * z;
        const sy = topY - ph * H * (heavy ? 0.55 : 0.35);
        ctx.fillStyle = 'rgba(50,42,36,' + ((heavy ? 0.2 : 0.11) * (1 - ph)).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(sx, sy, (3 + ph * (heavy ? 12 : 8)) * z, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 静态建筑本体（地基 + 墙体 / 屋顶 / 风化细节）
  drawArt(r, wx, wy, hsx, hsy) {
    r.box(wx, wy, 0, this.sx + 0.36, this.sy + 0.36, 0.16, '#A98B68',
      { outline: '#7C6042', outlineWidth: 1, shadowAO: false, rim: false });

    const fn = RENDERERS[this.type] || RENDERERS.shop;
    // 院子杂物：画在楼体之前，让楼前围栏/台阶正确遮挡
    yardClutter(r, wx, wy, hsx, hsy, this.variant, this.vFlags);
    fn.call(this, r, wx, wy, hsx, hsy);

    // 塔架 / 桥 / 场地类没有连续外墙，墙面挂件与墙身风化、涂装会浮空，跳过
    const bare = WALLKIT_SKIP[this.type];
    if (!bare) {
      // 独立个体：墙面挂件（每栋楼的外挂结构各不相同）
      wallKit(r, wx, wy, hsx, hsy, this.height, this.variant);
      // 风化细节（雨渍/裂缝/碎石）
      this.weathering(r, wx, wy, hsx, hsy);
      // 每栋建筑的独立涂装
      this.accentDetail(r, wx, wy, hsx, hsy);
    }
  }

  // 取（必要时烘焙）建筑美术精灵；旋转中的建筑、或不支持离屏画布时返回 null
  artSprite(r) {
    if (!r.worldSprite || !r.drawWorldSprite) return null;
    if (isFinite(this.rotation) && this.rotation) return null;
    const z = r.camZoom;
    const HW = TILE_W / 2 * z, HH = TILE_H / 2 * z, ZU = Z_UNIT * z;
    const hsx = this.sx / 2, hsy = this.sy / 2;
    const cx = (this.x - this.y) * HW;
    const cy = (this.x + this.y) * HH;
    const ex = (hsx + hsy) * HW + 6;
    const eyTop = (hsx + hsy) * HH + (this.height + 3.2) * ZU + 6;
    const eyBot = (hsx + hsy) * HH + 8;
    // 夜间窗灯是另一套外观，昼夜各烘焙一份
    const night = (r.darkK || 0) > 0.25 ? 'n' : 'd';
    const key = 'bld|' + this.type + '|' + this.styleId + '|' +
      Math.round(this.height * 10) + '|' + this.variant + this.vFlags + '|' + night;
    const bx = cx - ex, by = cy - eyTop;
    const spr = r.worldSprite(key, bx, by, ex * 2, eyTop + eyBot, 4,
      (rr) => this.drawArt(rr, this.x, this.y, hsx, hsy));
    if (!spr) return null;
    // 同类型建筑共用精灵，贴图位置按各自包围盒
    return { canvas: spr.canvas, w: spr.w, h: spr.h, bx: bx, by: by };
  }
}

// ============================================================
// 各类型建筑渲染
// ============================================================
const RENDERERS = {

  // ---------- 仓库：两层木+金属，绿色波纹屋顶，屋顶设备齐全 ----------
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

// ============================================================
// 类型配置
// ============================================================
const BUILDING_TYPES = {
  warehouse:        { sx: 4.2, sy: 3.2, height: 2.36, rise: 1.0, hp: 420, name: '废弃仓库',
    loot: { material: [6, 12], food: [2, 5], medicine: [0, 2] } },
  garage:           { sx: 3.4, sy: 2.9, height: 2.41, rise: 0.4, hp: 320, name: '维修车库',
    loot: { material: [5, 10], fuel: [1, 3] } },
  diner:            { sx: 4.6, sy: 2.6, height: 2.31, rise: 0.72, hp: 300, name: '路边餐厅',
    loot: { food: [5, 10], water: [4, 8], noodle: [2, 4] } },
  stack:            { sx: 3.0, sy: 2.6, height: 2.11, rise: 0.4, hp: 260, name: '集装箱堆场',
    loot: { material: [8, 14], fuel: [1, 2] } },
  shop:             { sx: 2.4, sy: 2.0, height: 1.86, rise: 0.55, hp: 180, name: '便利店',
    loot: { food: [3, 6], water: [3, 6], medicine: [1, 3] } },
  house_ruin:       { sx: 2.2, sy: 1.9, height: 1.16, rise: 0.9, hp: 120, name: '房屋废墟',
    loot: { material: [2, 5] } },
  gas_station:      { sx: 3.6, sy: 2.6, height: 2.6, rise: 0.3, hp: 220, name: '加油站',
    loot: { fuel: [3, 6], oil: [3, 7] } },
  airplane_fuselage:{ sx: 3.2, sy: 3.0, height: 2.0, rise: 0.5, hp: 340, name: '飞机残骸',
    loot: { medicine: [2, 5], material: [4, 8] } },
  highspeed_rail:   { sx: 5.2, sy: 2.2, height: 2.38, rise: 0.3, hp: 380, name: '高铁车厢',
    loot: { material: [6, 12], food: [3, 7] } },
  tractor:          { sx: 2.8, sy: 2.4, height: 1.66, rise: 0.68, hp: 160, name: '农具棚',
    loot: { material: [4, 8], fuel: [1, 3] } },

  // 渲染映射
  supermarket:      { sx: 4.2, sy: 3.2, height: 2.36, rise: 1.0, hp: 400, name: '掩埋超市',
    loot: { food: [6, 12], water: [5, 10], medicine: [1, 3] } },

  // ---- 第一批新增建筑（复用现有渲染器 + 标识物） ----
  clinic:           { sx: 2.6, sy: 2.2, height: 1.86, rise: 0.55, hp: 200, name: '废弃诊所',
    loot: { medicine: [3, 6], water: [2, 4] } },
  rest_stop:        { sx: 4.6, sy: 2.6, height: 2.31, rise: 0.72, hp: 260, name: '沙埋服务区',
    loot: { food: [4, 8], water: [3, 6], noodle: [1, 3] } },
  pesticide_depot:  { sx: 4.2, sy: 3.2, height: 2.36, rise: 1.0, hp: 380, name: '农药仓库',
    loot: { material: [4, 8], food: [1, 3] } },
  pipe_node:        { sx: 2.8, sy: 2.4, height: 1.66, rise: 0.68, hp: 240, name: '输油管节点',
    loot: { oil: [6, 12], fuel: [4, 8] } },
  fuel_cistern:     { sx: 4.0, sy: 3.0, height: 2.6, rise: 0.3, hp: 300, name: '地下油罐',
    loot: { oil: [12, 20] } },
  school_bus:       { sx: 3.4, sy: 2.2, height: 1.6, rise: 0.4, hp: 200, name: '校车残骸',
    loot: { food: [2, 5], material: [3, 6] } },

  // ---- 第二批新增建筑（中难度） ----
  water_tower:      { sx: 3.2, sy: 3.0, height: 2.2, rise: 0.6, hp: 260, name: '倒塌水塔',
    loot: { water: [10, 16], material: [2, 4] } },
  supply_truck:     { sx: 3.8, sy: 2.2, height: 2.3, rise: 0.4, hp: 240, name: '军用补给卡车',
    loot: { medicine: [2, 5], material: [3, 6], fuel: [2, 4] } },
  comms_tower:      { sx: 3.0, sy: 2.6, height: 5.2, rise: 0.5, hp: 300, name: '通讯基站',
    loot: { material: [4, 8], fuel: [2, 4] } },
  drive_in:         { sx: 4.8, sy: 3.0, height: 3.6, rise: 0.6, hp: 300, name: '汽车影院',
    loot: { material: [5, 10], food: [1, 3] } },
  rail_yard:        { sx: 5.2, sy: 2.6, height: 2.6, rise: 0.3, hp: 380, name: '铁路调车场',
    loot: { material: [6, 12], fuel: [2, 5] } },
  solar_farm:       { sx: 5.0, sy: 3.4, height: 1.9, rise: 0.4, hp: 320, name: '光伏电站',
    loot: { material: [6, 12], fuel: [1, 3] } },
  wind_pump:        { sx: 3.0, sy: 2.8, height: 4.6, rise: 0.4, hp: 260, name: '风车水泵',
    loot: { water: [10, 16], material: [2, 4] } },
  checkpoint:       { sx: 4.2, sy: 3.0, height: 2.8, rise: 0.5, hp: 340, name: '军事检查站',
    loot: { medicine: [2, 5], material: [4, 8], fuel: [1, 3] } },
  concrete_plant:   { sx: 5.2, sy: 3.6, height: 3.4, rise: 0.5, hp: 400, name: '混凝土搅拌站',
    loot: { material: [12, 20], fuel: [1, 3] } },

  // ---- 第三批新增建筑（高难度地标） ----
  suspension_bridge:{ sx: 6.0, sy: 2.8, height: 3.4, rise: 1.0, hp: 600, name: '塌陷斜拉桥',
    loot: { material: [10, 18], fuel: [1, 3] } },
  bunker:           { sx: 4.2, sy: 3.4, height: 1.7, rise: 0.6, hp: 800, name: '地下军事地堡',
    loot: { medicine: [4, 8], material: [6, 12], fuel: [2, 5] } },
  refinery:         { sx: 5.6, sy: 4.0, height: 4.4, rise: 0.5, hp: 700, name: '废弃炼油厂',
    loot: { oil: [15, 25], fuel: [8, 15], material: [4, 8] } },
  dam_gate:         { sx: 6.0, sy: 3.0, height: 3.4, rise: 0.6, hp: 750, name: '大坝泄洪闸',
    loot: { water: [15, 24], material: [6, 12] } }
};

RENDERERS.supermarket = RENDERERS.warehouse;
RENDERERS['airplane_fuselage'] = RENDERERS.plane;
RENDERERS['highspeed_rail'] = RENDERERS.rail;
RENDERERS.tractor = RENDERERS.shed;
// 加油站用专用造型：便利小店 + 加油棚 + 加油机 + 立式招牌
RENDERERS.gas_station = RENDERERS.gas;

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

// ============================================================
// 管路 / 栏杆 / 线缆通用小件（世界坐标，供各渲染器复用）
// ============================================================

// 沿世界线段的栏杆：立柱 + 上扶手 + 中横杆
function railLine(r, x1, y1, x2, y2, z, h, color, postStep) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const n = Math.max(1, Math.round(len / (postStep || 0.55)));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const px = x1 + (x2 - x1) * t, py = y1 + (y2 - y1) * t;
    r.wline(0, 0, 0, [px, py, z], [px, py, z + h], color, 1.5, 0.9);
  }
  r.wline(0, 0, 0, [x1, y1, z + h], [x2, y2, z + h], color, 1.6, 0.92);
  r.wline(0, 0, 0, [x1, y1, z + h * 0.52], [x2, y2, z + h * 0.52], color, 1.1, 0.8);
}

// 悬垂电缆：两端固定，中间下垂
function cableLine(r, x1, y1, z1, x2, y2, z2, sag, color, w) {
  const n = 6;
  let px = x1, py = y1, pz = z1;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const nx = x1 + (x2 - x1) * t, ny = y1 + (y2 - y1) * t;
    const nz = z1 + (z2 - z1) * t - Math.sin(Math.PI * t) * sag;
    r.wline(0, 0, 0, [px, py, pz], [nx, ny, nz], color, w || 1.1, 0.9);
    px = nx; py = ny; pz = nz;
  }
}

// 管路：主管 + 若干道管箍
function pipeRun(r, x1, y1, z1, x2, y2, z2, color, w, collars) {
  r.wline(0, 0, 0, [x1, y1, z1], [x2, y2, z2], color, w || 2, 0.95);
  const n = collars == null ? 2 : collars;
  const dx = x2 - x1, dy = y2 - y1;
  const dl = Math.hypot(dx, dy) || 1;
  const ox = (-dy / dl) * 0.07, oy = (dx / dl) * 0.07;
  for (let i = 1; i <= n; i++) {
    const t = i / (n + 1);
    const px = x1 + dx * t, py = y1 + dy * t, pz = z1 + (z2 - z1) * t;
    r.wline(0, 0, 0, [px - ox, py - oy, pz], [px + ox, py + oy, pz], color, (w || 2) * 1.55, 0.9);
  }
}

// 阀门手轮
function valveWheel(r, x, y, z, color) {
  const ctx = r.ctx, zz = r.camZoom;
  const p = r.worldToScreen(x, y, z);
  ctx.save();
  ctx.strokeStyle = color || '#B84A3A';
  ctx.lineWidth = Math.max(1, 1.5 * zz);
  ctx.beginPath();
  ctx.arc(p.x, p.y, Math.max(1.8, 2.8 * zz), 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(p.x - 2.8 * zz, p.y); ctx.lineTo(p.x + 2.8 * zz, p.y);
  ctx.moveTo(p.x, p.y - 2.8 * zz); ctx.lineTo(p.x, p.y + 2.8 * zz);
  ctx.stroke();
  ctx.restore();
}

// 直爬梯：两根立杆 + 横档（沿 x 方向排布）
function ladder(r, x, y, z0, z1, w, color) {
  r.wline(0, 0, 0, [x, y, z0], [x, y, z1], color, 1.5, 0.9);
  r.wline(0, 0, 0, [x + w, y, z0], [x + w, y, z1], color, 1.5, 0.9);
  const n = Math.max(2, Math.round((z1 - z0) / 0.26));
  for (let i = 1; i < n; i++) {
    const zz = z0 + (z1 - z0) * (i / n);
    r.wline(0, 0, 0, [x, y, zz], [x + w, y, zz], color, 1.1, 0.85);
  }
}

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

// 塌陷斜拉桥：桥塔 + 断成两截的桥面 + 垂落的钢索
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

module.exports = { Building };
