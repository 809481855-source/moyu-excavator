const assert = require('assert');
const { GameManager } = require('../js/game/gameManager.js');
const { World } = require('../js/game/world.js');
const { NPC } = require('../js/entities/npc.js');
const { ResourceDrop } = require('../js/entities/resource.js');
const { CONFIG } = require('../js/engine/config.js');

const gm = Object.create(GameManager.prototype);
const shelter = { x: 1, y: 2, day: 1, hp: 100, inventory: { material: 0, corpse_oil: 0 }, modules: {}, residents: [], consumeDaily() {}, produceDaily() {} };
const ex = { x: 1, y: 2, hp: 100, fuel: 10, maxFuel: 100, carriedResources: {}, totalCarried: 0, addCarriedResource() { return 0; } };
gm.world = { shelter, excavator: ex, zombies: [], buildings: [], npcs: [], resourceDrops: [], weather: CONFIG.WEATHER.CLEAR, addDrop(x, y, type, amount) { this.resourceDrops.push(new ResourceDrop(x, y, type, amount)); } };
Object.assign(gm, { clock: 0.97, dayLength: 180, nightStarted: true, wave: { active: true }, renderer: { setClock() {} }, layout: { H: 100 }, audio: { play() {} }, toast() {}, burst() {}, floatText() {}, addQuestProgress() {}, saveGame() {}, markers: [], gameTime: 0 });
for (let i = 0; i < 20; i++) gm.updateDayNight(0.01);
assert.strictEqual(shelter.inventory.material, 16);
assert.strictEqual(shelter.inventory.corpse_oil, 5);

gm.giveLoot({ x: 2, y: 3, lootTable: { food: [3, 3], water: [4, 4] } });
assert.deepStrictEqual(gm.world.resourceDrops.map(d => [d.type, d.amount]), [['food', 3], ['water', 4]]);

const npc = new NPC(NPC.getProfiles()[0], 3, 4);
npc.isRecruited = true;
npc.hp = 55;
shelter.residents = [npc];
const save = gm.buildSave();
let stored = JSON.stringify(save);
global.localStorage = { getItem() { return stored; }, setItem(k, v) { stored = v; } };
const unrecruited = new NPC(NPC.getProfiles()[0], 0, 0);
gm.world.npcs = [unrecruited];
gm.world.resourceDrops = [];
assert.strictEqual(gm.loadGame(), true);
assert(gm.world.shelter.residents[0] instanceof NPC);
assert.deepStrictEqual(gm.world.npcs, [unrecruited, gm.world.shelter.residents[0]]);
assert.strictEqual(unrecruited.isRecruited, false);
assert.strictEqual(gm.world.shelter.residents[0].hp, 55);
assert.strictEqual(gm.loadGame(), true);
assert.deepStrictEqual(gm.world.npcs, [unrecruited, gm.world.shelter.residents[0]]);
assert.deepStrictEqual(gm.world.resourceDrops.map(d => [d.x, d.y, d.type, d.amount, d.lifetime]), save.resourceDrops.map(d => [d.x, d.y, d.type, d.amount, d.lifetime]));
assert(gm.world.resourceDrops[0] instanceof ResourceDrop);
stored = JSON.stringify({ v: 2, residents: [{ name: '苏晴', title: '前CDC研究员' }] });
assert.strictEqual(gm.loadGame(), true);
assert(gm.world.shelter.residents[0] instanceof NPC);

function timer(dt, count, weather) {
  const w = Object.create(World.prototype);
  Object.assign(w, { zombies: [], npcs: [], buildings: [], resourceDrops: [], zombieSpawnTimer: 10, weather, updateGate() {}, updateWatchtowers() {}, updateWeather() {}, updateFuelCall() {}, updateResourceNodes() {}, spawnZombies() {} });
  for (let i = 0; i < count; i++) w.update(dt);
  return w.zombieSpawnTimer;
}
assert(Math.abs(timer(0.1, 10, CONFIG.WEATHER.THUNDERSTORM) - 8) < 1e-8);
assert(Math.abs(timer(0.02, 50, CONFIG.WEATHER.THUNDERSTORM) - 8) < 1e-8);
assert(Math.abs(timer(0.1, 10, CONFIG.WEATHER.CLEAR) - 9) < 1e-8);
console.log('P0 targeted checks passed');
