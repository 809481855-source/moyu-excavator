// 游戏管理器 v4 — HUD / 相机 / 交互 / 特效
const { CONFIG, GameState } = require('../engine/config.js');
const { Platform } = require('../engine/platform.js');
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
const { Raider } = require('../entities/raider.js');
const {
  DEFAULT_LAYOUT, defaultOf, validatePlacement, saveLayoutList, clearSavedLayout
} = require('./campLayout.js');
const {
  BUILDING_LIST, PROP_LIST, RESOURCE_LIST,
  buildingLabel, propLabel, resourceLabel,
  hasWorldLayout, saveWorldLayout
} = require('./devLayout.js');

// ---------------- 存档（小游戏 Storage / 浏览器 localStorage，统一走适配层） ----------------
// 默认键保留给未登录/旧存档；登录后按账号切换成 moyu_excavator_save_v1@<账号id>
const SAVE_KEY = 'moyu_excavator_save_v1';

function saveRaw(obj, key) {
  try {
    return Platform.store.set(key || SAVE_KEY, JSON.stringify(obj));
  } catch (e) { return false; }
}

function loadRaw(key) {
  try {
    const s = Platform.store.get(key || SAVE_KEY);
    if (!s) return null;
    return typeof s === 'string' ? JSON.parse(s) : s;
  } catch (e) { return null; }
}

