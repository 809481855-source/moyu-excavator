// ============================================================
// 精灵图渲染管线
// ------------------------------------------------------------
// 用途：把 AI 建模工具（Meshy / Tripo / 混元3D 等）产出的
//       .glb，用 tools/blender_sprites.py 按游戏的等距视角烘成
//       8 方向 × N 帧的 PNG 图集，运行时用 drawImage 播放。
//
// 图集布局（与 Blender 脚本输出一致）：
//   dirRows : 每行一个朝向，行 0 = rotation 0（朝 +X），每列一帧
//   dirCols : 每列一个朝向，列 0 = rotation 0，每行一帧
//   single  : 单朝向（始终面向镜头），每列一帧
//
// 图片加载失败时 draw() 返回 false，实体自动回退到原有矢量绘制。
// ============================================================
const { TILE_W } = require('./renderer.js');

// 内联图集（node tools/inline_sprites.js 生成）：
// 运行环境读不到 assets 目录时（单文件预览、被裁剪的小游戏包），
// 直接用 base64 dataURI 显示，避免整片资源“丢失”。
let INLINE = null;
try { INLINE = require('../../assets/sprites/inline.js'); } catch (e) { INLINE = null; }

const TWO_PI = Math.PI * 2;

function createImage() {
  try {
    if (typeof tt !== 'undefined' && tt.createImage) return tt.createImage();
    if (typeof wx !== 'undefined' && wx.createImage) return wx.createImage();
    if (typeof Image !== 'undefined') return new Image();
  } catch (e) {}
  return null;
}

function createCanvas2(w, h) {
  try {
    let c = null;
    if (typeof tt !== 'undefined' && tt.createCanvas) c = tt.createCanvas();
    else if (typeof wx !== 'undefined' && wx.createCanvas) c = wx.createCanvas();
    else if (typeof document !== 'undefined' && document.createElement) c = document.createElement('canvas');
    else if (typeof OffscreenCanvas !== 'undefined') c = new OffscreenCanvas(w, h);
    if (c) { c.width = w; c.height = h; }
    return c;
  } catch (e) { return null; }
}

function clamp01(v) { return v < 0 ? 0 : (v > 0.999 ? 0.999 : v); }

// 扫描图集里「角色实际占用的像素范围」（归一化到单元格 0..1）。
// 烘焙出来的图集往往格子很大、角色很小，直接整格缩放会让实体变成看不见的小点，
// 这里按真实素包围盒绘制，保证大小和锚点都正确。
function scanArtBounds(state, clip) {
  const frames = state.frames || 1;
  const dirs = clip.dirs || 1;
  const cols = clip.layout === 'dirCols' ? dirs : frames;
  const rows = clip.layout === 'dirCols' ? frames : dirs;
  const cellW = state.imgW / cols, cellH = state.imgH / rows;
  if (!(cellW > 4) || !(cellH > 4)) return;
  const S = 64;
  const cv = createCanvas2(S, S);
  if (!cv || !cv.getContext) return;
  const c2 = cv.getContext('2d');
  let best = null;
  const tries = Math.min(8, cols * rows);
  for (let i = 0; i < tries; i++) {
    const cx = i % cols, cy = Math.floor(i / cols);
    c2.clearRect(0, 0, S, S);
    try {
      c2.drawImage(state.img, cx * cellW, cy * cellH, cellW, cellH, 0, 0, S, S);
    } catch (e) { return; }
    let data;
    try { data = c2.getImageData(0, 0, S, S).data; } catch (e) { return; }
    let x0 = S, y0 = S, x1 = -1, y1 = -1;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        if (data[(y * S + x) * 4 + 3] > 16) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) continue;
    if (!best) best = { x0: x0, y0: y0, x1: x1, y1: y1 };
    else {
      if (x0 < best.x0) best.x0 = x0;
      if (y0 < best.y0) best.y0 = y0;
      if (x1 > best.x1) best.x1 = x1;
      if (y1 > best.y1) best.y1 = y1;
    }
  }
  if (!best) return;
  state.bbox = {
    nx: best.x0 / S,
    ny: best.y0 / S,
    nw: Math.max(0.05, (best.x1 - best.x0 + 1) / S),
    nh: Math.max(0.05, (best.y1 - best.y0 + 1) / S)
  };
}

