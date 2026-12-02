// 丧尸实体 v5 — 卡通等距小人（含描边、体积感、攻击动画）
const { CONFIG } = require('../engine/config.js');
const { Sprites } = require('../engine/sprites.js');

class Zombie {
  constructor(x, y, type = CONFIG.ZOMBIE_TYPE.NORMAL) {
    this.x = x;
    this.y = y;
    this.z = 0;
    this.type = type;
    this.rotation = 0;
    this.isAlive = true;
    this.target = null;
    this.attackTimer = 0;
    this.hitFlash = 0;
    this.walkAnim = Math.random() * Math.PI * 2;
    // 尸王专属：蓄力砸地（有红圈预警，可躲开）
    this.slamCharge = 0;
    this.slamTimer = 1.5;
    this.slamCd = 5.5;
    this.slamRadius = 4.6;

    // 血量按种类区分，整体加厚：铲斗一下（25 伤害）打不死任何丧尸。
    // 普通≈6 下、快速≈4 下、酸液≈7 下、重装≈17 下；后续再按天数成长。
    switch (type) {
      case CONFIG.ZOMBIE_TYPE.FAST:
        this.hp = 120; this.maxHp = 120;
        this.speed = 2.5; this.damage = 8;
        this.color = '#7FA85E'; this.skin = '#B5CE8A'; this.size = 0.85; break;
      case CONFIG.ZOMBIE_TYPE.TANK:
        this.hp = 420; this.maxHp = 420;
        this.speed = 1.0; this.damage = 20;
        this.color = '#6B4F37'; this.skin = '#93A06B'; this.size = 1.35; break;
      case CONFIG.ZOMBIE_TYPE.ACID:
        this.hp = 170; this.maxHp = 170;
        this.speed = 1.5; this.damage = 15;
        this.color = '#7E9B3E'; this.skin = '#C4D96A'; this.size = 0.95; break;
      default:
        this.hp = 150; this.maxHp = 150;
        this.speed = 1.2; this.damage = 10;
        const tints = ['#6E7B6A', '#7A6E5E', '#5E6E6A', '#726456', '#67705C'];
        this.color = tints[Math.floor(Math.random() * tints.length)];
        this.skin = '#A8B48F'; this.size = 1.0;
    }
  }

