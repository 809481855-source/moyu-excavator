// 营地 / 山体 / 地面 / 栅栏 / 门口设施的美术绘制与精灵烘焙 — 聚合入口
// 实现按功能拆分到 worldcampart/ 目录

class WorldCampArt {}

require('./worldcampart/mountains.js').install(WorldCampArt);
require('./worldcampart/ground.js').install(WorldCampArt);
require('./worldcampart/structures.js').install(WorldCampArt);
require('./worldcampart/fence.js').install(WorldCampArt);
require('./worldcampart/gate.js').install(WorldCampArt);

module.exports = { install(Target) {
  const src = WorldCampArt.prototype;
  const keys = Object.getOwnPropertyNames(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'constructor') Target.prototype[k] = src[k];
  }
} };
