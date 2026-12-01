// ============================================================
// 高清等距渲染引擎 v4
// ------------------------------------------------------------
// 美术目标：参考图那种「多层建筑 + 波纹金属屋顶 + 外挂设备」的
//           高清矢量等距插画风。
// 关键能力：
//  - devicePixelRatio 高清后备缓冲（不再模糊）
//  - 统一的等距投影 + 世界坐标 3D 图元库
//  - 顶面/左面/右面 三段式光照 + 底部 AO + 顶部高光边
//  - 柔和投影（径向渐变椭圆/矩形）
//  - 屋顶（双坡/四坡/平顶带女儿墙）
//  - 外挂组件（空调、水塔、卫星锅、管道、栏杆、楼梯、围栏、
//    轮胎堆、油桶、木箱、雨棚、警示条）
// ============================================================

const { UI } = require('../ui/uiTheme.js');
const TILE_W = 96;      // 瓦片屏幕宽
const TILE_H = 48;      // 瓦片屏幕高（2:1 等距）
const Z_UNIT = 54;      // 1 世界高度单位 = 多少屏幕像素

// ---------------- 调色板 ----------------
const PALETTE = {
  // 地面
  sand:      '#DEB183',
  sandAlt:   '#D6A879',
  sandDark:  '#C08F5C',
  sandDeep:  '#A97844',
  dug:       '#9C7551',
  dugDark:   '#7B5A3A',
  water:     '#5FBAD8',
  waterDark: '#3B93B4',
  mud:       '#8A6A4A',
  mudDark:   '#63482F',

  // 天空
  skyTop:    '#F6E2C0',
  skyMid:    '#EFD3A8',
  skyLow:    '#DFBB8C',

  // 建筑材质
  wallWood:  '#B08A60',
  wallWoodD: '#997349',
  wallMetal: '#A6AEB2',
  wallMetalD:'#878F94',
  wallRed:   '#BB5A43',
  wallRedD:  '#9B4735',
  wallGreen: '#8E9C84',
  roofGreen: '#6E8E58',
  roofGreenD:'#557040',
  roofBlue:  '#5C7C93',
  roofBlueD: '#45616F',
  roofRed:   '#B85A42',
  roofRedD:  '#95402D',
  roofRust:  '#9A6A47',
  roofRustD: '#7A4F33',
  wood:      '#8A6239',
  woodDark:  '#6A4827',
  metal:     '#8C959B',
  metalDark: '#69737A',
  glass:     '#8FC6DF',
  glassDark: '#5F93AE',
  accent:    '#E9B23C',
  accentDark:'#C08E22',
  red:       '#C9483A',
  white:     '#F2EDE2',

  // 描边
  outline:   '#3A2A1C'
};

// ============================================================
// 昼夜配色关键帧（t：0=清晨06:00，0.5≈18:00，0.8=深夜）
// ============================================================
const SKY_KEYS = [
  { t: 0.00, top: '#F6C79A', mid: '#F0A87C', low: '#DB8F66', amb: [52, 32, 58],  ambA: 0.20, sun: '#FFDCA6', sunA: 0.80, dust: 0.30, night: 0.10 },
  { t: 0.10, top: '#A8D8F0', mid: '#D3ECF7', low: '#EDF3E6', amb: [246, 250, 246], ambA: 0.03, sun: '#FFF9E8', sunA: 0.50, dust: 0.12, night: 0.00 },
  { t: 0.40, top: '#7FC4EA', mid: '#B7DFF2', low: '#E2F0EC', amb: [252, 253, 246], ambA: 0.015, sun: '#FFFFFF', sunA: 0.38, dust: 0.09, night: 0.00 },
  { t: 0.56, top: '#9BCFE9', mid: '#CFE6F1', low: '#F2E6C8', amb: [255, 232, 198], ambA: 0.08, sun: '#FFE7B8', sunA: 0.62, dust: 0.13, night: 0.02 },
  { t: 0.68, top: '#5A446F', mid: '#9C6072', low: '#DE8A62', amb: [126, 68, 94],  ambA: 0.28, sun: '#FF9C6C', sunA: 0.55, dust: 0.22, night: 0.45 },
  { t: 0.78, top: '#16203A', mid: '#202C4A', low: '#3A4460', amb: [26, 36, 78],   ambA: 0.48, sun: '#D8E4FF', sunA: 0.30, dust: 0.14, night: 0.92 },
  { t: 0.94, top: '#111B33', mid: '#1B2745', low: '#33405E', amb: [22, 30, 66],   ambA: 0.50, sun: '#D8E4FF', sunA: 0.26, dust: 0.12, night: 1.00 },
  { t: 1.00, top: '#F6C79A', mid: '#F0A87C', low: '#DB8F66', amb: [52, 32, 58],   ambA: 0.20, sun: '#FFDCA6', sunA: 0.80, dust: 0.30, night: 0.10 }
];

// ============================================================
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);

class IsometricRenderer {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = opts.dpr || 1;
    // 逻辑尺寸（固定 720x1440 设计分辨率）
    this.width = opts.width || canvas.width;
    this.height = opts.height || canvas.height;

    // 窗口 → 设计坐标的缩放/留边（宽屏时左右补黑边，保证竖版比例）
    this.viewScale = opts.viewScale || 1;
    this.viewOffX = opts.viewOffX || 0;
    this.viewOffY = opts.viewOffY || 0;

    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';

    this.camX = 0;
    this.camY = 0;
    // 营地放大成 44×22 的方形地块后，整块营地要在一屏内看全，所以整体缩小取景
    this.camZoom = 0.65;

    this.drawList = [];
    this.time = 0;

    // 离屏画布工厂（用于缓存阴影贴图等，减少每帧渐变开销）
    this.createCanvas = opts.createCanvas || function (w, h) {
      let c = null;
      try {
        if (typeof tt !== 'undefined' && tt.createCanvas) c = tt.createCanvas();
        else if (typeof wx !== 'undefined' && wx.createCanvas) c = wx.createCanvas();
        else if (typeof document !== 'undefined' && document.createElement) c = document.createElement('canvas');
        else if (typeof OffscreenCanvas !== 'undefined') c = new OffscreenCanvas(w, h);
      } catch (e) { c = null; }
      if (c) { c.width = w; c.height = h; }
      return c;
    };

    // 光照（屏幕空间：来自左上方）
    this.outlineColor = PALETTE.outline;
    this.outlineWidth = 1.0;

    // 阴影色
    this.shadowRGB = '58,34,14';

    // ---- 昼夜与大气 ----
    this.clock = 0.30;        // 0..1，0 = 清晨 06:00
    this.nightK = 0;          // 夜间程度 0..1（供建筑灯光等使用）
    this.sky = null;
    this.dust = [];
    // ---- 天气对光照的影响（由 setWeather 更新） ----
    this.weatherType = 'clear';
    this.weatherK = 0;        // 当前天气强度 0..1
    this.wind = 0.2;          // 风力 0..1.5
    this.flash = 0;           // 闪电亮度 0..1
    this.bolt = null;         // 闪电折线（归一化坐标）
    this.shadowK = 1;         // 阴影强度系数（阴天/雨天变弱）
    this.overcast = 0;        // 云量/阴天程度
    this.dustK = 1;           // 空气中尘埃浓度
    this.darkK = 0;           // 环境暗度（决定灯光是否亮起：夜里或暴雨天）

    // ---- 性能：颜色字符串缓存（shade/rgba/mix 每帧上万次调用） ----
    this._colorMap = new Map();
    this._shadeMap = new Map();
    this._rgbaMap = new Map();
    this._mixMap = new Map();
    // 画质档位：1 = 全效果，数值越低关闭的锦上添花效果越多（由 GameManager 自适应调节）
    this.quality = 1;
    // 屏空间大气层缓存（把多次全屏渐变合成为一次 drawImage）
    this._layers = {};

