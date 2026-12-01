// 地表道具 / 资源节点 / 道具与废墟绘制
// 由主文件按功能块拆出：方法原样迁移，install() 挂到原型上，行为不变
const { UI } = require('../ui/uiTheme.js');
const { Zombie } = require('../entities/zombie.js');
const { renderWildProp, NODE_DEFS, NODE_SPAWN, NODE_KINDS } = require('./wildProps.js');
const { REGIONS, ROADS, regionAt, randomPointInRegion } = require('./worldRegions.js');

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

class WorldProps {
  // 地表道具：按分区布置（森林枯木、城区车残骸、村庄干草垛、湖畔芦苇）
  generateProps() {
    // 开阔荒野的基础点缀
    const base = ['rock', 'rock', 'rock', 'deadTree', 'tires', 'barrel', 'planks', 'cactus',
      'shrub', 'shrub', 'tumbleweed', 'palm', 'wreck', 'sign', 'bones',
      'crater', 'boulder', 'boulder'];
    const desertKinds = base.concat(base).concat([
      'container', 'billboard', 'powerPole', 'camelBones', 'busStop', 'piano',
      'motorcycle', 'stroller', 'sandbags', 'radSign', 'tentCamp', 'clothesline',
      'fireBarrel', 'satelliteDish', 'trafficLight', 'vendingMachine']);

    const place = (x, y, kind, opts) => {
      const o = opts || {};
      if (Math.abs(x) > this.width / 2 - 3 || Math.abs(y) > this.height / 2 - 3) return false;
      if (this.inCamp(x, y, -2.2)) return false;
      const tl = this.getTileAt(x, y);
      if (!tl) return false;
      const wet = tl.type === 'water' || tl.type === 'mud' || tl.type === 'sea';
      if (o.water ? !wet : wet) return false;
      if (o.water === 'mud' && tl.type !== 'mud') return false;
      for (const b of this.buildings) {
        if (Math.abs(b.x - x) < b.size * 0.72 && Math.abs(b.y - y) < b.size * 0.72) return false;
      }
      const gap = o.gap || 1.25;
      for (const p of this.props) {
        if (Math.abs(p.x - x) < gap && Math.abs(p.y - y) < gap) return false;
      }
      this.props.push({
        x, y, kind,
        s: o.s == null ? (0.7 + Math.random() * 0.7) : o.s,
        rot: o.rot == null ? Math.random() * Math.PI * 2 : o.rot,
        ang: 0
      });
      return true;
    };

    // ---- 各分区基础散落（只铺一层底，主要道具围绕建筑和街道成组） ----
    for (const rg of REGIONS) {
      const list = rg.propKinds || [];
      if (!list.length) continue;
      const want = Math.round((rg.propTarget || 100) * 0.34);
      let tries = 0, placed = 0;
      while (placed < want && tries < want * 8) {
        tries++;
        const p = randomPointInRegion(rg);
        const kind = list[Math.floor(Math.random() * list.length)];
        const opts = { gap: rg.kind === 'forest' ? 1.05 : 1.35 };
        if (kind === 'reed') { opts.water = 'mud'; opts.gap = 0.8; }
        else if (kind === 'lilyPad') { opts.water = true; opts.gap = 0.9; }
        if (place(p.x, p.y, kind, opts)) placed++;
      }
    }

    // ---- 建筑物前后院：按建筑功能堆对应杂物，形成成群的生活痕迹 ----
    const yardKinds = {
      warehouse: ['container', 'container', 'barrel', 'planks', 'tires'],
      shop: ['stroller', 'tires', 'barrel', 'vendingMachine', 'sign'],
      diner: ['piano', 'tires', 'barrel', 'stroller', 'clothesline'],
      clinic: ['barrel', 'sandbags', 'planks', 'tires'],
      garage: ['tires', 'tires', 'barrel', 'motorcycle', 'planks'],
      gas_station: ['barrel', 'tires', 'wreck', 'sign'],
      house_ruin: ['planks', 'tires', 'clothesline', 'barrel', 'bones', 'shrub'],
      stack: ['container', 'barrel', 'sandbags', 'planks'],
      refinery: ['barrel', 'barrel', 'radSign', 'container', 'fireBarrel'],
      fuel_cistern: ['barrel', 'sandbags', 'fireBarrel', 'radSign'],
      concrete_plant: ['sandbags', 'barrel', 'planks', 'container'],
      rail_yard: ['container', 'planks', 'tires', 'barrel'],
      supermarket: ['stroller', 'tires', 'barrel', 'vendingMachine'],
      rest_stop: ['wreck', 'barrel', 'tires', 'busStop'],
      school_bus: ['tires', 'planks', 'busStop'],
      checkpoint: ['sandbags', 'trafficLight', 'barrel', 'radSign'],
      bunker: ['sandbags', 'radSign', 'barrel'],
      comms_tower: ['barrel', 'sandbags', 'satelliteDish'],
      dam_gate: ['sandbags', 'barrel', 'planks'],
      water_tower: ['barrel', 'planks', 'tires'],
      wind_pump: ['planks', 'barrel', 'tires'],
      tractor: ['hayBale', 'planks', 'barrel'],
      solar_farm: ['planks', 'barrel', 'sandbags'],
      drive_in: ['stroller', 'wreck', 'tires', 'billboard'],
      airplane_fuselage: ['crater', 'bones', 'planks', 'barrel'],
      highspeed_rail: ['planks', 'tires', 'barrel', 'crater']
    };
    const countByZone = { city: 2, town: 2, village: 3, forest: 2, industrial: 3, military: 3, lake: 2, wreck: 4, roadside: 2, wild: 1 };
    for (const b of this.buildings) {
      const pool = yardKinds[b.type];
      if (!pool) continue;
      const n = Math.floor(Math.random() * 2) + (countByZone[b.zone] || 1);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const dist = 3.2 + Math.random() * 3.4;
        const x = b.x + Math.cos(a) * dist;
        const y = b.y + Math.sin(a) * dist;
        const kind = pool[Math.floor(Math.random() * pool.length)];
        place(x, y, kind, { gap: kind === 'container' ? 1.9 : 1.1 });
      }
    }