  update(dt, world) {
    if (!this.isAlive) return;
    this.hitFlash = Math.max(0, this.hitFlash - dt);

    // 天亮见光：不再追击营地，背向基地四散逃窜，逃远后从战场上消失（不计击杀）
    if (this.fleeing) {
      this._fleeT = (this._fleeT || 0) - dt;
      if (!this._fleeDir) {
        const c = world.camp || { x: 0, y: 0 };
        let a = Math.atan2(this.y - c.y, this.x - c.x);
        if (!isFinite(a)) a = Math.random() * Math.PI * 2;
        a += (Math.random() - 0.5) * 1.3;
        this._fleeDir = { x: Math.cos(a), y: Math.sin(a) };
      }
      const sp = this.speed * 2.4;
      this.x += this._fleeDir.x * sp * dt;
      this.y += this._fleeDir.y * sp * dt;
      this.rotation = Math.atan2(this._fleeDir.y, this._fleeDir.x);
      this.walkAnim += dt * 7.5;
      this.moving = true;
      this.attackTimer = 0;
      this.target = null;
      if (this._fleeT <= 0) {
        this.isAlive = false;
        this.escaped = true;   // 逃掉，不算击杀、不掉战利品
      }
      return;
    }

    // 待机时不踏步：只有真实位移才推进步频
    const px0 = this._px == null ? this.x : this._px;
    const py0 = this._py == null ? this.y : this._py;
    this.moving = Math.hypot(this.x - px0, this.y - py0) > Math.max(0.004, dt * 0.08);
    this.walkAnim += dt * 4 * (this.moving ? 1 : 0);
    this.idleT = (this.idleT || 0) + dt;
    this._px = this.x; this._py = this.y;

    if (!this.target || !this.target.isAlive) {
      this.target = world.findNearestTarget(this.x, this.y);
    }
    if (!this.target) return;

    // 尸王砸地：进入范围先蓄力并画出红圈，蓄力结束才结算范围伤害
    if (this.isBoss) {
      if (this.slamCharge > 0) {
        this.slamCharge -= dt;
        this.rotation = Math.atan2(this.target.y - this.y, this.target.x - this.x);
        if (this.slamCharge <= 0) this.doBossSlam(world);
        this.avoidOthers(world, dt);
        return;
      }
      this.slamTimer -= dt;
      const sd = Math.hypot(this.target.x - this.x, this.target.y - this.y);
      if (this.slamTimer <= 0 && sd < this.slamRadius + 1.2) {
        this.slamCharge = 0.9;
        if (world.onBossSlamCharge) world.onBossSlamCharge(this);
        return;
      }
    }

    // 沙暴中丧尸也会被风沙拖慢
    const vis = world.visibilityFactor == null ? 1 : world.visibilityFactor;
    const spd = this.speed * (vis < 0.8 ? 0.84 : 1);

    const dx = this.target.x - this.x;
    const dy = this.target.y - this.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    // 目标在营地内而自己在栅栏外时，先绕到左下角唯一入口
    let mx = dx, my = dy, md = dist;
    let funnelled = false;
    if (world.camp && world.inCamp && !world.inCamp(this.x, this.y, 0.9) &&
      world.inCamp(this.target.x, this.target.y, 0)) {
      funnelled = true;
      const c = world.camp;
      const du = (this.x - c.x) + (this.y - c.y);
      const dv = (this.x - c.x) - (this.y - c.y);
      const inSlot = Math.abs(dv - c.gateV) < c.gateHalf;
      const nearU = Math.abs(du - c.uMax) < 4.0;
      if (inSlot && nearU) {
        mx = (c.gate.x + 0.9) - this.x;      // 正对门洞，直接往院里钻（+u 方向）
        my = (c.gate.y + 0.9) - this.y;
      } else if (du < c.uMin) {
        // 在营地背面：先沿后墙挪到最近的侧角，再顺着侧墙绕到正面
        const bu = c.uMin + 1.5;
        const cv = (dv < 0 ? -c.V : c.V) * 1.4;
        mx = (c.x + (bu + cv) / 2) - this.x;
        my = (c.y + (bu - cv) / 2) - this.y;
      } else {
        mx = (c.gate.x + 2.4) - this.x;      // 先绕到门外集结点
        my = (c.gate.y + 2.4) - this.y;
      }
      md = Math.sqrt(mx * mx + my * my);

      // 贴着栅栏卡住时，沿墙侧向蹭一段，绕开死角
      this._stuckT = (this._stuckT || 0) + dt;
      if (this._stuckT > 0.55) {
        const moved = this._px == null ? 1 : Math.hypot(this.x - this._px, this.y - this._py);
        if (moved < 0.1) {
          const a = Math.atan2(this.y - c.gate.y, this.x - c.gate.x) +
            Math.PI / 2 + (Math.random() - 0.5) * 0.5;
          this._slide = { x: Math.cos(a), y: Math.sin(a) };
          this._slideT = 0.9;
        }
        this._stuckT = 0;
        this._px = this.x; this._py = this.y;
      }
      if (this._slideT > 0) {
        this._slideT -= dt;
        mx = this._slide.x; my = this._slide.y; md = 1;
      }
    } else {
      this._px = null;
      this._slideT = 0;
    }

    if (md > 0.01 || dist <= 1.0) {
      if (md > 0.01) this.rotation = Math.atan2(my, mx);
      if (dist <= 1.0) {
        this.attackTimer -= dt;
        if (this.attackTimer <= 0) {
          this.attackTimer = 1.0;
          if (this.target.takeDamage) this.target.takeDamage(this.hitDamage(world));
        }
      } else if (md > 0.4) {
        this.x += (mx / md) * spd * dt;
        this.y += (my / md) * spd * dt;
      }
    }
    if (world.resolveFence) world.resolveFence(this, 0.35 + this.size * 0.14);
    // 不许走进建筑占地，否则会被墙体/屋顶盖住形成穿帮
    if (world.resolveBuildings) world.resolveBuildings(this, 0.35 + this.size * 0.14);
    // 营地自动门关闭时，丧尸不能穿过前墙门洞
    if (world.camp && (world.gateOpen || 0) < 0.62) {
      const c = world.camp;
      const du = (this.x - c.x) + (this.y - c.y);
      if (du > c.uMax - 0.9 && du < c.uMax + 0.35) {
        const push = (c.uMax + 0.35) - du;
        this.x += push * 0.5;
        this.y += push * 0.5;
      }
    }
    // 尸潮围城：大门关着、目标在营内时，堵在门口的丧尸会砸门 → 营地真的会掉耐久，
    // 守夜才有压力（避难所 takeDamage 内部还有 82% 减伤，不会一夜被推平）
    if (world.hordeActive && world.camp && world.shelter && (world.gateOpen || 0) < 0.62 &&
      world.inCamp && world.inCamp(this.target.x, this.target.y, 0)) {
      const c = world.camp;
      const du = (this.x - c.x) + (this.y - c.y);
      const dvG = Math.abs(((this.x - c.x) - (this.y - c.y)) - c.gateV);
      if (Math.abs(du - c.uMax) < 2.4 && dvG < c.gateHalf + 1.0) {
        this._gateTimer = (this._gateTimer || 0) - dt;
        if (this._gateTimer <= 0) {
          this._gateTimer = 1.2;
          world.shelter.takeDamage(this.damage);
        }
      }
    }
    this.avoidOthers(world, dt);
  }

