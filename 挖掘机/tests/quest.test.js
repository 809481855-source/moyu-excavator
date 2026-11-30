const assert = require('assert');
const { GameManager } = require('../js/game/gameManager.js');
const { GameState } = require('../js/engine/config.js');

let stored;
global.localStorage = { getItem() { return stored; }, setItem(k, v) { stored = v; } };

function manager() {
  const gm = Object.create(GameManager.prototype);
  const shelter = {
    x: 0, y: 0, day: 1, hp: 100, inventory: { material: 1000 }, residents: [], maxLevel: 3,
    modules: { storage: { built: false, level: 0, cost: 1, name: '资源仓库' }, defense: { built: false, level: 0, cost: 1, name: '防御' } },
    moduleCost(m) { return m.cost * (m.level + 1); },
    buildModule(id) { this.modules[id].built = true; this.modules[id].level++; return true; }
  };
  Object.assign(gm, {
    world: { shelter, excavator: { x: 0, y: 0, hp: 100, fuel: 10, maxFuel: 100, carriedResources: {}, totalCarried: 0 }, zombies: [], npcs: [], buildings: [], resourceDrops: [] },
    state: GameState.PLAYING, clock: 0.2, wave: { active: false }, questIndex: 0, questProgress: 0, questCounts: {},
    renderer: { setClock() {} }, layout: { H: 100 }, audio: { play() {} }, toast() {}, floatText() {}, gameTime: 0
  });
  return gm;
}

const gm = manager();
gm.addQuestProgress('dig', 5);
gm.addQuestProgress('kill', 5);
gm.addQuestProgress('unload');
gm.tryBuildModule('defense');
assert.strictEqual(gm.questCounts.build, undefined);
gm.tryBuildModule('storage');
gm.addQuestProgress('recruit');
gm.addQuestProgress('night');
assert.strictEqual(gm.questIndex, 0);
assert.strictEqual(gm.saveGame(), true);
const restored = manager();
assert.strictEqual(restored.loadGame(), true);
restored.addQuestProgress('loot', 2);
assert.strictEqual(restored.questIndex, 7);
const reward = restored.world.shelter.inventory.material;
restored.syncQuestProgress();
assert.strictEqual(restored.world.shelter.inventory.material, reward);
assert.strictEqual(restored.saveGame(), true);
assert.strictEqual(restored.loadGame(), true);
assert.strictEqual(restored.questIndex, 7);
assert.strictEqual(restored.world.shelter.inventory.material, reward);

stored = JSON.stringify({ v: 2, questIndex: 4, questProgress: 0, modules: { storage: { built: true, level: 1 } }, residents: [{ id: 'legacy', name: '旧居民' }] });
const legacy = manager();
assert.strictEqual(legacy.loadGame(), true);
assert.strictEqual(legacy.questIndex, 6);
assert.strictEqual(legacy.questProgress, 0);

stored = JSON.stringify({ v: 3, questIndex: 1, questProgress: 3 });
const partial = manager();
assert.strictEqual(partial.loadGame(), true);
assert.strictEqual(partial.questProgress, 3);
partial.addQuestProgress('dig');
assert.strictEqual(partial.questProgress, 4);

stored = JSON.stringify({ v: 3, questIndex: 4, questProgress: 1, modules: { defense: { built: true, level: 1 } } });
const wrongBuilding = manager();
assert.strictEqual(wrongBuilding.loadGame(), true);
assert.strictEqual(wrongBuilding.questIndex, 4);
assert.strictEqual(wrongBuilding.questProgress, 0);
wrongBuilding.tryBuildModule('defense');
assert.strictEqual(wrongBuilding.questIndex, 4);
wrongBuilding.tryBuildModule('storage');
assert.strictEqual(wrongBuilding.questIndex, 5);

stored = JSON.stringify({ v: 2, day: 2, questIndex: 6, questProgress: 0 });
const survivedNight = manager();
assert.strictEqual(survivedNight.loadGame(), true);
assert.strictEqual(survivedNight.questIndex, 7);
const nightReward = survivedNight.world.shelter.inventory.material;
assert.strictEqual(survivedNight.loadGame(), true);
assert.strictEqual(survivedNight.world.shelter.inventory.material, nightReward);

stored = JSON.stringify({ v: 2, day: 1, questIndex: 6, questProgress: 0 });
const firstNight = manager();
assert.strictEqual(firstNight.loadGame(), true);
assert.strictEqual(firstNight.questIndex, 6);

console.log('任务进度回归测试通过');
