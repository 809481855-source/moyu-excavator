// 由 gameManager.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI, QUESTS, REWARD_ICON } = require('../ui/uiTheme.js');
const { CONFIG, GameState } = require('../engine/config.js');
const { normAngle } = require('../engine/util.js');
const { IsometricRenderer, TILE_W, TILE_H } = require('../engine/renderer.js');
const { AudioEngine } = require('../engine/audio.js');
const { World } = require('./world.js');
const { Excavator } = require('../entities/excavator.js');
const { Shelter } = require('../entities/shelter.js');
const { Building } = require('../entities/building.js');
const { NPC } = require('../entities/npc.js');
const { ResourceDrop } = require('../entities/resource.js');
const { Zombie } = require('../entities/zombie.js');
const { Raider } = require('../entities/raider.js');
// ============================================================
// 世界模拟循环：昼夜 / 波次 / 首领 / 事件 / 画质
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  // ========================================================
  // 昼夜循环 / 夜袭
  // ========================================================
  updateDayNight(dt) {
    const shelter = this.world.shelter;
    // 昼夜切换横幅：淡入 → 停留 → 淡出，结束后自动清除
    if (this.phaseBanner) {
      this.phaseBanner.t += dt;
      if (this.phaseBanner.t >= this.phaseBanner.dur) this.phaseBanner = null;
    }
    // 进入游戏 5 秒后提示天亮（读档在夜间时不弹，避免与「天黑了」冲突）
    if (this._introDawnT > 0) {
      this._introDawnT -= dt;
      if (this._introDawnT <= 0 && !this.nightStarted && this.clock < 0.6) this.showPhaseBanner('dawn');
    }
    this.clock += dt / this.dayLength;
    if (this.clock >= 1) {
      this.clock -= 1;
      this.nightStarted = false;
      shelter.day++;
      // 存活天数按实际天数计数：原先每次跨天 +1，导致「存活到第 5 天」要熬到第 6 天才算完成
      this.questCounts = this.questCounts || {};
      this.questCounts.day = shelter.day;
      this.syncQuestProgress();
      this._watchWarned = false;
      const before = { ...shelter.inventory };
      const daily = shelter.consumeDaily();
      const produced = shelter.produceDaily();
      const lostW = Math.max(0, before.water - shelter.inventory.water);
      const lostF = Math.max(0, before.food - shelter.inventory.food);
      let msg = '🌅 第 ' + shelter.day + ' 天 · 消耗 水' + lostW + ' 食物' + lostF;
      if (daily && daily.noodleUsed > 0) msg += ' · 泡面顶粮' + daily.noodleUsed;
      if (produced) msg += ' · 居民采集 建材' + produced.material + ' 食物' + produced.food;
      const treated = shelter.treatDaily();
      if (treated && treated.healed > 0) {
        msg += ' · 医疗室治疗' + treated.healed + '人(+' + treated.heal + ')';
      }
      const short = shelter.applyShortage();
      if (short) {
        msg += short.hungry && short.thirsty ? ' · ⚠ 断粮断水，居民体力下降'
          : (short.hungry ? ' · ⚠ 断粮，居民体力下降' : ' · ⚠ 断水，居民体力下降');
      }
      // 修理厂：每天自动修复挖掘机
      const rep = shelter.modules.repairShop;
      if (rep && rep.built && this.world.excavator) {
        const ex0 = this.world.excavator;
        if (ex0.hp < ex0.maxHp) {
          const fix = Math.round(ex0.maxHp * 0.2 * rep.level);
          ex0.repair(fix);
          msg += ' · 修理厂修复' + fix;
        }
      }
      // 无线电塔：每天标记一批未搜刮的高价值目标
      const radio = shelter.modules.radioTower;
      if (radio && radio.built) {
        const pool = this.world.buildings.filter(b => !b.searched);
        const n = Math.min(pool.length, radio.level + 1);
        for (let i = 0; i < n; i++) {
          const idx = Math.floor(Math.random() * pool.length);
          const b = pool.splice(idx, 1)[0];
          this.markers.push({ x: b.x, y: b.y, icon: '📡', label: '情报：' + b.name, life: 60, max: 60 });
        }
        if (n > 0) msg += ' · 无线电塔标记 ' + n + ' 处';
      }
      this.audio.play('dawn');
      this.toast(msg, 3.2);
      this.showPhaseBanner('dawn');
      this.saveGame();
    }
    this.renderer.setClock(this.clock);
    if (this.questFlash > 0) this.questFlash -= dt;

    // 瞭望塔：尸潮到来前的提前预警
    if (this.clock >= 0.6 && this.clock < 0.66 && !this._watchWarned) {
      const wt = this.world.shelter.modules.watchtower;
      if (wt && wt.built) {
        this._watchWarned = true;
        this.toast('🔭 瞭望塔：地平线扬起尘土，今夜尸潮将分批压上，第一批约 40 只', 3.2);
      }
    }
    // 天黑 → 尸潮
    if (!this.nightStarted && this.clock >= 0.66 && this.clock < 0.97) {
      this.nightStarted = true;
      this.startWave();
      this.showPhaseBanner('night');
    }
    // 天亮 → 收工：丧尸怕光，交给 endWave 标记为四散逃跑，不能立即清空
    if (this.nightStarted && this.clock >= 0.97) {
      if (this.wave.active) this.endWave(true);
    }
    this.updateWave(dt);
    // 供 NPC 判断是否该回营地躲避
    if (this.world) this.world.hordeActive = this.wave.active;
  },
  // 昼夜切换提示横幅（天亮 / 天黑）
  showPhaseBanner(kind) {
    const night = kind === 'night';
    this.phaseBanner = {
      kind: night ? 'night' : 'dawn',
      t: 0,
      dur: night ? 3.4 : 2.8,
      title: night ? '天黑了' : '天亮了',
      sub: night ? '丧尸潮来袭，保护营地！' : '快去收集资源吧！'
    };
  },
  // 距天亮剩余秒数（仅在夜间有效）
  nightRemainSeconds() {
    if (!this.nightStarted || this.clock == null || !this.dayLength) return 0;
    if (this.clock >= 0.97 || this.clock < 0.66) return 0;
    return Math.max(0, (0.97 - this.clock) * this.dayLength);
  },
  startWave() {
    const day = this.world.shelter.day;
    const mobile = !!this.phonePerf;
    const boss = day >= 3 && day % 3 === 0;
    // 整夜无限分批：40 → 60 → 120 → 180 → 200，第 5 批起固定 200，直到天亮
    this.wave = {
      active: true,
      batch: 0, batchSize: 0, left: 0, batchActive: false, batchTimer: 0, spawnTimer: 0,
      spawned: 0, killed: 0, total: 0,
      boss, bossSpawned: false,
      raiderLeft: day >= 2 ? 1 + Math.floor((day - 2) / 2) : 0,
      raiderTimer: 14 + Math.random() * 8,
      alarmT: 5.5, alarm: 1, flash: 1
    };
    // 并发硬上限：手机 120、桌面 200，配合分块投放与 LOD 控制发热
    this.world.hordeCap = mobile ? 120 : 200;
    this.world.hordeTotal = 0;
    // 手机端进入尸潮时先把画质压一档，避免巨量丧尸瞬间把帧时间打爆
    if (mobile && this.renderer && this.renderer.quality > 0.6) {
      this.renderer.quality = 0.6;
    }
    this.audio.play('siren');
    this.toast(boss
      ? '🚨 红屏警报：尸王今夜率尸潮分批围城，第一批 40 只！'
      : '🚨 红屏警报：今夜尸潮分批压上，第一批 40 只，直到天亮！', 4);
    this.shake = Math.max(this.shake, boss ? 14 : 10);
    // 第一批立即开始投放
    this.startNextBatch(true);
  },
  updateWave(dt) {
    const w = this.wave;
    if (!w || !w.active) return;
    const day = this.world.shelter.day;

    // 起波 / 新批次的强闪光快速衰减，但保留红色底噪由 HUD 持续绘制
    w.flash = Math.max(0, (w.flash || 0) - dt * 1.35);
    // 长期警报：整夜每隔几秒拉响一次，配合 HUD 红屏提醒营地处于围攻状态
    w.alarmT = (w.alarmT == null ? 0 : w.alarmT) - dt;
    if (w.alarmT <= 0) {
      w.alarmT = 5.5;
      w.flash = Math.max(w.flash || 0, 0.7);
      this.audio.play('siren');
    }

    this.spawnRaiders(dt);

    // 持续分批进攻，直到天亮：批次数量不限，场上满了就等玩家清出位子再继续投放
    if (w.batchActive && (w.left || 0) > 0) {
      w.spawnTimer = (w.spawnTimer == null ? 0 : w.spawnTimer) - dt;
      if (w.spawnTimer <= 0) {
        // 分小块投放，避免 200 只同帧出生造成卡顿；手机端每块更小
        const chunk = this.phonePerf ? 6 : 10;
        const n = Math.min(w.left, chunk);
        let spawned = 0;
        for (let i = 0; i < n; i++) {
          if (this.spawnWaveZombie()) spawned++;
        }
        if (spawned > 0) {
          w.left -= spawned;
          w.spawned = (w.spawned || 0) + spawned;
          w.total = (w.total || 0) + spawned;
          if (this.world) this.world.hordeTotal = w.spawned;
          w.spawnTimer = 0.14;
          if (w.left <= 0) {
            // 本批投放完毕，短暂喘息后下一批继续压上
            w.batchActive = false;
            w.batchTimer = Math.max(3.5, 6.5 - day * 0.15);
          }
        } else {
          // 场上尸潮已到并发上限：稍后重试，直到玩家清出空间
          w.spawnTimer = 0.5;
        }
      }
    } else if (!w.batchActive) {
      w.batchTimer = (w.batchTimer == null ? 0 : w.batchTimer) - dt;
      if (w.batchTimer <= 0) this.startNextBatch(false);
    }
  },
  // 下一批尸潮：40 → 60 → 120 → 180 → 200，第 5 批起固定 200，直到天亮
  startNextBatch(silent) {
    const w = this.wave;
    if (!w || !w.active) return;
    const plan = [40, 60, 120, 180, 200];
    w.batch = (w.batch || 0) + 1;
    w.batchSize = plan[Math.min(w.batch - 1, plan.length - 1)];
    w.left = w.batchSize;
    w.batchActive = true;
    w.spawnTimer = 0;
    w.flash = Math.max(w.flash || 0, silent ? 0.55 : 0.85);
    // 尸王在第 3 批随尸潮压上
    if (w.boss && !w.bossSpawned && w.batch >= 3) {
      w.bossSpawned = true;
      this.spawnBoss();
    }
    if (!silent) {
      this.audio.play('siren');
      this.toast('🚨 第 ' + w.batch + ' 批尸潮：' + w.batchSize + ' 只丧尸从四面压向营地！', 3);
      this.shake = Math.max(this.shake, 8);
    }
  },
  // 邪恶势力：趁夜成组摸向营地，优先抢补给
  spawnRaiders(dt) {
    const w = this.wave;
    if (!w || !(w.raiderLeft > 0)) return;
    w.raiderTimer = (w.raiderTimer == null ? 18 : w.raiderTimer) - dt;
    if (w.raiderTimer > 0) return;
    w.raiderTimer = 22 + Math.random() * 12;
    const day = this.world.shelter.day;
    const n = Math.min(w.raiderLeft, 1 + (day >= 4 ? 1 : 0));
    let spawned = 0;
    for (let i = 0; i < n; i++) {
      const p = this.world.randomSpawnOutsideCamp(14, 22);
      if (!p) continue;
      const raider = new Raider(p.x, p.y);
      raider.wave = true;
      this.world.zombies.push(raider);
      spawned++;
    }
    if (spawned <= 0) return;
    w.raiderLeft = Math.max(0, w.raiderLeft - spawned);
    w.total = (w.total || 0) + spawned;
    this.audio.play('boss_roar');
    this.toast('🏴 邪恶势力趁夜摸向营地，小心他们抢补给！', 3.2);
    this.shake = Math.max(this.shake, 8);
  },
  spawnBoss() {
    const day = this.world.shelter.day;
    const ex = this.world.excavator;
    const a = Math.random() * Math.PI * 2;
    const z = this.world.spawnZombieAt(ex.x + Math.cos(a) * 15, ex.y + Math.sin(a) * 15, CONFIG.ZOMBIE_TYPE.TANK);
    if (!z) return;
    z.isBoss = true;
    z.wave = true;
    if (this.wave) {
      this.wave.bossSpawned = true;
      this.wave.total = (this.wave.total || 0) + 1;
    }
    z.hp = z.maxHp = 800 + day * 120;
    z.damage = 30 + day * 3;
    z.speed = 0.85;
    z.size = 2.1;
    z.color = '#5C3A2A';
    z.skin = '#A9B070';
    this.bossRef = z;
    // 尸王砸地的表现：蓄力提示 + 落点震屏
    this.world.onBossSlamCharge = () => {
      this.audio.play('boss_roar');
      this.toast('☠ 尸王高举双臂，快离开红圈！', 1.2);
    };
    this.world.onBossSlam = (boss) => {
      this.audio.play('metal_break');
      this.shake = Math.max(this.shake, 12);
      this.burst(boss.x, boss.y, '#B0603A', 18, 3.0, 0.7);
    };
    this.audio.play('boss_roar');
    if (this.wave) this.wave.flash = 1;
    this.toast('☠️ 尸王出现！把它砸回沙子里', 3.4);
    this.shake = Math.max(this.shake, 14);
    this.burst(z.x, z.y, '#8A5A3A', 16, 2.4, 0.6);
  },
  spawnWaveZombie() {
    // 场上尸潮硬上限：达到上限后暂停投放，等玩家清出一批再继续压上。
    // 只统计本波尸潮成员，避免夜里原有的零散丧尸占掉名额。
    const cap = this.world.hordeCap || Math.round(34 * this.world.scale);
    let waveAlive = 0;
    for (let i = 0; i < this.world.zombies.length; i++) {
      if (this.world.zombies[i].wave) waveAlive++;
    }
    if (waveAlive >= cap) return null;
    const day = this.world.shelter.day;
    // 围绕营地围栏外成批出现。营地本身是 44×44 的大院，必须从围栏外一圈
    // （约 28 格外）投放，丧尸才会从四面八方压向大门，而不是全挤在门口。
    const outer = Math.min(44, 36 + day * 0.8);
    // allSides = true：整圈随机，真正从四面八方向基地压上
    let p = this.world.randomSpawnOutsideCamp(28, outer, 60, true);
    if (!p && this.world.camp && this.world.camp.gate) {
      // 岛上可落脚点太少时，退回大门外一圈，保证每批都能压上来
      const c = this.world.camp;
      const a = Math.random() * Math.PI * 2;
      p = this.world.clampToPlayArea(c.gate.x + Math.cos(a) * 4, c.gate.y + Math.sin(a) * 4);
    }
    if (!p) return null;
    // 尸潮构成：普通为主，快速丧尸随天数增多，第 3 天起重装丧尸混入，第 5 天起出现酸液变异体
    const r = Math.random();
    let type = CONFIG.ZOMBIE_TYPE.NORMAL;
    if (r < Math.min(0.34, 0.16 + day * 0.02)) type = CONFIG.ZOMBIE_TYPE.FAST;
    else if (day >= 3 && r < Math.min(0.52, 0.30 + day * 0.02)) type = CONFIG.ZOMBIE_TYPE.TANK;
    else if (day >= 5 && r < Math.min(0.62, 0.46 + day * 0.015)) type = CONFIG.ZOMBIE_TYPE.ACID;
    const z = this.world.spawnZombieAt(p.x, p.y, type);
    // 难度随天数上升：血量与伤害（巨量尸潮下伤害涨幅略缓，避免瞬间爆车）
    if (z) {
      z.wave = true;   // 本夜尸潮成员：战报与"打完了"判定只认这些
      const k = 1 + (day - 1) * 0.06;
      z.hp = z.maxHp = Math.round(z.maxHp * k);
      z.damage = Math.round(z.damage * (1 + (day - 1) * 0.03));
    }
    return z;
  },
  endWave(dawn) {
    const w = this.wave;
    if (!w.active) return;
    w.active = false;
    this.bossRef = null;
    const shelter = this.world.shelter;
    const reward = 10 + shelter.day * 6;
    shelter.inventory.material += reward;
    shelter.inventory.corpse_oil += 4 + shelter.day;
    this.audio.play('wave_clear');
    const killed = w.killed || 0;
    const total = w.total || 0;
    this.toast((dawn ? '🌅 天亮了，尸潮退去' : '🛡 尸潮清空') +
      ' · 击杀 ' + killed + '/' + total +
      ' · 获得建材 ' + reward + ' 尸油 ' + (4 + shelter.day), 3);
    this.burst(shelter.x, shelter.y, '#FFD86A', 18, 2.2, 1.2);
    this.addQuestProgress('night', 1);
    // 天亮太阳出来：丧尸怕光，不再进攻，四散逃窜（逃远后才从战场消失）
    if (dawn) {
      this.world.fleeAllZombies();
      if (this.world.zombies.length > 0) {
        this.toast('☀️ 太阳升起，丧尸怕光，正四散逃窜！', 3.2);
      }
    }
  },
  // 防御工事自动哨塔
  updateDefense(dt) {
    const shelter = this.world.shelter;
    const def = shelter.modules.defense;
    if (!def || !def.built) return;
    this.turretTimer -= dt;
    if (this.turretTimer > 0) return;
    const range = 7 + def.level * 2.5;
    let best = null, bd = range;
    for (const z of this.world.zombies) {
      if (!z.isAlive) continue;
      const d = Math.sqrt((z.x - shelter.x) ** 2 + (z.y - shelter.y) ** 2);
      if (d < bd) { bd = d; best = z; }
    }
    if (!best) return;
    this.turretTimer = Math.max(0.45, 1.3 - def.level * 0.15);
    const killed = best.takeDamage(20 + def.level * 12);
    this.audio.play('turret');
    this.burst(best.x, best.y, '#FFD36A', 5, 1.1, 0.7);
    if (killed) this.floatText(best.x, best.y, '哨塔击杀', '#FFB07A');
  },
  // 尸王结算
  updateBoss() {
    const b = this.bossRef;
    if (!b || b.isAlive) return;
    this.bossRef = null;
    const shelter = this.world.shelter;
    shelter.inventory.material += 45;
    shelter.inventory.medicine += 3;
    shelter.inventory.corpse_oil += 25;
    this.audio.play('boss_down');
    this.toast('🏆 尸王倒下！获得建材45 药品3 尸油25', 3.6);
    this.floatText(b.x, b.y, '尸王击杀', '#FFB07A');
    this.burst(b.x, b.y, '#FFD36A', 26, 3, 0.8);
    this.shake = Math.max(this.shake, 10);
    this.addQuestProgress('boss', 1);
  },
  // ========================================================
  // 随机事件：补给空投 / 商队 / 沙暴 / 流浪幸存者
  // ========================================================
  updateEvents(dt) {
    this.eventTimer -= dt;
    if (this.eventTimer > 0) return;
    this.eventTimer = 65 + Math.random() * 55;
    const roll = Math.random();
    if (roll < 0.34) this.eventAirdrop();
    else if (roll < 0.62) this.eventCaravan();
    else if (roll < 0.84) this.eventSandstorm();
    else this.eventRefugee();
  },
  eventAirdrop() {
    const ex = this.world.excavator;
    const a = Math.random() * Math.PI * 2;
    const d = 10 + Math.random() * 10;
    const pos = this.world.clampToPlayArea(ex.x + Math.cos(a) * d, ex.y + Math.sin(a) * d);
    const x = pos.x, y = pos.y;
    const pool = [
      ['material', 6], ['fuel', 15], ['water', 8], ['food', 8], ['medicine', 2], ['noodle', 3]
    ];
    for (let i = 0; i < 4; i++) {
      const p = pool[Math.floor(Math.random() * pool.length)];
      this.world.spawnResourceDrop(x + (Math.random() - 0.5) * 2.4, y + (Math.random() - 0.5) * 2.4, p[0], p[1]);
    }
    this.markers.push({ x, y, icon: '📦', label: '空投补给', life: 45, max: 45 });
    this.audio.play('airdrop');
    this.toast('📦 补给空投已投放，雷达上有标记', 3.2);
    this.burst(x, y, '#FFE27A', 12, 2, 1.2);
  },
  eventCaravan() {
    const inv = this.world.shelter.inventory;
    if (inv.material < 20) {
      this.toast('🐫 商队路过，但你的建材不足 20，无法交易', 3);
      return;
    }
    inv.material -= 20;
    inv.fuel += 40;
    inv.water += 10;
    inv.medicine += 1;
    this.audio.play('trade');
    this.toast('🐫 商队交易：20 建材 → 燃料40 水10 药品1', 3.4);
    this.floatText(this.world.shelter.x, this.world.shelter.y, '商队交易完成', '#8FE08A');
  },
  eventSandstorm() {
    // 恶劣天气已关闭：沙暴事件改投补给空投，避免把天又变回沙尘
    if (CONFIG.HARSH_WEATHER_OFF) { this.eventAirdrop(); return; }
    this.world.weather = CONFIG.WEATHER.SANDSTORM;
    this.world.weatherTimer = 26;
    if (this.world.wx) {
      this.world.wx.target = CONFIG.WEATHER.SANDSTORM;
      this.world.wx.timer = 26;
    }
  },
  eventRefugee() {
    const ex = this.world.excavator;
    const a = Math.random() * Math.PI * 2;
    const d = 9 + Math.random() * 5;
    const pos = this.world.clampToPlayArea(ex.x + Math.cos(a) * d, ex.y + Math.sin(a) * d);
    const npc = NPC.createRandom(pos.x, pos.y);
    this.world.npcs.push(npc);
    this.markers.push({ x: npc.x, y: npc.y, icon: '🙋', label: '流浪者', life: 60, max: 60 });
    this.audio.play('npc');
    this.toast('🙋 雷达发现流浪幸存者，靠近救助他', 3.2);
  },
  // 首日引导
  updateGuide() {
    const t = this.gameTime;
    if (this.guideReplay) {
      const replay = this.guideReplay;
      if (t >= replay.next) {
        const tips = [
          '🧭 目标：靠近废墟按「交互」搜刮，回车库卸货',
          '⛏ 挖斗能挖出埋藏物资，也能砸碎丧尸',
          '🌙 天黑后有尸潮，记得先攒建材造防御工事'
        ];
        this.toast(tips[replay.stage++], 4);
        replay.next = t + 4;
        if (replay.stage >= tips.length) this.guideReplay = null;
      }
      return;
    }
    if (this.guideStage === 0 && t > 7) {
      this.guideStage = 1;
      this.toast('🧭 目标：靠近废墟按「交互」搜刮，回车库卸货', 4);
    } else if (this.guideStage === 1 && t > 30) {
      this.guideStage = 2;
      this.toast('⛏ 挖斗能挖出埋藏物资，也能砸碎丧尸', 4);
    } else if (this.guideStage === 2 && t > 45) {
      this.guideStage = 3;
      this.toast('🌙 天黑后有尸潮，记得先攒建材造防御工事', 4);
    }
  },
  // ========================================================
  // 音频状态汇总：引擎转速、音乐紧张度
  // ========================================================
  updateAudio(dt) {
    const ex = this.world && this.world.excavator;
    const inGame = !this.screen || this.screen === 'game';
    this.audio.update(dt, {
      mode: !inGame ? 'menu' : (this.editMode ? 'edit' : (this.devMode ? 'dev' : this.state)),
      panel: !inGame || this.ui.showShelterPanel || this.ui.showGarage || this.ui.showModelPanel || this.ui.confirmRestart || this.ui.showSettings,
      moving: !!(inGame && ex && ex.moving && !this.editMode && !this.devMode),
      digging: !!(inGame && ex && ex.isDigging),
      attacking: !!(inGame && ex && ex.isAttacking),
      fuel: ex ? ex.fuel / ex.maxFuel : 0,
      night: this.nightStarted,
      wave: this.wave.active,
      boss: !!(this.bossRef && this.bossRef.isAlive)
    });
  },
  // ========================================================
  // 海岛勘探：第一次驶入某个区划时，记录并解锁沙盘情报
  // ========================================================
  updateRegionDiscovery() {
    const ex = this.world.excavator;
    const rg = ex && this.world.regionAt ? this.world.regionAt(ex.x, ex.y) : null;
    const id = rg ? rg.id : null;
    if (!id) { this.currentRegion = null; return; }
    this.world.currentRegion = rg;
    // 营地中央 / 荒野不打断现有区划提示
    if (this.currentRegion && this.currentRegion.id !== id) {
      this.currentRegion = rg;
    } else if (!this.currentRegion) {
      this.currentRegion = rg;
    }
    if (this.exploredRegions[id]) return;
    this.exploredRegions[id] = true;
    this.islandSelId = id;
    this.audio.play('quest');
    this.toast('📍 新区域：' + rg.name + ' · ' + (rg.role || '未记录'), 3.2);
    if (rg.lore) this.toast('📖 ' + rg.lore, 3.4);
    const count = Object.keys(this.exploredRegions).length;
    const total = (this.world.regionList && this.world.regionList.length) || 14;
    this.toast('🗺 海岛勘探 ' + count + ' / ' + total + ' · 打开沙盘查看规划', 2.8);
    this.addQuestProgress('explore', 1);
    this.saveGame();
  },
  // ========================================================
  update(dt) {
    // 登录 / 开始界面：冻结玩法，只更新界面动画
    if (this.screen && this.screen !== 'game') {
      this.updateLoginFlow(dt);
      this.updateAudio(dt);
      return;
    }
    // 指针按下沿（布局入口与拖拽都走这条通道，鼠标/触摸通用）
    this.pollPointer();
    // 设置面板音量滑块
    this.updateSettingsDrag();
    // 换车面板预览：拖动旋转整车
    this.updateModelPreviewDrag(dt);

    // 桌面端 L 键开关营地布局编辑器，R 键旋转选中建筑
    const lDown = !!this.input.keys['KeyL'];
    if (lDown && !this._lHeld) this.toggleCampEditor();
    this._lHeld = lDown;
    const rDown = !!this.input.keys['KeyR'];
    if (rDown && !this._rHeld) {
      if (this.editMode) this.rotateSelected();
      else if (this.devMode) {
        const back = this.input.keys['ShiftLeft'] || this.input.keys['ShiftRight'];
        const step = (this.devRotDeg || 15) * Math.PI / 180;
        this.devRotate(back ? -step : step);
      }
    }
    this._rHeld = rDown;

    // 桌面端 F2 键开关开发者模式
    const devDown = !!this.input.keys['F2'];
    if (devDown && !this._devHeld) this.toggleDevMode();
    this._devHeld = devDown;

    // 开发者模式：Ctrl+Z 撤销 / Ctrl+Y 或 Ctrl+Shift+Z 重做
    if (this.devMode) {
      const ctrl = !!(this.input.keys['ControlLeft'] || this.input.keys['ControlRight']);
      const shift = !!(this.input.keys['ShiftLeft'] || this.input.keys['ShiftRight']);
      const zDown = !!this.input.keys['KeyZ'];
      if (ctrl && zDown && !this._zHeld) {
        if (shift) this.devRedo();
        else this.devUndo();
      }
      this._zHeld = ctrl && zDown;
      const yDown = !!this.input.keys['KeyY'];
      if (ctrl && yDown && !this._yHeld) this.devRedo();
      this._yHeld = ctrl && yDown;
    }

    // 桌面端 M 键静音切换
    const mDown = !!this.input.keys['KeyM'];
    if (mDown && !this._mHeld) {
      this.audio.unlock();
      const on = this.audio.toggleMute();
      this.toast(on ? '🔊 声音已开启' : '🔇 声音已关闭', 1.6);
    }
    this._mHeld = mDown;

    // 桌面端 P 键开关海岛规划沙盘
    const pDown = !!this.input.keys['KeyP'];
    if (pDown && !this._pHeld) {
      if (this.ui.showIslandMap) this.closeIslandMap();
      else if (!this.ui.showSettings && !this.ui.showShelterPanel &&
        !this.ui.showGarage && !this.ui.showModelPanel && !this.ui.confirmRestart) {
        this.openIslandMap();
      }
    }
    this._pHeld = pDown;

    // 音频每帧跟随游戏状态（编辑/开发者模式也更新，避免引擎声卡住）
    this.updateAudio(dt);

    // 设置面板 / 海岛沙盘：冻结玩法，只处理面板交互
    if (this.ui.showSettings || this.ui.showIslandMap) return;

    // 布局编辑模式：冻结玩法，只处理拖动
    if (this.editMode) { this.updateEditMode(dt); return; }
    // 开发者模式：冻结玩法，只处理摆放与镜头平移
    if (this.devMode) { this.updateDevMode(dt); return; }

    this.gameTime += dt;
    this.messages = this.messages.filter(m => { m.time -= dt; return m.time > 0; });

    for (const k in this.actionTimers) this.actionTimers[k] -= dt;

    // 粒子
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vz -= 6 * dt;
      if (p.z < 0) { p.z = 0; p.vz *= -0.35; }
    }
    this.particles = this.particles.filter(p => p.life > 0);
    for (const f of this.floatTexts) {
      f.life -= dt;
      f.y += f.vy * dt;
      f.vy *= 0.96;
    }
    this.floatTexts = this.floatTexts.filter(f => f.life > 0);

    // 地图标记寿命
    for (const m of this.markers) m.life -= dt;
    this.markers = this.markers.filter(m => m.life > 0);

    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 40);
    if (this.hpFlash > 0) this.hpFlash = Math.max(0, this.hpFlash - dt * 1.8);
    if (this.blastFlash > 0) this.blastFlash = Math.max(0, this.blastFlash - dt * 3.2);

    if (this.state !== GameState.PLAYING) return;
    if (this.ui.showShelterPanel || this.ui.showGarage || this.ui.showModelPanel) return;

    // 燃油耗尽时周期性提示，避免玩家以为操作失灵
    this._fuelWarnT = (this._fuelWarnT || 0) - dt;
    if (this.world.excavator && this.world.excavator.fuel <= 0.01 && this._fuelWarnT <= 0) {
      this._fuelWarnT = 5;
      this.toast('⛽ 燃油耗尽，请等待营地救援', 2.4);
    }
    if (this.ui.confirmRestart) return;

    const ex = this.world.excavator;
    if (ex) {
      const impact = ex.update(dt, this.input, this.world);
      if (impact) this.handleToolImpact(impact);
      // 顶撞建筑：金属撞击声 + 碎屑 + 震屏，撞塌瞬间交给 removeBuilding 的大爆炸
      if (ex.ramHits && ex.ramHits.length) {
        for (const h of ex.ramHits) {
          this.audio.play('metal');
          this.shake = Math.max(this.shake, h.destroyed ? 11 : 4.5);
          if (h.destroyed) this.addHitStop(0.06);
          this.burst(h.x, h.y, '#C9A172', h.destroyed ? 22 : 9, h.destroyed ? 2.8 : 1.8, 0.65);
          if (h.destroyed) this.burst(h.x, h.y, '#8C7A66', 14, 1.7, 0.25);
          else if (Math.random() < 0.6) this.floatText(h.x, h.y, '撞击', '#E8C88A');
        }
      }
      if (ex.weaponKills.length) {
        this.kills += ex.weaponKills.length;
        for (const z of ex.weaponKills) this.bloodSpray(z.x, z.y, null, 0.75);
        this.addQuestProgress('kill', ex.weaponKills.length);
      }
      // 导弹命中：重低音爆炸 + 强震屏 + 双层火星迸射，强化打击反馈
      if (ex.missileBlasts && ex.missileBlasts.length) {
        for (const b of ex.missileBlasts) {
          this.audio.play('missile_boom');
          this.shake = Math.max(this.shake, 16);
          this.blastFlash = Math.max(this.blastFlash, 0.85);
          this.addHitStop(0.085);
          this.burst(b.x, b.y, '#FFC46A', 16, 3.6, 0.45);
          this.burst(b.x, b.y, '#F2EDE2', 9, 2.2, 0.7);
          this.burst(b.x, b.y, '#8C7A66', 10, 1.6, 0.25);
        }
        ex.missileBlasts.length = 0;
      }
      // 车体被击中：震屏 + 红屏反馈
      if (this._lastHp != null && ex.hp < this._lastHp - 0.01) {
        this.hpFlash = Math.min(1, this.hpFlash + (this._lastHp - ex.hp) / 40 + 0.25);
        this.shake = Math.max(this.shake, 6);
        this.audio.play('hit_vehicle');
      }
      this._lastHp = ex.hp;
      if (ex.hp <= 0) {
        this.state = GameState.GAME_OVER;
        this.audio.play('gameover');
      }

      // 履带碾压：直接把丧尸压碎
      if (ex.crushKills.length > 0) {
        this.audio.play('crush');
        for (const z of ex.crushKills) {
          this.kills++;
          // 撞击丧尸：爆炸式血雾 + 地面血迹（3 分钟，可叠加）
          this.bloodSpray(z.x, z.y, ex.rotation, 0.9 + (z.size || 1) * 0.3);
          this.floatText(z.x, z.y, '碾压', '#FFC27A');
          this.addQuestProgress('kill', 1);
        }
        this.shake = Math.max(this.shake, Math.min(13, 4 + ex.crushKills.length * 3));
        // 碾压顿帧：单只 40ms、成群递增，最多 90ms
        this.addHitStop(Math.min(0.09, 0.04 + ex.crushKills.length * 0.012));
        if (ex.crushKills.length > 1) {
          this.toast('🚜 履带碾碎 ' + ex.crushKills.length + ' 只丧尸', 1.4);
        }
      }

      // 低油 / 低耐久提示音（节流，避免一直响）
      this._warnTimer -= dt;
      if (this._warnTimer <= 0) {
        const hpR = ex.hp / ex.maxHp;
        const fR = ex.fuel / ex.maxFuel;
        if (hpR < 0.28) { this.audio.play('low_hp'); this._warnTimer = 5; }
        else if (fR < 0.18) { this.audio.play('low_fuel'); this._warnTimer = 6; }
        else this._warnTimer = 1;
      }

      // 履带扬尘：手机端尸潮期间降低密度，减少无谓粒子绘制与发热
      this.dustTimer -= dt;
      const heavyHorde = this.phonePerf && this.world.zombies.length > 40;
      if (ex.moving && this.dustTimer <= 0) {
        this.dustTimer = heavyHorde ? 0.22 : 0.085;
        const back = ex.rotation + Math.PI;
        for (let i = 0; i < (heavyHorde ? 1 : 2); i++) {
          this.particles.push({
            x: ex.x + Math.cos(back) * 0.62 + (Math.random() - 0.5) * 0.4,
            y: ex.y + Math.sin(back) * 0.62 + (Math.random() - 0.5) * 0.4,
            z: 0.04 + Math.random() * 0.12,
            vx: Math.cos(back) * 0.65 + (Math.random() - 0.5) * 0.5,
            vy: Math.sin(back) * 0.65 + (Math.random() - 0.5) * 0.5,
            vz: 0.3 + Math.random() * 0.5,
            life: 0.42 + Math.random() * 0.3,
            max: 0.72,
            color: 'rgba(216,186,148,0.5)',
            size: 2.4 + Math.random() * 2.6
          });
        }
      }
    }

    this.world.clock = this.clock;
    this.world.update(dt);
    // 海岛勘探：进入未记录过的区划时解锁沙盘情报
    this.updateRegionDiscovery();

    // 地图物件 / 建筑被彻底摧毁：碎片、掉落文字与音效反馈
    if (this.world.destroyEvents && this.world.destroyEvents.length) {
      const icons = { material: '🧱', food: '🍖', water: '💧', medicine: '💊', fuel: '⛽', oil: '🛢', noodle: '🍜', tool: '🔧' };
      for (const ev of this.world.destroyEvents) {
        // 物件越大，破坏反馈越剧烈：碎屑更多、震屏更强、爆闪更亮
        const power = Math.max(0.6, ev.size || 1);
        if (ev.explosion) {
          this.audio.play('explosion');
          this.shake = Math.max(this.shake, 10 + Math.min(12, power * 2.6));
          this.blastFlash = Math.max(this.blastFlash, Math.min(0.7, 0.25 + power * 0.12));
          // 大件爆炸顿帧：越大停得越久，最多 110ms
          this.addHitStop(Math.min(0.11, 0.04 + power * 0.02));
        } else {
          this.audio.play('metal_break');
          this.shake = Math.max(this.shake, 3 + Math.min(7, power * 2));
        }
        this.burst(ev.x, ev.y, ev.tree ? '#8A6A44' : '#C0A47C',
          Math.round(12 + Math.min(26, power * 6)), 2.1 + Math.min(2, power * 0.6), 0.5);
        if (ev.explosion) {
          this.burst(ev.x, ev.y, '#8C7A66', Math.round(8 + power * 2), 1.6, 0.25);
        }
        const text = (ev.loot || []).map(it => (icons[it.type] || '') + '+' + it.amount).join(' ');
        if (text) this.floatText(ev.x, ev.y, text, '#FFE27A');
      }
      this.world.destroyEvents.length = 0;
    }

    // 世界层产生的音效（眺望塔射击等）统一在这里播放
    if (this.world.sfxQueue && this.world.sfxQueue.length) {
      for (const s of this.world.sfxQueue) this.audio.play(s);
      this.world.sfxQueue.length = 0;
    }

    // 挖掘机野外断油：呼救 / 送油播报与地图标记
    if (this.world.fuelMsg && this.world.fuelMsg.length) {
      for (const msg of this.world.fuelMsg) this.toast(msg, 3);
      this.world.fuelMsg.length = 0;
    }
    this.updateFuelCallMarker();

    // 犬舍：丧尸靠近营地时狗会狂吠（有冷却，避免刷屏）
    const kennel = this.world.shelter.modules.kennel;
    if (kennel && kennel.built) {
      this._kennelCd = (this._kennelCd || 0) - dt;
      if (this._kennelCd <= 0) {
        let near = false;
        for (const z of this.world.zombies) {
          if (Math.hypot(z.x - this.world.shelter.x, z.y - this.world.shelter.y) < 16) { near = true; break; }
        }
        if (near) {
          this._kennelCd = 12;
          this.toast('🐕 犬舍的狗狂吠不止，营地附近有丧尸', 2.6);
        }
      }
    }
    // 天气转变提示
    const wxt = this.world.wx;
    if (wxt) {
      if (this._lastWxTarget == null) {
        this._lastWxTarget = wxt.target;
      } else if (wxt.target !== this._lastWxTarget) {
        this._lastWxTarget = wxt.target;
        const icon = {
          clear: '☀️', cloudy: '☁️', sandstorm: '🌪️', rain: '🌧️',
          acid_rain: '☣️', snow: '❄️', thunderstorm: '⛈️'
        }[wxt.target] || '☀️';
        const name = {
          clear: '转晴', cloudy: '多云', sandstorm: '沙暴', rain: '降雨',
          acid_rain: '酸雨', snow: '降雪', thunderstorm: '雷暴'
        }[wxt.target] || '天气变化';
        this.audio.play('weather_change');
        this.toast(icon + ' 天气' + name, 2.6);
      }
    }

    // 雷暴闪电：震屏 + 音效
    const wxs = this.world.wx;
    if (wxs) {
      if (wxs.flash > 0.92 && !this._flashHandled) {
        this._flashHandled = true;
        this.shake = Math.max(this.shake, 5);
        this.audio.play('thunder');
      } else if (wxs.flash < 0.3) {
        this._flashHandled = false;
      }
    }
    // 避难所被攻破 → 失败
    if (this.world.shelter.hp <= 0 && this.state === GameState.PLAYING) {
      this.state = GameState.GAME_OVER;
      this.audio.play('gameover');
      this.toast(this.wave.active ? '💀 营地被尸潮淹没，只能从头再来' : '💀 避难所被攻破了', 3.4);
    }
    // 附近丧尸扑咬的嘶吼（每只丧尸每次出手只响一次）
    this._zombieSfx -= dt;
    if (this._zombieSfx <= 0) {
      for (const z of this.world.zombies) {
        if (z.attackTimer > 0.9 && !z._sfxAtk) {
          z._sfxAtk = true;
          this.audio.play('zombie_attack');
          this._zombieSfx = 0.22;
          break;
        }
        if (z.attackTimer < 0.5) z._sfxAtk = false;
      }
    }
    // 避难所挨打也响一下（节流），并在营地位置提示"尸群砸门"
    this._gateWarnT = (this._gateWarnT || 0) - dt;
    if (this._lastShelterHp != null && this.world.shelter.hp < this._lastShelterHp - 0.01) {
      this.audio.play('hit_vehicle');
      if (this._gateWarnT <= 0) {
        this._gateWarnT = 7;
        const sh = this.world.shelter;
        this.toast('🧱 尸群在砸门！避难所耐久 ' + Math.round(sh.hp) + ' / ' + sh.maxHp, 2.2);
        this.floatText(sh.x, sh.y, '砸门!', '#FF8A6A');
      }
    }
    this._lastShelterHp = this.world.shelter.hp;
    this.updateDayNight(dt);
    this.updateDefense(dt);
    this.updateBoss();
    this.updateEvents(dt);
    this.updateGuide();
    this.handleKeyboard();
    this.handleActions();
    this.updateNearBuilding();
    this.updateSearch(dt);
    this.updateCamera(dt);

    // 自动存档（每 8 秒）
    this.saveTimer += dt;
    if (this.saveTimer >= 8) {
      this.saveTimer = 0;
      this.saveGame();
    }
  },
  // 自适应画质：持续掉帧时逐档关闭锦上添花的效果，恢复流畅后再逐档打开
  updateQuality(dt) {
    this._qAcc += dt;
    this._qFrames++;
    if (this._qAcc < 1.2) return;
    const avg = this._qAcc / this._qFrames;
    this._qAcc = 0;
    this._qFrames = 0;
    const r = this.renderer;
    // 手机端按 30 帧预算判断，避免“本来就在 30 帧”被误判成掉帧而一路降画质
    const budget = this.phonePerf ? 0.045 : 0.021;
    const recover = this.phonePerf ? 0.036 : 0.018;
    if (avg > budget && r.quality > 0.4) {
      r.quality = Math.max(0.4, Math.round((r.quality - 0.2) * 10) / 10);
      this._qHold = 3;
      this.applyRenderScale();
    } else if (avg < recover && r.quality < 1) {
      this._qHold--;
      if (this._qHold <= 0) {
        r.quality = Math.min(1, Math.round((r.quality + 0.2) * 10) / 10);
        this._qHold = 2;
        this.applyRenderScale();
      }
    }
  },
  // 画质档位 → 世界层渲染倍率
  // 一律 1:1 渲染：低分辨率世界层再放大是画面发糊的主因，高清优先，
  // 掉帧交给画质档位去减特效密度，不再牺牲分辨率
  applyRenderScale() {
    this.renderScale = 1;
  }
    });
  }
};
