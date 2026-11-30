// 挖掘机实体 v4 — 分层高清建模（履带/底盘/车身/驾驶室/吊臂/挖斗）
const { UI } = require('../ui/uiTheme.js');
const { CONFIG } = require('../engine/config.js');
const { Sprites } = require('../engine/sprites.js');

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

    this.trackAnimation = 0;
    this.bucketRotation = 0;
    this.bodyBob = 0;
    this.dirt = 0;            // 积泥量（0~1，挖土增加）

    this.speed = CONFIG.EXCAVATOR.SPEED;
    this.rotationSpeed = CONFIG.EXCAVATOR.ROTATION_SPEED;
    this.attackDamage = CONFIG.EXCAVATOR.ATTACK_DAMAGE;
    this.upgrades = { bucket: 0, driveshaft: 0, armor: 0, tank: 0 };
    this.player = null;

    this.crushKills = [];     // 本帧被履带碾死的丧尸
    this.crushHits = 0;       // 本帧压在履带下的丧尸数量

    // 鼠标 / 触屏点击移动的目标点（摇杆或键盘操作会立即打断）
    this.moveTarget = null;
    this.moveTimer = 0;
    this.moveSlow = 1;
  }

  setPlayer(player) { this.player = player; }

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
    if (this.digCooldown > 0) this.digCooldown -= dt;
    if (this.attackCooldown > 0) this.attackCooldown -= dt;

    if (this.isDigging) {
      this.digTimer -= dt;
      this.bucketRotation = Math.sin((1 - this.digTimer / 0.6) * Math.PI) * 1.25;
      if (this.digTimer <= 0) { this.isDigging = false; this.bucketRotation = 0; }
    }
    if (this.isAttacking) {
      this.attackTimer -= dt;
      this.bucketRotation = Math.sin((1 - this.attackTimer / 0.4) * Math.PI) * 1.5;
      if (this.attackTimer <= 0) { this.isAttacking = false; this.bucketRotation = 0; }
    }

    const move = input.getMoveDirection();
    let dirX = move.dx, dirY = move.dy, moving = move.active;
    this.moveSlow = 1;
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
      if (Math.abs(diff) > 0.05) {
        const rotStep = Math.sign(diff) * Math.min(Math.abs(diff), this.rotationSpeed * dt);
        this.rotation += rotStep;
      }
      // 点击移动时先原地转向，避免背对目标横着滑过去
      const turnOnly = !move.active && Math.abs(diff) > 1.0;
      if (!turnOnly) {
        // 沙暴中履带打滑，速度略降
        const vis = world && world.visibilityFactor != null ? world.visibilityFactor : 1;
        const spd = this.speed * Math.max(0.72, vis) * this.moveSlow;
        this.x += Math.cos(this.rotation) * spd * dt * 2;
        this.y += Math.sin(this.rotation) * spd * dt * 2;
        this.trackAnimation += dt * 16;
        this.bodyBob = Math.sin(this.trackAnimation) * 1.4;
        this.moving = true;
        this.handleCollision(world);
        this.crushZombies(world, dt);
        // 履带碾过地表物件：持续造成破坏
        if (world.damageDestructiblesInTrack) world.damageDestructiblesInTrack(this, dt);
      }
    }

    // 行驶时引擎负载高：移动中额外耗油（行驶合计约 0.5/s）
    if (this.moving) this.fuel = Math.max(0, this.fuel - dt * 0.35);

    const halfW = CONFIG.WORLD_WIDTH / 2;
    const halfH = CONFIG.WORLD_HEIGHT / 2;
    this.x = Math.max(-halfW, Math.min(halfW, this.x));
    this.y = Math.max(-halfH, Math.min(halfH, this.y));

    // 山脚：避难所背后是不可翻越的山体
    const sum = this.x + this.y;
    if (sum < -9.6) {
      const d = (-9.6 - sum) / 2;
      this.x += d;
      this.y += d;
    }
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

      const killed = z.takeDamage(260 * dt);
      this.crushHits++;
      // 被履带甩出去
      const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
      z.x += (dx / d) * dt * 2.6;
      z.y += (dy / d) * dt * 2.6;
      if (killed) this.crushKills.push(z);
    }
  }

  handleCollision(world) {
    const nearby = world.getBuildingsInRange(this.x, this.y, 2);
    for (const b of nearby) {
      const dx = this.x - b.x;
      const dy = this.y - b.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const minDist = (b.size / 2 + 1.05);
      if (dist < minDist && b.isSolid()) {
        const push = (minDist - dist) || 0.1;
        this.x += (dx / dist) * push;
        this.y += (dy / dist) * push;
      }
    }
    // 地表物件 / 树木的实体碰撞体：不能直接开穿
    if (world.resolvePropCollision) world.resolvePropCollision(this, 1.0);
    // 建筑倒塌后的废墟残堆同样有碰撞体：不能直接开穿
    if (world.resolveRubbleCollision) world.resolveRubbleCollision(this, 1.0);
    // 营地栅栏：只有左下角的大门能过
    if (world.resolveFence) world.resolveFence(this, 1.05);
  }

  tryDig(world) {
    if (this.digCooldown > 0 || this.isDigging) return false;
    // 门槛与实际消耗一致：油箱里还剩 2 点就能挖最后一下
    if (this.fuel < 2) return false;

    const targetX = this.x + Math.cos(this.rotation) * CONFIG.EXCAVATOR.DIG_RANGE;
    const targetY = this.y + Math.sin(this.rotation) * CONFIG.EXCAVATOR.DIG_RANGE;
    this.isDigging = true;
    this.digTimer = 0.6;
    this.digCooldown = 0.8;
    this.fuel -= 2;
    this.dirt = Math.min(1, this.dirt + 0.25);

    const building = world.findBuildingAt(targetX, targetY);
    if (building) {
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

  tryAttack(world) {
    if (this.attackCooldown > 0 || this.isAttacking) return false;
    const targetX = this.x + Math.cos(this.rotation) * CONFIG.EXCAVATOR.DIG_RANGE;
    const targetY = this.y + Math.sin(this.rotation) * CONFIG.EXCAVATOR.DIG_RANGE;
    this.isAttacking = true;
    this.attackTimer = 0.4;
    this.attackCooldown = 0.6;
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

  // 精灵图渲染：素材缺失时返回 false，自动走下方矢量绘制
  renderSprite(r) {
    let state = 'idle';
    let progress = null;
    if (this.isDigging) {
      state = 'dig';
      progress = 1 - Math.max(0, this.digTimer) / 0.6;
    } else if (this.isAttacking) {
      state = 'attack';
      progress = 1 - Math.max(0, this.attackTimer) / 0.4;
    } else if (this.moving) {
      state = 'move';
    }

    const drawn = Sprites.draw(r, 'excavator', this.x, this.y, this.z, {
      state: state,
      progress: progress,
      rotation: this.rotation,
      time: r.time
    });
    if (!drawn) return false;

    r.healthBar(this.x, this.y, 1.35, this.hp, this.maxHp, 56);
    this.renderFuelBar(r, this.x, this.y);
    return true;
  }

  // ==========================================================
  render(renderer) {
    const r = renderer;
    if (this.renderSprite(r)) return;
    const x = this.x, y = this.y, a = this.rotation;
    const bob = this.bodyBob * 0.004;
    const P = (u, v, z) => r.localPoint(x, y, a, u, v, z + bob);

    // 车体视觉放大 40%：以履带着地点为锚点，避免放大后悬空
    const ctxS = r.ctx;
    const EX_SCALE = 1.4;
    const anchor = r.worldToScreen(x, y, 0);
    ctxS.save();
    ctxS.translate(anchor.x, anchor.y);
    ctxS.scale(EX_SCALE, EX_SCALE);
    ctxS.translate(-anchor.x, -anchor.y);

    // 投影
    r.shadow(x, y, 1.35, 0.85, 0.5);

    // 夜间/暴雨车灯（地面光锥）
    if (r.darkK > 0.18) {
      const ctxL = r.ctx;
      const p0 = P(0.7, 0, 0.5);
      const p1 = P(5.6, 2.2, 0);
      const p2 = P(5.6, -2.2, 0);
      const R = Math.abs(p1.x - p0.x) + Math.abs(p1.y - p0.y) + 30;
      ctxL.save();
      const g = ctxL.createRadialGradient(p0.x, p0.y, 0, p0.x, p0.y, R * 0.75);
      g.addColorStop(0, 'rgba(255,240,196,' + (0.42 * r.darkK) + ')');
      g.addColorStop(0.6, 'rgba(255,228,164,' + (0.16 * r.darkK) + ')');
      g.addColorStop(1, 'rgba(255,228,164,0)');
      ctxL.fillStyle = g;
      ctxL.beginPath();
      ctxL.moveTo(p0.x, p0.y);
      ctxL.lineTo(p1.x, p1.y);
      ctxL.lineTo(p2.x, p2.y);
      ctxL.closePath();
      ctxL.fill();
      ctxL.restore();
    }

    // 行驶尘土
    if (Math.abs(this.trackAnimation) > 0.1) {
      const ctx = r.ctx;
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const d = 0.9 + i * 0.35;
        const px = x - Math.cos(a) * d, py = y - Math.sin(a) * d;
        const p = r.worldToScreen(px, py, 0.05);
        const R = (0.5 - i * 0.12) * 32 * r.camZoom;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
        g.addColorStop(0, 'rgba(214,192,158,0.42)');
        g.addColorStop(1, 'rgba(214,192,158,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, R, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 局部坐标 → 世界坐标
    const cosA = Math.cos(a), sinA = Math.sin(a);
    const W2 = (u, v) => ({ x: x + u * cosA - v * sinA, y: y + u * sinA + v * cosA });

    // ---------- 履带 ----------
    for (const side of [-0.46, 0.46]) {
      const c = W2(0, side);
      r.obox(c.x, c.y, 0, 1.98, 0.38, 0.34, a, '#3A3733', { outline: '#1D1A16' });
      const ctxT = r.ctx;
      ctxT.save();
      ctxT.strokeStyle = 'rgba(255,255,255,0.13)';
      ctxT.lineWidth = 1;
      for (let i = -3; i <= 3; i++) {
        const p1 = P(i * 0.26, side - 0.19, 0.35);
        const p2 = P(i * 0.26, side + 0.19, 0.35);
        ctxT.beginPath(); ctxT.moveTo(p1.x, p1.y); ctxT.lineTo(p2.x, p2.y); ctxT.stroke();
      }
      ctxT.restore();
      const dw = W2(0.84, side);
      r.cylinder(dw.x, dw.y, 0.16, 0.14, 0.15, '#5E5E5E');
    }
    // 履带之间底板
    r.obox(x, y, 0.05, 1.6, 0.56, 0.2, a, '#48443D', { outline: '#26231E' });

    // ---------- 回转底座 ----------
    r.obox(x, y, 0.25, 1.46, 0.98, 0.16, a, '#B78B22', { outline: '#7E5C10' });

    // ---------- 车身上部 ----------
    r.obox(x, y, 0.41, 1.44, 0.96, 0.56, a, '#E8B430', { outline: '#96700F' });
    // 车身下缘暗带
    const ctxBody = r.ctx;
    ctxBody.save();
    ctxBody.strokeStyle = 'rgba(110,78,12,0.5)';
    ctxBody.lineWidth = 2;
    const bl1 = P(-0.72, 0.48, 0.47), bl2 = P(0.72, 0.48, 0.47);
    ctxBody.beginPath(); ctxBody.moveTo(bl1.x, bl1.y); ctxBody.lineTo(bl2.x, bl2.y); ctxBody.stroke();
    ctxBody.restore();

    // 配重
    const cwC = W2(-0.86, 0);
    r.obox(cwC.x, cwC.y, 0.41, 0.32, 0.94, 0.62, a, '#5A4A34', { outline: '#33271A' });
    // 配重黄黑警示
    const ctx0 = r.ctx;
    const cwA = P(-1.02, 0.30, 0.55), cwB = P(-1.02, -0.30, 0.55);
    const cwC2 = P(-1.02, -0.30, 0.82), cwD = P(-1.02, 0.30, 0.82);
    ctx0.save();
    ctx0.beginPath();
    ctx0.moveTo(cwA.x, cwA.y); ctx0.lineTo(cwB.x, cwB.y);
    ctx0.lineTo(cwC2.x, cwC2.y); ctx0.lineTo(cwD.x, cwD.y);
    ctx0.closePath(); ctx0.clip();
    for (let i = -30; i < 70; i += 9) {
      ctx0.strokeStyle = (i % 18 === 0) ? '#E8C33E' : '#2B2318';
      ctx0.lineWidth = 5 * r.camZoom;
      ctx0.beginPath();
      ctx0.moveTo(cwD.x + i * r.camZoom, cwD.y - 40 * r.camZoom);
      ctx0.lineTo(cwD.x + (i + 26) * r.camZoom, cwD.y + 40 * r.camZoom);
      ctx0.stroke();
    }
    ctx0.restore();

    // 发动机罩
    const hd = W2(0.46, -0.06);
    r.obox(hd.x, hd.y, 0.41, 0.62, 0.8, 0.46, a, '#D9A81F', { outline: '#96741A' });
    // 散热格栅
    const ctxG = r.ctx;
    ctxG.save();
    ctxG.strokeStyle = 'rgba(45,34,18,0.5)';
    ctxG.lineWidth = 1.3;
    for (let i = 0; i < 5; i++) {
      const p1 = P(0.77, -0.28 + i * 0.14, 0.5);
      const p2 = P(0.77, -0.28 + i * 0.14, 0.8);
      ctxG.beginPath(); ctxG.moveTo(p1.x, p1.y); ctxG.lineTo(p2.x, p2.y); ctxG.stroke();
    }
    ctxG.restore();

    // 排气管
    const exP = W2(0.46, -0.3);
    r.cylinder(exP.x, exP.y, 0.84, 0.075, 0.42, '#4A4A4A');

    // ---------- 驾驶室 ----------
    const cb = W2(-0.3, 0.2);
    r.obox(cb.x, cb.y, 0.41, 0.64, 0.54, 0.62, a, '#2F6C97', { outline: '#1C4A6B' });

    const ctx = r.ctx;
    const glass = (pts, alpha) => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(158,212,236,' + alpha + ')';
      ctx.fill();
      ctx.strokeStyle = 'rgba(24,54,74,0.9)';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    };
    // 前挡风
    glass([P(0.03, -0.02, 0.58), P(0.03, 0.42, 0.58), P(0.03, 0.42, 0.92), P(0.03, -0.02, 0.92)], 0.9);
    // 侧窗
    glass([P(-0.6, 0.47, 0.58), P(0.01, 0.47, 0.58), P(0.01, 0.47, 0.92), P(-0.6, 0.47, 0.92)], 0.72);
    // 司机
    const hp = P(-0.3, 0.2, 0.78);
    ctx.beginPath(); ctx.arc(hp.x, hp.y, 3.6 * r.camZoom, 0, Math.PI * 2);
    ctx.fillStyle = '#5B4231'; ctx.fill();
    ctx.beginPath(); ctx.arc(hp.x - 0.8, hp.y - 1.3 * r.camZoom, 2.5 * r.camZoom, 0, Math.PI * 2);
    ctx.fillStyle = '#E8B98E'; ctx.fill();

    // 警示灯
    const bc = W2(-0.3, 0.2);
    r.box(bc.x, bc.y, 1.03, 0.12, 0.12, 0.1, '#E15241',
      { outline: '#9A2E20', outlineWidth: 0.8, shadowAO: false, rim: false });

    // ---------- 车顶黄色作业灯 ----------
    // 灯杆 + 灯罩 + 灯泡；真正的照明光晕在光照层之后由 renderWorkLight 绘制，
    // 否则会被夜色/沙暴的压暗盖掉，导致夜里看不见挖掘机。
    const lampFoot = P(-0.3, 0.2, 1.12);
    const lampHead = P(-0.3, 0.2, 1.5);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#241F19';
    ctx.lineWidth = 3.6 * r.camZoom;
    ctx.beginPath(); ctx.moveTo(lampFoot.x, lampFoot.y); ctx.lineTo(lampHead.x, lampHead.y); ctx.stroke();
    ctx.strokeStyle = '#9A9184';
    ctx.lineWidth = 1.7 * r.camZoom;
    ctx.beginPath(); ctx.moveTo(lampFoot.x, lampFoot.y); ctx.lineTo(lampHead.x, lampHead.y); ctx.stroke();
    ctx.restore();
    // 灯罩
    const lampW = W2(-0.3, 0.2);
    r.obox(lampW.x, lampW.y, 1.46, 0.34, 0.24, 0.12, a, '#3A362F',
      { outline: '#1E1B16', outlineWidth: 0.8, shadowAO: false, rim: false });
    // 灯泡（自发光）
    const bulbp = P(-0.3, 0.2, 1.42);
    const lit = r.darkK > 0.18;
    const bulbG = ctx.createRadialGradient(bulbp.x, bulbp.y, 0, bulbp.x, bulbp.y, 7 * r.camZoom);
    bulbG.addColorStop(0, lit ? 'rgba(255,250,214,0.98)' : 'rgba(226,220,196,0.9)');
    bulbG.addColorStop(1, lit ? 'rgba(255,212,104,0)' : 'rgba(198,192,170,0)');
    ctx.beginPath();
    ctx.arc(bulbp.x, bulbp.y, 7 * r.camZoom, 0, Math.PI * 2);
    ctx.fillStyle = bulbG;
    ctx.fill();

    // ---------- 吊臂 / 斗杆 / 挖斗 ----------
    const boomBase = P(0.22, 0, 0.8);
    const boomElbow = P(1.18, 0, 1.72);
    const stickEnd = P(1.72 + Math.abs(this.bucketRotation) * 0.25, 0, 1.02 - this.bucketRotation * 0.2);

    const drawBeam = (p1, p2, w, color, oc) => {
      ctx.lineCap = 'round';
      ctx.strokeStyle = oc;
      ctx.lineWidth = w + 2.2;
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      // 高光
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.lineWidth = w * 0.28;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y - w * 0.22);
      ctx.lineTo(p2.x, p2.y - w * 0.22);
      ctx.stroke();
    };

    drawBeam(boomBase, boomElbow, 10 * r.camZoom, '#D9A21F', '#8E6A14');
    drawBeam(boomElbow, stickEnd, 7.5 * r.camZoom, '#C79A26', '#856217');

    // 液压缸
    ctx.strokeStyle = '#B9C2C7';
    ctx.lineWidth = 3 * r.camZoom;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(P(0.5, 0, 0.62).x, P(0.5, 0, 0.62).y);
    ctx.lineTo(P(0.95, 0, 1.35).x, P(0.95, 0, 1.35).y);
    ctx.stroke();

    // 挖斗
    const bucketCenter = stickEnd;
    const ang = Math.atan2(bucketCenter.y - boomElbow.y, bucketCenter.x - boomElbow.x);
    ctx.save();
    ctx.translate(bucketCenter.x, bucketCenter.y);
    ctx.rotate(ang + this.bucketRotation * 0.55);
    const bz = r.camZoom;
    ctx.beginPath();
    ctx.moveTo(-4 * bz, -13 * bz);
    ctx.lineTo(15 * bz, -16 * bz);
    ctx.lineTo(21 * bz, -4 * bz);
    ctx.lineTo(21 * bz, 4 * bz);
    ctx.lineTo(15 * bz, 16 * bz);
    ctx.lineTo(-4 * bz, 13 * bz);
    ctx.closePath();
    const bg = ctx.createLinearGradient(0, -16 * bz, 0, 16 * bz);
    bg.addColorStop(0, '#8E8E8E');
    bg.addColorStop(0.5, '#6A6A6A');
    bg.addColorStop(1, '#4A4A4A');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = '#2A2A2A';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // 斗齿
    ctx.fillStyle = '#2A2A2A';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(15 * bz + i * 2 * bz, 16 * bz);
      ctx.lineTo(15 * bz + i * 2 * bz + 2.4 * bz, 20 * bz);
      ctx.lineTo(15 * bz + i * 2 * bz + 4.2 * bz, 16 * bz);
      ctx.closePath();
      ctx.fill();
    }
    // 斗内泥土
    if (this.dirt > 0 || this.totalCarried > 0) {
      ctx.fillStyle = '#8A6239';
      ctx.beginPath();
      ctx.moveTo(-1 * bz, -6 * bz);
      ctx.lineTo(15 * bz, -8 * bz);
      ctx.lineTo(15 * bz, 8 * bz);
      ctx.lineTo(-1 * bz, 6 * bz);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // ---------- 车灯 ----------
    const lampL = P(0.78, 0.34, 0.52);
    const lampR = P(0.78, -0.34, 0.52);
    for (const lp of [lampL, lampR]) {
      ctx.beginPath();
      ctx.arc(lp.x, lp.y, 3.4 * r.camZoom, 0, Math.PI * 2);
      ctx.fillStyle = this.fuel > 0 ? '#FFF3C0' : '#8A8A8A';
      ctx.fill();
      ctx.strokeStyle = '#3A332A';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // ---------- 屏幕UI（不随车体放大，保持可读） ----------
    ctxS.restore();
    r.healthBar(x, y, 1.35, this.hp, this.maxHp, 56);
    this.renderFuelBar(r, x, y);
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
    const top = r.worldToScreen(this.x, this.y, 1.52);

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


  renderFuelBar(r, x, y) {
    const ctx = r.ctx;
    const p = r.worldToScreen(x, y, 0);
    const z = r.camZoom;
    const w = 56 * z, h = 6 * z;
    const bx = p.x - w / 2, by = p.y + 26 * z;
    ctx.save();
    r.roundRect(bx - 2, by - 2, w + 4, h + 4, 4, 'rgba(26,16,8,0.8)', 'rgba(255,240,210,0.3)', 1);
    ctx.fillStyle = 'rgba(40,28,18,0.9)';
    ctx.fillRect(bx, by, w, h);
    const ratio = this.fuel / this.maxFuel;
    const g = ctx.createLinearGradient(0, by, 0, by + h);
    g.addColorStop(0, ratio > 0.3 ? '#FFD36A' : '#F09080');
    g.addColorStop(1, ratio > 0.3 ? '#E8A22C' : '#D1503E');
    ctx.fillStyle = g;
    ctx.fillRect(bx, by, w * ratio, h);
    ctx.restore();

    if (this.totalCarried > 0) {
      ctx.save();
      ctx.font = UI.font((11 * z), true, 'sans-serif');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(30,20,12,0.9)';
      ctx.lineWidth = 3.5;
      const label = this.totalCarried + '/' + CONFIG.EXCAVATOR.CARRY_CAPACITY;
      ctx.strokeText(label, p.x, by + 20 * z);
      ctx.fillStyle = '#FFD87A';
      ctx.fillText(label, p.x, by + 20 * z);
      ctx.restore();
    }
  }
}

module.exports = { Excavator };
