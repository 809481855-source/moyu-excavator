// 抖音小游戏主入口 v4 — 高清画布 + 逻辑分辨率
const { CONFIG } = require('./js/engine/config.js');
const { GameManager } = require('./js/game/gameManager.js');
const { Sprites } = require('./js/engine/sprites.js');
const { UI } = require('./js/ui/uiTheme.js');
const { Platform } = require('./js/engine/platform.js');
const SPRITE_MANIFEST = require('./assets/sprites/manifest.js');

function getSystemSize() {
  try {
    if (typeof tt !== 'undefined' && tt.getSystemInfoSync) {
      const s = tt.getSystemInfoSync();
      return { w: s.windowWidth, h: s.windowHeight, dpr: s.pixelRatio || 1 };
    }
    if (typeof wx !== 'undefined' && wx.getSystemInfoSync) {
      const s = wx.getSystemInfoSync();
      return { w: s.windowWidth, h: s.windowHeight, dpr: s.pixelRatio || 1 };
    }
  } catch (e) {}
  if (typeof window !== 'undefined') {
    return { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio || 1 };
  }
  return { w: CONFIG.SCREEN_WIDTH, h: CONFIG.SCREEN_HEIGHT, dpr: 1 };
}

// 计算窗口 → 后备缓冲像素 / 设计坐标系缩放（初始化与窗口变化共用）
function computeViewport(sys) {
  // 手机端（≤480 CSS px）限制后备缓冲像素与 DPR：巨量尸潮时填充率是发热主因，
  // 把 DPR 上限压到 2、总像素压到 260 万，画面依旧清晰但 GPU 负担接近腰斩。
  const phone = sys.w <= 480;
  const MAX_BACK_PX = phone ? 2.6e6 : 4.8e6;
  // 桌面高清优先：按设备 DPR 出图（上限 3）；手机上限 2
  let dpr = Math.max(1, Math.min(phone ? 2 : 3, sys.dpr || 1));
  if (sys.w * sys.h * dpr * dpr > MAX_BACK_PX) {
    dpr = Math.max(1, Math.sqrt(MAX_BACK_PX / (sys.w * sys.h)));
  }
  dpr = Math.round(dpr * 100) / 100;

  // 设计分辨率锁定 720x1440 竖版：窗口比例不对时等比缩放 + 居中留边，
  // 避免横屏/宽屏下营地被拉扁、栅栏和山体被裁掉
  const DW = CONFIG.SCREEN_WIDTH, DH = CONFIG.SCREEN_HEIGHT;
  const viewScale = Math.min(sys.w / DW, sys.h / DH);
  const viewOffX = (sys.w - DW * viewScale) / 2;
  const viewOffY = (sys.h - DH * viewScale) / 2;
  return {
    dpr: dpr, viewScale: viewScale, viewOffX: viewOffX, viewOffY: viewOffY,
    pxW: Math.round(sys.w * dpr), pxH: Math.round(sys.h * dpr)
  };
}

