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
const { TILE_W, TILE_H, Z_UNIT, PALETTE, SKY_KEYS, clamp } = require('./rendererConsts.js');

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

require('./rendererGeometry.js').install(IsometricRenderer);
require('./rendererFx.js').install(IsometricRenderer);
require('./rendererProps.js').install(IsometricRenderer);
require('./rendererUi.js').install(IsometricRenderer);

module.exports = { IsometricRenderer, TILE_W, TILE_H, Z_UNIT, PALETTE };
