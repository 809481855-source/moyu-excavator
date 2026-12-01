const assert = require('assert');
const { CONFIG, GameState } = require('../js/engine/config.js');
const { Excavator } = require('../js/entities/excavator.js');
const { Shelter } = require('../js/entities/shelter.js');
const { World } = require('../js/game/world.js');
const { GameManager } = require('../js/game/gameManager.js');
const { MODELS, BASE_GEOM, getModel, modelOf, DEFAULT_MODEL_ID } = require('../js/entities/excavatorModels.js');

// ---------- 车型库：10 款、id 唯一、比例与附加件齐全 ----------
assert.strictEqual(MODELS.length, 10, '车型库应有 10 款');
const ids = new Set();
for (const m of MODELS) {
  assert(!ids.has(m.id), '车型 id 不能重复: ' + m.id);
  ids.add(m.id);
  assert(m.name && m.tag, '车型需要名称与风格标签: ' + m.id);
  // 每个比例项都有有效数值（未覆盖的用基础值补齐）
  for (const k in BASE_GEOM) {
    assert(Number.isFinite(m.geom[k]), '车型 ' + m.id + ' 缺少比例项 ' + k);
  }
  // 附加件开关都是布尔值
  for (const k in m.acc) assert.strictEqual(typeof m.acc[k], 'boolean', m.id + ' 的附加件 ' + k);
}
assert.strictEqual(getModel('not-exist').id, DEFAULT_MODEL_ID, '未知 id 回退默认车型');
assert.strictEqual(getModel(null).id, DEFAULT_MODEL_ID);

// ---------- 实体：setModel 合法性 / 回退 / 不改数值 ----------
const ex = new Excavator(0, 0);
assert.strictEqual(ex.modelId, DEFAULT_MODEL_ID);
const baseStats = {
  hp: ex.maxHp, fuel: ex.maxFuel, speed: ex.speed, dmg: ex.attackDamage
};
for (const m of MODELS) {
  const used = ex.setModel(m.id);
  assert.strictEqual(used.id, m.id);
  assert.strictEqual(ex.modelId, m.id);
}
assert.strictEqual(ex.setModel('bad-id').id, DEFAULT_MODEL_ID, '非法车型回退默认');
assert.strictEqual(ex.hp, baseStats.hp);
assert.strictEqual(ex.maxFuel, baseStats.fuel);
assert.strictEqual(ex.speed, baseStats.speed);
assert.strictEqual(ex.attackDamage, baseStats.dmg);
assert.strictEqual(modelOf(ex).id, DEFAULT_MODEL_ID);
assert.strictEqual(modelOf({ modelId: 'gold' }).id, 'gold');
assert.strictEqual(modelOf({}).id, DEFAULT_MODEL_ID);

// ---------- 存档：车型持久化 + 旧存档兼容 ----------
let stored;
global.localStorage = { getItem() { return stored; }, setItem(k, v) { stored = v; } };
const world = Object.create(World.prototype);
const shelter = new Shelter(0, 0);
const saveEx = new Excavator(0, 0);
saveEx.setModel('bio');
Object.assign(world, {
  shelter, excavator: saveEx, npcs: [], zombies: [], buildings: [], resourceDrops: []
});
const gm = Object.create(GameManager.prototype);
Object.assign(gm, {
  world, state: GameState.PLAYING, clock: 0.3, wave: { active: false }, questCounts: {},
  renderer: { setClock() {} }, layout: { H: 100 }, toast() {}, gameTime: 0
});
assert.strictEqual(gm.saveGame(), true);
world.excavator = new Excavator(0, 0);
assert.strictEqual(gm.loadGame(), true);
assert.strictEqual(world.excavator.modelId, 'bio', '读档后应还原车型');

// 旧存档没有 model 字段：保持默认车型，不报错
stored = JSON.stringify({ v: 3, clock: 0.3, ex: { x: 0, y: 0, hp: 500, fuel: 50 } });
world.excavator = new Excavator(0, 0);
world.excavator.setModel('lava');
assert.strictEqual(gm.loadGame(), true);
assert.strictEqual(world.excavator.modelId, 'lava', '旧存档不应清掉当前车型');

// 存档里的非法车型安全回退
stored = JSON.stringify({ v: 3, clock: 0.3, ex: { x: 0, y: 0, hp: 500, fuel: 50, model: 'ghost-car' } });
world.excavator = new Excavator(0, 0);
assert.strictEqual(gm.loadGame(), true);
assert.strictEqual(world.excavator.modelId, DEFAULT_MODEL_ID);

// ---------- 换车不影响改装等级与加成 ----------
const s2 = new Shelter(0, 0);
s2.inventory.material = 1000;
const ex2 = new Excavator(0, 0);
ex2.applyUpgrade('bucket', s2);
ex2.applyUpgrade('armor', s2);
const upg = Object.assign({}, ex2.upgrades);
const maxHp = ex2.maxHp;
ex2.setModel('gold');
assert.deepStrictEqual(ex2.upgrades, upg, '换车不改改装等级');
assert.strictEqual(ex2.maxHp, maxHp, '换车不改耐久');

// 车型比例必须都在合理范围内（防止写错数量级把车撑爆）
for (const m of MODELS) {
  assert(m.geom.trackLen > 1.5 && m.geom.trackLen < 3.2, m.id + ' 履带长度异常');
  assert(m.geom.boomLen > 1.0 && m.geom.boomLen < 2.2, m.id + ' 动臂长度异常');
  assert(m.geom.bucketScale > 0.6 && m.geom.bucketScale < 1.3, m.id + ' 挖斗比例异常');
  assert(m.scale > 0.9 && m.scale < 1.2, m.id + ' 外观缩放异常');
}

console.log('挖掘机车型系统测试通过');