// 窗口尺寸变化（旋转 / 浏览器拖动窗口）后重新适配：
// 只调整画布后备缓冲与 720x1440 设计坐标系的缩放/留边，游戏内布局坐标不变
function applyViewport(game) {
  if (!game || !game.canvas) return;
  const sys = getSystemSize();
  const prevTier = UI.tier;
  UI.setViewport(sys.w);
  const vp = computeViewport(sys);
  const canvas = game.canvas;
  canvas.width = vp.pxW;
  canvas.height = vp.pxH;
  if (canvas.style) {
    canvas.style.width = sys.w + 'px';
    canvas.style.height = sys.h + 'px';
  }
  const r = game.renderer;
  r.dpr = vp.dpr;
  r.viewScale = vp.viewScale;
  r.viewOffX = vp.viewOffX;
  r.viewOffY = vp.viewOffY;
  const rctx = r.ctx;
  if (rctx) {
    // 重置画布尺寸会清空上下文状态，这里补回平滑设置
    rctx.imageSmoothingEnabled = true;
    rctx.imageSmoothingQuality = 'high';
  }
  const input = game.input;
  input.viewScale = vp.viewScale;
  input.viewOffX = vp.viewOffX;
  input.viewOffY = vp.viewOffY;
  // 离屏世界层尺寸随分辨率变化，置空后由下一帧重建
  game.scene = null;
  // 手机档 ↔ 桌面档切换：字号与 HUD 尺寸都变了，重算布局与按钮热区
  if (prevTier !== UI.tier && typeof game.computeLayout === 'function') {
    game.layout = game.computeLayout();
    game.setupActionButtons();
    // 性能档位同步切换（手机 30 帧 / 桌面 60 帧）
    game.phonePerf = UI.isPhone();
    game.targetFrameMs = game.phonePerf ? (1000 / 30) : (1000 / CONFIG.TARGET_FPS);
    if (game.world) {
      game.world.mobile = game.phonePerf;
      game.world.bloodMax = game.phonePerf ? 180 : 420;
    }
  }
}

