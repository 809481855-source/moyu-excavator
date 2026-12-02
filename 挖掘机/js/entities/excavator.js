// 挖掘机实体 v4 — 分层高清建模（履带/底盘/车身/驾驶室/吊臂/挖斗）
const { CONFIG } = require('../engine/config.js');
const { drawExcavator, projectedWinding } = require('./excavatorArt.js');
const { MODELS, getModel, DEFAULT_MODEL_ID } = require('./excavatorModels.js');
const { ACTIONS, vehicleScale, toWorld, launcherPoint, gunPoint } = require('./excavatorRig.js');

// 导弹飞行轨迹（与 renderWeapons 中的三段贝塞尔一致）：t=0 出膛，t=1 命中
function missilePoint(m, t) {
  const u = 1 - t;
  const sx = m.start.x, sy = m.start.y, sz = m.start.z;
  const cx = m.control.x, cy = m.control.y, cz = m.control.z;
  const ax = m.tx, ay = m.ty, az = 10;
  const ex = m.tx, ey = m.ty, ez = 0.2;
  const k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
  return {
    x: k0 * sx + k1 * cx + k2 * ax + k3 * ex,
    y: k0 * sy + k1 * cy + k2 * ay + k3 * ey,
    z: k0 * sz + k1 * cz + k2 * az + k3 * ez
  };
}

class Excavator {
  constructor(x, y) {
    this.x = x;
    this.y = y;
    this.z = 0;
    this.rotation = 0;
    this.hp = CONFIG.EXCAVATOR.MAX_HP;
    this.maxHp = CONFIG.EXCAVATOR.MAX_HP;
    this.fuel = CONFIG.EXCAVATOR.FUEL_MAX;
    this.maxFuel = CONFIG.EXCAVATOR.FUEL_MAX;
    this.carriedResources = {};
    this.totalCarried = 0;

    this.isDigging = false;
    this.isAttacking = false;
    this.digTimer = 0;
    this.attackTimer = 0;
    this.digCooldown = 0;
    this.attackCooldown = 0;
    this.toolAction = null;
    this.trackEffort = 0;

    this.trackAnimation = 0;
    this.trackAnimL = 0;      // 左履带转动量
    this.trackAnimR = 0;      // 右履带转动量
    this.trackMarks = [];     // 地面履带痕迹
    this.markX = x;
    this.markY = y;
    this.markA = 0;
    this.bucketRotation = 0;
    this.bodyBob = 0;
    this.shakePhase = 0;      // 发动机抖动相位
    this.boomExtra = 0;       // 挖土动作：动臂附加角（度）
    this.stickExtra = 0;      // 挖土动作：斗杆附加角（度）
    this.smoke = [];          // 排气管烟雾粒子
    this.smokeTimer = 0;
    this.dirt = 0;            // 积泥量（0~1，挖土增加）

    this.speed = CONFIG.EXCAVATOR.SPEED;
    this.cruise = 0;          // 连续赶路计时：久开才提速，停车回落
    this.rotationSpeed = CONFIG.EXCAVATOR.ROTATION_SPEED;
    this.attackDamage = CONFIG.EXCAVATOR.ATTACK_DAMAGE;
    this.upgrades = { bucket: 0, driveshaft: 0, armor: 0, tank: 0 };
    this.player = null;
    // 车型（纯外观）：见 js/entities/excavatorModels.js
    this.modelId = DEFAULT_MODEL_ID;

    this.crushKills = [];     // 本帧被履带碾死的丧尸
    this.crushHits = 0;       // 本帧压在履带下的丧尸数量
    this.ramHits = [];        // 本帧撞击建筑的反馈事件（供 GameManager 震屏 / 碎屑 / 音效）
    this.ramCd = 0;           // 撞墙伤害冷却

    // 鼠标 / 触屏点击移动的目标点（摇杆或键盘操作会立即打断）
    this.moveTarget = null;
    this.moveTimer = 0;
    this.moveSlow = 1;
    this.gunClock = 0;
    this.gunSide = 0;
    this.weaponKills = [];
    this.weaponEffects = [];
    this.missiles = [];
    this.missileCooldown = 0;
    this.missileTube = 0;
    this.missileSalvo = 0;        // 本次连射剩余待发射数量
    this.missileSalvoTimer = 0;   // 下一发间隔计时
    this.missileBlasts = [];  // 本帧导弹命中事件（供 GameManager 播放音效 / 震屏）
  }

  setPlayer(player) { this.player = player; }

  // 更换车型：只改外观，不改任何战斗数值
  setModel(id) {
    const found = MODELS.find(m => m.id === id);
    this.modelId = found ? found.id : DEFAULT_MODEL_ID;
    return getModel(this.modelId);
  }

  getModel() { return getModel(this.modelId); }

  syncResidentBonuses(shelter) {
    const bonus = key => shelter && typeof shelter.getResidentBonus === 'function' ? shelter.getResidentBonus(key) : 0;
    const up = this.upgrades || {};
    const armorLv = up.armor || 0;
    const tankLv = up.tank || 0;
    const driveLv = up.driveshaft || 0;
    const bucketLv = up.bucket || 0;
    this.maxHp = Math.round(CONFIG.EXCAVATOR.MAX_HP * (1 + bonus('excavatorHpBoost')) * (1 + armorLv * 0.08));
    this.hp = Math.min(this.hp, this.maxHp);
    this.maxFuel = CONFIG.EXCAVATOR.FUEL_MAX + tankLv * 10;
    this.fuel = Math.min(this.fuel, this.maxFuel);
    this.speed = CONFIG.EXCAVATOR.SPEED * (1 + bonus('excavatorSpeed')) * (1 + driveLv * 0.06);
    this.attackDamage = Math.round(CONFIG.EXCAVATOR.ATTACK_DAMAGE * (1 + bucketLv * 0.08));
  }

  // 车库改装：造价 / 升级（建材从避难所仓库扣）
  upgradeCost(key) {
    const def = CONFIG.EXCAVATOR.UPGRADES[key];
    const lv = this.upgrades ? (this.upgrades[key] || 0) : 0;
    if (!def || lv >= def.costs.length) return 0;
    return def.costs[lv];
  }

  applyUpgrade(key, shelter) {
    const def = CONFIG.EXCAVATOR.UPGRADES[key];
    const lv = this.upgrades ? (this.upgrades[key] || 0) : 0;
    if (!def) return { ok: false, reason: 'unknown' };
    if (lv >= def.costs.length) return { ok: false, reason: 'max' };
    const cost = def.costs[lv];
    if (!shelter || !shelter.inventory || (shelter.inventory.material || 0) < cost) {
      return { ok: false, reason: 'material', cost };
    }
    shelter.inventory.material -= cost;
    this.upgrades[key] = lv + 1;
    const beforeHp = this.maxHp, beforeFuel = this.maxFuel;
    this.syncResidentBonuses(shelter);
    // 上限提升时把新增的容量补给车体，避免升了级却看不出变化
    if (this.maxHp > beforeHp) this.hp = Math.min(this.maxHp, this.hp + (this.maxHp - beforeHp));
    if (this.maxFuel > beforeFuel) this.fuel = Math.min(this.maxFuel, this.fuel + (this.maxFuel - beforeFuel));
    return { ok: true, cost, level: this.upgrades[key] };
  }