class SpriteLibrary {
  constructor() {
    this.clips = {};
    this.started = false;
    this.debug = false;
    this.loaded = 0;
    this.failed = 0;
    // 调试开关：?nosprite=1 强制使用矢量绘制（用于对比素材是否正常）
    // 调试开关：默认走矢量绘制（素材稳定、尺寸可控）
    //   ?sprite=1 启用烘焙图集；?nosprite=1 强制矢量
    this.disabled = true;
    try {
      if (typeof location !== 'undefined') {
        if (/[?&]sprite=1/.test(location.search)) this.disabled = false;
        if (/[?&]nosprite=1/.test(location.search)) this.disabled = true;
        if (/[?&]debug=1/.test(location.search)) this.debug = true;
      }
    } catch (e) {}
  }

  // manifest: { clips: { key: { dirs, layout, worldWidth, anchor,
  //            dirOffset, mirror, shadow, eager, states: { name: {src, frames, fps} } } } }
  preload(manifest) {
    if (this.started || !manifest || !manifest.clips) return;
    this.started = true;

    for (const key in manifest.clips) {
      const def = manifest.clips[key];
      const clip = {
        key: key,
        dirs: def.dirs || 1,
        layout: def.layout || 'dirRows',
        worldWidth: def.worldWidth || 1,
        anchor: def.anchor || [0.5, 0.85],
        anchors: def.anchors || null,
        dirOffset: def.dirOffset || 0,
        mirror: !!def.mirror,
        shadow: def.shadow,
        started: false,
        states: {}
      };

      for (const name in def.states) {
        const sd = def.states[name];
        clip.states[name] = {
          src: sd.src,
          frames: Math.max(1, sd.frames || 1),
          fps: sd.fps || 0,
          img: null,
          imgW: 0,
          imgH: 0,
          ready: false
        };
      }

      this.clips[key] = clip;
      // 矢量绘制模式下不请求任何图集资源，避免发布包缺少 assets/sprites 时产生 404
      if (def.eager && !this.disabled) this._startLoad(clip);
    }
  }

  // 首次用到某个图集时才创建 Image，避免一次性占用大量纹理内存
  _startLoad(clip) {
    if (clip.started) return;
    clip.started = true;
    const self = this;
    for (const name in clip.states) {
      const state = clip.states[name];
      const img = createImage();
      if (!img) continue;
      img.onload = function () {
        state.imgW = img.width;
        state.imgH = img.height;
        state.ready = !!(img.width && img.height);
        if (state.ready) {
          self.loaded++;
          scanArtBounds(state, clip);
        } else self.failed++;
        if (!state.ready && self.debug) console.warn('[sprites] 空图集: ' + state.src);
      };
      img.onerror = function () {
        // 内联 base64 与相对路径互为备份：任一方式失败就换另一种
        const inline = INLINE && INLINE[state.src];
        if (!img._retried) {
          img._retried = true;
          if (img.src !== inline && inline) { img.src = inline; return; }
          if (img.src !== state.src) { img.src = state.src; return; }
        }
        state.ready = false;
        self.failed++;
        if (self.debug) console.warn('[sprites] 加载失败: ' + state.src);
      };
      // 优先用内联 base64（不依赖 assets 目录），失败再退回相对路径
      state.img = img;
      img.src = (INLINE && INLINE[state.src]) ? INLINE[state.src] : state.src;
    }
  }

  has(key) {
    const clip = this.clips[key];
    if (!clip) return false;
    for (const name in clip.states) {
      if (clip.states[name].ready) return true;
    }
    return false;
  }