    // ---- 城区空地：废弃停车场 / 小广场，保证街区有疏有密 ----
    for (const lot of (this.buildingLots || [])) {
      if (Math.random() < 0.35) continue;
      const n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const x = lot.x + (Math.random() - 0.5) * 7;
        const y = lot.y + (Math.random() - 0.5) * 7;
        const kind = ['wreck', 'wreck', 'tires', 'barrel', 'stroller', 'streetLamp', 'billboard'][Math.floor(Math.random() * 7)];
        place(x, y, kind, { gap: 1.4 });
      }
    }

    // ---- 街道家具：城区与小镇沿街路灯、车辆，强化“街”的感觉 ----
    const city = REGIONS[7];
    for (let du = -22; du <= 22; du += 11) {
      for (const dv of [-4.1, 4.1]) {
        const u = city.u + du, v = city.v + dv;
        place((u + v) / 2, (u - v) / 2, 'streetLamp', { gap: 1.6 });
      }
      if (Math.random() < 0.6) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const u = city.u + du + 3, v = city.v + side * 2.6;
        place((u + v) / 2, (u - v) / 2, Math.random() < 0.5 ? 'wreck' : 'motorcycle',
          { gap: 1.4, rot: Math.PI / 4 });
      }
    }
    const town = REGIONS[3];
    for (let du = -18; du <= 18; du += 9) {
      for (const dv of [-5.0, 5.0]) {
        const u = town.u + du, v = town.v + dv;
        place((u + v) / 2, (u - v) / 2, 'streetLamp', { gap: 1.6 });
      }
      if (Math.random() < 0.5) {
        const u = town.u + du, v = town.v + (Math.random() < 0.5 ? -2.4 : 2.4);
        place((u + v) / 2, (u - v) / 2, 'wreck', { gap: 1.4 });
      }
    }

    // ---- 村庄：田埂上的干草垛与农具 ----
    const village = REGIONS[4];
    for (let i = 0; i < 90; i++) {
      const p = randomPointInRegion(village);
      const tl = this.getTileAt(p.x, p.y);
      if (!tl) continue;
      if (tl.type === 'field' && Math.random() < 0.5) {
        place(p.x, p.y, 'hayBale', { gap: 2.0, s: 0.85 + Math.random() * 0.4 });
      } else if (Math.random() < 0.18) {
        place(p.x, p.y, Math.random() < 0.5 ? 'planks' : 'tires', { gap: 1.6 });
      }
    }

    // ---- 工业区：厂区围栏与油桶阵 ----
    const ind = REGIONS[6];
    const iu0 = ind.u - 12, iu1 = ind.u + 12, iv0 = ind.v - 16, iv1 = ind.v + 16;
    for (let u = iu0; u <= iu1; u += 4.2) {
      place(((u + iv0) / 2), ((u - iv0) / 2), (Math.random() < 0.5 ? 'razorWire' : 'jerseyBarrier'), { gap: 1.4 });
      place(((u + iv1) / 2), ((u - iv1) / 2), (Math.random() < 0.5 ? 'razorWire' : 'jerseyBarrier'), { gap: 1.4 });
    }
    for (let v = iv0; v <= iv1; v += 4.2) {
      place(((iu0 + v) / 2), ((iu0 - v) / 2), (Math.random() < 0.5 ? 'razorWire' : 'jerseyBarrier'), { gap: 1.4 });
      place(((iu1 + v) / 2), ((iu1 - v) / 2), (Math.random() < 0.5 ? 'razorWire' : 'jerseyBarrier'), { gap: 1.4 });
    }

    // ---- 军事禁区：铁丝网围栏，入口留缺口 ----
    const mil = REGIONS[2];
    for (let a = 0; a < Math.PI * 2; a += 0.22) {
      const du = Math.cos(a) * 15, dv = Math.sin(a) * 13;
      if (du > 2 && Math.abs(dv) < 4.8) continue;   // 南侧入口
      const u = mil.u + du, v = mil.v + dv;
      place((u + v) / 2, (u - v) / 2, Math.random() < 0.65 ? 'razorWire' : 'sandbags', { gap: 1.3 });
    }

    // ---- 坠机荒原：沿坠毁方向的残骸带 ----
    const wreckSite = REGIONS[1];
    for (let i = 0; i < 34; i++) {
      const t = i / 34;
      const u = wreckSite.u - 12 + t * 30 + (Math.random() - 0.5) * 3;
      const v = wreckSite.v - 10 + t * 26 + (Math.random() - 0.5) * 3;
      place((u + v) / 2, (u - v) / 2,
        ['crater', 'planks', 'bones', 'barrel', 'tires'][Math.floor(Math.random() * 5)],
        { gap: 1.05 });
    }

    // ---- 湖畔：岸边破船与芦苇丛 ----
    const lake = REGIONS[0];
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * Math.PI * 2;
      const u = lake.u + Math.cos(a) * (lake.ru - 2);
      const v = lake.v + Math.sin(a) * (lake.rv - 2);
      const x = (u + v) / 2, y = (u - v) / 2;
      const tl = this.getTileAt(x, y);
      if (!tl) continue;
      if (tl.type === 'mud' || tl.type === 'grass') {
        place(x, y, Math.random() < 0.18 ? 'boatWreck' : 'reed', { gap: 1.1 });
      }
    }

    // ---- 公路沿线的车祸与路牌 ----
    const roadKinds = ['wreck', 'busStop', 'powerPole', 'sign', 'trafficLight', 'barrel'];
    for (const rd of ROADS) {
      const du = rd.u2 - rd.u1, dv = rd.v2 - rd.v1;
      const len = Math.hypot(du, dv) || 1;
      const ux = du / len, uy = dv / len;
      const nx = -uy, ny = ux;
      for (let t = 18; t < len - 4; t += 22 + Math.random() * 14) {
        if (Math.random() < 0.42) continue;
        const side = Math.random() < 0.5 ? 1 : -1;
        const off = rd.w / 2 + 1.4 + Math.random() * 1.4;
        const u = rd.u1 + ux * t + nx * off * side;
        const v = rd.v1 + uy * t + ny * off * side;
        const p = { x: (u + v) / 2, y: (u - v) / 2 };
        place(p.x, p.y, roadKinds[Math.floor(Math.random() * roadKinds.length)], { gap: 1.4 });
      }
    }

    // ---- 开阔荒野 ----
    const half = this.width / 2 - 6;
    const target = Math.round(150 * this.scale);
    let placedDesert = 0;
    let tries = 0;
    while (placedDesert < target && tries < target * 6) {
      tries++;
      const x = (Math.random() - 0.5) * half * 2;
      const y = (Math.random() - 0.5) * half * 2;
      if (regionAt(x, y)) continue;           // 分区内已有专属布置
      if (this.inCamp(x, y, -2.5)) continue;
      const dtl = this.getTileAt(x, y);
      if (!dtl || dtl.type === 'sea' || dtl.type === 'water') continue;   // 海面不放杂物
      this.props.push({
        x, y,
        kind: desertKinds[Math.floor(Math.random() * desertKinds.length)],
        s: 0.7 + Math.random() * 0.7,
        rot: Math.random() * Math.PI * 2,
        ang: 0
      });
      placedDesert++;
    }
  }

  // 可采集资源节点：按分区投放不同资源，靠近自动采集，之后原地再生
  generateResourceNodes() {
    this.resourceNodes = [];
    const poolDesert = NODE_SPAWN && NODE_SPAWN.length ? NODE_SPAWN : NODE_KINDS;

    const addNode = (x, y, kind) => {
      if (this.inCamp(x, y, -3)) return false;
      const tl = this.getTileAt(x, y);
      if (!tl || tl.type === 'water' || tl.type === 'mud' || tl.type === 'sea') return false;
      for (const b of this.buildings) {
        if (Math.abs(b.x - x) < b.size * 0.9 && Math.abs(b.y - y) < b.size * 0.9) return false;
      }
      for (const p of this.resourceNodes) {
        if (Math.abs(p.x - x) < 1.2 && Math.abs(p.y - y) < 1.2) return false;
      }
      const node = {
        x, y,
        kind,
        s: 0.9 + Math.random() * 0.45,
        rot: Math.random() * Math.PI * 2,
        ang: 0,
        node: true,
        ready: true,
        regrow: 0
      };
      this.props.push(node);
      this.resourceNodes.push(node);
      return true;
    };

    // 分区资源：森林多食物，城区多材料药品，工业区多油料，军事区多军火
    for (const rg of REGIONS) {
      const pool = rg.nodePool || [];
      if (!pool.length) continue;
      const want = rg.nodeCount || 6;
      let tries = 0, placed = 0;
      while (placed < want && tries < want * 60) {
        tries++;
        const p = randomPointInRegion(rg);
        if (addNode(p.x, p.y, pool[Math.floor(Math.random() * pool.length)])) placed++;
      }
    }

    // 荒野零散节点
    const half = this.width / 2 - 8;
    let tries = 0;
    const want = Math.round(8 * this.scale);
    let placed = 0;
    while (placed < want && tries < want * 40) {
      tries++;
      const x = (Math.random() - 0.5) * half * 2;
      const y = (Math.random() - 0.5) * half * 2;
      if (regionAt(x, y)) continue;
      if (addNode(x, y, poolDesert[Math.floor(Math.random() * poolDesert.length)])) placed++;
    }

    // 营地门口的资源带：沿大门外的公路两侧布置，居民出门就能采
    const c = this.camp;
    if (c) {
      const gateSpots = [
        ['oilShale', 7, -5.5], ['batteryPack', 9, 6.0], ['tankerTruck', 17, -7.5],
        ['scrapPile', 6, 7.5], ['cans', 12, 8.5], ['seaberry', 6, -7.0],
        ['medbox', 15, 5.0], ['scrapPile', 19, -5.5], ['cactusFruit', 11, -8.5]
      ];
      for (const [kind, du, dv] of gateSpots) {
        const u = c.uMax + du + (Math.random() - 0.5) * 1.6;
        const v = (c.gateV || 0) + dv + (Math.random() - 0.5) * 1.6;
        addNode(c.x + (u + v) / 2, c.y + (u - v) / 2, kind);
      }
    }
  }

  // 资源节点产出对应的入库类型（燃料/石油优先，其次是食物、饮水、药品、材料）
  carryTypeForNode(kind) {
    const def = NODE_DEFS[kind];
    if (!def) return 'material';
    const outs = def.outputs || [{ type: def.type }];
    const order = ['fuel', 'oil', 'food', 'water', 'medicine', 'material'];
    for (const t of order) {
      if (outs.some(o => o && o.type === t)) return t;
    }
    return 'material';
  }

  // 这个资源节点能否产油/产燃料（幸存者找油、营地送油用）
  isFuelNode(kind) {
    const def = NODE_DEFS[kind];
    if (!def) return false;
    const outs = def.outputs || [{ type: def.type }];
    return outs.some(o => o && (o.type === 'oil' || o.type === 'fuel'));
  }

  // 节点采集：挖掘机靠近 → 掉出资源 → 进入再生计时
  updateResourceNodes(dt) {
    const ex = this.excavator;
    if (!ex || !this.resourceNodes.length) return;
    for (const n of this.resourceNodes) {
      if (!n.ready) {
        n.regrow -= dt;
        if (n.regrow <= 0) { n.ready = true; n.regrow = 0; }
        continue;
      }
      const dx = ex.x - n.x, dy = ex.y - n.y;
      const d2 = dx * dx + dy * dy;
      const def = NODE_DEFS[n.kind];
      if (!def) continue;
      // 高难度节点：靠近会持续受到辐射伤害
      if (def.hazard && d2 < 4.4) ex.takeDamage(3 * dt);
      if (d2 > 2.1) continue;
      // 兼容单产出（type/amount）与多产出（outputs）两种定义
      const outs = def.outputs || [{ type: def.type, amount: def.amount }];
      for (const o of outs) {
        if (!o || !o.type || !o.amount) continue;
        const amount = o.amount[0] + Math.floor(Math.random() * (o.amount[1] - o.amount[0] + 1));
        this.spawnResourceDrop(n.x, n.y, o.type, amount);
      }
      // 变异巢穴：采集会惊醒丧尸
      if (def.spawnZombie) {
        for (let i = 0; i < def.spawnZombie; i++) {
          const zx = n.x + (Math.random() - 0.5) * 1.8;
          const zy = n.y + (Math.random() - 0.5) * 1.8;
          this.zombies.push(new Zombie(zx, zy, this.getRandomZombieType()));
        }
      }
      n.ready = false;
      n.regrow = def.regrow || 150;
    }
  }

  // ==========================================================
  // 可破坏物件：初始化 / 命中 / 摧毁 / 碰撞 / 状态渲染
  // ==========================================================

  // 物件的稳定标识：同一张地图（种子一致）刷新后仍能对应上
  propKey(p) {
    const prefix = p && p.isTree ? 'tree|' : 'prop|';
    return prefix + (p && p.kind ? p.kind : '?') + '|' +
      Math.round((p ? p.x : 0) * 10) + '|' + Math.round((p ? p.y : 0) * 10);
  }

  // 给物件补齐耐久 / 碰撞 / 掉落定义（可在动态新增物件时懒初始化）
  ensurePropDestructible(p) {
    if (!p) return p;
    if (p.maxHp != null && p.key) return p;
    const isTree = !!p.isTree;
    const def = (isTree ? TREE_DESTRUCT_DEFS[p.kind] : DESTRUCT_DEFS[p.kind]) || FALLBACK_DESTRUCT;
    const s = p.s == null ? 1 : p.s;
    const hpScale = isTree ? (0.85 + s * 0.3) : (0.75 + s * 0.35);
    p.maxHp = Math.max(8, Math.round(def.hp * hpScale));
    p.hp = p.maxHp;
    p.destructDef = def;
    p.destructR = def.r || 0;
    p.r = Math.max(0, p.destructR * (isTree ? Math.max(0.8, s) : s));
    p.solid = !!def.solid && p.r > 0;
    p.barZ = (def.bar == null ? 0.7 : def.bar) * (isTree ? Math.max(0.9, s) : s);
    const sx = Math.round(p.x * 97);
    const sy = Math.round(p.y * 131);
    p.seed = (((sx * 73856093) ^ (sy * 19349663)) >>> 0);
    p.key = this.propKey(p);
    return p;
  }

  // 世界生成结束后统一挂上可破坏属性
  initDestructibles() {
    if (this.props) for (const p of this.props) this.ensurePropDestructible(p);
    if (this.trees) for (const tr of this.trees) { tr.isTree = true; this.ensurePropDestructible(tr); }
  }

  // 目标点附近的可破坏物件（挖掘 / 攻击选目标）
  findDestructibleAt(wx, wy, range) {
    let best = null, bestD = 1e9;
    const reach = range == null ? 1.0 : range;
    const consider = (o) => {
      if (!o || o.hp <= 0) return;
      if (o.maxHp == null) this.ensurePropDestructible(o);
      const d = Math.hypot(o.x - wx, o.y - wy);
      const hit = reach + (o.r || 0) * 0.85;
      if (d > hit) return;
      if (d < bestD) { bestD = d; best = o; }
    };
    if (this.props) for (let i = 0; i < this.props.length; i++) consider(this.props[i]);
    if (this.trees) for (let i = 0; i < this.trees.length; i++) consider(this.trees[i]);
    return best;
  }

  // 扇形范围内的可破坏物件（攻击用）
  destructiblesInCone(cx, cy, range, direction, halfAngle) {
    const out = [];
    const test = (o) => {
      if (!o || o.hp <= 0) return;
      if (o.maxHp == null) this.ensurePropDestructible(o);
      const dx = o.x - cx, dy = o.y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > range + (o.r || 0) * 0.6 || dist < 0.01) return;
      let diff = Math.atan2(dy, dx) - direction;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) <= halfAngle) out.push(o);
    };
    if (this.props) for (let i = 0; i < this.props.length; i++) test(this.props[i]);
    if (this.trees) for (let i = 0; i < this.trees.length; i++) test(this.trees[i]);
    return out;
  }

  // 命中可破坏物件；返回 { destroyed, obj, loot }
  damageDestructible(obj, amount) {
    if (!obj || obj.hp == null || obj.hp <= 0) return null;
    obj.hp -= Math.max(1, amount);
    obj.hitFlash = 0.16;
    if (obj.hp > 0) return { destroyed: false, obj: obj };
    const loot = this.destroyDestructible(obj);
    return { destroyed: true, obj: obj, loot: loot };
  }

  // 彻底摧毁：从地图中永久移除（不可逆），并产出末日生存资源
  destroyDestructible(obj) {
    if (!obj) return [];
    if (obj.destroyed) return [];
    obj.destroyed = true;
    obj.hp = 0;
    const arr = obj.isTree ? this.trees : this.props;
    if (arr) {
      const idx = arr.indexOf(obj);
      if (idx >= 0) arr.splice(idx, 1);
    }
    if (obj.node && this.resourceNodes) {
      const ni = this.resourceNodes.indexOf(obj);
      if (ni >= 0) this.resourceNodes.splice(ni, 1);
    }
    if (!obj.key) obj.key = this.propKey(obj);
    if (this.destroyedProps) this.destroyedProps.add(obj.key);

    const def = obj.destructDef || FALLBACK_DESTRUCT;
    const scale = Math.max(0.7, Math.min(1.8, obj.s || 1));
    const loot = rollLoot(def.loot, scale);
    for (const it of loot) {
      const dx = (Math.random() - 0.5) * 1.4;
      const dy = (Math.random() - 0.5) * 1.4;
      if (this.spawnResourceDrop) this.spawnResourceDrop(obj.x + dx, obj.y + dy, it.type, it.amount);
    }
    // 大型残骸 / 油料物件：彻底破坏时爆炸起火；小型物件只留火苗
    const explosiveKinds = {
      tankerTruck: 1, chemicalBarrel: 1, nuclearBarrel: 1, barrelCluster: 1,
      fireBarrel: 1, armoredCar: 1, tankWreck: 1, helicopterWreck: 1, container: 1
    };
    const explosive = !obj.isTree && !!explosiveKinds[obj.kind];
    const big = !obj.isTree && (obj.maxHp || 0) >= 150;
    const flammable = !!(def.loot && (def.loot.oil || def.loot.fuel));
    if (this.spawnDestructionFx) {
      if (explosive || big) {
        this.spawnDestructionFx(obj.x, obj.y, Math.max(1.3, (obj.r || 0.6) * 1.6), {
          explosive: true, burnTime: explosive ? 18 : 12
        });
      } else if (flammable) {
        this.spawnDestructionFx(obj.x, obj.y, Math.max(0.9, (obj.r || 0.4) * 1.2), {
          blast: false, burn: true, burnTime: 7
        });
      }
    }
    if (!this.destroyEvents) this.destroyEvents = [];
    this.destroyEvents.push({
      x: obj.x, y: obj.y, kind: obj.kind, tree: !!obj.isTree,
      label: obj.isTree ? '树木' : (def.label || obj.kind), loot: loot,
      explosion: explosive || big
    });
    return loot;
  }

  // 读档：把已摧毁的物件从新生成的地图上移除，保证破坏不可逆
  applyDestroyedProps() {
    const set = this.destroyedProps;
    if (!set || !set.size) return 0;
    let removed = 0;
    const clean = (arr) => {
      if (!arr) return;
      for (let i = arr.length - 1; i >= 0; i--) {
        const o = arr[i];
        if (!o) continue;
        const key = o.key || this.propKey(o);
        if (!set.has(key)) continue;
        arr.splice(i, 1);
        removed++;
      }
    };
    clean(this.props);
    clean(this.trees);
    if (this.resourceNodes) {
      this.resourceNodes = this.resourceNodes.filter(n => !set.has(n.key || this.propKey(n)));
    }
    return removed;
  }

  // 车辆 / 实体的圆形碰撞推离（只针对有实体碰撞的物件与树木）
  resolvePropCollision(entity, radius) {
    if (!entity) return;
    const rr = radius == null ? 1.0 : radius;
    const pushOut = (o) => {
      if (!o || o.destroyed) return;
      if (o.maxHp == null) this.ensurePropDestructible(o);
      if (!o.solid) return;
      const minD = (o.r || 0) + rr;
      const dx = entity.x - o.x;
      const dy = entity.y - o.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minD * minD) return;
      let d = Math.sqrt(d2);
      if (d < 0.0001) {
        // 完全重叠：沿随机方向推开，避免卡死
        const a = (o.seed || 1) % 6.283;
        entity.x += Math.cos(a) * minD;
        entity.y += Math.sin(a) * minD;
        return;
      }
      const push = (minD - d) / d;
      entity.x += dx * push;
      entity.y += dy * push;
    };
    if (this.props) for (let i = 0; i < this.props.length; i++) pushOut(this.props[i]);
    if (this.trees) for (let i = 0; i < this.trees.length; i++) pushOut(this.trees[i]);
  }

  // 建筑倒塌后的废墟物理碰撞体：中心残堆 + 外围大块碎料
  // 与 renderRubble 使用同一套碎块分布，保证“看到的碎块就是碰到的碎块”
  // 废墟碎块是动态刚体：车辆撞上时会把碎块推开、带出速度并逐渐摩擦停下
  ensureRubbleChunks(rb) {
    if (!rb) return [];
    if (Array.isArray(rb.chunks) && rb.chunks.length) return rb.chunks;
    const chunks = [];
    const r = rb.r || 1;
    const seed = rb.seed || 0;
    for (let i = 0; i < 7; i++) {
      const a = seed + i * 1.7;
      const dist = (0.25 + (i % 4) * 0.16) * r;
      chunks.push({
        x: rb.x + Math.cos(a) * dist,
        y: rb.y + Math.sin(a) * dist * 0.85,
        r: Math.max(0.24, r * (0.13 + (i % 3) * 0.03)),
        variant: i % 3,
        rot: (i * 0.7) % 0.6 - 0.3,
        vx: 0, vy: 0, spin: 0
      });
    }
    rb.chunks = chunks;
    return chunks;
  }

  resolveRubbleCollision(entity, radius) {
    if (!entity || !this.rubble) return;
    const rr = radius == null ? 1.0 : radius;
    const fx = Math.cos(entity.rotation || 0), fy = Math.sin(entity.rotation || 0);
    const moveSpeed = entity.moving ? (entity.speed || 0) * 2 : 0;
    for (let i = 0; i < this.rubble.length; i++) {
      const rb = this.rubble[i];
      if (!rb || !(rb.r > 0)) continue;
      const chunks = this.ensureRubbleChunks(rb);
      for (let k = 0; k < chunks.length; k++) {
        const c = chunks[k];
        const dx = entity.x - c.x;
        const dy = entity.y - c.y;
        const minD = c.r + rr;
        const d2 = dx * dx + dy * dy;
        if (d2 >= minD * minD) continue;
        let d = Math.sqrt(d2);
        let nx = 0, ny = 0;
        if (d < 0.0001) {
          // 正好碾在碎块中心：沿车辆前进反方向推开
          nx = -fx; ny = -fy;
          d = 0.0001;
        } else {
          nx = dx / d; ny = dy / d;
        }
        const pen = minD - d;
        // 碎块让位：先脱离车体，再获得被推开的初速度
        c.x -= nx * pen;
        c.y -= ny * pen;
        let px = -nx, py = -ny;
        if (moveSpeed > 0) {
          px += fx * 0.95;
          py += fy * 0.95;
          const pl = Math.hypot(px, py) || 1;
          px /= pl; py /= pl;
        }
        const kick = 1.6 + moveSpeed * 0.55 + pen * 2.2;
        c.vx += px * kick;
        c.vy += py * kick;
        c.spin += (Math.random() - 0.5) * 2.2;
        // 车体受到少量反作用，保留“推开重物”的手感
        entity.x += nx * pen * 0.12;
        entity.y += ny * pen * 0.12;
      }
    }
  }

  // 废墟碎块的物理推进：摩擦减速、旋转、限制最大散落范围
  updateRubblePhysics(dt) {
    if (!this.rubble || !this.rubble.length || !(dt > 0)) return;
    const damp = Math.exp(-dt * 4.2);
    for (let i = 0; i < this.rubble.length; i++) {
      const rb = this.rubble[i];
      if (!rb || !(rb.r > 0)) continue;
      const chunks = this.ensureRubbleChunks(rb);
      const maxD = rb.r * 1.75;
      for (let k = 0; k < chunks.length; k++) {
        const c = chunks[k];
        const sp2 = c.vx * c.vx + c.vy * c.vy;
        if (sp2 > 0.0004) {
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.vx *= damp;
          c.vy *= damp;
        } else {
          c.vx = 0;
          c.vy = 0;
        }
        if (c.spin) {
          c.rot += c.spin * dt;
          c.spin *= Math.exp(-dt * 3.2);
          if (Math.abs(c.spin) < 0.01) c.spin = 0;
        }
        const dx = c.x - rb.x, dy = c.y - rb.y;
        const d = Math.hypot(dx, dy);
        if (d > maxD) {
          c.x = rb.x + (dx / d) * maxD;
          c.y = rb.y + (dy / d) * maxD;
          c.vx *= 0.25;
          c.vy *= 0.25;
        }
      }
    }
  }

  // 履带碾压：车体范围内的物件持续掉耐久，可直接压毁
  damageDestructiblesInTrack(entity, dt) {
    if (!entity || !(dt > 0)) return;
    const fx = Math.cos(entity.rotation), fy = Math.sin(entity.rotation);
    const halfLen = 1.75, halfWide = 1.15;
    const strength = 190 * dt;
    const hit = (arr) => {
      if (!arr) return;
      for (let i = arr.length - 1; i >= 0; i--) {
        const o = arr[i];
        if (!o || o.hp <= 0) continue;
        if (o.maxHp == null) this.ensurePropDestructible(o);
        const dx = o.x - entity.x, dy = o.y - entity.y;
        const along = dx * fx + dy * fy;
        const side = -dx * fy + dy * fx;
        const rad = (o.r || 0) * 0.8;
        if (Math.abs(along) > halfLen + rad || Math.abs(side) > halfWide + rad) continue;
        this.damageDestructible(o, strength);
      }
    };
    hit(this.props);
    hit(this.trees);
  }

  // 物件损坏状态 + 血条：受损时常驻血条，完好时靠近才显示
  renderPropDamage(r, obj) {
    if (!obj || obj.destroyed) return;
    if (obj.maxHp == null) this.ensurePropDestructible(obj);
    const ratio = Math.max(0, Math.min(1, obj.hp / obj.maxHp));
    if (obj.hitFlash > 0) obj.hitFlash = Math.max(0, obj.hitFlash - 0.016);
    const ctx = r.ctx;
    if (!ctx) return;
    const z = r.camZoom || 1;

    // 受击闪白
    if (obj.hitFlash > 0) {
      const p0 = r.worldToScreen(obj.x, obj.y, (obj.barZ || 0.6) * 0.55);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(0.7, obj.hitFlash * 3.4);
      ctx.fillStyle = 'rgba(255,150,110,0.55)';
      ctx.beginPath();
      ctx.ellipse(p0.x, p0.y, Math.max(8, (obj.r || 0.4) * 34 * z), Math.max(10, (obj.barZ || 0.6) * 22 * z), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (ratio < 0.999) this.drawDamageOverlay(r, obj, ratio);

    const ex = this.excavator;
    let show = ratio < 0.999;
    if (!show && ex) {
      const dx = ex.x - obj.x, dy = ex.y - obj.y;
      show = dx * dx + dy * dy < 12;   // 贴近时才显示，避免整屏挂满血条
    }
    if (!show) return;
    const width = Math.max(22, Math.min(78, ((obj.r || 0.4) * 2 + 0.28) * 32 * z));
    r.healthBar(obj.x, obj.y, obj.barZ || 0.7, obj.hp, obj.maxHp, width);
  }

  // 损坏状态：裂纹 / 焦痕 / 低耐久冒烟（确定性随机，不逐帧抖动）
  drawDamageOverlay(r, obj, ratio) {
    const ctx = r.ctx;
    if (!ctx) return;
    const z = r.camZoom || 1;
    const p = r.worldToScreen(obj.x, obj.y, (obj.barZ || 0.7) * 0.55);
    const halfW = Math.max(8, Math.min(72, ((obj.r || 0.4) * 30 + 6) * z));
    const H = Math.max(12, Math.min(96, (obj.barZ || 0.7) * 40 * z));
    let v = (obj.seed || 1) >>> 0;
    const rnd = () => {
      v = (Math.imul(v, 1664525) + 1013904223) >>> 0;
      return v / 4294967296;
    };
    const hits = ratio < 0.3 ? 7 : ratio < 0.62 ? 4 : 2;
    ctx.save();
    ctx.lineCap = 'round';
    const topY = p.y - H * 0.98;
    for (let i = 0; i < hits; i++) {
      let xx = p.x + (rnd() - 0.5) * halfW * 1.5;
      let yy = p.y - 2 - rnd() * H * 0.4;
      ctx.strokeStyle = ratio < 0.35 ? 'rgba(26,16,10,0.68)' : 'rgba(48,32,18,0.5)';
      ctx.lineWidth = (0.7 + rnd() * 1.0) * Math.max(0.7, z);
      ctx.beginPath();
      ctx.moveTo(xx, yy);
      const seg = 2 + Math.floor(rnd() * 3);
      for (let k = 0; k < seg; k++) {
        xx += (rnd() - 0.5) * halfW * 0.5;
        yy -= (0.25 + rnd() * 0.6) * H * 0.2;
        if (xx < p.x - halfW) xx = p.x - halfW;
        if (xx > p.x + halfW) xx = p.x + halfW;
        if (yy < topY) yy = topY;
        ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    }
    // 墙脚/地面的焦黑与碎屑
    ctx.fillStyle = 'rgba(28,18,12,' + (0.10 + (1 - ratio) * 0.16).toFixed(2) + ')';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, halfW * 0.8, Math.max(2.5, H * 0.1), 0, 0, Math.PI * 2);
    ctx.fill();
    // 低耐久：缓慢冒烟
    if (ratio < 0.35) {
      const t = r.time || 0;
      for (let i = 0; i < 3; i++) {
        const ph = (t * 0.65 + i * 0.37) % 1;
        const sx = p.x + (i - 1) * halfW * 0.35 + Math.sin(t * 1.7 + i) * 2 * z;
        const sy = p.y - H * 0.65 - ph * H * 0.9;
        ctx.fillStyle = 'rgba(54,46,40,' + (0.22 * (1 - ph)).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(sx, sy, (3 + ph * 8) * z, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 生成破坏特效：爆炸（含冲击波/火球/碎片/火星）+ 持续燃烧
  spawnDestructionFx(x, y, size, opts) {
    const o = opts || {};
    if (!this.destructionFx) this.destructionFx = [];
    const s = Math.max(0.8, size || 2);
    const seed = (Math.random() * 2147483000) | 0;
    if (o.blast !== false) {
      this.destructionFx.push({
        type: 'blast', x: x, y: y, t: 0,
        dur: 1.55 + Math.min(0.85, s * 0.16),
        size: s, seed: seed, explosive: !!o.explosive
      });
      // 二次小爆点，制造连续炸裂感
      const pops = s >= 2.4 ? 3 : 1;
      for (let i = 0; i < pops; i++) {
        this.destructionFx.push({
          type: 'pop', x: x + (Math.random() - 0.5) * s * 0.9,
          y: y + (Math.random() - 0.5) * s * 0.9,
          t: -0.12 - i * 0.16, dur: 0.55,
          size: Math.max(0.7, s * 0.42), seed: seed + i * 977
        });
      }
    }
    if (o.burn !== false) {
      this.destructionFx.push({
        // 有爆炸时先放完爆焰，残骸再逐渐起火
        type: 'burn', x: x, y: y, t: o.blast === false ? 0 : -0.8,
        dur: o.burnTime || (s >= 2.4 ? 26 : 12),
        size: s, seed: seed + 131
      });
    }
    // 防止极端情况下堆积过多特效
    if (this.destructionFx.length > 64) {
      this.destructionFx.splice(0, this.destructionFx.length - 64);
    }
  }

  updateDestructionFx(dt) {
    const list = this.destructionFx;
    if (!list || !list.length) return;
    for (let i = list.length - 1; i >= 0; i--) {
      const fx = list[i];
      fx.t += dt;
      if (fx.t > fx.dur) list.splice(i, 1);
    }
  }

  renderProp(r, p) {
    // 朝向：编辑器里可按 15/30/45/60/90° 旋转（p.ang）
    r = this.spinRenderer(r, p);
    // 新增道具与资源节点：交给独立模块绘制
    if (renderWildProp(r, p)) return;
    const ctx = r.ctx;
    const z = r.camZoom;
    const x = p.x, y = p.y, s = p.s;
    // 风让植被摆动（风力越大摆幅越大）
    const wind = r.wind || 0.2;
    const sway = Math.sin(r.time * (1.5 + wind * 2.1) + p.rot) * (0.8 + wind * 3.2);

    if (p.kind === 'rock') {
      r.shadow(x, y, 0.5 * s, 0.34 * s, 0.4);
      const base = r.worldToScreen(x, y, 0);
      const n = 2 + Math.floor(s * 2);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + p.rot;
        const ox = Math.cos(a) * 0.16 * s;
        const oy = Math.sin(a) * 0.1 * s;
        const c = r.worldToScreen(x + ox, y + oy, 0.03);
        const rr = (0.16 + (i % 2) * 0.08) * s * 26 * z;
        const g = ctx.createRadialGradient(c.x - rr * 0.3, c.y - rr * 0.5, rr * 0.1, c.x, c.y, rr);
        g.addColorStop(0, '#C8AE8A');
        g.addColorStop(0.6, '#A98E6A');
        g.addColorStop(1, '#7E6647');
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, rr, rr * 0.62, 0, 0, Math.PI * 2);
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(70,52,32,0.6)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
      return;
    }

    if (p.kind === 'deadTree') {
      r.shadow(x, y, 0.42 * s, 0.3 * s, 0.42);
      const b = r.worldToScreen(x, y, 0);
      const h = 42 * s * z;
      ctx.save();
      ctx.strokeStyle = '#6E5236';
      ctx.lineCap = 'round';
      ctx.lineWidth = 3.2 * s * z;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.quadraticCurveTo(b.x + 2 * z + sway * 0.5, b.y - h * 0.6, b.x + 2 * z + sway, b.y - h);
      ctx.stroke();
      ctx.lineWidth = 1.8 * s * z;
      const dn = 3 + (Math.abs(Math.round(x * 41 + y * 23)) % 3);
      for (let i = 0; i < dn; i++) {
        const t = 0.4 + i * (0.5 / dn);
        const sx = b.x + 2 * z * t;
        const sy = b.y - h * t;
        const dir = i % 2 === 0 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(sx + dir * 10 * z, sy - 6 * z, sx + dir * 16 * z, sy - 13 * z);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    if (p.kind === 'tires') {
      r.shadow(x, y, 0.36, 0.3, 0.35);
      r.tires(x, y, 0, 1 + Math.round(p.s));
      return;
    }

    if (p.kind === 'barrel') {
      r.shadow(x, y, 0.3, 0.24, 0.4);
      const cols = ['#8C5A3C', '#5A6E72', '#A8862E'];
      r.barrel(x, y, 0, cols[Math.abs(Math.round(x * 7 + y * 13)) % 3]);
      return;
    }

    if (p.kind === 'planks') {
      r.shadow(x, y, 0.5, 0.35, 0.3);
      // 每处木板堆的层数与歪斜角度不同
      const pv = Math.abs(Math.round(x * 31 + y * 17)) % 3;
      const pn = 2 + pv;
      for (let i = 0; i < pn; i++) {
        r.obox(x + (i - (pn - 1) / 2) * (0.22 - pv * 0.03), y + (i - (pn - 1) / 2) * 0.14, 0.02 + i * 0.06,
          0.9 * s, 0.16, 0.06, p.rot + i * (0.22 + pv * 0.08),
          pv === 2 ? '#8A6A46' : '#9A7448', { outline: '#6A4C2A', outlineWidth: 0.8, rim: false });
      }
      return;
    }

    // 干枯灌木（枝条数与形态按位置不同）
    if (p.kind === 'shrub') {
      r.shadow(x, y, 0.34 * s, 0.24 * s, 0.34);
      const b = r.worldToScreen(x, y, 0);
      const sv = Math.abs(Math.round(x * 53 + y * 29)) % 3;
      const branches = 5 + sv * 2;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#8E7B4C';
      for (let i = 0; i < branches; i++) {
        const a = p.rot + i * (6.283 / branches);
        const len = (10 + (i % 3) * 5 + sv * 2) * s * z;
        ctx.lineWidth = (1.7 - (i % 2) * 0.5) * z;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.quadraticCurveTo(b.x + Math.cos(a) * len * 0.45 + sway * 0.5, b.y - len * 0.7,
          b.x + Math.cos(a) * len + sway, b.y - len);
        ctx.stroke();
      }
      ctx.fillStyle = sv === 1 ? 'rgba(150,138,96,0.6)' : 'rgba(168,146,88,0.65)';
      for (let i = 0; i < 3 + sv; i++) {
        const a = p.rot + i * 1.5;
        const len = (9 + (i % 3) * 4) * s * z;
        ctx.beginPath();
        ctx.ellipse(b.x + Math.cos(a) * len, b.y - len * 0.95, 2.4 * z, 1.4 * z, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    // 风滚草
    if (p.kind === 'tumbleweed') {
      r.shadow(x, y, 0.3 * s, 0.2 * s, 0.3);
      const b = r.worldToScreen(x, y, 0);
      const R = 13 * s * z;
      ctx.save();
      ctx.strokeStyle = '#B79C66';
      ctx.lineWidth = 1.05 * z;
      ctx.lineCap = 'round';
      for (let i = 0; i < 9; i++) {
        const a = p.rot + i * 0.7;
        ctx.beginPath();
        ctx.ellipse(b.x, b.y - R * 0.85, R, R * 0.56, a, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(120,98,60,0.5)';
      ctx.beginPath();
      ctx.arc(b.x, b.y - R * 0.85, R * 0.92, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // 枯棕榈
    if (p.kind === 'palm') {
      r.shadow(x, y, 0.46 * s, 0.3 * s, 0.4);
      const b = r.worldToScreen(x, y, 0);
      const hh = (48 + 8 * Math.sin(x * 7.3 + y * 3.1)) * s * z;
      const tipX = b.x + 4 * z + sway * 1.4, tipY = b.y - hh;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#8A6A44';
      ctx.lineWidth = 5.2 * s * z;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.quadraticCurveTo(b.x + 9 * z, b.y - hh * 0.55, tipX, tipY);
      ctx.stroke();
      // 树干环纹
      ctx.strokeStyle = 'rgba(92,68,42,0.5)';
      ctx.lineWidth = 1 * z;
      for (let i = 1; i < 7; i++) {
        const t = i / 7;
        const px = b.x + (tipX - b.x) * t + Math.sin(t * Math.PI) * 4 * z;
        const py = b.y - hh * t;
        ctx.beginPath();
        ctx.moveTo(px - 2.6 * z, py);
        ctx.lineTo(px + 2.6 * z, py);
        ctx.stroke();
      }
      // 叶片
      ctx.strokeStyle = '#5E7A3E';
      ctx.lineWidth = 2.4 * z;
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * 0.12 + (i / 6) * Math.PI * 0.76;
        const dir = i % 2 === 0 ? 1 : -1;
        const len = (20 + (i % 3) * 5) * s * z;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.quadraticCurveTo(tipX + dir * len * 0.55, tipY - 4 * z,
          tipX + dir * len, tipY + Math.sin(a) * 5 * z - 2 * z);
        ctx.stroke();
      }
      // 椰枣
      ctx.fillStyle = '#A9632E';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(tipX - 2 * z + i * 2.4 * z, tipY + (2 + i % 2) * z, 1.7 * z, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    // 报废汽车
    if (p.kind === 'wreck') {
      r.shadow(x, y, 0.62 * s, 0.38 * s, 0.45);
      const a = p.rot;
      const cos = Math.cos(a), sin = Math.sin(a);
      // 车身 / 车顶 / 挡风玻璃
      r.obox(x, y, 0.03, 1.45 * s, 0.82 * s, 0.3 * s, a, '#8E4C36',
        { outline: '#5E3024', outlineWidth: 1 });
      r.obox(x - cos * 0.1 * s, y - sin * 0.1 * s, 0.33 * s, 0.78 * s, 0.66 * s, 0.22 * s, a, '#7C4230',
        { outline: '#522A20', outlineWidth: 1 });
      r.obox(x + cos * 0.3 * s, y + sin * 0.3 * s, 0.33 * s, 0.42 * s, 0.6 * s, 0.17 * s, a, '#43606E',
        { outline: '#2C4450', outlineWidth: 0.8, shadowAO: false });
      // 轮子
      ctx.save();
      ctx.fillStyle = '#2E2A24';
      for (let k = -1; k <= 1; k += 2) {
        const wp = r.worldToScreen(x + cos * 0.45 * s * k - sin * 0.34 * s,
          y + sin * 0.45 * s * k + cos * 0.34 * s, 0.13 * s);
        ctx.beginPath();
        ctx.ellipse(wp.x, wp.y, 5 * s * z, 7.2 * s * z, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // 锈斑
      ctx.fillStyle = 'rgba(190,110,60,0.35)';
      const rp = r.worldToScreen(x, y, 0.3 * s);
      ctx.beginPath();
      ctx.ellipse(rp.x, rp.y, 15 * s * z, 6 * s * z, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // 路边招牌
    if (p.kind === 'sign') {
      r.shadow(x, y, 0.3 * s, 0.2 * s, 0.32);
      r.box(x, y, 0, 0.12, 0.12, 1.5 * s, '#7C7A70',
        { outline: '#56544C', outlineWidth: 0.9, shadowAO: false });
      const tp = r.worldToScreen(x, y, 1.5 * s);
      ctx.save();
      ctx.translate(tp.x, tp.y);
      const tilt = (p.rot % 0.5) - 0.25;
      ctx.rotate(tilt);
      const pw = 34 * z, ph = 22 * z;
      ctx.fillStyle = '#CDBD90';
      ctx.strokeStyle = '#6E5A3A';
      ctx.lineWidth = 1.4;
      ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
      ctx.strokeRect(-pw / 2, -ph / 2, pw, ph);
      ctx.fillStyle = 'rgba(120,92,54,0.25)';
      ctx.fillRect(-pw / 2, ph * 0.12, pw, ph * 0.16);
      ctx.fillStyle = '#6E4620';
      ctx.font = UI.font((10 * z), true, '"PingFang SC", sans-serif');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('加油站', 0, -3 * z);
      ctx.font = UI.font((7 * z), true, 'sans-serif');
      ctx.fillStyle = '#8A6A3A';
      ctx.fillText('GAS · 12km', 0, 6 * z);
      ctx.restore();
      return;
    }

    // 白骨
    if (p.kind === 'bones') {
      r.shadow(x, y, 0.3 * s, 0.2 * s, 0.28);
      const b = r.worldToScreen(x, y, 0);
      ctx.save();
      ctx.strokeStyle = 'rgba(232,224,202,0.85)';
      ctx.lineWidth = 1.8 * s * z;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(b.x - 10 * z, b.y);
      ctx.lineTo(b.x + 10 * z, b.y + 2 * z);
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(b.x - 6 * z + i * 4 * z, b.y + i * 0.5 * z);
        ctx.quadraticCurveTo(b.x - 4 * z + i * 4 * z, b.y - 5 * z, b.x - 2 * z + i * 4 * z, b.y + i * 0.5 * z);
        ctx.stroke();
      }
      ctx.fillStyle = '#EDE6D4';
      ctx.beginPath();
      ctx.arc(b.x + 12 * z, b.y + 2 * z, 3.2 * z, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3A2A1C';
      ctx.beginPath();
      ctx.arc(b.x + 13.2 * z, b.y + 1.4 * z, 0.9 * z, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // 弹坑
    if (p.kind === 'crater') {
      r.shadow(x, y, 0.9 * s, 0.55 * s, 0.5);
      const b = r.worldToScreen(x, y, 0);
      const RX = 30 * s * z, RY = 15 * s * z;
      ctx.save();
      // 外圈翻土
      const og = ctx.createRadialGradient(b.x, b.y, RX * 0.3, b.x, b.y, RX);
      og.addColorStop(0, 'rgba(120,92,62,0.85)');
      og.addColorStop(0.6, 'rgba(160,126,88,0.55)');
      og.addColorStop(1, 'rgba(190,156,116,0)');
      ctx.fillStyle = og;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, RX, RY, 0, 0, Math.PI * 2);
      ctx.fill();
      // 坑底阴影
      const ig = ctx.createRadialGradient(b.x - RX * 0.05, b.y - RY * 0.1, 0, b.x, b.y, RX * 0.72);
      ig.addColorStop(0, 'rgba(48,32,18,0.72)');
      ig.addColorStop(0.7, 'rgba(70,48,26,0.42)');
      ig.addColorStop(1, 'rgba(96,68,38,0)');
      ctx.fillStyle = ig;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, RX * 0.72, RY * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
      // 边缘亮土
      ctx.strokeStyle = 'rgba(232,204,164,0.35)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y - RY * 0.12, RX * 0.86, RY * 0.6, 0, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      // 飞溅碎石
      for (let i = 0; i < 5; i++) {
        const a = p.rot + i * 1.9;
        const rr = RX * (0.9 + (i % 3) * 0.14);
        ctx.fillStyle = i % 2 ? '#A8906C' : '#8E7654';
        ctx.beginPath();
        ctx.ellipse(b.x + Math.cos(a) * rr, b.y + Math.sin(a) * rr * 0.5,
          2.4 * z, 1.5 * z, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    // 巨岩
    if (p.kind === 'boulder') {
      r.shadow(x, y, 0.78 * s, 0.5 * s, 0.5);
      const b = r.worldToScreen(x, y, 0);
      const H = 30 * s * z, RW = 22 * s * z;
      ctx.save();
      const g = ctx.createLinearGradient(b.x, b.y - H, b.x, b.y);
      g.addColorStop(0, '#CDB48C');
      g.addColorStop(0.55, '#A98C66');
      g.addColorStop(1, '#7E6446');
      ctx.beginPath();
      ctx.moveTo(b.x - RW, b.y);
      ctx.lineTo(b.x - RW * 0.86, b.y - H * 0.55);
      ctx.lineTo(b.x - RW * 0.3, b.y - H);
      ctx.lineTo(b.x + RW * 0.55, b.y - H * 0.82);
      ctx.lineTo(b.x + RW, b.y - H * 0.28);
      ctx.lineTo(b.x + RW * 0.9, b.y);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(76,56,34,0.75)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      // 受光切面
      ctx.beginPath();
      ctx.moveTo(b.x - RW * 0.86, b.y - H * 0.55);
      ctx.lineTo(b.x - RW * 0.3, b.y - H);
      ctx.lineTo(b.x - RW * 0.05, b.y - H * 0.62);
      ctx.lineTo(b.x - RW * 0.52, b.y - H * 0.3);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,240,208,0.28)';
      ctx.fill();
      // 裂纹
      ctx.strokeStyle = 'rgba(70,52,32,0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(b.x + RW * 0.1, b.y - H * 0.75);
      ctx.lineTo(b.x + RW * 0.3, b.y - H * 0.4);
      ctx.lineTo(b.x + RW * 0.16, b.y - H * 0.1);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // 仙人掌
    r.shadow(x, y, 0.3, 0.24, 0.35);
    const base = r.worldToScreen(x, y, 0);
    const hh = 26 * s * z;
    ctx.save();
    ctx.strokeStyle = '#4E7A3E';
    ctx.lineWidth = 6 * s * z;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(base.x, base.y - hh);
    ctx.stroke();
    ctx.lineWidth = 4 * s * z;
    ctx.beginPath();
    ctx.moveTo(base.x, base.y - hh * 0.55);
    ctx.quadraticCurveTo(base.x - 9 * z, base.y - hh * 0.6, base.x - 9 * z, base.y - hh * 0.85);
    ctx.moveTo(base.x, base.y - hh * 0.7);
    ctx.quadraticCurveTo(base.x + 9 * z, base.y - hh * 0.75, base.x + 9 * z, base.y - hh * 0.95);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(180,220,150,0.4)';
    ctx.lineWidth = 1.4 * z;
    ctx.beginPath();
    ctx.moveTo(base.x - 1.5 * z, base.y);
    ctx.lineTo(base.x - 1.5 * z, base.y - hh);
    ctx.stroke();
    ctx.restore();
  }

  // 被拆除建筑的废墟堆
  renderRubble(r, rb) {
    const ctx = r.ctx, z = r.camZoom;
    const p = r.worldToScreen(rb.x, rb.y, 0);
    const RX = rb.r * 46 * z, RY = rb.r * 23 * z;
    r.shadow(rb.x, rb.y, rb.r * 0.95, rb.r * 0.55, 0.38);
    ctx.save();
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, RX);
    g.addColorStop(0, 'rgba(110,88,62,0.78)');
    g.addColorStop(0.7, 'rgba(138,112,82,0.48)');
    g.addColorStop(1, 'rgba(160,136,104,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, RX, RY, 0, 0, Math.PI * 2);
    ctx.fill();

    const chunks = this.ensureRubbleChunks(rb);
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      const bx = r.worldToScreen(c.x, c.y, 0.02);
      const bw = (10 + (c.variant || 0) * 6) * z;
      const bh = (5 + ((c.variant || 0) % 2) * 4) * z;
      ctx.save();
      ctx.translate(bx.x, bx.y);
      ctx.rotate(c.rot || 0);
      ctx.fillStyle = c.variant === 0 ? '#A08A6A' : (c.variant === 1 ? '#8C8C86' : '#B49E7C');
      ctx.beginPath();
      ctx.moveTo(-bw / 2, 0);
      ctx.lineTo(-bw * 0.2, -bh);
      ctx.lineTo(bw * 0.55, -bh * 0.75);
      ctx.lineTo(bw / 2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,44,28,0.5)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.restore();
    }

    ctx.strokeStyle = 'rgba(90,74,56,0.6)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(p.x - RX * 0.5, p.y + 3);
    ctx.lineTo(p.x + RX * 0.15, p.y - 5);
    ctx.stroke();
    ctx.restore();
  }

}

module.exports = { install(Target) {
  const src = WorldProps.prototype;
  const keys = Object.getOwnPropertyNames(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'constructor') Target.prototype[k] = src[k];
  }
} };
