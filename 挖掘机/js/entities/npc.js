// NPC v5 — 卡通等距幸存者（衬衫/裤子/发型/背包）
const { CONFIG } = require('../engine/config.js');
const { Sprites } = require('../engine/sprites.js');

// 营地守备职业：白天各司其职，夜里按分工共同守营
//   builder 建筑工：持续抢修营地耐久
//   medic   医疗兵：治疗受伤的营地人员
//   guard   武装小队：集中火力压制攻营的敌人
//   supplier 资源配给员：把燃料 / 修车材料送到玩家车边
const NPC_JOBS = {
  builder:  { label: '建筑工',   icon: '🔧', color: '#5EC8D8' },
  medic:    { label: '医疗兵',   icon: '🩺', color: '#7FE08A' },
  guard:    { label: '武装小队', icon: '🎯', color: '#F09A5A' },
  supplier: { label: '资源配给', icon: '📦', color: '#E8C15A' }
};

const NPC_PROFILES = [
  { id: 'scientist', name: '苏晴', title: '前CDC研究员', role: '研究·炼造', job: 'medic', color: '#9B6BB5', skin: '#F0C9A8', hair: '#2E2118', bonus: { fuelRefine: 0.5 } },
  { id: 'soldier', name: '陈霜', title: '退役特种兵', role: '战斗·护卫', job: 'guard', color: '#B8483A', skin: '#E8BE9A', hair: '#1F1710', bonus: { attackBoost: 0.3 } },
  { id: 'mechanic', name: '林修', title: '重型机械师', role: '维修·改造', job: 'builder', color: '#3D6F9E', skin: '#EFC6A2', hair: '#2A1E14', bonus: { excavatorHpBoost: 0.3 } },
  { id: 'doctor', name: '李婉', title: '战地医生', role: '医疗·后勤', job: 'medic', color: '#4E8C5A', skin: '#F2CDAC', hair: '#3A2A1C', bonus: { healRate: 0.5 } },
  { id: 'farmer', name: '王小禾', title: '农业技术员', role: '种植·生产', job: 'supplier', color: '#C08A34', skin: '#E9C29B', hair: '#4A3524', bonus: { foodProduction: 1.0 } },
  { id: 'scout', name: '张燕', title: '侦察员', role: '探索·情报', job: 'guard', color: '#7C5AA6', skin: '#EFC7A6', hair: '#241A12', bonus: { revealMap: true } },
  { id: 'engineer', name: '何工', title: '建筑工程师', role: '建造·防御', job: 'builder', color: '#3E8E96', skin: '#EDC7A4', hair: '#31231A', bonus: { buildSpeed: 0.5 } },
  { id: 'pilot', name: '赵翎', title: '民航机长', role: '驾驶·导航', job: 'supplier', color: '#3F4E86', skin: '#EFC8A6', hair: '#2A1E16', bonus: { excavatorSpeed: 0.2 } }
];

class NPC {
  constructor(profile, x, y) {
    this.profile = profile;
    this.id = profile.id;
    this.name = profile.name;
    this.x = x; this.y = y; this.z = 0;
    this.rotation = Math.random() * Math.PI * 2;
    this.isAlive = true;
    this.isRecruited = false;
    this.isFollowing = false;
    this.isWorking = false;
    this.hp = 100; this.maxHp = 100;
    this.speed = 2.0;
    this.walkAnim = Math.random() * Math.PI * 2;
    this.hitFlash = 0;
    this.detectionRange = 8;
    this.combatRange = 1.5;
    this.attackCooldown = 0;

    // 日常行为：explore(外出搜刮) / gather(搜刮中) / deliver(带货回营)
    //          rest(回宿舍休息) / inbound(尸潮回营) / shelter(在营地躲避)
    this.mode = 'explore';
    this.route = [];
    this.gatherTimer = 0;
    this.carry = 0;
    this.carryType = 'material';   // 外出搜集的资源类型：fuel/food/material/water/medicine
    this.restTimer = 0;
    this.lastGainType = null;      // 最近一次入库的资源
    this.lastGainAmount = 0;
    this.depositCD = 0;
    this.depositFlash = 0;
    this.hideSpot = null;
    this.repathCD = 0;
    this.retryTimer = 0;
    // 送油任务：load(营地装油) / collect(油库空→去采石油) / haul(送到挖掘机)
    this.rescueStage = null;
    this.fuelLoad = 0;

    // 守备职业（白天谋生，夜里各司其职守营）
    this.job = profile.job || 'supplier';
    this.jobCd = Math.random() * 0.8;
    this.jobFlash = 0;
    this.jobText = '';
    this.post = null;          // 夜间守备岗位
    this.supplyIdx = -1;       // 配给员送货顺序（轮换燃料 / 维修）
  }

  static getProfiles() { return NPC_PROFILES; }

  getJobDef() { return NPC_JOBS[this.job] || NPC_JOBS.supplier; }
  getJobLabel() { return this.getJobDef().label; }
  getJobIcon() { return this.getJobDef().icon; }
  getJobColor() { return this.getJobDef().color; }
  static createRandom(x, y) {
    const profile = NPC_PROFILES[Math.floor(Math.random() * NPC_PROFILES.length)];
    return new NPC(profile, x, y);
  }

