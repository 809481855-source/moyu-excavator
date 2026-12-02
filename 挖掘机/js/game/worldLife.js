// 世界更新、刷怪、天气状态机与世界查询
// 由主文件按功能块拆出：方法原样迁移，install() 挂到原型上，行为不变
const { CONFIG } = require('../engine/config.js');
const { Zombie } = require('../entities/zombie.js');
const { NPC } = require('../entities/npc.js');
const { ResourceDrop } = require('../entities/resource.js');
const { REGIONS, isSeaAt, ISLAND } = require('./worldRegions.js');

class WorldLife {
  getRandomZombieType() {
    const r = Math.random();    if (r < 0.6) return CONFIG.ZOMBIE_TYPE.NORMAL;
    if (r < 0.8) return CONFIG.ZOMBIE_TYPE.FAST;
    if (r < 0.95) return CONFIG.ZOMBIE_TYPE.TANK;
    return CONFIG.ZOMBIE_TYPE.ACID;
  }

  update(dt) {
    // 营地自动门：先算开关状态，丧尸本帧的碰撞判定要用到
    this.updateGate(dt);
    // 营地眺望塔：自动索敌丧尸群，重机枪压制
    this.updateWatchtowers(dt);
    // 更新天气
    this.updateWeather(dt);
    
    // 更新所有丧尸
    // 距离 LOD：离玩家与营地都很远的丧尸每 4 帧才跑一次 AI，
    // 把每帧的寻敌 / 避让 / 栅栏绕行开销压到约 1/4（营地攻防始终实时）。
    // 巨量尸潮时手机端再把整组 AI 降到 30Hz：移动速度不变，但寻敌/避让计算减半。
    const zCount = this.zombies.length;
    const aiStep = this.mobile && zCount > 40 ? (1 / 30) : 0;
    let runAI = true, aiDt = dt;
    if (aiStep) {
      this._zAiAcc = (this._zAiAcc || 0) + dt;
      if (this._zAiAcc < aiStep) runAI = false;
      else { aiDt = Math.min(0.08, this._zAiAcc); this._zAiAcc = 0; }
    }
    if (runAI) {
      // 空间网格：避让查询从 O(n²) 线性扫描降为邻格查询
      this.rebuildZombieGrid();
      const lodTick = (this._lodTick = ((this._lodTick || 0) + 1) & 3);
      const lodEx = this.excavator, lodCamp = this.camp;
      for (const z of this.zombies) {
        if (lodTick && !z.isBoss && !z.fleeing && lodEx) {
          const ex2 = (z.x - lodEx.x) * (z.x - lodEx.x) + (z.y - lodEx.y) * (z.y - lodEx.y);
          if (ex2 > 1600) {
            const camp2 = lodCamp ? (z.x - lodCamp.x) * (z.x - lodCamp.x) + (z.y - lodCamp.y) * (z.y - lodCamp.y) : 1e9;
            if (camp2 > 1600) continue;   // 40 格外且不在营地：跳过本帧
          }
        }
        z.update(aiDt, this);
      }
    }
    // 移除死亡的丧尸（保留尸体掉落）：单次遍历完成回调/掉落/压缩，减少 GC
    {
      let dead = null;
      let w = 0;
      for (let i = 0; i < this.zombies.length; i++) {
        const z = this.zombies[i];
        if (z.isAlive) { this.zombies[w++] = z; continue; }
        if (z.escaped) continue;   // 天亮逃走的丧尸：不计击杀、不掉落
        if (!dead) dead = [];
        dead.push(z);
      }
      if (w !== this.zombies.length) this.zombies.length = w;
      if (dead) {
        // 战报回调：任何来源的击杀（挖斗 / 履带 / 哨塔 / 居民）都能被上层统计
        if (this.onZombieKilled) {
          for (const z of dead) this.onZombieKilled(z);
        }
        for (const z of dead) {
          const drops = z.getDrops();
          for (const d of drops) this.addDrop(z.x, z.y, d.type, d.amount);
        }
      }
    }

    // 营地周边是否有丧尸（幸存者据此决定白天要不要出门）
    this.campThreat = false;
    if (this.camp) {
      let near = 0;
      for (const z of this.zombies) {
        const dx = z.x - this.camp.x, dy = z.y - this.camp.y;
        if (dx * dx + dy * dy < 196) {   // 14 格内
          near++;
          if (near >= 2) { this.campThreat = true; break; }
        }
      }
    }

    // 挖掘机野外断油 → 更新呼救状态（幸存者据此决定是否送油）
    this.updateFuelCall(dt);

    // 更新NPC
    for (const npc of this.npcs) {
      npc.update(dt, this);
    }
    this.npcs = this.npcs.filter(n => n.isAlive || n.isRecruited);  // 保留已招募的
    
    // 更新建筑
    for (const b of this.buildings) {
      b.update(dt);
    }
    this.buildings = this.buildings.filter(b => b.hp > 0);

    // 建筑特效推进（爆炸 / 燃烧 / 余烬）
    if (this.updateDestructionFx) this.updateDestructionFx(dt);
    // 废墟碎块的推挤 / 摩擦 / 旋转
    if (this.updateRubblePhysics) this.updateRubblePhysics(dt);
    // 地面血迹老化（3 分钟后消失）
    if (this.updateBloodStains) this.updateBloodStains(dt);

    // 更新资源掉落
    for (const r of this.resourceDrops) {
      r.update(dt);
    }
    this.resourceDrops = this.resourceDrops.filter(r => !r.isCollected && r.amount > 0);

    // 资源节点：挖掘机靠近自动采集，采完后原地再生
    this.updateResourceNodes(dt);
    
    // 刷新丧尸：白天不出动；尸潮期间暂停野外零散刷怪，避免数量失控（尸潮本身已足够多）
    const nightNow = this.clock == null ? true : (this.clock >= 0.6 && this.clock < 0.97);
    if (nightNow && !this.hordeActive) {
      const spawnRate = this.weather === CONFIG.WEATHER.THUNDERSTORM || this.weather === CONFIG.WEATHER.ACID_RAIN ? 2 : 1;
      this.zombieSpawnTimer -= dt * spawnRate;
      if (this.zombieSpawnTimer <= 0) {
        this.spawnZombies();
        this.zombieSpawnTimer = 10 + Math.random() * 10;
      }
    } else {
      this.zombieSpawnTimer = Math.max(this.zombieSpawnTimer, 8);
    }
    
  }

