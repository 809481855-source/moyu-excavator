const assert = require('assert');
const { World } = require('../js/game/world.js');

function makeWorld() {
  const w = Object.create(World.prototype);
  w.props = [
    { x: 0, y: 0, kind: 'barrel', s: 1 },
    { x: 4, y: 0, kind: 'container', s: 1.2 },
    { x: 8, y: 0, kind: 'bones', s: 1 }
  ];
  w.trees = [
    { x: 0, y: 6, kind: 'pine', s: 1, phase: 0 }
  ];
  w.resourceNodes = [];
  w.resourceDrops = [];
  w.destroyedProps = new Set();
  w.destroyEvents = [];
  w.spawnResourceDrop = function (x, y, type, amount) {
    this.resourceDrops.push({ x, y, type, amount });
  };
  w.initDestructibles();
  return w;
}

// 1) 初始化：所有物件都有耐久与碰撞定义
const w = makeWorld();
for (const p of w.props.concat(w.trees)) {
  assert(p.maxHp > 0 && p.hp === p.maxHp, '物件应有满耐久');
  assert(typeof p.key === 'string' && p.key.length > 0, '物件应有稳定 key');
}
assert.strictEqual(w.props[0].solid, true, '油桶仍保留实体定义');
assert.strictEqual(w.props[2].solid, false, '地面骸骨不阻挡通行');

// 2) 碰撞：轻小道具直接碾过去不阻挡；大型物件仍会把车顶住
const car = { x: 0.2, y: 0, rotation: 0 };
w.resolvePropCollision(car, 1.0);
assert.strictEqual(car.x, 0.2, '油桶等轻小道具不应阻挡车辆');
assert.strictEqual(car.y, 0, '油桶等轻小道具不应阻挡车辆');
const heavy = w.props[1];
const carHeavy = { x: heavy.x + 0.2, y: 0, rotation: 0 };
w.resolvePropCollision(carHeavy, 1.0);
assert(Math.hypot(carHeavy.x - heavy.x, carHeavy.y - heavy.y) >= heavy.r + 1.0 - 1e-6,
  '集装箱等大型物件应把车推到接触距离之外');

// 3) 命中与摧毁：不可逆、移除出地图、产出资源、记录 key
const barrel = w.props[0];
const key = barrel.key;
let res = w.damageDestructible(barrel, 10);
assert.strictEqual(res.destroyed, false);
assert.strictEqual(w.props.length, 3);
res = w.damageDestructible(barrel, 999);
assert.strictEqual(res.destroyed, true);
assert.strictEqual(w.props.length, 2, '摧毁后应从地图移除');
assert(w.destroyedProps.has(key), '应记录已摧毁 key');
assert(w.resourceDrops.length > 0, '摧毁应产出生存资源');
assert(w.destroyEvents.length === 1, '应推送破坏反馈事件');
assert.strictEqual(w.damageDestructible(barrel, 10), null, '重复摧毁应无效');

// 4) 目标搜索与履带碾压
assert.strictEqual(w.findDestructibleAt(4, 0, 0.9), w.props[0], '应能找到附近可破坏物件');
const car2 = { x: 4, y: 0, rotation: 0 };
w.damageDestructiblesInTrack(car2, 1);
assert(w.props[0].hp < w.props[0].maxHp, '履带应造成持续破坏');

// 5) 读档恢复：按 key 永久移除已摧毁物件
const w2 = makeWorld();
const allKeys = w2.props.concat(w2.trees).map(o => o.key);
w2.destroyedProps = new Set([allKeys[0], allKeys[3]]);
const removed = w2.applyDestroyedProps();
assert.strictEqual(removed, 2);
assert.strictEqual(w2.props.length, 2, '已摧毁物件读档后不应重生');
assert.strictEqual(w2.trees.length, 0, '已摧毁树木读档后不应重生');
assert(!w2.props.some(o => o.key === allKeys[0]));

// 6) 大建筑彻底破坏：生成爆炸 + 燃烧特效
const w3 = new World();
w3.generateWorld(24680);
assert(w3.buildings.length > 0, '真实世界应生成建筑');
const fxBefore = w3.destructionFx.length;
w3.removeBuilding(w3.buildings[0]);
const fxTypes = w3.destructionFx.map(f => f.type);
assert(w3.destructionFx.length > fxBefore, '建筑倒塌应生成破坏特效');
assert(fxTypes.indexOf('blast') >= 0, '应包含爆炸');
assert(fxTypes.indexOf('burn') >= 0, '应包含持续燃烧');
const blast = w3.destructionFx.find(f => f.type === 'blast');
blast.t = 99;
w3.updateDestructionFx(0.016);
assert(!w3.destructionFx.some(f => f === blast), '过期特效应被回收');

// 7) 建筑废墟物理：碎块可被车辆推开，并持续滑动后摩擦停止
assert(w3.rubble.length > 0, '建筑倒塌应留下废墟');
const rb = w3.rubble[w3.rubble.length - 1];
assert(Array.isArray(rb.chunks) && rb.chunks.length === 7, '废墟应有 7 块动态碎块');
const c0 = rb.chunks[0];
const beforePush = { x: c0.x, y: c0.y };
const car3 = { x: c0.x, y: c0.y, rotation: 0, moving: true, speed: 6 };
w3.resolveRubbleCollision(car3, 1.0);
assert(Math.hypot(c0.x - beforePush.x, c0.y - beforePush.y) > 0.01, '碎块应被撞开让位');
assert(Math.hypot(c0.vx, c0.vy) > 0.1, '碎块应获得被推开的初速度');
const afterPush = { x: c0.x, y: c0.y };
w3.updateRubblePhysics(0.1);
assert(Math.hypot(c0.x - afterPush.x, c0.y - afterPush.y) > 0.001, '碎块应继续滑动');
const carDist = Math.hypot(car3.x - c0.x, car3.y - c0.y);
assert(carDist >= c0.r + 1.0 - 1e-6, '推开后车体与碎块不应重叠');
const carFar = { x: rb.x + rb.r * 8, y: rb.y + rb.r * 8, rotation: 0 };
const fx0 = carFar.x, fy0 = carFar.y;
w3.resolveRubbleCollision(carFar, 1.0);
assert.strictEqual(carFar.x, fx0, '远离废墟不应被推挤');
assert.strictEqual(carFar.y, fy0, '远离废墟不应被推挤');
// 碎块不会无限飞散
c0.x = rb.x + rb.r * 5;
c0.y = rb.y;
c0.vx = 0; c0.vy = 0;
w3.updateRubblePhysics(0.016);
assert(Math.hypot(c0.x - rb.x, c0.y - rb.y) <= rb.r * 1.75 + 1e-6, '碎块应限制在散落范围内');

// 8) 撞击丧尸的血迹：可叠加，并在 3 分钟后消失
w3.bloodStains.length = 0;
w3.spawnBloodSplat(0, 0, 0, 1);
const stackBefore = w3.bloodStains.length;
assert(stackBefore >= 3, '一次撞击应喷溅多块血迹');
w3.spawnBloodSplat(0.4, 0, 0, 1);
assert(w3.bloodStains.length > stackBefore, '再次撞击血迹应叠加');
const blood0 = w3.bloodStains[0];
w3.updateBloodStains(179);
assert(w3.bloodStains.indexOf(blood0) >= 0, '3 分钟内血迹应保留');
w3.updateBloodStains(2);
assert(w3.bloodStains.indexOf(blood0) < 0, '3 分钟后血迹应消失');

console.log('地图物件碰撞与不可逆破坏测试通过');
