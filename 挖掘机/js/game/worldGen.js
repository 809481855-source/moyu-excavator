const { ROT45, mulberry32 } = require('./worldgen/shared.js');

// 瓦片地图与荒野生成（营地、公路、建筑摆放、遗迹布局）
// 由主文件按功能块拆出：方法原样迁移，install() 挂到原型上，行为不变
const { Building } = require('../entities/building.js');
const { Zombie } = require('../entities/zombie.js');
const { NPC } = require('../entities/npc.js');
const { ResourceDrop } = require('../entities/resource.js');
const { loadLayoutMap } = require('./campLayout.js');
const { loadWorldLayout, saveWorldLayout } = require('./devLayout.js');
const { DEF_PILES } = require('./wildProps.js');
const {
  REGIONS, ROADS, regionAt, terrainAt, randomPointInRegion, distToRoadUV, worldFromUV
} = require('./worldRegions.js');

class WorldGen {
  // 大地图地形：按分区规划铺草地 / 农田 / 水泥 / 柏油 / 砂砾 / 水体

}

require('./worldgen/gen1.js').install(WorldGen);
require('./worldgen/gen2.js').install(WorldGen);
require('./worldgen/gen3.js').install(WorldGen);
require('./worldgen/gen4.js').install(WorldGen);
require('./worldgen/outerRing.js').install(WorldGen);

module.exports = { install(Target) {
  const src = WorldGen.prototype;
  const keys = Object.getOwnPropertyNames(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'constructor') Target.prototype[k] = src[k];
  }
} };
