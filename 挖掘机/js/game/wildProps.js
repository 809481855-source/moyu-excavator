const { ground } = require('./wildprops/shared.js');
const ruins = require('./wildprops/ruins.js');
const resources = require('./wildprops/resources.js');
const defenses = require('./wildprops/defenses.js');
const perimeter = require('./wildprops/perimeter.js');
const regionProps = require('./wildprops/regionProps.js');
const { DEF_PILES, defenseSprite } = defenses;
const {
  container, billboard, powerPole, camelBones, busStop, piano, motorcycle,
  stroller, sandbags, radSign, tentCamp, clothesline, fireBarrel,
  satelliteDish, trafficLight, vendingMachine
} = ruins;
const {
  cactusFruit, seaberry, scrapPile, medbox, batteryPack, clothRoll,
  electronics, waterTablets, cans,
  oilShale, aquifer, ammoBox, chemicalBarrel, seedPack,
  tankerTruck, armoredCar, helicopterWreck,
  tankWreck, nuclearBarrel, mutantNest
} = resources;
const { sandbagWall, junkPile, crateStack, tireStack, barrelCluster, carHull } = defenses;
const { razorWire, hedgehog, jerseyBarrier, woodBarricade, fenceSign, fencePatch } = perimeter;
const { campLamp, campSign, streetLamp, reed, lilyPad, hayBale, boatWreck, logPile } = regionProps;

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
    const spr = defenseSprite(r, p, def, fn);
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
