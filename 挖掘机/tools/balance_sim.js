// 平衡实测：挖斗 vs 履带 对各丧尸的击杀时间与油耗
// 直接调用实体方法（Excavator.tryAttack 的伤害 / crushZombies 的每秒伤害），不是拍脑袋估值
// 用法：node tools/balance_sim.js
const { CONFIG } = require('../js/engine/config.js');
const { Zombie } = require('../js/entities/zombie.js');
const { Excavator } = require('../js/entities/excavator.js');

const TYPES = [
  ['普通', CONFIG.ZOMBIE_TYPE.NORMAL],
  ['快速', CONFIG.ZOMBIE_TYPE.FAST],
  ['坦克', CONFIG.ZOMBIE_TYPE.TANK],
  ['酸液', CONFIG.ZOMBIE_TYPE.ACID]
];

// 夜袭难度随天数上升，与 spawnWaveZombie 保持一致
function scaledHp(type, day) {
  const z = new Zombie(0, 0, type);
  return Math.round(z.maxHp * (1 + (day - 1) * 0.09));
}

function bossHp(day) {
  return 320 + day * 90;
}

function excavatorAt(bucketLv) {
  const ex = new Excavator(0, 0);
  ex.upgrades.bucket = bucketLv;
  ex.syncResidentBonuses(null);
  return ex;
}

// 挖斗：每 0.6s 一次横扫，按下即结算伤害；多目标在 60° 锥形内可同时命中
function bucketTtk(hp, damage) {
  const hits = Math.max(1, Math.ceil(hp / damage));
  return (hits - 1) * 0.6;
}

// 履带：贴近目标持续碾压，按实体真实方法逐帧结算
function crushTtk(hp) {
  const ex = new Excavator(0, 0);
  const z = new Zombie(1.0, 0, CONFIG.ZOMBIE_TYPE.NORMAL);
  z.hp = z.maxHp = hp;
  const world = { zombies: [z], getBuildingsInRange() { return []; } };
  const dt = 1 / 60;
  let t = 0;
  while (z.isAlive && t < 20) {
    z.x = ex.x + 1.0;   // 保持车头正前方贴着目标（玩家实际操作：顶住它继续前进）
    z.y = ex.y;
    ex.crushZombies(world, dt);
    t += dt;
  }
  return z.isAlive ? Infinity : t;
}

// 一次「开过去」实际能造成多少碾压伤害（含车体推挤，更接近实战）
function crushPassDamage(hp, speed) {
  const ex = new Excavator(0, 0);
  ex.speed = speed;
  ex.rotation = 0;
  const z = new Zombie(6, 0, CONFIG.ZOMBIE_TYPE.NORMAL);
  z.hp = z.maxHp = hp;
  const world = { zombies: [z] };
  const dt = 1 / 60;
  let t = 0, dmg = 0;
  while (z.isAlive && t < 4 && ex.x < 12) {
    ex.x += speed * 2 * dt;       // 与 update() 中的位移一致
    z.hitFlash = 0;
    const before = z.hp;
    ex.crushZombies(world, dt);
    dmg += before - z.hp;
    t += dt;
    if (z.isAlive === false) break;
  }
  return { dmg: Math.round(dmg), killed: !z.isAlive, time: t };
}

const fmt = v => (v === Infinity ? '—' : v.toFixed(2) + 's');
const pad = (s, n) => {
  s = String(s);
  let w = 0;
  for (const ch of s) w += ch.charCodeAt(0) > 255 ? 2 : 1;
  return s + ' '.repeat(Math.max(0, n - w));
};

const ex0 = excavatorAt(0);
const ex5 = excavatorAt(5);
const fuelPerSec = 0.5;   // Excavator.update：dt * 0.5

console.log('=== 挖斗 vs 履带 实战实测（Node 逐帧模拟）===');
console.log('挖斗：伤害 ' + ex0.attackDamage + ' → ' + ex5.attackDamage +
  '（Lv0→Lv5），冷却 0.6s/次；履带：260 伤害/秒（crushZombies）');
console.log('油耗：行驶与原地待机都是 ' + fuelPerSec + ' 燃料/秒（tryAttack 本身不耗油）\n');

for (const day of [1, 5]) {
  const speed = CONFIG.EXCAVATOR.SPEED;
  console.log('---- 第 ' + day + ' 天夜袭（血量 ×' + (1 + (day - 1) * 0.09).toFixed(2) + '）----');
  console.log(
    pad('丧尸', 8) + pad('生命', 7) + pad('挖斗Lv0', 11) + pad('油耗', 7) +
    pad('挖斗Lv5', 11) + pad('油耗', 7) + pad('履带TTK', 10) + pad('油耗', 7) +
    pad('一趟碾过', 10) + '结果'
  );
  for (const [label, type] of TYPES) {
    const hp = scaledHp(type, day);
    const t0 = bucketTtk(hp, ex0.attackDamage);
    const t5 = bucketTtk(hp, ex5.attackDamage);
    const tc = crushTtk(hp);
    const pass = crushPassDamage(hp, speed);
    console.log(
      pad(label, 8) + pad(hp, 7) +
      pad(fmt(t0), 11) + pad((t0 * fuelPerSec).toFixed(1), 7) +
      pad(fmt(t5), 11) + pad((t5 * fuelPerSec).toFixed(1), 7) +
      pad(fmt(tc), 10) + pad((tc * fuelPerSec).toFixed(1), 7) +
      pad(pass.dmg, 10) + (pass.killed ? '一趟碾死' : '需二次碾压')
    );
  }
  const bh = bossHp(day);
  const bt0 = bucketTtk(bh, ex0.attackDamage);
  const bt5 = bucketTtk(bh, ex5.attackDamage);
  const btc = crushTtk(bh);
  console.log(
    pad('尸王', 8) + pad(bh, 7) +
    pad(fmt(bt0), 11) + pad((bt0 * fuelPerSec).toFixed(1), 7) +
    pad(fmt(bt5), 11) + pad((bt5 * fuelPerSec).toFixed(1), 7) +
    pad(fmt(btc), 10) + pad((btc * fuelPerSec).toFixed(1), 7) +
    pad(crushPassDamage(bh, speed).dmg, 10) + '需多趟/配合攻击'
  );
  console.log('');
}

// 多目标：挖斗是 60° 锥形范围，履带只压到车体下方
const coneRange = CONFIG.EXCAVATOR.DIG_RANGE + 1;
console.log('覆盖范围：挖斗 半径 ' + coneRange + '、锥角 60°（成群时可一次打多只）；' +
  '履带 约 1.6×1.0 车体矩形（只压到脚下）。');
console.log('结论数据：' +
  '普通/快速丧尸履带碾压最快且几乎不额外耗时；坦克与尸王用履带需要持续贴住，' +
  '一旦被围住或需要边走边打，挖斗 Lv5 的 TTK 降幅约 ' +
  Math.round((1 - bucketTtk(scaledHp(CONFIG.ZOMBIE_TYPE.TANK, 5), ex5.attackDamage) /
    bucketTtk(scaledHp(CONFIG.ZOMBIE_TYPE.TANK, 5), ex0.attackDamage)) * 100) + '%。');
