const assert = require('node:assert/strict');
const { CONFIG } = require('../js/engine/config.js');
const { Excavator } = require('../js/entities/excavator.js');
const { MODELS } = require('../js/entities/excavatorModels.js');
const { ACTIONS, armPose, toWorld } = require('../js/entities/excavatorRig.js');

const idle = { getMoveDirection: () => ({ active: false, dx: 0, dy: 0 }) };

for (const model of MODELS) {
  for (const bucket of [0, 5]) {
    const excavator = new Excavator(6, 8);
    excavator.setModel(model.id);
    excavator.upgrades.bucket = bucket;
    assert.ok(armPose(excavator).tooth[2] >= 0.185, model.id + ' 待机斗齿不能穿地');
    for (const [kind, preset] of Object.entries(ACTIONS)) {
      for (let direction = 0; direction < 8; direction++) {
        excavator.rotation = direction * Math.PI / 4;
        excavator.bodyBob = 2;
        excavator.toolAction = { kind, elapsed: preset.duration * preset.contact };
        const point = toWorld(excavator, ...armPose(excavator).tooth);
        assert.ok(Math.abs(point.x - (excavator.x + Math.cos(excavator.rotation) * CONFIG.EXCAVATOR.DIG_RANGE)) < 1e-8, model.id);
        assert.ok(Math.abs(point.y - (excavator.y + Math.sin(excavator.rotation) * CONFIG.EXCAVATOR.DIG_RANGE)) < 1e-8, model.id);
        if (kind === 'dig') assert.ok(point.z >= 0 && point.z < 0.025, model.id + ' 入土时必须贴地');
      }
    }
  }
}

const excavator = new Excavator(0, 0);
excavator.fuel = 2;
const tile = { type: 'sand', buriedResource: { type: 'food', amount: 3 } };
let drops = 0;
const world = { zombies: [], buildings: [], findBuildingAt: () => null, getTileAt: () => tile, spawnResourceDrop() { drops++; } };
assert.equal(excavator.tryDig(), true);
assert.equal(excavator.fuel, 0);
assert.equal(excavator.tryAttack(), false);
assert.equal(excavator.update(0.17, idle, world), null);
assert.equal(drops, 0);
const result = excavator.update(0.02, idle, world);
assert.equal(result.action, 'dig_up_resource');
assert.equal(result.x, CONFIG.EXCAVATOR.DIG_RANGE);
assert.equal(drops, 1);
assert.equal(excavator.update(0.5, idle, world), null);
assert.equal(drops, 1);
assert.equal(excavator.isDigging, false);

const driver = new Excavator(0, 0);
driver.fuel = 10;
const freeWorld = { zombies: [], buildings: [], getBuildingsInRange: () => [] };
driver.update(0.1, { getMoveDirection: () => ({ active: true, dx: 1, dy: 0 }) }, freeWorld);
assert.ok(driver.trackEffort > 0);
assert.equal(driver.trackAnimL, driver.trackAnimR);
const phase = driver.trackAnimation;
driver.update(0.1, idle, freeWorld);
assert.equal(driver.trackAnimation, phase);
assert.equal(driver.trackEffort, 0);
driver.moveTarget = { x: -5, y: 0 };
driver.moveTimer = 1;
const { x, y, trackAnimL, trackAnimR } = driver;
driver.update(0.1, idle, freeWorld);
assert.deepEqual([driver.x, driver.y], [x, y]);
assert.ok((driver.trackAnimL - trackAnimL) * (driver.trackAnimR - trackAnimR) < 0);
assert.ok(driver.trackEffort > 0);
console.log('挖掘机接触帧、投影锚点与履带回归通过');
