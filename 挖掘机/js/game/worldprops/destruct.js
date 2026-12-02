// 由 worldProps.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI } = require('../../ui/uiTheme.js');
const { Zombie } = require('../../entities/zombie.js');
const { renderWildProp, NODE_DEFS, NODE_SPAWN, NODE_KINDS } = require('../wildProps.js');
const { REGIONS, ROADS, regionAt, randomPointInRegion } = require('../worldRegions.js');
const { DESTRUCT_DEFS, TREE_DESTRUCT_DEFS, FALLBACK_DESTRUCT, rollLoot } = require('./shared.js');
// 大型物件：有实体阻挡感，撞上去会被顶住（其余轻小道具一律直接碾过去）
const HEAVY_PROP_KINDS = {
  container: 1, tankerTruck: 1, armoredCar: 1, helicopterWreck: 1, tankWreck: 1
};
// 血迹存留时间：3 分钟（可叠加，超出上限时回收最旧的）
const BLOOD_LIFE = 180;
const BLOOD_MAX = 900;
// ============================================================
// 可破坏物件：命中 / 摧毁 / 掉落 / 碰撞
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  // 给物件补齐耐久 / 碰撞 / 掉落定义（可在动态新增物件时懒初始化）
  ensurePropDestructible(p) {
    if (!p) return p;
    // 营地内的建筑与物品受保护：挖掘机不能破坏（含旧存档遗留的破坏记录）
    if (p.protected || p.defense || (this.inCamp && this.inCamp(p.x, p.y, -3))) p.indestructible = true;
    if (p.maxHp != null && p.key) return p;
    const isTree = !!p.isTree;
    const def = (isTree ? TREE_DESTRUCT_DEFS[p.kind] : DESTRUCT_DEFS[p.kind]) || FALLBACK_DESTRUCT;
    const s = p.s == null ? 1 : p.s;
    const hpScale = isTree ? (0.85 + s * 0.3) : (0.75 + s * 0.35);
    p.maxHp = Math.max(8, Math.round(def.hp * hpScale));
    p.hp = p.maxHp;
    p.destructDef = def;
    p.destructR = def.r || 0;
    p.r = Math.max(0, p.destructR * (isTree ? Math.max(0.8, s) : s));
    p.solid = !!def.solid && p.r > 0;
    p.barZ = (def.bar == null ? 0.7 : def.bar) * (isTree ? Math.max(0.9, s) : s);
    const sx = Math.round(p.x * 97);
    const sy = Math.round(p.y * 131);
    p.seed = (((sx * 73856093) ^ (sy * 19349663)) >>> 0);
    p.key = this.propKey(p);
    return p;
  },
  // 世界生成结束后统一挂上可破坏属性
  initDestructibles() {
    if (this.props) for (const p of this.props) this.ensurePropDestructible(p);
    if (this.trees) for (const tr of this.trees) { tr.isTree = true; this.ensurePropDestructible(tr); }
  },
  // 目标点附近的可破坏物件（挖掘 / 攻击选目标）
  findDestructibleAt(wx, wy, range) {
    let best = null, bestD = 1e9;
    const reach = range == null ? 1.0 : range;
    const consider = (o) => {
      if (!o || o.hp <= 0) return;
      if (o.maxHp == null) this.ensurePropDestructible(o);
      if (o.indestructible) return;
      const d = Math.hypot(o.x - wx, o.y - wy);
      const hit = reach + (o.r || 0) * 0.85;
      if (d > hit) return;
      if (d < bestD) { bestD = d; best = o; }
    };
    if (this.props) for (let i = 0; i < this.props.length; i++) consider(this.props[i]);
    if (this.trees) for (let i = 0; i < this.trees.length; i++) consider(this.trees[i]);
    return best;
  },
  // 扇形范围内的可破坏物件（攻击用）
  destructiblesInCone(cx, cy, range, direction, halfAngle) {
    const out = [];
    const test = (o) => {
      if (!o || o.hp <= 0) return;
      if (o.maxHp == null) this.ensurePropDestructible(o);
      if (o.indestructible) return;
      const dx = o.x - cx, dy = o.y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > range + (o.r || 0) * 0.6 || dist < 0.01) return;
      let diff = Math.atan2(dy, dx) - direction;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) <= halfAngle) out.push(o);
    };
    if (this.props) for (let i = 0; i < this.props.length; i++) test(this.props[i]);
    if (this.trees) for (let i = 0; i < this.trees.length; i++) test(this.trees[i]);
    return out;
  },
  // 命中可破坏物件；返回 { destroyed, obj, loot }
  damageDestructible(obj, amount) {
    if (!obj || obj.indestructible || obj.hp == null || obj.hp <= 0) return null;
    obj.hp -= Math.max(1, amount);
    obj.hitFlash = 0.16;
    if (obj.hp > 0) return { destroyed: false, obj: obj };
    const loot = this.destroyDestructible(obj);
    return { destroyed: true, obj: obj, loot: loot };
  },
  // 彻底摧毁：从地图中永久移除（不可逆），并产出末日生存资源
  destroyDestructible(obj) {
    if (!obj) return [];
    if (obj.destroyed) return [];
    obj.destroyed = true;
    obj.hp = 0;
    const arr = obj.isTree ? this.trees : this.props;
    if (arr) {
      const idx = arr.indexOf(obj);
      if (idx >= 0) arr.splice(idx, 1);
    }
    if (obj.node && this.resourceNodes) {
      const ni = this.resourceNodes.indexOf(obj);
      if (ni >= 0) this.resourceNodes.splice(ni, 1);
    }
    if (!obj.key) obj.key = this.propKey(obj);
    if (this.destroyedProps) this.destroyedProps.add(obj.key);

    const def = obj.destructDef || FALLBACK_DESTRUCT;
    const scale = Math.max(0.7, Math.min(1.8, obj.s || 1));
    const loot = rollLoot(def.loot, scale);
    for (const it of loot) {
      const dx = (Math.random() - 0.5) * 1.4;
      const dy = (Math.random() - 0.5) * 1.4;
      if (this.spawnResourceDrop) this.spawnResourceDrop(obj.x + dx, obj.y + dy, it.type, it.amount);
    }
    // 大型残骸 / 油料物件：彻底破坏时爆炸起火；小型物件只留火苗
    const explosiveKinds = {
      tankerTruck: 1, chemicalBarrel: 1, nuclearBarrel: 1, barrelCluster: 1,
      fireBarrel: 1, armoredCar: 1, tankWreck: 1, helicopterWreck: 1, container: 1
    };
    const explosive = !obj.isTree && !!explosiveKinds[obj.kind];
    const big = !obj.isTree && (obj.maxHp || 0) >= 150;
    const flammable = !!(def.loot && (def.loot.oil || def.loot.fuel));
    if (this.spawnDestructionFx) {
      if (explosive || big) {
        this.spawnDestructionFx(obj.x, obj.y, Math.max(1.3, (obj.r || 0.6) * 1.6), {
          explosive: true, burnTime: explosive ? 18 : 12
        });
      } else if (flammable) {
        this.spawnDestructionFx(obj.x, obj.y, Math.max(0.9, (obj.r || 0.4) * 1.2), {
          blast: false, burn: true, burnTime: 7
        });
      }
    }
    if (!this.destroyEvents) this.destroyEvents = [];
    this.destroyEvents.push({
      x: obj.x, y: obj.y, kind: obj.kind, tree: !!obj.isTree,
      label: obj.isTree ? '树木' : (def.label || obj.kind), loot: loot,
      explosion: explosive || big,
      size: Math.max(0.55, obj.r || 0.55)
    });
    return loot;
  },
  // 读档：把已摧毁的物件从新生成的地图上移除，保证破坏不可逆
  applyDestroyedProps() {
    const set = this.destroyedProps;
    if (!set || !set.size) return 0;
    let removed = 0;
    const clean = (arr) => {
      if (!arr) return;
      for (let i = arr.length - 1; i >= 0; i--) {
        const o = arr[i];
        if (!o) continue;
        if (o.indestructible) continue; // 营地建筑/物品不可被破坏，旧记录一并忽略
        const key = o.key || this.propKey(o);
        if (!set.has(key)) continue;
        arr.splice(i, 1);
        removed++;
      }
    };
    clean(this.props);
    clean(this.trees);
    if (this.resourceNodes) {
      this.resourceNodes = this.resourceNodes.filter(n => !set.has(n.key || this.propKey(n)));
    }
    return removed;
  },
  // 车辆 / 实体的圆形碰撞推离（只针对大型实体物件）
  // 轻小道具不再阻挡履带：油桶 / 木箱 / 路牌 / 树木等直接碾过去，
  // 只有集装箱、油罐车、坦克残骸这类大型物件才会把车顶住。
  resolvePropCollision(entity, radius) {
    if (!entity) return;
    const rr = radius == null ? 1.0 : radius;
    const pushOut = (o) => {
      if (!o || o.destroyed) return;
      if (o.maxHp == null) this.ensurePropDestructible(o);
      if (!o.solid) return;
      if (!HEAVY_PROP_KINDS[o.kind] && (o.maxHp || 0) < 280) return;
      const minD = (o.r || 0) + rr;
      const dx = entity.x - o.x;
      const dy = entity.y - o.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minD * minD) return;
      let d = Math.sqrt(d2);
      if (d < 0.0001) {
        // 完全重叠：沿随机方向推开，避免卡死
        const a = (o.seed || 1) % 6.283;
        entity.x += Math.cos(a) * minD;
        entity.y += Math.sin(a) * minD;
        return;
      }
      const push = (minD - d) / d;
      entity.x += dx * push;
      entity.y += dy * push;
    };
    if (this.props) for (let i = 0; i < this.props.length; i++) pushOut(this.props[i]);
    if (this.trees) for (let i = 0; i < this.trees.length; i++) pushOut(this.trees[i]);
  },
  // 建筑倒塌后的废墟物理碰撞体：中心残堆 + 外围大块碎料
  // 与 renderRubble 使用同一套碎块分布，保证“看到的碎块就是碰到的碎块”
  // 废墟碎块是动态刚体：车辆撞上时会把碎块推开、带出速度并逐渐摩擦停下
  ensureRubbleChunks(rb) {
    if (!rb) return [];
    if (Array.isArray(rb.chunks) && rb.chunks.length) return rb.chunks;
    const chunks = [];
    const r = rb.r || 1;
    const seed = rb.seed || 0;
    for (let i = 0; i < 7; i++) {
      const a = seed + i * 1.7;
      const dist = (0.25 + (i % 4) * 0.16) * r;
      chunks.push({
        x: rb.x + Math.cos(a) * dist,
        y: rb.y + Math.sin(a) * dist * 0.85,
        r: Math.max(0.24, r * (0.13 + (i % 3) * 0.03)),
        variant: i % 3,
        rot: (i * 0.7) % 0.6 - 0.3,
        vx: 0, vy: 0, spin: 0
      });
    }
    rb.chunks = chunks;
    return chunks;
  },
  resolveRubbleCollision(entity, radius) {
    if (!entity || !this.rubble) return;
    const rr = radius == null ? 1.0 : radius;
    const fx = Math.cos(entity.rotation || 0), fy = Math.sin(entity.rotation || 0);
    const moveSpeed = entity.moving ? (entity.speed || 0) * 2 : 0;
    for (let i = 0; i < this.rubble.length; i++) {
      const rb = this.rubble[i];
      if (!rb || !(rb.r > 0)) continue;
      const chunks = this.ensureRubbleChunks(rb);
      for (let k = 0; k < chunks.length; k++) {
        const c = chunks[k];
        const dx = entity.x - c.x;
        const dy = entity.y - c.y;
        const minD = c.r + rr;
        const d2 = dx * dx + dy * dy;
        if (d2 >= minD * minD) continue;
        let d = Math.sqrt(d2);
        let nx = 0, ny = 0;
        if (d < 0.0001) {
          // 正好碾在碎块中心：沿车辆前进反方向推开
          nx = -fx; ny = -fy;
          d = 0.0001;
        } else {
          nx = dx / d; ny = dy / d;
        }
        const pen = minD - d;
        // 碎块让位：先脱离车体，再获得被推开的初速度
        c.x -= nx * pen;
        c.y -= ny * pen;
        let px = -nx, py = -ny;
        if (moveSpeed > 0) {
          px += fx * 0.95;
          py += fy * 0.95;
          const pl = Math.hypot(px, py) || 1;
          px /= pl; py /= pl;
        }
        const kick = 1.6 + moveSpeed * 0.55 + pen * 2.2;
        c.vx += px * kick;
        c.vy += py * kick;
        c.spin += (Math.random() - 0.5) * 2.2;
        // 车体受到少量反作用，保留“推开重物”的手感
        entity.x += nx * pen * 0.12;
        entity.y += ny * pen * 0.12;
      }
    }
  },
  // 废墟碎块的物理推进：摩擦减速、旋转、限制最大散落范围
  updateRubblePhysics(dt) {
    if (!this.rubble || !this.rubble.length || !(dt > 0)) return;
    const damp = Math.exp(-dt * 4.2);
    for (let i = 0; i < this.rubble.length; i++) {
      const rb = this.rubble[i];
      if (!rb || !(rb.r > 0)) continue;
      const chunks = this.ensureRubbleChunks(rb);
      const maxD = rb.r * 1.75;
      for (let k = 0; k < chunks.length; k++) {
        const c = chunks[k];
        const sp2 = c.vx * c.vx + c.vy * c.vy;
        if (sp2 > 0.0004) {
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.vx *= damp;
          c.vy *= damp;
        } else {
          c.vx = 0;
          c.vy = 0;
        }
        if (c.spin) {
          c.rot += c.spin * dt;
          c.spin *= Math.exp(-dt * 3.2);
          if (Math.abs(c.spin) < 0.01) c.spin = 0;
        }
        const dx = c.x - rb.x, dy = c.y - rb.y;
        const d = Math.hypot(dx, dy);
        if (d > maxD) {
          c.x = rb.x + (dx / d) * maxD;
          c.y = rb.y + (dy / d) * maxD;
          c.vx *= 0.25;
          c.vy *= 0.25;
        }
      }
    }
  },
  // 履带碾压：车体范围内的物件持续掉耐久，可直接压毁
  damageDestructiblesInTrack(entity, dt) {
    if (!entity || !(dt > 0)) return;
    const fx = Math.cos(entity.rotation), fy = Math.sin(entity.rotation);
    const halfLen = 1.75, halfWide = 1.15;
    // 碾压伤害：轻小道具几乎瞬间被压碎，大型物件需要多顶一会儿
    const strength = 300 * dt;
    const hit = (arr) => {
      if (!arr) return;
      for (let i = arr.length - 1; i >= 0; i--) {
        const o = arr[i];
        if (!o || o.hp <= 0 || o.indestructible) continue;
        if (o.maxHp == null) this.ensurePropDestructible(o);
        const dx = o.x - entity.x, dy = o.y - entity.y;
        const along = dx * fx + dy * fy;
        const side = -dx * fy + dy * fx;
        const rad = (o.r || 0) * 0.8;
        if (Math.abs(along) > halfLen + rad || Math.abs(side) > halfWide + rad) continue;
        this.damageDestructible(o, strength);
      }
    };
    hit(this.props);
    hit(this.trees);
  },
  // 撞击 / 碾压丧尸：在冲击方向喷溅一片地面血迹（3 分钟，可叠加）
  spawnBloodSplat(x, y, dir, power) {
    if (!this.bloodStains) this.bloodStains = [];
    const p = Math.max(0.6, Math.min(2.2, power == null ? 1 : power));
    const base = dir == null ? Math.random() * Math.PI * 2 : dir;
    // 手机端降低地面血迹上限；巨量尸潮时不再无限铺贴花
    const max = this.bloodMax || BLOOD_MAX;
    if (this.bloodStains.length >= max) return;
    const count = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      const a = base + (Math.random() - 0.5) * 2.2;
      const dist = (0.15 + Math.random() * 1.0) * p;
      this.bloodStains.push({
        x: x + Math.cos(a) * dist,
        y: y + Math.sin(a) * dist,
        r: (0.2 + Math.random() * 0.38) * p,
        variant: Math.floor(Math.random() * 3),
        flip: Math.random() < 0.5,
        life: BLOOD_LIFE,
        max: BLOOD_LIFE
      });
    }
    if (this.bloodStains.length > max) {
      this.bloodStains.splice(0, this.bloodStains.length - max);
    }
  },
  // 血迹老化：3 分钟后自动消失
  updateBloodStains(dt) {
    const list = this.bloodStains;
    if (!list || !list.length || !(dt > 0)) return;
    for (let i = list.length - 1; i >= 0; i--) {
      list[i].life -= dt;
      if (list[i].life <= 0) list.splice(i, 1);
    }
  }
    });
  }
};