function clearRaw(key) {
  Platform.store.remove(key || SAVE_KEY);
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
      showSettings: false,
      showIslandMap: false
    };
    // 海岛探索：已勘探区划 / 当前区划 / 沙盘选中项
    this.exploredRegions = {};
    this.currentRegion = null;
    this.islandSelId = null;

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

    // ---- 手机端降温：限帧 + 低画质预算 ----
    // 手机档锁 30 帧（rAF 60Hz 时隔帧渲染），配合 DPR / 粒子 / 血迹限流，
    // 显著降低巨量尸潮时的 GPU 填充率与 CPU 占用，从根源上减少发热。
    this.phonePerf = UI.isPhone();
    this.targetFrameMs = this.phonePerf ? (1000 / 30) : (1000 / CONFIG.TARGET_FPS);
    this._lastStep = 0;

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
    this.blastFlash = 0;         // 导弹爆炸白闪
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
        this.ui.confirmRestart || this.ui.showSettings || this.ui.showIslandMap;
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
      mapChip: { x: rightX, y: phone ? 290 : 242, w: chipW, h: chipH },
      restartChip: { x: rightX, y: phone ? 344 : 284, w: chipW, h: chipH },
      devChip: { x: rightX, y: phone ? 398 : 326, w: chipW, h: chipH },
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
      // 桌面档右侧要完整让出「基地」按钮（62 宽 + 边距），第四格不再压到按钮下面
      resPadRight: phone ? 110 : 96,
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
    // 手机端性能预算：世界层据此启用低开销 AI / 渲染 LOD 与血迹上限
    this.world.mobile = !!this.phonePerf;
    this.world.bloodMax = this.phonePerf ? 180 : 420;
    // 白天丧尸不出动：新开局的初始世界只保留地形与资源，黄昏后才会重新聚集尸群
    if (!(this.clock >= 0.62 || this.clock < 0.04)) this.world.zombies.length = 0;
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
    // 昼夜切换提示：进入游戏 5 秒后弹出「天亮了」横幅
    this.phaseBanner = null;
    this._introDawnT = 5;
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
    this.ui.showIslandMap = false;
    this.islandSelId = null;
    this.currentRegion = null;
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
    this.blastFlash = 0;         // 导弹爆炸白闪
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
        rotation: z.rotation, attackTimer: z.attackTimer, isBoss: !!z.isBoss, isRaider: !!z.isRaider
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
      guideStage: this.guideStage,
      // 海岛勘探进度：区划 id 列表（沙盘据此揭示远处地标）
      exploredRegions: Object.keys(this.exploredRegions || {})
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
      this.phaseBanner = null;
      this._introDawnT = 5;
      this.bossRef = null;
      if (data.wave && typeof data.wave.active === 'boolean') {
        this.wave = Object.assign({ active: false, left: 0, total: 0, killed: 0, timer: 0 }, data.wave);
        // 读档恢复尸潮时同步并发上限，避免旧存档沿用无上限导致手机过热
        if (this.wave.active) this.world.hordeCap = this.phonePerf ? 120 : 200;
        if (this.wave.active && Array.isArray(data.zombies)) {
          this.world.zombies = data.zombies.map(saved => {
            const z = saved.isRaider
              ? new Raider(saved.x, saved.y)
              : new Zombie(saved.x, saved.y, saved.type);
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
        // 旧存档没有外环区划：把新生成的外环地标补回去，
        // 保证老玩家也能看到港口 / 灯塔 / 高地等新区域
        for (const b of generated) {
          if (b.zone !== 'outer') continue;
          let clash = false;
          for (const o of saved) {
            if (Math.hypot(o.x - b.x, o.y - b.y) < 3.2) { clash = true; break; }
          }
          if (!clash) saved.push(b);
        }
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
      // 海岛勘探进度：旧存档没有这个字段时从空记录开始
      this.exploredRegions = {};
      if (Array.isArray(data.exploredRegions)) {
        for (let i = 0; i < data.exploredRegions.length; i++) {
          const id = data.exploredRegions[i];
          if (typeof id === 'string') this.exploredRegions[id] = true;
        }
      }
      this.islandSelId = null;
      this.currentRegion = null;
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
  // ========================================================
  // 顿帧触发：250ms 冷却期内只有更重的打击才能打断，
  // 避免持续碾压时每帧刷新顿帧把玩法一直冻住
  addHitStop(sec) {
    const now = this.lastTime || 0;
    const cooling = this._hsUntil && now < this._hsUntil;
    // 冷却期内只有明显更重的打击才能打断（连续碾压不会一路冻结）
    if (cooling && sec <= (this._hsAmp || 0) + 0.02) return;
    if (!cooling) this._hsAmp = 0;
    this._hsAmp = Math.max(this._hsAmp || 0, sec);
    this.hitStop = Math.max(this.hitStop || 0, sec);
    this._hsUntil = now + 250;
  }

  loop(timestamp) {
    // 手机端限帧：不到目标帧间隔就直接跳过本次更新/渲染，
    // 只保留 rAF 回调本身（几乎零开销），大幅降低持续发热。
    if (!this._lastStep) this._lastStep = timestamp;
    const elapsed = timestamp - this._lastStep;
    if (this.targetFrameMs > 0 && elapsed < this.targetFrameMs - 1) {
      if (typeof requestAnimationFrame !== 'undefined') {
        requestAnimationFrame((t) => this.loop(t));
      } else {
        setTimeout(() => this.loop(Date.now()), this.targetFrameMs);
      }
      return;
    }
    const rawDt = Math.min(0.05, elapsed / 1000);
    // 命中顿帧：把这段真实时间从玩法推进里扣掉（画面照常渲染），
    // 撞击/碾压/爆炸的瞬间“停一拍”，打击重量明显提升，不影响任何数值
    let dt = rawDt;
    if (this.hitStop > 0) {
      const used = Math.min(this.hitStop, rawDt);
      this.hitStop -= used;
      dt = rawDt - used;
    }
    this._lastStep = timestamp;
    this.lastTime = timestamp;
    if (dt > 0.0005) this.update(dt);
    this.render();
    this.updateQuality(rawDt);
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame((t) => this.loop(t));
    } else {
      setTimeout(() => this.loop(Date.now()), this.targetFrameMs);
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

require('./gameManagerActions.js').install(GameManager);
require('./gameManagerWorld.js').install(GameManager);
require('./gameManagerSim.js').install(GameManager);
require('../ui/campEditor.js').install(GameManager);
require('../ui/devMode.js').install(GameManager);
require('../ui/login.js').install(GameManager);
require('../ui/hud.js').install(GameManager);
require('../ui/islandMap.js').install(GameManager);
require('../ui/panels.js').install(GameManager);
require('./renderPipeline.js').install(GameManager);

module.exports = { GameManager };