    this.setClock(0.30);
  }

  // ==========================================================
  // 天气 → 光照参数
  // ==========================================================
  setWeather(type, k, wind, flash, bolt) {
    this.weatherType = type || 'clear';
    this.weatherK = Math.max(0, Math.min(1, k == null ? 0 : k));
    this.wind = wind == null ? 0.2 : wind;
    this.flash = flash == null ? 0 : flash;
    if (bolt !== undefined) this.bolt = bolt;

    const K = this.weatherK;
    let sk = 1, oc = 0, dk = 1;
    switch (this.weatherType) {
      case 'cloudy':
        sk = 1 - 0.58 * K; oc = 0.55 * K; dk = 1; break;
      case 'rain':
        sk = 1 - 0.74 * K; oc = 0.84 * K; dk = 1 - 0.85 * K; break;
      case 'acid_rain':
        sk = 1 - 0.7 * K; oc = 0.8 * K; dk = 1 - 0.8 * K; break;
      case 'thunderstorm':
        sk = 1 - 0.86 * K; oc = K; dk = 1 - 0.9 * K; break;
      case 'sandstorm':
        sk = 1 - 0.66 * K; oc = 0.78 * K; dk = 1 + 1.6 * K; break;
      case 'snow':
        sk = 1 - 0.42 * K; oc = 0.6 * K; dk = 1 - 0.5 * K; break;
      default:
        sk = 1; oc = 0; dk = 1;
    }
    this.shadowK = Math.max(0.07, sk);
    this.overcast = oc;
    this.dustK = dk;
    // 天越黑 / 云越厚，灯光越早亮起
    this.darkK = Math.max(this.nightK || 0, oc * 0.82);
  }

  // ==========================================================
  // 时间 → 天空 / 环境光配色（关键帧插值）
  // ==========================================================
  setClock(t) {
    this.clock = ((t % 1) + 1) % 1;
    let i = 0;
    while (i < SKY_KEYS.length - 2 && this.clock > SKY_KEYS[i + 1].t) i++;
    const a = SKY_KEYS[i], b = SKY_KEYS[i + 1];
    const span = Math.max(0.0001, b.t - a.t);
    const k = Math.max(0, Math.min(1, (this.clock - a.t) / span));
    const L = (x, y) => x + (y - x) * k;
    const C = (x, y) => [Math.round(L(x[0], y[0])), Math.round(L(x[1], y[1])), Math.round(L(x[2], y[2]))];
    const amb = C(a.amb, b.amb);
    this.sky = {
      top: this.mix(a.top, b.top, k),
      mid: this.mix(a.mid, b.mid, k),
      low: this.mix(a.low, b.low, k),
      sunColor: this.mix(a.sun, b.sun, k),
      sunA: L(a.sunA, b.sunA),
      ambColor: 'rgb(' + amb[0] + ',' + amb[1] + ',' + amb[2] + ')',
      ambA: L(a.ambA, b.ambA),
      dustA: L(a.dust, b.dust)
    };
    this.nightK = L(a.night, b.night);

    // ---- 阴影方向：随太阳/月亮位置变化（真实的长短与朝向） ----
    const dayP = this.clock <= 0.62
      ? this.clock / 0.62
      : 1 - (this.clock - 0.62) / 0.38;
    const horiz = Math.cos(Math.max(0, Math.min(1, dayP)) * Math.PI); // +1 清晨 → -1 傍晚
    // 世界坐标方向：屏幕右 = (+x, -y)。太阳始终偏在屏幕左上，影子统一朝右下，避免面光/投影方向互相矛盾
    const hz = 0.3 + 0.7 * Math.abs(horiz);
    this.sunDir = { x: hz, y: -hz };
    // 太阳越低（清晨/傍晚），影子越长；正午最短
    this.shadowLen = 0.55 + Math.abs(horiz) * 1.15;
    this.sunScreen = this.celestialPos();

    // ---- 面光照：顶面最亮、迎光立面次之、背光立面最暗（跟随太阳高度） ----
    this.faceTop = 1.08 + 0.04 * (1 - this.nightK);
    this.faceL = 0.76 + 0.13 * hz;   // x- 面（屏幕左，迎光）
    this.faceR = 0.72 - 0.05 * hz;   // x+ 面（屏幕右，背光）
  }

  // 太阳 / 月亮在屏幕上的位置
  celestialPos() {
    const W = this.width, H = this.height, t = this.clock;
    if (t <= 0.62) {
      const p = t / 0.62;
      return { x: W * (0.08 + 0.84 * p), y: H * (0.44 - Math.sin(p * Math.PI) * 0.5), day: true };
    }
    const p = (t - 0.62) / 0.38;
    return { x: W * (0.12 + 0.76 * p), y: H * (0.42 - Math.sin(p * Math.PI) * 0.34), day: false };
  }

  // ==========================================================
  // 屏空间大气层：把多次全屏渐变合成为一张离屏贴图，每帧只做一次 drawImage
  // （手机上全屏 alpha 叠加是最大的填充率开销）
  // ==========================================================
  atmoKey(tag) {
    const qc = Math.round(this.clock * 360);
    const qw = Math.round((this.weatherK || 0) * 20);
    const qf = this.flash > 0.05 ? Math.round(this.flash * 10) : 0;
    const qn = Math.round((this.nightK || 0) * 24);
    const qd = Math.round((this.darkK || 0) * 24);
    return tag + '|' + qc + '|' + this.weatherType + '|' + qw + '|' + qf + '|' +
      qn + '|' + qd + '|' + this.width + 'x' + this.height;
  }

  atmoLayer(tag, scale, build) {
    const W = this.width, H = this.height;
    const key = this.atmoKey(tag);
    const slot = this._layers[tag];
    if (slot && slot.key === key && slot.canvas) return slot.canvas;
    const pw = Math.max(2, Math.round(W * scale));
    const ph = Math.max(2, Math.round(H * scale));
    let cv = slot && slot.canvas;
    if (!cv || !cv.getContext) cv = this.createCanvas ? this.createCanvas(pw, ph) : null;
    if (!cv || !cv.getContext) { this._layers[tag] = { key: key, canvas: null }; return null; }
    if (cv.width !== pw) cv.width = pw;
    if (cv.height !== ph) cv.height = ph;
    const c = cv.getContext('2d');
    if (c.setTransform) c.setTransform(1, 0, 0, 1, 0, 0);
    if (c.clearRect) c.clearRect(0, 0, pw, ph);
    else if (c.fillRect) { c.clearRect = c.clearRect || function () {}; }
    if (c.setTransform) c.setTransform(scale, 0, 0, scale, 0, 0);
    build(c, W, H);
    if (c.setTransform) c.setTransform(1, 0, 0, 1, 0, 0);
    this._layers[tag] = { key: key, canvas: cv };
    return cv;
  }

  // ==========================================================
  // 全场光照：阳光眩光 + 天色染色 + 暗角 + 尘埃
  // 在世界绘制之后、UI 之前调用
  // ==========================================================
  // holes：灯光位置 [{x,y,rx,ry,k}]（设计像素）。夜色/天气的压暗幕布会在这些
  // 位置柔和透光，画面本身不动，只是“该亮的地方少盖一层”，过渡自然不出光斑硬边。
  applyLighting(dt, holes) {
    const ctx = this.ctx, W = this.width, H = this.height;

    const layer = this.atmoLayer('post', 0.5, (c, w, h) => this._paintPost(c, w, h));
    const veil = (layer && holes && holes.length) ? this._punchVeil(layer, holes) : null;
    if (veil && ctx.drawImage) ctx.drawImage(veil, 0, 0, W, H);
    else if (layer && ctx.drawImage) ctx.drawImage(layer, 0, 0, W, H);
    else this._paintPost(ctx, W, H);

    // 闪电：全屏闪白 + 折线电光（事件性，实时绘制）
    if (this.flash > 0.01 && this.weatherType === 'thunderstorm') {
      const f = Math.min(1, this.flash);
      ctx.fillStyle = 'rgba(255,248,220,' + (0.42 * f) + ')';
      ctx.fillRect(0, 0, W, H);
      if (this.bolt && this.bolt.pts) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = 'rgba(225,238,255,' + (0.9 * f) + ')';
        ctx.lineWidth = 2.4;
        ctx.shadowColor = 'rgba(180,210,255,1)';
        ctx.shadowBlur = 20;
        const pts = this.bolt.pts;
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const px = pts[i][0] * W, py = pts[i][1] * H * 0.62;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
        if (this.bolt.branch) {
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          for (const br of this.bolt.branch) {
            ctx.moveTo(br[0][0] * W, br[0][1] * H * 0.62);
            ctx.lineTo(br[1][0] * W, br[1][1] * H * 0.62);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    this.drawDust(ctx, dt);

    // 细微胶片颗粒
    if (this.quality >= 0.8) {
      ctx.save();
      ctx.globalAlpha = 0.03;
      ctx.fillStyle = this.nightK > 0.5 ? '#CBD7F0' : '#FFFDF4';
      for (let i = 0; i < 80; i++) {
        ctx.fillRect(Math.random() * W, Math.random() * H, 1.2, 1.2);
      }
      ctx.restore();
    }
  }

  // 在压暗幕布的副本上挖出灯光的柔和透光孔（destination-out）
  // 幕布是半分辨率渐变图，挖孔后放大回屏，边缘天生平滑，不会出现“贴了一块”的硬边。
  _punchVeil(layer, holes) {
    const lw = layer.width, lh = layer.height;
    if (!lw || !lh || !this.createCanvas) return null;
    let cv = this._veilCv;
    if (!cv || cv.width !== lw || cv.height !== lh) {
      cv = this.createCanvas(lw, lh);
      if (!cv || !cv.getContext) return null;
      this._veilCv = cv;
    }
    const c = cv.getContext('2d');
    if (!c) return null;
    const sx = lw / this.width, sy = lh / this.height;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, lw, lh);
    c.drawImage(layer, 0, 0);
    c.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < holes.length; i++) {
      const h = holes[i];
      if (!(h.rx > 1) || !(h.ry > 1)) continue;
      const k = h.k == null ? 1 : Math.max(0, Math.min(1, h.k));
      if (k <= 0.02) continue;
      const cx = h.x * sx, cy = h.y * sy;
      const rx = h.rx * sx, ry = h.ry * sy;
      c.save();
      c.translate(cx, cy);
      c.scale(rx / ry, 1);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, ry);
      // 只透掉大部分压暗，保留一点夜色，灯下才不会亮得像白天
      g.addColorStop(0, 'rgba(0,0,0,' + (0.78 * k) + ')');
      g.addColorStop(0.45, 'rgba(0,0,0,' + (0.62 * k) + ')');
      g.addColorStop(0.75, 'rgba(0,0,0,' + (0.30 * k) + ')');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.beginPath();
      c.arc(0, 0, ry, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
    c.globalCompositeOperation = 'source-over';
    return cv;
  }

  // 后处理配色层（受昼夜/天气影响，量化后缓存）
  _paintPost(ctx, W, H) {
    const s = this.sky;

    // 阳光 / 月光眩光（阴天/雨天被云层削弱）
    if (s.sunA > 0.04) {
      const sp = this.celestialPos();
      const R = Math.max(W, H) * 0.42;
      const sunK = Math.max(0.06, 1 - (this.overcast || 0) * 0.94);
      const g = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, R);
      g.addColorStop(0, this.rgba(s.sunColor, s.sunA * 0.5 * sunK));
      g.addColorStop(0.35, this.rgba(s.sunColor, s.sunA * 0.1 * sunK));
      g.addColorStop(1, this.rgba(s.sunColor, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // 天色环境染色（黄昏发橙、深夜发蓝）
    if (s.ambA > 0.004) {
      ctx.fillStyle = this.rgba(s.ambColor, s.ambA);
      ctx.fillRect(0, 0, W, H);
    }

    // 天气染色（阴天压灰、雨天发青、沙暴发黄、雷暴发暗）
    if (this.weatherK > 0.01) {
      const tints = {
        cloudy: ['#8E989C', 0.10],
        rain: ['#4E6373', 0.16],
        thunderstorm: ['#2C3446', 0.22],
        sandstorm: ['#B8843E', 0.26],
        snow: ['#D6E4F0', 0.18],
        acid_rain: ['#4F7A34', 0.16]
      };
      const tm = tints[this.weatherType];
      if (tm) {
        ctx.fillStyle = this.rgba(tm[0], tm[1] * this.weatherK);
        ctx.fillRect(0, 0, W, H);
      }
    }

    // 月光（冷色，从上方斜照，给夜景形体感）
    if (this.nightK > 0.2) {
      const sp = this.celestialPos();
      const mg = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, Math.max(W, H) * 0.85);
      mg.addColorStop(0, 'rgba(176,198,255,' + (0.15 * this.nightK) + ')');
      mg.addColorStop(0.5, 'rgba(150,176,240,' + (0.05 * this.nightK) + ')');
      mg.addColorStop(1, 'rgba(150,176,240,0)');
      ctx.fillStyle = mg;
      ctx.fillRect(0, 0, W, H);
    }

    // 方向光：靠太阳一侧偏暖亮，背光一侧偏冷暗（让平铺地面有真实光照方向）
    if (this.nightK < 0.8) {
      const sp2 = this.celestialPos();
      const dayK = Math.max(0, 1 - this.nightK * 1.25);
      const a = 0.09 * (1 - (this.overcast || 0)) * dayK;
      const lg = ctx.createLinearGradient(sp2.x - W * 0.8, sp2.y, sp2.x + W * 0.8, sp2.y + H);
      lg.addColorStop(0, 'rgba(255,240,206,' + a + ')');
      lg.addColorStop(0.45, 'rgba(255,240,206,0)');
      lg.addColorStop(1, 'rgba(40,26,52,' + (0.10 * dayK) + ')');
      ctx.fillStyle = lg;
      ctx.fillRect(0, 0, W, H);
    }

    // 白天整体提亮（阳光下的高调曝光感）
    if (this.nightK < 0.35 && (this.overcast || 0) < 0.5) {
      const lift = 0.06 * (1 - (this.overcast || 0) / 0.5) * (1 - this.nightK / 0.35);
      ctx.fillStyle = 'rgba(255,247,228,' + lift + ')';
      ctx.fillRect(0, 0, W, H);
    }

    // 深夜压暗（让夜晚真正黑下来，灯光才有意义）
    if (this.nightK > 0.12) {
      ctx.fillStyle = 'rgba(7,11,28,' + (0.42 * this.nightK) + ')';
      ctx.fillRect(0, 0, W, H);
    }

    // 暗角
    const vg = ctx.createRadialGradient(W * 0.5, H * 0.46, Math.min(W, H) * 0.4,
      W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    vg.addColorStop(0, 'rgba(18,10,4,0)');
    vg.addColorStop(1, 'rgba(18,10,4,' + (0.07 + this.nightK * 0.34) + ')');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  drawDust(ctx, dt) {
    if (!this.dust.length) {
      for (let i = 0; i < 72; i++) {
        this.dust.push({
          x: Math.random() * this.width,
          y: Math.random() * this.height,
          r: 0.6 + Math.random() * 1.7,
          s: 5 + Math.random() * 16,
          a: 0.12 + Math.random() * 0.34,
          p: Math.random() * Math.PI * 2
        });
      }
    }
    const W = this.width, H = this.height;
    const alpha = (this.sky.dustA || 0.2) * Math.min(2.2, this.dustK == null ? 1 : this.dustK);
    const step = Math.min(0.05, dt || 0.016);
    const windX = 0.3 + (this.wind || 0.2) * 2.4;
    // 低画质下隔点绘制：保留空气感，减少填充与绘制调用
    const stride = this.quality < 0.7 ? 2 : 1;
    ctx.save();
    for (let i = 0; i < this.dust.length; i++) {
      const d = this.dust[i];
      d.x += d.s * step * windX;
      d.y += Math.sin(this.time * 0.9 + d.p) * (0.4 + (this.wind || 0.2) * 1.4);
      if (d.x > W + 6) { d.x = -6; d.y = Math.random() * H; }
      if (d.y < -6) d.y = H + 6;
      if (d.y > H + 6) d.y = -6;
      if (stride > 1 && (i % stride)) continue;
      ctx.globalAlpha = Math.min(0.85, alpha * d.a);
      ctx.fillStyle = this.nightK > 0.5 ? '#C2D3EC' : '#FFF1D2';
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ==========================================================
  // 世界锚定精灵：把「静态、无动画」的世界绘制烘焙成离屏贴图，
  // 之后每帧只做一次 drawImage（几十个路径调用 → 1 个）
  // x/y/w/h 为相机局部设计像素包围盒；drawFn(r) 用世界坐标绘制
  // 注意：drawFn 内不要用 r.width / r.height 做视口裁剪
  // ==========================================================
  worldSprite(key, x, y, w, h, pad, drawFn) {
    this._sprites = this._sprites || {};
    this._spriteTick = this._spriteTick || 0;
    const scale = Math.max(1, (this.dpr || 1) * (this.viewScale || 1));
    const cw = Math.max(2, Math.ceil((w + pad * 2) * scale));
    const ch = Math.max(2, Math.ceil((h + pad * 2) * scale));
    const slot = this._sprites[key];
    if (slot && slot.cw === cw && slot.ch === ch) {
      slot.used = ++this._spriteTick;
      return slot;
    }
    if (!this.createCanvas) return null;
    let cv = slot && slot.canvas;
    if (!cv || !cv.getContext) cv = this.createCanvas(cw, ch);
    if (!cv || !cv.getContext) return null;
    if (cv.width !== cw) cv.width = cw;
    if (cv.height !== ch) cv.height = ch;
    const c = cv.getContext('2d');
    if (!c) return null;
    if (c.setTransform) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, cw, ch);
      c.setTransform(scale, 0, 0, scale, (pad - x) * scale, (pad - y) * scale);
    }
    const sCtx = this.ctx, sX = this.camX, sY = this.camY;
    this.ctx = c;
    // 相机局部分坐标：把 camX/camY 抬到使世界原点落在画面中心
    this.camX = this.width / (2 * this.camZoom);
    this.camY = this.height / (2 * this.camZoom);
    try {
      drawFn(this);
    } catch (e) { /* 烘焙失败则退回矢量绘制 */ }
    this.ctx = sCtx;
    this.camX = sX;
    this.camY = sY;
    if (c.setTransform) c.setTransform(1, 0, 0, 1, 0, 0);
    const out = { canvas: cv, cw: cw, ch: ch, x: x - pad, y: y - pad, w: cw / scale, h: ch / scale, pad: pad, used: ++this._spriteTick };
    this._sprites[key] = out;
    // 控制显存占用：优先淘汰最久未用的荒野道具，保留营地/建筑/栅栏等预载贴图
    let n = 0;
    for (const k in this._sprites) n++;
    if (n > 180) {
      const keys = Object.keys(this._sprites);
      keys.sort((a, b) => ((this._sprites[a].used || 0) - (this._sprites[b].used || 0)));
      for (const k of keys) {
        if (n <= 150) break;
        if (k === key) continue;
        if (k.indexOf('def|') === 0 || k.indexOf('wprop|') === 0 || k.indexOf('bld|') === 0) {
          delete this._sprites[k];
          n--;
        }
      }
      if (n > 180) this._sprites = { [key]: out };
    }
    return out;
  }

  // bx/by：该实例自己的包围盒原点（不同位置的对象共用同一张精灵，必须各按各的位置贴）
  drawWorldSprite(spr, bx, by) {
    if (!spr || !spr.canvas) return;
    const z = this.camZoom;
    const ox = this.camX * z - this.width / 2;
    const oy = this.camY * z - this.height / 2;
    const px = (bx == null ? spr.x : bx - (spr.pad || 0)) - ox;
    const py = (by == null ? spr.y : by - (spr.pad || 0)) - oy;
    this.ctx.drawImage(spr.canvas, px, py, spr.w, spr.h);
  }

  // ==========================================================
  // 帧准备：DPR 变换
  // ==========================================================
  // 渲染目标切换：世界层可以先画到低分辨率离屏画布（动态分辨率），再一次性放大合成
  setRenderTarget(ctx, scale) {
    if (!this._mainCtx) this._mainCtx = this.ctx;
    this.ctx = ctx;
    this._targetScale = scale;
  }

  restoreTarget() {
    if (this._mainCtx) this.ctx = this._mainCtx;
    this._targetScale = null;
  }

  beginFrame() {
    const ctx = this.ctx;
    if (!ctx.setTransform) return;
    // 离屏目标：直接按像素比设置设计坐标系
    if (this._targetScale) {
      ctx.setTransform(this._targetScale, 0, 0, this._targetScale, 0, 0);
      return;
    }
    const s = this.viewScale || 1;
    const dpr = this.dpr;
    const cssW = this.canvas.width / dpr;
    const cssH = this.canvas.height / dpr;
    const dx = this.viewOffX || 0, dy = this.viewOffY || 0;
    const dw = this.width * s, dh = this.height * s;
    // 只填设计区域之外的黑边，绝不清掉已经画好的世界
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#100a06';
    if (dx > 0.5) ctx.fillRect(0, 0, dx, cssH);
    if (dx + dw < cssW - 0.5) ctx.fillRect(dx + dw, 0, cssW - dx - dw, cssH);
    if (dy > 0.5) ctx.fillRect(dx, 0, dw, dy);
    if (dy + dh < cssH - 0.5) ctx.fillRect(dx, dy + dh, dw, cssH - dy - dh);
    // 切到 720x1440 设计坐标系
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * dx, dpr * dy);
  }

  // ==========================================================
  // 投影
  // ==========================================================
  worldToScreen(wx, wy, wz = 0) {
    const z = this.camZoom;
    const sx = (wx - wy) * (TILE_W / 2) * z;
    const sy = (wx + wy) * (TILE_H / 2) * z - wz * Z_UNIT * z;
    return {
      x: sx - this.camX * z + this.width / 2,
      y: sy - this.camY * z + this.height / 2
    };
  }

  project(wx, wy, wz) { return this.worldToScreen(wx, wy, wz); }

  // 视口裁剪（不分配对象）：每帧要判断上千个实体，避免 worldToScreen 产生垃圾
  inViewWorld(wx, wy, pad) {
    const z = this.camZoom;
    const sx = (wx - wy) * (TILE_W / 2) * z - this.camX * z + this.width / 2;
    if (sx < -pad || sx > this.width + pad) return false;
    const sy = (wx + wy) * (TILE_H / 2) * z - this.camY * z + this.height / 2;
    return !(sy < -pad || sy > this.height + pad);
  }

  screenToWorld(sx, sy) {
    const z = this.camZoom;
    const x = (sx - this.width / 2 + this.camX * z) / z;
    const y = (sy - this.height / 2 + this.camY * z) / z;
    const wx = (x / (TILE_W / 2) + y / (TILE_H / 2)) / 2;
    const wy = (y / (TILE_H / 2) - x / (TILE_W / 2)) / 2;
    return { x: wx, y: wy };
  }

  // ==========================================================
  // 颜色工具
  // ==========================================================
  parseColor(color) {
    if (typeof color === 'object') return color;
    const cached = this._colorMap.get(color);
    if (cached) return cached;
    let out;
    if (color && color[0] === '#') {
      const hex = color.slice(1);
      if (hex.length === 3) {
        out = {
          r: parseInt(hex[0] + hex[0], 16),
          g: parseInt(hex[1] + hex[1], 16),
          b: parseInt(hex[2] + hex[2], 16)
        };
      } else {
        out = {
          r: parseInt(hex.slice(0, 2), 16),
          g: parseInt(hex.slice(2, 4), 16),
          b: parseInt(hex.slice(4, 6), 16)
        };
      }
    } else {
      const m = color && color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      out = m ? { r: +m[1], g: +m[2], b: +m[3] } : { r: 128, g: 128, b: 128 };
    }
    if (this._colorMap.size > 3000) this._colorMap.clear();
    this._colorMap.set(color, out);
    return out;
  }

  rgbStr(r, g, b) {
    return 'rgb(' + Math.round(clamp(r, 0, 255)) + ',' +
      Math.round(clamp(g, 0, 255)) + ',' + Math.round(clamp(b, 0, 255)) + ')';
  }

  rgba(color, a) {
    const al = Math.round(a * 100) / 100;
    const key = color + '|' + al;
    let s = this._rgbaMap.get(key);
    if (s !== undefined) return s;
    const c = this.parseColor(color);
    s = 'rgba(' + Math.round(c.r) + ',' + Math.round(c.g) + ',' + Math.round(c.b) + ',' + al + ')';
    if (this._rgbaMap.size > 4000) this._rgbaMap.clear();
    this._rgbaMap.set(key, s);
    return s;
  }

  // factor > 1 提亮，< 1 压暗
  shade(color, factor) {
    const f = Math.round(factor * 100) / 100;
    const key = color + '|' + f;
    let s = this._shadeMap.get(key);
    if (s !== undefined) return s;
    const c = this.parseColor(color);
    s = this.rgbStr(c.r * f, c.g * f, c.b * f);
    if (this._shadeMap.size > 6000) this._shadeMap.clear();
    this._shadeMap.set(key, s);
    return s;
  }

  darken(color, f) { return this.shade(color, 1 - f); }
  lighten(color, f) { return this.shade(color, 1 + f); }

  mix(a, b, t) {
    const q = Math.round(t * 100) / 100;
    const key = a + '|' + b + '|' + q;
    let s = this._mixMap.get(key);
    if (s !== undefined) return s;
    const A = this.parseColor(a), B = this.parseColor(b);
    s = this.rgbStr(A.r + (B.r - A.r) * q, A.g + (B.g - A.g) * q, A.b + (B.b - A.b) * q);
    if (this._mixMap.size > 3000) this._mixMap.clear();
    this._mixMap.set(key, s);
    return s;
  }

  // ==========================================================
  // 基础图元
  // ==========================================================
  poly(pts, fill, opts = {}) {
    if (!pts || pts.length < 2) return;
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (opts.stroke) {
      ctx.strokeStyle = opts.stroke;
      ctx.lineWidth = opts.lineWidth == null ? this.outlineWidth : opts.lineWidth;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }

  // 世界坐标多边形：pts = [[dx,dy,dz], ...]
  wpoly(wx, wy, wz, pts, fill, opts = {}) {
    const s = pts.map(p => this.worldToScreen(wx + p[0], wy + p[1], wz + (p[2] || 0)));
    this.poly(s, fill, opts);
  }

  wline(wx, wy, wz, a, b, color, width, alpha) {
    const ctx = this.ctx;
    const p1 = this.worldToScreen(wx + a[0], wy + a[1], wz + (a[2] || 0));
    const p2 = this.worldToScreen(wx + b[0], wy + b[1], wz + (b[2] || 0));
    ctx.save();
    if (alpha != null) ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.restore();
  }

  gradientFace(p1, p2, from, to, vertical = true) {
    const ctx = this.ctx;
    const g = vertical
      ? ctx.createLinearGradient(0, Math.min(p1.y, p2.y), 0, Math.max(p1.y, p2.y))
      : ctx.createLinearGradient(p1.x, p1.y, p2.x, p2.y);
    g.addColorStop(0, from);
    g.addColorStop(1, to);
    return g;
  }

  // ==========================================================
  // 立方体 / 墙体
  // opt: { top, left, right, outline, shadowAO, rim, noOutline }
  // ==========================================================
  box(wx, wy, wz, sx, sy, h, baseColor, opt = {}) {
    const ctx = this.ctx;
    const hx = sx / 2, hy = sy / 2;
    const P = (dx, dy, dz) => this.worldToScreen(wx + dx, wy + dy, wz + dz);

    const bFL = P(-hx, -hy, 0), bFR = P(hx, -hy, 0);
    const bBL = P(-hx, hy, 0), bBR = P(hx, hy, 0);
    const tFL = P(-hx, -hy, h), tFR = P(hx, -hy, h);
    const tBL = P(-hx, hy, h), tBR = P(hx, hy, h);

    const topC = opt.top || this.shade(baseColor, this.faceTop || 1.05);
    const leftC = opt.left || this.shade(baseColor, this.faceL || 0.78);   // x- 面（屏幕左，迎光）
    const rightC = opt.right || this.shade(baseColor, this.faceR || 0.72);  // x+ 面（屏幕右，背光）

    const oc = opt.outline === false ? null : (opt.outline || this.shade(baseColor, 0.6));
    const ow = opt.outlineWidth == null ? this.outlineWidth : opt.outlineWidth;

    // 左面（带竖向 AO 渐变）
    ctx.beginPath();
    ctx.moveTo(bFL.x, bFL.y); ctx.lineTo(bBL.x, bBL.y);
    ctx.lineTo(tBL.x, tBL.y); ctx.lineTo(tFL.x, tFL.y);
    ctx.closePath();
    ctx.fillStyle = this.gradientFace(tFL, bFL, this.shade(leftC, 1.06), this.shade(leftC, 0.84));
    ctx.fill();
    if (oc) { ctx.strokeStyle = oc; ctx.lineWidth = ow; ctx.lineJoin = 'round'; ctx.stroke(); }

    // 右面
    ctx.beginPath();
    ctx.moveTo(bFR.x, bFR.y); ctx.lineTo(bBR.x, bBR.y);
    ctx.lineTo(tBR.x, tBR.y); ctx.lineTo(tFR.x, tFR.y);
    ctx.closePath();
    ctx.fillStyle = this.gradientFace(tFR, bFR, this.shade(rightC, 1.04), this.shade(rightC, 0.86));
    ctx.fill();
    if (oc) { ctx.strokeStyle = oc; ctx.lineWidth = ow; ctx.stroke(); }

    // 顶面
    ctx.beginPath();
    ctx.moveTo(tFL.x, tFL.y); ctx.lineTo(tFR.x, tFR.y);
    ctx.lineTo(tBR.x, tBR.y); ctx.lineTo(tBL.x, tBL.y);
    ctx.closePath();
    ctx.fillStyle = topC;
    ctx.fill();
    if (oc) { ctx.strokeStyle = oc; ctx.lineWidth = ow; ctx.stroke(); }

    // 顶部前棱高光
    if (opt.rim !== false) {
      ctx.strokeStyle = this.rgba(this.lighten(baseColor, 0.45), 0.55);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(tFL.x, tFL.y);
      ctx.lineTo(tBL.x, tBL.y);
      ctx.lineTo(tBR.x, tBR.y);
      ctx.stroke();
    }

    // 底部 AO
    if (opt.shadowAO !== false && h > 0.1) {
      const hh = Math.min(0.22, h * 0.28);
      const ab = P(-hx, -hy, 0), ab2 = P(hx, -hy, 0);
      const al = P(-hx, hy, 0), ar = P(hx, hy, 0);
      const a1 = P(-hx, hy, hh), a2 = P(hx, hy, hh);
      const a3 = P(hx, -hy, hh);
      // 左面底部
      const gL = ctx.createLinearGradient(0, al.y, 0, al.y - hh * Z_UNIT * this.camZoom);
      gL.addColorStop(0, 'rgba(40,22,8,0.30)');
      gL.addColorStop(1, 'rgba(40,22,8,0)');
      ctx.fillStyle = gL;
      ctx.beginPath();
      ctx.moveTo(al.x, al.y); ctx.lineTo(a1.x, a1.y);
      ctx.lineTo(a2.x, a2.y); ctx.lineTo(ar.x, ar.y);
      ctx.closePath(); ctx.fill();
      // 右面底部
      const gR = ctx.createLinearGradient(0, ar.y, 0, ar.y - hh * Z_UNIT * this.camZoom);
      gR.addColorStop(0, 'rgba(40,22,8,0.24)');
      gR.addColorStop(1, 'rgba(40,22,8,0)');
      ctx.fillStyle = gR;
      ctx.beginPath();
      ctx.moveTo(ar.x, ar.y); ctx.lineTo(a2.x, a2.y);
      ctx.lineTo(a3.x, a3.y); ctx.lineTo(ab2.x, ab2.y);
      ctx.closePath(); ctx.fill();
    }
  }

  // ==========================================================
  // 双坡屋顶（屋脊沿局部 X 轴）
  // opt: { overhang, thickness, corrugation, ridge, angle }
  // angle：绕屋顶中心整体旋转（建筑朝向），屋脊/坡面/檐口一起转
  // ==========================================================
  roofGable(wx, wy, wz, sx, sy, rise, color, opt = {}) {
    const ctx = this.ctx;
    const ang = opt.angle || 0;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const ox = opt.overhang == null ? 0.16 : opt.overhang;
    const hx = sx / 2 + ox;
    const hy = sy / 2 + ox;
    const th = opt.thickness == null ? 0.1 : opt.thickness;
    // 局部坐标 (u,v) 先绕中心旋转再投影，和墙体保持同一朝向
    const P = (u, v, dz) => this.worldToScreen(
      wx + u * ca - v * sa, wy + u * sa + v * ca, wz + (dz || 0));

    const roofC = color;
    const oc = this.shade(roofC, 0.5);
    // 近侧坡面 / 山墙（近侧细节：檐口、落水管、投影都挂在这两侧）
    const visV = ca - sa > 0 ? 1 : -1;
    const visU = ca + sa > 0 ? 1 : -1;

    const eL = P(-hx, visV * hy, 0), eR = P(hx, visV * hy, 0);
    const rL = P(-hx, 0, rise), rR = P(hx, 0, rise);

    // 四个屋面（两坡 + 两山墙）按远近从后往前画；
    // 建筑转到斜角时两侧坡面会同时露出，只画一侧会缺一块屋顶
    const faces = [
      { gable: false, v: 1, d: hy * (ca - sa) },
      { gable: false, v: -1, d: -hy * (ca - sa) },
      { gable: true, u: 1, d: hx * (ca + sa) },
      { gable: true, u: -1, d: -hx * (ca + sa) }
    ];
    faces.sort((a, b) => a.d - b.d);
    for (const f of faces) {
      if (f.gable) {
        const u = f.u * hx;
        this.poly(u > 0
          ? [P(u, -hy, 0), P(u, hy, 0), P(u, 0, rise)]
          : [P(u, hy, 0), P(u, -hy, 0), P(u, 0, rise)],
          this.shade(roofC, 0.7), { stroke: oc, lineWidth: this.outlineWidth });
        continue;
      }
      const p0 = P(-hx, f.v * hy, 0), p1 = P(hx, f.v * hy, 0);
      const g = ctx.createLinearGradient(0, p0.y, 0, rL.y);
      g.addColorStop(0, this.shade(roofC, 1.16));
      g.addColorStop(1, this.shade(roofC, 0.86));
      this.poly([p0, p1, rR, rL], g, { stroke: oc, lineWidth: this.outlineWidth });

      // 波纹
      if (opt.corrugation !== false) {
        const n = opt.corrugationCount || 7;
        ctx.save();
        ctx.strokeStyle = this.rgba(this.shade(roofC, 0.58), 0.55);
        ctx.lineWidth = 1;
        for (let i = 1; i < n; i++) {
          const t = i / n;
          const vv = f.v * hy * (1 - t);
          const zz = rise * t;
          const a = P(-hx, vv, zz), b = P(hx, vv, zz);
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 近侧檐口厚度
    const f1 = P(-hx, visV * hy, -th), f2 = P(hx, visV * hy, -th);
    this.poly([eL, eR, f2, f1], this.shade(roofC, 0.62), { stroke: oc, lineWidth: this.outlineWidth });

    // 檐沟 + 两侧落水管
    ctx.strokeStyle = this.rgba(this.shade(roofC, 0.38), 0.85);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(f1.x, f1.y + 1.4);
    ctx.lineTo(f2.x, f2.y + 1.4);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(88,78,64,0.5)';
    ctx.lineWidth = 1.8;
    const ey = visV * (hy - 0.04);
    const gA = P(-hx + 0.1, ey, -th), gB = P(-hx + 0.1, ey, -1.05);
    const gC = P(hx - 0.1, ey, -th), gD = P(hx - 0.1, ey, -0.9);
    ctx.beginPath();
    ctx.moveTo(gA.x, gA.y); ctx.lineTo(gB.x, gB.y);
    ctx.moveTo(gC.x, gC.y); ctx.lineTo(gD.x, gD.y);
    ctx.stroke();

    // 檐口在墙上的投影（只落在朝向相机的两面墙上）
    const sh = Math.min(0.5, ox * 2.6);
    const wV = visV * sy / 2, wU = visU * sx / 2;
    const wY1 = P(-sx / 2, wV, -sh), wY2 = P(sx / 2, wV, -sh);
    const wX1 = P(wU, sy / 2, -sh), wX2 = P(wU, -sy / 2, -sh);
    const gy = ctx.createLinearGradient(0, eL.y, 0, wY1.y);
    gy.addColorStop(0, 'rgba(40,24,10,0.28)');
    gy.addColorStop(1, 'rgba(40,24,10,0)');
    this.poly([P(-sx / 2, wV, 0), P(sx / 2, wV, 0), wY2, wY1], gy);
    const gx = ctx.createLinearGradient(0, eR.y, 0, wX1.y);
    gx.addColorStop(0, 'rgba(40,24,10,0.22)');
    gx.addColorStop(1, 'rgba(40,24,10,0)');
    this.poly([P(wU, sy / 2, 0), P(wU, -sy / 2, 0), wX2, wX1], gx);

    // 屋脊盖
    ctx.strokeStyle = this.shade(roofC, 1.22);
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(rL.x, rL.y); ctx.lineTo(rR.x, rR.y); ctx.stroke();
    ctx.strokeStyle = oc;
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // 檐口高光
    ctx.strokeStyle = this.rgba(this.lighten(roofC, 0.5), 0.75);
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(eL.x, eL.y); ctx.lineTo(eR.x, eR.y); ctx.stroke();
  }

  // ==========================================================
  // 四坡屋顶（opt.angle 可随建筑朝向整体旋转）
  // ==========================================================
  roofPyramid(wx, wy, wz, sx, sy, rise, color, opt = {}) {
    const ctx = this.ctx;
    const ang = opt.angle || 0;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const ox = opt.overhang == null ? 0.14 : opt.overhang;
    const hx = sx / 2 + ox, hy = sy / 2 + ox;
    const P = (u, v, dz) => this.worldToScreen(
      wx + u * ca - v * sa, wy + u * sa + v * ca, wz + (dz || 0));
    const apex = P(0, 0, rise);
    const oc = this.shade(color, 0.5);

    // 四个坡面按远近从后往前画（凸体，背面会被近面盖住，斜角时不会缺口）
    const faces = [
      { n: [0, 1], e: [[-hx, hy], [hx, hy]], k: 1.08 },
      { n: [1, 0], e: [[hx, hy], [hx, -hy]], k: 0.88 },
      { n: [0, -1], e: [[hx, -hy], [-hx, -hy]], k: 1.02 },
      { n: [-1, 0], e: [[-hx, -hy], [-hx, hy]], k: 0.8 }
    ];
    for (const f of faces) {
      f.ny = f.n[0] * sa + f.n[1] * ca;
      f.d = ((f.e[0][0] + f.e[1][0]) / 2) * (ca + sa)
        + ((f.e[0][1] + f.e[1][1]) / 2) * (ca - sa);
    }
    const order = faces.slice().sort((a, b) => a.d - b.d);
    for (const f of order) {
      const p0 = P(f.e[0][0], f.e[0][1], 0), p1 = P(f.e[1][0], f.e[1][1], 0);
      this.poly([p0, p1, apex], this.shade(color, f.k),
        { stroke: oc, lineWidth: this.outlineWidth });
    }

    // 檐口（画在最靠近相机的一条檐边上）
    const byNy = faces.slice().sort((a, b) => b.ny - a.ny);
    const front = byNy[0];
    this.poly([P(front.e[0][0], front.e[0][1], 0), P(front.e[1][0], front.e[1][1], 0),
      P(front.e[1][0], front.e[1][1], -0.08), P(front.e[0][0], front.e[0][1], -0.08)],
      this.shade(color, 0.7), { stroke: oc, lineWidth: this.outlineWidth });

    // 棱线高光（两个最朝向相机坡面的公共檐角 → 顶点）
    let cu = null, cv = null;
    for (const a of byNy[0].e) {
      if (byNy[1].e.some(b => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6)) {
        cu = a[0]; cv = a[1]; break;
      }
    }
    if (cu != null) {
      const cp = P(cu, cv, 0);
      ctx.strokeStyle = this.rgba(this.lighten(color, 0.4), 0.5);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(apex.x, apex.y);
      ctx.lineTo(cp.x, cp.y);
      ctx.stroke();
    }
  }

  // ==========================================================
  // 平顶 + 女儿墙（opt.angle 可随建筑朝向整体旋转）
  // ==========================================================
  roofFlat(wx, wy, wz, sx, sy, color, opt = {}) {
    const th = opt.thickness == null ? 0.16 : opt.thickness;
    const pw = opt.parapet == null ? 0.1 : opt.parapet;   // 女儿墙宽
    const ph = opt.parapetHeight == null ? 0.3 : opt.parapetHeight;
    const ang = opt.angle || 0;
    if (ang) {
      // 旋转平顶：用 obox 画屋面板与四边女儿墙，朝向/遮挡与墙体一致
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const oc = this.shade(color, 0.5);
      const put = (u, v) => ({ x: wx + u * ca - v * sa, y: wy + u * sa + v * ca });
      this.obox(wx, wy, wz, sx, sy, th, ang, color, { outline: oc });
      if (ph > 0) {
        const pV = put(0, sy / 2 - pw / 2), nV = put(0, -sy / 2 + pw / 2);
        const pU = put(sx / 2 - pw / 2, 0), nU = put(-sx / 2 + pw / 2, 0);
        // 先画远端女儿墙，再画近端，避免遮挡顺序错误
        this.obox(nV.x, nV.y, wz + th, sx, pw, ph, ang, this.shade(color, 0.9), { outline: oc });
        this.obox(nU.x, nU.y, wz + th, pw, sy, ph, ang, this.shade(color, 0.94), { outline: oc });
        this.obox(pV.x, pV.y, wz + th, sx, pw, ph, ang, this.shade(color, 1.08), { outline: oc });
        this.obox(pU.x, pU.y, wz + th, pw, sy, ph, ang, this.shade(color, 0.96), { outline: oc });
      }
      return;
    }
    this.box(wx, wy, wz, sx, sy, th, color, { outline: this.shade(color, 0.5) });
    if (ph > 0) {
      // 前(y+)与右(x+)两侧女儿墙
      this.box(wx, wy + sy / 2 - pw / 2, wz + th, sx, pw, ph, this.shade(color, 1.08),
        { outline: this.shade(color, 0.5) });
      this.box(wx + sx / 2 - pw / 2, wy, wz + th, pw, sy, ph, this.shade(color, 0.96),
        { outline: this.shade(color, 0.5) });
    }
  }

  // ==========================================================
  // 任意朝向立方体（车辆等可旋转物体）
  // ==========================================================
  obox(wx, wy, wz, sx, sy, h, ang, baseColor, opt = {}) {
    const ctx = this.ctx;
    const c = Math.cos(ang), s = Math.sin(ang);
    const hx = sx / 2, hy = sy / 2;
    const L = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]];
    const W = L.map(p => [wx + p[0] * c - p[1] * s, wy + p[0] * s + p[1] * c]);
    const B = W.map(p => this.worldToScreen(p[0], p[1], wz));
    const T = W.map(p => this.worldToScreen(p[0], p[1], wz + h));

    const normals = [[s, -c], [c, s], [-s, c], [-c, -s]];
    const faces = [];
    for (let i = 0; i < 4; i++) {
      const n = normals[i];
      if (n[0] + n[1] <= 0.001) continue;      // 背面剔除
      const j = (i + 1) % 4;
      const depth = (W[i][0] + W[i][1] + W[j][0] + W[j][1]) / 2;
      const bright = 0.78 + 0.12 * n[0] - 0.04 * n[1];
      faces.push({ i, j, depth, bright });
    }
    faces.sort((a, b) => a.depth - b.depth);

    const oc = opt.outline === false ? null
      : (opt.outline || this.shade(baseColor, 0.52));
    const ow = opt.outlineWidth == null ? this.outlineWidth : opt.outlineWidth;

    for (const f of faces) {
      const col = this.shade(baseColor, f.bright);
      const g = ctx.createLinearGradient(0, T[f.i].y, 0, B[f.i].y);
      g.addColorStop(0, this.shade(col, 1.06));
      g.addColorStop(1, this.shade(col, 0.86));
      ctx.beginPath();
      ctx.moveTo(B[f.i].x, B[f.i].y);
      ctx.lineTo(B[f.j].x, B[f.j].y);
      ctx.lineTo(T[f.j].x, T[f.j].y);
      ctx.lineTo(T[f.i].x, T[f.i].y);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      if (oc) { ctx.strokeStyle = oc; ctx.lineWidth = ow; ctx.lineJoin = 'round'; ctx.stroke(); }
    }

    // 顶面
    ctx.beginPath();
    ctx.moveTo(T[0].x, T[0].y); ctx.lineTo(T[1].x, T[1].y);
    ctx.lineTo(T[2].x, T[2].y); ctx.lineTo(T[3].x, T[3].y);
    ctx.closePath();
    ctx.fillStyle = opt.top || baseColor;
    ctx.fill();
    if (oc) { ctx.strokeStyle = oc; ctx.lineWidth = ow; ctx.stroke(); }

    if (opt.rim !== false) {
      ctx.strokeStyle = this.rgba(this.lighten(baseColor, 0.42), 0.5);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(T[3].x, T[3].y); ctx.lineTo(T[2].x, T[2].y);
      ctx.stroke();
    }
  }

  // 旋转坐标系下的点投影：u/v 为局部坐标
  localPoint(wx, wy, ang, u, v, z) {
    const c = Math.cos(ang), s = Math.sin(ang);
    return this.worldToScreen(wx + u * c - v * s, wy + u * s + v * c, z);
  }

  // ==========================================================
  // 圆柱
  // ==========================================================
  cylinder(wx, wy, wz, radius, height, color, opt = {}) {
    const ctx = this.ctx;
    const z = this.camZoom;
    const base = this.worldToScreen(wx, wy, wz);
    const top = this.worldToScreen(wx, wy, wz + height);
    const rx = radius * (TILE_W / 2) * z;
    const ry = radius * (TILE_H / 2) * z;
    const oc = this.shade(color, 0.5);

    // 侧面
    const g = ctx.createLinearGradient(base.x - rx, 0, base.x + rx, 0);
    g.addColorStop(0, this.shade(color, 0.72));
    g.addColorStop(0.35, this.shade(color, 1.0));
    g.addColorStop(0.75, this.shade(color, 0.9));
    g.addColorStop(1, this.shade(color, 0.68));
    ctx.beginPath();
    ctx.moveTo(base.x - rx, base.y);
    ctx.lineTo(top.x - rx, top.y);
    ctx.lineTo(top.x + rx, top.y);
    ctx.lineTo(base.x + rx, base.y);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = oc; ctx.lineWidth = this.outlineWidth; ctx.lineJoin = 'round'; ctx.stroke();

    // 顶面
    ctx.beginPath();
    ctx.ellipse(top.x, top.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = opt.top || this.shade(color, 1.14);
    ctx.fill();
    ctx.strokeStyle = oc; ctx.stroke();
  }

  // ==========================================================
  // 球
  // ==========================================================
  sphere(wx, wy, wz, radius, color) {
    const ctx = this.ctx;
    const p = this.worldToScreen(wx, wy, wz);
    const r = radius * (TILE_W / 2) * this.camZoom * 0.62;
    const g = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.4, r * 0.12, p.x, p.y, r * 1.15);
    g.addColorStop(0, this.lighten(color, 0.45));
    g.addColorStop(0.55, color);
    g.addColorStop(1, this.darken(color, 0.42));
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = this.shade(color, 0.5);
    ctx.lineWidth = this.outlineWidth;
    ctx.stroke();
  }

  // ==========================================================
  // 柔和地面投影
  // ==========================================================
  // 阴影贴图（只创建一次，之后用 drawImage 缩放，省掉每帧创建径向渐变）
  shadowSprite() {
    const night = (this.nightK || 0) > 0.5;
    const key = night ? '_shadowSprN' : '_shadowSprD';
    if (this[key]) return this[key];
    let c = null;
    try { c = this.createCanvas(96, 96); } catch (e) { c = null; }
    if (!c || !c.getContext) { this[key] = null; return null; }
    // 白天影子偏冷偏深（蓝天补光），夜里影子偏蓝黑
    const col = night ? '10,14,26' : '44,30,16';
    const cx = c.getContext('2d');
    const g = cx.createRadialGradient(48, 48, 3, 48, 48, 48);
    g.addColorStop(0, 'rgba(' + col + ',0.94)');
    g.addColorStop(0.55, 'rgba(' + col + ',0.52)');
    g.addColorStop(0.82, 'rgba(' + col + ',0.16)');
    g.addColorStop(1, 'rgba(' + col + ',0)');
    cx.fillStyle = g;
    cx.beginPath();
    cx.arc(48, 48, 48, 0, Math.PI * 2);
    cx.fill();
    this[key] = c;
    return c;
  }

  shadow(wx, wy, rx, ry, strength = 0.5, offset = 1) {
    const ctx = this.ctx;
    const z = this.camZoom;
    strength *= (this.shadowK == null ? 1 : this.shadowK);
    if (strength < 0.02) return;
    const dir = this.sunDir || { x: 1, y: -1 };
    const len = (this.shadowLen || 1) * 0.34 * offset;
    const c = this.worldToScreen(wx + dir.x * len, wy + dir.y * len, 0);
    const ahead = this.worldToScreen(wx + dir.x * (len + 0.6), wy + dir.y * (len + 0.6), 0);
    const ang = Math.atan2(ahead.y - c.y, ahead.x - c.x);
    const prx = rx * TILE_W * 0.5 * z;
    const pry = ry * TILE_H * 0.5 * z;
    const spr = this.shadowSprite();

    if (spr) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, strength);
      ctx.translate(c.x, c.y);
      ctx.rotate(ang);
      ctx.scale((0.75 + this.shadowLen * 0.55) * Math.max(0.05, prx / 48),
        Math.max(0.05, pry / 48));
      ctx.drawImage(spr, -48, -48);
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(ang);
    ctx.scale(0.75 + this.shadowLen * 0.55, Math.max(0.32, pry / Math.max(1, prx)));
    const R = Math.max(4, prx);
    const g = ctx.createRadialGradient(0, 0, R * 0.15, 0, 0, R);
    g.addColorStop(0, 'rgba(' + this.shadowRGB + ',' + (strength * 0.9) + ')');
    g.addColorStop(0.55, 'rgba(' + this.shadowRGB + ',' + (strength * 0.55) + ')');
    g.addColorStop(1, 'rgba(' + this.shadowRGB + ',0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 建筑投影（贴地的拉长柔边影子，偏移量由“高度 × 太阳角度”决定）
  castShadow(wx, wy, wx2, wy2, strength = 0.45, height = 1.4) {
    const ctx = this.ctx;
    const z = this.camZoom;
    strength *= (this.shadowK == null ? 1 : this.shadowK);
    if (strength < 0.02) return;
    const dir = this.sunDir || { x: 1, y: -1 };
    // 影子长度：太阳越低越长，只和物体高度有关，不再有固定像素偏移
    const len = (this.shadowLen || 1) * Math.max(0.2, height) * 0.58;

    const c1 = this.worldToScreen(wx, wy, 0);
    const c2 = this.worldToScreen(wx2, wy2, 0);
    const oFar = this.worldToScreen(wx + dir.x * len, wy + dir.y * len, 0);
    const offX = oFar.x - c1.x, offY = oFar.y - c1.y;

    const cx = (c1.x + c2.x) / 2 + offX;
    const cy = (c1.y + c2.y) / 2 + offY;
    // 影子沿太阳方向被拉长，横向保持贴近建筑底面
    const rx = Math.abs(c2.x - c1.x) / 2 + Math.abs(offX) * 0.45 + 5 * z;
    const ry = Math.abs(c2.y - c1.y) / 2 + Math.abs(offY) * 0.45 + 5 * z;

    const spr = this.shadowSprite();
    if (spr) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.85, strength * 1.15);
      ctx.translate(cx, cy);
      ctx.scale(Math.max(0.05, rx / 48), Math.max(0.05, ry / 48));
      ctx.drawImage(spr, -48, -48);
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, Math.max(0.3, ry / Math.max(1, rx)));
    const R = Math.max(6, rx);
    const g = ctx.createRadialGradient(0, 0, R * 0.25, 0, 0, R);
    const a0 = Math.min(0.6, strength * 1.35);
    g.addColorStop(0, 'rgba(' + this.shadowRGB + ',' + a0 + ')');
    g.addColorStop(0.65, 'rgba(' + this.shadowRGB + ',' + (a0 * 0.45) + ')');
    g.addColorStop(1, 'rgba(' + this.shadowRGB + ',0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 沙地细颗粒纹理（无缝平铺，世界锁定）
  sandPattern() {
    if (this._sandPat !== undefined) return this._sandPat;
    const tex = this.sandTexture();
    if (!tex) { this._sandPat = null; return null; }
    try { this._sandPat = this.ctx.createPattern(tex, 'repeat'); }
    catch (e) { this._sandPat = null; }
    return this._sandPat;
  }

  sandTexture() {
    if (this._sandTex !== undefined) return this._sandTex;
    let c = null;
    try { c = this.createCanvas(256, 256); } catch (e) { c = null; }
    if (!c || !c.getContext) { this._sandTex = null; return null; }
    const cx = c.getContext('2d');
    cx.clearRect(0, 0, 256, 256);
    for (let i = 0; i < 1300; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const light = Math.random() < 0.5;
      const a = 0.08 + Math.random() * 0.26;
      cx.fillStyle = light
        ? 'rgba(255,242,214,' + a + ')'
        : 'rgba(116,84,50,' + a + ')';
      const s = Math.random() < 0.86 ? 1 : 2;
      cx.fillRect(x, y, s, s);
    }
    // 微波纹
    cx.strokeStyle = 'rgba(255,244,220,0.055)';
    cx.lineWidth = 1.1;
    for (let i = 0; i < 24; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      cx.beginPath();
      cx.moveTo(x, y);
      cx.quadraticCurveTo(x + 16, y - 4, x + 34, y + 1);
      cx.stroke();
    }
    this._sandTex = c;
    return c;
  }

  // 夜间暖光贴图（缓存，避免每个窗口每帧创建渐变）
  glowSprite() {
    if (this._glowSpr !== undefined) return this._glowSpr;
    let c = null;
    try { c = this.createCanvas(96, 96); } catch (e) { c = null; }
    if (!c || !c.getContext) { this._glowSpr = null; return null; }
    const cx = c.getContext('2d');
    const g = cx.createRadialGradient(48, 48, 0, 48, 48, 48);
    g.addColorStop(0, 'rgba(255,198,112,1)');
    g.addColorStop(0.42, 'rgba(255,168,80,0.42)');
    g.addColorStop(0.75, 'rgba(255,158,70,0.12)');
    g.addColorStop(1, 'rgba(255,150,60,0)');
    cx.fillStyle = g;
    cx.beginPath();
    cx.arc(48, 48, 48, 0, Math.PI * 2);
    cx.fill();
    this._glowSpr = c;
    return c;
  }

  drawGlowSprite(x, y, R, alpha) {
    const spr = this.glowSprite();
    if (!spr) return false;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.drawImage(spr, x - R, y - R, R * 2, R * 2);
    ctx.restore();
    return true;
  }

  // 程序化火苗（屏幕坐标）：三层焰色 + 随时间轻微摇摆
  // 调用方自行决定 globalCompositeOperation（通常用 lighter 更亮）
  flame(x, y, w, h, alpha, seed) {
    if (!(w > 0.5 && h > 1)) return;
    const ctx = this.ctx;
    const t = this.time || 0;
    const sd = seed || 0;
    const wob = Math.sin(t * 5.4 + sd * 2.7) * w * 0.22;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha == null ? 0.9 : alpha));
    // 外焰
    ctx.fillStyle = 'rgba(224,74,22,0.92)';
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.quadraticCurveTo(x - w * 1.06, y - h * 0.55, x + wob * 1.2, y - h);
    ctx.quadraticCurveTo(x + w * 1.02, y - h * 0.46, x + w, y);
    ctx.closePath();
    ctx.fill();
    // 中焰
    ctx.fillStyle = 'rgba(255,150,42,0.95)';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.62, y);
    ctx.quadraticCurveTo(x - w * 0.7, y - h * 0.46, x + wob * 0.7, y - h * 0.72);
    ctx.quadraticCurveTo(x + w * 0.64, y - h * 0.36, x + w * 0.62, y);
    ctx.closePath();
    ctx.fill();
    // 焰心
    ctx.fillStyle = 'rgba(255,244,196,0.95)';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.26, y);
    ctx.quadraticCurveTo(x - w * 0.3, y - h * 0.26, x + wob * 0.32, y - h * 0.42);
    ctx.quadraticCurveTo(x + w * 0.28, y - h * 0.18, x + w * 0.26, y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 夜间窗口透出的暖光（加法混合，让废墟在夜里“活”起来）
  windowGlow(wx, wy, wz, size = 0.5) {
    if (this.darkK < 0.22) return;
    const ctx = this.ctx;
    const p = this.worldToScreen(wx, wy, wz);
    const R = Math.max(10, size * TILE_W * 0.55 * this.camZoom);
    if (this.drawGlowSprite(p.x, p.y, R, 0.34 * this.darkK)) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
    g.addColorStop(0, 'rgba(255,192,108,' + (0.30 * this.darkK) + ')');
    g.addColorStop(0.45, 'rgba(255,172,82,' + (0.12 * this.darkK) + ')');
    g.addColorStop(1, 'rgba(255,160,70,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ==========================================================
  // 外挂组件
  // ==========================================================
  // 空调外机
  acUnit(wx, wy, wz, s = 0.4) {
    this.box(wx, wy, wz, s, s * 0.75, s * 0.55, PALETTE.metal,
      { outline: PALETTE.metalDark, outlineWidth: 1 });
    const ctx = this.ctx;
    const p = this.worldToScreen(wx, wy, wz + s * 0.55);
    const r = s * TILE_W * 0.16 * this.camZoom;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(40,40,40,0.55)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(230,230,230,0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI / 3;
      ctx.moveTo(p.x + Math.cos(a) * r * 0.85, p.y + Math.sin(a) * r * 0.85);
      ctx.lineTo(p.x - Math.cos(a) * r * 0.85, p.y - Math.sin(a) * r * 0.85);
    }
    ctx.stroke();
  }

  // 水塔
  waterTank(wx, wy, wz, r = 0.55, h = 0.9) {
    this.cylinder(wx, wy, wz, r, h, '#B9C0C4');
    // 箍带
    for (let i = 1; i <= 2; i++) {
      const zz = wz + h * (i / 3);
      const p1 = this.worldToScreen(wx - r, wy, zz);
      const p2 = this.worldToScreen(wx + r, wy, zz);
      const ctx = this.ctx;
      ctx.strokeStyle = 'rgba(90,100,105,0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    }
    // 顶盖
    this.cylinder(wx, wy, wz + h, r * 0.92, 0.16, '#9EA7AB');
  }

  // 卫星锅
  dish(wx, wy, wz, s = 1) {
    const ctx = this.ctx;
    const p = this.worldToScreen(wx, wy, wz);
    const z = this.camZoom;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(z, z);
    // 支架
    ctx.strokeStyle = PALETTE.metalDark;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -16 * s); ctx.stroke();
    // 锅面
    ctx.save();
    ctx.translate(0, -20 * s);
    ctx.rotate(-0.45);
    const g = ctx.createLinearGradient(-14 * s, 0, 14 * s, 0);
    g.addColorStop(0, '#DDE3E6');
    g.addColorStop(0.5, '#AFB8BD');
    g.addColorStop(1, '#8A9499');
    ctx.beginPath();
    ctx.ellipse(0, 0, 14 * s, 9 * s, 0, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = '#6B757A';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // 馈源
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(10 * s, -6 * s);
    ctx.strokeStyle = '#7C868B';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(10 * s, -6 * s, 2.2 * s, 0, Math.PI * 2);
    ctx.fillStyle = '#5D666B';
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  // 楼梯（台阶盒体）
  stairs(wx, wy, wz, dirX, dirY, steps, width, stepH, stepD, color) {
    for (let i = 0; i < steps; i++) {
      this.box(
        wx + dirX * stepD * i, wy + dirY * stepD * i,
        wz, width, stepD, stepH * (i + 1),
        color, { outline: this.shade(color, 0.55), outlineWidth: 0.9, shadowAO: false, rim: false }
      );
    }
  }

  // 栏杆 / 护栏
  railing(wx, wy, wz, sx, sy, h, color) {
    const ctx = this.ctx;
    const oc = this.shade(color, 0.55);
    const P = (dx, dy, dz) => this.worldToScreen(wx + dx, wy + dy, wz + dz);
    // 立柱
    const posts = [
      [-sx / 2, sy / 2], [0, sy / 2], [sx / 2, sy / 2]
    ];
    for (const [px, py] of posts) {
      const a = P(px, py, 0), b = P(px, py, h);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.strokeStyle = oc; ctx.lineWidth = 0.7; ctx.stroke();
    }
    // 横杆
    for (const zz of [h, h * 0.5]) {
      const a = P(-sx / 2, sy / 2, zz), b = P(sx / 2, sy / 2, zz);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }

  // 铁丝网围栏（世界线段）
  fence(wx1, wy1, wx2, wy2, h, color = '#8E9AA0', opt = {}) {
    const ctx = this.ctx;
    const z = this.camZoom;
    const a = this.worldToScreen(wx1, wy1, 0);
    const b = this.worldToScreen(wx2, wy2, 0);
    const aTop = this.worldToScreen(wx1, wy1, h);
    const bTop = this.worldToScreen(wx2, wy2, h);

    // 网面
    ctx.save();
    ctx.globalAlpha = 0.28;
    this.poly([a, b, bTop, aTop], color);
    ctx.restore();

    // 网格斜纹
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    ctx.lineTo(bTop.x, bTop.y); ctx.lineTo(aTop.x, aTop.y);
    ctx.closePath();
    ctx.clip();
    ctx.strokeStyle = this.rgba(color, 0.5);
    ctx.lineWidth = 1;
    const spanX = b.x - a.x, spanY = b.y - a.y;
    const step = 14 * z;
    const diag = Math.abs(spanX) + Math.abs(spanY) + h * Z_UNIT * z;
    for (let d = -diag; d < diag; d += step) {
      ctx.beginPath();
      ctx.moveTo(a.x + d, a.y);
      ctx.lineTo(a.x + d + h * Z_UNIT * z, a.y - h * Z_UNIT * z);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(a.x + d, a.y);
      ctx.lineTo(a.x + d - h * Z_UNIT * z, a.y - h * Z_UNIT * z);
      ctx.stroke();
    }
    ctx.restore();

    // 边框 + 立柱
    ctx.strokeStyle = this.shade(color, 0.7);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(aTop.x, aTop.y);
    ctx.lineTo(bTop.x, bTop.y); ctx.lineTo(b.x, b.y);
    ctx.stroke();
    // 立柱
    const posts = opt.posts || 3;
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      const p0 = this.worldToScreen(wx1 + (wx2 - wx1) * t, wy1 + (wy2 - wy1) * t, 0);
      const p1 = this.worldToScreen(wx1 + (wx2 - wx1) * t, wy1 + (wy2 - wy1) * t, h + 0.06);
      ctx.strokeStyle = this.shade(color, 0.62);
      ctx.lineWidth = 3 * z;
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
      ctx.strokeStyle = this.rgba('#FFF', 0.28);
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // 木箱
  crate(wx, wy, wz, s, color = PALETTE.wood) {
    this.box(wx, wy, wz, s, s, s * 0.85, color, { outline: PALETTE.woodDark });
    // 十字板条
    this.wline(wx, wy, wz, [-s / 2 + 0.02, s / 2 + 0.01, s * 0.75], [s / 2 - 0.02, s / 2 + 0.01, s * 0.15],
      this.rgba(PALETTE.woodDark, 0.7), 1.2);
  }

  // 油桶
  barrel(wx, wy, wz, color = '#8C5A3C') {
    this.cylinder(wx, wy, wz, 0.2, 0.55, color);
    const ctx = this.ctx;
    const p = this.worldToScreen(wx, wy, wz + 0.28);
    ctx.strokeStyle = 'rgba(30,20,15,0.45)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 0.2 * (TILE_W / 2) * this.camZoom, 0.1 * (TILE_H / 2) * this.camZoom, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 轮胎堆
  tires(wx, wy, wz, count = 3) {
    const ctx = this.ctx;
    const z = this.camZoom;
    for (let i = 0; i < count; i++) {
      const p = this.worldToScreen(wx, wy, wz + i * 0.16);
      const rx = 0.26 * (TILE_W / 2) * z;
      const ry = 0.13 * (TILE_H / 2) * z;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#2E2B28';
      ctx.fill();
      ctx.strokeStyle = '#17150F';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - 1.5 * z, rx * 0.55, ry * 0.55, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#4A4640';
      ctx.fill();
    }
  }

  // 警示斜条纹面板（世界坐标，贴在墙面）
  warningStripes(wx, wy, wz, sx, sz, nx, ny) {
    // 在 x 面或 y 面的矩形上画斜纹；nx/ny 决定朝向
    const ctx = this.ctx;
    const P = (dx, dy, dz) => this.worldToScreen(wx + dx, wy + dy, wz + dz);
    const isX = nx !== 0;
    const p1 = isX ? P(0, -sx / 2, 0) : P(-sx / 2, 0, 0);
    const p2 = isX ? P(0, sx / 2, 0) : P(sx / 2, 0, 0);
    const p3 = isX ? P(0, sx / 2, sz) : P(sx / 2, 0, sz);
    const p4 = isX ? P(0, -sx / 2, sz) : P(-sx / 2, 0, sz);

    this.poly([p1, p2, p3, p4], '#E8C33E', { stroke: 'rgba(40,28,12,0.5)', lineWidth: 1 });
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
    ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y);
    ctx.closePath();
    ctx.clip();
    ctx.strokeStyle = 'rgba(30,24,14,0.85)';
    ctx.lineWidth = 7 * this.camZoom;
    const minX = Math.min(p1.x, p2.x, p3.x, p4.x) - 40;
    const maxX = Math.max(p1.x, p2.x, p3.x, p4.x) + 40;
    const minY = Math.min(p1.y, p2.y, p3.y, p4.y) - 40;
    const maxY = Math.max(p1.y, p2.y, p3.y, p4.y) + 40;
    for (let x = minX - (maxY - minY); x < maxX; x += 18 * this.camZoom) {
      ctx.beginPath();
      ctx.moveTo(x, maxY);
      ctx.lineTo(x + (maxY - minY), minY);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 条纹雨棚（opt.angle 可随建筑朝向整体旋转，保证棚面始终贴着墙面）
  awning(wx, wy, wz, sx, depth, colorA, colorB, opt = {}) {
    const stripes = 8;
    const ang = opt.angle || 0;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const P = (dx, dy, dz) => this.worldToScreen(
      wx + dx * ca - dy * sa, wy + dx * sa + dy * ca, wz + dz);
    for (let i = 0; i < stripes; i++) {
      const x0 = -sx / 2 + sx * (i / stripes);
      const x1 = -sx / 2 + sx * ((i + 1) / stripes);
      const c = i % 2 === 0 ? colorA : colorB;
      const a = P(x0, 0, 0), b = P(x1, 0, 0);
      const c2 = P(x1, depth, -depth * 0.35), d = P(x0, depth, -depth * 0.35);
      this.poly([a, b, c2, d], c, { stroke: 'rgba(50,36,20,0.35)', lineWidth: 0.8 });
    }
  }

  // ==========================================================
  // 旋转建筑的背立面补全
  // 只在建筑的背面/左面朝向相机时，为这些原本没有装饰的墙
  // 补上窗户、通风口、落水管和墙缝，避免转到背面看到“假墙”。
  // 只画当前可见的两面，旋转回正面时不产生任何额外开销。
  // ==========================================================
  backFacadeDetail(cx, cy, hsx, hsy, rot, height, alsoRight) {
    if (!hsx || !hsy) return;
    const c = Math.cos(rot || 0), sn = Math.sin(rot || 0);
    const H = Math.max(1.0, height || 1.5);
    // 等距相机可见 +x/+y 面：本地 -v 面可见条件 sn-c>0，-u 面 -c-sn>0，+u 面 c+sn>0
    if (sn - c > 0.02) this._facadeWall(cx, cy, hsx, hsy, rot, 'v-', H, false);
    if (-c - sn > 0.02) this._facadeWall(cx, cy, hsx, hsy, rot, 'u-', H, false);
    // 右侧墙：0°/90° 时朝向相机。只在建筑本身没有右侧细节时补一扇高窗
    if (alsoRight && c + sn > 0.02) this._facadeWall(cx, cy, hsx, hsy, rot, 'u+', H, true);
  }

  _facadeWall(cx, cy, hsx, hsy, rot, face, H, high) {
    const c = Math.cos(rot), sn = Math.sin(rot);
    const isV = face[0] === 'v';
    const sign = face[1] === '+' ? 1 : -1;
    const half = isV ? hsy : hsx;
    const width = (isV ? hsx : hsy) * 2;
    const off = 0.008;
    const W = (u, v, z) => [cx + u * c - v * sn, cy + u * sn + v * c, z];
    // 沿墙面取点：u 为墙面横向位置，o 为离墙外扩距离
    const P = (u, z, o) => isV
      ? W(u, sign * (half + o), z)
      : W(sign * (half + o), u, z);
    const rect = (u1, u2, z1, z2, o, color) => {
      this.wpoly(0, 0, 0, [P(u1, z1, o), P(u2, z1, o), P(u2, z2, o), P(u1, z2, o)], color);
    };
    const line = (u1, u2, z, color, lw) => {
      this.wline(0, 0, 0, P(u1, z, off), P(u2, z, off), color, lw);
    };

    if (high) {
      // 右侧墙只补一扇高处的小窗 + 一道接缝，避免压住地面道具
      line(-width * 0.42, width * 0.42, H * 0.4, 'rgba(38,26,16,0.13)', 1);
      const ww = Math.min(0.5, width * 0.2);
      const wh = Math.min(0.34, Math.max(0.22, H * 0.2));
      const u0 = -width * 0.16;
      const z0 = Math.min(H - wh - 0.14, Math.max(0.72, H * 0.58));
      if (z0 > 0.4 && ww > 0.16) {
        rect(u0 - ww / 2 - 0.045, u0 + ww / 2 + 0.045, z0 - 0.04, z0 + wh + 0.04, off, '#3A2C20');
        rect(u0 - ww / 2, u0 + ww / 2, z0, z0 + wh, off + 0.004, '#45616F');
        rect(u0 - ww / 2, u0 + ww / 2, z0 + wh * 0.52, z0 + wh, off + 0.008, 'rgba(140,188,206,0.5)');
        rect(u0 - ww / 2 - 0.05, u0 + ww / 2 + 0.05, z0 - 0.075, z0 - 0.035, off, 'rgba(238,228,208,0.32)');
      }
      return;
    }

    // 墙板接缝
    line(-width * 0.46, width * 0.46, H * 0.62, 'rgba(38,26,16,0.16)', 1);
    line(-width * 0.46, width * 0.46, H * 0.31, 'rgba(38,26,16,0.11)', 1);

    // 小窗
    const ww = Math.min(0.56, width * 0.24);
    const wh = Math.min(0.4, Math.max(0.24, H * 0.26));
    const u0 = -width * 0.2;
    const z0 = Math.min(H - wh - 0.16, Math.max(0.5, H * 0.4));
    if (z0 > 0.35 && ww > 0.16) {
      rect(u0 - ww / 2 - 0.045, u0 + ww / 2 + 0.045, z0 - 0.04, z0 + wh + 0.04, off, '#3A2C20');
      rect(u0 - ww / 2, u0 + ww / 2, z0, z0 + wh, off + 0.004, '#45616F');
      rect(u0 - ww / 2, u0 + ww / 2, z0 + wh * 0.52, z0 + wh, off + 0.008, 'rgba(140,188,206,0.5)');
      rect(u0 - ww / 2 - 0.05, u0 + ww / 2 + 0.05, z0 - 0.075, z0 - 0.035, off, 'rgba(238,228,208,0.32)');
    }

    // 通风口
    const vw = Math.min(0.26, width * 0.12);
    const vu = width * 0.3;
    rect(vu - vw / 2, vu + vw / 2, 0.34, 0.46, off, '#4A4E50');
    for (let i = 0; i < 3; i++) {
      line(vu - vw * 0.36, vu + vw * 0.36, 0.365 + i * 0.032, 'rgba(158,168,172,0.42)', 1);
    }

    // 落水管
    const pu = width * 0.43;
    this.wline(0, 0, 0, P(pu, 0.1, off), P(pu, H * 0.9, off), 'rgba(50,56,58,0.55)', 2);
  }

  // ==========================================================
  // 渲染列表
  // ==========================================================
  addToDrawList(drawFn, sortKey) {
    this.drawList.push({ draw: drawFn, sort: sortKey });
  }

  clear() {
    const ctx = this.ctx;
    const w = this.width, h = this.height;
    const s = this.sky || { top: PALETTE.skyTop, mid: PALETTE.skyMid, low: PALETTE.skyLow };

    // 天气改变天空色（阴天灰、雨天冷灰、沙暴黄褐、雷暴铅灰）
    let top = s.top, mid = s.mid, low = s.low;
    const wt = this.weatherType, wk = this.weatherK;
    if (wk > 0.01) {
      const tints = {
        cloudy: ['#AEB4B8', '#C0C4C6', '#CECFCC'],
        rain: ['#5C6874', '#6B7682', '#7C858E'],
        thunderstorm: ['#333A4C', '#414A5C', '#525B6B'],
        sandstorm: ['#C08A50', '#CFA268', '#DDB37A'],
        snow: ['#C8D6E2', '#D6E2EC', '#E2ECF2'],
        acid_rain: ['#4C6B3C', '#5E7C48', '#708B54']
      };
      const tt = tints[wt];
      if (tt) {
        const m = Math.min(1, wk * 0.85);
        top = this.mix(top, tt[0], m);
        mid = this.mix(mid, tt[1], m);
        low = this.mix(low, tt[2], m);
      }
    }

    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, top);
    sky.addColorStop(0.5, mid);
    sky.addColorStop(1, low);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // ---------- 高空云带（低对比度、缓慢漂移） ----------
    if (this.nightK < 0.7) {
      const t = this.time * (0.012 + this.wind * 0.012);
      const overcast = this.overcast || 0;
      ctx.save();
      ctx.globalAlpha = (0.18 + overcast * 0.34) * (1 - this.nightK);
      for (let i = 0; i < 7; i++) {
        const x = (((i * 0.27 + t * (0.4 + (i % 3) * 0.18)) % 1.3) - 0.15) * w;
        const y = h * (0.035 + (i % 4) * 0.04);
        const cw = w * (0.16 + (i % 4) * 0.055);
        const chh = 6 + (i % 3) * 3 + overcast * 5;
        const g = ctx.createRadialGradient(x, y, 0, x, y, cw);
        g.addColorStop(0, overcast > 0.35 ? '#D7DBDE' : '#FFF8EA');
        g.addColorStop(0.55, overcast > 0.35 ? 'rgba(206,212,216,0.6)' : 'rgba(255,244,224,0.6)');
        g.addColorStop(1, 'rgba(255,240,214,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(x, y, cw, chh, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // ---------- 星空（深夜，阴天看不到） ----------
    if (this.nightK > 0.42 && (this.overcast || 0) < 0.55) {
      ctx.save();
      const starA = this.nightK * (1 - (this.overcast || 0) * 1.4);
      for (let i = 0; i < 120; i++) {
        const x = (i * 97.3) % w;
        const y = (i * 57.7) % (h * 0.55);
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(this.time * 0.75 + i * 1.7));
        ctx.globalAlpha = Math.max(0, starA) * 0.85 * tw;
        ctx.fillStyle = i % 9 === 0 ? '#FFF3CF' : '#EAF1FF';
        const rr = i % 11 === 0 ? 1.9 : 1;
        ctx.fillRect(x, y, rr, rr);
      }
      // 偶发流星
      const cyc = this.time % 19;
      if (cyc < 0.55) {
        const k = cyc / 0.55;
        const sx0 = w * 0.15 + (this.time % 7) * 40;
        const sy0 = h * 0.06 + (this.time % 5) * 12;
        ctx.globalAlpha = this.nightK * (1 - k) * 0.9;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sx0, sy0);
        ctx.lineTo(sx0 - 46, sy0 + 26);
        ctx.stroke();
      }
      ctx.restore();
    }

    // ---------- 日轮 / 月轮 ----------
    const sp = this.celestialPos();
    if (sp.y > -120 && (this.overcast || 0) < 0.9) {
      const isNight = this.nightK > 0.55;
      const R = isNight ? 22 : 46;
      ctx.save();
      ctx.globalAlpha = Math.max(0.12, 1 - (this.overcast || 0) * 0.88);
      const halo = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, R * 5);
      halo.addColorStop(0, isNight ? 'rgba(206,222,255,0.34)' : 'rgba(255,244,214,0.5)');
      halo.addColorStop(0.45, isNight ? 'rgba(180,200,246,0.12)' : 'rgba(255,232,190,0.14)');
      halo.addColorStop(1, 'rgba(255,230,180,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, R * 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isNight ? '#E4EBFA' : '#FFF7DE';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, R, 0, Math.PI * 2);
      ctx.fill();
      if (isNight) {
        ctx.fillStyle = 'rgba(176,188,214,0.5)';
        ctx.beginPath();
        ctx.arc(sp.x - R * 0.3, sp.y - R * 0.2, R * 0.22, 0, Math.PI * 2);
        ctx.arc(sp.x + R * 0.26, sp.y + R * 0.3, R * 0.16, 0, Math.PI * 2);
        ctx.arc(sp.x + R * 0.1, sp.y - R * 0.36, R * 0.12, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  flush() {
    this.drawList.sort((a, b) => a.sort - b.sort);
    for (let i = 0; i < this.drawList.length; i++) {
      this.drawList[i].draw();
    }
    this.drawList.length = 0;
    this.time += 0.016;
  }

  render() {
    this.beginFrame();
    this.clear();
    this.flush();
  }

  // ==========================================================
  // UI 辅助（世界锚定）
  // ==========================================================
  label(wx, wy, wz, text, color = '#fff', size = 13, outline = '#2B1A0E') {
    const ctx = this.ctx;
    const p = this.worldToScreen(wx, wy, wz);
    ctx.save();
    ctx.font = UI.font(size, true, '"PingFang SC", sans-serif');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 4;
    ctx.strokeText(text, p.x, p.y);
    ctx.fillStyle = color;
    ctx.fillText(text, p.x, p.y);
    ctx.restore();
  }

  healthBar(wx, wy, wz, cur, max, width = 46) {
    const ctx = this.ctx;
    const p = this.worldToScreen(wx, wy, wz);
    const x = p.x - width / 2, y = p.y - 26, h = 7;

    ctx.save();
    // 外框
    this.roundRect(x - 2, y - 2, width + 4, h + 4, 4, 'rgba(26,16,8,0.85)', 'rgba(255,240,210,0.35)', 1);
    ctx.fillStyle = 'rgba(30,20,12,0.9)';
    ctx.fillRect(x, y, width, h);

    const ratio = clamp(cur / max, 0, 1);
    const col = ratio > 0.55 ? '#6EC25A' : ratio > 0.28 ? '#F0B23C' : '#E15241';
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, this.lighten(col, 0.28));
    g.addColorStop(1, col);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, width * ratio, h);
    ctx.restore();
  }

  roundRect(x, y, w, h, r, fill, stroke, lw) {
    const ctx = this.ctx;
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
  }

  // 世界锚定气泡（参考图那种带倒计时的圆角气泡）
  bubble(wx, wy, wz, icon, text, progress) {
    const ctx = this.ctx;
    const p = this.worldToScreen(wx, wy, wz);
    const phone = UI.isPhone();
    const w = phone ? 104 : 62, h = phone ? 60 : 44;
    const x = p.x - w / 2, y = p.y - h - 16;
    const iconR = phone ? 13 : 10;
    const iconCX = x + (phone ? 24 : 17), iconCY = y + (phone ? 24 : 17);

    ctx.save();
    // 小尾巴
    ctx.beginPath();
    ctx.moveTo(p.x - 7, y + h - 1);
    ctx.lineTo(p.x, p.y - 2);
    ctx.lineTo(p.x + 7, y + h - 1);
    ctx.closePath();
    ctx.fillStyle = 'rgba(250,246,236,0.97)';
    ctx.fill();

    // 主体
    this.roundRect(x, y, w, h, 12, 'rgba(250,246,236,0.97)', 'rgba(60,40,22,0.85)', 2);

    // 图标底圆
    ctx.beginPath();
    ctx.arc(iconCX, iconCY, iconR, 0, Math.PI * 2);
    ctx.fillStyle = '#5B4B8A';
    ctx.fill();
    ctx.font = UI.font(phone ? 16 : 13, false, 'sans-serif');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.fillText(icon, iconCX, iconCY + 1);

    // 文字
    const textX = x + (phone ? 52 : 40);
    const maxTW = w - (phone ? 64 : 46);
    UI.fit(ctx, text, maxTW, phone ? 17 : 15, true, 'sans-serif');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#33261A';
    ctx.fillText(text, textX, y + (phone ? 24 : 18));

    // 进度
    if (progress != null) {
      const bw = w - (phone ? 20 : 16);
      ctx.fillStyle = 'rgba(80,60,40,0.22)';
      ctx.fillRect(x + (phone ? 10 : 8), y + (phone ? 44 : 31), bw, phone ? 7 : 5);
      ctx.fillStyle = '#7B63C9';
      ctx.fillRect(x + (phone ? 10 : 8), y + (phone ? 44 : 31), bw * clamp(progress, 0, 1), phone ? 7 : 5);
    }
    ctx.restore();
  }

  // ---- 兼容旧接口 ----
  drawShadow(wx, wy, size) {
    this.shadow(wx, wy, size * 0.55, size * 0.55, 0.45);
  }
  drawHealthBar(wx, wy, wz, cur, max, width) {
    this.healthBar(wx, wy, wz, cur, max, width);
  }
  drawLabel(wx, wy, wz, text, color, size) {
    this.label(wx, wy, wz, text, color, size);
  }
}

module.exports = { IsometricRenderer, TILE_W, TILE_H, Z_UNIT, PALETTE };
