// 游戏管理器 v4 — HUD / 相机 / 交互 / 特效
const { CONFIG, GameState } = require('../engine/config.js');
const { IsometricRenderer, TILE_W, TILE_H } = require('../engine/renderer.js');
const { InputManager } = require('../engine/input.js');
const { AudioEngine } = require('../engine/audio.js');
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

// ---------------- 存档（抖音小游戏 Storage / 浏览器 localStorage） ----------------
// 默认键保留给未登录/旧存档；登录后按账号切换成 moyu_excavator_save_v1@<账号id>
const SAVE_KEY = 'moyu_excavator_save_v1';

function saveRaw(obj, key) {
  try {
    const s = JSON.stringify(obj);
    const k = key || SAVE_KEY;
    if (typeof tt !== 'undefined' && tt.setStorageSync) { tt.setStorageSync(k, s); return true; }
    if (typeof localStorage !== 'undefined') { localStorage.setItem(k, s); return true; }
  } catch (e) { /* 存储不可用时静默失败 */ }
  return false;
}

function loadRaw(key) {
  try {
    const k = key || SAVE_KEY;
    let s = null;
    if (typeof tt !== 'undefined' && tt.getStorageSync) s = tt.getStorageSync(k);
    if (!s && typeof localStorage !== 'undefined') s = localStorage.getItem(k);
    if (!s) return null;
    return typeof s === 'string' ? JSON.parse(s) : s;
  } catch (e) { return null; }
}

function clearRaw(key) {
  try {
    const k = key || SAVE_KEY;
    if (typeof tt !== 'undefined' && tt.removeStorageSync) tt.removeStorageSync(k);
    if (typeof localStorage !== 'undefined') localStorage.removeItem(k);
  } catch (e) { /* ignore */ }
}

// ---------------- UI 配色 / 任务链 ----------------
const { UI, QUESTS, REWARD_ICON } = require('../ui/uiTheme.js');

// 角度归一到 [0, 2π)
const { normAngle } = require('../engine/util.js');

class GameManager {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.opts = opts;
    this.ctx = canvas.getContext('2d');

    this.renderer = new IsometricRenderer(canvas, opts);
    this.input = new InputManager(canvas, this.renderer.width, this.renderer.height);

    // 程序化音频：背景音乐 / 引擎声 / 环境音 / 音效（首次点击后解锁）
    this.audio = new AudioEngine();
    this.audio.attach();
    this.input.viewScale = opts.viewScale || 1;
    this.input.viewOffX = opts.viewOffX || 0;
    this.input.viewOffY = opts.viewOffY || 0;
    this.world = new World();

    this.state = GameState.MENU;
    this.lastTime = 0;
    this.gameTime = 0;

    // ---- 登录 / 开始 / 游戏三态 ----
    // screen: 'login' 登录界面 | 'start' 开始界面 | 'game' 游戏中
    this.screen = 'login';
    this.account = null;
    this.saveKey = SAVE_KEY;

    this.messages = [];
    this.particles = [];
    this.floatTexts = [];
    this.shake = 0;

    this.ui = {
      showShelterPanel: false,
      showGarage: false,
      showModelPanel: false,
      confirmRestart: false,
      showSettings: false
    };

    this.searching = null;
    this.searchTimer = 0;
    this.nearBuilding = null;

    // ---- 自适应画质（掉帧时自动降档，保证流畅） ----
    this._qAcc = 0;
    this._qFrames = 0;
    this._qHold = 0;
    // 世界层渲染倍率：固定 1:1（不再动态降分辨率，画面保持高清）
    this.renderScale = 1;
    this.scene = null;

    // ---- 昼夜 / 夜袭 ----
    this.dayLength = CONFIG.DAY_LENGTH || 360;   // 现实秒 = 1 个游戏日（昼夜流速比原先慢一倍）
    this.clock = 0.24;             // 0 = 06:00
    this.nightStarted = false;
    this.wave = { active: false, left: 0, total: 0, killed: 0, timer: 0 };
    this.turretTimer = 0;

    // ---- 任务 ----
    this.questIndex = 0;
    this.questProgress = 0;
    this.questCounts = {};
    this.questFlash = 0;

    // ---- 基地面板 ----
    this.panelButtons = null;
    this.panelCloseRect = null;
    this.confirmButtons = null;

    // ---- 存档 / 随机事件 / Boss ----
    this.saveTimer = 0;
    this.eventTimer = 42 + Math.random() * 26;
    this.markers = [];
    this.bossRef = null;
    this.guideStage = 0;
    this.guideReplay = null;
    this.hpFlash = 0;
    this.kills = 0;
    this._lastHp = null;
    this.dustTimer = 0;
    this._lastWxTarget = null;
    this._warnTimer = 3;         // 低油/低血语音提示节流
    this._searchSfx = 0;         // 搜刮翻找音效节流
    this._zombieSfx = 0;         // 丧尸攻击音效节流
    this._lastShelterHp = null;
    this._setDrag = null;        // 正在拖动的设置滑块（'music' | 'sfx'）
    // 换车面板预览：拖动旋转视角（角度 / 惯性 / 拖动状态）
    this.modelPreviewAngle = -Math.PI / 9;
    this.modelPreviewRect = null;
    this._modelDrag = null;
    this._modelSpin = 0;

    this.layout = this.computeLayout();
    this.setupActionButtons();

    // ---- 营地布局编辑器 ----
    this.editMode = false;
    this._ptDown = false;          // 指针按下沿检测
    this._editDrag = null;         // 正在拖的建筑
    this._faceDrag = null;         // 正在拖的朝向箭头手柄
    this.editSel = null;           // 当前选中的建筑（点选后点地面可放置）
    this._editMsg = '';
    this._editMsgT = 0;
    // 营地建筑旋转步进（15/30/45/60/90°，朝向箭头可拖任意角度）
    this.campRotDeg = 90;
    this._editBackup = null;
    this._editClock = 0;

    // ---- 开发者模式（营地外荒野摆放）----
    this.devMode = false;
    this.devSelected = null;       // { obj, kind: 'building' | 'prop' | 'drop' }
    this.devDrag = null;
    this.devPan = null;
    this.devRotDrag = false;       // 正在拖动朝向滑杆
    // 撤销 / 重做历史（快照栈）
    this.devHistory = [];
    this.devHistoryIdx = -1;
    this.devDirty = false;
    this._zHeld = false;
    this._yHeld = false;
    this.devPalette = null;        // 'building' | 'prop' | 'resource'
    this.devPaletteRect = null;
    this.devPaletteButtons = null;
    // 旋转步进：15/30/45/60/90°（建筑和道具都按此步进，滑杆/朝向箭头可任意角度）
    this.devRotDeg = 15;
    // 画面缩放：1× 为常规镜头，0.5×~2×（仅开发者模式）
    this.devZoom = 1;
    this._devWheel = false;
    this._devZoomKey = false;
    this.devMsg = '';
    this.devMsgT = 0;

    this.isTouch = (typeof window !== 'undefined' && ('ontouchstart' in window)) ||
      typeof tt !== 'undefined';

    // 只有真正在游戏画面里，右下角动作按钮才接管点击；
    // 登录页软键盘、各类弹窗盖在上面时，点击必须落到 UI 上
    if (this.input) {
      const uiBlocking = () => this.screen !== 'game' || this.editMode || this.devMode ||
        this.ui.showShelterPanel || this.ui.showGarage || this.ui.showModelPanel ||
        this.ui.confirmRestart || this.ui.showSettings;
      this.input.actionGuard = () => !uiBlocking();
      // UI 为主时放宽点击容差，避免手指微抖导致按钮点击丢失
      this.input.uiTapMode = uiBlocking;
      // 场景 HUD 上的按钮区（设置 / 改装 / 布局…）同样按 UI 点击判定
      this.input.uiHitTest = (x, y) => this.isHudUiPoint(x, y);
    }

    this.input.onTap((pos) => this.onTap(pos));

