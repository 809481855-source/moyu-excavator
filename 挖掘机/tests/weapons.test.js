const assert = require('assert');
const { Excavator } = require('../js/entities/excavator.js');
const { launcherPoint, gunPoint, vehicleScale, projectVehicle } = require('../js/entities/excavatorRig.js');

function zombie(x, y, hp = 1000) {
  return { x, y, hp, isAlive: true, takeDamage(n) { this.hp -= n; if (this.hp <= 0) this.isAlive = false; return !this.isAlive; } };
}

const ex = new Excavator(0, 0);
const near = zombie(5, 0);
const far = zombie(8, 0);
const world = { zombies: [far, near], buildings: [], inCamp: () => false };
for (let i = 0; i < 100; i++) ex.updateWeapons(0.01, world);
assert.strictEqual(near.hp, 920);
assert.strictEqual(far.hp, 1000);
assert.strictEqual(ex.gunSide, 0);

const protectedBuilding = { x: 1, y: 0, hp: 100, takeDamage(n) { this.hp -= n; return this.hp <= 0; } };
const building = { x: 4, y: 0, hp: 100, takeDamage(n) { this.hp -= n; return this.hp <= 0; } };
const victim = zombie(4, 1, 240);
const missileWorld = { zombies: [victim], buildings: [protectedBuilding, building], inCamp: x => x === 1, removeBuilding(b) { this.buildings.splice(this.buildings.indexOf(b), 1); } };
assert.strictEqual(ex.launchMissile(missileWorld), true);
assert.strictEqual(ex.missiles.length, 1);
assert.strictEqual(ex.missiles[0].target, building);
assert.strictEqual(ex.missileSalvo, 3);
assert.strictEqual(ex.launchMissile(missileWorld), false);
// 逐发连射：每 0.25 秒补发一枚，共 4 枚
ex.updateWeapons(0.25, missileWorld);
assert.strictEqual(ex.missiles.length, 2);
assert.strictEqual(ex.missiles[1].target, building);
ex.updateWeapons(0.25, missileWorld);
assert.strictEqual(ex.missiles.length, 3);
ex.updateWeapons(0.25, missileWorld);
assert.strictEqual(ex.missiles.length, 4);
assert.strictEqual(ex.missileSalvo, 0);
ex.updateWeapons(2, missileWorld);
assert.strictEqual(protectedBuilding.hp, 100);
assert.strictEqual(missileWorld.buildings.includes(building), false);
assert.strictEqual(victim.isAlive, false);
assert.strictEqual(ex.weaponKills.includes(victim), true);
ex.updateWeapons(0.5, missileWorld);
assert.strictEqual(ex.launchMissile({ zombies: [], buildings: [] }), false);
const launcher = new Excavator(2, 3);
launcher.rotation = Math.PI / 3;
launcher.bodyBob = 2;
const target = zombie(20, 10, 10000);
const launches = { zombies: [target], buildings: [] };
const positions = [];
const angles = [];
const ctx = new Proxy({}, { get(obj, key) { return obj[key] || (() => {}); }, set(obj, key, value) { obj[key] = value; return true; } });
ctx.translate = (x, y) => { if (x !== -22 || y !== 0) positions.push({ x, y }); };
ctx.rotate = angle => angles.push(angle);
const renderer = {
  ctx, camZoom: 1,
  worldToScreen: (x, y, z) => ({ x: x - y, y: (x + y) / 2 - z }),
  localPoint(x, y, a, u, v, z) { return this.worldToScreen(x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a), z); }
};
const expectedLaunch = (model, rotation, tube, along) => {
  const [u, v, z] = launcherPoint(model, tube, along);
  return projectVehicle(renderer, 2, 3, rotation, vehicleScale(model), u, v, z + 0.008);
};
assert.strictEqual(launcher.launchMissile(launches), true);
assert.strictEqual(launcher.missiles.length, 1);
assert.strictEqual(launcher.missileSalvo, 3);
for (let i = 0; i < 4; i++) {
  if (i > 0) launcher.updateWeapons(0.25, launches);
  const missile = launcher.missiles[launcher.missiles.length - 1];
  assert.strictEqual(missile.tube, i);
  assert.strictEqual(missile.age, 0);
  const base = positions.length;
  launcher.renderWeapons(renderer);
  const expected = expectedLaunch(launcher.getModel(), Math.PI / 3, i, 0.52);
  const rendered = positions[base + launcher.missiles.length - 1];
  assert.ok(Math.hypot(rendered.x - expected.x, rendered.y - expected.y) < 1e-9);
}
assert.strictEqual(launcher.missiles.length, 4);
assert.strictEqual(launcher.missileSalvo, 0);
assert.strictEqual(launcher.missileTube, 0);
launcher.updateWeapons(2, launches);
assert.strictEqual(target.hp, 10000 - 4 * 100);
assert.strictEqual(launcher.missiles.length, 0);
for (const [view, rotation] of [0, Math.PI / 4, Math.PI / 2, Math.PI, -Math.PI / 2].entries()) {
  launcher.setModel(['classic', 'marine', 'stealth', 'gold', 'forest'][view]);
  launcher.rotation = rotation;
  const model = launcher.getModel();
  launcher.missiles.length = 0;
  launcher.missileSalvo = 0;
  launcher.missileCooldown = 0;
  assert.strictEqual(launcher.launchMissile(launches), true);
  for (let i = 0; i < 4; i++) {
    if (i > 0) launcher.updateWeapons(0.25, launches);
    const missile = launcher.missiles[launcher.missiles.length - 1];
    assert.strictEqual(missile.tube, i);
    const start = expectedLaunch(model, rotation, i, 0.52);
    const forward = expectedLaunch(model, rotation, i, 3.52);
    const base = positions.length;
    const angleBase = angles.length;
    launcher.renderWeapons(renderer);
    const origin = positions[base + launcher.missiles.length - 1];
    assert.ok(Math.hypot(origin.x - start.x, origin.y - start.y) < 1e-9);
    assert.ok(Math.abs(angles[angleBase + launcher.missiles.length - 1] - Math.atan2(forward.y - start.y, forward.x - start.x)) < 1e-9);
    missile.age = 0.00001;
    launcher.renderWeapons(renderer);
    const moved = positions[positions.length - 1];
    const cross = (moved.x - start.x) * (forward.y - start.y) - (moved.y - start.y) * (forward.x - start.x);
    assert.ok(Math.abs(cross) < 1e-7);
  }
  launcher.missiles.length = 0;
  launcher.missileCooldown = 0;
}
const gunner = new Excavator(3, 4);
gunner.rotation = Math.PI / 4;
const gunTarget = zombie(3, 10);
gunner.updateWeapons(0.1, { zombies: [gunTarget], buildings: [] });
assert.ok(Math.abs(gunner.gunAim - Math.PI / 2) < 1e-9);
const tracer = gunner.weaponEffects.find(e => e.kind === 'tracer');
const muzzle = gunner.gunMuzzle(tracer.side);
assert.deepStrictEqual([tracer.x, tracer.y, tracer.z], [muzzle.x, muzzle.y, muzzle.z]);
const model = gunner.getModel();
const socket = projectVehicle(renderer, 3, 4, gunner.rotation, vehicleScale(model),
  ...gunPoint(model, tracer.side, gunner.gunAim - gunner.rotation, 0.42, 0, 0.045));
const projected = renderer.worldToScreen(tracer.x, tracer.y, tracer.z);
assert.ok(Math.hypot(projected.x - socket.x, projected.y - socket.y) < 1e-9);
gunTarget.x = -2;
gunTarget.y = 4;
gunner.updateWeapons(0.01, { zombies: [gunTarget], buildings: [] });
assert.ok(Math.abs(Math.abs(gunner.gunAim) - Math.PI) < 1e-9);
console.log('车载武器测试通过');