  update(dt, input, world) {
    this.syncResidentBonuses(world && world.shelter);
    // 怠速油耗（很低）：停放时引擎不着火，不再像以前那样静置也狂掉油
    if (!this.isDigging && !this.isAttacking) this.fuel = Math.max(0, this.fuel - dt * 0.15);
    this.moving = false;
    this.crushKills.length = 0;
    this.crushHits = 0;
    this.ramHits.length = 0;
    if (this.ramCd > 0) this.ramCd -= dt;
    if (this.digCooldown > 0) this.digCooldown -= dt;
    if (this.attackCooldown > 0) this.attackCooldown -= dt;

    this.trackEffort = 0;
    const move = input.getMoveDirection();
    let dirX = move.dx, dirY = move.dy, moving = move.active;
    this.moveSlow = 1;
    let advanced = 0;
    if (move.active) {
      // 摇杆 / 键盘操作立即接管，取消点击移动
      this.moveTarget = null;
    } else if (this.moveTarget) {
      const tx = this.moveTarget.x - this.x;
      const ty = this.moveTarget.y - this.y;
      const dist = Math.sqrt(tx * tx + ty * ty);
      this.moveTimer -= dt;
      if (dist < 0.5 || this.moveTimer <= 0 || this.fuel <= 0) {
        this.moveTarget = null;
      } else {
        dirX = tx / dist;
        dirY = ty / dist;
        moving = true;
        if (dist < 1.8) this.moveSlow = 0.5;   // 到点前减速，避免原地来回抖
      }
    }
    if (this.fuel > 0 && moving) {
      const targetAngle = Math.atan2(dirY, dirX);
      let diff = targetAngle - this.rotation;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      let rotStep = 0;
      if (Math.abs(diff) > 0.05) {
        rotStep = Math.sign(diff) * Math.min(Math.abs(diff), this.rotationSpeed * dt);
        this.rotation += rotStep;
      }
      // 点击移动时先原地转向，避免背对目标横着滑过去
      const turnOnly = !move.active && Math.abs(diff) > 1.0;
      // 沙暴中履带打滑，速度略降
      const vis = world && world.visibilityFactor != null ? world.visibilityFactor : 1;
      // 赶路加速：连续行驶时逐渐提速，停下就以更快的速度回落
      const ramp = CONFIG.EXCAVATOR.CRUISE_RAMP || 2.5;
      const cruiseK = Math.min(1, this.cruise / ramp);
      const cruiseBoost = 1 + ((CONFIG.EXCAVATOR.CRUISE_MULT || 1.35) - 1) * cruiseK;
      const spd = this.speed * cruiseBoost * Math.max(0.72, vis) * this.moveSlow;
      const gain = CONFIG.EXCAVATOR.MOVE_GAIN || 2;
      const vFwd = turnOnly ? 0 : spd * dt * gain;
      const prevX = this.x, prevY = this.y;
      if (!turnOnly) {
        this.x += Math.cos(this.rotation) * vFwd;
        this.y += Math.sin(this.rotation) * vFwd;
        this.moving = true;
        this.handleCollision(world);
        this.crushZombies(world, dt);
        // 履带碾过地表物件：持续造成破坏
        if (world.damageDestructiblesInTrack) world.damageDestructiblesInTrack(this, dt);
      }
      const trackHalf = this.getModel().geom.trackV * vehicleScale(this.getModel());
      const forward = Math.max(0, Math.min(vFwd, (this.x - prevX) * Math.cos(this.rotation) + (this.y - prevY) * Math.sin(this.rotation)));
      const left = forward - rotStep * trackHalf;
      const right = forward + rotStep * trackHalf;
      this.trackAnimL += left * 3;
      this.trackAnimR += right * 3;
      this.trackAnimation += forward * 3;
      this.trackEffort = dt > 0 ? Math.min(1, (Math.abs(left) + Math.abs(right)) / (dt * 12)) : 0;
      advanced = Math.hypot(this.x - prevX, this.y - prevY);
    }

    // 连续赶路才提速：真正挪动了才累计，停下或被挡住就迅速回落
    if (this.moving && advanced > 0.004) {
      this.cruise = Math.min(CONFIG.EXCAVATOR.CRUISE_RAMP || 2.5,
        this.cruise + dt);
    } else {
      this.cruise = Math.max(0, this.cruise - dt * (CONFIG.EXCAVATOR.CRUISE_DECAY || 4));
    }

    // 履带痕迹：行驶与原地转向都会在地上压出印子，可反复叠加
    const mkDist = Math.hypot(this.x - this.markX, this.y - this.markY);
    let markDa = this.rotation - this.markA;
    while (markDa > Math.PI) markDa -= Math.PI * 2;
    while (markDa < -Math.PI) markDa += Math.PI * 2;
    if (mkDist > 0.68 || Math.abs(markDa) > 0.35) {
      const { geom } = this.getModel();
      const scale = vehicleScale(this.getModel());
      this.trackMarks.push({ x: this.x, y: this.y, a: this.rotation, t: 0, v: geom.trackV * scale, width: geom.trackW * scale });
      if (this.trackMarks.length > 700) this.trackMarks.shift();
      this.markX = this.x;
      this.markY = this.y;
      this.markA = this.rotation;
    }
    // 痕迹 60 秒内逐渐淡出
    for (let i = this.trackMarks.length - 1; i >= 0; i--) {
      const mk = this.trackMarks[i];
      mk.t += dt;
      if (mk.t >= 60) this.trackMarks.splice(i, 1);
    }

    // 行驶时引擎负载高：移动中额外耗油（行驶合计约 0.5/s）
    if (this.moving) this.fuel = Math.max(0, this.fuel - dt * 0.35);

    // 发动机抖动：干活（行驶/挖土/攻击）抖得急，怠速时只是轻微颤动
    const working = this.trackEffort > 0 || this.isDigging || this.isAttacking;
    this.shakePhase += dt * (working ? 46 : 18);
    const engShake = this.fuel > 0 ? Math.sin(this.shakePhase) * (working ? 0.85 : 0.3) : 0;
    this.bodyBob = (this.moving ? Math.sin(this.trackAnimation) * 1.4 : 0) + engShake;

    // 排气管冒烟：工作时吐得又急又黑，怠速时是稀疏的淡烟
    if (this.fuel > 0) {
      this.smokeTimer -= dt;
      if (this.smokeTimer <= 0) {
        this.smokeTimer = working ? 0.09 : 0.24;
        const exhaust = toWorld(this, -0.53, -0.69, 1.79 + this.bodyBob * 0.004);
        this.smoke.push({
          ...exhaust, age: 0, life: working ? 1.4 : 2.0,
          vz: 0.45 + Math.random() * 0.22,
          dx: (Math.random() - 0.5) * 0.3,
          dy: (Math.random() - 0.5) * 0.3,
          r: 0.14 + Math.random() * 0.06,
          dark: working ? 0.95 : 0.7
        });
        if (this.smoke.length > 48) this.smoke.shift();
      }
    }
    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const sm = this.smoke[i];
      sm.age += dt;
      if (sm.age >= sm.life) { this.smoke.splice(i, 1); continue; }
      sm.z += sm.vz * dt;
      sm.x += sm.dx * dt;
      sm.y += sm.dy * dt;
      sm.r += dt * 0.22;
    }

    const halfW = CONFIG.WORLD_WIDTH / 2;
    const halfH = CONFIG.WORLD_HEIGHT / 2;
    this.x = Math.max(-halfW, Math.min(halfW, this.x));
    this.y = Math.max(-halfH, Math.min(halfH, this.y));