    this.init();
    // 登录成功后才按账号读取存档；账号系统见 js/ui/login.js
    this.initLoginFlow();
  }

  // ========================================================
  computeLayout() {
    const W = this.renderer.width, H = this.renderer.height;
    // 手机档：按钮与所有 HUD 容器一起放大，字号放大后才不会互相压字
    const phone = UI.isPhone();
    const bs = phone ? 96 : Math.max(64, Math.min(88, W * 0.115));
    const gap = phone ? 14 : bs * 0.16;
    const margin = W * 0.035;
    const bx = W - margin - bs;
    const by = H - margin - bs;
    const dateChip = phone ? { x: 16, y: 16, w: 190, h: 84 } : { x: 16, y: 16, w: 172, h: 54 };
    const quest = phone ? { x: 16, y: 112, w: 292, h: 100 } : { x: 16, y: 82, w: 234, h: 64 };
    const vehicle = phone ? { x: 16, y: 222, w: 292, h: 96 } : { x: 16, y: 152, w: 234, h: 64 };
    const mini = phone ? { x: W - margin - 120, y: 104, size: 120 } : { x: W - margin - 100, y: 88, size: 100 };
    // 左右两列 HUD 之间留出的中轴通知区：尸潮/尸王/避难所血条与 Toast 都放这里，
    // 不再和左侧任务栏、右侧小地图互相压字
    const center = {
      x: (quest.x + quest.w + mini.x) / 2,
      w: Math.max(180, mini.x - (quest.x + quest.w) - 28),
      y: phone ? 118 : 112
    };
    // 左右两条工具列统一宽度，并与小地图左右边界对齐，视觉上成为一条完整右轨
    const chipW = mini.size;
    const chipH = phone ? 44 : 34;
    const rightX = mini.x;
    const chips = {
      baseChip: phone ? { x: W - margin - 76, y: 16, w: 76, h: 76 } : { x: W - margin - 62, y: 16, w: 62, h: 62 },
      editChip: { x: rightX, y: phone ? 236 : 200, w: chipW, h: chipH },
      restartChip: { x: rightX, y: phone ? 290 : 242, w: chipW, h: chipH },
      devChip: { x: rightX, y: phone ? 344 : 284, w: chipW, h: chipH },
      settingsChip: { x: 16, y: phone ? 326 : 224, w: chipW, h: chipH },
      garageChip: { x: 16, y: phone ? 380 : 266, w: chipW, h: chipH },
      modelChip: { x: 16, y: phone ? 434 : 308, w: chipW, h: chipH }
    };
    return {
      W, H, bs, gap, margin, phone,
      buttons: [
        { id: 'interact', x: bx, y: by, icon: '🤝', label: '交互' },
        { id: 'attack', x: bx - bs - gap, y: by, icon: '⚔️', label: '攻击' },
        { id: 'dig', x: bx, y: by - bs - gap, icon: '⛏️', label: '挖掘' },
        { id: 'shelter', x: bx - bs - gap, y: by - bs - gap, icon: '🏠', label: '基地' },
        { id: 'missile', x: bx - bs * 2 - gap * 2, y: by, icon: '🚀', label: '导弹' }
      ],
      // 顶部信息条 / 左侧任务与车况 / 小地图 / 中轴通知区 / 载重条（HUD 与点击排除区共用）
      dateChip,
      resStart: phone ? 214 : 196,
      resPadRight: phone ? 110 : 78,
      resH: phone ? 56 : 40,
      quest,
      vehicle,
      mini,
      miniRect: { x: mini.x, y: mini.y, w: mini.size, h: mini.size },
      center,
      loadBar: phone ? { x: W / 2 - 110, y: H - 300, w: 220, h: 52 } : { x: W / 2 - 84, y: H - 256, w: 168, h: 40 },
      tipY: phone ? H - 370 : H - 192,
      ...chips
    };
  }

  setupActionButtons() {
    this.actions = { dig: false, attack: false, interact: false, shelter: false, missile: false };
    this.actionCooldowns = { dig: 0.25, attack: 0.3, interact: 0.35, shelter: 0.5, missile: 2.5 };
    this.actionTimers = { dig: 0, attack: 0, interact: 0, shelter: 0, missile: 0 };

    for (const b of this.layout.buttons) {
      this.input.registerActionButton(b.id, b.x, b.y, this.layout.bs, this.layout.bs,
        () => { this.audio.unlock(); this.audio.play('tap'); this.actions[b.id] = true; },
        () => { if (b.id !== 'missile') this.actions[b.id] = false; });
    }
  }

  init() {
    // 出生点放在主街中段（营地大门内），正对避难所
    const sx = 6, sy = 6;
    this.world.excavator = new Excavator(sx, sy);
    this.world.shelter = new Shelter(0, 0);
    // 有存档就沿用存档种子，保证地图物件与上次完全一致；新开局则生成新种子
    const savedSeed = this._bootSave && Number.isFinite(this._bootSave.worldSeed)
      ? this._bootSave.worldSeed : 0;
    this.worldSeed = savedSeed > 0 ? savedSeed : (Math.floor(Math.random() * 2000000000) + 1);
    this.world.generateWorld(this.worldSeed);
    // 预载：先把营地建筑的昼夜贴图烘焙好，避免开到跟前才出现
    this.world.preloadCampSprites(this.renderer);
    // 夜袭战报：任何来源的波次丧尸死亡（挖斗 / 履带 / 哨塔 / 居民）都计入本夜击杀
    this.world.onZombieKilled = (z) => {
      if (this.wave && this.wave.active && z && z.wave) {
        this.wave.killed = (this.wave.killed || 0) + 1;
      }
    };

    this.state = GameState.PLAYING;
    this.messages = [];
    this.particles = [];
    this.floatTexts = [];
    this.searching = null;
    this.searchTimer = 0;
    this.gameTime = 0;

    this.clock = 0.24;
    this.nightStarted = false;
    this.world.weather = CONFIG.WEATHER.CLEAR;
    if (this.world.wx) {
      this.world.wx.type = CONFIG.WEATHER.CLEAR;
      this.world.wx.target = CONFIG.WEATHER.CLEAR;
      this.world.wx.k = 0;
      this.world.wx.timer = 24;
      this.world.wx.flash = 0;
      this.world.wx.bolt = null;
      this.world.wx.wind = 0.22;
    }
    this.wave = { active: false, left: 0, total: 0, killed: 0, timer: 0 };
    this.turretTimer = 0;
    this.questIndex = 0;
    this.questProgress = 0;
    this.questCounts = {};
    this.questFlash = 0;
    this.panelButtons = null;
    this.markers = [];
    this.ui.showGarage = false;
    this.ui.showModelPanel = false;
    this.garageButtons = null;
    this.garageCloseRect = null;
    this.modelPanelButtons = null;
    this.modelPanelRect = null;
    this.modelPanelCloseRect = null;
    this.modelPreviewRect = null;
    this._modelDrag = null;
    this._modelSpin = 0;
    this.bossRef = null;
    this.guideStage = 0;
    this.guideReplay = null;
    this.hpFlash = 0;
    this.kills = 0;
    this._lastHp = null;
    this.dustTimer = 0;
    this._lastWxTarget = null;
    this._warnTimer = 3;
    this._fuelCallMarker = null;
    this._searchSfx = 0;
    this._zombieSfx = 0;
    this._lastShelterHp = null;
    this.eventTimer = 42 + Math.random() * 26;
    this.renderer.setClock(this.clock);

    // 相机立即对准
    this.renderer.camX = (sx - sy) * (TILE_W / 2);
    this.renderer.camY = (sx + sy) * (TILE_H / 2) - this.layout.H * 0.07;

    this.toast('开上挖掘机，在末日沙漠里活下去', 3);
    if (!this.audio.ready) this.toast('🔊 点一下屏幕开启背景音乐与音效', 3.4);
  }

  // ========================================================
  // 存档 / 读档
  // ========================================================
  buildSave() {
    const s = this.world.shelter, ex = this.world.excavator;
    const modules = {};
    for (const k in s.modules) modules[k] = { built: !!s.modules[k].built, level: s.modules[k].level || 0 };
    const inventory = Object.assign({}, s.inventory);
    const assignee = this.world.fuelCall && this.world.fuelCall.assignee;
    if (assignee && assignee.fuelLoad > 0) inventory.fuel = (inventory.fuel || 0) + assignee.fuelLoad;
    return {
      v: 3,   // v3：森林/湖泊/城区/小镇/村庄分区大地图（v2 存档保留进度、重建荒野建筑）
      clock: this.clock,
      day: s.day,
      questIndex: this.questIndex,
      questProgress: this.questProgress,
      questCounts: Object.assign({}, this.questCounts),
      inventory,
      modules,
      shelterHp: s.hp,
      residents: s.residents.map(n => ({
        name: n.name,
        title: (n.profile && n.profile.title) || '幸存者',
        id: n.id, x: n.x, y: n.y, hp: n.hp, isAlive: n.isAlive,
        isFollowing: n.isFollowing, carry: n.carry, carryType: n.carryType
      })),
      resourceDrops: this.world.resourceDrops.filter(d => !d.isCollected && d.amount > 0).map(d => ({
        x: d.x, y: d.y, type: d.type, amount: d.amount,
        lifetime: d.lifetime, maxLifetime: d.maxLifetime, dev: d.dev
      })),
      wave: Object.assign({}, this.wave),
      zombies: this.wave.active ? this.world.zombies.filter(z => z.isAlive).map(z => ({
        x: z.x, y: z.y, type: z.type, hp: z.hp, maxHp: z.maxHp,
        damage: z.damage, speed: z.speed, size: z.size, color: z.color, skin: z.skin,
        rotation: z.rotation, attackTimer: z.attackTimer, isBoss: !!z.isBoss
      })) : [],
      ex: {
        x: ex.x, y: ex.y, rotation: ex.rotation,
        hp: ex.hp, fuel: ex.fuel,
        carried: Object.assign({}, ex.carriedResources),
        total: ex.totalCarried,
        upgrades: Object.assign({}, ex.upgrades),
        model: ex.modelId || 'classic'
      },
      // 地图种子 + 已摧毁物件：读档后按同一张地图精确移除，破坏不可逆
      worldSeed: this.worldSeed || 0,
      destroyedProps: this.world.destroyedProps ? Array.from(this.world.destroyedProps) : [],
      buildings: this.world.buildings.map(b => ({
        x: b.x, y: b.y, type: b.type, searched: b.searched, hp: b.hp
      })),
      weather: this.world.weather,
      time: this.gameTime,
      kills: this.kills,
      guideStage: this.guideStage
    };
  }

  saveGame() {
    if (this.state === GameState.GAME_OVER) return false;
    return saveRaw(this.buildSave(), this.saveKey);
  }

  // 只清游戏进度；营地布局 / 荒野摆放是玩家作品，重开必须保留
  clearSave() { clearRaw(this.saveKey); }

  // 读取当前账号的原始存档（登录切换账号时用于对齐世界种子，避免地图错位）
  readSaveData() { return loadRaw(this.saveKey); }

  loadGame() {
    const data = loadRaw(this.saveKey);    // v2 旧存档兼容：保留生存进度，但荒野按新版分区地图重新生成
    if (!data || (data.v !== 2 && data.v !== 3)) return false;
    try {
      const s = this.world.shelter, ex = this.world.excavator;
      if (Number.isFinite(data.worldSeed) && data.worldSeed > 0) this.worldSeed = data.worldSeed;
      this.world.fuelCall = null;
      s.day = data.day || 1;
      if (typeof data.shelterHp === 'number') s.hp = data.shelterHp;
      this.clock = typeof data.clock === 'number' ? data.clock : this.clock;
      this.nightStarted = this.clock >= 0.66;
      this.bossRef = null;
      if (data.wave && typeof data.wave.active === 'boolean') {
        this.wave = Object.assign({ active: false, left: 0, total: 0, killed: 0, timer: 0 }, data.wave);
        if (this.wave.active && Array.isArray(data.zombies)) {
          this.world.zombies = data.zombies.map(saved => {
            const z = new Zombie(saved.x, saved.y, saved.type);
            for (const key of ['hp', 'maxHp', 'damage', 'speed', 'size', 'color', 'skin', 'rotation', 'attackTimer', 'isBoss']) {
              if (saved[key] != null) z[key] = saved[key];
            }
            // 波次标记：读档后这些丧尸仍属于本夜尸潮（战报 / 提前结束都依赖它）
            z.wave = true;
            if (z.isBoss) this.bossRef = z;
            return z;
          });
          // 读档补足环境丧尸，避免夜袭读档后野外空荡荡
          const wScale = this.world.scale;
          if (Number.isFinite(wScale) && wScale > 0) {
            const cap = Math.round(30 * wScale * 0.8);
            const target = Math.round(cap * 0.6);
            for (let i = 0; i < 40 && this.world.zombies.length < target; i++) this.world.spawnZombies();
          }
        }
      } else if (this.clock >= 0.66 && this.clock < 0.97) {
        this.startWave();
      } else {
        this.wave = { active: false, left: 0, total: 0, killed: 0, timer: 0 };
      }
      this.world.hordeActive = this.wave.active;
      this.questIndex = data.questIndex || 0;
      this.questProgress = data.questProgress || 0;
      this.questCounts = data.questCounts && typeof data.questCounts === 'object' ? Object.assign({}, data.questCounts) : {};
      // 存活天数以存档天数校准（兼容旧存档里天数计数偏少的情况）
      this.questCounts.day = Math.max(this.questCounts.day || 0, s.day);
      if (data.inventory) for (const k in data.inventory) s.inventory[k] = data.inventory[k];
      if (data.modules) {
        for (const k in data.modules) {
          if (!s.modules[k]) continue;
          s.modules[k].built = !!data.modules[k].built;
          s.modules[k].level = data.modules[k].level || 0;
        }
      }
      if (Array.isArray(data.residents)) {
        s.residents = data.residents.map(n => {
          const profile = NPC.getProfiles().find(p => n.id && p.id === n.id) || NPC.getProfiles().find(p => p.name === n.name) ||
            { id: n.id || n.name, name: n.name, title: n.title || '幸存者', color: '#888', skin: '#EFC8A6', hair: '#2A1E16', bonus: {} };
          const npc = new NPC(profile, Number.isFinite(n.x) ? n.x : s.x, Number.isFinite(n.y) ? n.y : s.y);
          // 保留存档里的显示名（同名序号），不要被档案默认名覆盖
          if (n.name) npc.name = n.name;
          npc.isRecruited = true;
          npc.isAlive = n.isAlive !== false;
          if (typeof n.hp === 'number') npc.hp = n.hp;
          npc.isFollowing = !!n.isFollowing;
          npc.carry = n.carry || 0;
          npc.carryType = n.carryType || npc.carryType;
          return npc;
        });
        this.world.npcs = this.world.npcs.filter(n => !n.isRecruited).concat(s.residents);
      }
      if (Array.isArray(data.resourceDrops)) {
        this.world.resourceDrops = data.resourceDrops.map(d => {
          const drop = new ResourceDrop(d.x, d.y, d.type, d.amount);
          drop.x = d.x; drop.y = d.y;
          if (typeof d.lifetime === 'number') drop.lifetime = d.lifetime;
          if (typeof d.maxLifetime === 'number') drop.maxLifetime = d.maxLifetime;
          if (d.dev) drop.dev = d.dev;
          return drop;
        });
      }
      if (data.ex) {
        ex.x = data.ex.x; ex.y = data.ex.y;
        ex.rotation = data.ex.rotation || 0;
        ex.hp = data.ex.hp; ex.fuel = data.ex.fuel;
        // 车型（旧存档没有该字段时保持默认车型）
        if (data.ex.model && typeof ex.setModel === 'function') ex.setModel(data.ex.model);
        if (data.ex.upgrades && typeof data.ex.upgrades === 'object') {
          for (const key in ex.upgrades) {
            const lv = data.ex.upgrades[key];
            if (Number.isFinite(lv)) ex.upgrades[key] = Math.max(0, Math.min(5, Math.floor(lv)));
          }
        }
        // 读档时若燃油为 0，发放少量应急燃油，避免永久卡死无法移动
        if (!(ex.fuel > 0.01)) {
          ex.fuel = Math.min(ex.maxFuel, 10);
          this._fuelRescue = true;
        }
        ex.carriedResources = data.ex.carried || {};
        ex.totalCarried = data.ex.total || 0;
      }
      if (typeof ex.syncResidentBonuses === 'function') ex.syncResidentBonuses(s);
      // 开发者模式保存过荒野摆放时，以那份摆放为准，不再用旧存档里的建筑覆盖
      // v2 旧存档不恢复建筑：地图已按森林/湖泊/城区/小镇重新规划，旧坐标会错位
      if (data.v >= 3 && !hasWorldLayout() && Array.isArray(data.buildings) && data.buildings.length) {
        const generated = this.world.buildings;
        let saved = data.buildings.map(b => {
          const bb = new Building(b.x, b.y, b.type);
          bb.searched = !!b.searched;
          if (typeof b.hp === 'number') bb.hp = b.hp;
          return bb;
        });
        // 去重：早期版本重复合并可能留下叠在一起的建筑
        const uniq = [];
        for (const b of saved) {
          if (uniq.some(o => Math.hypot(o.x - b.x, o.y - b.y) < 2.0)) continue;
          uniq.push(b);
        }
        saved = uniq;
        this.world.buildings = saved;
        // 旧存档里没有的新建筑类型：按类型逐个补齐（保留玩家已探索的进度）
        const NEW_TYPES = [
          'clinic', 'rest_stop', 'pesticide_depot', 'pipe_node', 'fuel_cistern', 'school_bus',
          'water_tower', 'supply_truck', 'comms_tower', 'drive_in', 'rail_yard',
          'solar_farm', 'wind_pump', 'checkpoint', 'concrete_plant',
          'suspension_bridge', 'bunker', 'refinery', 'dam_gate'
        ];
        const present = {};
        for (const b of saved) present[b.type] = true;
        const missing = NEW_TYPES.filter(t => !present[t]);
        if (missing.length) {
          for (const b of generated) {
            if (missing.indexOf(b.type) < 0) continue;
            let clash = false;
            for (const o of saved) {
              if (Math.hypot(o.x - b.x, o.y - b.y) < 3.2) { clash = true; break; }
            }
            if (!clash) this.world.buildings.push(b);
          }
        }
      }
      // 已摧毁的地图物件：按存档记录从重新生成的地图上永久移除
      if (this.world.destroyedProps) {
        if (Array.isArray(data.destroyedProps)) {
          this.world.destroyedProps = new Set(data.destroyedProps.filter(k => typeof k === 'string'));
        }
        if (this.world.applyDestroyedProps) this.world.applyDestroyedProps();
      }
      this.gameTime = data.time || 0;
      this.kills = Number.isFinite(data.kills) ? Math.max(0, Math.floor(data.kills)) : 0;
      this.guideStage = Number.isInteger(data.guideStage) ? Math.max(0, Math.min(3, data.guideStage))
        : (this.gameTime > 45 ? 3 : this.gameTime > 30 ? 2 : this.gameTime > 7 ? 1 : 0);
      this.guideReplay = null;
      if (data.weather && this.world.wx) {
        this.world.weather = data.weather;
        this.world.wx.target = data.weather;
        this.world.wx.type = data.weather;
        this.world.wx.k = 1;
        this.world.wx.timer = 45;
        this._lastWxTarget = data.weather;
      }
      // 恢复模块带来的载重上限
      if (s.modules.storage && s.modules.storage.built) {
        CONFIG.EXCAVATOR.CARRY_CAPACITY = 300 + s.modules.storage.level * 12;
      }
      this.renderer.setClock(this.clock);
      this.renderer.camX = (ex.x - ex.y) * (TILE_W / 2);
      this.renderer.camY = (ex.x + ex.y) * (TILE_H / 2) - this.layout.H * 0.07;
      if (!data.questCounts) {
        const q = this.currentQuest();
        if (q && q.key !== 'build') this.questCounts[q.key] = this.questProgress;
        if (s.modules.storage && s.modules.storage.built) this.questCounts.build = 1;
        if (s.residents.length) this.questCounts.recruit = 1;
        if (s.day > 1) this.questCounts.night = 1;
      }
      this.syncQuestProgress();
      this.toast('💾 继续上次存档 · 第 ' + s.day + ' 天', 2.8);
      return true;
    } catch (e) {
      return false;
    }
  }

  // ========================================================
  toast(text, dur = 2.2) {
    this.messages.push({ text, time: dur, total: dur });
    if (this.messages.length > 4) this.messages.shift();
  }

  floatText(x, y, text, color = '#FFD86A') {
    this.floatTexts.push({ x, y, text, color, life: 1.1, max: 1.1, vy: -0.9 });
  }

  burst(x, y, color, count = 8, power = 1.6, z = 0.3) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.6 + Math.random()) * power;
      this.particles.push({
        x, y, z,
        vx: Math.cos(a) * sp * 0.5,
        vy: Math.sin(a) * sp * 0.5,
        vz: 1.4 + Math.random() * 1.8,
        life: 0.5 + Math.random() * 0.45,
        max: 0.95,
        color,
        size: 2 + Math.random() * 3
      });
    }
  }

  // ========================================================
  inRect(pos, r) {
    return !!r && pos.x >= r.x && pos.x <= r.x + r.w && pos.y >= r.y && pos.y <= r.y + r.h;
  }

  // HUD 上不参与走位的区域（顶部信息条 / 左侧任务车况 / 右侧小地图按钮 / 载重条），
  // 这些位置上的点击按 UI 判定处理：允许手指抖动与稍长按压
  // HUD 可交互 / 不可穿过的矩形清单：布局调整后这里自动同步，
  // 不再散落硬编码的坐标范围，避免漏掉某个按钮造成点地误移动
  hudUiRects() {
    const L = this.layout;
    if (!L) return [];
    return [L.dateChip, L.quest, L.vehicle, L.miniRect, L.baseChip,
      L.editChip, L.restartChip, L.devChip, L.settingsChip, L.garageChip, L.modelChip, L.loadBar];
  }

  isHudUiPoint(x, y) {
    const L = this.layout;
    if (!L) return false;
    // 顶部天数 + 资源条整行都算 UI
    if (y < L.dateChip.y + L.dateChip.h + 12) return true;
    const pad = 8;
    const list = this.hudUiRects();
    for (const r of list) {
      if (!r) continue;
      if (x >= r.x - pad && x <= r.x + r.w + pad &&
        y >= r.y - pad && y <= r.y + r.h + pad) return true;
    }
    return false;
  }

  onTap(pos) {
    // 任何一次点击都尝试解锁音频（移动端必须由手势触发）
    this.audio.unlock();
    // 登录 / 开始界面：点击交给账号界面处理
    if (this.screen && this.screen !== 'game') { this.handleLoginTap(pos); return; }
    // 布局编辑 / 开发者模式下 HUD 隐藏，点击只交给编辑器处理
    if (this.editMode || this.devMode) return;

    // 设置面板打开时：只处理面板内的按钮，滑条拖动交给 updateSettingsDrag
    if (this.ui.showSettings) {
      if (this.inRect(pos, this.settingsCloseRect)) {
        this.audio.play('ui_close');
        this.ui.showSettings = false;
        this._setDrag = null;
        return;
      }
      if (this.inRect(pos, this.settingsFontRect)) {
        this.audio.play('tap');
        UI.setFontPref(UI.largeNow() ? 'standard' : 'large');
        this.toast('🔤 界面字号已切换为「' + (UI.largeNow() ? '大' : '标准') + '」', 1.8);
        return;
      }
      if (this.inRect(pos, this.settingsMuteRect)) {
        this.audio.play('tap');
        this.audio.toggleMute();
        return;
      }
      if (this.inRect(pos, this.settingsGuideRect)) {
        this.audio.play('tap');
        this.ui.showSettings = false;
        this._setDrag = null;
        this.guideReplay = { stage: 0, next: this.gameTime };
        this.updateGuide();
        return;
      }
      // 直接点击滑条也能调节，不必按住拖动（方便一下点到 0 关掉音乐）
      for (const tr of this.settingsTracks || []) {
        if (!this.inRect(pos, tr)) continue;
        const x0 = tr.x + 8, x1 = tr.x + tr.w - 8;
        const v = Math.max(0, Math.min(1, (pos.x - x0) / Math.max(1, x1 - x0)));
        this.audio.unlock();
        if (this.audio.muted) this.audio.setMuted(false);
        this.applyVolumeTrack(tr.id, v);
        this._setDrag = tr.id;
        return;
      }
      // 点击面板外关闭
      const sp = this.settingsRect;
      if (sp && (pos.x < sp.x || pos.x > sp.x + sp.w || pos.y < sp.y || pos.y > sp.y + sp.h)) {
        this.audio.play('ui_close');
        this.ui.showSettings = false;
        this._setDrag = null;
      }
      return;
    }

    // 换车面板：选车 / 关闭 / 点面板外关闭
    if (this.ui.showModelPanel) {
      if (this.inRect(pos, this.modelPanelCloseRect)) {
        this.audio.play('ui_close');
        this.ui.showModelPanel = false;
        return;
      }
      for (const b of this.modelPanelButtons || []) {
        if (!this.inRect(pos, b)) continue;
        if (b.id === '__close') {
          this.audio.play('ui_close');
          this.ui.showModelPanel = false;
        } else if (b.id === '__rotL' || b.id === '__rotR') {
          const step = Math.PI / 12 * (b.id === '__rotL' ? -1 : 1);
          this.modelPreviewAngle = (this.modelPreviewAngle || 0) + step;
          this._modelDrag = null;
          this._modelSpin = 0;
          this.audio.play('tap');
        } else {
          this.selectExcavatorModel(b.id.slice(6));   // 'model_' 前缀
        }
        return;
      }
      const mp = this.modelPanelRect;
      if (mp && (pos.x < mp.x || pos.x > mp.x + mp.w || pos.y < mp.y || pos.y > mp.y + mp.h)) {
        this.audio.play('ui_close');
        this.ui.showModelPanel = false;
      }
      return;
    }

    // 车库改装面板：按钮 / 关闭 / 点面板外关闭
    if (this.ui.showGarage) {
      if (this.inRect(pos, this.garageCloseRect)) {
        this.audio.play('ui_close');
        this.ui.showGarage = false;
        return;
      }
      for (const b of this.garageButtons || []) {
        if (!this.inRect(pos, b)) continue;
        if (b.id === '__close') {
          this.audio.play('ui_close');
          this.ui.showGarage = false;
        } else if (b.id === '__horn') this.honkHorn();
        else this.tryUpgrade(b.id.slice(3));
        return;
      }
      const gp = this.garageRect;
      if (gp && (pos.x < gp.x || pos.x > gp.x + gp.w || pos.y < gp.y || pos.y > gp.y + gp.h)) {
        this.audio.play('ui_close');
        this.ui.showGarage = false;
      }
      return;
    }

    // 重新开局确认框优先接管点击
    if (this.ui.confirmRestart) {
      for (const b of this.confirmButtons || []) {
        if (this.inRect(pos, b)) {
          this.audio.play('tap');
          if (b.id === 'yes') this.restartGame();
          else this.ui.confirmRestart = false;
          return;
        }
      }
      return;
    }

    if (this.state === GameState.GAME_OVER) {
      this.restartGame();
      return;
    }

    if (this.ui.showShelterPanel) {
      // 关闭按钮
      if (this.inRect(pos, this.panelCloseRect)) {
        this.audio.play('ui_close');
        this.ui.showShelterPanel = false;
        return;
      }
      // 建造 / 升级按钮
      if (this.panelButtons) {
        for (const b of this.panelButtons) {
          if (this.inRect(pos, b)) {
            if (b.id === '__refuel') this.refuelAtPump();
            else this.tryBuildModule(b.id);
            return;
          }
        }
      }
      // 点击面板外关闭
      const p = this.panelRect;
      if (p && (pos.x < p.x || pos.x > p.x + p.w || pos.y < p.y || pos.y > p.y + p.h)) {
        this.audio.play('ui_close');
        this.ui.showShelterPanel = false;
      }
      return;
    }

    // 设置入口 / 车库入口（仅在没有任何弹窗时响应，避免叠出看不见的面板）
    if (this.inRect(pos, this.layout.settingsChip)) {
      this.audio.play('ui_open');
      this.ui.showSettings = true;
      this._setDrag = null;
      return;
    }
    if (this.inRect(pos, this.layout.garageChip)) {
      this.audio.play('ui_open');
      this.ui.showGarage = true;
      return;
    }
    // 「换车」入口：10 款挖掘机任选
    if (this.inRect(pos, this.layout.modelChip)) {
      this.audio.play('ui_open');
      this.ui.showModelPanel = true;
      this._modelDrag = null;
      this._modelSpin = 0;
      return;
    }

    // 点车况面板 = 打开车库改装（喇叭按钮在面板内）
    const vp = this.layout.vehicle;
    if (this.state === GameState.PLAYING && vp &&
      pos.x >= vp.x && pos.x <= vp.x + vp.w && pos.y >= vp.y && pos.y <= vp.y + vp.h) {
      this.audio.play('ui_open');
      this.ui.showGarage = true;
      return;
    }

    // 顶部「基地」按钮
    if (this.inRect(pos, this.layout.baseChip)) {
      this.audio.play('ui_open');
      this.ui.showShelterPanel = true;
      return;
    }
    // 「重开」按钮
    if (this.inRect(pos, this.layout.restartChip)) {
      this.audio.play('ui_open');
      this.ui.confirmRestart = true;
      return;
    }
    // 「开发者」按钮：荒野摆放编辑器
    if (this.inRect(pos, this.layout.devChip)) {
      this.audio.play('ui_open');
      this.toggleDevMode();
      return;
    }

    // 空白处点击：移动到这个位置（摇杆 / WASD 会随时打断）
    this.handleClickMove(pos);
  }

  // ========================================================
  // 点击移动：把点击位置换算成世界坐标，交给挖掘机当作目标点
  // HUD / 摇杆 / 按钮区域不触发，避免误触
  // ========================================================
  handleClickMove(pos) {
    if (this.state !== GameState.PLAYING) return;
    if (this.editMode || this.devMode) return;
    const ex = this.world.excavator;
    if (!ex) return;
    if (ex.fuel <= 0.01) {
      // 断油不再凭空发油：车已经向营地呼救，等幸存者送油过来
      this.toast('⛽ 挖掘机断油停摆，请等待营地救援', 2.4);
      return;
    }
    const L = this.layout, W = L.W, H = L.H;
    // HUD 上的所有卡片 / 按钮 / 小地图 / 载重条都不触发点地移动
    if (this.isHudUiPoint(pos.x, pos.y)) return;
    // 固定摇杆本体
    const j = this.input.joystick;
    if (j && Math.hypot(pos.x - j.cx, pos.y - j.cy) < j.radius + 14) return;
    // 底部键位提示
    if (pos.y > H - 34) return;

    const w = this.renderer.screenToWorld(pos.x, pos.y);
    // 目标点收进地图内
    const half = CONFIG.WORLD_WIDTH / 2 - 2;
    w.x = Math.max(-half, Math.min(half, w.x));
    w.y = Math.max(-half, Math.min(half, w.y));
    // 海岛：点海面也只会走到岸边，不会开进海里
    if (this.world.seaClamp) {
      const land = this.world.seaClamp(w.x, w.y);
      w.x = land.x;
      w.y = land.y;
    }
    ex.moveTarget = { x: w.x, y: w.y };
    ex.moveTimer = 10;
  }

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
  }

  // 油泵加油：优先消耗油库燃料，其次石油
  isNearFuelPoint() {
    const ex = this.world.excavator, fp = this.world.fuelPoint;
    return !!(ex && fp && Math.hypot(ex.x - fp.x, ex.y - fp.y) < 3.4);
  }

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
  }

  // 重新开局：只清游戏进度（第 1 天 / 关卡资源），
  // 开发者模式摆放、营地布局、营地建筑等级、营地外的掉落属于玩家成果，重开后原样保留
  restartGame() {
    this.ui.confirmRestart = false;
    this.ui.showShelterPanel = false;
    this.ui.showGarage = false;
    this.ui.showModelPanel = false;
    this.ui.showSettings = false;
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
    this._lastWxTarget = null;
    this.init();
    // 重开后沿用玩家选好的车型
    if (keptModel && this.world.excavator) this.world.excavator.setModel(keptModel);
    // 兜底：把 Storage 里的荒野摆放与营地布局再套用一次
    const keptDev = this.world.applyDevLayout();
    const keptCamp = this.world.applySavedCampLayout();
    // 营地建筑等级、营地外的掉落放回去
    this.restoreShelterModules(keptModules);
    this.restoreResourceDrops(keptDrops);
    // 布局套用后旋转/建造状态可能变化，重新预烘焙
    this.world.preloadCampSprites(this.renderer);
    this.saveGame();
    this.audio.play('restart');
    const keptLayout = keptDev || keptCamp;
    this.toast('🔄 已重新开局 · 第 1 天（建筑等级与掉落已保留' +
      (keptLayout ? '，布局已保留' : '') + '）', 2.6);
  }

  // 营地各建筑的建造状态与等级（重开时保留）
  snapshotShelterModules() {
    const out = {};
    const sh = this.world && this.world.shelter;
    if (!sh || !sh.modules) return out;
    for (const k in sh.modules) {
      out[k] = { built: !!sh.modules[k].built, level: sh.modules[k].level || 0 };
    }
    return out;
  }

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
  }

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
  }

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
  }

  // 车库：按喇叭（吸引丧尸 / 纯气氛）
  honkHorn() {
    this.audio.play('horn');
    const ex = this.world.excavator;
    if (ex) this.floatText(ex.x, ex.y, '滴——', '#FFE27A');
  }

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
  }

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
  }

  // ========================================================
  handleActions() {
    const ex = this.world.excavator;
    if (!ex) return;

    if (this.actions.missile) {
      this.actions.missile = false;
      if (this.actionTimers.missile <= 0) {
        if (ex.launchMissile(this.world)) {
          this.actionTimers.missile = this.actionCooldowns.missile;
          this.toast('🚀 导弹发射', 1.2);
        } else if (ex.missileCooldown <= 0) this.toast('没有可锁定的目标', 1.2);
      }
    }

    if (this.actions.dig && this.actionTimers.dig <= 0 && ex.tryDig()) {
      this.actionTimers.dig = this.actionCooldowns.dig;
    }
    if (this.actions.attack && this.actionTimers.attack <= 0 && ex.tryAttack()) {
      this.actionTimers.attack = this.actionCooldowns.attack;
      this.audio.play('swing');
    }

    // 交互
    if (this.actions.interact && this.actionTimers.interact <= 0) {
      this.actionTimers.interact = this.actionCooldowns.interact;
      this.handleInteract();
    }

    // 基地
    if (this.actions.shelter && this.actionTimers.shelter <= 0) {
      this.actionTimers.shelter = this.actionCooldowns.shelter;
      this.audio.play(this.ui.showShelterPanel ? 'ui_close' : 'ui_open');
      this.ui.showShelterPanel = !this.ui.showShelterPanel;
    }

    // 自动拾取
    const picked = this.world.pickupNearbyResources(ex, 1.6);
    if (picked.length > 0) {
      this.audio.play('pickup');
      const total = picked.reduce((s, p) => s + p.amount, 0);
      if (total > 0) this.floatText(ex.x, ex.y, '+' + total + ' 物资');
    }
  }

  handleToolImpact(res) {
    if (res.kind === 'dig') {
      this.audio.play('dig');
      this.burst(res.x, res.y, '#C9A172', 10, 2.2);
      switch (res.action) {
        case 'demolish':
          this.audio.play('metal_break');
          this.toast('💥 建筑拆除，获得材料', 1.6);
          this.shake = Math.max(this.shake, 8);
          break;
        case 'dig_up_resource':
          this.audio.play('dig_found');
          this.toast('✨ 挖到埋藏物资！', 1.6);
          this.floatText(res.x, res.y, '发现物资', '#FFE27A');
          this.addQuestProgress('dig', 1);
          break;
        case 'lucky_dig':
          this.audio.play('dig_found');
          this.toast('🎁 运气不错，挖到 ' + res.resourceType, 1.6);
          this.addQuestProgress('dig', 1);
          break;
        case 'hitting_building':
        case 'hitting_prop':
          this.audio.play('metal');
          break;
        case 'prop_destroyed':
          this.shake = Math.max(this.shake, 4);
          break;
      }
      if (this.world.excavator.fuel < 2) this.toast('⛽ 燃料不足，回基地补给', 2);
      return;
    }
    if (res.hitCount || res.propHits) {
      this.audio.play('hit');
      this.shake = Math.max(this.shake, 6);
      this.burst(res.x, res.y, res.hitCount ? '#E15241' : '#C9A172', 10, 2.4, 0.5);
    }
    if (res.killed.length) {
      this.audio.play('kill');
      this.kills += res.killed.length;
      this.toast('🗡️ 击杀 ' + res.killed.length + ' 只丧尸', 1.5);
      this.floatText(res.x, res.y, '+' + res.killed.length + ' 击杀', '#FF9B7A');
      this.addQuestProgress('kill', res.killed.length);
    }
  }

  // 车边 2.2 格内、还没被招募的幸存者
  findNearbyRecruit() {
    const ex = this.world.excavator;
    if (!ex) return null;
    return this.world.npcs.find(n => {
      if (!n.isAlive || n.isRecruited) return false;
      const dx = ex.x - n.x, dy = ex.y - n.y;
      return Math.sqrt(dx * dx + dy * dy) < 2.2;
    }) || null;
  }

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
  }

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
  }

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
  }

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
  }

  // ========================================================
  // 任务系统
  // ========================================================
  currentQuest() {
    return QUESTS[this.questIndex] || null;
  }

  addQuestProgress(key, n = 1) {
    const quests = QUESTS.slice(this.questIndex).filter(quest => quest.key === key);
    if (!quests.length || !Number.isFinite(n) || n <= 0) return;
    // 同一事件可能对应多个目标（如累计天数），按最大的需求封顶
    let cap = 0;
    for (const quest of quests) if (quest.need > cap) cap = quest.need;
    if (!this.questCounts) this.questCounts = {};
    this.questCounts[key] = Math.min(cap, (this.questCounts[key] || 0) + n);
    this.syncQuestProgress();
  }

  syncQuestProgress() {
    let q = this.currentQuest();
    while (q) {
      this.questProgress = Math.min(q.need, (this.questCounts && this.questCounts[q.key]) || 0);
      if (this.questProgress < q.need) break;
      this.completeQuest();
      q = this.currentQuest();
    }
  }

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

  // ========================================================
  // 昼夜循环 / 夜袭
  // ========================================================
  updateDayNight(dt) {
    const shelter = this.world.shelter;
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
      this.saveGame();
    }
    this.renderer.setClock(this.clock);
    if (this.questFlash > 0) this.questFlash -= dt;

    // 瞭望塔：尸潮到来前的提前预警
    if (this.clock >= 0.6 && this.clock < 0.66 && !this._watchWarned) {
      const wt = this.world.shelter.modules.watchtower;
      if (wt && wt.built) {
        this._watchWarned = true;
        const total = Math.min(22, 4 + this.world.shelter.day * 2);
        this.toast('🔭 瞭望塔：地平线扬起尘土，今晚约 ' + total + ' 只丧尸', 3.2);
      }
    }
    // 天黑 → 尸潮
    if (!this.nightStarted && this.clock >= 0.66 && this.clock < 0.97) {
      this.nightStarted = true;
      this.startWave();
    }
    // 天亮 → 收工
    if (this.nightStarted && this.clock >= 0.97) {
      if (this.wave.active) this.endWave(true);
    }
    this.updateWave(dt);
    // 供 NPC 判断是否该回营地躲避
    if (this.world) this.world.hordeActive = this.wave.active;
  }

  startWave() {
    const day = this.world.shelter.day;
    const total = Math.min(22, 4 + day * 2);
    const boss = day >= 3 && day % 3 === 0;
    this.wave = { active: true, left: total, total, killed: 0, timer: 1.2, boss, bossSpawned: false };
    this.audio.play('siren');
    this.toast(boss ? '☠️ 尸王今夜出动，撑到最后！' : '⚠️ 夜幕降临，尸潮来袭！活过今晚', 3.4);
    this.shake = Math.max(this.shake, boss ? 12 : 7);
  }

  updateWave(dt) {
    const w = this.wave;
    if (!w.active) return;
    if (w.left > 0) {
      w.timer -= dt;
      if (w.timer <= 0) {
        w.timer = Math.max(0.5, 1.4 - this.world.shelter.day * 0.08);
        this.spawnWaveZombie();
        w.left--;
      }
      return;
    }
    // 尸王：普通尸潮刷完后登场
    if (w.boss && !w.bossSpawned) {
      w.bossSpawned = true;
      this.spawnBoss();
      return;
    }
    // 全部清空 → 提前结束（只按本波丧尸判定，环境丧尸再多也不影响）
    const bossAlive = this.bossRef && this.bossRef.isAlive;
    const waveAlive = this.world.zombies.some(z => z.wave && z.isAlive);
    if (!bossAlive && !waveAlive) this.endWave(false);
  }

  spawnBoss() {
    const day = this.world.shelter.day;
    const ex = this.world.excavator;
    const a = Math.random() * Math.PI * 2;
    const z = this.world.spawnZombieAt(ex.x + Math.cos(a) * 15, ex.y + Math.sin(a) * 15, CONFIG.ZOMBIE_TYPE.TANK);
    if (!z) return;
    z.isBoss = true;
    z.wave = true;
    this.wave.total += 1;   // 尸王也算进本夜总数，击杀进度不会超过 100%
    z.hp = z.maxHp = 320 + day * 90;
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
    this.toast('☠️ 尸王出现！把它砸回沙子里', 3.4);
    this.shake = Math.max(this.shake, 14);
    this.burst(z.x, z.y, '#8A5A3A', 16, 2.4, 0.6);
  }

  spawnWaveZombie() {
    if (this.world.zombies.length > 34 * this.world.scale) return;
    const day = this.world.shelter.day;
    const ex = this.world.excavator;
    const a = Math.random() * Math.PI * 2;
    const d = 14 + Math.random() * 7;
    const type = Math.random() < 0.2 ? CONFIG.ZOMBIE_TYPE.FAST
      : (day >= 3 && Math.random() < 0.14 ? CONFIG.ZOMBIE_TYPE.TANK : CONFIG.ZOMBIE_TYPE.NORMAL);
    const z = this.world.spawnZombieAt(ex.x + Math.cos(a) * d, ex.y + Math.sin(a) * d, type);
    // 难度随天数上升：血量与伤害
    if (z) {
      z.wave = true;   // 本夜尸潮成员：战报与"打完了"判定只认这些
      const k = 1 + (day - 1) * 0.09;
      z.hp = z.maxHp = Math.round(z.maxHp * k);
      z.damage = Math.round(z.damage * (1 + (day - 1) * 0.05));
    }
  }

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
  }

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
  }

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
  }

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
  }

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
  }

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
  }

  eventSandstorm() {
    // 恶劣天气已关闭：沙暴事件改投补给空投，避免把天又变回沙尘
    if (CONFIG.HARSH_WEATHER_OFF) { this.eventAirdrop(); return; }
    this.world.weather = CONFIG.WEATHER.SANDSTORM;
    this.world.weatherTimer = 26;
    if (this.world.wx) {
      this.world.wx.target = CONFIG.WEATHER.SANDSTORM;
      this.world.wx.timer = 26;
    }
  }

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
  }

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
  }

  // ========================================================
  // 键盘快捷键（桌面端）
  // ========================================================
  handleKeyboard() {
    if (!this._kbHeld) this._kbHeld = {};
    const k = this.input.keys;
    const map = { Space: 'dig', KeyJ: 'attack', KeyE: 'interact', KeyB: 'shelter' };
    for (const code in map) {
      const id = map[code];
      const down = !!k[code];
      if (down && !this._kbHeld[id]) {
        this.actions[id] = true;
        this._kbHeld[id] = true;
      } else if (!down && this._kbHeld[id]) {
        this.actions[id] = false;
        this._kbHeld[id] = false;
      }
    }
  }

  // ========================================================
  // 设置面板：音乐 / 音效两个音量滑块（按住拖动，松手保持）
  // ========================================================
  // 按滑条 id 写入音量（拖动与点击共用）
  applyVolumeTrack(id, v) {
    if (id === 'music') this.audio.setMusicVolume(v);
    else if (id === 'engine') this.audio.setEngineVolume(v);
    else this.audio.setSfxVolume(v);
  }

  updateSettingsDrag() {
    const pt = this.input.pointer;
    if (!this.ui.showSettings || !pt.down) { this._setDrag = null; return; }
    if (!this._setDrag) {
      for (const tr of this.settingsTracks || []) {
        if (this.inRect(pt, tr)) { this._setDrag = tr.id; break; }
      }
      if (!this._setDrag) return;
      this.audio.unlock();
      if (this.audio.muted) {
        this.audio.setMuted(false);
        this.toast('🔊 声音已开启', 1.4);
      }
    }
    const tr = (this.settingsTracks || []).find(t => t.id === this._setDrag);
    if (!tr) { this._setDrag = null; return; }
    const x0 = tr.x + 8, x1 = tr.x + tr.w - 8;
    const v = Math.max(0, Math.min(1, (pt.x - x0) / Math.max(1, x1 - x0)));
    this.applyVolumeTrack(tr.id, v);
  }

  // 换车面板：预览区左右拖动 = 旋转整车视角（带惯性），不影响车辆行驶
  updateModelPreviewDrag(dt) {
    if (!this.ui.showModelPanel) {
      this._modelDrag = null;
      this._modelSpin = 0;
      return;
    }
    const pt = this.input.pointer;
    const rect = this.modelPreviewRect;
    if (!pt || !rect) { this._modelDrag = null; return; }
    if (this.modelPreviewAngle == null) this.modelPreviewAngle = -Math.PI / 9;
    if (pt.down && this.inRect(pt, rect)) {
      if (!this._modelDrag) this._modelDrag = { x: pt.x };
      const dx = pt.x - this._modelDrag.x;
      this._modelDrag.x = pt.x;
      if (Math.abs(dx) > 0.01) {
        const d = dx * 0.013;
        this.modelPreviewAngle += d;
        this._modelSpin = d / Math.max(dt, 0.008) * 0.5;
      }
    } else {
      if (this._modelDrag) this._modelDrag = null;
      if (Math.abs(this._modelSpin) > 0.0005) {
        this.modelPreviewAngle += this._modelSpin * dt;
        this._modelSpin *= Math.pow(0.015, dt);
        if (Math.abs(this._modelSpin) < 0.0005) this._modelSpin = 0;
      } else if (this._modelSpin) {
        this._modelSpin = 0;
      }
    }
  }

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
  }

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

    // 音频每帧跟随游戏状态（编辑/开发者模式也更新，避免引擎声卡住）
    this.updateAudio(dt);

    // 设置面板：冻结玩法，只处理滑块拖动
    if (this.ui.showSettings) return;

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
      if (ex.weaponKills.length) {
        this.kills += ex.weaponKills.length;
        this.addQuestProgress('kill', ex.weaponKills.length);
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
          this.burst(z.x, z.y, '#B8402F', 11, 2.6, 0.45);
          this.floatText(z.x, z.y, '碾压', '#FFC27A');
          this.addQuestProgress('kill', 1);
        }
        this.shake = Math.max(this.shake, ex.crushKills.length > 1 ? 8 : 5);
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

      // 履带扬尘
      this.dustTimer -= dt;
      if (ex.moving && this.dustTimer <= 0) {
        this.dustTimer = 0.085;
        const back = ex.rotation + Math.PI;
        for (let i = 0; i < 2; i++) {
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

    // 地图物件 / 建筑被彻底摧毁：碎片、掉落文字与音效反馈
    if (this.world.destroyEvents && this.world.destroyEvents.length) {
      const icons = { material: '🧱', food: '🍖', water: '💧', medicine: '💊', fuel: '⛽', oil: '🛢', noodle: '🍜', tool: '🔧' };
      for (const ev of this.world.destroyEvents) {
        if (ev.explosion) {
          this.audio.play('explosion');
          this.shake = Math.max(this.shake, 12);
        } else {
          this.audio.play('metal_break');
        }
        this.burst(ev.x, ev.y, ev.tree ? '#8A6A44' : '#C0A47C', 12, 2.1, 0.5);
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
      this.toast('💀 避难所被攻破了', 3);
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
  }

  // ========================================================
  // 营地布局编辑器
  //  - 入口：小地图下方「布局」按钮 / 桌面端 L 键
  //  - 拖动建筑到位 → 保存布局（写进 Storage，下次进游戏自动套用）
  //  - 编辑时冻结玩法、固定白天光照、镜头对准营地
  // ========================================================
  pollPointer() {
    const pt = this.input.pointer;
    if (pt.down && !this._ptDown) {
      this._ptDown = true;
      this.onPointerDown(pt);
    } else if (!pt.down && this._ptDown) {
      this._ptDown = false;
      this._editDrag = null;
      // 朝向箭头：只点不拖 → 转 90°；拖过 → 按拖动方向吸附
      if (this._faceDrag) {
        const f = this._faceDrag;
        if (!f.moved) {
          if (f.kind === 'camp') {
            this.world.rotateStructure(f.s, (this.campRotDeg || 90) * Math.PI / 180);
          } else f.s.rotation = normAngle((f.s.rotation || 0) + Math.PI / 2);
          if (this.devMode) this.devDirty = true;
        }
        this._faceDrag = null;
      }
      if (this.devMode) {
        // 拖动结束：保存并记录一次可撤销的改动
        if (this.devDirty) {
          this.saveDevLayout();
          this.devCommitHistory();
          this.devDirty = false;
        }
        this.devDrag = null;
        this.devPan = null;
        this.devRotDrag = false;
      }
    } else if (pt.down && (this._editDrag || this.devDrag || this.devPan || this.devRotDrag || this._faceDrag)) {
      this.onPointerDrag(pt);
    }
  }

  onPointerDown(pt) {
    if (this.devMode) { this.onDevPointerDown(pt); return; }
    if (!this.editMode) {
      if (this.ui.confirmRestart) return;
      const c = this.layout.editChip;
      if (pt.x >= c.x && pt.x <= c.x + c.w && pt.y >= c.y && pt.y <= c.y + c.h) {
        this.toggleCampEditor();
      }
      return;
    }
    for (const b of this.editorButtons()) {
      if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) {
        this.onEditorButton(b.id);
        return;
      }
    }
    // 旋转步进 chips：15/30/45/60/90°（选中建筑时立即按该角度转一步）
    for (const b of this.campAngleButtons()) {
      if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) {
        this.campRotDeg = b.deg;
        if (this.editSel) this.rotateSelected();
        else { this._editMsg = '先在下方选中一栋建筑'; this._editMsgT = 1.5; }
        return;
      }
    }
    // 建筑选择栏：点一下选中，再点地面就能放过去
    for (const c of this.editorCards()) {
      if (pt.x >= c.x && pt.x <= c.x + c.w && pt.y >= c.y && pt.y <= c.y + c.h) {
        this.editSel = (this.editSel === c.id) ? null : c.id;
        this._editMsg = '';
        return;
      }
    }
    // 朝向箭头手柄：点箭头转 90°，按住箭头还能拖着调向
    if (this.editSel) {
      const selS = this.campStructureById(this.editSel);
      if (selS) {
        const h = this.facingHandle(selS, 'camp');
        if (this.hitFacing(h, pt)) {
          this._editDrag = null;
          this._faceDrag = { s: selS, kind: 'camp', moved: false, sx: pt.x, sy: pt.y };
          this._editMsg = '';
          return;
        }
      }
    }
    const s = this.structureAt(pt.x, pt.y);
    if (s) {
      this.editSel = s.id;
      const uv = this.pointerUV(pt.x, pt.y);
      this._editDrag = { s: s, du: s.u - uv.u, dv: s.v - uv.v };
      this._editMsg = '';
      return;
    }
    // 点空地：把选中的建筑挪到手指位置
    if (this.editSel) this.placeSelected(pt);
  }

  // 自适应画质：持续掉帧时逐档关闭锦上添花的效果，恢复流畅后再逐档打开
  updateQuality(dt) {
    this._qAcc += dt;
    this._qFrames++;
    if (this._qAcc < 1.2) return;
    const avg = this._qAcc / this._qFrames;
    this._qAcc = 0;
    this._qFrames = 0;
    const r = this.renderer;
    if (avg > 0.021 && r.quality > 0.4) {
      r.quality = Math.max(0.4, Math.round((r.quality - 0.2) * 10) / 10);
      this._qHold = 3;
      this.applyRenderScale();
    } else if (avg < 0.018 && r.quality < 1) {
      this._qHold--;
      if (this._qHold <= 0) {
        r.quality = Math.min(1, Math.round((r.quality + 0.2) * 10) / 10);
        this._qHold = 2;
        this.applyRenderScale();
      }
    }
  }

  // 画质档位 → 世界层渲染倍率
  // 一律 1:1 渲染：低分辨率世界层再放大是画面发糊的主因，高清优先，
  // 掉帧交给画质档位去减特效密度，不再牺牲分辨率
  applyRenderScale() {
    this.renderScale = 1;
  }

  // ========================================================
  loop(timestamp) {
    if (!this.lastTime) this.lastTime = timestamp;
    const dt = Math.min(0.05, (timestamp - this.lastTime) / 1000);
    this.lastTime = timestamp;
    this.update(dt);
    this.render();
    this.updateQuality(dt);
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame((t) => this.loop(t));
    } else {
      setTimeout(() => this.loop(Date.now()), 1000 / CONFIG.TARGET_FPS);
    }
  }

  start() {
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame((t) => this.loop(t));
    } else {
      this.loop(Date.now());
    }
  }
}

require('../ui/campEditor.js').install(GameManager);
require('../ui/devMode.js').install(GameManager);
require('../ui/login.js').install(GameManager);
require('../ui/hud.js').install(GameManager);
require('../ui/panels.js').install(GameManager);
require('./renderPipeline.js').install(GameManager);

module.exports = { GameManager };
