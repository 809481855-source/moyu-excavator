// ============================================================
// 建筑通用结构：涂装方案 / 屋顶 / 场地杂物 / 墙面挂件
// ============================================================
const prims = require('./prims.js');
const {
  panelY, panelX, windowY, windowX, windowLit, frontShown,
  claddingY, claddingX, corrugationY
} = prims;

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
  highspeed_rail: 1, gas_station: 1, pipe_node: 1, fuel_cistern: 1, bunker: 1,
  house_ruin: 1,
  lighthouse: 1, wind_turbine: 1, salt_works: 1, bridge_gate: 1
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

module.exports = {
  BUILDING_ACCENTS, WALLKIT_SKIP, buildingSeed, siteRand,
  roofKit, yardClutter, wallKit
};
