// 地表道具 / 资源节点 / 可破坏物件与废墟绘制 — 聚合入口
// 实现按功能拆分到 worldprops/generate.js、destruct.js、render.js

class WorldProps {}

require('./worldprops/generate.js').install(WorldProps);
require('./worldprops/destruct.js').install(WorldProps);
require('./worldprops/render.js').install(WorldProps);

module.exports = { install(Target) {
  const src = WorldProps.prototype;
  const keys = Object.getOwnPropertyNames(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'constructor') Target.prototype[k] = src[k];
  }
} };