  update(dt, world) {
    if (!this.isAlive) return;
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    const ox = this.x, oy = this.y;
    if (this.isRecruited) this.updateFollow(dt, world);
    else this.updateIdle(dt, world);
    this.moving = ((this.x - ox) * (this.x - ox) + (this.y - oy) * (this.y - oy)) > 0.0004;
    // 待机时不踏步：只有真实位移才推进步频
    this.walkAnim += dt * 3 * (this.moving ? 1 : 0);
    this.idleT = (this.idleT || 0) + dt;
    // 不许走进建筑占地，否则会被墙体/屋顶盖住形成穿帮
    if (world.resolveBuildings) world.resolveBuildings(this, 0.32);

    this.attackCooldown -= dt;
    const enemies = world.getZombiesInRange(this.x, this.y, this.combatRange).filter(z => z.isAlive !== false);
    if (enemies.length > 0 && this.attackCooldown <= 0) {
      const enemy = enemies[0];
      this.rotation = Math.atan2(enemy.y - this.y, enemy.x - this.x);
      const bonus = this.isRecruited && this.profile.bonus ? this.profile.bonus.attackBoost || 0 : 0;
      enemy.takeDamage(15 * (1 + bonus));
      this.attackCooldown = 0.8;
    }
  }

  updateFollow(dt, world) {
    const target = world.excavator;
    const offsetDist = 1.5;
    const angle = target.rotation + Math.PI + Math.sin(this.walkAnim * 0.5) * 0.5;
    const desiredX = target.x + Math.cos(angle) * offsetDist;
    const desiredY = target.y + Math.sin(angle) * offsetDist;
    const dx = desiredX - this.x;
    const dy = desiredY - this.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > 0.3) {
      this.x += (dx / dist) * this.speed * dt;
      this.y += (dy / dist) * this.speed * dt;
      this.rotation = Math.atan2(dy, dx);
    }
  }

  updateIdle(dt, world) {
    const horde = !!world.hordeActive;
    const clock = world.clock == null ? 0.3 : world.clock;
    // 入夜（0.62 起）、尸潮期间，或营地周边有成群丧尸时，幸存者一律回营地躲避
    const danger = horde || clock >= 0.62 || !!world.campThreat;
    if (this.depositCD > 0) this.depositCD -= dt;
    if (this.depositFlash > 0) this.depositFlash -= dt;
    if (this.retryTimer > 0) this.retryTimer -= dt;
    if (this.jobCd > 0) this.jobCd -= dt;
    if (this.jobFlash > 0) this.jobFlash -= dt;

    // 挖掘机断油：比躲避和搜刮都优先。车在营地内时连尸潮期间也照送
    const call = world.fuelCall;
    if (this.mode === 'rescue' && (!call || call.assignee !== this)) {
      this.updateFuelRun(dt, world);
      return;
    }
    if (call) {
      if (call.assignee === this) { this.updateFuelRun(dt, world); return; }
      const callInCamp = !!(world.camp && world.inCamp(call.x, call.y, 0));
      // 正在紧急回营的人也可以接单：反正都是往营地走，回到营地装油再送
      if (!call.assignee && call.retry <= 0 && (!horde || callInCamp)) {
        const inCamp = this.insideCamp(world);
        call.assignee = this;
        this.mode = 'rescue';
        this.rescueStage = inCamp ? 'load' : 'return';
        this.fuelLoad = 0;
        this.gatherTimer = 0;
        this.carry = 0;
        this.route = inCamp ? [] : this.buildInboundRoute(world, this.campPoint(world, 10, -4));
        return;
      }
    }

    if (danger) {
      if (this.mode !== 'inbound' && this.mode !== 'shelter') {
        // 危险时按职业撤回各自的守备岗位，而不是挤在宿舍
        this.post = this.pickJobPost(world);
        this.hideSpot = this.post;
        this.route = this.buildInboundRoute(world, this.hideSpot);
        this.mode = 'inbound';
        this.gatherTimer = 0;
      }
    } else if (this.mode === 'inbound') {
      if (!this.route.length) this.mode = 'shelter';
    } else if (this.mode === 'shelter') {
      // 天亮了且没有再受惊，才重新出门搜集
      if (this.retryTimer <= 0) {
        this.hideSpot = null;
        this.pickExploreTarget(world);
      }
      return;
    }

    if (this.mode === 'inbound') {
      // 往营地跑，比平时快
      if (this.followRoute(dt, world, this.speed * 1.9)) this.mode = 'shelter';
      return;
    }

    if (this.mode === 'shelter') {
      // 夜间守备：按职业抢修 / 治疗 / 火力压制 / 送补给
      if (this.updateCampJob(dt, world)) return;
      // 没有任务时在岗位上待命，偶尔转个身
      if (Math.random() < 0.004) this.rotation = Math.random() * Math.PI * 2;
      return;
    }

    if (this.mode === 'gather') {
      this.gatherTimer -= dt;
      if (this.gatherTimer <= 0) {
        this.carry = 1;
        this.mode = 'deliver';
        this.route = this.buildInboundRoute(world,
          this.campPoint(world, 4 + Math.random() * 6, (Math.random() - 0.5) * 10));
      }
      return;
    }

    if (this.mode === 'deliver') {
      if (this.followRoute(dt, world, this.speed * 1.15)) {
        if (this.carry > 0) {
          this.carry = 0;
          // 同一人 60 秒内只交一次，避免刷资源
          if (this.depositCD <= 0 && world.shelter && world.shelter.inventory) {
            const t = this.carryType || 'material';
            // 汽油 / 石油是营地刚需，一次入库多一点
            const amount = (t === 'fuel' || t === 'oil')
              ? 3 + Math.floor(Math.random() * 3)
              : 1 + (Math.random() < 0.5 ? 1 : 0);
            world.shelter.inventory[t] = (world.shelter.inventory[t] || 0) + amount;
            this.depositCD = 60;
            this.depositFlash = 1.6;
            this.lastGainType = t;
            this.lastGainAmount = amount;
          }
        }
        // 卸完货回宿舍休息，休息结束再出门
        this.hideSpot = this.pickDormSpot(world);
        this.route = this.buildInboundRoute(world, this.hideSpot);
        this.mode = 'rest';
        this.restTimer = 7 + Math.random() * 6;
      }
      return;
    }

    if (this.mode === 'rest') {
      if (this.followRoute(dt, world, this.speed * 0.85)) {
        this.restTimer -= dt;
        if (!danger && this.restTimer <= 0) this.pickExploreTarget(world);
      }
      return;
    }

    // explore：受伤太重就撤回营地，否则一路搜刮（遇到丧尸会就地还击）
    if (this.hp < this.maxHp * 0.45) {
      this.hideSpot = this.pickDormSpot(world);
      this.route = this.buildInboundRoute(world, this.hideSpot);
      this.mode = 'inbound';
      this.retryTimer = 10 + Math.random() * 12;
      return;
    }
    if (this.route.length) {
      if (this.followRoute(dt, world, this.speed * 1.1)) {
        this.mode = 'gather';
        this.gatherTimer = 4 + Math.random() * 4;
      }
    } else {
      if (this.repathCD > 0) this.repathCD -= dt;
      else this.pickExploreTarget(world);
      if (Math.random() < 0.01) this.rotation = Math.random() * Math.PI * 2;
    }

    const halfW = CONFIG.WORLD_WIDTH / 2;
    const halfH = CONFIG.WORLD_HEIGHT / 2;
    this.x = Math.max(-halfW, Math.min(halfW, this.x));
    this.y = Math.max(-halfH, Math.min(halfH, this.y));
  }

  // ---------- 送油任务 ----------
  // load：在营地油库装油 → collect：油库见底就去采石油 → haul：送到挖掘机
  updateFuelRun(dt, world) {
    const call = world.fuelCall, ex = world.excavator;
    if (!call || call.assignee !== this || !ex || ex.hp <= 0) {
      // 呼救已解除：把没送出去的汽油退回油库，然后回营
      if (this.fuelLoad > 0 && world.shelter && world.shelter.inventory) {
        const inv = world.shelter.inventory;
        inv.fuel = (inv.fuel || 0) + this.fuelLoad;
      }
      this.rescueStage = null;
      this.fuelLoad = 0;
      this.carry = 0;
      this.hideSpot = this.pickDormSpot(world);
      this.route = this.buildInboundRoute(world, this.hideSpot);
      this.mode = 'inbound';
      return;
    }

    if (this.rescueStage === 'return') {
      // 从荒野跑回营地装油
      if (this.insideCamp(world)) {
        this.rescueStage = 'load';
        this.route = [];
      } else if (this.route.length) {
        this.followRoute(dt, world, this.speed * 1.6);
      } else {
        this.rescueStage = 'load';
      }
      return;
    }

    if (this.rescueStage === 'load') {
      const load = world.drawFuelForRescue(30);
      if (load >= 8) {
        this.fuelLoad = load;
        this.rescueStage = 'haul';
        this.carry = 1;
        this.carryType = 'fuel';
        this.route = this.buildRouteTo(world, { x: ex.x, y: ex.y });
        world.fuelMsg.push('🚚 ' + this.name + ' 扛着 ' + load + ' 升汽油出发了');
      } else {
        if (load > 0 && world.shelter && world.shelter.inventory) {
          world.shelter.inventory.fuel = (world.shelter.inventory.fuel || 0) + load;
        }
        // 营地也没油了：先去最近的高产油节点抽石油，抽满再送
        const node = world.findOilNode(this.x, this.y);
        if (!node) {
          world.fuelMsg.push('🛢 油库见底，营地居民先去荒野收集石油');
          call.assignee = null;
          call.retry = 25;
          this.pickExploreTarget(world);
          return;
        }
        this.rescueStage = 'collect';
        this.gatherTimer = 5;
        this.route = this.buildRouteTo(world, { x: node.x + 1.3, y: node.y - 0.9 });
        world.fuelMsg.push('🛢 油库见底，' + this.name + ' 去油矿抽石油');
      }
      return;
    }

    if (this.rescueStage === 'collect') {
      if (this.route.length) {
        this.followRoute(dt, world, this.speed * 1.25);
        return;
      }
      this.gatherTimer -= dt;
      if (this.gatherTimer <= 0) {
        this.fuelLoad = 18 + Math.round(Math.random() * 10);
        this.rescueStage = 'haul';
        this.carry = 1;
        this.carryType = 'fuel';
        this.route = [{ x: ex.x, y: ex.y }];
        world.fuelMsg.push('🛢 抽满 ' + this.fuelLoad + ' 升汽油，赶去挖掘机');
      }
      return;
    }

    // haul：把油送到挖掘机旁边
    const d = Math.hypot(ex.x - this.x, ex.y - this.y);
    if (d < 3.2) {
      const amount = this.fuelLoad;
      world.deliverFuel(ex, this, amount);
      this.fuelLoad = 0;
      this.carry = 0;
      this.rescueStage = null;
      this.depositFlash = 1.6;
      this.lastGainType = 'fuel';
      this.lastGainAmount = Math.round(amount);
      // 送完油回营地
      this.hideSpot = this.pickDormSpot(world);
      this.route = this.buildInboundRoute(world, this.hideSpot);
      this.mode = 'inbound';
      return;
    }
    if (!this.route.length) this.route = this.buildRouteTo(world, { x: ex.x, y: ex.y });
    this.followRoute(dt, world, this.speed * 1.4);
  }

  // ---------- 营地路径辅助 ----------
  insideCamp(world) {
    return !!(world.camp && world.inCamp(this.x, this.y, 0));
  }

  // 营地内或紧贴大门也算“在营地附近”
  nearCamp(world) {
    return !!(world.camp && world.inCamp(this.x, this.y, -1.5));
  }

  campPoint(world, u, v) {
    const c = world.camp;
    return { x: c.x + (u + v) / 2, y: c.y + (u - v) / 2 };
  }

  // 沿路点行进，走完返回 true
  followRoute(dt, world, speed) {
    if (!this.route.length) return true;
    const wp = this.route[0];
    const dx = wp.x - this.x, dy = wp.y - this.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d <= 0.9) {
      this.route.shift();
      return this.route.length === 0;
    }
    this.rotation = Math.atan2(dy, dx);
    const step = Math.min(d, speed * dt);
    this.x += dx / d * step;
    this.y += dy / d * step;
    return false;
  }

  // 回营路线：在侧翼先绕到前墙外的角落，再走大门
  buildInboundRoute(world, spot) {
    const c = world.camp;
    const route = [];
    if (c && !this.insideCamp(world)) {
      const du = (this.x - c.x) + (this.y - c.y);
      const dv = (this.x - c.x) - (this.y - c.y);
      if (dv < -c.V - 1.2) route.push(this.campPoint(world, c.uMax + 2.6, -(c.V + 2.8)));
      else if (dv > c.V + 1.2) route.push(this.campPoint(world, c.uMax + 2.6, c.V + 2.8));
      else if (du < c.uMin) route.push(this.campPoint(world, c.uMax + 2.6, 0));
      route.push(this.campPoint(world, c.uMax + 2.0, c.gateV));
      route.push(this.campPoint(world, c.uMax - 2.0, c.gateV));
    }
    route.push(spot);
    return route;
  }

  // 出门路线：从营地内先穿过大门
  buildOutboundRoute(world, target) {
    const c = world.camp;
    if (!c || !this.insideCamp(world)) return [target];
    return [
      this.campPoint(world, c.uMax - 2.0, c.gateV),
      this.campPoint(world, c.uMax + 2.0, c.gateV),
      target
    ];
  }

  // 任意两点之间的路线：跨营地边界时走大门，同侧直走
  buildRouteTo(world, target) {
    const targetInside = !!(world.camp && world.inCamp(target.x, target.y, 0));
    if (this.insideCamp(world)) {
      return targetInside ? [target] : this.buildOutboundRoute(world, target);
    }
    return targetInside ? this.buildInboundRoute(world, target) : [target];
  }

  // 宿舍门口/床铺旁的休息点：找营地里的宿舍建筑，缺省退回营地内侧空地
  pickDormSpot(world) {
    const c = world.camp;
    if (!c) return { x: this.x, y: this.y };
    const list = world.campStructures || [];
    const dorms = list.filter(s => s && s.kind === 'dorm' && s.built !== false);
    if (dorms.length) {
      const d = dorms[Math.floor(Math.random() * dorms.length)];
      const u = d.u == null ? 17 : d.u;
      const v = d.v == null ? -8 : d.v;
      return this.campPoint(world, u + (Math.random() - 0.5) * 3.2, v + (Math.random() - 0.5) * 3.2);
    }
    return this.campPoint(world, 17 + (Math.random() - 0.5) * 4, -8 + (Math.random() - 0.5) * 4);
  }

  // ---------- 夜间守备：职业岗位与分工 ----------
  // 武装小队守门楼 / 建筑工守避难所 / 医疗兵守医疗站 / 配给员守油泵
  pickJobPost(world) {
    const c = world.camp;
    if (!c) return { x: this.x, y: this.y };
    const list = world.campStructures || [];
    const find = (id) => list.find(s => s && s.id === id) || null;
    if (this.job === 'guard') {
      const posts = list.filter(s => s && s.kind === 'guard');
      if (posts.length) {
        const s = posts[Math.floor(Math.random() * posts.length)];
        return { x: s.x + (Math.random() - 0.5) * 1.4, y: s.y + 1.6 };
      }
      return this.campPoint(world, c.uMax - 4, (Math.random() < 0.5 ? -1 : 1) * 3);
    }
    if (this.job === 'builder') {
      const sh = world.shelter;
      return { x: sh.x + (Math.random() - 0.5) * 3.6, y: sh.y + 3.2 + Math.random() * 1.6 };
    }
    if (this.job === 'medic') {
      const inf = find('infirmary') || find('dorm');
      if (inf) return { x: inf.x + (Math.random() - 0.5) * 2.4, y: inf.y + 1.8 + Math.random() * 1.2 };
      return this.pickDormSpot(world);
    }
    // 资源配给员：在油泵 / 仓库一带装车
    const fp = world.fuelPoint;
    if (fp) return { x: fp.x + (Math.random() - 0.5) * 2.4, y: fp.y + 1.2 };
    return this.campPoint(world, 20, 0);
  }

  // 返回 true 表示本帧正在执行守备任务（不再原地发呆）
  updateCampJob(dt, world) {
    switch (this.job) {
      case 'guard': return this.jobGuard(dt, world);
      case 'builder': return this.jobBuilder(dt, world);
      case 'medic': return this.jobMedic(dt, world);
      default: return this.jobSupplier(dt, world);
    }
  }

  // 武装小队：集中火力打离大门最近的敌人，带曳光弹
  jobGuard(dt, world) {
    const gate = (world.camp && world.camp.gate) || { x: this.x, y: this.y };
    let target = null, best = Infinity;
    for (const z of world.zombies) {
      if (!z || z.isAlive === false) continue;
      const d = Math.hypot(z.x - this.x, z.y - this.y);
      if (d > 9.5) continue;
      const dg = Math.hypot(z.x - gate.x, z.y - gate.y);
      if (dg < best) { best = dg; target = z; }
    }
    if (!target) return false;
    this.rotation = Math.atan2(target.y - this.y, target.x - this.x);
    // 守在哨位 / 墙后输出，不追出营地（避免穿栅栏），和哨塔、玩家形成交叉火力
    if (this.jobCd <= 0) {
      const bonus = this.profile && this.profile.bonus ? (this.profile.bonus.attackBoost || 0) : 0;
      const dmg = 16 * (1 + bonus);
      const killed = target.takeDamage(dmg);
      this.jobCd = 0.75;
      const shots = world.towerShots || (world.towerShots = []);
      shots.push({
        x0: this.x, y0: this.y, z0: 1.35,
        x1: target.x, y1: target.y,
        life: 0.1, max: 0.1
      });
      if (shots.length > 24) shots.shift();
      if (world.sfxQueue) world.sfxQueue.push('turret');
      this.jobText = killed ? '🎯 击毙！' : '🎯 ' + Math.round(dmg);
      this.jobFlash = 0.8;
    }
    return true;
  }

  // 建筑工：持续消耗建材抢修营地耐久
  jobBuilder(dt, world) {
    const sh = world.shelter;
    if (!sh || sh.hp >= sh.maxHp - 0.5) return false;
    if (this.jobCd > 0) return true;
    const inv = sh.inventory || {};
    if ((inv.material || 0) >= 1) {
      inv.material -= 1;
      const heal = Math.max(4, sh.maxHp * 0.012);
      sh.repair(heal);
      this.jobText = '🔧 营地 +' + Math.round(heal);
      this.jobFlash = 1.3;
      this.jobCd = 1.1;
    } else {
      this.jobText = '🔧 缺建材';
      this.jobFlash = 1.2;
      this.jobCd = 3;
    }
    return true;
  }

  // 医疗兵：治疗附近伤得最重的营地人员
  jobMedic(dt, world) {
    let patient = null, worst = 0.999;
    for (const n of world.npcs || []) {
      if (!n || n === this || n.isAlive === false) continue;
      if (Math.hypot(n.x - this.x, n.y - this.y) > 10) continue;
      const r = n.hp / n.maxHp;
      if (r < worst && n.hp < n.maxHp) { worst = r; patient = n; }
    }
    if (!patient) return false;
    if (this.jobCd > 0) return true;
    this.rotation = Math.atan2(patient.y - this.y, patient.x - this.x);
    const inv = world.shelter && world.shelter.inventory;
    let heal = 18;
    if (inv && (inv.medicine || 0) > 0) {
      inv.medicine -= 1;
      heal += 8;
    }
    patient.heal(heal);
    this.jobText = '🩺 +' + heal;
    this.jobFlash = 1.3;
    this.jobCd = 1.5;
    return true;
  }

  // 资源配给员：守营期间把燃料 / 修车材料送到玩家车边
  jobSupplier(dt, world) {
    const ex = world.excavator, sh = world.shelter;
    if (!ex || ex.hp <= 0 || !sh) return false;
    const inv = sh.inventory || {};
    const needFuel = ex.fuel < ex.maxFuel * 0.7 && (inv.fuel || 0) >= 3;
    const needRepair = ex.hp < ex.maxHp * 0.85 && (inv.material || 0) >= 1;
    if (!needFuel && !needRepair) return false;
    const d = Math.hypot(ex.x - this.x, ex.y - this.y);
    if (d > 3.2) {
      if (!this.route.length) this.route = this.buildRouteTo(world, { x: ex.x, y: ex.y });
      if (this.followRoute(dt, world, this.speed * 1.35)) this.route = [];
      return true;
    }
    this.route = [];
    if (this.jobCd > 0) return true;
    this.rotation = Math.atan2(ex.y - this.y, ex.x - this.x);
    if (needFuel) {
      const amount = Math.min(inv.fuel || 0, 14);
      inv.fuel = (inv.fuel || 0) - amount;
      ex.refuel(amount);
      this.jobText = '⛽ +' + Math.round(amount);
      if (world.sfxQueue) world.sfxQueue.push('refuel');
    } else {
      const amount = Math.min(inv.material || 0, 3);
      inv.material = (inv.material || 0) - amount;
      ex.repair(amount * 9);
      this.jobText = '🔧 +' + Math.round(amount * 9);
    }
    this.jobFlash = 1.5;
    this.jobCd = 7;
    return true;
  }

  // 油库告急（燃料 + 石油折算后不足 40）：外出优先找油，货也优先带汽油/石油
  fuelScarce(world) {
    const inv = world && world.shelter && world.shelter.inventory;
    if (!inv) return false;
    return (inv.fuel || 0) + (inv.oil || 0) * 1.5 < 40;
  }

  // 这次出门要搜集什么：油库告急时以汽油/石油为主，平时燃料和食物优先
  pickCarryType(world) {
    const r = Math.random();
    if (this.fuelScarce(world)) {
      if (r < 0.55) return 'fuel';
      if (r < 0.85) return 'oil';
      if (r < 0.95) return 'food';
      return 'material';
    }
    if (r < 0.26) return 'fuel';
    if (r < 0.58) return 'food';
    if (r < 0.78) return 'material';
    if (r < 0.92) return 'water';
    return 'medicine';
  }

  // 人员状态文案（供 HUD / 人员面板）
  getStatusLabel() {
    if (!this.isAlive) return '阵亡';
    if (this.isRecruited) return this.isFollowing ? '随行' : '已招募';
    switch (this.mode) {
      case 'explore': return this.route && this.route.length ? '外出搜集' : '搜寻目标';
      case 'gather': return '搜刮中';
      case 'deliver': return '返回营地';
      case 'rest': return '宿舍休息';
      case 'inbound': return '紧急回营';
      case 'shelter':
        switch (this.job) {
          case 'guard': return '守备·火力压制';
          case 'builder': return '守备·抢修营地';
          case 'medic': return '守备·救治伤员';
          default: return '守备·输送补给';
        }
      case 'rescue':
        if (this.rescueStage === 'collect') return '收集石油';
        if (this.rescueStage === 'return') return '赶回营地装油';
        return '紧急送油';
      default: return '营地待命';
    }
  }

  // 携带资源的中文名
  static resourceName(t) {
    switch (t) {
      case 'fuel': return '汽油';
      case 'oil': return '石油';
      case 'food': return '食物';
      case 'water': return '饮水';
      case 'medicine': return '药品';
      case 'material': return '材料';
      default: return '物资';
    }
  }

  // 白天的目标：油库告急找产油点 → 营地门口最近的资源 → 没搜过的建筑 → 荒野
  pickExploreTarget(world) {
    const c = world.camp || { x: 0, y: 0 };
    const baseAng = Math.atan2(this.y - c.y, this.x - c.x);
    const sameSector = (x, y) => {
      let d = Math.atan2(y - c.y, x - c.x) - baseAng;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return Math.abs(d) < 1.15;
    };
    const distCamp = (o) => Math.hypot(o.x - c.x, o.y - c.y);
    // 从列表里挑最近的 k 个，再随机一个，避免所有人挤在同一个点上
    const pickNear = (list, x, y, k) => {
      list.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
      return list[Math.floor(Math.random() * Math.min(k, list.length))];
    };
    const nodes = (world.resourceNodes || []).filter(n =>
      n && n.ready !== false && !(world.inCamp && world.inCamp(n.x, n.y, -1)));
    const nodeSpot = (n) => ({ x: n.x + 1.2, y: n.y - 0.8 });

    let spot = null;
    let nodeKind = null;

    // 1) 油库告急：先去最近的产油 / 产燃料节点补油
    if (this.fuelScarce(world)) {
      const oilNodes = nodes.filter(n => world.isFuelNode && world.isFuelNode(n.kind));
      if (oilNodes.length) {
        const n = pickNear(oilNodes, this.x, this.y, 2);
        spot = nodeSpot(n);
        nodeKind = n.kind;
      }
    }

    // 2) 在营地附近：优先采集营地门口那一圈最近的资源
    if (!spot) {
      const homeDist = Math.hypot(this.x - c.x, this.y - c.y);
      if (this.nearCamp(world) || homeDist < 20) {
        const local = nodes.filter(n => distCamp(n) < 50);
        if (local.length) {
          const gate = c.gate || { x: c.x + 19.5, y: c.y + 19.5 };
          const n = pickNear(local, gate.x, gate.y, 3);
          spot = nodeSpot(n);
          nodeKind = n.kind;
        }
      }
    }

    // 3) 同方向没搜刮过的建筑
    if (!spot) {
      const pool = [];
      if (world.buildings) {
        for (const b of world.buildings) {
          if (!b || b.searched) continue;
          const d = Math.hypot(b.x - c.x, b.y - c.y);
          if (d < 14 || d > 62) continue;
          if (!sameSector(b.x, b.y)) continue;
          pool.push(b);
        }
      }
      if (pool.length && Math.random() < 0.7) {
        const b = pool[Math.floor(Math.random() * pool.length)];
        const a = Math.random() * Math.PI * 2;
        const r = b.size * 0.6 + 1.2;
        spot = { x: b.x + Math.cos(a) * r, y: b.y + Math.sin(a) * r };
      }
    }

    // 4) 同方向的资源节点
    if (!spot) {
      const same = nodes.filter(n => distCamp(n) >= 12 && sameSector(n.x, n.y));
      if (same.length && Math.random() < (this.fuelScarce(world) ? 0.85 : 0.6)) {
        const n = same[Math.floor(Math.random() * same.length)];
        spot = nodeSpot(n);
        nodeKind = n.kind;
      }
    }

    // 5) 兜底：同一方位的一片荒野
    if (!spot || (world.inCamp && world.inCamp(spot.x, spot.y, -2))) {
      spot = null;
      for (let i = 0; i < 24; i++) {
        const a = baseAng + (Math.random() - 0.5) * 1.8;
        const d = 20 + Math.random() * 36;
        const p = world.clampToPlayArea(c.x + Math.cos(a) * d, c.y + Math.sin(a) * d);
        if (world.inCamp && world.inCamp(p.x, p.y, -4)) continue;
        spot = p;
        break;
      }
    }
    if (!spot) spot = world.clampToPlayArea(c.x + 22, c.y + 14);
    this.carryType = nodeKind ? world.carryTypeForNode(nodeKind) : this.pickCarryType(world);
    this.route = this.buildOutboundRoute(world, spot);
    this.mode = 'explore';
  }

  // 头顶状态：休息挂床、待命挂房子、带货挂对应资源图标
  renderStatus(r) {
    if (this.mode === 'rescue') {
      r.label(this.x, this.y, 1.42, this.rescueStage === 'collect' ? '🛢' : '⛽', '#8FD8FF', 16);
    } else if (this.mode === 'rest') r.label(this.x, this.y, 1.42, '🛏', '#FFD86A', 16);
    else if (this.mode === 'shelter') {
      // 夜间守备：头顶显示职业图标，一眼看清谁在抢修 / 治疗 / 守门 / 送补给
      r.label(this.x, this.y, 1.42, this.getJobIcon(), this.getJobColor(), 16);
    } else if (this.mode === 'deliver' || this.carry > 0) {
      const icon = this.carryType === 'fuel' ? '⛽'
        : this.carryType === 'oil' ? '🛢'
          : this.carryType === 'food' ? '🍖'
          : this.carryType === 'water' ? '💧'
            : this.carryType === 'medicine' ? '💊' : '📦';
      r.label(this.x, this.y, 1.42, icon, '#FFD86A', 16);
    }
    if (this.depositFlash > 0) {
      const nm = NPC.resourceName(this.lastGainType);
      r.label(this.x, this.y, 1.68, '+' + this.lastGainAmount + ' ' + nm, '#8FE08A', 15);
    }
    if (this.jobFlash > 0 && this.jobText) {
      const a = Math.min(1, this.jobFlash / 0.6);
      r.label(this.x, this.y, 1.7, this.jobText, this.getJobColor(), 15, 'rgba(14,22,26,' + (0.75 * a).toFixed(2) + ')');
    }
  }

  // 友好标识：脚下绿色光环 + 绿色人形名字，和丧尸的红色标签区分
  renderNameTag(r) {
    const p = r.worldToScreen(this.x, this.y, 0);
    const ctx = r.ctx, z = r.camZoom;
    ctx.save();
    ctx.strokeStyle = 'rgba(120,240,150,0.7)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 24 * z, 12 * z, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    const tag = (this.isRecruited ? '★ ' : '👤 ') + this.name;
    r.label(this.x, this.y, 1.2, tag, this.isRecruited ? '#FFD86A' : '#8FF0A0', 18, '#0E2A12');
  }

  takeDamage(amount) {
    this.hp -= amount;
    this.hitFlash = 0.15;
    if (this.hp <= 0) { this.hp = 0; this.isAlive = false; return true; }
    return false;
  }
  heal(amount) { this.hp = Math.min(this.maxHp, this.hp + amount); }

  // 精灵图渲染：素材缺失时返回 false，自动走下方矢量绘制
  renderSprite(r) {
    const attacking = this.attackCooldown > 0.55;
    const drawn = Sprites.draw(r, 'npc', this.x, this.y, this.z, {
      state: attacking ? 'attack' : (this.moving ? 'walk' : 'idle'),
      progress: attacking ? (0.8 - this.attackCooldown) / 0.25 : null,
      rotation: this.rotation,
      time: this.walkAnim,
      flash: this.hitFlash > 0 ? 0.8 : 0
    });
    if (!drawn) return false;

    this.renderNameTag(r);
    if (this.hp < this.maxHp) {
      r.healthBar(this.x, this.y, 1.3, this.hp, this.maxHp, 24);
    }
    this.renderStatus(r);
    return true;
  }

  render(r) {
    if (!this.isAlive) return;
    if (this.renderSprite(r)) return;
    const ctx = r.ctx;
    const p = r.worldToScreen(this.x, this.y, 0);
    const z = r.camZoom;
    const o = '#2A2318';
    const pf = this.profile;

    r.shadow(this.x, this.y, 0.28, 0.24, 0.42);

    const bob = this.moving ? Math.sin(this.walkAnim) * 1.4 : Math.sin((this.idleT || 0) * 2.0) * 0.6;
    const swing = this.moving ? Math.sin(this.walkAnim * 1.5) : 0;

    ctx.save();
    // 脚底对齐地面锚点：腿部绘制到局部 y=16，故上移 16z（此前只上移 2z，脚陷进地里 14z）
    ctx.translate(p.x, p.y - 16 * z);
    // 朝向：等距图上屏幕横向分量决定面朝左右
    const faceLeft = (Math.cos(this.rotation || 0) - Math.sin(this.rotation || 0)) < 0;
    ctx.scale(z * (faceLeft ? -1 : 1), z);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const shirt = this.hitFlash > 0 ? '#FF9C8C' : pf.color;
    const skin = this.hitFlash > 0 ? '#FFD0C4' : pf.skin;

    // 腿（深色裤子）
    ctx.strokeStyle = o;
    ctx.lineWidth = 5.2;
    ctx.beginPath();
    ctx.moveTo(-3.6, 7);
    ctx.lineTo(-3.6 - swing * 2, 16);
    ctx.moveTo(3.6, 7);
    ctx.lineTo(3.6 + swing * 2, 16);
    ctx.stroke();
    ctx.strokeStyle = '#39404A';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-3.6, 7);
    ctx.lineTo(-3.6 - swing * 2, 16);
    ctx.moveTo(3.6, 7);
    ctx.lineTo(3.6 + swing * 2, 16);
    ctx.stroke();

    // 背包（招募后出现）
    if (this.isRecruited) {
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(-9, -4 + bob, 5, 10, 2) : ctx.rect(-9, -4 + bob, 5, 10);
      ctx.fillStyle = '#7A5A3A';
      ctx.fill();
      ctx.strokeStyle = o;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // 躯干
    ctx.beginPath();
    ctx.moveTo(-7, -6 + bob);
    ctx.quadraticCurveTo(-8.4, 3 + bob, -5, 8 + bob);
    ctx.lineTo(5, 8 + bob);
    ctx.quadraticCurveTo(8.4, 3 + bob, 7, -6 + bob);
    ctx.closePath();
    ctx.fillStyle = shirt;
    ctx.fill();
    ctx.strokeStyle = o;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // 侧面暗部
    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.fillRect(2, -8, 8, 20);
    ctx.restore();

    // 手臂
    ctx.strokeStyle = o;
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(-6.4, -3 + bob);
    ctx.lineTo(-8, 5 + bob - swing * 1.6);
    ctx.moveTo(6.4, -3 + bob);
    ctx.lineTo(8, 5 + bob + swing * 1.6);
    ctx.stroke();
    ctx.strokeStyle = skin;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-6.4, -3 + bob);
    ctx.lineTo(-8, 5 + bob - swing * 1.6);
    ctx.moveTo(6.4, -3 + bob);
    ctx.lineTo(8, 5 + bob + swing * 1.6);
    ctx.stroke();

    // 脖子
    ctx.fillStyle = skin;
    ctx.fillRect(-2, -9 + bob, 4, 4);

    // 头
    ctx.beginPath();
    ctx.arc(0, -13 + bob, 6.6, 0, Math.PI * 2);
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.strokeStyle = o;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 头发
    ctx.beginPath();
    ctx.arc(0, -14 + bob, 6.9, Math.PI * 1.05, Math.PI * 1.95);
    ctx.lineTo(4.5, -10 + bob);
    ctx.quadraticCurveTo(0, -12.5 + bob, -4.5, -10 + bob);
    ctx.closePath();
    ctx.fillStyle = pf.hair;
    ctx.fill();
    ctx.strokeStyle = o;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // 眼睛
    ctx.fillStyle = '#2B2118';
    ctx.beginPath();
    ctx.arc(-2.2, -12.6 + bob, 1.05, 0, Math.PI * 2);
    ctx.arc(2.2, -12.6 + bob, 1.05, 0, Math.PI * 2);
    ctx.fill();
    // 眉
    ctx.strokeStyle = pf.hair;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-3.4, -15 + bob); ctx.lineTo(-1.2, -14.6 + bob);
    ctx.moveTo(3.4, -15 + bob); ctx.lineTo(1.2, -14.6 + bob);
    ctx.stroke();

    // 嘴
    ctx.strokeStyle = 'rgba(90,55,40,0.85)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(0, -9.6 + bob, 2, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();

    // 已招募：金色标记
    if (this.isRecruited) {
      ctx.fillStyle = '#FFD24A';
      ctx.strokeStyle = '#8A6A1E';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      const sy0 = -24 + bob;
      for (let i = 0; i < 5; i++) {
        const a1 = -Math.PI / 2 + i * (Math.PI * 2 / 5);
        const a2 = a1 + Math.PI / 5;
        ctx.lineTo(Math.cos(a1) * 4.6, sy0 + Math.sin(a1) * 4.6);
        ctx.lineTo(Math.cos(a2) * 2.0, sy0 + Math.sin(a2) * 2.0);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();

    this.renderNameTag(r);
    if (this.hp < this.maxHp) {
      r.healthBar(this.x, this.y, 1.3, this.hp, this.maxHp, 24);
    }
    this.renderStatus(r);
  }
}

module.exports = { NPC, NPC_JOBS };
