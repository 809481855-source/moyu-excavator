const assert = require('assert');
const { Shelter } = require('../js/entities/shelter.js');

function excavator(fuel, maxFuel) {
  return { fuel, maxFuel, refuel(amount) { this.fuel = Math.min(this.maxFuel, this.fuel + amount); } };
}

for (const [oil, expectedOil, expectedFuel] of [[0, 0, 0], [1, 1, 0], [2, 2, 0], [3, 0, 1], [5, 2, 1]]) {
  const shelter = new Shelter(0, 0);
  shelter.modules.refining = { built: true, level: 1 };
  shelter.inventory.corpse_oil = oil;
  shelter.inventory.fuel = 0;
  shelter.consumeDaily();
  assert.strictEqual(shelter.inventory.corpse_oil, expectedOil);
  assert.strictEqual(shelter.inventory.fuel, expectedFuel);
}

for (const [reserve, oil, initial, expectedReserve, expectedOil, expectedFuel] of [
  [0, 20, 90, 0, 10, 100],
  [5, 20, 90, 0, 15, 100],
  [0, 4, 90, 0, 0, 94],
  [20, 20, 100, 20, 20, 100],
  [0, 20, 99.5, 0, 19.5, 100]
]) {
  const shelter = new Shelter(0, 0);
  const ex = excavator(initial, 100);
  shelter.inventory.fuel = reserve;
  shelter.inventory.oil = oil;
  shelter.supplyExcavator(ex);
  assert.strictEqual(shelter.inventory.fuel, expectedReserve);
  assert.strictEqual(shelter.inventory.oil, expectedOil);
  assert.strictEqual(ex.fuel, expectedFuel);
}

console.log('P2 资源回归测试通过');