  // 营地自动门：接近即开、通过后自动关闭；只识别到丧尸时不触发
  updateGate(dt) {
    const c = this.camp;
    if (!c || !c.gate) return;
    const gx = c.gate.x, gy = c.gate.y;
    // 门洞走廊：只有真正在门框之间才视为“正在通过”
    const inDoorway = (x, y) => {
      const du = (x - c.x) + (y - c.y);
      const dv = (x - c.x) - (y - c.y);
      return Math.abs(dv - c.gateV) < c.gateHalf + 0.7 &&
        Math.abs(du - c.uMax) < 1.5;
    };

    const ex = this.excavator;
    let playerNear = false, playerInDoor = false;
    if (ex) {
      const dx = ex.x - gx, dy = ex.y - gy;
      playerNear = dx * dx + dy * dy < 30.25; // 5.5 格
      playerInDoor = inDoorway(ex.x, ex.y);
    }
    let npcNear = false, npcInDoor = false;
    for (const n of this.npcs) {
      if (!n.isAlive) continue;
      const dx = n.x - gx, dy = n.y - gy;
      if (dx * dx + dy * dy < 16) npcNear = true; // 4 格
      if (inDoorway(n.x, n.y)) { npcInDoor = true; npcNear = true; }
      if (npcNear && npcInDoor) break;
    }
    let zn = 0, znClose = 0;
    for (const z of this.zombies) {
      if (!z.isAlive) continue;
      const dx = z.x - gx, dy = z.y - gy;
      const d2 = dx * dx + dy * dy;
      if (d2 < 81) zn++;          // 9 格
      if (d2 < 20.25) znClose++;  // 4.5 格：门口近处有丧尸就绝不给幸存者开门
    }
    this.gateZombies = zn;
    this.gateFriend = playerNear || npcNear;
    const inDoor = playerInDoor || npcInDoor;

    // 挖机/门洞内的人必定触发；幸存者只要门口近处没丧尸就放行（尸潮时也来得及回营）
    const wantOpen = playerNear || playerInDoor ||
      ((npcNear || npcInDoor) && znClose === 0);

    // 已经强制关过一次后，必须离开门口区域（或真正踏入门口）才重新开门
    if (this.gateLatch) {
      if (!this.gateFriend || inDoor) this.gateLatch = false;
    }

    const active = wantOpen && !this.gateLatch;
    if (active) {
      this.gateHold = 1.0;
      if (inDoor) this.gateOpenT = 0;
      else this.gateOpenT += dt;
      // 只是停在门口旁边、并没有真正过门：超过 3 秒自动关闭并上锁
      if (this.gateOpenT > 3.0 && !inDoor) {
        this.gateLatch = true;
        this.gateOpenT = 0;
        this.gateHold = 0;
      }
    } else {
      this.gateHold = Math.max(0, this.gateHold - dt);
      if (!this.gateFriend) this.gateOpenT = 0;
    }

    const target = ((active && !this.gateLatch) || this.gateHold > 0) ? 1 : 0;
    const cur = this.gateOpen || 0;
    const speed = target > cur ? 2.8 : 3.8; // 关得比开快，避免门长时间敞开
    if (cur < target) this.gateOpen = Math.min(target, cur + speed * dt);
    else if (cur > target) this.gateOpen = Math.max(target, cur - speed * dt);
  }

