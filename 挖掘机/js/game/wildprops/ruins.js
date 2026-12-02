// ============================================================
// 大件废墟道具 — 聚合入口
// 实现按体量拆到 ruins_big.js / ruins_small.js
// ============================================================
const { container, billboard, powerPole, camelBones, busStop, piano, motorcycle, stroller } = require('./ruins_big.js');
const { sandbags, radSign, tentCamp, clothesline, fireBarrel, satelliteDish, trafficLight, vendingMachine } = require('./ruins_small.js');

module.exports = {
  container, billboard, powerPole, camelBones, busStop, piano, motorcycle,
  stroller, sandbags, radSign, tentCamp, clothesline, fireBarrel,
  satelliteDish, trafficLight, vendingMachine
};
