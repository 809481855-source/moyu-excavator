// 由 gameManager.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI, QUESTS, REWARD_ICON } = require('../ui/uiTheme.js');
const { CONFIG } = require('../engine/config.js');
const { normAngle } = require('../engine/util.js');
const { IsometricRenderer, TILE_W, TILE_H } = require('../engine/renderer.js');
const { World } = require('./world.js');
const { Excavator } = require('../entities/excavator.js');
const { Shelter } = require('../entities/shelter.js');
const { Building } = require('../entities/building.js');
const { NPC } = require('../entities/npc.js');
const { ResourceDrop } = require('../entities/resource.js');
const { Zombie } = require('../entities/zombie.js');
const {
  DEFAULT_LAYOUT, defaultOf, validatePlacement, saveLayoutList, clearSavedLayout
} = require('./campLayout.js');
const {
  BUILDING_LIST, PROP_LIST, RESOURCE_LIST,
  buildingLabel, propLabel, resourceLabel,
  hasWorldLayout, saveWorldLayout
} = require('./devLayout.js');
// ============================================================
// 世界交互 / 据点经营 / 任务与搜刮
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  // 挖掘机野外断油的地图标记：呼救期间一直挂在车上，脱困后消失
  updateFuelCallMarker() {
    const call = this.world.fuelCall;
    if (call) {
      if (!this._fuelCallMarker) {
        this._fuelCallMarker = { x: call.x, y: call.y, icon: '🆘', label: '挖掘机断油', life: 999, max: 999 };
        this.markers.push(this._fuelCallMarker);
      }
      this._fuelCallMarker.x = call.x;
      this._fuelCallMarker.y = call.y;
      this._fuelCallMarker.life = 999;
    } else if (this._fuelCallMarker) {
      this._fuelCallMarker.life = 0;
      this._fuelCallMarker = null;
    }
  },
  // 油泵加油：优先消耗油库燃料，其次石油
  isNearFuelPoint() {
    const ex = this.world.excavator, fp = this.world.fuelPoint;
    return !!(ex && fp && Math.hypot(ex.x - fp.x, ex.y - fp.y) < 3.4);
  },
  refuelAtPump() {
    const ex = this.world.excavator;
    const sh = this.world.shelter;
    if (!ex || !sh) return;
    if (ex.fuel >= ex.maxFuel - 0.1) {
      this.audio.play('error');
      this.toast('⛽ 油箱已满', 1.6);
      return;
    }
    const before = ex.fuel;
    sh.supplyExcavator(ex);
    const gain = Math.round((ex.fuel - before) * 10) / 10;
    if (gain > 0.1) {
      this.audio.play('refuel');
      this.toast('⛽ 加油 +' + gain + ' · 油库剩余 ' + Math.round(sh.inventory.fuel), 2);
      this.floatText(ex.x, ex.y, '+' + gain + ' 燃料', '#FFE27A');
      this.burst(ex.x, ex.y, '#FFE27A', 6, 1.2);
      this.saveGame();
    } else {
      this.audio.play('error');
      this.toast('⛽ 油库已空：居民会外出搜集燃料，也可拆解油桶', 2.6);
    }
  },
  // 重新开局：只清游戏进度（第 1 天 / 关卡资源），
  // 开发者模式摆放、营地布局、营地建筑等级、营地外的掉落属于玩家成果，重开后原样保留
  restartGame() {
    this.ui.confirmRestart = false;
    this.ui.showShelterPanel = false;
    this.ui.showGarage = false;
    this.ui.showModelPanel = false;
    this.ui.showSettings = false;
    this.ui.showIslandMap = false;
    this.exploredRegions = {};
    this.islandSelId = null;
    this.currentRegion = null;
    this._setDrag = null;
    this.panelButtons = null;
    this.panelCloseRect = null;
    this.confirmButtons = null;
    this.garageButtons = null;
    this.garageCloseRect = null;
    this.modelPanelButtons = null;
    this.modelPanelRect = null;
    this.modelPanelCloseRect = null;
    this.modelPreviewRect = null;
    this._modelDrag = null;
    this._modelSpin = 0;
    // 车型是玩家的选择，重开保留
    const keptModel = this.world && this.world.excavator ? this.world.excavator.modelId : null;
    // 先记下要保留的成果（重建世界、清存档之前）
    const keptModules = this.snapshotShelterModules();
    const keptDrops = (this.world && this.world.resourceDrops ? this.world.resourceDrops : []).map(d => ({
      type: d.type, x: d.x, y: d.y, amount: d.amount, dev: !!d.dev
    }));
    this.clearSave();
    // 重开 = 全新世界：丢掉旧存档种子，重新生成地图与全新的可破坏物件
    this._bootSave = null;
    this.worldSeed = 0;
    CONFIG.EXCAVATOR.CARRY_CAPACITY = 300;
    // 退出编辑态：重开后不能还停在营地/荒野编辑器里
    this.devMode = false;
    this.editMode = false;
    if (this.input) this.input.editMode = false;
    this.devSelected = null;
    this.editSel = null;
    this.devPalette = null;
    this._editDrag = null;
    this._faceDrag = null;
    this.renderer.camZoom = 0.65;
    // 新建世界，避免旧世界的尸群 / 建筑 / 掉落物在重开后叠加
    this.world = new World();
    // 重开时场景杂物（草 / 围栏 / 油桶 / 树木等）按新地图重新生成，不复用旧快照里的受损状态
    this.world.freshScenery = true;
    this._lastWxTarget = null;
    this.init();
    // 重开后沿用玩家选好的车型
    if (keptModel && this.world.excavator) this.world.excavator.setModel(keptModel);
    // 兜底：把 Storage 里的荒野摆放与营地布局再套用一次
    // freshProps：只保留布局中的建筑/结构，场景杂物用新地图的干净生成（被摧毁的草、围栏、油桶、树全部复原）
    const keptDev = this.world.applyDevLayout({ freshProps: true });
    const keptCamp = this.world.applySavedCampLayout();
    // 营地建筑等级、营地外的掉落放回去
    this.restoreShelterModules(keptModules);
    this.restoreResourceDrops(keptDrops);
    // 营地外的地图建筑一律重置：耐久恢复满、重新变为未搜刮，重开后地图是完好的
    const resetN = this.resetOutsideBuildings();
    // 布局套用后旋转/建造状态可能变化，重新预烘焙
    this.world.preloadCampSprites(this.renderer);
    this.saveGame();
    this.audio.play('restart');
    const keptLayout = keptDev || keptCamp;
    this.toast('🔄 已重新开局 · 第 1 天（营地外建筑与场景杂物已重置' +
      (resetN > 0 ? ' ' + resetN + ' 处建筑' : '') +
      (keptLayout ? '，布局已保留' : '') + '）', 2.6);
  },
  // 营地以外的建筑恢复完好：耐久回满、清除搜刮标记（营地内建筑不参与）
  resetOutsideBuildings() {
    const w = this.world;
    if (!w || !Array.isArray(w.buildings)) return 0;
    let n = 0;
    for (const b of w.buildings) {
      if (!b || !isFinite(b.x) || !isFinite(b.y)) continue;
      if (w.inCamp && w.inCamp(b.x, b.y, -3.5)) continue;
      const full = b.maxHp || b.hp || 0;
      let changed = false;
      if (full > 0 && b.hp !== full) { b.hp = full; changed = true; }
      if (b.searched) { b.searched = false; changed = true; }
      if (b.reservedBy) { b.reservedBy = null; changed = true; }
      if (changed) n++;
    }
    return n;
  },
  // 营地各建筑的建造状态与等级（重开时保留）
  snapshotShelterModules() {
    const out = {};
    const sh = this.world && this.world.shelter;
    if (!sh || !sh.modules) return out;
    for (const k in sh.modules) {
      out[k] = { built: !!sh.modules[k].built, level: sh.modules[k].level || 0 };
    }
    return out;
  },
  restoreShelterModules(data) {
    const sh = this.world && this.world.shelter;
    if (!sh || !sh.modules || !data) return 0;
    let built = 0;
    for (const k in sh.modules) {
      const m = data[k];
      if (!m) continue;
      sh.modules[k].built = !!m.built;
      sh.modules[k].level = m.level || 0;
      if (sh.modules[k].built) built++;
    }
    sh.level = Math.min(sh.maxLevel, Math.floor(built / 2));
    if (sh.modules.storage && sh.modules.storage.built) {
      CONFIG.EXCAVATOR.CARRY_CAPACITY = 300 + sh.modules.storage.level * 12;
    }
    return built;
  },
  // 把重开前的掉落放回新世界：以重开前的清单为准（按位置去重），
  // 这样既不会归 0，也不会和新世界随机生成的掉落叠成一堆。
  restoreResourceDrops(list) {
    if (!list || !list.length) return 0;
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (!it || !it.type) continue;
      let dup = false;
      for (let j = 0; j < out.length; j++) {
        if (Math.hypot(out[j].x - it.x, out[j].y - it.y) < 0.6) { dup = true; break; }
      }
      if (dup) continue;
      const d = new ResourceDrop(it.x, it.y, it.type, Math.max(1, it.amount || 1));
      d.x = it.x;
      d.y = it.y;
      d.dev = !!it.dev;
      out.push(d);
    }
    this.world.resourceDrops = out;
    return out.length;
  },
  tryBuildModule(id) {
    const shelter = this.world.shelter;
    const m = shelter.modules[id];
    if (!m || !m.cost) return;
    if (m.built && m.level >= shelter.maxLevel) {
      this.audio.play('error');
      this.toast(m.name + ' 已满级', 1.4);
      return;
    }
    const cost = shelter.moduleCost(m);
    if (shelter.inventory.material < cost) {
      this.audio.play('error');
      this.toast('建材不足：需要 ' + cost, 1.6);
      return;
    }
    const wasBuilt = m.built;
    if (shelter.buildModule(id)) {
      this.audio.play(wasBuilt ? 'upgrade' : 'build');
      this.toast('🔨 ' + m.name + ' 升至 Lv.' + m.level, 1.8);
      this.floatText(shelter.x, shelter.y, m.name + ' Lv.' + m.level, '#8FE08A');
      if (id === 'storage') {
        CONFIG.EXCAVATOR.CARRY_CAPACITY = 300 + m.level * 12;
        this.toast('📦 车厢载重提升到 ' + CONFIG.EXCAVATOR.CARRY_CAPACITY, 2);
      }
      if (id === 'defense') this.toast('🛡 自动哨塔已上线', 2);
      if (id === 'storage') this.addQuestProgress('build', 1);
      if (id === 'infirmary') this.addQuestProgress('infirmary', 1);
      this.saveGame();
    }
  },
  // 车库：按喇叭（吸引丧尸 / 纯气氛）
  honkHorn() {
    this.audio.play('horn');
    const ex = this.world.excavator;
    if (ex) this.floatText(ex.x, ex.y, '滴——', '#FFE27A');
  },
  // 车库：扣建材升级改装
  tryUpgrade(key) {
    const ex = this.world.excavator;
    if (!ex) return;
    const res = ex.applyUpgrade(key, this.world.shelter);
    const def = CONFIG.EXCAVATOR.UPGRADES[key];
    if (!res.ok) {
      this.audio.play('error');
      if (res.reason === 'max') this.toast((def ? def.name : '改装') + ' 已满级', 1.6);
      else this.toast('建材不足：需要 ' + res.cost, 1.8);
      return;
    }
    this.audio.play('upgrade');
    this.toast('🔧 ' + def.name + ' 升至 Lv.' + res.level, 1.8);
    this.floatText(this.world.shelter.x, this.world.shelter.y, def.name + ' Lv.' + res.level, '#8FE08A');
    this.saveGame();
  },
  // ========================================================
  // 更换挖掘机车型（纯外观，不改任何战斗数值）
  // ========================================================
  selectExcavatorModel(id) {
    const ex = this.world.excavator;
    if (!ex) return;
    if (ex.modelId === id) {
      this.audio.play('tap');
      this.toast('🚜 当前已经是这台车', 1.4);
      return;
    }
    const model = ex.setModel(id);
    this.audio.play('upgrade');
    this.toast('🚜 已换上「' + model.name + '」', 1.9);
    this.floatText(ex.x, ex.y, model.name, '#FFE27A');
    this.saveGame();
  },
  // 车边 2.2 格内、还没被招募的幸存者
  findNearbyRecruit() {
    const ex = this.world.excavator;
    if (!ex) return null;
    return this.world.npcs.find(n => {
      if (!n.isAlive || n.isRecruited) return false;
      const dx = ex.x - n.x, dy = ex.y - n.y;
      return Math.sqrt(dx * dx + dy * dy) < 2.2;
    }) || null;
  },
  handleInteract() {
    const ex = this.world.excavator;
    const shelter = this.world.shelter;

    // 0. 营地加油点：靠近油泵按交互直接加油
    if (this.isNearFuelPoint()) {
      this.refuelAtPump();
      return;
    }

    // 1. 基地附近：卸货 / 补给
    if (shelter.isPlayerInRange(ex.x, ex.y, 4.5)) {
      if (ex.totalCarried > 0) {
        const cargo = ex.unloadAll();
        const added = shelter.unloadResources(cargo);
        shelter.supplyExcavator(ex);
        this.audio.play('unload');
        this.audio.play('refuel');
        this.toast('📦 卸货 +' + added + '，已补给燃料', 1.8);
        this.floatText(ex.x, ex.y, '+' + added + ' 入库', '#8FE08A');
        this.burst(ex.x, ex.y, '#F0D48A', 8, 1.4);
        this.addQuestProgress('unload', 1);
        this.saveGame();
        // 顺手用建材维修
        if (ex.hp < ex.maxHp && shelter.inventory.material >= 5) {
          shelter.inventory.material -= 5;
          ex.repair(40);
          this.audio.play('repair');
          this.toast('🔧 花 5 建材维修，耐久 +40', 2);
        }
      } else {
        let did = false;
        if (ex.fuel < ex.maxFuel) {
          shelter.supplyExcavator(ex);
          this.audio.play('refuel');
          this.toast('⛽ 已补给燃料', 1.6);
          did = true;
        }
        if (ex.hp < ex.maxHp && shelter.inventory.material >= 5) {
          shelter.inventory.material -= 5;
          ex.repair(40);
          this.audio.play('repair');
          this.toast('🔧 花 5 建材维修，耐久 +40', 1.8);
          did = true;
        }
        if (shelter.hp < shelter.maxHp && shelter.inventory.material >= 10) {
          shelter.inventory.material -= 10;
          shelter.repair(60);
          this.audio.play('repair');
          this.toast('🧱 花 10 建材加固避难所，耐久 +60', 1.8);
          did = true;
        }
        if (!did) {
          // 营地范围内也可能走进来幸存者：没有补给/维修可做时优先招募
          const npc = this.findNearbyRecruit();
          if (npc && shelter.recruitNPC(npc)) {
            this.audio.play('recruit');
            this.toast('🎉 ' + npc.name + ' 加入了避难所', 2);
            this.floatText(npc.x, npc.y, '加入!', '#FFD86A');
            this.addQuestProgress('recruit', 1);
            return;
          }
          this.audio.play('ui_open');
          this.ui.showShelterPanel = true;
        }
      }
      return;
    }

    // 2. 附近 NPC：招募
    const npc = this.findNearbyRecruit();
    if (npc) {
      if (shelter.recruitNPC(npc)) {
        this.audio.play('recruit');
        this.toast('🎉 ' + npc.name + ' 加入了避难所', 2);
        this.floatText(npc.x, npc.y, '加入!', '#FFD86A');
        this.addQuestProgress('recruit', 1);
      } else {
        this.audio.play('error');
        this.toast('避难所已满', 1.5);
      }
      return;
    }

    // 3. 附近建筑：搜刮
    if (this.nearBuilding) {
      const b = this.nearBuilding;
      if (b.searched) {
        this.toast('这栋建筑已经搜刮过了', 1.4);
      } else if (this.searching !== b) {
        this.searching = b;
        b.searchProgress = 0;
        this.audio.play('search');
        this.toast('🔍 正在搜索 ' + b.name + '…', 1.5);
      }
      return;
    }

    this.toast('附近没有可交互目标', 1.2);
  },
  updateSearch(dt) {
    const b = this.searching;
    if (!b) return;
    this._searchSfx -= dt;
    if (this._searchSfx <= 0) {
      this._searchSfx = 0.5;
      this.audio.play('search');
    }
    const ex = this.world.excavator;
    const dx = ex.x - b.x, dy = ex.y - b.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist > b.size / 2 + 3.2) {
      this.searching = null;
      b.searchProgress = 0;
      this.toast('离得太远，搜索中断', 1.4);
      return;
    }

    b.searchProgress += dt / 2.4;
    if (b.searchProgress >= 1) {
      b.searchProgress = 1;
      b.searched = true;
      this.searching = null;
      this._searchSfx = 0;
      this.giveLoot(b);
    }
  },
  giveLoot(b) {
    const ex = this.world.excavator;
    const table = b.lootTable || { material: [2, 5] };
    const icons = { material: '🧱', food: '🍖', water: '💧', medicine: '✚', fuel: '⛽', oil: '🛢', noodle: '🍜' };
    let lines = [];
    let overflow = false;
    for (const key in table) {
      const range = table[key];
      const amount = range[0] + Math.floor(Math.random() * (range[1] - range[0] + 1));
      if (amount <= 0) continue;
      const added = ex.addCarriedResource(key, amount);
      if (added > 0) lines.push((icons[key] || '') + '+' + added);
      if (amount > added) {
        overflow = true;
        this.world.addDrop(b.x, b.y, key, amount - added);
      }
    }
    if (lines.length === 0) {
      this.toast('车厢已满，物资已留在地面', 1.8);
    } else {
      this.audio.play('loot');
      this.toast('搜刮完成：' + lines.join('  ') + (overflow ? ' · 车厢已满，超出留在地面' : ''), 2.4);
      this.floatText(b.x, b.y, lines.join(' '), '#FFE27A');
      this.burst(b.x, b.y, '#F0D48A', 14, 1.8, 0.8);
    }
    // 废墟已经搜过了就算完成一次搜刮（车厢满时物资落在地面，仍可回头捡）
    this.addQuestProgress('loot', 1);
  },
  updateNearBuilding() {
    const ex = this.world.excavator;
    let best = null, bestD = 1e9;
    for (const b of this.world.buildings) {
      if (b.hp <= 0) continue;
      const dx = ex.x - b.x, dy = ex.y - b.y;
      const d = Math.sqrt(dx * dx + dy * dy) - b.size / 2;
      if (d < 2.4 && d < bestD) { bestD = d; best = b; }
    }
    this.nearBuilding = best;
  },
  // ========================================================
  // 任务系统
  // ========================================================
  currentQuest() {
    return QUESTS[this.questIndex] || null;
  },
  addQuestProgress(key, n = 1) {
    const quests = QUESTS.slice(this.questIndex).filter(quest => quest.key === key);
    if (!quests.length || !Number.isFinite(n) || n <= 0) return;
    // 同一事件可能对应多个目标（如累计天数），按最大的需求封顶
    let cap = 0;
    for (const quest of quests) if (quest.need > cap) cap = quest.need;
    if (!this.questCounts) this.questCounts = {};
    this.questCounts[key] = Math.min(cap, (this.questCounts[key] || 0) + n);
    this.syncQuestProgress();
  },
  syncQuestProgress() {
    let q = this.currentQuest();
    while (q) {
      this.questProgress = Math.min(q.need, (this.questCounts && this.questCounts[q.key]) || 0);
      if (this.questProgress < q.need) break;
      this.completeQuest();
      q = this.currentQuest();
    }
  },
  completeQuest() {
    const q = this.currentQuest();
    if (!q) return;
    const inv = this.world.shelter.inventory;
    const parts = [];
    for (const k in q.reward) {
      inv[k] = (inv[k] || 0) + q.reward[k];
      parts.push((REWARD_ICON[k] || '') + q.reward[k]);
    }
    this.toast('✅ 任务完成：' + q.title, 2.8);
    this.audio.play('quest');
    this.floatText(this.world.shelter.x, this.world.shelter.y, '任务奖励 ' + parts.join(' '), '#FFE27A');
    this.questIndex++;
    this.questProgress = 0;
    this.questFlash = 1.6;
    const nq = this.currentQuest();
    if (nq) this.toast('📜 新任务：' + nq.title + ' · ' + nq.hint, 3.4);
    else this.toast('🎖 主线全部完成，沙漠属于你了', 3);
    this.saveGame();
  }
    });
  }
};