  // ============================================================
  // 挖掘机断油（营地内外都算）：发呼救 → 营地派人送汽油（油库见底先去采石油）
  // ============================================================
  updateFuelCall(dt) {
    const ex = this.excavator, sh = this.shelter;
    if (this.fuelCallCD > 0) this.fuelCallCD -= dt;
    if (!ex || !sh || ex.hp <= 0) return;

    const call = this.fuelCall;
    if (!call) {
      // 只要开不动就呼救：营地内由居民直接把油扛到车边
      const stranded = ex.fuel <= 0.6;
      // 营地内补给不算“野外白拿油”，冷却只管野外呼救，避免尸潮中被冷却卡住
      const inCampNow = !!(this.camp && this.inCamp(ex.x, ex.y, 1));
      const cooling = !inCampNow && this.fuelCallCD > 0;
      if (!stranded || cooling) { this.fuelCallDelay = 0; return; }
      this.fuelCallDelay = (this.fuelCallDelay || 0) + dt;
      if (this.fuelCallDelay < 1.2) return;
      this.fuelCallDelay = 0;
      this.fuelCall = { x: ex.x, y: ex.y, t: 0, retry: 0, assignee: null, nightNoted: false };
      this.fuelMsg.push('🆘 挖掘机没油了，向营地发出呼救！');
      this.sfxQueue.push('low_fuel');
      return;
    }

    call.t += dt;
    call.x = ex.x;
    call.y = ex.y;
    if (call.retry > 0) call.retry -= dt;

    // 送油的人倒下或半路被招募走：呼救继续，换人
    const who = call.assignee;
    if (who && (!who.isAlive || who.isRecruited)) {
      if (!who.isAlive) this.fuelMsg.push('⚠️ 送油的幸存者倒下了，呼救继续');
      if (who.fuelLoad > 0) {
        sh.inventory.fuel = (sh.inventory.fuel || 0) + who.fuelLoad;
        who.fuelLoad = 0;
      }
      call.assignee = null;
      call.retry = 12;
    }

    // 尸潮围营时没人出得去（车在营地内则照送，不用出大门）
    const callInCamp = !!(this.camp && this.inCamp(call.x, call.y, 0));
    if (!call.assignee && this.hordeActive && !callInCamp && !call.nightNoted && call.t > 6) {
      call.nightNoted = true;
      this.fuelMsg.push('⚠️ 营地被尸潮围住，天亮后再派人送油');
    }

    // 玩家自己补上了油 → 撤销呼救
    if (ex.fuel > 6) {
      this.fuelCall = null;
      this.fuelMsg.push('✅ 挖掘机已脱困，呼救取消');
    }
  }

  // 从营地油库取油送货：燃料优先，不够再用石油折算（有提炼损耗）
  drawFuelForRescue(max) {
    const inv = this.shelter && this.shelter.inventory;
    if (!inv) return 0;
    let got = Math.min(inv.fuel || 0, max);
    inv.fuel = Math.max(0, (inv.fuel || 0) - got);
    if (got < max) {
      const use = Math.min(inv.oil || 0, (max - got) / 1.5);
      inv.oil = Math.max(0, (inv.oil || 0) - use);
      got += use * 1.5;
    }
    return got;
  }