  avoidOthers(world, dt) {
    const others = world.getZombiesInRange(this.x, this.y, 1.2);
    for (const other of others) {
      if (other === this) continue;
      const dx = this.x - other.x;
      const dy = this.y - other.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 0.8 && dist > 0.01) {
        const push = (0.8 - dist) * 0.5;
        this.x += (dx / dist) * push * dt * 3;
        this.y += (dy / dist) * push * dt * 3;
      }
    }
  }

  // 实际出手伤害：夜间尸潮围攻车体时减免 30%，避免在野外被围后数秒爆车
  hitDamage(world) {
    if (world && world.hordeActive && world.excavator && this.target === world.excavator) {
      return this.damage * 0.7;
    }
    return this.damage;
  }

  doBossSlam(world) {
    this.slamCharge = 0;
    this.slamTimer = this.slamCd;
    const R = this.slamRadius;
    const targets = [world.excavator].concat(world.npcs || []);
    if (world.shelter) targets.push(world.shelter);
    let hit = 0;
    for (const t of targets) {
      if (!t || t.isAlive === false) continue;
      if (typeof t.takeDamage !== 'function') continue;
      const d = Math.hypot(t.x - this.x, t.y - this.y);
      if (d > R) continue;
      // 夜间砸车同样按 70% 结算，和普通围殴保持一致
      const carScale = (t === world.excavator && world.hordeActive) ? 0.7 : 1;
      if (t === world.shelter) t.takeDamage(this.damage * 0.6);
      else t.takeDamage(this.damage * 1.5 * carScale);
      hit++;
    }
    if (world.onBossSlam) world.onBossSlam(this, hit);
    return hit;
  }

  // 蓄力红圈：越接近砸下越亮，给玩家躲避窗口
  renderSlamTell(r) {
    const ctx = r.ctx;
    const p = r.worldToScreen(this.x, this.y, 0.05);
    const z = r.camZoom;
    const rx = this.slamRadius * 48 * z;
    const ry = this.slamRadius * 24 * z;
    const k = 1 - Math.max(0, this.slamCharge) / 0.9;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, rx * (0.55 + 0.45 * k), ry * (0.55 + 0.45 * k), 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(214,58,40,' + (0.10 + 0.20 * k) + ')';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,112,80,' + (0.45 + 0.5 * k) + ')';
    ctx.lineWidth = 2 + 2.4 * k;
    ctx.stroke();
    ctx.restore();
  }

  takeDamage(amount) {
    if (!this.isAlive) return false;
    this.hp -= amount;
    this.hitFlash = 0.15;
    if (this.hp <= 0) { this.hp = 0; this.isAlive = false; return true; }
    return false;
  }

  getDrops() {
    if (this.isBoss) {
      return [
        { type: 'corpse_oil', amount: 26 },
        { type: 'material', amount: 12 },
        { type: 'medicine', amount: 3 }
      ];
    }
    // 不是每只丧尸都掉东西：普通 28%，酸液 38%，坦克 55%
    const drops = [];
    let oilChance = 0.28;
    if (this.type === CONFIG.ZOMBIE_TYPE.TANK) oilChance = 0.55;
    else if (this.type === CONFIG.ZOMBIE_TYPE.ACID) oilChance = 0.38;
    if (Math.random() < oilChance) {
      const amount = 1 + Math.floor(Math.random() * 2);
      drops.push({
        type: 'corpse_oil',
        amount: this.type === CONFIG.ZOMBIE_TYPE.TANK ? amount + 1 : amount
      });
    }
    if (Math.random() < 0.08) drops.push({ type: 'material', amount: 1 });
    return drops;
  }

  // 精灵图渲染：素材缺失时返回 false，自动走下方矢量绘制
  renderSprite(r) {
    const attacking = this.attackTimer > 0.72;
    const key = this.isBoss ? 'zombie_boss' : 'zombie_' + this.type;
    const drawn = Sprites.draw(r, key, this.x, this.y, this.z, {
      state: attacking ? 'attack' : 'walk',
      progress: attacking ? (1 - this.attackTimer) / 0.28 : null,
      rotation: this.rotation,
      time: this.walkAnim,
      scale: this.size,
      flash: this.hitFlash > 0 ? 0.8 : 0
    });
    if (!drawn) return false;

    // 丧尸常显血条：近处满血也显示，远处只保留本体
    if (this._lod === 0 || (this._lod === 1 && !this._simpleBody)) {
      r.healthBar(this.x, this.y, 1.15 * this.size, this.hp, this.maxHp, 26 * this.size);
    }
    if (this._lod === 0) this.renderTag(r);
    return true;
  }

  // 远处丧尸极简绘制：几个基本图形代替完整的人物细节，保住“尸海”轮廓
  renderFar(r) {
    const ctx = r.ctx;
    const p = r.worldToScreen(this.x, this.y, 0);
    const z = r.camZoom * this.size;
    const faceLeft = (Math.cos(this.rotation || 0) - Math.sin(this.rotation || 0)) < 0;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(z * (faceLeft ? -1 : 1), z);
    ctx.fillStyle = this.hitFlash > 0 ? '#FF8A7A' : this.color;
    ctx.beginPath();
    ctx.ellipse(0, -9, 5.2, 8.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = this.hitFlash > 0 ? '#FFC2B5' : this.skin;
    ctx.beginPath();
    ctx.arc(0, -18, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(232,64,47,0.9)';
    ctx.fillRect(-2.4, -19.4, 1.5, 1.5);
    ctx.fillRect(0.9, -19.4, 1.5, 1.5);
    // 极简模式下受伤的丧尸仍保留一条廉价血条
    if (this.hp < this.maxHp) {
      const ratio = Math.max(0, Math.min(1, this.hp / this.maxHp));
      ctx.fillStyle = 'rgba(20,12,8,0.8)';
      ctx.fillRect(-11, -27, 22, 3);
      ctx.fillStyle = ratio > 0.55 ? '#6EC25A' : ratio > 0.28 ? '#F0B23C' : '#E15241';
      ctx.fillRect(-11, -27, 22 * ratio, 3);
    }
    ctx.restore();
  }

  // 敌对标识：脚下红环 + 红色“丧尸”标签，和幸存者一眼区分
  renderTag(r) {
    const p = r.worldToScreen(this.x, this.y, 0);
    const ctx = r.ctx;
    const z = r.camZoom * this.size;
    ctx.save();
    ctx.strokeStyle = this.isBoss ? 'rgba(255,86,64,0.9)' : 'rgba(232,72,56,0.7)';
    ctx.lineWidth = this.isBoss ? 4 : 2.6;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 26 * z, 13 * z, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    if (this.isBoss) r.label(this.x, this.y, 1.9 * this.size, '☠ 尸王', '#FF6B5A', 20, '#2A0A06');
    else r.label(this.x, this.y, 1.75 * this.size, '🧟 丧尸', '#FF6B5A', 16, '#2A0A06');
  }

  render(r) {
    if (!this.isAlive) return;
    if (this.isBoss && this.slamCharge > 0) this.renderSlamTell(r);
    if (this.renderSprite(r)) return;
    const lod = this._lod || 0;
    // 远处尸潮成员走极简绘制，避免上百只丧尸每帧跑完整的矢量人物。
    // 手机端大规模尸潮时（_simpleBody）整片尸群统一降级，进一步降低发热。
    if ((lod >= 2 || this._simpleBody) && !this.isBoss) return this.renderFar(r);
    const ctx = r.ctx;
    const p = r.worldToScreen(this.x, this.y, 0);
    const z = r.camZoom * this.size;
    const o = '#2A2318';

    r.shadow(this.x, this.y, 0.34 * this.size, 0.3 * this.size, 0.45);

    // 尸王：脚下血雾光环
    if (this.isBoss) {
      const pulse = 0.5 + 0.5 * Math.sin(this.walkAnim * 0.8);
      const R = 30 * r.camZoom;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R * (0.9 + pulse * 0.2));
      g.addColorStop(0, 'rgba(210,60,40,0.34)');
      g.addColorStop(0.6, 'rgba(180,40,30,0.12)');
      g.addColorStop(1, 'rgba(160,30,20,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    const bob = this.moving ? Math.sin(this.walkAnim) * 1.6 : Math.sin((this.idleT || 0) * 2.2) * 0.7;
    const swing = this.moving ? Math.sin(this.walkAnim * 1.4) : 0;

    ctx.save();
    // 脚底对齐地面锚点：腿部绘制到局部 y=21，故上移 21z（此前只上移 2z，脚陷进地里 19z）
    ctx.translate(p.x, p.y - 21 * z);
    // 朝向：等距图上屏幕横向分量决定面朝左右
    const faceLeft = (Math.cos(this.rotation || 0) - Math.sin(this.rotation || 0)) < 0;
    ctx.scale(z * (faceLeft ? -1 : 1), z);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const body = this.hitFlash > 0 ? '#FF8A7A' : this.color;
    const skin = this.hitFlash > 0 ? '#FFC2B5' : this.skin;

    // 腿
    ctx.fillStyle = '#3B3428';
    ctx.strokeStyle = o;
    ctx.lineWidth = 1.4;
    this.drawLimb(ctx, -4, 8, 3.5, 13, swingD(swing, 2));
    this.drawLimb(ctx, 2, 8, 3.5, 13, swingD(-swing, 2));

    // 躯干（带侧向暗带）
    ctx.beginPath();
    ctx.moveTo(-7, -6 + bob);
    ctx.quadraticCurveTo(-8, 4 + bob, -5, 10 + bob);
    ctx.lineTo(5, 10 + bob);
    ctx.quadraticCurveTo(8, 4 + bob, 7, -6 + bob);
    ctx.closePath();
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = o;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // 破旧衬衣条纹
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-7, -6 + bob);
    ctx.quadraticCurveTo(-8, 4 + bob, -5, 10 + bob);
    ctx.lineTo(5, 10 + bob);
    ctx.quadraticCurveTo(8, 4 + bob, 7, -6 + bob);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(2, -8, 8, 20);
    ctx.restore();

    // 手臂前伸
    ctx.strokeStyle = o;
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.moveTo(-6, -2 + bob);
    ctx.lineTo(-9, 6 + bob - swing * 1.5);
    ctx.moveTo(6, -2 + bob);
    ctx.lineTo(9, 6 + bob + swing * 1.5);
    ctx.stroke();
    ctx.strokeStyle = skin;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-6, -2 + bob);
    ctx.lineTo(-9, 6 + bob - swing * 1.5);
    ctx.moveTo(6, -2 + bob);
    ctx.lineTo(9, 6 + bob + swing * 1.5);
    ctx.stroke();

    // 头
    ctx.beginPath();
    ctx.arc(0, -13 + bob, 7, 0, Math.PI * 2);
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.strokeStyle = o;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 头顶腐斑
    ctx.beginPath();
    ctx.arc(-2, -17 + bob, 3.4, Math.PI * 0.9, Math.PI * 2.1);
    ctx.fillStyle = 'rgba(70,80,50,0.55)';
    ctx.fill();

    // 红眼
    ctx.fillStyle = '#E8402F';
    ctx.beginPath();
    ctx.arc(-2.6, -13 + bob, 1.7, 0, Math.PI * 2);
    ctx.arc(2.6, -13 + bob, 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,220,200,0.9)';
    ctx.beginPath();
    ctx.arc(-2.9, -13.5 + bob, 0.6, 0, Math.PI * 2);
    ctx.arc(2.3, -13.5 + bob, 0.6, 0, Math.PI * 2);
    ctx.fill();

    // 嘴 + 牙
    ctx.fillStyle = '#3A1A14';
    ctx.fillRect(-3.4, -8.6 + bob, 6.8, 2.2);
    ctx.fillStyle = '#F2EBDC';
    ctx.fillRect(-2.4, -8.6 + bob, 1.4, 2.2);
    ctx.fillRect(0.6, -8.6 + bob, 1.4, 2.2);

    // 夜里眼睛的红光（远处 LOD 不画额外光晕）
    if (r.darkK > 0.3 && lod === 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const eg = ctx.createRadialGradient(0, -13 + bob, 0, 0, -13 + bob, 16);
      eg.addColorStop(0, 'rgba(255,70,50,' + (0.4 * r.darkK) + ')');
      eg.addColorStop(0.5, 'rgba(230,50,36,' + (0.14 * r.darkK) + ')');
      eg.addColorStop(1, 'rgba(220,40,30,0)');
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(0, -13 + bob, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();

    if (lod === 0 || (lod === 1 && !this._simpleBody)) {
      r.healthBar(this.x, this.y, 1.15 * this.size, this.hp, this.maxHp, 26 * this.size);
    }
    if (lod === 0) this.renderTag(r);
  }

  drawLimb(ctx, x, y, w, h, off) {
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.lineTo(x + w / 2, y);
    ctx.lineTo(x + w / 2 + off * 0.4, y + h);
    ctx.lineTo(x - w / 2 + off * 0.4, y + h);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function swingD(v, amp) { return v * amp; }

module.exports = { Zombie };
