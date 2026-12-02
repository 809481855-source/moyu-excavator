// ============================================================
// 可破坏物件定义：耐久 / 碰撞半径 / 掉落表 / 掷落工具
// ============================================================

// ============================================================
// 可破坏物件定义
//  - hp：耐久；r：碰撞半径（世界单位，0 表示不阻挡通行）
//  - solid：是否拥有实体碰撞体；bar：血条高度（世界单位）
//  - loot：被彻底摧毁后掉落的末日生存资源区间
// 说明：地面贴花与轻飘植被不阻挡车辆，但同样可以被碾压/挖毁。
// ============================================================
const DESTRUCT_DEFS = {
  // 地面贴花 / 轻小植被（无实体碰撞）
  crater: { hp: 20, r: 0, solid: false, bar: 0.12, loot: {} },
  bones: { hp: 16, r: 0, solid: false, bar: 0.22, loot: { material: [0, 1] } },
  camelBones: { hp: 26, r: 0, solid: false, bar: 0.36, loot: { material: [1, 2] } },
  tumbleweed: { hp: 10, r: 0, solid: false, bar: 0.42, loot: {} },
  reed: { hp: 12, r: 0, solid: false, bar: 0.62, loot: { material: [1, 2] } },
  lilyPad: { hp: 8, r: 0, solid: false, bar: 0.16, loot: { food: [0, 1] } },
  shrub: { hp: 18, r: 0, solid: false, bar: 0.5, loot: { material: [1, 2] } },
  clothesline: { hp: 25, r: 0.45, solid: false, bar: 0.85, loot: { material: [1, 3] } },
  aquifer: { hp: 60, r: 0, solid: false, bar: 0.25, loot: { water: [12, 20] } },

  // 植被 / 岩石
  cactusFruit: { hp: 24, r: 0.3, solid: true, bar: 0.5, loot: { food: [2, 4] } },
  seaberry: { hp: 22, r: 0.3, solid: true, bar: 0.45, loot: { food: [2, 4] } },
  hayBale: { hp: 70, r: 0.55, solid: true, bar: 0.7, loot: { material: [2, 4], food: [1, 2] } },
  logPile: { hp: 80, r: 0.6, solid: true, bar: 0.5, loot: { material: [4, 7] } },
  rock: { hp: 60, r: 0.5, solid: true, bar: 0.45, loot: { material: [2, 4] } },
  boulder: { hp: 120, r: 0.8, solid: true, bar: 0.65, loot: { material: [4, 8] } },
  cactus: { hp: 40, r: 0.35, solid: true, bar: 0.65, loot: { food: [1, 2], material: [1, 2] } },
  deadTree: { hp: 80, r: 0.4, solid: true, bar: 0.95, loot: { material: [3, 6] } },
  palm: { hp: 90, r: 0.45, solid: true, bar: 1.0, loot: { material: [3, 6], food: [1, 2] } },
  planks: { hp: 40, r: 0.48, solid: true, bar: 0.3, loot: { material: [2, 4] } },

  // 桶 / 箱 / 堆垛
  barrel: { hp: 45, r: 0.4, solid: true, bar: 0.55, loot: { material: [2, 4], oil: [1, 3] } },
  fireBarrel: { hp: 45, r: 0.4, solid: true, bar: 0.55, loot: { fuel: [2, 4], material: [1, 2] } },
  barrelCluster: { hp: 80, r: 0.65, solid: true, bar: 0.55, loot: { material: [3, 5], oil: [2, 4] } },
  chemicalBarrel: { hp: 70, r: 0.6, solid: true, bar: 0.75, loot: { material: [4, 7], medicine: [1, 2] } },
  nuclearBarrel: { hp: 90, r: 0.65, solid: true, bar: 0.75, loot: { material: [5, 8], medicine: [2, 4] } },
  crateStack: { hp: 90, r: 0.65, solid: true, bar: 0.55, loot: { material: [3, 6], food: [1, 3] } },
  container: { hp: 260, r: 1.25, solid: true, bar: 1.1, loot: { material: [8, 14], food: [2, 5], water: [2, 4] } },
  junkPile: { hp: 70, r: 0.7, solid: true, bar: 0.5, loot: { material: [3, 6], tool: [0, 1] } },
  tireStack: { hp: 55, r: 0.55, solid: true, bar: 0.5, loot: { material: [2, 4] } },
  tires: { hp: 30, r: 0.45, solid: true, bar: 0.35, loot: { material: [1, 3] } },
  sandbags: { hp: 60, r: 0.55, solid: true, bar: 0.4, loot: { material: [2, 4] } },
  sandbagWall: { hp: 110, r: 0.9, solid: true, bar: 0.6, loot: { material: [4, 7] } },
  carHull: { hp: 180, r: 0.95, solid: true, bar: 0.85, loot: { material: [6, 10], fuel: [1, 3] } },
  razorWire: { hp: 40, r: 0.45, solid: true, bar: 0.35, loot: { material: [2, 3] } },
  hedgehog: { hp: 90, r: 0.65, solid: true, bar: 0.55, loot: { material: [3, 6] } },
  jerseyBarrier: { hp: 100, r: 0.8, solid: true, bar: 0.45, loot: { material: [3, 6] } },
  woodBarricade: { hp: 70, r: 0.7, solid: true, bar: 0.5, loot: { material: [3, 5] } },
  fenceSign: { hp: 25, r: 0.25, solid: true, bar: 0.75, loot: { material: [1, 2] } },
  fencePatch: { hp: 25, r: 0.3, solid: true, bar: 0.65, loot: { material: [1, 2] } },

  // 车辆 / 大件残骸
  wreck: { hp: 170, r: 1.0, solid: true, bar: 0.8, loot: { material: [5, 9], fuel: [1, 3] } },
  motorcycle: { hp: 80, r: 0.55, solid: true, bar: 0.65, loot: { material: [3, 5], fuel: [1, 2] } },
  stroller: { hp: 30, r: 0.35, solid: true, bar: 0.5, loot: { material: [1, 2] } },
  piano: { hp: 130, r: 0.75, solid: true, bar: 0.85, loot: { material: [5, 8] } },
  vendingMachine: { hp: 90, r: 0.5, solid: true, bar: 0.95, loot: { food: [3, 6], water: [2, 4] } },
  tankerTruck: { hp: 320, r: 1.5, solid: true, bar: 1.15, loot: { oil: [8, 15], fuel: [4, 8], material: [6, 10] } },
  armoredCar: { hp: 260, r: 1.2, solid: true, bar: 0.95, loot: { material: [8, 14], medicine: [2, 4] } },
  helicopterWreck: { hp: 300, r: 1.35, solid: true, bar: 1.05, loot: { material: [8, 14], medicine: [2, 4] } },
  tankWreck: { hp: 420, r: 1.5, solid: true, bar: 1.15, loot: { material: [12, 20], fuel: [3, 6] } },
  boatWreck: { hp: 140, r: 0.95, solid: true, bar: 0.75, loot: { material: [5, 8], food: [2, 4] } },
  tractor: { hp: 150, r: 1.0, solid: true, bar: 0.8, loot: { material: [5, 9], food: [1, 3] } },

  // 街道设施
  streetLamp: { hp: 50, r: 0.3, solid: true, bar: 1.5, loot: { material: [2, 4] } },
  campLamp: { hp: 50, r: 0.3, solid: true, bar: 1.5, loot: { material: [2, 4] } },
  trafficLight: { hp: 60, r: 0.35, solid: true, bar: 1.4, loot: { material: [2, 4] } },
  powerPole: { hp: 80, r: 0.4, solid: true, bar: 1.5, loot: { material: [3, 5] } },
  sign: { hp: 25, r: 0.3, solid: true, bar: 0.85, loot: { material: [1, 3] } },
  billboard: { hp: 90, r: 0.8, solid: true, bar: 1.3, loot: { material: [4, 8] } },
  busStop: { hp: 90, r: 0.75, solid: true, bar: 0.95, loot: { material: [3, 6] } },
  satelliteDish: { hp: 80, r: 0.6, solid: true, bar: 1.05, loot: { material: [3, 6], tool: [0, 1] } },
  tentCamp: { hp: 80, r: 0.9, solid: true, bar: 0.85, loot: { material: [3, 5], food: [1, 3], water: [1, 2] } },
  // 大门门牌是悬空挂件，不阻断车辆进出
  campSign: { hp: 60, r: 0.4, solid: false, bar: 1.05, loot: { material: [2, 4] } },
  radSign: { hp: 30, r: 0.3, solid: true, bar: 0.85, loot: { material: [1, 2] } },

  // 可采集资源节点
  scrapPile: { hp: 60, r: 0.55, solid: true, bar: 0.45, loot: { material: [4, 8] } },
  medbox: { hp: 40, r: 0.35, solid: true, bar: 0.55, loot: { medicine: [3, 6] } },
  batteryPack: { hp: 35, r: 0.3, solid: true, bar: 0.5, loot: { fuel: [2, 4] } },
  clothRoll: { hp: 35, r: 0.3, solid: true, bar: 0.5, loot: { material: [2, 4] } },
  electronics: { hp: 45, r: 0.35, solid: true, bar: 0.5, loot: { material: [3, 6] } },
  waterTablets: { hp: 25, r: 0.25, solid: true, bar: 0.45, loot: { water: [2, 4] } },
  cans: { hp: 25, r: 0.3, solid: true, bar: 0.4, loot: { food: [3, 6] } },
  oilShale: { hp: 70, r: 0.7, solid: true, bar: 0.45, loot: { oil: [8, 15] } },
  ammoBox: { hp: 70, r: 0.5, solid: true, bar: 0.55, loot: { material: [5, 9], medicine: [1, 3] } },
  seedPack: { hp: 30, r: 0.35, solid: true, bar: 0.45, loot: { food: [4, 8] } },
  mutantNest: { hp: 120, r: 1.0, solid: true, bar: 0.65, loot: { food: [10, 18], medicine: [2, 5] } }
};

