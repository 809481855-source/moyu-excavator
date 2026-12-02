// ============================================================
// 可采集资源节点 — 聚合入口
// 按难度拆到 resources_low.js / resources_mid.js / resources_high.js
// ============================================================
const { cactusFruit, seaberry, scrapPile, medbox, batteryPack, clothRoll, electronics, waterTablets, cans } = require('./resources_low.js');
const { oilShale, aquifer, ammoBox, chemicalBarrel, seedPack, tankerTruck, armoredCar, helicopterWreck } = require('./resources_mid.js');
const { tankWreck, nuclearBarrel, mutantNest } = require('./resources_high.js');

module.exports = {
  cactusFruit, seaberry, scrapPile, medbox, batteryPack, clothRoll,
  electronics, waterTablets, cans,
  oilShale, aquifer, ammoBox, chemicalBarrel, seedPack,
  tankerTruck, armoredCar, helicopterWreck,
  tankWreck, nuclearBarrel, mutantNest
};
