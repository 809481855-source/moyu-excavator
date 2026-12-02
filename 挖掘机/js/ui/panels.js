// 弹窗面板：基地建设 / 车库 / 车型 / 设置 / 结算 / 重开确认 — 聚合入口
// 实现按功能拆分到 panels/ 目录

class GamePanels {}

require('./panels/shelter.js').install(GamePanels);
require('./panels/garage.js').install(GamePanels);
require('./panels/model.js').install(GamePanels);
require('./panels/settings.js').install(GamePanels);

module.exports = { install(Target) {
  const src = GamePanels.prototype;
  const keys = Object.getOwnPropertyNames(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'constructor') Target.prototype[k] = src[k];
  }
} };
