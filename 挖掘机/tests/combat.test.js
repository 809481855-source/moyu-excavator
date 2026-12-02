const assert = require('assert');
const { Excavator } = require('../js/entities/excavator.js');
const { Zombie } = require('../js/entities/zombie.js');
const { World } = require('../js/game/world.js');
const { CONFIG } = require('../js/engine/config.js');

const world = Object.create(World.prototype);
world.zombies = [];
world.npcs = [];
world.buildings = [];
const ex = new Excavator(10, 10);
world.excavator = ex;
const near = new Zombie(12, 10);
const tip = new Zombie(13, 10);
const far = new Zombie(15, 10);
const rear = new Zombie(9, 10);
const dead = new Zombie(12.5, 10);
dead.takeDamage(1000);
world.zombies.push(near, tip, far, rear, dead);
assert.strictEqual(ex.tryAttack(), true);
assert.strictEqual(ex.tryDig(), false);
assert.strictEqual(ex.updateTool(0.17, world), null);
assert.strictEqual(near.hp, near.maxHp);
const attack = ex.updateTool(0.02, world);
assert.strictEqual(attack.hitCount, 2);
assert.strictEqual(near.hp, near.maxHp - CONFIG.EXCAVATOR.ATTACK_DAMAGE);
assert.strictEqual(tip.hp, tip.maxHp - CONFIG.EXCAVATOR.ATTACK_DAMAGE);
assert.strictEqual(far.hp, far.maxHp);
assert.strictEqual(rear.hp, rear.maxHp);
assert.strictEqual(ex.tryAttack(), false);
assert.strictEqual(ex.updateTool(0.6, world), null);
assert.strictEqual(near.hp, near.maxHp - CONFIG.EXCAVATOR.ATTACK_DAMAGE);

const crushed = new Zombie(10.5, 10);
world.zombies = [crushed];
ex.crushZombies(world, 0.1);
// 强化后的碾压伤害：巡航状态 0.1 秒约造成 46 点伤害
assert(Math.abs(crushed.hp - (crushed.maxHp - 46)) < 1e-6, '碾压应造成约 46 点伤害');
assert.strictEqual(ex.crushHits, 1);
ex.crushZombies(world, 0.4);
assert.strictEqual(crushed.isAlive, false);
assert.deepStrictEqual(ex.crushKills, [crushed]);

const target = { x: 10, y: 10, isAlive: true, hp: 100, takeDamage(amount) { this.hp -= amount; } };
const enemy = new Zombie(10, 10);
enemy.target = target;
world.zombies = [enemy];
enemy.update(0.1, world);
assert.strictEqual(target.hp, 90);
enemy.update(0.1, world);
assert.strictEqual(target.hp, 90);
// 夜间尸潮围车：对车体的伤害减免 30%（白天保持全额）
{
  const car = new Excavator(10, 10);
  const nightWorld = Object.create(World.prototype);
  nightWorld.zombies = []; nightWorld.npcs = []; nightWorld.buildings = [];
  nightWorld.excavator = car;
  nightWorld.hordeActive = false;
  const biter = new Zombie(10, 10);
  biter.target = car;
  biter.attackTimer = 0;
  biter.update(0.01, nightWorld);
  assert.strictEqual(car.hp, car.maxHp - 10);
  nightWorld.hordeActive = true;
  biter.attackTimer = 0;
  biter.update(0.01, nightWorld);
  assert.strictEqual(car.hp, car.maxHp - 17);
}
console.log('战斗机制测试通过');
