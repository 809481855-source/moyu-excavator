const assert = require('assert');
const { CONFIG, GameState } = require('../js/engine/config.js');
const { Excavator } = require('../js/entities/excavator.js');
const { Shelter } = require('../js/entities/shelter.js');
const { World } = require('../js/game/world.js');
const { GameManager } = require('../js/game/gameManager.js');
const { QUESTS } = require('../js/ui/uiTheme.js');

// ---------- 车库改装：造价 / 效果 / 满级 / 建材不足 ----------
const shelter = new Shelter(0, 0);
shelter.inventory.material = 1000;
const ex = new Excavator(0, 0);

assert.strictEqual(ex.upgradeCost('bucket'), 40);
let r = ex.applyUpgrade('bucket', shelter);
assert.deepStrictEqual(r, { ok: true, cost: 40, level: 1 });
assert.strictEqual(shelter.inventory.material, 960);
assert.strictEqual(ex.attackDamage, 27);
assert.strictEqual(ex.upgradeCost('bucket'), 60);

r = ex.applyUpgrade('driveshaft', shelter);
assert(r.ok);
assert.strictEqual(ex.speed, CONFIG.EXCAVATOR.SPEED * 1.06);
assert.strictEqual(ex.upgradeCost('driveshaft'), 70);

r = ex.applyUpgrade('armor', shelter);
assert(r.ok);
assert.strictEqual(ex.maxHp, 540);
assert.strictEqual(ex.hp, 540, '装甲升级后新增耐久要补给车体');

r = ex.applyUpgrade('tank', shelter);
assert(r.ok);
assert.strictEqual(ex.maxFuel, 110);

for (let i = 0; i < 4; i++) assert(ex.applyUpgrade('bucket', shelter).ok);
assert.strictEqual(ex.upgrades.bucket, 5);
assert.strictEqual(ex.attackDamage, 35);
assert.strictEqual(ex.upgradeCost('bucket'), 0);
assert.deepStrictEqual(ex.applyUpgrade('bucket', shelter), { ok: false, reason: 'max' });

const broke = new Shelter(0, 0);
broke.inventory.material = 10;
const poor = new Excavator(0, 0);
assert.deepStrictEqual(poor.applyUpgrade('tank', broke), { ok: false, reason: 'material', cost: 35 });
assert.strictEqual(broke.inventory.material, 10);
assert.strictEqual(poor.upgrades.tank, 0);

// 改装与幸存者加成叠加
const mixed = new Shelter(0, 0);
mixed.getResidentBonus = key => (key === 'excavatorHpBoost' ? 0.3 : (key === 'excavatorSpeed' ? 0.2 : 0));
const mixedEx = new Excavator(0, 0);
mixedEx.upgrades.armor = 5;
mixedEx.upgrades.driveshaft = 5;
mixedEx.syncResidentBonuses(mixed);
assert.strictEqual(mixedEx.maxHp, Math.round(500 * 1.3 * 1.4));
assert.strictEqual(mixedEx.speed, CONFIG.EXCAVATOR.SPEED * 1.2 * 1.3);

// ---------- 存档持久化 ----------
let stored;
global.localStorage = { getItem() { return stored; }, setItem(k, v) { stored = v; } };
const saveShelter = new Shelter(0, 0);
const saveEx = new Excavator(0, 0);
saveEx.upgrades = { bucket: 3, driveshaft: 1, armor: 2, tank: 4 };
saveEx.syncResidentBonuses(saveShelter);
const world = Object.create(World.prototype);
Object.assign(world, { shelter: saveShelter, excavator: saveEx, npcs: [], zombies: [], buildings: [], resourceDrops: [] });
const gm = Object.create(GameManager.prototype);
Object.assign(gm, {
  world, state: GameState.PLAYING, clock: 0.3, wave: { active: false }, questCounts: {},
  renderer: { setClock() {} }, layout: { H: 100 }, toast() {}, gameTime: 0
});
assert.strictEqual(gm.saveGame(), true);
world.excavator = new Excavator(0, 0);
assert.strictEqual(gm.loadGame(), true);
assert.deepStrictEqual(world.excavator.upgrades, { bucket: 3, driveshaft: 1, armor: 2, tank: 4 });
assert.strictEqual(world.excavator.maxHp, 580);
assert.strictEqual(world.excavator.maxFuel, 140);
assert.strictEqual(world.excavator.attackDamage, 31);
world.excavator.syncResidentBonuses(saveShelter);
assert.strictEqual(world.excavator.maxHp, 580);

// 旧存档没有 upgrades 字段时按 0 级处理
stored = JSON.stringify({ v: 3, clock: 0.3, ex: { x: 0, y: 0, hp: 500, fuel: 50 } });
world.excavator = new Excavator(0, 0);
assert.strictEqual(gm.loadGame(), true);
assert.deepStrictEqual(world.excavator.upgrades, { bucket: 0, driveshaft: 0, armor: 0, tank: 0 });

// ---------- 长期目标：新增任务链推进 ----------
function questManager() {
  const qShelter = {
    x: 0, y: 0, day: 1, hp: 100, inventory: { material: 500 },
    residents: [], maxLevel: 3,
    modules: { infirmary: { built: false, level: 0, cost: 60, name: '医疗室' } },
    moduleCost(m) { return m.cost * (m.level + 1); },
    buildModule(id) {
      const m = this.modules[id];
      if (!m || (m.built && m.level >= this.maxLevel)) return false;
      if (this.inventory.material < this.moduleCost(m)) return false;
      this.inventory.material -= this.moduleCost(m);
      m.built = true;
      m.level++;
      return true;
    }
  };
  const q = Object.create(GameManager.prototype);
  Object.assign(q, {
    world: { shelter: qShelter, excavator: { x: 0, y: 0 }, zombies: [], npcs: [], buildings: [], resourceDrops: [] },
    state: GameState.PLAYING, questIndex: 7, questProgress: 0, questCounts: {},
    audio: { play() {} }, toast() {}, floatText() {}, saveGame() { return true; }
  });
  return q;
}

assert.strictEqual(QUESTS[7].id, 'recruit3');
assert.strictEqual(QUESTS[11].id, 'day10');
// 海岛探索任务追加在主线之后：不改变既有任务索引，只延长目标链
assert.strictEqual(QUESTS[12].id, 'explore4');
assert.strictEqual(QUESTS[14].id, 'explore14');
assert.strictEqual(QUESTS.length, 15);

const q = questManager();
q.addQuestProgress('recruit', 1);
assert.strictEqual(q.questIndex, 7);
assert.strictEqual(q.questProgress, 1);
q.addQuestProgress('recruit', 2);
assert.strictEqual(q.questIndex, 8);

q.tryBuildModule('infirmary');
assert.strictEqual(q.questIndex, 9, '建造医疗室应推进到第 5 天目标');

q.addQuestProgress('day', 5);
assert.strictEqual(q.questIndex, 10, '存活 5 天应推进到尸王目标');
q.addQuestProgress('boss', 1);
assert.strictEqual(q.questIndex, 11, '击杀尸王应推进到第 10 天目标');
assert.strictEqual(q.questProgress, 5, '天数累计已到 5');
q.addQuestProgress('day', 5);
assert.strictEqual(q.questIndex, 12, '存活到第 10 天应完成全部任务');
q.addQuestProgress('day', 1);
assert.strictEqual(q.questIndex, 12);

console.log('车库改装与长期目标测试通过');