// 树木（森林 / 湖畔）同样拥有耐久与碰撞
const TREE_DESTRUCT_DEFS = {
  pine: { hp: 130, r: 0.38, solid: true, bar: 0.95, loot: { material: [4, 7] } },
  birch: { hp: 90, r: 0.32, solid: true, bar: 0.85, loot: { material: [3, 5], food: [0, 1] } },
  deadPine: { hp: 60, r: 0.3, solid: true, bar: 0.8, loot: { material: [2, 5] } }
};

const FALLBACK_DESTRUCT = { hp: 60, r: 0.4, solid: true, bar: 0.7, loot: { material: [1, 3] } };

// 按区间掷出掉落
function rollLoot(loot, scale) {
  const out = [];
  if (!loot) return out;
  const k = scale == null ? 1 : scale;
  for (const type in loot) {
    const range = loot[type];
    if (!Array.isArray(range)) continue;
    const min = Math.max(0, Math.round(range[0] * k));
    const max = Math.max(min, Math.round(range[1] * k));
    const amount = min + Math.floor(Math.random() * (max - min + 1));
    if (amount > 0) out.push({ type: type, amount: amount });
  }
  return out;
}

module.exports = { DESTRUCT_DEFS, TREE_DESTRUCT_DEFS, FALLBACK_DESTRUCT, rollLoot };
