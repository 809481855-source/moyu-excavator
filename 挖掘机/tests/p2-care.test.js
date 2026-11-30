const assert = require('assert');
const { NPC } = require('../js/entities/npc.js');
const { Shelter } = require('../js/entities/shelter.js');
const { Excavator } = require('../js/entities/excavator.js');
const { Zombie } = require('../js/entities/zombie.js');

const make = id => new NPC(NPC.getProfiles().find(p => p.id === id), 0, 0);

// 1. 泡面顶粮：食物清零后用泡面补足，不再直接挨饿
{
  const s = new Shelter(0, 0);
  s.modules.garden.built = false;
  s.inventory.food = 0;
  s.inventory.noodle = 2;
  s.inventory.water = 100;
  const d = s.consumeDaily();
  assert.strictEqual(d.noodleUsed, 1);
  assert.strictEqual(s.inventory.noodle, 1);
  assert.strictEqual(d.foodShort, 0);
  assert.strictEqual(s.applyShortage(), null);
}

// 1b. 种植园产出优先抵口粮缺口：不白吃泡面、也不算断粮
{
  const s = new Shelter(0, 0);
  s.inventory.food = 0;
  s.inventory.noodle = 2;
  s.inventory.water = 100;
  const d = s.consumeDaily();
  assert.strictEqual(d.noodleUsed, 0);
  assert.strictEqual(s.inventory.noodle, 2);
  assert.strictEqual(d.foodShort, 0);
  assert.strictEqual(s.applyShortage(), null);
}

// 2. 真正断粮：居民掉体力但不致死
{
  const s = new Shelter(0, 0);
  s.modules.garden.built = false;
  const npc = make('farmer');
  assert(s.recruitNPC(npc));
  s.inventory.food = 0;
  s.inventory.noodle = 0;
  s.inventory.water = 100;
  const d = s.consumeDaily();
  assert(d.foodShort > 0);
  const short = s.applyShortage();
  assert(short && short.hungry && !short.thirsty);
  assert.strictEqual(npc.hp, 90);
  npc.hp = 25;
  s.consumeDaily();
  s.applyShortage();
  assert.strictEqual(npc.hp, 20);
  assert.strictEqual(npc.isAlive, true);
}

// 3. 医疗室 + 医生：消耗药品治疗居民
{
  const s = new Shelter(0, 0);
  s.modules.infirmary.built = true;
  s.modules.infirmary.level = 2;
  s.inventory.medicine = 3;
  const npc = make('farmer');
  assert(s.recruitNPC(npc));
  npc.hp = 40;
  const r = s.treatDaily();
  assert.strictEqual(r.heal, 20);
  assert.strictEqual(r.healed, 1);
  assert.strictEqual(npc.hp, 60);
  assert.strictEqual(s.inventory.medicine, 2);

  const doc = make('doctor');
  assert(s.recruitNPC(doc));
  npc.hp = 40;
  const r2 = s.treatDaily();
  assert.strictEqual(r2.heal, 42);
  assert.strictEqual(npc.hp, 82);

  // 缺药：只有一半疗效，且不扣药品
  s.inventory.medicine = 0;
  npc.hp = 40;
  const r3 = s.treatDaily();
  assert.strictEqual(r3.med, false);
  assert.strictEqual(r3.heal, 21);
  assert.strictEqual(s.inventory.medicine, 0);

  // 没有医疗室也没有医生：不治疗
  const s2 = new Shelter(0, 0);
  assert.strictEqual(s2.treatDaily(), null);

  // 全员满血：不消耗药品
  npc.hp = npc.maxHp;
  s.inventory.medicine = 3;
  assert.strictEqual(s.treatDaily(), null);
  assert.strictEqual(s.inventory.medicine, 3);
}

// 4. 建筑工程师：建造材料打折，面板与结算使用同一造价
{
  const plan = new Shelter(0, 0);
  const full = 30 * 2;
  assert.strictEqual(plan.moduleCost(plan.modules.storage), full);
  const eng = make('engineer');
  assert(plan.recruitNPC(eng));
  assert.strictEqual(plan.moduleCost(plan.modules.storage), Math.round(full * 0.8));
  plan.inventory.material = 100;
  assert(plan.buildModule('storage'));
  assert.strictEqual(plan.inventory.material, 100 - Math.round(full * 0.8));
  eng.isAlive = false;
  assert.strictEqual(plan.moduleCost(plan.modules.storage), 90);
}

// 5. 侦察员解锁雷达资源显示
{
  const s = new Shelter(0, 0);
  assert.strictEqual(s.hasResidentBonus('revealMap'), false);
  const scout = make('scout');
  assert(s.recruitNPC(scout));
  assert.strictEqual(s.hasResidentBonus('revealMap'), true);
  scout.isAlive = false;
  assert.strictEqual(s.hasResidentBonus('revealMap'), false);
}

// 6. 尸王砸地：先蓄力预警，再结算范围伤害
{
  const ex = new Excavator(0, 0);
  const boss = new Zombie(3, 0, 'tank');
  boss.isBoss = true;
  boss.damage = 30;
  boss.target = ex;
  boss.slamTimer = 0;
  let slams = 0;
  const world = {
    excavator: ex,
    npcs: [],
    shelter: null,
    _t: ex,
    findNearestTarget() { return this._t; },
    getZombiesInRange() { return []; },
    onBossSlam() { slams++; }
  };
  boss.update(0.1, world);
  assert(boss.slamCharge > 0, '应当进入蓄力状态');
  assert.strictEqual(ex.hp, 500);
  boss.update(0.9, world);
  assert.strictEqual(boss.slamCharge, 0);
  assert.strictEqual(slams, 1);
  assert.strictEqual(ex.hp, 500 - 45);
  assert.strictEqual(boss.slamTimer, boss.slamCd);

  // 范围外不受伤
  const far = new Excavator(30, 0);
  world._t = far;
  boss.target = far;
  boss.slamTimer = 0;
  boss.slamCharge = 0;
  boss.update(0.1, world);
  boss.update(1.0, world);
  assert.strictEqual(far.hp, 500);
  assert.strictEqual(slams, 1);
}

console.log('P2 后勤与尸王机制测试通过');