  // 最近的、还能采的产油节点（油页岩 / 油罐车 / 坦克残骸 / 电池组）
  findOilNode(x, y) {
    let best = null, bd = Infinity;
    for (const n of this.resourceNodes || []) {
      if (!n.ready || !this.isFuelNode(n.kind)) continue;
      const d = (n.x - x) * (n.x - x) + (n.y - y) * (n.y - y);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  // 幸存者把汽油送到挖掘机
  deliverFuel(ex, npc, amount) {
    if (!ex || !(amount > 0)) return;
    ex.refuel(amount);
    this.fuelCall = null;
    this.fuelCallCD = 90;
    this.fuelMsg.push('⛽ ' + npc.name + ' 送来 ' + Math.round(amount) + ' 汽油，挖掘机重新打着了火');
    this.sfxQueue.push('refuel');
  }

  // 营地门口的眺望塔：塔顶重机枪点射射程内的丧尸群
  //  - 射程只覆盖大门前一段距离，远处的丧尸打不到
  //  - 重机枪连射：一次点射 5 发，打完短暂换弹冷却
  //  - 射击轨迹进 this.towerShots 供渲染层画曳光弹，音效进 this.sfxQueue
  updateWatchtowers(dt) {
    if (!this.towerShots) this.towerShots = [];
    const towers = this.campStructures;
    if (!towers || !towers.length) return;
    const range = 9;           // 门前覆盖范围（世界格）：只守门口一段，不再全图点杀
    const burstSize = 5;       // 一个点射的弹数
    const shotDamage = 5;      // 单发压制伤害（原 16：一个人守营就能被哨塔全清，难度过低）
    // 有人操炮（车停在营地内）时全速射击；车不在营地时只剩半速自动点射
    const manned = !!(this.camp && this.excavator && this.inCamp(this.excavator.x, this.excavator.y, 2));
    for (const s of towers) {
      if (!s || s.kind !== 'guard') continue;
      if (s.towerCd == null) s.towerCd = Math.random() * 0.4;
      if (s.towerBurst == null) s.towerBurst = 0;
      if (s.towerFlash > 0) s.towerFlash -= dt;
      s.towerCd -= dt;
      if (s.towerCd > 0) continue;

      let target = null, best = Infinity;
      for (const z of this.zombies) {
        if (!z.isAlive) continue;
        const d = Math.hypot(z.x - s.x, z.y - s.y);
        if (d < range && d < best) { best = d; target = z; }
      }
      if (!target) { s.towerBurst = 0; s.towerCd = 0.24; continue; }

      s.towerAim = Math.atan2(target.y - s.y, target.x - s.x);
      s.towerFlash = 0.08;

      // 范围伤害：弹着点附近一起压制
      for (const z of this.zombies) {
        if (!z.isAlive) continue;
        if (Math.hypot(z.x - target.x, z.y - target.y) <= 0.9) z.takeDamage(shotDamage);
      }

      this.towerShots.push({
        x0: s.x, y0: s.y, z0: 3.0,
        x1: target.x, y1: target.y,
        life: 0.12, max: 0.12
      });
      if (this.towerShots.length > 24) this.towerShots.shift();
      this.sfxQueue.push('turret');

      // 连射节奏：弹间隔 0.075 秒；一轮打空后换弹冷却
      s.towerBurst++;
      if (s.towerBurst >= burstSize) {
        s.towerBurst = 0;
        s.towerCd = manned ? (0.95 + Math.random() * 0.35) : (1.9 + Math.random() * 0.7);
      } else {
        s.towerCd = manned ? 0.075 : 0.15;
      }
    }

    for (const sh of this.towerShots) sh.life -= dt;
    this.towerShots = this.towerShots.filter(sh => sh.life > 0);
  }

  // 营地外随机刷怪点：以营地为圆心取一环，绝不落在营地围栏内
  randomSpawnOutsideCamp(minR, maxR, tries = 40, allSides = false) {
    const c = this.camp || { x: 0, y: 0 };
    const half = this.width / 2 - 4;
    for (let i = 0; i < tries; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = minR + Math.random() * Math.max(0.1, maxR - minR);
      const p = this.clampToPlayArea(c.x + Math.cos(a) * d, c.y + Math.sin(a) * d);
      if (!allSides && p.x + p.y < 2) continue;  // 普通刷怪避开营地背后的山脚
      if (Math.abs(p.x) > half || Math.abs(p.y) > half) continue;
      if (this.inCamp(p.x, p.y, -3)) continue; // 围栏外留出安全间距（负值 = 向外扩张）
      return p;
    }
    return null;
  }

  spawnZombieAt(x, y, type) {
    // 先夹回可活动区域，再检查营地：营地内禁止刷怪，
    // 落在围栏里（以及被山脚推回营地）的一律改到大门外，让它们从外面进来
    let p = this.clampToPlayArea(x, y);
    if (this.camp && this.inCamp(p.x, p.y, 0)) {
      const c = this.camp;
      const dv = Math.max(-c.gateHalf, Math.min(c.gateHalf, (p.x - c.x) - (p.y - c.y)));
      const u = c.uMax + 5;
      p = this.clampToPlayArea(c.x + (u + dv) / 2, c.y + (u - dv) / 2);
    }
    // 落在建筑占地内的刷怪点整体偏移到空地，避免出生即穿模
    if (this.pointInBuilding && this.pointInBuilding(p.x, p.y, 0.8)) {
      const b = this.buildings.find(bb => {
        const rot = -(bb.rotation || 0);
        const dx = p.x - bb.x, dy = p.y - bb.y;
        const cs = Math.cos(rot), sn = Math.sin(rot);
        return Math.abs(dx * cs - dy * sn) < bb.sx / 2 + 0.8 &&
               Math.abs(dx * sn + dy * cs) < bb.sy / 2 + 0.8;
      });
      if (b) {
        const ang = Math.atan2(p.y - b.y, p.x - b.x) || 0.7;
        const rad = Math.max(b.sx, b.sy) / 2 + 1.6;
        p = this.clampToPlayArea(b.x + Math.cos(ang) * rad, b.y + Math.sin(ang) * rad);
      }
    }
    const z = new Zombie(p.x, p.y, type || this.getRandomZombieType());
    this.zombies.push(z);
    return z;
  }

  // 可活动区域：世界边界内（营地已移到海岛正中，不再有山体阻挡）
  clampToPlayArea(x, y) {
    const half = this.width / 2 - 1;
    x = Math.max(-half, Math.min(half, x));
    y = Math.max(-half, Math.min(half, y));
    // 海岛：海面不可通行，逐格回推到最近的沙滩/陆地
    const land = this.seaClamp(x, y);
    return land;
  }

  // 把坐标从海里拉回岛上（朝海岛中心方向回推，海岸线按噪声起伏）
  seaClamp(x, y) {
    let guard = 0;
    while (isSeaAt(x, y) && guard++ < 32) {
      x = ISLAND.cx + (x - ISLAND.cx) * 0.985;
      y = ISLAND.cy + (y - ISLAND.cy) * 0.985;
    }
    return { x, y };
  }

  // 实体误入海里时拉回岸边（挖掘机 / 载具用）
  keepOnLand(e) {
    if (!e || !isSeaAt(e.x, e.y)) return false;
    const p = this.seaClamp(e.x, e.y);
    e.x = p.x;
    e.y = p.y;
    return true;
  }

  spawnZombies() {
    const cap = Math.round(30 * this.scale * 0.8);   // 上限随地图面积放宽（同时兼顾性能）
    if (this.zombies.length > cap) return;

    const count = 1 + Math.floor(Math.random() * 3);
    const ringMax = Math.max(38, this.width * 0.42);
    for (let i = 0; i < count; i++) {
      // 城区 / 小镇 / 工业区是刷怪热点，其余时候围绕营地外围游荡
      if (Math.random() < 0.62) {
        const hot = REGIONS.filter(rg => (rg.zombies || 0) >= 5);
        if (hot.length) {
          const rg = hot[Math.floor(Math.random() * hot.length)];
          const p = this.randomPointInRegionSafe(rg, 30);
          if (p) { this.zombies.push(new Zombie(p.x, p.y, this.getRandomZombieType())); continue; }
        }
      }
      // 只在营地外的荒野刷新，围绕围栏外一圈，慢慢摸向大门
      const p = this.randomSpawnOutsideCamp(30, ringMax);
      if (p) this.zombies.push(new Zombie(p.x, p.y, this.getRandomZombieType()));
    }
  }

  // ============================================================
  // 天气系统：类型选择 → 强度淡入淡出 → 风 → 闪电
  // ============================================================
  updateWeather(dt) {
    const CW = CONFIG.WEATHER;
    const wx = this.wx;
    wx.flash = Math.max(0, wx.flash - dt * 2.6);
    if (this.lastThunder > 0) this.lastThunder -= dt;

    // 恶劣天气暂时关闭：强制回到晴天（蓝天白云），天气系统本身照常运转
    if (CONFIG.HARSH_WEATHER_OFF) {
      this.weather = CW.CLEAR;
      wx.target = CW.CLEAR;
      wx.flash = 0;
      wx.bolt = null;
      this.visibilityFactor = 1;
    }

    // 外部直接改 weather（例如沙暴事件）时同步目标
    if (this.weather !== wx.target) {
      wx.target = this.weather;
      wx.timer = Math.max(wx.timer, 22);
    }

    // 过渡：先淡出，切换类型，再淡入
    if (wx.type !== wx.target) {
      wx.k = Math.max(0, wx.k - dt * 0.9);
      if (wx.k <= 0.001) {
        wx.type = wx.target;
        this.weather = wx.type;
      }
    } else {
      wx.k = Math.min(1, wx.k + dt * 0.6);
    }

    // 目标天气倒计时（只在完全淡入后计时）
    wx.timer -= dt;
    if (wx.timer <= 0 && wx.type === wx.target && wx.k >= 0.995) {
      const night = this.clock != null && (this.clock > 0.66 || this.clock < 0.06);
      const pool = CONFIG.HARSH_WEATHER_OFF ? [[CW.CLEAR, 100]] : [
        [CW.CLEAR, 26], [CW.CLEAR, 22],
        [CW.CLOUDY, 18],
        [CW.SANDSTORM, 16],
        [CW.RAIN, night ? 20 : 14],
        [CW.THUNDERSTORM, night ? 18 : 10],
        [CW.ACID_RAIN, 5],
        [CW.SNOW, 4]
      ];
      let total = 0;
      for (const p of pool) total += p[1];
      let r = Math.random() * total, pick = CW.CLEAR;
      for (const p of pool) { r -= p[1]; if (r <= 0) { pick = p[0]; break; } }
      this.weather = pick;
      wx.target = pick;
      wx.timer = 32 + Math.random() * 38;
      if (this.weather !== CW.CLEAR) this.weatherTimer = wx.timer;
    }

    // 风力：沙暴最强，雷暴次之，晴天微风
    const windTarget = wx.type === CW.SANDSTORM ? 1.7
      : wx.type === CW.THUNDERSTORM ? 1.2
        : wx.type === CW.RAIN ? 0.6
          : wx.type === CW.SNOW ? 0.45
            : wx.type === CW.CLOUDY ? 0.35 : 0.2;
    wx.wind += (windTarget - wx.wind) * Math.min(1, dt * 0.7);

    // 雷暴闪电（随机间隔，带分叉）
    if (wx.type === CW.THUNDERSTORM && wx.k > 0.35) {
      wx.nextBolt -= dt;
      if (wx.nextBolt <= 0) {
        wx.nextBolt = 3.5 + Math.random() * 6.5;
        wx.flash = 1;
        wx.bolt = this.makeBolt();
        this.lastThunder = 0.3;
      }
    }

    // 能见度：沙暴/雷暴会降低（供丧尸感知与 HUD 使用）
    const K = wx.k;
    if (wx.type === CW.SANDSTORM) this.visibilityFactor = 1 - 0.42 * K;
    else if (wx.type === CW.THUNDERSTORM) this.visibilityFactor = 1 - 0.2 * K;
    else if (wx.type === CW.RAIN || wx.type === CW.ACID_RAIN) this.visibilityFactor = 1 - 0.1 * K;
    else this.visibilityFactor = 1;
  }

  // 生成一条闪电折线（归一化坐标）
  makeBolt() {
    const pts = [[0.2 + Math.random() * 0.6, 0]];
    let x = pts[0][0], y = 0;
    while (y < 0.95) {
      y += 0.06 + Math.random() * 0.07;
      x += (Math.random() - 0.5) * 0.1;
      x = Math.max(0.05, Math.min(0.95, x));
      pts.push([x, y]);
    }
    const branch = [];
    for (let i = 1; i < pts.length - 2; i += 2) {
      if (Math.random() < 0.55) {
        branch.push([
          [pts[i][0], pts[i][1]],
          [pts[i][0] + (Math.random() - 0.5) * 0.16, pts[i][1] + 0.07 + Math.random() * 0.1]
        ]);
      }
    }
    return { pts, branch };
  }

  getTileAt(wx, wy) {
    const tx = Math.floor(wx);
    const ty = Math.floor(wy);
    if (this.tiles[ty] && this.tiles[ty][tx]) {
      return this.tiles[ty][tx];
    }
    return null;
  }

  findBuildingAt(wx, wy) {
    for (const b of this.buildings) {
      const dx = wx - b.x;
      const dy = wy - b.y;
      if (Math.abs(dx) < b.size / 2 + 0.3 && Math.abs(dy) < b.size / 2 + 0.3) {
        return b;
      }
    }
    return null;
  }

  removeBuilding(building) {
    const idx = this.buildings.indexOf(building);
    if (idx >= 0) {
      this.buildings.splice(idx, 1);
      const rubble = {
        x: building.x, y: building.y,
        r: Math.min(2.6, building.size * 0.34),
        seed: Math.random() * 10
      };
      // 废墟碎块是独立的动态刚体，可被车辆推开
      if (this.ensureRubbleChunks) this.ensureRubbleChunks(rubble);
      this.rubble.push(rubble);
      // 建筑彻底倒塌：按建筑类型产出末日生存资源（不可逆，建筑从此消失）
      const BUILDING_LOOT = {
        warehouse: { material: [10, 18], tool: [0, 2] },
        garage: { material: [6, 10], fuel: [2, 4] },
        diner: { food: [6, 10], water: [4, 8], noodle: [1, 3] },
        shop: { food: [5, 9], water: [4, 8], noodle: [2, 4] },
        supermarket: { food: [8, 14], water: [6, 10], noodle: [2, 5] },
        clinic: { medicine: [4, 8], material: [3, 5] },
        gas_station: { fuel: [6, 12], oil: [4, 8] },
        fuel_cistern: { oil: [8, 14], fuel: [4, 8] },
        refinery: { oil: [12, 20], fuel: [6, 12] },
        pesticide_depot: { material: [6, 10], medicine: [1, 3] },
        supply_truck: { material: [6, 10], food: [3, 6], medicine: [1, 3] },
        school_bus: { material: [4, 8], food: [2, 4] },
        house_ruin: { material: [5, 9] },
        stack: { material: [8, 14] },
        airplane_fuselage: { material: [8, 14], medicine: [1, 3] },
        highspeed_rail: { material: [8, 14], food: [2, 4] },
        bunker: { material: [12, 20], medicine: [3, 6], fuel: [2, 5] }
      };
      const table = {};
      const base = BUILDING_LOOT[building.type] || { material: [4, 8] };
      for (const k in base) table[k] = base[k].slice();
      // 没搜刮过的隐藏物资一并炸出来
      if (building.hasHiddenResources && !building.searched && building.lootTable) {
        for (const k in building.lootTable) {
          const rg = building.lootTable[k];
          if (!Array.isArray(rg)) continue;
          table[k] = table[k]
            ? [table[k][0] + rg[0], table[k][1] + rg[1]]
            : rg.slice();
        }
      }
      const scale = 0.8 + Math.min(2.2, building.size * 0.12);
      const loot = [];
      for (const type in table) {
        const rg = table[type];
        const min = Math.max(0, Math.round(rg[0] * scale));
        const max = Math.max(min, Math.round(rg[1] * scale));
        const amount = min + Math.floor(Math.random() * (max - min + 1));
        if (amount <= 0) continue;
        loot.push({ type: type, amount: amount });
        this.resourceDrops.push(new ResourceDrop(
          building.x + (Math.random() - 0.5) * 1.8,
          building.y + (Math.random() - 0.5) * 1.8,
          type,
          amount
        ));
      }
      // 大建筑彻底倒塌：爆炸 + 持续燃烧 + 浓烟
      if (this.spawnDestructionFx) {
        this.spawnDestructionFx(building.x, building.y,
          Math.max(2.4, (building.size || 3) * 0.9), {
            explosive: true,
            burnTime: 26 + Math.min(12, (building.size || 3) * 2)
          });
      }
      if (!this.destroyEvents) this.destroyEvents = [];
      this.destroyEvents.push({
        x: building.x, y: building.y, kind: building.type,
        tree: false, building: true, label: building.name, loot: loot,
        explosion: true, size: building.size
      });
    }
  }

  getBuildingsInRange(wx, wy, range) {
    return this.buildings.filter(b => {
      const dx = wx - b.x;
      const dy = wy - b.y;
      return Math.sqrt(dx * dx + dy * dy) < range + b.size;
    });
  }

  // 丧尸空间网格：每轮 AI 前重建一次，避让/范围查询只扫邻格。
  // 巨量尸潮下把 O(n²) 的逐对距离计算降为接近 O(n)。
  rebuildZombieGrid() {
    const CELL = 2.4;
    let grid = this._zGrid;
    if (!grid) grid = this._zGrid = new Map();
    else grid.clear();
    for (let i = 0; i < this.zombies.length; i++) {
      const z = this.zombies[i];
      if (!z.isAlive) continue;
      // 世界坐标约 ±300，加偏移后压成一个数字 key，避免字符串 key 的分配开销
      const key = (Math.floor(z.x / CELL) + 512) * 4096 + (Math.floor(z.y / CELL) + 512);
      const arr = grid.get(key);
      if (arr) arr.push(z);
      else grid.set(key, [z]);
    }
    this._zGridCell = CELL;
  }

  getZombiesInRange(wx, wy, range) {
    const grid = this._zGrid, cell = this._zGridCell;
    if (!grid || !cell || !grid.size) {
      return this.zombies.filter(z => {
        const dx = wx - z.x;
        const dy = wy - z.y;
        return Math.sqrt(dx * dx + dy * dy) < range;
      });
    }
    const out = [];
    const r2 = range * range;
    const x0 = Math.floor((wx - range) / cell), x1 = Math.floor((wx + range) / cell);
    const y0 = Math.floor((wy - range) / cell), y1 = Math.floor((wy + range) / cell);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const arr = grid.get((cx + 512) * 4096 + (cy + 512));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const z = arr[i];
          const dx = wx - z.x, dy = wy - z.y;
          if (dx * dx + dy * dy < r2) out.push(z);
        }
      }
    }
    return out;
  }

  getZombiesInCone(cx, cy, range, direction, halfAngle) {
    return this.zombies.filter(z => {
      const dx = z.x - cx;
      const dy = z.y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > range || dist < 0.1) return false;
      const angle = Math.atan2(dy, dx);
      let diff = angle - direction;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      return Math.abs(diff) < halfAngle;
    });
  }

  // 天亮：阳光出来，所有丧尸与掠夺者放弃进攻，背向基地四散逃窜
  fleeAllZombies() {
    for (let i = 0; i < this.zombies.length; i++) {
      const z = this.zombies[i];
      if (!z.isAlive || z.escaped) continue;
      z.fleeing = true;
      z.target = null;
      z._fleeDir = null;
      z._fleeT = 6 + Math.random() * 7;
      z.attackTimer = 0;
    }
  }

  findNearestTarget(wx, wy) {
    // 直接逐个比较，不再每只丧尸每帧新建 targets 数组
    let nearest = null;
    let nearestDist = Infinity;
    const consider = (t) => {
      const dx = wx - t.x;
      const dy = wy - t.y;
      const d = dx * dx + dy * dy;
      if (d < nearestDist) { nearestDist = d; nearest = t; }
    };
    if (this.excavator) consider(this.excavator);
    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      if (npc.isAlive) consider(npc);
    }
    if (this.shelter) consider(this.shelter);
    return nearest;
  }

  spawnResourceDrop(x, y, type, amount) {
    this.resourceDrops.push(new ResourceDrop(x, y, type, amount));
  }

  // 丧尸死亡掉落：同一小片区域同类掉落过多时合并，避免门口堆满图标
  addDrop(x, y, type, amount) {
    let best = null, bestD = 100; // 10 格内
    let count = 0;
    for (const d of this.resourceDrops) {
      if (d.isCollected || d.type !== type) continue;
      const dx = d.x - x, dy = d.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < 100) {
        count++;
        if (d2 < bestD) { bestD = d2; best = d; }
      }
    }
    if (best && count >= 6) {
      const merged = Math.min(Math.max(0, 20 - best.amount), amount);
      if (merged > 0) {
        best.amount += merged;
        best.lifetime = 0;
        amount -= merged;
        if (amount <= 0) return best;
      }
    }
    const drop = new ResourceDrop(x, y, type, amount);
    this.resourceDrops.push(drop);
    return drop;
  }

  // 查找挖掘机范围内的资源并拾取
  pickupNearbyResources(excavator, range = 1.5) {
    const picked = [];
    for (const r of this.resourceDrops) {
      const dx = r.x - excavator.x;
      const dy = r.y - excavator.y;
      if (Math.sqrt(dx * dx + dy * dy) < range) {
        const before = r.amount;
        if (excavator.pickupResource(r)) {
          picked.push({ type: r.type, amount: before - r.amount });
        }
      }
    }
    return picked;
  }

}

module.exports = { install(Target) {
  const src = WorldLife.prototype;
  const keys = Object.getOwnPropertyNames(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'constructor') Target.prototype[k] = src[k];
  }
} };