  // opts: { state, rotation, time, frame, progress, scale, alpha, flash }
  // 返回 true 表示已用精灵图绘制；false 表示无可用素材，调用方走矢量后备
  draw(r, key, wx, wy, wz, opts) {
    opts = opts || {};
    if (this.disabled) return false;
    const clip = this.clips[key];
    if (!clip) return false;
    if (!clip.started) { this._startLoad(clip); return false; }

    const st = clip.states[opts.state] || clip.states.idle ||
      clip.states[Object.keys(clip.states)[0]];
    if (!st || !st.ready || !st.imgW || !st.imgH) return false;

    const layout = clip.layout;
    const dirs = clip.dirs;
    const frames = st.frames;
    let cols, rows;
    if (layout === 'single') { cols = frames; rows = 1; }
    else if (layout === 'dirCols') { cols = dirs; rows = frames; }
    else { cols = frames; rows = dirs; }

    const cellW = st.imgW / cols;
    const cellH = st.imgH / rows;
    if (!cellW || !cellH) return false;

    // ---------- 方向 ----------
    let dir = 0;
    if (layout !== 'single' && dirs > 1) {
      const step = TWO_PI / dirs;
      dir = Math.round(((opts.rotation || 0) + clip.dirOffset) / step);
      dir = ((dir % dirs) + dirs) % dirs;
    }

    // ---------- 帧 ----------
    let frame;
    if (opts.frame != null) frame = opts.frame | 0;
    else if (opts.progress != null) frame = Math.floor(clamp01(opts.progress) * frames);
    else if (st.fps > 0) frame = Math.floor((opts.time || 0) * st.fps);
    else frame = 0;
    frame = ((frame % frames) + frames) % frames;

    let sx, sy;
    if (layout === 'single') { sx = frame * cellW; sy = 0; }
    else if (layout === 'dirCols') { sx = dir * cellW; sy = frame * cellH; }
    else { sx = frame * cellW; sy = dir * cellH; }

    // ---------- 屏幕尺寸（按素材真实像素包围盒缩放，避免整格空白把实体缩成小点） ----------
    const p = r.worldToScreen(wx, wy, wz || 0);
    const zoom = (r.camZoom == null ? 1 : r.camZoom) * (opts.scale || 1);
    const bb = st.bbox;
    let srcX = sx, srcY = sy, srcW = cellW, srcH = cellH;
    if (bb && bb.nw > 0.02 && bb.nh > 0.02) {
      srcX = sx + bb.nx * cellW;
      srcY = sy + bb.ny * cellH;
      srcW = bb.nw * cellW;
      srcH = bb.nh * cellH;
    }
    const drawW = clip.worldWidth * (TILE_W / 2) * zoom;
    const drawH = drawW * (srcH / srcW);
    let an = (clip.anchors && clip.anchors[dir]) ? clip.anchors[dir] : clip.anchor;
    if (!an || an[0] < -0.05 || an[0] > 1.05 || an[1] < -0.05 || an[1] > 1.05) an = clip.anchor;
    if (!an) an = [0.5, 0.85];
    const ax = an[0], ay = an[1];
    const dx = p.x - drawW * ax;
    const dy = p.y - drawH * ay;

    // ---------- 投影 ----------
    if (clip.shadow !== false) {
      const sh = clip.shadow || {};
      const base = clip.worldWidth * (opts.scale || 1);
      r.shadow(wx, wy,
        sh.rx == null ? base * 0.42 : sh.rx,
        sh.ry == null ? base * 0.26 : sh.ry,
        sh.strength == null ? 0.45 : sh.strength,
        sh.offset == null ? 1 : sh.offset);
    }

    // ---------- 绘制 ----------
    const ctx = r.ctx;
    let flip = false;
    if (layout === 'single' && clip.mirror !== false) {
      flip = (Math.cos(opts.rotation || 0) - Math.sin(opts.rotation || 0)) < 0;
    }

    ctx.save();
    if (opts.alpha != null) ctx.globalAlpha = opts.alpha;
    if (this.debug && !this._logged) {
      this._logged = true;
      let opaque = -1;
      try {
        const cv = r.createCanvas ? r.createCanvas(128, 128) : null;
        if (cv && cv.getContext) {
          const c2 = cv.getContext('2d');
          c2.clearRect(0, 0, 128, 128);
          c2.drawImage(st.img, sx, sy, cellW, cellH, 0, 0, 128, 128);
          const dd = c2.getImageData(0, 0, 128, 128).data;
          opaque = 0;
          for (let i = 3; i < dd.length; i += 4) if (dd[i] > 12) opaque++;
        }
      } catch (e) { opaque = -2; }
      console.log('[sprite] ' + key + ' st=' + opts.state +
        ' img=' + st.imgW + 'x' + st.imgH + ' cell=' + cellW + 'x' + cellH +
        ' src=' + sx + ',' + sy + ' dest=' + dx.toFixed(0) + ',' + dy.toFixed(0) +
        ' size=' + drawW.toFixed(0) + 'x' + drawH.toFixed(0) +
        ' p=' + p.x.toFixed(0) + ',' + p.y.toFixed(0) +
        ' a=' + ctx.globalAlpha + ' opaque=' + opaque);
    }
    if (flip) {
      ctx.translate(p.x, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(st.img, srcX, srcY, srcW, srcH,
        dx - p.x, dy, drawW, drawH);
    } else {
      ctx.drawImage(st.img, srcX, srcY, srcW, srcH, dx, dy, drawW, drawH);
    }
    ctx.restore();

    // ---------- 受击闪红 ----------
    if (opts.flash > 0) {
      const fx = p.x;
      const fy = p.y - drawH * 0.45;
      const R = drawW * 0.55;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, R);
      g.addColorStop(0, 'rgba(255,120,90,' + (0.5 * opts.flash) + ')');
      g.addColorStop(1, 'rgba(255,80,60,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(fx, fy, R, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
    }

    return true;
  }
}

const Sprites = new SpriteLibrary();

module.exports = { Sprites };