    // 海岛：海岸线不可通行，误入海里时拉回沙滩
    if (world && world.keepOnLand) world.keepOnLand(this);
    this.updateWeapons(dt, world);
    return this.updateTool(dt, world);
  }

  updateWeapons(dt, world) {
    if (!world) return;
    this.weaponKills.length = 0;
    this.missileCooldown = Math.max(0, this.missileCooldown - dt);
    // 特效粒子推进（火星 / 碎块 / 烟尘按自身速度运动，烟雾反向加速上升）
    const step = Math.min(dt, 0.1);
    this.weaponEffects = this.weaponEffects.filter(e => {
      e.life -= dt;
      if (e.life <= 0) return false;
      if (e.vx || e.vy || e.vz) {
        if (e.vx) e.x += e.vx * step;
        if (e.vy) e.y += e.vy * step;
        if (e.vz) {
          e.z = (e.z || 0) + e.vz * step;
          e.vz -= (e.gravity == null ? 9 : e.gravity) * step;
          if (e.z < 0.04) {
            e.z = 0.04;
            if (e.vz < 0) e.vz *= -0.32;
            e.vx = (e.vx || 0) * 0.55;
            e.vy = (e.vy || 0) * 0.55;
          }
        }
      }
      if (e.spin) e.angle = (e.angle || 0) + e.spin * step;
      return true;
    });
    const aimTarget = (world.zombies || []).filter(z => z.isAlive && Math.hypot(z.x - this.x, z.y - this.y) <= 12)
      .sort((a, b) => Math.hypot(a.x - this.x, a.y - this.y) - Math.hypot(b.x - this.x, b.y - this.y))[0];
    if (aimTarget) this.gunAim = Math.atan2(aimTarget.y - this.y, aimTarget.x - this.x);
    this.gunClock += dt;
    while (this.gunClock >= 0.1 - 1e-9) {
      const target = (world.zombies || []).filter(z => z.isAlive && Math.hypot(z.x - this.x, z.y - this.y) <= 12)
        .sort((a, b) => Math.hypot(a.x - this.x, a.y - this.y) - Math.hypot(b.x - this.x, b.y - this.y))[0];
      if (!target || this.hp <= 0) { this.gunClock = 0; break; }
      this.gunClock -= 0.1;
      this.gunSide = 1 - this.gunSide;
      this.gunAim = Math.atan2(target.y - this.y, target.x - this.x);
      const muzzle = this.gunMuzzle(this.gunSide);
      this.weaponEffects.push({ kind: 'tracer', x: muzzle.x, y: muzzle.y, z: muzzle.z, tx: target.x, ty: target.y, side: this.gunSide, life: 0.1 });
      if (target.takeDamage(8)) this.weaponKills.push(target);
    }
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.age += dt;
      if (m.target && (m.target.isAlive || (m.target.hp > 0 && m.kind === 'building'))) {
        m.tx = m.target.x; m.ty = m.target.y;
      }
      if (m.age < m.duration) {
        // 尾焰烟迹：沿飞行轨迹撒出淡烟，速度越快落地越有冲刺感
        m.trail = (m.trail || 0) + dt;
        while (m.trail >= 0.035) {
          m.trail -= 0.035;
          const p = missilePoint(m, Math.min(1, m.age / m.duration));
          this.weaponEffects.push({
            kind: 'trail', x: p.x, y: p.y, z: p.z,
            life: 0.42, max: 0.42, size: 2.2 + Math.random() * 2.4,
            vx: (Math.random() - 0.5) * 0.35, vy: (Math.random() - 0.5) * 0.35,
            vz: 0.18, gravity: -0.5
          });
        }
        continue;
      }
      this.missiles.splice(i, 1);
      this.spawnMissileBlast(m);
      this.missileBlasts.push({ x: m.tx, y: m.ty });
      for (const z of world.zombies || []) {
        if (z.isAlive && Math.hypot(z.x - m.tx, z.y - m.ty) <= 3.5 && z.takeDamage(100)) this.weaponKills.push(z);
      }
      for (const b of (world.buildings || []).slice()) {
        if (b.hp > 0 && !(world.inCamp && world.inCamp(b.x, b.y, -3.5)) && Math.hypot(b.x - m.tx, b.y - m.ty) <= 3.5 && b.takeDamage(120) && world.removeBuilding) world.removeBuilding(b);
      }
    }
    // 连射：按固定间隔逐发补射，直到本次 4 枚打完
    if (this.missileSalvo > 0) {
      this.missileSalvoTimer -= dt;
      while (this.missileSalvo > 0 && this.missileSalvoTimer <= 0) {
        if (this.hp <= 0 || !this.fireMissile(world)) { this.missileSalvo = 0; break; }
        this.missileSalvo -= 1;
        this.missileSalvoTimer += 0.25;
      }
    }
  }

  // 导弹命中：火球 + 冲击波 + 闪光 + 火星 + 碎块 + 烟柱 + 地面焦痕
  spawnMissileBlast(m) {
    const fx = this.weaponEffects;
    const x = m.tx, y = m.ty;
    const seed = Math.random() * Math.PI * 2;
    fx.push({ kind: 'scorch', x, y, life: 10, max: 10, seed });
    fx.push({ kind: 'shockwave', x, y, life: 0.62, max: 0.62, seed });
    fx.push({ kind: 'blast', x, y, life: 0.8, max: 0.8, seed });
    fx.push({ kind: 'flash', x, y, life: 0.26, max: 0.26, seed });
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.4 + Math.random() * 1.4;
      const life = 1.0 + Math.random() * 1.0;
      fx.push({
        kind: 'smoke', x: x + Math.cos(a) * 0.45, y: y + Math.sin(a) * 0.45,
        z: 0.3 + Math.random() * 1.1,
        vx: Math.cos(a) * sp * 0.45, vy: Math.sin(a) * sp * 0.45,
        vz: 1.0 + Math.random() * 1.2, gravity: -0.7,
        life, max: life,
        size: 12 + Math.random() * 14, seed: Math.random() * Math.PI * 2
      });
    }
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 2.4 + Math.random() * 5.6;
      const life = 0.32 + Math.random() * 0.55;
      fx.push({
        kind: 'spark', x, y, z: 0.2 + Math.random() * 0.7,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        vz: 2.4 + Math.random() * 5.4, gravity: 8,
        life, max: life,
        size: 1.1 + Math.random() * 1.2
      });
    }
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.2 + Math.random() * 3.6;
      const life = 0.55 + Math.random() * 0.5;
      fx.push({
        kind: 'debris', x, y, z: 0.25 + Math.random() * 0.4,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        vz: 2.2 + Math.random() * 4.4, gravity: 9,
        life, max: life,
        size: 2 + Math.random() * 3.2, angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 24
      });
    }
    if (fx.length > 280) fx.splice(0, fx.length - 280);
  }

  // 点击一次：启动 4 枚连射，第一枚立即发射，其余按间隔依次补射
  launchMissile(world) {
    if (!world || this.missileCooldown > 0 || this.hp <= 0) return false;
    if (!this.fireMissile(world)) return false;
    this.missileSalvo = 3;
    this.missileSalvoTimer = 0.25;
    this.missileCooldown = 2.5;
    return true;
  }

  // 发射单枚导弹：自动锁定最近的建筑或丧尸
  fireMissile(world) {
    if (!world || this.hp <= 0) return false;
    const zombies = (world.zombies || []).filter(z => z.isAlive);
    const buildings = (world.buildings || []).filter(b => b.hp > 0 && typeof b.takeDamage === 'function' && !(world.inCamp && world.inCamp(b.x, b.y, -3.5)));
    const candidates = zombies.map(target => ({ target, kind: 'zombie' })).concat(buildings.map(target => ({ target, kind: 'building' })));
    candidates.sort((a, b) => Math.hypot(a.target.x - this.x, a.target.y - this.y) - Math.hypot(b.target.x - this.x, b.target.y - this.y));
    const chosen = candidates[0];
    if (!chosen) return false;
    const model = this.getModel();
    const bob = (this.bodyBob || 0) * 0.004;
    const launch = along => {
      const [u, v, z] = launcherPoint(model, this.missileTube, along);
      return toWorld(this, u, v, z + bob);
    };
    const start = launch(0.52);
    this.weaponEffects.push({ kind: 'launchFlash', x: start.x, y: start.y, z: start.z, life: 0.2, max: 0.2 });
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const life = 0.7 + Math.random() * 0.5;
      this.weaponEffects.push({
        kind: 'smoke', x: start.x, y: start.y, z: start.z,
        vx: Math.cos(a) * 0.5 * Math.random(), vy: Math.sin(a) * 0.5 * Math.random(),
        vz: 0.5 + Math.random() * 0.5, gravity: -0.4,
        life, max: life,
        size: 6 + Math.random() * 7, seed: Math.random() * Math.PI * 2
      });
    }
    this.missiles.push({ tx: chosen.target.x, ty: chosen.target.y, target: chosen.target, kind: chosen.kind,
      age: 0, duration: 2, tube: this.missileTube, start, control: launch(3.52) });
    this.missileTube = (this.missileTube + 1) % 4;
    return true;
  }

  gunMuzzle(side) {
    const [u, v, z] = gunPoint(this.getModel(), side, (this.gunAim ?? this.rotation) - this.rotation, 0.42, 0, 0.045);
    return toWorld(this, u, v, z + (this.bodyBob || 0) * 0.004);
  }

  renderWeaponMounts(r, { depthU, depthV, depthZ }, foreground) {
    const { ctx } = r;
    const model = this.getModel();
    const { geom: G } = model;
    const bob = (this.bodyBob || 0) * 0.004;
    const point = (u, v, z) => r.localPoint(this.x, this.y, this.rotation, u, v, z + bob);
    const box = (u, v, z, du, dv, h, color) => {
      const p = toWorld(this, u, v, z + bob, 1);
      r.obox(p.x, p.y, p.z, du, dv, h, this.rotation, color,
        { outline: '#292824', outlineWidth: 0.8, shadowAO: false });
    };
    const poly = (points, fill) => {
      ctx.beginPath();
      points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
      ctx.strokeStyle = '#2A2B27'; ctx.lineWidth = Math.max(0.55, r.camZoom * 0.75); ctx.stroke();
    };
    const tube = (socket, profile, colors) => {
      const facets = 6;
      const rings = profile.map(([along, radius]) => Array.from({ length: facets }, (_, i) => {
        const angle = i * 2 * Math.PI / facets;
        return point(...socket(along, radius * Math.cos(angle), radius * Math.sin(angle)));
      }));
      const rear = rings[0].slice().reverse();
      const front = rings[rings.length - 1];
      if (projectedWinding(rear) > 1e-8) poly(rear, colors[0]);
      for (let n = 0; n < rings.length - 1; n++) {
        for (let i = 0; i < facets; i++) {
          const j = (i + 1) % facets;
          const face = [rings[n][i], rings[n][j], rings[n + 1][j], rings[n + 1][i]];
          if (projectedWinding(face) > 1e-8) poly(face, colors[(n + i) % colors.length]);
        }
      }
      if (projectedWinding(front) > 1e-8) poly(front, '#282A26');
    };
    ctx.save();
    if ((depthU < 0) === foreground) {
      const mountZ = 0.67 + G.tailH;
      box(G.launchU - 0.09, 0, mountZ - 0.06, 0.49, 0.48, G.launchZ - mountZ - 0.055, '#454746');
      box(G.launchU - 0.06, 0, G.launchZ - 0.18, 0.54, G.launchV * 2 + 0.26, 0.11, model.palette.bucket);
      const depth = index => {
        const [u, v, z] = launcherPoint(model, index, 0);
        return u * depthU + v * depthV + z * depthZ;
      };
      for (const index of [0, 1, 2, 3].sort((first, second) => depth(first) - depth(second))) {
        tube((along, across, up) => launcherPoint(model, index, along, across, up),
          [[-0.40, 0.10], [0.17, 0.10], [0.36, 0.069], [0.52, 0]], ['#6F7066', '#8C8C7E', '#50534C']);
      }
    }
    const tilt = (this.gunAim ?? this.rotation) - this.rotation;
    const side = Number((depthV >= 0) === foreground);
    const v = side ? G.gunV : -G.gunV;
    box(G.gunU, v * 0.91, G.gunZ - 0.14, 0.25, 0.20, 0.17, model.palette.bucket);
    tube((along, across, up) => gunPoint(model, side, tilt, along, across, up + 0.045),
      [[-0.16, 0.067], [0.17, 0.066], [0.21, 0.039], [0.42, 0.031]], ['#383A36', '#50514B', '#676961']);
    ctx.restore();
  }
  renderWeapons(r) {
    const ctx = r.ctx;
    ctx.save();
    this.renderWeaponEffects(r);
    for (const m of this.missiles) {
      const t = Math.min(1, m.age / m.duration);
      const start = r.worldToScreen(m.start.x, m.start.y, m.start.z);
      const control = r.worldToScreen(m.control.x, m.control.y, m.control.z);
      const end = r.worldToScreen(m.tx, m.ty, 0.2);
      const apex = r.worldToScreen(m.tx, m.ty, 10);
      const project = progress => {
        const u = 1 - progress;
        return { x: u * u * u * start.x + 3 * u * u * progress * control.x + 3 * u * progress * progress * apex.x + progress * progress * progress * end.x,
          y: u * u * u * start.y + 3 * u * u * progress * control.y + 3 * u * progress * progress * apex.y + progress * progress * progress * end.y };
      };
      const p = project(t);
      const q = t === 0 ? control : project(Math.min(1, t + 0.001));
      const angle = Math.atan2(q.y - p.y, q.x - p.x);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(angle); ctx.scale(r.camZoom, r.camZoom);
      ctx.translate(-22, 0);
      const shape = (coords, color) => {
        ctx.beginPath(); coords.forEach((v, i) => i ? ctx.lineTo(v[0], v[1]) : ctx.moveTo(v[0], v[1]));
        ctx.closePath(); ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = '#343b35'; ctx.lineWidth = 1; ctx.stroke();
      };
      shape([[-19,-3],[-31,-7],[-26,0],[-31,7],[-19,3]], '#ff9d32');
      shape([[-13,-4],[-20,-11],[-21,-3],[-19,0]], '#59645a');
      shape([[-13,4],[-20,11],[-21,3],[-19,0]], '#465249');
      shape([[-19,-5],[7,-5],[15,-3],[22,0],[15,3],[7,5],[-19,5]], '#b7bda9');
      shape([[-19,-5],[7,-5],[15,-3],[22,0],[7,-1],[-19,-1]], '#e5e5d4');
      shape([[-13,-5],[-10,-5],[-10,5],[-13,5]], '#b58a40');
      shape([[10,-4],[16,-3],[22,0],[16,3],[10,4],[13,0]], '#68746a');
      ctx.restore();
    }
    ctx.restore();
  }

  // 车载武器特效：焦痕 / 烟柱 / 冲击波 / 火球 / 闪光 / 火星 / 碎块 / 曳光
  // 说明：全部用绝对坐标绘制，不改变画布变换，外部依赖 translate 位置计算命中点
  renderWeaponEffects(r) {
    const ctx = r.ctx;
    const list = this.weaponEffects;
    if (!list || !list.length) return;
    const z = r.camZoom || 1;
    const o0 = r.worldToScreen(0, 0, 0);
    const o1 = r.worldToScreen(1, 0, 0);
    const ux = Math.max(6, Math.hypot(o1.x - o0.x, o1.y - o0.y)); // 1 世界单位对应的屏幕长度
    const radial = (cx, cy, r0, r1, stops) => {
      let g = null;
      try { g = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1); } catch (err) { g = null; }
      if (!g || typeof g.addColorStop !== 'function') return null;
      for (let i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
      return g;
    };
    const layer = { scorch: 0, trail: 1, smoke: 1, shockwave: 2, blast: 3, launchFlash: 4, flash: 5, spark: 6, debris: 7, tracer: 8 };
    for (let pass = 0; pass <= 8; pass++) {
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        const l = layer[e.kind];
        if ((l == null ? 6 : l) !== pass) continue;

        if (e.kind === 'tracer') {
          const p = r.worldToScreen(e.x, e.y, e.z);
          const q = r.worldToScreen(e.tx, e.ty, 0.8);
          ctx.strokeStyle = '#ffe88b';
          ctx.lineWidth = 2 * z;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
          continue;
        }

        if (e.kind === 'scorch') {
          const p = r.worldToScreen(e.x, e.y, 0.012);
          const fade = Math.min(1, e.life / 2.2);
          const R = ux * (2.1 + (e.seed || 0) * 0.22);
          ctx.save();
          ctx.fillStyle = 'rgba(26,18,12,' + (0.3 * fade) + ')';
          ctx.beginPath(); ctx.ellipse(p.x, p.y, R, R * 0.5, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(18,12,8,' + (0.2 * fade) + ')';
          ctx.beginPath(); ctx.ellipse(p.x, p.y, R * 0.55, R * 0.28, 0, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
          continue;
        }

        if (e.kind === 'trail' || e.kind === 'smoke') {
          const p = r.worldToScreen(e.x, e.y, e.z == null ? 0.2 : e.z);
          const t = Math.min(1, 1 - e.life / e.max);
          const smoke = e.kind === 'smoke';
          const alpha = smoke ? 0.5 * Math.pow(Math.max(0, 1 - t), 0.8) : (1 - t) * 0.26;
          const R = (e.size || 8) * z * (smoke ? (0.8 + 1.7 * t) : 1);
          if (R < 0.5) continue;
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = smoke ? 'rgba(58,50,42,1)' : 'rgba(208,199,184,1)';
          ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); ctx.fill();
          if (smoke) {
            ctx.globalAlpha = alpha * 0.6;
            ctx.fillStyle = 'rgba(38,32,27,1)';
            ctx.beginPath(); ctx.arc(p.x - R * 0.24, p.y - R * 0.26, R * 0.72, 0, Math.PI * 2); ctx.fill();
            ctx.globalAlpha = alpha * 0.35;
            ctx.fillStyle = 'rgba(124,110,95,1)';
            ctx.beginPath(); ctx.arc(p.x + R * 0.3, p.y + R * 0.12, R * 0.58, 0, Math.PI * 2); ctx.fill();
          }
          ctx.restore();
          continue;
        }

        if (e.kind === 'shockwave') {
          const p = r.worldToScreen(e.x, e.y, 0.02);
          const t = Math.min(1, 1 - e.life / e.max);
          const R = ux * (0.6 + 3.1 * Math.pow(t, 0.6));
          const a = Math.max(0, 1 - t);
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = a * 0.85;
          ctx.strokeStyle = 'rgba(255,186,104,1)';
          ctx.lineWidth = Math.max(1.2, a * 6 * z);
          ctx.beginPath(); ctx.ellipse(p.x, p.y, R, R * 0.5, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.globalAlpha = a * 0.5;
          ctx.strokeStyle = 'rgba(255,248,222,1)';
          ctx.lineWidth = Math.max(1, a * 2.2 * z);
          ctx.beginPath(); ctx.ellipse(p.x, p.y, R * 0.7, R * 0.35, 0, 0, Math.PI * 2); ctx.stroke();
          ctx.restore();
          continue;
        }

        if (e.kind === 'blast') {
          const p = r.worldToScreen(e.x, e.y, 0.35);
          const t = Math.min(1, 1 - e.life / e.max);
          const ease = 1 - Math.pow(1 - t, 2.6);
          const alpha = Math.pow(Math.max(0, 1 - t), 1.3);
          const R = ux * (0.95 + 2.35 * ease);
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const g = radial(p.x, p.y - R * 0.22, R * 0.05, R * 1.3, [
            [0, 'rgba(255,253,242,' + (0.95 * alpha) + ')'],
            [0.26, 'rgba(255,224,132,' + (0.82 * alpha) + ')'],
            [0.55, 'rgba(255,138,36,' + (0.58 * alpha) + ')'],
            [1, 'rgba(190,42,8,0)']
          ]);
          if (g) {
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(p.x, p.y - R * 0.22, R * 1.3, 0, Math.PI * 2); ctx.fill();
          } else {
            ctx.globalAlpha = alpha * 0.5;
            ctx.fillStyle = '#ff8a24';
            ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); ctx.fill();
          }
          // 翻卷的火球团
          for (let n = 0; n < 3; n++) {
            const rr = R * (0.58 - n * 0.11);
            if (rr < 1) continue;
            const a2 = (e.seed || 0) + n * 2.1;
            const ox = Math.cos(a2) * R * 0.26;
            const oy = Math.sin(a2) * R * 0.18 - R * 0.1;
            const g2 = radial(p.x + ox, p.y + oy, 0, rr, [
              [0, 'rgba(255,255,250,' + (0.85 * alpha) + ')'],
              [0.45, 'rgba(255,206,110,' + (0.7 * alpha) + ')'],
              [1, 'rgba(255,96,24,0)']
            ]);
            if (g2) {
              ctx.fillStyle = g2;
              ctx.beginPath(); ctx.arc(p.x + ox, p.y + oy, rr, 0, Math.PI * 2); ctx.fill();
            }
          }
          // 向上抽升的焰舌
          const plume = R * (0.9 + 0.5 * t);
          const g3 = radial(p.x, p.y - plume * 0.7, 0, plume, [
            [0, 'rgba(255,236,168,' + (0.55 * alpha) + ')'],
            [0.5, 'rgba(255,150,50,' + (0.35 * alpha) + ')'],
            [1, 'rgba(255,80,20,0)']
          ]);
          if (g3) {
            ctx.fillStyle = g3;
            ctx.beginPath(); ctx.ellipse(p.x, p.y - plume * 0.7, plume * 0.62, plume, 0, 0, Math.PI * 2); ctx.fill();
          }
          ctx.restore();
          continue;
        }

        if (e.kind === 'launchFlash') {
          const p = r.worldToScreen(e.x, e.y, e.z == null ? 0.5 : e.z);
          const t = Math.min(1, 1 - e.life / e.max);
          const a = Math.max(0, 1 - t);
          const R = ux * (0.55 + 0.6 * t);
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const g = radial(p.x, p.y, 0, R, [
            [0, 'rgba(255,255,240,' + (0.95 * a) + ')'],
            [0.4, 'rgba(255,226,140,' + (0.7 * a) + ')'],
            [1, 'rgba(255,150,50,0)']
          ]);
          if (g) {
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); ctx.fill();
          }
          ctx.globalAlpha = a * 0.85;
          ctx.fillStyle = 'rgba(255,238,176,1)';
          ctx.beginPath();
          ctx.moveTo(p.x - R * 1.7, p.y);
          ctx.lineTo(p.x, p.y - R * 0.3);
          ctx.lineTo(p.x + R * 1.7, p.y);
          ctx.lineTo(p.x, p.y + R * 0.3);
          ctx.closePath(); ctx.fill();
          ctx.restore();
          continue;
        }

        if (e.kind === 'flash') {
          const p = r.worldToScreen(e.x, e.y, 0.55);
          const t = Math.min(1, 1 - e.life / e.max);
          const a = Math.pow(Math.max(0, 1 - t), 1.7);
          const R = ux * (2.2 + 2.6 * t);
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const g = radial(p.x, p.y, 0, R, [
            [0, 'rgba(255,255,248,' + (0.9 * a) + ')'],
            [0.35, 'rgba(255,232,170,' + (0.55 * a) + ')'],
            [1, 'rgba(255,160,60,0)']
          ]);
          if (g) {
            ctx.fillStyle = g;
            ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); ctx.fill();
          } else {
            ctx.globalAlpha = a * 0.4;
            ctx.fillStyle = '#ffe9b0';
            ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); ctx.fill();
          }
          ctx.globalAlpha = a * 0.55;
          ctx.strokeStyle = 'rgba(255,246,214,1)';
          ctx.lineWidth = Math.max(1.5, 3 * z);
          ctx.beginPath(); ctx.moveTo(p.x - R * 1.9, p.y); ctx.lineTo(p.x + R * 1.9, p.y); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(p.x, p.y - R * 0.7); ctx.lineTo(p.x, p.y + R * 0.7); ctx.stroke();
          ctx.restore();
          continue;
        }

        if (e.kind === 'spark') {
          const p = r.worldToScreen(e.x, e.y, e.z == null ? 0.3 : e.z);
          const t = Math.min(1, 1 - e.life / e.max);
          const a = Math.max(0, 1 - t);
          const sz = Math.max(1, (e.size || 1) * z);
          const vx = e.vx || 0, vy = e.vy || 0;
          const vs = Math.hypot(vx, vy) || 1;
          const sdx = (vx - vy) * ux, sdy = (vx + vy) * ux * 0.5;
          const sl = Math.hypot(sdx, sdy) || 1;
          const len = sz * (5 + 7 * a);
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = a;
          ctx.strokeStyle = t < 0.45 ? 'rgba(255,252,224,1)' : 'rgba(255,168,64,1)';
          ctx.lineWidth = Math.max(1, sz * 0.9);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - (sdx / sl) * len, p.y - (sdy / sl) * len);
          ctx.stroke();
          ctx.restore();
          continue;
        }

        if (e.kind === 'debris') {
          const p = r.worldToScreen(e.x, e.y, e.z == null ? 0.2 : e.z);
          const t = Math.min(1, 1 - e.life / e.max);
          const s = Math.max(1.4, (e.size || 2) * z * 1.5);
          const ang = e.angle || 0;
          const ca = Math.cos(ang), sa = Math.sin(ang);
          const pts = [[-1, -0.6], [0.9, -0.2], [0.2, 0.8]];
          ctx.save();
          ctx.globalAlpha = Math.max(0.15, 1 - t * 0.6);
          ctx.fillStyle = '#332a23';
          ctx.beginPath();
          for (let n = 0; n < pts.length; n++) {
            const px = p.x + (pts[n][0] * ca - pts[n][1] * sa) * s;
            const py = p.y + (pts[n][0] * sa + pts[n][1] * ca) * s;
            if (n) ctx.lineTo(px, py); else ctx.moveTo(px, py);
          }
          ctx.closePath(); ctx.fill();
          ctx.globalAlpha = Math.max(0, 1 - t);
          ctx.fillStyle = 'rgba(255,146,52,1)';
          ctx.fillRect(p.x - s * 0.35, p.y - s * 0.35, s * 0.55, s * 0.5);
          ctx.restore();
        }
      }
    }
  }

  // 地面履带痕迹（60 秒内逐渐淡出，可反复叠加）
  drawTrackMarks(r) {
    const marks = this.trackMarks;
    if (!marks || !marks.length || !r.localPoint) return;
    const ctx = r.ctx;
    const cw = r.width || 0, ch = r.height || 0;
    const model = this.getModel();
    const { geom: G } = model;
    const scale = vehicleScale(model);
    ctx.save();
    for (let i = 0; i < marks.length; i++) {
      const mk = marks[i];
      const k = 1 - mk.t / 60;
      if (k <= 0) continue;
      const c = r.localPoint(mk.x, mk.y, mk.a, 0, 0, 0.012);
      if (cw && (c.x < -120 || c.x > cw + 120 || c.y < -120 || c.y > ch + 120)) continue;
      const a = Math.max(0.05, k * 0.42);
      const spacing = mk.v ?? G.trackV * scale;
      const half = (mk.width ?? G.trackW * scale) / 2;
      for (const sv of [-spacing, spacing]) {
        const p1 = r.localPoint(mk.x, mk.y, mk.a, -0.72, sv - half, 0.012);
        const p2 = r.localPoint(mk.x, mk.y, mk.a, 0.72, sv - half, 0.012);
        const p3 = r.localPoint(mk.x, mk.y, mk.a, 0.72, sv + half, 0.012);
        const p4 = r.localPoint(mk.x, mk.y, mk.a, -0.72, sv + half, 0.012);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
        ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y);
        ctx.closePath();
        ctx.fillStyle = 'rgba(52,38,24,' + a + ')';
        ctx.fill();
        // 新鲜的痕迹上带履带齿纹，旧痕迹只剩压实的带面
        if (mk.t < 12) {
          ctx.strokeStyle = 'rgba(30,22,14,' + (a * 0.7) + ')';
          ctx.lineWidth = Math.max(0.6, 1.1 * (r.camZoom || 1));
          for (let u = -0.6; u <= 0.61; u += 0.3) {
            const q1 = r.localPoint(mk.x, mk.y, mk.a, u, sv - half, 0.013);
            const q2 = r.localPoint(mk.x, mk.y, mk.a, u, sv + half, 0.013);
            ctx.beginPath();
            ctx.moveTo(q1.x, q1.y);
            ctx.lineTo(q2.x, q2.y);
            ctx.stroke();
          }
        }
      }
    }
    ctx.restore();
  }

  // 履带碾过丧尸：车体矩形范围内的丧尸持续掉血，直接被压碎
  crushZombies(world, dt) {
    if (!world || !world.zombies) return;
    const fx = Math.cos(this.rotation), fy = Math.sin(this.rotation);
    for (const z of world.zombies) {
      if (!z.isAlive) continue;
      const dx = z.x - this.x, dy = z.y - this.y;
      const along = dx * fx + dy * fy;          // 车头方向
      const side = -dx * fy + dy * fx;          // 车宽方向
      const halfLen = 1.55 + z.size * 0.5;
      const halfWide = 1.0 + z.size * 0.45;
      if (Math.abs(along) > halfLen || Math.abs(side) > halfWide) continue;

      // 车速越快碾得越狠：以基础车速为 1 倍基准，改装提速才会加伤
      const baseSpeed = CONFIG.EXCAVATOR.SPEED || 4;
      const speedK = Math.max(0, Math.min(1.6, this.speed / baseSpeed));
      const killed = z.takeDamage((300 + speedK * 160) * dt);
      this.crushHits++;
      // 被履带直接甩飞出去，视觉上更有“碾过去”的冲击感
      const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
      z.x += (dx / d) * dt * 3.6;
      z.y += (dy / d) * dt * 3.6;
      if (killed) this.crushKills.push(z);
    }
  }

  handleCollision(world) {
    // 建筑：按真实占地矩形（支持旋转）判定，只有真压到楼体才会被顶住。
    // 原来用“最大边长的圆形半径”会把长条建筑周围的空地也变成隐形墙，
    // 开过去经常莫名其妙被挡住；改成矩形后贴着墙走也顺滑很多。
    const nearby = world.getBuildingsInRange(this.x, this.y, 2.2);
    for (const b of nearby) {
      if (!b || (b.isSolid && !b.isSolid())) continue;
      const R = 1.0;
      let px, py;
      if (b.sx && b.sy) {
        const rot = -(b.rotation || 0);
        const dx = this.x - b.x, dy = this.y - b.y;
        const cs = Math.cos(rot), sn = Math.sin(rot);
        const lx = dx * cs - dy * sn;
        const ly = dx * sn + dy * cs;
        const ox = b.sx / 2 + R - Math.abs(lx);
        const oy = b.sy / 2 + R - Math.abs(ly);
        if (ox <= 0 || oy <= 0) continue;
        let lpx = 0, lpy = 0;
        if (ox < oy) lpx = lx >= 0 ? ox : -ox;
        else lpy = ly >= 0 ? oy : -oy;
        const wc = Math.cos(b.rotation || 0), ws = Math.sin(b.rotation || 0);
        px = lpx * wc - lpy * ws;
        py = lpx * ws + lpy * wc;
      } else {
        const dx = this.x - b.x, dy = this.y - b.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const minDist = (b.size || 2) / 2 + R;
        if (dist >= minDist) continue;
        const k = (minDist - dist) / (dist || 1);
        px = (dist ? dx : -Math.cos(this.rotation)) * k;
        py = (dist ? dy : -Math.sin(this.rotation)) * k;
      }
      this.x += px;
      this.y += py;
      this.ramBuilding(world, b, px, py);
    }
    // 地表物件 / 树木：轻小的直接碾过去，只有大型物件有实体阻挡
    if (world.resolvePropCollision) world.resolvePropCollision(this, 1.0);
    // 建筑倒塌后的废墟残堆同样有碰撞体：不能直接开穿
    if (world.resolveRubbleCollision) world.resolveRubbleCollision(this, 1.0);
    // 营地栅栏：只有左下角的大门能过
    if (world.resolveFence) world.resolveFence(this, 1.05);
  }

  // 顶撞建筑：朝楼体方向持续给油才算撞击；给足碎屑、震屏和伤害反馈，
  // 撞塌整栋楼的瞬间由 removeBuilding 触发大爆炸。
  ramBuilding(world, b, px, py) {
    if (this.ramCd > 0 || !this.moving || this.fuel <= 0) return;
    const len = Math.hypot(px, py) || 1;
    const nx = -px / len, ny = -py / len;        // 车 → 楼体方向
    const fx = Math.cos(this.rotation), fy = Math.sin(this.rotation);
    if (fx * nx + fy * ny < 0.35) return;        // 侧向擦过不算撞击
    if (world.inCamp && world.inCamp(b.x, b.y, -3.5)) return;
    this.ramCd = 0.36;
    const dmg = Math.round(12 + this.speed * 2.5);
    const destroyed = b.takeDamage(dmg);
    this.ramHits.push({
      x: b.x, y: b.y,
      size: b.size || Math.max(b.sx || 2, b.sy || 2),
      destroyed: !!destroyed, dmg
    });
    if (destroyed && world.removeBuilding) world.removeBuilding(b);
  }

  tryDig() { return this.startTool('dig'); }

  tryAttack() { return this.startTool('attack'); }

  startTool(kind) {
    const preset = ACTIONS[kind];
    if (!preset || this.toolAction || this.hp <= 0 || this[kind + 'Cooldown'] > 0 || (kind === 'dig' && this.fuel < 2)) return false;
    this.toolAction = { kind, elapsed: 0, contacted: false };
    this.isDigging = kind === 'dig';
    this.isAttacking = kind === 'attack';
    this[kind + 'Timer'] = preset.duration;
    this[kind + 'Cooldown'] = preset.cooldown;
    if (this.isDigging) this.fuel -= 2;
    return true;
  }

  updateTool(dt, world) {
    const action = this.toolAction;
    if (!action) return null;
    const { kind } = action;
    const preset = ACTIONS[kind];
    action.elapsed = Math.min(preset.duration, action.elapsed + dt);
    this[kind + 'Timer'] = preset.duration - action.elapsed;
    let result = null;
    if (world && this.hp > 0 && !action.contacted && action.elapsed >= preset.duration * preset.contact - 1e-9) {
      action.contacted = true;
      const x = this.x + Math.cos(this.rotation) * CONFIG.EXCAVATOR.DIG_RANGE;
      const y = this.y + Math.sin(this.rotation) * CONFIG.EXCAVATOR.DIG_RANGE;
      result = { kind, x, y, ...(kind === 'dig' ? this.resolveDig(world, x, y) : this.resolveAttack(world, x, y)) };
    }
    if (this[kind + 'Timer'] <= 1e-9 || this.hp <= 0) {
      this.toolAction = null;
      this.isDigging = this.isAttacking = false;
      this[kind + 'Timer'] = 0;
    }
    return result;
  }

  resolveDig(world, targetX, targetY) {
    this.dirt = Math.min(1, this.dirt + 0.25);

    const building = world.findBuildingAt(targetX, targetY);
    // 营地内建筑不可被挖掘机破坏：跳过楼体，继续挖地面
    const buildingInCamp = !!(building && world.inCamp && world.inCamp(building.x, building.y, -3.5));
    if (building && !buildingInCamp) {
      const destroyed = building.takeDamage(50);
      if (destroyed) {
        world.removeBuilding(building);
        this.addCarriedResource('material', Math.floor(building.size * 3));
        return { success: true, action: 'demolish', target: building };
      }
      return { success: true, action: 'hitting_building', target: building };
    }

    // 地表物件 / 树木：挖掘可直接破坏，摧毁后不可逆并掉落生存资源
    if (world.findDestructibleAt) {
      const prop = world.findDestructibleAt(targetX, targetY, 0.9);
      if (prop) {
        const res = world.damageDestructible(prop, 50);
        if (res && res.destroyed) {
          return { success: true, action: 'prop_destroyed', target: prop, loot: res.loot, x: prop.x, y: prop.y };
        }
        return { success: true, action: 'hitting_prop', target: prop, x: prop.x, y: prop.y };
      }
    }

    const tile = world.getTileAt(targetX, targetY);
    if (tile && tile.type === 'sand' && tile.buriedResource) {
      const resource = tile.buriedResource;
      tile.buriedResource = null;
      tile.exposedResource = resource;
      tile.type = 'dug';
      world.spawnResourceDrop(targetX, targetY, resource.type, resource.amount);
      return { success: true, action: 'dig_up_resource', resource, x: targetX, y: targetY };
    }
    if (tile && tile.type === 'sand') {
      tile.type = 'dug';
      tile.digDepth = (tile.digDepth || 0) + 1;
      if (Math.random() < 0.15) {
        const types = ['water', 'food', 'noodle', 'material'];
        const type = types[Math.floor(Math.random() * types.length)];
        world.spawnResourceDrop(targetX, targetY, type, 1 + Math.floor(Math.random() * 3));
        return { success: true, action: 'lucky_dig', resourceType: type, x: targetX, y: targetY };
      }
      return { success: true, action: 'dig_sand', x: targetX, y: targetY };
    }
    return { success: true, action: 'dig_empty' };
  }

  resolveAttack(world, targetX, targetY) {
    const zombies = world.getZombiesInCone(this.x, this.y,
      CONFIG.EXCAVATOR.DIG_RANGE + 1, this.rotation, Math.PI / 3).filter(z => z.isAlive);
    const killed = [];
    for (const z of zombies) {
      if (z.takeDamage(this.attackDamage)) killed.push(z);
    }
    // 铲斗横扫同样能砸坏地表物件
    let propHits = 0;
    const propDestroyed = [];
    if (world.destructiblesInCone && world.damageDestructible) {
      const props = world.destructiblesInCone(this.x, this.y,
        CONFIG.EXCAVATOR.DIG_RANGE + 1, this.rotation, Math.PI / 3);
      for (const p of props) {
        const res = world.damageDestructible(p, this.attackDamage);
        if (res) propHits++;
        if (res && res.destroyed) propDestroyed.push(p);
      }
    }
    return {
      success: true, killed, hitCount: zombies.length,
      x: targetX, y: targetY, propHits, propDestroyed
    };
  }

  pickupResource(drop) {
    if (this.totalCarried >= CONFIG.EXCAVATOR.CARRY_CAPACITY) return false;
    const canTake = Math.min(drop.amount, CONFIG.EXCAVATOR.CARRY_CAPACITY - this.totalCarried);
    this.carriedResources[drop.type] = (this.carriedResources[drop.type] || 0) + canTake;
    this.totalCarried += canTake;
    drop.amount -= canTake;
    return canTake > 0;
  }

  addCarriedResource(type, amount) {
    const canTake = Math.min(amount, CONFIG.EXCAVATOR.CARRY_CAPACITY - this.totalCarried);
    this.carriedResources[type] = (this.carriedResources[type] || 0) + canTake;
    this.totalCarried += canTake;
    return canTake;
  }

  unloadAll() {
    const cargo = { ...this.carriedResources };
    this.carriedResources = {};
    this.totalCarried = 0;
    this.dirt = 0;
    return cargo;
  }

  refuel(amount) { this.fuel = Math.min(this.maxFuel, this.fuel + amount); }
  repair(amount) { this.hp = Math.min(this.maxHp, this.hp + amount); }

  takeDamage(amount) {
    this.hp -= amount;
    if (this.hp <= 0) { this.hp = 0; return true; }
    return false;
  }

  render(r) {
    this.renderSmoke(r);
    const ctx = r.ctx;
    const scale = vehicleScale(this.getModel());
    const anchor = r.worldToScreen(this.x, this.y, 0);
    ctx.save();
    ctx.translate(anchor.x, anchor.y);
    ctx.scale(scale, scale);
    ctx.translate(-anchor.x, -anchor.y);
    r.shadow(this.x, this.y, 1.39, 0.86, 0.45);
    drawExcavator(r, this);
    ctx.restore();
  }

  renderSmoke(r) {
    const { ctx } = r;
    for (const smoke of this.smoke) {
      const center = r.worldToScreen(smoke.x, smoke.y, smoke.z);
      const radius = Math.max(2.5, 32 * r.camZoom * smoke.r);
      const alpha = Math.pow(1 - smoke.age / smoke.life, 1.4) * 0.70 * smoke.dark;
      const fill = ctx.createRadialGradient(center.x, center.y, 0, center.x, center.y, radius);
      fill.addColorStop(0, 'rgba(52,48,44,' + alpha + ')');
      fill.addColorStop(1, 'rgba(96,90,82,0)');
      ctx.fillStyle = fill;
      ctx.beginPath(); ctx.arc(center.x, center.y, radius, 0, Math.PI * 2); ctx.fill();
    }
  }
  // 车顶作业灯的照明光晕。
  // 必须在 renderer.applyLighting()（夜色/沙暴压暗）之后绘制，用加法混合把
  // 机身和周围地面重新提亮，否则夜里/恶劣天气整台车会被压成黑影。
  // 灯下区域会先由渲染管线贴回“压暗前”的清晰画面（litAreas），这里只补暖色。
  renderWorkLight(r) {
    const nk = r.darkK || 0;
    if (nk < 0.18) return;

    const ctx = r.ctx;
    const zoom = r.camZoom;
    const W = r.width, H = r.height;
    const ground = r.worldToScreen(this.x, this.y, 0);
    if (ground.x < -240 || ground.x > W + 240 || ground.y < -240 || ground.y > H + 240) return;

    // 油量低时灯光变弱并轻微闪烁；没油也保留一半亮度，保证夜里始终看得见车
    const low = this.fuel > 0 ? Math.max(0.45, Math.min(1, this.fuel / this.maxFuel * 1.6)) : 0.5;
    const flick = 0.95 + Math.sin(r.time * 9.1) * 0.03 + Math.sin(r.time * 3.3) * 0.03;
    const k = nk * low * flick;
    if (k <= 0.01) return;
    const G = this.getModel().geom;
    const lamp = toWorld(this, G.cabU + G.cabW * 0.32, G.cabV, G.cabZ1 + 0.08 + this.bodyBob * 0.004);
    const top = r.worldToScreen(lamp.x, lamp.y, lamp.z);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 地面光斑（照亮挖掘机周围）
    const R = 3.2 * 48 * zoom;
    const g = ctx.createRadialGradient(ground.x, ground.y, 0, ground.x, ground.y, R);
    g.addColorStop(0, 'rgba(255,214,120,' + (0.30 * k) + ')');
    g.addColorStop(0.4, 'rgba(255,198,88,' + (0.16 * k) + ')');
    g.addColorStop(0.75, 'rgba(255,180,64,' + (0.05 * k) + ')');
    g.addColorStop(1, 'rgba(255,172,52,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(ground.x, ground.y, R, R * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();

    // 机身光晕（让车体从夜色里浮出来，但别把细节糊掉）
    const Rb = 1.5 * 48 * zoom;
    const cy = ground.y - 18 * zoom;
    const gb = ctx.createRadialGradient(ground.x, cy, 0, ground.x, cy, Rb);
    gb.addColorStop(0, 'rgba(255,222,140,' + (0.10 * k) + ')');
    gb.addColorStop(0.6, 'rgba(255,200,100,' + (0.045 * k) + ')');
    gb.addColorStop(1, 'rgba(255,190,80,0)');
    ctx.fillStyle = gb;
    ctx.beginPath();
    ctx.arc(ground.x, cy, Rb, 0, Math.PI * 2);
    ctx.fill();

    // 灯头光团
    const Rh = 1.05 * 48 * zoom;
    const gh = ctx.createRadialGradient(top.x, top.y, 0, top.x, top.y, Rh);
    gh.addColorStop(0, 'rgba(255,250,214,' + (0.72 * k) + ')');
    gh.addColorStop(0.3, 'rgba(255,226,132,' + (0.30 * k) + ')');
    gh.addColorStop(1, 'rgba(255,208,96,0)');
    ctx.fillStyle = gh;
    ctx.beginPath();
    ctx.arc(top.x, top.y, Rh, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // 灯光覆盖范围（屏幕坐标椭圆，供渲染管线给压暗幕布“透光”）
  // 范围略大于光斑本身、边缘长距离渐隐，这样灯下清晰区和夜色衔接自然。
  litAreas(r) {
    const nk = r.darkK || 0;
    if (nk < 0.18) return null;
    const zoom = r.camZoom;
    const W = r.width, H = r.height;
    const ground = r.worldToScreen(this.x, this.y, 0);
    if (ground.x < -320 || ground.x > W + 320 || ground.y < -340 || ground.y > H + 300) return null;
    const R = 3.2 * 48 * zoom;
    // 油量低时灯光变弱；没油也保留一半，和 renderWorkLight 的亮度保持一致
    const low = this.fuel > 0 ? Math.max(0.45, Math.min(1, this.fuel / this.maxFuel * 1.6)) : 0.5;
    return [{
      x: ground.x,
      y: ground.y - 34 * zoom,
      rx: R * 1.30,
      ry: R * 1.08,
      k: Math.max(0, Math.min(1, nk * (0.55 + low * 0.45)))
    }];
  }


}

module.exports = { Excavator };
