// ============================================================
// 大地图分区规划
// ------------------------------------------------------------
// 坐标系沿用营地的屏幕坐标系：
//   u = x + y   纵向（屏幕上向下）
//   v = x - y   横向（屏幕上向右）
// 营地背后的山体在 u < -5，可探索区为 u >= -5 的半张地图。
//
// 参考主流末日生存游戏的地图结构：
//   - 7 Days to Die 的 Navezgane：森林带贴着出生地，危险区域向外递进
//   - 辐射 4 / 新维加斯：用公路、铁路、河流切分区块，每个区块有地标
//   - Project Zomboid：一条公路主干串起多个定位不同的城镇
// 这里把营地放在地图北侧，向外依次铺开：城郊小镇 → 农田村庄 / 森林
// → 旧城区 → 湖区 / 工业区 / 军事禁区，主路始终能回望营地。
// ============================================================

const TAU = Math.PI * 2;

// ---------- 噪声（只用于地形边界，确定性、开销低） ----------
function hash01(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function smooth(t) { return t * t * (3 - 2 * t); }

function vnoise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const a = hash01(xi, yi, seed), b = hash01(xi + 1, yi, seed);
  const c = hash01(xi, yi + 1, seed), d = hash01(xi + 1, yi + 1, seed);
  const sx = smooth(xf), sy = smooth(yf);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

function fbm(x, y, seed) {
  return vnoise(x, y, seed) * 0.62 + vnoise(x * 2.1 + 13, y * 2.1 - 7, seed + 17) * 0.38;
}

// ---------- 坐标换算 ----------
function worldFromUV(u, v) { return { x: (u + v) / 2, y: (u - v) / 2 }; }
function uvOf(x, y) { return { u: x + y, v: x - y }; }

// ---------- 海岛规模 ----------
// 海岛整体在原有布局上线性放大一倍：分区中心、公路、海岸线同步外扩，
// 分区内部的建筑排布保持原尺寸（城镇肌理不变，只是彼此之间多出一倍荒野）。
const MAP_SCALE = 2;
const ISLAND_CX = 8.5, ISLAND_CY = 8.5;   // 海岛中心 = 营地中心
function scaleUV(u, v) {
  const p = worldFromUV(u, v);
  const nx = ISLAND_CX + (p.x - ISLAND_CX) * MAP_SCALE;
  const ny = ISLAND_CY + (p.y - ISLAND_CY) * MAP_SCALE;
  return { u: nx + ny, v: nx - ny };
}

// ---------- 外环内收 ----------
// 营地 120 单位以内（环城路与旧城区一带）保持原样，远端荒野按 0.62 向心压缩。
// 区划中心、区划建筑、公路端点走同一套映射，所以共享路口仍然严丝合缝；
// 只有外环支路那种“合成起点”会落到路外，由后面的吸附环节贴回主路网。
const INNER_KEEP_R = 120;
const OUTER_PULL = 0.8;
function pullUV(u, v) {
  const p = worldFromUV(u, v);
  const dx = p.x - ISLAND_CX, dy = p.y - ISLAND_CY;
  const r = Math.hypot(dx, dy);
  if (r <= INNER_KEEP_R) return { u, v };
  const nr = INNER_KEEP_R + (r - INNER_KEEP_R) * OUTER_PULL;
  const k = nr / r;
  const nx = ISLAND_CX + dx * k, ny = ISLAND_CY + dy * k;
  return { u: nx + ny, v: nx - ny };
}

// 椭圆归一化半径：0 = 中心，1 = 边缘
function ellipseK(rg, u, v) {
  const du = (u - rg.u) / rg.ru;
  const dv = (v - rg.v) / rg.rv;
  return Math.sqrt(du * du + dv * dv);
}

function inRect(rg, u, v) {
  return Math.abs(u - rg.u) <= rg.ru && Math.abs(v - rg.v) <= rg.rv;
}

// ---------- 域扭曲 ----------
// 用低频噪声把规则椭圆/矩形扭成自然的凹凸边界：
// 湖岸不会是正圆，林地边缘会有伸出的林带和凹进去的空地
function warpUV(u, v) {
  const du = (fbm(u * 0.033 + 61, v * 0.033 - 17, 7) - 0.5) * 30;
  const dv = (fbm(u * 0.029 - 23, v * 0.029 + 47, 13) - 0.5) * 30;
  return { u: u + du, v: v + dv };
}

// ============================================================
// 分区定义
// prio 越小越优先（小区域盖在大区域边缘上）
// ============================================================
const REGIONS = [
  {
    id: 'lake', name: '月牙湖', kind: 'lake', shape: 'ellipse', prio: 1,
    u: 108, v: 116, ru: 28, rv: 26,
    mini: { fill: 'rgba(86,150,178,0.62)', text: '#D6F2FA', label: '湖' },
    buildings: [
      { type: 'dam_gate', u: 104, v: 84 },
      { type: 'water_tower', u: 86, v: 86 },
      { type: 'rest_stop', u: 128, v: 88 },
      { type: 'wind_pump', u: 120, v: 84 },
      { type: 'supply_truck', u: 140, v: 116 },
      { type: 'house_ruin', u: 76, v: 104 }
    ],
    nodePool: ['aquifer', 'aquifer', 'waterTablets', 'seaberry', 'cans'],
    nodeCount: 10,
    propKinds: ['reed', 'reed', 'lilyPad', 'rock', 'deadTree', 'boatWreck', 'bones', 'tentCamp', 'shrub'],
    propTarget: 150,
    zombies: 3, npcs: 0
  },
  {
    id: 'wreck', name: '坠机荒原', kind: 'wreck', shape: 'ellipse', prio: 2,
    u: 112, v: -70, ru: 12, rv: 12,
    mini: { fill: 'rgba(148,128,98,0.55)', text: '#F0DFC0', label: '坠' },
    buildings: [
      { type: 'airplane_fuselage', u: 110, v: -70 },
      { type: 'highspeed_rail', u: 118, v: -62 },
      { type: 'supply_truck', u: 106, v: -78 }
    ],
    nodePool: ['helicopterWreck', 'armoredCar', 'ammoBox', 'scrapPile', 'medbox'],
    nodeCount: 6,
    propKinds: ['crater', 'crater', 'bones', 'container', 'barrel', 'planks', 'sandbags'],
    propTarget: 70,
    zombies: 4, npcs: 0
  },
  {
    id: 'military', name: '军事禁区', kind: 'military', shape: 'ellipse', prio: 3,
    u: 124, v: -104, ru: 17, rv: 16,
    mini: { fill: 'rgba(112,124,112,0.6)', text: '#DCE6D8', label: '军' },
    buildings: [
      { type: 'bunker', u: 124, v: -104 },
      { type: 'checkpoint', u: 112, v: -94 },
      { type: 'comms_tower', u: 136, v: -94 },
      { type: 'supply_truck', u: 112, v: -114 },
      { type: 'warehouse', u: 136, v: -116 }
    ],
    nodePool: ['ammoBox', 'ammoBox', 'medbox', 'batteryPack', 'tankWreck', 'nuclearBarrel'],
    nodeCount: 7,
    propKinds: ['sandbags', 'radSign', 'fireBarrel', 'container', 'satelliteDish', 'trafficLight', 'crater'],
    propTarget: 90,
    zombies: 5, npcs: 1
  },
  {
    id: 'town', name: '望沙镇', kind: 'town', shape: 'ellipse', prio: 4,
    u: 55, v: -58, ru: 22, rv: 17,
    mini: { fill: 'rgba(170,128,86,0.6)', text: '#FFF0D2', label: '镇' },
    buildings: [
      { type: 'gas_station', u: 55, v: -64 },
      { type: 'diner', u: 45, v: -52 },
      { type: 'shop', u: 45, v: -64 },
      { type: 'clinic', u: 65, v: -52 },
      { type: 'house_ruin', u: 38, v: -46 },
      { type: 'house_ruin', u: 72, v: -46 },
      { type: 'house_ruin', u: 38, v: -70 },
      { type: 'house_ruin', u: 72, v: -70 },
      { type: 'house_ruin', u: 47, v: -74 },
      { type: 'house_ruin', u: 63, v: -42 },
      { type: 'water_tower', u: 75, v: -58 },
      { type: 'wind_pump', u: 35, v: -58 },
      { type: 'school_bus', u: 61, v: -76 },
      { type: 'rest_stop', u: 53, v: -42 }
    ],
    nodePool: ['cans', 'medbox', 'clothRoll', 'scrapPile', 'waterTablets', 'electronics'],
    nodeCount: 11,
    propKinds: ['wreck', 'busStop', 'sign', 'barrel', 'tires', 'clothesline', 'piano', 'billboard', 'trafficLight', 'stroller'],
    propTarget: 210,
    zombies: 12, npcs: 2
  },
  {
    id: 'village', name: '青禾村', kind: 'village', shape: 'ellipse', prio: 5,
    u: 64, v: 62, ru: 20, rv: 18,
    mini: { fill: 'rgba(154,162,92,0.6)', text: '#F6F4D2', label: '村' },
    buildings: [
      { type: 'house_ruin', u: 54, v: 52 },
      { type: 'house_ruin', u: 74, v: 52 },
      { type: 'house_ruin', u: 54, v: 72 },
      { type: 'house_ruin', u: 74, v: 72 },
      { type: 'house_ruin', u: 34, v: 72 },
      { type: 'garage', u: 62, v: 58 },
      { type: 'tractor', u: 86, v: 64 },
      { type: 'wind_pump', u: 74, v: 46 },
      { type: 'water_tower', u: 42, v: 62 },
      { type: 'rest_stop', u: 64, v: 78 },
      { type: 'clinic', u: 80, v: 74 }
    ],
    nodePool: ['seedPack', 'seedPack', 'cans', 'clothRoll', 'waterTablets', 'scrapPile'],
    nodeCount: 10,
    propKinds: ['hayBale', 'hayBale', 'planks', 'tires', 'barrel', 'clothesline', 'deadTree', 'shrub', 'rock'],
    propTarget: 170,
    zombies: 7, npcs: 2
  },
  {
    id: 'forest', name: '枯木森林', kind: 'forest', shape: 'ellipse', prio: 6,
    u: 70, v: -106, ru: 30, rv: 32,
    mini: { fill: 'rgba(92,136,74,0.62)', text: '#DDF3CF', label: '林' },
    buildings: [
      { type: 'rest_stop', u: 70, v: -92 },
      { type: 'bunker', u: 60, v: -122 },
      { type: 'checkpoint', u: 88, v: -88 },
      { type: 'warehouse', u: 78, v: -128 },
      { type: 'house_ruin', u: 48, v: -100 },
      { type: 'house_ruin', u: 94, v: -112 },
      { type: 'comms_tower', u: 52, v: -126 }
    ],
    nodePool: ['seaberry', 'seaberry', 'cactusFruit', 'seedPack', 'scrapPile', 'medbox', 'clothRoll'],
    nodeCount: 12,
    propKinds: ['deadTree', 'shrub', 'shrub', 'rock', 'boulder', 'bones', 'tentCamp', 'planks', 'logPile'],
    propTarget: 300,
    zombies: 6, npcs: 1
  },
  {
    id: 'industrial', name: '铁锈工业区', kind: 'industrial', shape: 'rect', prio: 7,
    u: 126, v: -38, ru: 22, rv: 26,
    mini: { fill: 'rgba(132,120,108,0.62)', text: '#F0E2CE', label: '工' },
    buildings: [
      { type: 'refinery', u: 126, v: -38 },
      { type: 'pipe_node', u: 112, v: -28 },
      { type: 'fuel_cistern', u: 138, v: -46 },
      { type: 'concrete_plant', u: 112, v: -50 },
      { type: 'rail_yard', u: 134, v: -24 },
      { type: 'supply_truck', u: 104, v: -60 },
      { type: 'stack', u: 140, v: -34 },
      { type: 'solar_farm', u: 104, v: -40 }
    ],
    nodePool: ['oilShale', 'oilShale', 'chemicalBarrel', 'scrapPile', 'tankerTruck', 'batteryPack'],
    nodeCount: 12,
    propKinds: ['container', 'barrel', 'sandbags', 'fireBarrel', 'radSign', 'powerPole', 'tires', 'crater'],
    propTarget: 180,
    zombies: 10, npcs: 0
  },
  {
    id: 'city', name: '旧城区', kind: 'city', shape: 'rect', prio: 8,
    u: 78, v: 2, ru: 26, rv: 34,
    mini: { fill: 'rgba(152,148,140,0.62)', text: '#F4F2EC', label: '城' },
    buildings: [
      { type: 'supermarket', u: 78, v: -4 },
      { type: 'clinic', u: 66, v: -24 },
      { type: 'clinic', u: 90, v: -24 },
      { type: 'warehouse', u: 66, v: 24 },
      { type: 'warehouse', u: 90, v: 24 },
      { type: 'diner', u: 54, v: -14 },
      { type: 'diner', u: 54, v: 14 },
      { type: 'shop', u: 66, v: 8 },
      { type: 'shop', u: 90, v: 8 },
      { type: 'shop', u: 66, v: -8 },
      { type: 'shop', u: 90, v: -8 },
      { type: 'stack', u: 78, v: 28 },
      { type: 'stack', u: 78, v: -32 },
      { type: 'garage', u: 54, v: -28 },
      { type: 'garage', u: 54, v: 30 },
      { type: 'house_ruin', u: 96, v: 34 },
      { type: 'house_ruin', u: 96, v: -34 },
      { type: 'comms_tower', u: 96, v: -14 },
      { type: 'checkpoint', u: 46, v: 0 },
      { type: 'drive_in', u: 106, v: 42 }
    ],
    nodePool: ['scrapPile', 'scrapPile', 'electronics', 'medbox', 'cans', 'ammoBox', 'batteryPack', 'clothRoll'],
    nodeCount: 15,
    propKinds: ['wreck', 'wreck', 'motorcycle', 'trafficLight', 'trafficLight', 'vendingMachine', 'billboard',
      'container', 'busStop', 'stroller', 'tires', 'barrel', 'streetLamp', 'streetLamp'],
    propTarget: 220,
    zombies: 24, npcs: 3
  }
];

// ============================================================
// 岛屿布局：营地放在海岛正中央，各分区环绕营地均匀分布
// （分区内部的建筑排布整体平移，保持原有街区肌理）
// ============================================================
const LAYOUT_CENTERS = {
  city:       { x: 60.5,  y: 28.5 },   // 东南：旧城区（主城）
  industrial: { x: 78.5,  y: -9.5 },   // 东：铁锈工业区
  lake:       { x: 38.5,  y: -51.5 },  // 东北：月牙湖
  wreck:      { x: -46.5, y: -46.5 },  // 北：坠机荒原
  military:   { x: -51.5, y: -21.5 },  // 西北：军事禁区
  forest:     { x: -52.0, y: 52.0 },   // 西：枯木森林
  town:       { x: -26.5, y: 73.5 },   // 西南：望沙镇
  village:    { x: 70.0,  y: 70.0 }    // 南：青禾村
};

for (const rg of REGIONS) {
  const L = LAYOUT_CENTERS[rg.id];
  if (!L) continue;
  // 海岛放大 + 向心内收；建筑先记下原中心，等区划间距修正完再统一平移
  const p0 = scaleUV(L.x + L.y, L.x - L.y);
  const p = pullUV(p0.u, p0.v);
  rg._home = { u: rg.u, v: rg.v };
  rg.u = p.u;
  rg.v = p.v;
}

// ============================================================
// 海岛规划档案：每个区划的定位、威胁、传闻与重建规划
//  - role   在城市规划里的功能定位
//  - threat 1~5 级威胁（丧尸密度 / 环境危险）
//  - lore   进入区域时播放的一句末日见闻
//  - loot   该区最值得搜刮的物资
//  - plan   灾后重建规划说明（海岛规划沙盘里展示）
// ============================================================
const REGION_PLAN = {
  lake: {
    role: '水源地 · 渔业', threat: 2,
    lore: '月牙形的湖面静得反常，水下的东西比岸上的多。',
    loot: '淡水、净水片、鱼干', plan: '湖区：大坝取水口 + 北岸渔村 + 环湖路；禁止工业排污，保留湖岸缓冲带。'
  },
  wreck: {
    role: '航空残骸 · 搜救', threat: 3,
    lore: '客机的尾翼插在沙里，黑匣子还在发信号。',
    loot: '药品、电子件、军械', plan: '坠机区：机身与残骸带围出搜救营地；信号源留作导航地标。'
  },
  military: {
    role: '军事禁区 · 军械', threat: 5,
    lore: '地堡门半开着，里面传来发电机的低频嗡鸣。',
    loot: '军械、燃料、防辐射药', plan: '禁区：地堡 + 检查站 + 通信塔；外围双层铁丝网，下风向不设居住。'
  },
  town: {
    role: '望沙镇 · 居住与集市', threat: 3,
    lore: '镇口的钟停在 03:17，主街上的车都朝着出城方向。',
    loot: '食物、饮水、生活物资', plan: '镇区：一条主街 + 两进院落；镇口设加油站与路障，作为环岛补给点。'
  },
  village: {
    role: '青禾村 · 农业', threat: 2,
    lore: '田里的稻子早枯了，谷仓却有人定期打扫。',
    loot: '种子、粮食、净水', plan: '村庄：七处农家院 + 谷仓 + 水塔；田埂作天然防火带，扩建为海岛粮仓。'
  },
  forest: {
    role: '枯木森林 · 林业与隐蔽', threat: 3,
    lore: '树皮上刻着同一组数字，越往里越新。',
    loot: '木材、浆果、药品', plan: '林区：护林站 + 地堡 + 通信塔；保留林间土路作巡逻线，不砍伐水源涵养林。'
  },
  industrial: {
    role: '铁锈工业区 · 炼油与建材', threat: 4,
    lore: '管廊里还有压力，某个阀门在深夜自己转动。',
    loot: '石油、燃料、建材', plan: '工业区：炼油厂 + 罐区 + 混凝土站 + 铁路场；与居住区保持安全距离。'
  },
  city: {
    role: '旧城区 · 行政与商业', threat: 4,
    lore: '广播说这里是最后的城区，但街上只有风在走。',
    loot: '药品、电子件、军械', plan: '城区：方格街网 + 核心商圈 + 住宅外圈 + 城郊过渡带；以中央大道作疏散主轴。'
  }
};
for (const rg of REGIONS) {
  const p = REGION_PLAN[rg.id];
  if (p) Object.assign(rg, p);
}

// ============================================================
// 外环区划：海岛扩大到 600×600 后新增的六处地标
// ------------------------------------------------------------
// 内环八区仍围绕营地；外环按海岸方向铺开，车程 30~60 秒，
// 每个区都有独立的产业定位、威胁等级与重建规划，
// 让玩家有“下一处还没去过”的探索目标。
// u/v 为世界坐标换算后的最终值（中心已在海岛坐标系里）。
// ============================================================
const OUTER_REGIONS = [
  {
    id: 'harbor', name: '黑潮码头', kind: 'harbor', shape: 'ellipse', prio: 9,
    u: 260.5, v: 113.6, ru: 22, rv: 19,
    role: '深水港 · 物流与打捞', threat: 3,
    lore: '退潮时，集装箱像墓碑一样露出海面。',
    loot: '燃料、建材、航海物资',
    plan: '港口区：集装箱堆场 + 仓库 + 修船棚；沿海岸设防波堤与吊机，作为海运补给入口。',
    mini: { fill: 'rgba(86,132,150,0.66)', text: '#D8F0F6', label: '港' },
    nodePool: ['tankerTruck', 'chemicalBarrel', 'scrapPile', 'batteryPack', 'ammoBox', 'medbox'],
    nodeCount: 12,
    propKinds: ['container', 'container', 'barrel', 'barrel', 'wreck', 'tires', 'sandbags', 'crater', 'powerPole', 'trafficLight', 'busStop', 'boatWreck'],
    propTarget: 240,
    zombies: 14, npcs: 2,
    sites: [
      ['warehouse', -14, -4, 0.78, 1.0], ['stack', 10, -8, 0.7, 1.0],
      ['stack', 14, 4, 1.5, 0.95], ['stack', -8, 12, 0.4, 0.9],
      ['rail_yard', 2, 15, 0.85, 1.0], ['fuel_cistern', -16, 10, 0.2, 1.0],
      ['rest_stop', 6, -15, 0.62, 0.95], ['supply_truck', -4, -16, 1.1, 1.0],
      ['garage', 17, 13, 0.95, 0.9], ['comms_tower', -3, 2, 0.4, 1.0]
    ]
  },
  {
    id: 'lighthouse', name: '断潮灯塔', kind: 'lighthouse', shape: 'ellipse', prio: 10,
    u: -180.7, v: 212.0, ru: 16, rv: 16,
    role: '导航灯塔 · 海岸瞭望', threat: 2,
    lore: '灯室的玻璃碎了一半，但入夜后仍会自己亮起。',
    loot: '药品、淡水、电池',
    plan: '灯塔岬：灯塔 + 守塔人小屋 + 检查站；海崖边设风向标与救生艇，作为北岸航标。',
    mini: { fill: 'rgba(196,176,116,0.62)', text: '#FFF3D2', label: '塔' },
    nodePool: ['waterTablets', 'medbox', 'batteryPack', 'seaberry', 'cans'],
    nodeCount: 8,
    propKinds: ['rock', 'boulder', 'bones', 'boatWreck', 'deadTree', 'shrub', 'crater', 'tentCamp'],
    propTarget: 150,
    zombies: 6, npcs: 1,
    sites: [
      ['lighthouse', 0, -6, 0.78, 1.0], ['house_ruin', 10, 3, 0.5, 0.95],
      ['house_ruin', -9, 7, 1.1, 0.9], ['checkpoint', 4, 11, 0.8, 0.95],
      ['wind_pump', -12, -3, 0.9, 1.0], ['rest_stop', 12, -8, 0.4, 0.9]
    ]
  },
  {
    id: 'windridge', name: '西风高地', kind: 'windridge', shape: 'ellipse', prio: 11,
    u: -168.0, v: -185.0, ru: 23, rv: 20,
    role: '风电高地 · 能源与信号', threat: 4,
    lore: '上百台风机只剩三台还在转，叶片声像有人在哭。',
    loot: '建材、电池、燃料',
    plan: '高地能源区：风机阵列 + 变电站 + 通信中继 + 维护站；利用西风带为海岛供电。',
    mini: { fill: 'rgba(110,146,126,0.64)', text: '#DDF4E4', label: '风' },
    nodePool: ['batteryPack', 'scrapPile', 'oilShale', 'tankerTruck', 'electronics', 'ammoBox'],
    nodeCount: 12,
    propKinds: ['powerPole', 'powerPole', 'container', 'barrel', 'tires', 'crater', 'radSign', 'sandbags', 'wreck', 'deadTree'],
    propTarget: 220,
    zombies: 12, npcs: 1,
    sites: [
      ['wind_turbine', -10, -3, 0.8, 1.0], ['wind_turbine', 4, -12, 0.8, 1.0],
      ['wind_turbine', 14, 2, 0.8, 1.0], ['wind_turbine', -4, 13, 0.8, 1.0],
      ['wind_turbine', -16, 8, 0.8, 1.0], ['solar_farm', 10, 11, 0.6, 1.0],
      ['comms_tower', 0, 0, 0.4, 1.0], ['warehouse', 16, -9, 0.7, 0.9],
      ['garage', -14, -10, 1.0, 0.9], ['checkpoint', 6, 17, 0.6, 0.9]
    ]
  },
  {
    id: 'saltpan', name: '白沙盐田', kind: 'saltpan', shape: 'ellipse', prio: 12,
    u: -30.9, v: -271.6, ru: 21, rv: 18,
    role: '盐田 · 化工与净水', threat: 3,
    lore: '盐壳在风里发出细碎的裂响，积水映出不该存在的影子。',
    loot: '淡水、化学品、药品',
    plan: '盐田区：盐池 + 泵站 + 化工仓 + 蒸发塔；排水渠通向南部湿地，禁止饮用原水。',
    mini: { fill: 'rgba(196,190,170,0.62)', text: '#FFFFFF', label: '盐' },
    nodePool: ['waterTablets', 'chemicalBarrel', 'seaberry', 'medbox', 'oilShale', 'cans'],
    nodeCount: 10,
    propKinds: ['barrel', 'barrel', 'container', 'planks', 'tires', 'bones', 'crater', 'shrub', 'rock'],
    propTarget: 180,
    zombies: 9, npcs: 1,
    sites: [
      ['salt_works', -11, -3, 0.7, 1.0], ['salt_works', 9, 5, 1.1, 1.0],
      ['pipe_node', 2, -12, 0.5, 1.0], ['pipe_node', -4, 12, 0.9, 1.0],
      ['fuel_cistern', 14, -7, 0.3, 0.95], ['water_tower', -15, 7, 0.6, 1.0],
      ['warehouse', 4, 15, 0.8, 0.9], ['garage', 15, 12, 0.5, 0.9]
    ]
  },
  {
    id: 'quarantine', name: '第七隔离营', kind: 'quarantine', shape: 'ellipse', prio: 13,
    u: -235.5, v: -91.9, ru: 20, rv: 17,
    role: '隔离区 · 医疗与实验', threat: 5,
    lore: '铁丝网上挂着黄色隔离旗，广播还在重复同一句话：请留在室内。',
    loot: '药品、军械、实验记录',
    plan: '隔离营：医疗舱 + 观察塔 + 消毒通道 + 焚化炉；外围双层铁丝网与检查站，列为最高风险区。',
    mini: { fill: 'rgba(150,132,92,0.66)', text: '#FFF0C8', label: '疫' },
    nodePool: ['medbox', 'medbox', 'ammoBox', 'batteryPack', 'nuclearBarrel', 'chemicalBarrel', 'clothRoll'],
    nodeCount: 13,
    propKinds: ['razorWire', 'razorWire', 'sandbags', 'radSign', 'barrel', 'container', 'bones', 'crater', 'tentCamp', 'trafficLight'],
    propTarget: 220,
    zombies: 18, npcs: 0,
    sites: [
      ['quarantine', -9, -2, 0.8, 1.0], ['quarantine', 8, 5, 0.6, 1.0],
      ['checkpoint', 2, -12, 0.5, 1.0], ['checkpoint', -2, 13, 0.9, 0.95],
      ['bunker', 14, -8, 0.7, 1.0], ['comms_tower', -13, 8, 0.4, 1.0],
      ['supply_truck', 6, 14, 1.2, 1.0], ['warehouse', -15, -10, 0.9, 0.9],
      ['house_ruin', 15, 13, 0.5, 0.85]
    ]
  },
  {
    id: 'bridge', name: '断桥海峡', kind: 'bridge', shape: 'ellipse', prio: 14,
    u: 203.4, v: -222.1, ru: 18, rv: 16,
    role: '跨海通道 · 军事封锁', threat: 4,
    lore: '桥面断了三截，断口上还停着一辆没熄灯的车。',
    loot: '燃料、军械、建材',
    plan: '海峡桥头：斜拉桥残段 + 收费站 + 检查站 + 施工营地；桥下浅滩与沉船可作打捞点。',
    mini: { fill: 'rgba(128,140,150,0.64)', text: '#E6F2F8', label: '桥' },
    nodePool: ['tankerTruck', 'ammoBox', 'scrapPile', 'medbox', 'batteryPack', 'oilShale'],
    nodeCount: 11,
    propKinds: ['wreck', 'wreck', 'jerseyBarrier', 'trafficLight', 'barrel', 'sandbags', 'crater', 'tires', 'container', 'powerPole'],
    propTarget: 200,
    zombies: 15, npcs: 1,
    sites: [
      ['bridge_gate', -10, -2, 0.7, 1.0], ['bridge_gate', 9, 4, 1.1, 0.95],
      ['checkpoint', 2, -11, 0.5, 1.0], ['house_ruin', -4, 13, 0.9, 0.9],
      ['supply_truck', 13, -7, 0.3, 1.0], ['garage', -15, 8, 0.6, 0.9],
      ['concrete_plant', 5, 14, 0.8, 0.9]
    ]
  }
];
for (const rg of OUTER_REGIONS) REGIONS.push(rg);
// 外环区划同样向心内收：中心挪动，建筑以相对偏移跟随，区划内部排布不变
for (const rg of OUTER_REGIONS) {
  const p = pullUV(rg.u, rg.v);
  rg.u = p.u;
  rg.v = p.v;
}

// 内收后相邻区划会挤到一起（例如盐田压到枯木森林边上）：
// 做几轮轻量排斥，把间距拉回安全值；只挪中心，区划半径与内部排布不变。
for (let iter = 0; iter < 12; iter++) {
  let moved = false;
  for (let i = 0; i < REGIONS.length; i++) {
    for (let j = i + 1; j < REGIONS.length; j++) {
      const a = REGIONS[i], b = REGIONS[j];
      const du = b.u - a.u, dv = b.v - a.v;
      const d = Math.hypot(du, dv) || 0.01;
      const need = (Math.max(a.ru, a.rv) + Math.max(b.ru, b.rv)) * 1.18;
      if (d >= need) continue;
      const push = (need - d) * 0.5;
      const ux = du / d, uy = dv / d;
      a.u -= ux * push; a.v -= uy * push;
      b.u += ux * push; b.v += uy * push;
      moved = true;
    }
  }
  if (!moved) break;
}

// 区划中心定稿后，内环建筑按中心位移整体平移（保持街区肌理）
for (const rg of REGIONS) {
  if (!rg._home) continue;
  const du = rg.u - rg._home.u, dv = rg.v - rg._home.v;
  for (const b of (rg.buildings || [])) {
    b.u += du;
    b.v += dv;
  }
  delete rg._home;
}

// 按优先级排序，供 regionAtUV 使用
const REGIONS_BY_PRIO = REGIONS.slice().sort((a, b) => a.prio - b.prio);

// 公路网（u/v 坐标；kind: highway=柏油国道，dirt=土路）
// 营地居中的放射式路网：中央大道 + 环城路 + 八条分区支路 + 外圈环岛公路，
// 任意一条路的端点都落在另一条路上，全程成环、没有断头路。
const ROADS = [
  // ---- 中央大道：营地大门 → 环城路 → 青禾村（贯穿海岛南北主轴） ----
  { id: 'main', name: '中央大道', kind: 'highway', u1: 39, v1: 0, u2: 140, v2: 0, w: 7.0, crossings: [54, 66, 78, 90, 102, 114, 126] },

  // ---- 环城路：营地外的八边形环路，把八个方向的支路串起来 ----
  { id: 'ring0', name: '环城路·东南段', kind: 'dirt', u1: 59, v1: 42, u2: 76.4, v2: 0, w: 3.8 },
  { id: 'ring1', name: '环城路·南段', kind: 'dirt', u1: 76.4, v1: 0, u2: 59, v2: -42, w: 3.8 },
  { id: 'ring2', name: '环城路·西南段', kind: 'dirt', u1: 59, v1: -42, u2: 17, v2: -59.4, w: 3.8 },
  { id: 'ring3', name: '环城路·西段', kind: 'dirt', u1: 17, v1: -59.4, u2: -25, v2: -42, w: 3.8 },
  { id: 'ring4', name: '环城路·西北段', kind: 'dirt', u1: -25, v1: -42, u2: -42.4, v2: 0, w: 3.8 },
  { id: 'ring5', name: '环城路·北段', kind: 'dirt', u1: -42.4, v1: 0, u2: -25, v2: 42, w: 3.8 },
  { id: 'ring6', name: '环城路·东北段', kind: 'dirt', u1: -25, v1: 42, u2: 17, v2: 59.4, w: 3.8 },
  { id: 'ring7', name: '环城路·东段', kind: 'dirt', u1: 17, v1: 59.4, u2: 59, v2: 42, w: 3.8 },

  // ---- 八条分区支路：从环城路放射到各分区 ----
  { id: 'spokeCity', name: '旧城支路', kind: 'highway', u1: 76.4, v1: 0, u2: 89, v2: 32, w: 5.2 },
  { id: 'spokeInd', name: '厂区支路', kind: 'highway', u1: 59, v1: 42, u2: 69, v2: 88, w: 5.0 },
  { id: 'spokeWreck', name: '荒原支路', kind: 'dirt', u1: -42.4, v1: 0, u2: -93, v2: 0, w: 4.0 },
  { id: 'spokeMil', name: '禁区支路', kind: 'dirt', u1: -25, v1: -42, u2: -73, v2: -30, w: 4.0 },
  { id: 'spokeForest', name: '林场支路', kind: 'dirt', u1: 17, v1: -59.4, u2: 0, v2: -104, w: 4.2 },
  { id: 'spokeTown', name: '望沙镇支路', kind: 'dirt', u1: 59, v1: -42, u2: 47, v2: -100, w: 4.4 },

  // ---- 外圈环岛公路：把八个分区依次连成一圈，形成多组环路 ----
  { id: 'outer1', name: '旧城—厂区公路', kind: 'dirt', u1: 89, v1: 32, u2: 69, v2: 88, w: 4.2 },
  { id: 'outer2', name: '东岸公路', kind: 'dirt', u1: 69, v1: 88, u2: 23.3, v2: 88, w: 4.0 },
  { id: 'outer3', name: '北岸公路', kind: 'dirt', u1: -48, v1: 52, u2: -93, v2: 0, w: 4.0 },
  { id: 'outer4', name: '禁区联络线', kind: 'dirt', u1: -93, v1: 0, u2: -73, v2: -30, w: 3.8 },
  { id: 'outer5', name: '西北林道', kind: 'dirt', u1: -73, v1: -30, u2: 0, v2: -104, w: 3.8 },
  { id: 'outer6', name: '林场横线', kind: 'dirt', u1: 0, v1: -104, u2: 47, v2: -100, w: 3.8 },
  { id: 'outer7', name: '西南环岛路', kind: 'highway', u1: 47, v1: -100, u2: 140, v2: 0, w: 5.0 },
  { id: 'outer8', name: '城南环岛路', kind: 'highway', u1: 140, v1: 0, u2: 89, v2: 32, w: 5.0 },

  // ---- 环湖路：绕月牙湖一圈，西端接环城路、南段接东岸公路，全程贴着湖岸走 ----
  { id: 'lakeW', name: '环湖路·西岸', kind: 'dirt', u1: 34.86, v1: 52, u2: -48, v2: 52, w: 3.8 },
  { id: 'lakeN', name: '环湖路·北岸', kind: 'dirt', u1: -48, v1: 52, u2: -48, v2: 122, w: 3.8 },
  { id: 'lakeE', name: '环湖路·东岸', kind: 'dirt', u1: -48, v1: 122, u2: 23.3, v2: 122, w: 3.8 },
  { id: 'lakeS', name: '环湖路·南岸', kind: 'dirt', u1: 23.3, v1: 122, u2: 23.3, v2: 52, w: 3.8 }
];

// 海岛放大：公路网同步外扩。中央大道起点仍锚定营地大门（u=39），
// 其余节点按海岛中心等比放大，保证路网依旧首尾相接、没有断头路。
for (const rd of ROADS) {
  if (rd.id === 'main') {
    const e0 = scaleUV(rd.u2, rd.v2);
    const e = pullUV(e0.u, e0.v);
    rd.u2 = e.u; rd.v2 = e.v;
    if (rd.crossings) {
      rd.crossings = rd.crossings.map((cu) => {
        const c0 = scaleUV(cu, rd.v1);
        return pullUV(c0.u, c0.v).u;
      });
    }
  } else {
    const a0 = scaleUV(rd.u1, rd.v1), b0 = scaleUV(rd.u2, rd.v2);
    const a = pullUV(a0.u, a0.v), b = pullUV(b0.u, b0.v);
    rd.u1 = a.u; rd.v1 = a.v; rd.u2 = b.u; rd.v2 = b.v;
  }
}

// 外环支路：从环城路（内环八边形，半径 84）直接放射到六处外环区划。
// 起点取在环城路半径上，再由后面的吸附环节贴到环城路上；
// 走直线放射而不是绕外圈环路，避免西/北方向的区划车程被拉长一倍。
const RING_R = 84;
for (let i = 0; i < OUTER_REGIONS.length; i++) {
  const rg = OUTER_REGIONS[i];
  const p = worldFromUV(rg.u, rg.v);
  const dx = p.x - ISLAND_CX, dy = p.y - ISLAND_CY;
  const d = Math.hypot(dx, dy) || 1;
  const ax = ISLAND_CX + dx / d * RING_R;
  const ay = ISLAND_CY + dy / d * RING_R;
  const a = uvOf(ax, ay);
  ROADS.push({
    id: 'outerSpoke' + (i + 1),
    name: ['港口支路', '灯塔支路', '高地支路', '盐田支路', '隔离区支路', '断桥支路'][i] || '外环支路',
    kind: 'dirt',
    u1: a.u, v1: a.v, u2: rg.u, v2: rg.v, w: 4.2
  });
}
// 把外环支路起点吸附到最近的非支路公路（只改起点，终点仍是区划中心）
for (const rd of ROADS) {
  if (rd.id.indexOf('outerSpoke') !== 0) continue;
  const s = worldFromUV(rd.u1, rd.v1);
  let best = { d: Infinity, x: s.x, y: s.y };
  for (const o of ROADS) {
    if (o === rd || o.id.indexOf('outerSpoke') === 0) continue;
    const a = worldFromUV(o.u1, o.v1), b = worldFromUV(o.u2, o.v2);
    const dx = b.x - a.x, dy = b.y - a.y;
    const l2 = dx * dx + dy * dy || 1;
    let t = ((s.x - a.x) * dx + (s.y - a.y) * dy) / l2;
    t = Math.max(0, Math.min(1, t));
    const x = a.x + dx * t, y = a.y + dy * t;
    const dd = Math.hypot(s.x - x, s.y - y);
    if (dd < best.d) best = { d: dd, x, y };
  }
  if (best.d > 0.35) {
    const q = uvOf(best.x, best.y);
    rd.u1 = q.u; rd.v1 = q.v;
  }
}

// ---------- 查询 ----------
function regionAtUV(u, v) {
  const p = warpUV(u, v);
  for (let i = 0; i < REGIONS_BY_PRIO.length; i++) {
    const rg = REGIONS_BY_PRIO[i];
    // 街区类分区保持笔直，自然分区用扭曲后的边界
    const inside = rg.shape === 'rect' ? inRect(rg, u, v) : ellipseK(rg, p.u, p.v) <= 1;
    if (inside) return rg;
  }
  return null;
}

function regionAt(x, y) {
  return regionAtUV(x + y, x - y);
}

// 区域形状内随机点（u/v）
function randomPointInRegion(rg) {
  for (let i = 0; i < 24; i++) {
    const a = Math.random() * TAU;
    const rad = Math.sqrt(Math.random()) * 0.96;
    const u = rg.u + Math.cos(a) * rg.ru * rad;
    const v = rg.v + Math.sin(a) * rg.rv * rad;
    if (rg.shape === 'rect') {
      if (!inRect(rg, u, v)) continue;
    } else if (ellipseK(rg, u, v) > 1) continue;
    return { u, v, x: (u + v) / 2, y: (u - v) / 2 };
  }
  const p = worldFromUV(rg.u, rg.v);
  return { u: rg.u, v: rg.v, x: p.x, y: p.y };
}

// 到最近公路的距离（u/v 平面）
function distToRoadUV(u, v) {
  let best = 999, road = null;
  for (let i = 0; i < ROADS.length; i++) {
    const rd = ROADS[i];
    const du = rd.u2 - rd.u1, dv = rd.v2 - rd.v1;
    const len2 = du * du + dv * dv || 1;
    let t = ((u - rd.u1) * du + (v - rd.v1) * dv) / len2;
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    const cu = rd.u1 + du * t, cv = rd.v1 + dv * t;
    const d = Math.hypot(u - cu, v - cv);
    if (d < best) { best = d; road = rd; }
  }
  return { d: best, road };
}

// ============================================================
// 海岛：以营地为中心的一座圆形大岛
//  - 海岸线用角向噪声起伏，不会是一个死板的圆
//  - 由外向内：深海 → 浅海 → 沙滩 → 荒野地形
// ============================================================
const ISLAND = {
  cx: ISLAND_CX, // 海岛中心 = 营地中心（营地 u/v 中点为 u=17,v=0）
  cy: ISLAND_CY,
  radius: 252,   // 海岸线基础半径（瓦片）— 海岛整体扩大一倍
  radiusAmp: 14, // 海岸线起伏幅度
  beach: 9       // 沙滩宽度
};

// 到海岸线的距离（>0 表示在岛内）
function edgeDist(x, y) {
  const dx = x - ISLAND.cx, dy = y - ISLAND.cy;
  const r = Math.hypot(dx, dy);
  const a = Math.atan2(dy, dx);
  const ca = Math.cos(a), sa = Math.sin(a);
  // 角向低频噪声：同一条射线上噪声恒定，海岸线才会平滑起伏
  const n = fbm(ca * 2.6 + 13, sa * 2.6 - 7, 211) - 0.5;
  const n2 = fbm(ca * 7.3 - 21, sa * 7.3 + 5, 307) - 0.5;
  const coastR = ISLAND.radius + (n * 1.7 + n2 * 0.6) * ISLAND.radiusAmp;
  return coastR - r;
}

// 海岸判定：返回 'sea' / 'beach' / null（内陆）
function coastAt(x, y) {
  const d = edgeDist(x, y);
  if (d <= 0) return 'sea';
  // 这里之外一定在沙滩内侧，省掉噪声采样
  if (d > ISLAND.beach + 2) return null;
  const n = fbm(x * 0.09 + 37, y * 0.09 - 19, 401) - 0.5;
  const beachW = ISLAND.beach + n * 2.2;
  if (d < 1.6) return 'sea';          // 紧贴海岸的一圈永远是水，避免露出直线接缝
  if (d < beachW) return 'beach';
  return null;
}

function isSeaAt(x, y) {
  return coastAt(x, y) === 'sea';
}

// ============================================================
// 地形判定：返回瓦片类型
// sand 沙地 / grass 草地 / field 农田 / dirt 泥土 / gravel 砂砾
// concrete 水泥地 / asphalt 柏油 / mud 泥滩 / water 水域
// sea 海水 / beach 沙滩
// ============================================================
function terrainAt(u, v) {
  // ---- 海岛海岸：最外层是海水，其内一圈沙滩 ----
  const coast = coastAt((u + v) / 2, (u - v) / 2);
  if (coast) return coast;

  const n = fbm(u * 0.09, v * 0.09, 3);
  const n2 = fbm(u * 0.23 + 9, v * 0.23 - 5, 23);
  const n3 = fbm(u * 0.13 - 17, v * 0.13 + 31, 41);
  // 自然区域用扭曲后的坐标判定，人造街区（城区/工业区）保持笔直
  const wp = warpUV(u, v);
  const wu = wp.u, wv = wp.v;

  // ---- 月牙湖：水面 + 泥滩 + 草岸（岸线由扭曲后的椭圆决定） ----
  const lk = REGIONS[0];
  const kLake = ellipseK(lk, wu, wv);
  if (kLake < 1.14 + (n - 0.5) * 0.12) {
    if (kLake < 0.80 + (n - 0.5) * 0.12) return 'water';
    if (kLake < 0.98 + (n - 0.5) * 0.10) return 'mud';
    return n2 > 0.45 ? 'grass' : 'sand';
  }

  // ---- 旧城区：方格街区 + 不规则城郊边缘 ----
  const city = REGIONS[7];
  const inCity = inRect(city, u, v);
  const nearCity = Math.abs(u - city.u) <= city.ru + 8 && Math.abs(v - city.v) <= city.rv + 8;
  if (inCity || (nearCity && n3 > 0.68)) {
    const cu = u - city.u, cv = v - city.v;
    const du = Math.abs(((cu % 14) + 14) % 14);
    const dv = Math.abs(((cv % 12) + 12) % 12);
    const su = Math.min(du, 14 - du), sv = Math.min(dv, 12 - dv);
    // 街道：多数还是柏油，少数路段已经翻浆成土路
    if (su < 2.2 || sv < 2.0) return n2 > 0.34 ? 'asphalt' : 'dirt';
    // 街廓内部：停车场 / 空置荒地 / 庭院草地混杂
    if (n2 > 0.80) return 'gravel';
    if (n2 < 0.24) return 'dirt';
    if (n > 0.90) return 'grass';
    return 'concrete';
  }

  // ---- 铁锈工业区：只有几条主干道，其余是砾石堆场 ----
  const ind = REGIONS[6];
  if (inRect(ind, u, v)) {
    const cu = Math.abs(u - ind.u), cv = Math.abs(v - ind.v);
    if (cu % 24 < 2.4 || cv % 22 < 2.2) return 'asphalt';
    if (n2 > 0.62) return 'gravel';
    if (n2 < 0.28) return 'concrete';
    if (n > 0.80) return 'dirt';
    return 'gravel';
  }

  // ---- 望沙镇 ----
  const tw = REGIONS[3];
  if (ellipseK(tw, wu, wv) < 1.04 + (n - 0.5) * 0.10) {
    if (Math.abs(v - tw.v) < 2.6 || Math.abs(u - tw.u) < 2.6) return 'asphalt';
    if (n2 > 0.46) return n > 0.62 ? 'gravel' : 'dirt';
    if (n > 0.68) return 'grass';
    return 'concrete';
  }

  // ---- 青禾村：农田 + 土路 ----
  const vg = REGIONS[4];
  const kVg = ellipseK(vg, wu, wv);
  if (kVg < 1.05 + (n - 0.5) * 0.10) {
    const cu = u - vg.u, cv = v - vg.v;
    if (Math.abs(cu) < 2.0 || Math.abs(cv) < 2.0) return 'dirt';
    const block = (Math.floor((cu + 40) / 9) + Math.floor((cv + 40) / 9)) & 1;
    if (kVg < 0.86 || (block && kVg < 0.94)) return 'field';
    if (n2 > 0.72) return 'dirt';
    return 'grass';
  }
  if (kVg < 1.28 && n3 > 0.72) return 'field';

  // ---- 枯木森林 ----
  const fs = REGIONS[5];
  const kFs = ellipseK(fs, wu, wv);
  if (kFs < 1.02 + (n - 0.5) * 0.14) {
    if (n2 > 0.80 && kFs > 0.55) return 'dirt';
    return 'grass';
  }
  // 森林外围的破碎草地，避免出现生硬的椭圆边
  if (kFs < 1.32 && n3 > 0.62) return n2 > 0.5 ? 'grass' : 'dirt';

  // ---- 军事禁区 / 坠机荒原 ----
  const mil = REGIONS[2];
  if (ellipseK(mil, wu, wv) < 1.02 + (n - 0.5) * 0.10) {
    if (n2 > 0.66) return 'concrete';
    return 'gravel';
  }
  const wr = REGIONS[1];
  if (ellipseK(wr, wu, wv) < 1.05 + (n - 0.5) * 0.08) {
    if (n2 > 0.72) return 'gravel';
    return 'dirt';
  }

  // ---- 外环区划：按产业性质铺不同地表，让远处一眼能认出功能区 ----
  for (let oi = 0; oi < OUTER_REGIONS.length; oi++) {
    const org = OUTER_REGIONS[oi];
    const kO = ellipseK(org, wu, wv);
    if (kO >= 1.05 + (n - 0.5) * 0.10) continue;
    switch (org.kind) {
      case 'harbor':
        // 码头：水泥泊位 + 沥青堆场 + 被潮水泡烂的砂砾边
        if (kO > 0.88) return n2 > 0.5 ? 'sand' : 'gravel';
        if (n2 > 0.66) return 'asphalt';
        if (n2 < 0.24) return 'gravel';
        return 'concrete';
      case 'lighthouse':
        if (kO > 0.82) return 'sand';
        if (n2 > 0.7) return 'gravel';
        return 'grass';
      case 'windridge':
        if (kO > 0.86) return n2 > 0.55 ? 'gravel' : 'grass';
        return n2 > 0.6 ? 'grass' : 'dirt';
      case 'saltpan':
        return n2 > 0.62 ? 'gravel' : 'sand';
      case 'quarantine':
        if (kO > 0.9) return 'gravel';
        return n2 > 0.55 ? 'concrete' : 'asphalt';
      case 'bridge':
        if (kO > 0.86) return 'sand';
        return n2 > 0.5 ? 'asphalt' : 'gravel';
      default:
        return n2 > 0.5 ? 'dirt' : 'sand';
    }
  }

  // ---- 干涸河床：一条蜿蜒的砾石沟，横穿荒野，给探索一个自然地标 ----
  const nC = fbm(u * 0.05 - 33, v * 0.05 + 19, 91);
  const nD = fbm(u * 0.017 + 7, v * 0.017 - 23, 77);
  const bedU = 255 + Math.sin(v * 0.019 + 0.7) * 26 + Math.sin(v * 0.049 - 1.1) * 10;
  const bedD = Math.abs(u - bedU);
  if (bedD < 6.8) return n2 > 0.44 ? 'gravel' : 'dirt';
  if (bedD < 12.8) return nC > 0.5 ? 'dirt' : 'sand';

  // ---- 荒野材质：低频噪声决定成片的地表，高频只在边缘打散 ----
  if (nD > 0.60) {
    // 大片盐碱 / 砾石地
    if (nC > 0.5) return n2 > 0.5 ? 'gravel' : 'dirt';
    return n2 > 0.72 ? 'gravel' : 'sand';
  }
  if (nC > 0.60) return n2 > 0.46 ? 'dirt' : 'sand';
  if (n2 > 0.86) return 'gravel';
  return 'sand';
}

module.exports = {
  REGIONS,
  OUTER_REGIONS,
  ROADS,
  ISLAND,
  regionAt,
  regionAtUV,
  terrainAt,
  coastAt,
  isSeaAt,
  edgeDist,
  randomPointInRegion,
  distToRoadUV,
  worldFromUV,
  uvOf,
  ellipseK
};