function init() {
  let canvas;
  if (typeof tt !== 'undefined' && tt.createCanvas) {
    canvas = tt.createCanvas();
  } else if (typeof wx !== 'undefined' && wx.createCanvas) {
    canvas = wx.createCanvas();
  } else if (typeof document !== 'undefined') {
    canvas = document.createElement('canvas');
    canvas.style.display = 'block';
    canvas.style.margin = '0 auto';
    document.body.style.margin = '0';
    document.body.style.background = '#2b1b10';
    document.body.style.overflow = 'hidden';
    document.body.appendChild(canvas);
  } else if (typeof createCanvas !== 'undefined') {
    canvas = createCanvas();
  }

  const sys = getSystemSize();
  UI.loadFontPref();
  UI.setViewport(sys.w);
  const vp = computeViewport(sys);
  const dpr = vp.dpr;
  const viewScale = vp.viewScale;
  const viewOffX = vp.viewOffX;
  const viewOffY = vp.viewOffY;
  const DW = CONFIG.SCREEN_WIDTH, DH = CONFIG.SCREEN_HEIGHT;

  // 物理像素后备缓冲 → 高清
  canvas.width = vp.pxW;
  canvas.height = vp.pxH;
  if (canvas.style) {
    canvas.style.width = sys.w + 'px';
    canvas.style.height = sys.h + 'px';
  }

  console.log('[挖掘机末日] 启动 ' + sys.w + 'x' + sys.h + ' dpr=' + dpr +
    ' 设计分辨率 ' + DW + 'x' + DH + ' 缩放 ' + viewScale.toFixed(3));

  // 离屏画布（缓存阴影/灯光贴图用）
  function makeOffscreen(w, h) {
    let c = null;
    try {
      if (typeof tt !== 'undefined' && tt.createCanvas) c = tt.createCanvas();
      else if (typeof wx !== 'undefined' && wx.createCanvas) c = wx.createCanvas();
      else if (typeof document !== 'undefined' && document.createElement) c = document.createElement('canvas');
      else if (typeof OffscreenCanvas !== 'undefined') c = new OffscreenCanvas(w, h);
    } catch (e) { c = null; }
    if (c) { c.width = w; c.height = h; }
    return c;
  }

  // 预加载精灵图（缺失时实体自动回退矢量绘制）
  Sprites.preload(SPRITE_MANIFEST);

  // 资源自检：启动 3 秒后打印图集加载情况，便于确认素材是否真的到位
  setTimeout(function () {
    var total = 0;
    for (var k in SPRITE_MANIFEST.clips) {
      for (var s in SPRITE_MANIFEST.clips[k].states) total++;
    }
    console.log('[资源自检] 绘制模式=' + (Sprites.disabled ? '矢量(稳定)' : '烘焙图集') +
      '，图集 ' + Sprites.loaded + '/' + total + ' 张就绪' +
      (Sprites.failed ? '，失败 ' + Sprites.failed + ' 张' : '，无失败'));
  }, 3000);

  // 调试：?newgame=1 不读旧存档，从第 1 天重新开局（巡检地图用）
  const noSave = typeof window !== 'undefined' && window.location &&
    /[?&]newgame=1/.test(window.location.search || '');
  const game = new GameManager(canvas, {
    width: DW, height: DH, dpr: dpr, createCanvas: makeOffscreen,
    viewScale: viewScale, viewOffX: viewOffX, viewOffY: viewOffY,
    noSave: !!noSave
  });
  if (noSave) game.clearSave();
  game.start();

  // 浏览器窗口尺寸变化 / 手机旋转：重新适配画布，避免画面被裁切或留白错位
  if (typeof window !== 'undefined' && window.addEventListener) {
    let rzTimer = null;
    const onResize = function () {
      if (rzTimer) clearTimeout(rzTimer);
      rzTimer = setTimeout(function () { rzTimer = null; applyViewport(game); }, 120);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
  }

  // 调试参数（仅在带 query 的浏览器环境生效）
  if (typeof window !== 'undefined' && window.location && window.location.search) {
    const m = /clock=([\d.]+)/.exec(window.location.search);
    if (m) {
      game.clock = parseFloat(m[1]) % 1;
      game.renderer.setClock(game.clock);
      game.nightStarted = game.clock >= 0.66;
    }
    // 调试：?wx=thunderstorm 直接锁定一种天气（clear/cloudy/sandstorm/rain/thunderstorm/acid_rain/snow）
    const wm = /wx=([a-z_]+)/.exec(window.location.search);
    if (wm && game.world && game.world.wx) {
      const type = wm[1];
      game.world.weather = type;
      game.world.wx.type = type;
      game.world.wx.target = type;
      game.world.wx.k = 1;
      game.world.wx.timer = 300;
      game.world.wx.wind = type === 'sandstorm' ? 1.6 : 0.6;
      game._lastWxTarget = type;
    }
    // 调试：?edit=1 直接进入营地布局编辑器
    if (/[?&]edit=1/.test(window.location.search)) game.toggleCampEditor();
    // 调试：?dev=1 直接进入开发者模式
    if (/[?&]dev=1/.test(window.location.search)) game.toggleDevMode();
    // 调试：?at=u,v 把挖掘机放到指定 u/v 坐标，用来巡检各分区（相机自动跟随）
    const am = /at=(-?[\d.]+),(-?[\d.]+)/.exec(window.location.search);
    if (am && game.world && game.world.excavator) {
      const u = parseFloat(am[1]), v = parseFloat(am[2]);
      game.world.excavator.x = (u + v) / 2;
      game.world.excavator.y = (u - v) / 2;
      // 传送后关掉开局自动弹出的面板，方便直接看地图
      if (game.ui) { game.ui.showShelterPanel = false; game.ui.showSettings = false; }
    }
    // 调试：?zoom=0.3 调整镜头缩放，用来整体俯瞰地图
    const zm = /zoom=([\d.]+)/.exec(window.location.search);
    if (zm) game.renderer.camZoom = Math.max(0.08, Math.min(1.6, parseFloat(zm[1]) || 0.65));
  }

  if (typeof window !== 'undefined') {
    window.__game = game;
  }
}

// 小游戏容器（微信 wx / 抖音 tt）直接启动；剩下的是 Node 与浏览器
if (Platform.isMiniGame()) {
  try { init(); } catch (e) { console.error('初始化失败:', e); }
} else if (typeof module !== 'undefined' && module.exports) {
  module.exports = { init };
  if (typeof require !== 'undefined' && require.main === module) {
    console.log('挖掘机末日探索 — 请在微信/抖音开发者工具中运行');
  }
} else if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}
