// 地形渲染：地表 / 贴花 / 水域 / 大气层 / 天气与夜灯
// 由主文件按功能块拆出：方法原样迁移，install() 挂到原型上，行为不变
const { UI } = require('../ui/uiTheme.js');
const { CONFIG } = require('../engine/config.js');
const { NPC } = require('../entities/npc.js');
const { PALETTE, TILE_W, TILE_H } = require('../engine/renderer.js');
const { BOXY_BUILDINGS } = require('./worldConsts.js');

class WorldRender {
  // 一片水域/泥地合并成单条路径：一次填充 + 只描外轮廓，彻底消除逐格菱形拼接
  drawLiquid(ctx, r, pts, kind) {
    if (!pts.length) return;
    const HW = TILE_W / 2 * r.camZoom;
    const HH = TILE_H / 2 * r.camZoom;
    const t = r.time != null ? r.time : Date.now() * 0.001;
    const isKind = (tx, ty) => {
      const row = this.tiles[ty];
      const tl = row && row[tx];
      // 地图外就是海：海岸线只画在沙滩一侧，不会在岛外用一条直线把海切开
      if (!tl) return kind === 'sea';
      return tl.type === kind;
    };

    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (let i = 0; i < pts.length; i += 4) {
      const x = pts[i], y = pts[i + 1];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }

    ctx.save();
    // 水面配色：海水更蓝、湖水偏青、泥地土黄
    const LIQ = {
      sea: {
        g: ['#6FC4EC', '#2F8CC8', '#1B6099'],
        glow: 'rgba(240,252,255,0.22)',
        wave: 'rgba(255,255,255,0.24)',
        edge: 'rgba(14,58,98,0.42)',
        foam: 'rgba(255,255,255,0.78)',
        waveStep: 27,
        waveAmp: 7
      },
      water: {
        g: ['#7FB6C8', '#5C9BB2', '#3E7A93'],
        glow: 'rgba(226,246,252,0.20)',
        wave: 'rgba(240,252,255,0.18)',
        edge: 'rgba(32,70,88,0.40)',
        foam: 'rgba(232,248,252,0.45)',
        waveStep: 30,
        waveAmp: 6
      },
      mud: {
        g: ['#9A7B57', '#8A6C4A', '#7C6142'],
        glow: 'rgba(226,200,160,0.12)',
        wave: 'rgba(60,44,28,0.16)',
        edge: 'rgba(70,52,32,0.30)',
        foam: null,
        waveStep: 0,
        waveAmp: 0
      }
    };
    const LI = LIQ[kind] || LIQ.water;
    // 1) 合并填充
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += 4) {
      const x = pts[i], y = pts[i + 1];
      ctx.moveTo(x, y - HH - 2.5);
      ctx.lineTo(x + HW + 2.5, y);
      ctx.lineTo(x, y + HH + 2.5);
      ctx.lineTo(x - HW - 2.5, y);
      ctx.closePath();
    }
    if (kind !== 'mud') {
      if (kind === 'sea') {
        // 近岸海水：与底层海洋用同一套屏幕渐变 + 同一套涌浪，海岸以内也不会有色块接缝
        const g = ctx.createLinearGradient(0, 0, 0, r.height);
        g.addColorStop(0, '#63BCE6');
        g.addColorStop(0.42, '#2F8CC8');
        g.addColorStop(1, '#1A5F9C');
        ctx.fillStyle = g;
        ctx.fill();
        ctx.save();
        ctx.clip();
        this.paintSeaWaves(ctx, r, r.width, r.height);
        // 近岸浅水：沿海岸线一圈更亮的青蓝色，沙滩入海更自然
        for (let i = 0; i < pts.length; i += 4) {
          const x = pts[i], y = pts[i + 1], tx = pts[i + 2], ty = pts[i + 3];
          if (!isKind(tx + 1, ty)) { ctx.moveTo(x, y + HH); ctx.lineTo(x + HW, y); }
          if (!isKind(tx - 1, ty)) { ctx.moveTo(x, y - HH); ctx.lineTo(x - HW, y); }
          if (!isKind(tx, ty + 1)) { ctx.moveTo(x - HW, y); ctx.lineTo(x, y + HH); }
          if (!isKind(tx, ty - 1)) { ctx.moveTo(x + HW, y); ctx.lineTo(x, y - HH); }
        }
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(128,222,242,0.34)';
        ctx.lineWidth = 13 * r.camZoom;
        ctx.stroke();
        ctx.restore();
      } else {
      const g = ctx.createLinearGradient(0, minY - HH, 0, maxY + HH);
      g.addColorStop(0, LI.g[0]);
      g.addColorStop(0.4, LI.g[1]);
      g.addColorStop(1, LI.g[2]);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.save();
      ctx.clip();
      // 大尺度水面反光（屏幕空间，避免格子感）
      const sg = ctx.createRadialGradient(minX, (minY + maxY) / 2, 10,
        minX, (minY + maxY) / 2, Math.max(140, (maxX - minX) * 0.9));
      sg.addColorStop(0, LI.glow);
      sg.addColorStop(1, 'rgba(226,246,252,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(minX - 20, minY - 20, maxX - minX + 40, maxY - minY + 40);
      // 波纹
      ctx.lineCap = 'round';
      ctx.strokeStyle = LI.wave;
      ctx.lineWidth = 2 * r.camZoom;
      for (let y = minY - HH; y < maxY + HH; y += LI.waveStep) {
        const ph = Math.sin(t * 1.4 + y * 0.06) * LI.waveAmp;
        ctx.beginPath();
        ctx.moveTo(minX - HW, y + ph);
        ctx.quadraticCurveTo((minX + maxX) / 2, y + ph + 7, maxX + HW, y + ph);
        ctx.stroke();
      }
      ctx.restore();
      }
    } else {
      const g = ctx.createLinearGradient(0, minY - HH, 0, maxY + HH);
      g.addColorStop(0, LI.g[0]);
      g.addColorStop(1, LI.g[2]);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = 'rgba(58,42,26,0.30)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < pts.length; i += 4) {
        const x = pts[i], y = pts[i + 1], tx = pts[i + 2], ty = pts[i + 3];
        const hs = ((tx * 73856093) ^ (ty * 19349663)) >>> 0;
        const a0 = (hs % 31) - 15;
        for (let k = 0; k < 2; k++) {
          ctx.beginPath();
          ctx.moveTo(x + a0 + k * 7, y - HH * 0.42 + k * 4);
          ctx.lineTo(x + a0 + 6 + k * 7, y);
          ctx.lineTo(x + a0 + 3 + k * 7, y + HH * 0.42);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 2) 岸边只描外轮廓边（邻格不是同类才画），避免内部出现网格线
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += 4) {
      const x = pts[i], y = pts[i + 1], tx = pts[i + 2], ty = pts[i + 3];
      if (!isKind(tx + 1, ty)) { ctx.moveTo(x, y + HH); ctx.lineTo(x + HW, y); }
      if (!isKind(tx - 1, ty)) { ctx.moveTo(x, y - HH); ctx.lineTo(x - HW, y); }
      if (!isKind(tx, ty + 1)) { ctx.moveTo(x - HW, y); ctx.lineTo(x, y + HH); }
      if (!isKind(tx, ty - 1)) { ctx.moveTo(x + HW, y); ctx.lineTo(x, y - HH); }
    }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (kind !== 'mud') {
      // 深海：白浪花边更亮，读起来是海与沙滩的交界
      ctx.strokeStyle = LI.edge;
      ctx.lineWidth = (kind === 'sea' ? 3.6 : 3.2) * r.camZoom;
      ctx.stroke();
      ctx.strokeStyle = LI.foam;
      ctx.lineWidth = (kind === 'sea' ? 1.8 : 1.4) * r.camZoom;
      ctx.stroke();
    } else {
      ctx.strokeStyle = LI.edge;
      ctx.lineWidth = 2.2 * r.camZoom;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 地面贴花小图（一次性烘焙，之后每处只需一次 drawImage）
  decalSprite(kind, r) {
    this._decal = this._decal || {};
    const cached = this._decal[kind];
    if (cached) return cached.none ? null : cached;
    const R = 2;  // 2x 烘焙，缩放后依然清晰
    const defs = {
      stone: [14, 10], grass: [20, 16], crack: [24, 12],
      tire: [34, 12], rubble: [28, 18], oil: [28, 16]
    };
    const d = defs[kind] || defs.stone;
    const cv = r && r.createCanvas ? r.createCanvas(d[0] * R, d[1] * R) : null;
    if (!cv || !cv.getContext) { this._decal[kind] = { none: true }; return null; }
    const c = cv.getContext('2d');
    if (c.setTransform) c.setTransform(R, 0, 0, R, 0, 0);
    const TAU = Math.PI * 2;
    const cx = d[0] / 2, cy = d[1] / 2;
    if (kind === 'stone') {
      c.beginPath(); c.ellipse(cx, cy, 3.2, 2.2, 0, 0, TAU);
      c.fillStyle = '#A7906F'; c.fill();
      c.strokeStyle = 'rgba(80,62,42,0.55)'; c.lineWidth = 0.8; c.stroke();
      c.beginPath(); c.ellipse(cx - 0.8, cy - 0.8, 1.3, 0.9, 0, 0, TAU);
      c.fillStyle = 'rgba(240,225,200,0.55)'; c.fill();
    } else if (kind === 'grass') {
      c.strokeStyle = '#A98A5E'; c.lineWidth = 1.3; c.lineCap = 'round';
      for (let k = -1; k <= 1; k++) {
        c.beginPath(); c.moveTo(cx, cy + 5);
        c.quadraticCurveTo(cx + k * 3, cy + 1, cx + k * 5, cy - 2);
        c.stroke();
      }
    } else if (kind === 'crack') {
      c.strokeStyle = 'rgba(120,90,60,0.42)'; c.lineWidth = 1.1;
      c.beginPath(); c.moveTo(cx - 7, cy - 2); c.lineTo(cx - 2, cy + 1);
      c.lineTo(cx + 2, cy - 1); c.lineTo(cx + 8, cy + 2); c.stroke();
    } else if (kind === 'tire') {
      c.strokeStyle = 'rgba(120,92,62,0.22)'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(2, cy - 2); c.lineTo(d[0] - 2, cy + 2); c.stroke();
    } else if (kind === 'rubble') {
      for (let k = 0; k < 4; k++) {
        c.fillStyle = k % 2 ? '#9E8968' : '#B49C7A';
        c.beginPath();
        c.ellipse(cx + ((k * 7) % 11) - 5, cy + ((k * 5) % 7) - 3,
          1.8 + (k % 2) * 0.8, 1.2 + (k % 2) * 0.5, k, 0, TAU);
        c.fill();
      }
    } else if (kind === 'oil') {
      c.fillStyle = 'rgba(52,42,30,0.16)';
      c.beginPath(); c.ellipse(cx, cy, 9, 4.2, 0.35, 0, TAU); c.fill();
    }
    const out = { w: d[0], h: d[1], cv: cv };
    this._decal[kind] = out;
    return out;
  }

  // 埋藏资源的柔光（代替每格创建径向渐变）
  buriedGlowSprite(r) {
    if (this._buriedGlow !== undefined) return this._buriedGlow;
    const S = 64;
    const cv = r && r.createCanvas ? r.createCanvas(S, S) : null;
    if (!cv || !cv.getContext) { this._buriedGlow = null; return null; }
    const c = cv.getContext('2d');
    const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,220,120,0.85)');
    g.addColorStop(0.45, 'rgba(255,220,120,0.28)');
    g.addColorStop(1, 'rgba(255,220,120,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, S, S);
    this._buriedGlow = cv;
    return cv;
  }

  // 地面大气层内容（烘焙到离屏贴图，或环境不支持时直接画）
  paintGroundAtmo(ctx, renderer, W, H) {
    const nk = renderer.nightK || 0;
    // 远景海雾（顶部渐隐，制造纵深）——海岛用清爽的蓝白雾，不再是沙尘霾
    if (nk < 0.98) {
      const haze = ctx.createLinearGradient(0, 0, 0, H * 0.42);
      haze.addColorStop(0, 'rgba(206,236,250,' + (0.16 * (1 - nk)) + ')');
      haze.addColorStop(1, 'rgba(206,236,250,0)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, W, H * 0.42);
    }
    if (nk > 0.02) {
      const night = ctx.createLinearGradient(0, 0, 0, H * 0.5);
      night.addColorStop(0, 'rgba(18,26,52,' + (0.4 * nk) + ')');
      night.addColorStop(1, 'rgba(18,26,52,0)');
      ctx.fillStyle = night;
      ctx.fillRect(0, 0, W, H * 0.5);
    }
    // 大范围地面光影（统一色调，压制格子感）
    const sp = renderer.celestialPos ? renderer.celestialPos() : { x: W * 0.18, y: H * 0.1 };
    const sunX = sp.x, sunY = sp.y;
    const sunG = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, Math.max(W, H) * 0.95);
    const sunPow = 0.18 * (1 - nk);
    sunG.addColorStop(0, 'rgba(255,238,200,' + sunPow + ')');
    sunG.addColorStop(0.45, 'rgba(255,228,182,' + sunPow * 0.35 + ')');
    sunG.addColorStop(1, 'rgba(86,118,146,' + (0.045 * (1 - nk) + 0.16 * nk) + ')');
    ctx.fillStyle = sunG;
    ctx.fillRect(0, 0, W, H);
  }

  // 渲染世界 v4 — 大尺度沙地明暗 + 贴花细节
  render(renderer) {
    const ctx = renderer.ctx;
    const zoom = renderer.camZoom;
    const HW = TILE_W / 2 * zoom;
    const HH = TILE_H / 2 * zoom;

    // 相机中心反算到世界坐标：camX/camY 是屏幕像素单位（未乘缩放）
    // 修正前直接拿 camX/HW 当世界坐标，镜头离开营地后整片地形会被错误裁剪
    const camU = renderer.camY / (TILE_H / 2);
    const camV = renderer.camX / (TILE_W / 2);
    const camWorldX = (camU + camV) / 2;
    const camWorldY = (camU - camV) / 2;
    // 视口在世界坐标下的最大跨度（x、y 两个方向都要覆盖屏幕四角）
    const viewSpan = Math.ceil(renderer.width / (2 * HW) + renderer.height / (2 * HH)) + 2;
    const viewRangeX = viewSpan;
    const viewRangeY = viewSpan;
    const halfW = this.width / 2;
    const halfH = this.height / 2;

    const W = renderer.width, H = renderer.height;
    const t = Date.now() * 0.001;

    // 地面色彩梯度缓存（避免每格重复做颜色解析与字符串拼接）
    if (!this._ramp) {
      this._ramp = { sand: [], water: [], mud: [], dug: [] };
      for (let i = 0; i < 48; i++) {
        const k = i / 47;
        this._ramp.sand.push(renderer.mix('#E5BB86', '#C99B6A', k * 0.5));
        this._ramp.water.push(renderer.mix(PALETTE.water, '#8AD2E8', k * 0.4));
        this._ramp.mud.push(renderer.mix(PALETTE.mud, '#A07C56', k * 0.45));
        this._ramp.dug.push(renderer.mix(PALETTE.dug, '#B08A63', k * 0.4));
      }
    }
    const ramp = this._ramp;
    const rampPick = (arr, v) => arr[Math.max(0, Math.min(47, Math.round(v * 47)))];

    // ============ 海洋底层（整屏先铺满海水，岛外的部分就是蓝色大海） ============
    const sea = ctx.createLinearGradient(0, 0, 0, H);
    sea.addColorStop(0, '#63BCE6');
    sea.addColorStop(0.42, '#2F8CC8');
    sea.addColorStop(1, '#1A5F9C');
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, W, H);

    // 海面涌浪：世界锁定，随镜头平移，不会像贴图一样黏在屏幕上
    this.paintSeaWaves(ctx, renderer, W, H);

    // 阳光在海面上的反光（夜间会被后处理压暗，不会刺眼）
    {
      const sp0 = renderer.celestialPos ? renderer.celestialPos() : { x: W * 0.5, y: H * 0.2 };
      const gl = ctx.createRadialGradient(sp0.x, sp0.y, 0, sp0.x, sp0.y, Math.max(W, H) * 0.72);
      gl.addColorStop(0, 'rgba(255,250,226,' + (0.20 * (1 - (renderer.nightK || 0))) + ')');
      gl.addColorStop(0.5, 'rgba(226,246,255,0.06)');
      gl.addColorStop(1, 'rgba(226,246,255,0)');
      ctx.fillStyle = gl;
      ctx.fillRect(0, 0, W, H);
    }

    // 海面上的白云：岛外的海面才有，岛内会被地面盖住（陆地上只留云影，避免像雾）
    {
      const cl = this.cloudSprite(renderer, false);
      const cd = this.cloudSprite(renderer, true);
      if (cl && cd) {
        const startLum = Math.max(0, 1 - (renderer.nightK || 0) * 1.45);
        const windNow = renderer.wind == null ? 0.2 : renderer.wind;
        this.drawClouds(ctx, W, H, t, windNow, startLum, 0.62, 0, cl, cd);
      }
    }

    // ============ 岛内地面：裁剪到地图方形内，沙地基底 / 沙丘 / 风纹 ============
    const c0 = renderer.worldToScreen(-halfW, -halfH, 0);
    const c1 = renderer.worldToScreen(halfW, -halfH, 0);
    const c2 = renderer.worldToScreen(halfW, halfH, 0);
    const c3 = renderer.worldToScreen(-halfW, halfH, 0);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(c0.x, c0.y);
    ctx.lineTo(c1.x, c1.y);
    ctx.lineTo(c2.x, c2.y);
    ctx.lineTo(c3.x, c3.y);
    ctx.closePath();
    ctx.clip();

    // ============ 连续沙地底层（整片铺满，彻底消除逐格拼接） ============
    const base = ctx.createLinearGradient(0, 0, 0, H);
    base.addColorStop(0, '#F2D5AC');
    base.addColorStop(0.45, '#E8C496');
    base.addColorStop(1, '#D9AE7E');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, W, H);

    // 大尺度沙丘明暗：世界锚点 + 柔和径向渐变，边界不可见
    if (!this._duneSpots) {
      this._duneSpots = [];
      let seed = 1337;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let i = 0; i < 16; i++) {
        this._duneSpots.push({
          x: (rnd() - 0.5) * this.width * 0.92,
          y: (rnd() - 0.5) * this.height * 0.92,
          r: (4.5 + rnd() * 9) * this.scale,
          light: rnd() > 0.45 ? 1 : -1,
          a: 0.07 + rnd() * 0.07
        });
      }
    }
    for (const d of this._duneSpots) {
      const p = renderer.worldToScreen(d.x, d.y, 0);
      const R = d.r * HW;
      if (p.x < -R || p.x > W + R || p.y < -R * 0.7 || p.y > H + R * 0.7) continue;
      const col = d.light > 0 ? '255,238,204' : '112,80,48';
      const g = ctx.createRadialGradient(p.x, p.y, R * 0.08, p.x, p.y, R);
      g.addColorStop(0, 'rgba(' + col + ',' + d.a + ')');
      g.addColorStop(0.55, 'rgba(' + col + ',' + (d.a * 0.5) + ')');
      g.addColorStop(1, 'rgba(' + col + ',0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, R, R * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 细颗粒沙纹（世界锁定、无缝平铺，避免纯色塑料感）
    const sandPat = (renderer.quality >= 0.7 && renderer.sandPattern) ? renderer.sandPattern() : null;
    if (sandPat) {
      const S = 256;
      const ox = ((-renderer.camX * zoom + W / 2) % S + S) % S;
      const oy = ((-renderer.camY * zoom + H / 2) % S + S) % S;
      ctx.save();
      ctx.globalAlpha = 0.18;
      ctx.translate(ox - S, oy - S);
      ctx.fillStyle = sandPat;
      ctx.fillRect(0, 0, W + S * 2, H + S * 2);
      ctx.restore();
    }

    // 风蚀沙纹：世界空间成组平行曲线，比贴图循环更自然（沙地的主要"真实感"来源）
    {
      const windAng = 0.52;
      const dX = Math.cos(windAng), dY = Math.sin(windAng);
      const pX = -dY, pY = dX;
      const span = 19;
      const lines = renderer.quality >= 0.75 ? 15 : 8;
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = -lines; i <= lines; i++) {
        const off = i * 1.15;
        const bwx = camWorldX + pX * off, bwy = camWorldY + pY * off;
        let prevX = 0, prevY = 0;
        ctx.beginPath();
        for (let k = 0; k <= 4; k++) {
          const u = (k / 4 - 0.5) * span * 2;
          const wob = Math.sin((u + off * 1.7) * 0.55 + i * 0.7) * 0.16;
          const wx2 = bwx + dX * u + pX * wob;
          const wy2 = bwy + dY * u + pY * wob;
          const sp = renderer.worldToScreen(wx2, wy2, 0);
          if (k === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.quadraticCurveTo(prevX, prevY, (prevX + sp.x) / 2, (prevY + sp.y) / 2);
          prevX = sp.x; prevY = sp.y;
        }
        ctx.strokeStyle = 'rgba(255,246,222,0.16)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(150,112,72,0.10)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      ctx.restore();
    }
    // 岛内地面裁剪结束（岛外始终是海）
    ctx.restore();

    const x0 = Math.max(-halfW, Math.floor(camWorldX - viewRangeX));
    const x1 = Math.min(halfW, Math.floor(camWorldX + viewRangeX));
    const y0 = Math.max(-halfH, Math.floor(camWorldY - viewRangeY));
    const y1 = Math.min(halfH, Math.floor(camWorldY + viewRangeY));

    // 各类地表先收集，循环结束后按类型整片合并绘制（消除逐格菱形色块）
    const seaPts = [];
    const beachPts = [];
    const wetBeachPts = [];
    const waterPts = [];
    const mudPts = [];
    const grassPts = [];
    const fieldPts = [];
    const asphaltPts = [];
    const concretePts = [];
    const gravelPts = [];
    const dirtPts = [];

    // 屏幕偏移（供逐行解析裁剪与递推使用）
    const camOffX = renderer.camX * zoom - W / 2;
    const camOffY = renderer.camY * zoom - H / 2;
    // 画质：低配时降低地面贴花密度
    const q = renderer.quality == null ? 1 : renderer.quality;
    const decalStride = q >= 0.85 ? 1 : (q >= 0.7 ? 2 : 3);
    const buriedGlow = this.buriedGlowSprite(renderer);

    for (let ty = y0; ty < y1; ty++) {
      const row = this.tiles[ty];
      if (!row) continue;
      // 按行解析求出本行真正落在视口内的瓦片区间（菱形裁剪），少遍历一半瓦片
      let lo = Math.floor((-HW * 1.5 + camOffX) / HW + ty) - 1;
      let hi = Math.ceil(((W + HW * 1.5) + camOffX) / HW + ty) + 1;
      const lo2 = Math.floor((-HH * 3 + camOffY) / HH - ty - 1) - 1;
      const hi2 = Math.ceil((H + HH * 3 + camOffY) / HH - ty - 1) + 1;
      if (lo2 > lo) lo = lo2;
      if (hi2 < hi) hi = hi2;
      if (lo < x0) lo = x0;
      if (hi > x1) hi = x1;
      if (hi <= lo) continue;
      // 屏幕坐标按行递推，避免逐格重复乘法
      let sx = (lo - ty) * HW - camOffX;
      let sy = (lo + ty + 1) * HH - camOffY;
      for (let tx = lo; tx < hi; tx++, sx += HW, sy += HH) {
        const tile = row[tx];
        if (!tile) continue;

        // 哈希（仅用于细节贴花）
        const hash = ((tx * 73856093) ^ (ty * 19349663)) >>> 0;
        const h1 = hash % 1000;

        let top;
        if (tile.type === 'sea') {
          seaPts.push(sx, sy, tx, ty);
        } else if (tile.type === 'beach') {
          beachPts.push(sx, sy, tx, ty);
          // 紧挨海水的沙滩打湿，颜色更深，海岸线更有层次
          const nb = this.tiles[ty - 1] && this.tiles[ty - 1][tx];
          const nb2 = this.tiles[ty + 1] && this.tiles[ty + 1][tx];
          const nb3 = row[tx - 1], nb4 = row[tx + 1];
          if ((nb && nb.type === 'sea') || (nb2 && nb2.type === 'sea') ||
            (nb3 && nb3.type === 'sea') || (nb4 && nb4.type === 'sea')) {
            wetBeachPts.push(sx, sy);
          }
        } else if (tile.type === 'water') {
          waterPts.push(sx, sy, tx, ty);
        } else if (tile.type === 'mud') {
          mudPts.push(sx, sy, tx, ty);
        } else if (tile.type === 'grass') {
          grassPts.push(sx, sy, tx, ty);
        } else if (tile.type === 'field') {
          fieldPts.push(sx, sy, tx, ty);
        } else if (tile.type === 'asphalt') {
          asphaltPts.push(sx, sy, tx, ty);
        } else if (tile.type === 'concrete') {
          concretePts.push(sx, sy, tx, ty);
        } else if (tile.type === 'gravel') {
          gravelPts.push(sx, sy, tx, ty);
        } else if (tile.type === 'dirt') {
          dirtPts.push(sx, sy, tx, ty);
        } else if (tile.type === 'dug') {
          const n1 = Math.sin(tx * 0.19 + ty * 0.11) * 0.5 + 0.5;
          const n2 = Math.sin((tx - ty) * 0.07 + 1.7) * 0.5 + 0.5;
          top = rampPick(ramp.dug, n1 * 0.6 + n2 * 0.4);

          // 菱形路径（略微外扩，消除接缝）
          const pad = 1.1;
          ctx.beginPath();
          ctx.moveTo(sx, sy - HH - pad);
          ctx.lineTo(sx + HW + pad, sy);
          ctx.lineTo(sx, sy + HH + pad);
          ctx.lineTo(sx - HW - pad, sy);
          ctx.closePath();
          ctx.fillStyle = top;
          ctx.fill();

          // 挖坑：内侧阴影
          ctx.save();
          ctx.clip();
          const ig = ctx.createLinearGradient(0, sy - HH, 0, sy + HH);
          ig.addColorStop(0, 'rgba(35,22,10,0.5)');
          ig.addColorStop(0.55, 'rgba(35,22,10,0)');
          ig.addColorStop(1, 'rgba(255,225,180,0.1)');
          ctx.fillStyle = ig;
          ctx.fillRect(sx - HW, sy - HH, HW * 2, HH * 2);
          ctx.restore();
        }

        // ---------- 沙地贴花（预烘焙小图，每处一次 drawImage） ----------
        if (tile.type === 'sand') {
          const dm = h1 % 97;
          if (dm < 25 && (h1 % decalStride) === 0) {
            let spr = null, ox = 0, oy = 0;
            if (dm < 7) {
              spr = this.decalSprite('stone', renderer);
              ox = (h1 % 13) - 6; oy = ((h1 % 11) - 5) * 0.5;
            } else if (dm < 13) {
              spr = this.decalSprite('grass', renderer);
              ox = (h1 % 15) - 7; oy = ((h1 % 9) - 4) - 3;
            } else if (dm < 16) {
              spr = this.decalSprite('crack', renderer);
              ox = (h1 % 17) - 8; oy = 0;
            } else if (dm < 19) {
              spr = this.decalSprite('tire', renderer);
              ox = 0; oy = 0;
            } else if (dm < 23) {
              spr = this.decalSprite('rubble', renderer);
              ox = (h1 % 19) - 9; oy = ((h1 % 13) - 6) * 0.5;
            } else {
              spr = this.decalSprite('oil', renderer);
              ox = (h1 % 17) - 8; oy = ((h1 % 11) - 5) * 0.5;
            }
            if (spr) {
              ctx.drawImage(spr.cv, sx + ox - spr.w * 0.5, sy + oy - spr.h * 0.5, spr.w, spr.h);
            }
          }
        }

        // 埋资源的闪烁标记
        if (tile.buriedResource) {
          const pulse = 0.4 + Math.sin(t * 3 + tx + ty) * 0.25;
          const R = 16 * zoom;
          if (buriedGlow) {
            ctx.globalAlpha = 0.25 + pulse * 0.6;
            ctx.drawImage(buriedGlow, sx - R, sy - R, R * 2, R * 2);
            ctx.globalAlpha = 1;
          }
          ctx.save();
          ctx.fillStyle = 'rgba(255,245,210,0.9)';
          ctx.font = UI.font((11 * zoom), true, 'sans-serif');
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('★', sx, sy);
          ctx.restore();
        }
      }
    }

    // ---------- 分区地表：沙滩 / 泥土 / 砂砾 / 农田 / 草地 / 水泥 / 柏油 ----------
    this.drawTerrainPatch(renderer, beachPts, 'beach');
    // 海滩细节：被浪打湿的沙 + 贝壳碎石点缀
    if (wetBeachPts.length) {
      ctx.beginPath();
      for (let i = 0; i < wetBeachPts.length; i += 2) {
        const x = wetBeachPts[i], y = wetBeachPts[i + 1];
        ctx.moveTo(x, y - HH - 1.2);
        ctx.lineTo(x + HW + 1.2, y);
        ctx.lineTo(x, y + HH + 1.2);
        ctx.lineTo(x - HW - 1.2, y);
        ctx.closePath();
      }
      ctx.fillStyle = 'rgba(166,138,96,0.34)';
      ctx.fill();
    }
    if (beachPts.length) {
      const pebble = this.beachPebbleSprite(renderer);
      if (pebble) {
        for (let i = 0; i < beachPts.length; i += 4) {
          const hs = ((beachPts[i + 2] * 73856093) ^ (beachPts[i + 3] * 196613)) >>> 0;
          if (hs % 100 > 22) continue;
          const x = beachPts[i] + (hs % 21) - 10;
          const y = beachPts[i + 1] + ((hs >> 3) % 11) - 5;
          const sc = 0.7 + ((hs >> 7) % 5) * 0.12;
          const w = pebble.w * sc, h = pebble.h * sc;
          ctx.drawImage(pebble.cv, x - w * 0.5, y - h * 0.5, w, h);
        }
      }
    }
    this.drawTerrainPatch(renderer, dirtPts, 'dirt');
    this.drawTerrainPatch(renderer, gravelPts, 'gravel');
    this.drawTerrainPatch(renderer, fieldPts, 'field');
    this.drawTerrainPatch(renderer, grassPts, 'grass');
    this.drawTerrainPatch(renderer, concretePts, 'concrete');
    this.drawTerrainPatch(renderer, asphaltPts, 'asphalt');

    // ---------- 海水 / 水域 / 泥地：整片合并绘制 ----------
    this.drawLiquid(ctx, renderer, seaPts, 'sea');
    this.drawLiquid(ctx, renderer, waterPts, 'water');
    this.drawLiquid(ctx, renderer, mudPts, 'mud');

    // ---------- 挖掘机履带痕迹（压在土面上，60 秒内淡出） ----------
    if (this.excavator && this.excavator.drawTrackMarks) {
      this.excavator.drawTrackMarks(renderer);
    }

    // ---------- 沙丘脊线（长弧线明暗，制造自然起伏） ----------
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < 10; i++) {
      const wx = -halfW + (((i * 0.37 + 0.08) % 1) * this.width);
      const wy = -halfH + (((i * 0.61 + 0.31) % 1) * this.height);
      const a = renderer.worldToScreen(wx, wy, 0);
      if (a.x < -180 || a.x > W + 180 || a.y < -120 || a.y > H + 120) continue;
      const m1 = renderer.worldToScreen(wx + 5, wy - 5, 0);
      const b = renderer.worldToScreen(wx + 10, wy - 10, 0);
      const c = renderer.worldToScreen(wx + 14, wy - 13, 0);
      // 迎光面
      ctx.strokeStyle = 'rgba(255,242,216,0.10)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y + 2);
      ctx.quadraticCurveTo(m1.x, m1.y + 4, b.x, b.y + 3);
      ctx.stroke();
      // 背光面（略下压）
      ctx.strokeStyle = 'rgba(140,102,64,0.13)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y + 7);
      ctx.quadraticCurveTo(c.x, c.y + 5, c.x + 26 * zoom, c.y + 6);
      ctx.stroke();
    }
    ctx.restore();

    // ---------- 风蚀沙纹（长条低对比度细纹，打破格子感） ----------
    ctx.save();
    ctx.strokeStyle = 'rgba(255,240,214,0.10)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      const hh = ((i * 2654435761) >>> 0) % 1000;
      const wx = -halfW + (hh / 1000) * this.width;
      const wy = -halfH + ((((i * 40503) >>> 0) % 1000) / 1000) * this.height;
      const a = renderer.worldToScreen(wx, wy, 0);
      if (a.x < -120 || a.x > W + 120 || a.y < -60 || a.y > H + 60) continue;
      const b = renderer.worldToScreen(wx + 2.6, wy - 2.6, 0);
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    ctx.restore();

    // ---------- 远景沙尘霾 + 夜色 + 大范围地面光影 ----------
    // 三层都是屏空间渐变：量化后烘焙成一张贴图，每帧只做一次 drawImage
    const nk = renderer.nightK || 0;
    if (renderer && renderer.atmoLayer) {
      const groundLayer = renderer.atmoLayer('ground', 0.5,
        (c, w, h) => this.paintGroundAtmo(c, renderer, w, h));
      if (groundLayer && ctx.drawImage) {
        ctx.drawImage(groundLayer, 0, 0, W, H);
      } else {
        this.paintGroundAtmo(ctx, renderer, W, H);
      }
    } else {
      this.paintGroundAtmo(ctx, renderer, W, H);
    }

    // ---------- 夜间：废墟窗口透出的暖光 ----------
    if (nk > 0.15) {
      ctx.save();
      for (const b of this.buildings) {
        const p = renderer.worldToScreen(b.x, b.y, 0);
        if (p.x < -120 || p.x > W + 120 || p.y < -120 || p.y > H + 120) continue;
        const R = (b.size || 3) * 40 * zoom;
        const g = ctx.createRadialGradient(p.x, p.y - R * 0.25, 0, p.x, p.y - R * 0.25, R);
        g.addColorStop(0, 'rgba(255,198,112,' + (0.26 * nk) + ')');
        g.addColorStop(0.55, 'rgba(255,184,96,' + (0.1 * nk) + ')');
        g.addColorStop(1, 'rgba(255,184,96,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y - R * 0.1, R, R * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // 基地：夜里灯火通明，是沙漠中唯一的“家”
      if (this.shelter) {
        const p = renderer.worldToScreen(this.shelter.x, this.shelter.y, 0);
        const R = 210 * zoom;
        const g = ctx.createRadialGradient(p.x, p.y - R * 0.15, 0, p.x, p.y - R * 0.15, R);
        g.addColorStop(0, 'rgba(255,206,128,' + (0.34 * nk) + ')');
        g.addColorStop(0.45, 'rgba(255,186,100,' + (0.16 * nk) + ')');
        g.addColorStop(1, 'rgba(255,176,88,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y - R * 0.06, R, R * 0.62, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // ---------- 营地与分区地表（营地后方的山体已去掉，海岛四周开阔） ----------
    this.renderWastelandRoads(renderer);
    this.renderRegionGround(renderer);
    this.renderCampGround(renderer);

    // 收集所有需要绘制的对象（用于排序）
    // 先添加瓦片（已经画了），然后3D对象按y排序
    // 等距视角下 y+z 作为排序键
    
    // 视口裁剪：只把屏幕附近的物体加入绘制列表（大幅降低无谓绘制）
    const zz = zoom;
    // 预载边距：物体会在进入屏幕前约 1/4 屏宽的范围就被加入绘制，
    // 兼顾高速行驶时的提前量与帧率。
    const viewPad = Math.max(220, Math.round(renderer.width * 0.26));
    // 用不分配对象的裁剪（每帧要判断上千个实体）
    const inView = (wx, wy, pad) => renderer.inViewWorld(wx, wy, pad);

    // 营地栅栏（分件参与深度排序，保证车从门口进出时遮挡正确）
    for (const piece of this.fencePosts) {
      const mx = (piece.a.x + piece.b.x) * 0.5;
      const my = (piece.a.y + piece.b.y) * 0.5;
      if (!inView(mx, my, Math.max(150, Math.round(viewPad * 0.6)))) continue;
      renderer.addToDrawList(() => this.drawFencePiece(renderer, piece), piece.sort);
    }
    // 大门门柱（比普通立柱高，挂一盏灯）
    if (this.gatePosts) {
      for (const g of this.gatePosts) {
        if (!inView(g.x, g.y, Math.round(viewPad * 0.7))) continue;
        renderer.addToDrawList(() => this.drawGatePost(renderer, g), (g.x + g.y) * 100 + 6);
      }
    }
    // 营地加油点
    if (this.fuelPoint && inView(this.fuelPoint.x, this.fuelPoint.y, Math.round(viewPad * 0.8))) {
      renderer.addToDrawList(() => this.drawFuelPoint(renderer),
        (this.fuelPoint.x + this.fuelPoint.y) * 100 + 7);
    }
    // 自动门门叶（关闭时封住门洞，开启时滑向两侧门柱）
    if (this.camp && this.camp.gateA && inView(this.camp.gate.x, this.camp.gate.y, Math.round(viewPad * 0.7))) {
      renderer.addToDrawList(() => this.drawCampGate(renderer),
        (this.camp.gate.x + this.camp.gate.y) * 100 + 5);
    }

    // 避难所
    if (this.shelter && inView(this.shelter.x, this.shelter.y, viewPad)) {
      renderer.addToDrawList(() => this.shelter.render(renderer),
        (this.shelter.x + this.shelter.y) * 100);
    }

    // 营地固定建筑（沿主街功能分区）
    for (const s of this.campStructures) {
      if (!inView(s.x, s.y, viewPad)) continue;
      renderer.addToDrawList(() => this.drawCampStructure(renderer, s), s.sort);
    }
    
    // 建筑
    for (const b of this.buildings) {
      const pad = Math.max(viewPad, (b.size || 3) * 42 * zz + (b.height || 3) * 54 * zz + 80);
      if (!inView(b.x, b.y, pad)) continue;
      renderer.addToDrawList(() => {
        // 朝向：开发者模式里可 90° 调向，整栋楼绕自身中心旋转
        const turn = isFinite(b.rotation) ? b.rotation : 0;
        const wrapped = turn ? this.rotatedRenderer(renderer, {
          x: b.x, y: b.y, rot: turn, hsx: b.sx / 2, hsy: b.sy / 2, hz: b.height
        }) : renderer;
        b.render(wrapped, this.excavator);
        // 旋转到背面时补全后墙/侧墙细节；右侧墙已有细节则不重复补
        if (turn && BOXY_BUILDINGS[b.type]) {
          renderer.backFacadeDetail(b.x, b.y, b.sx / 2, b.sy / 2, turn, b.height,
            !(wrapped && wrapped._uDecor));
        }
      }, (b.x + b.y) * 100 + b.z);
    }

    // 森林 / 湖畔树木（参与深度排序，和建筑、车辆互相遮挡）
    if (this.trees) {
      for (const tr of this.trees) {
        if (!inView(tr.x, tr.y, Math.round(viewPad * 0.85))) continue;
        renderer.addToDrawList(() => {
          this.drawTree(renderer, tr);
          this.renderPropDamage(renderer, tr);
        }, (tr.x + tr.y) * 100 + 1);
      }
    }

    // 地表道具
    for (const p of this.props) {
      if (!inView(p.x, p.y, Math.round(viewPad * 0.8))) continue;
      renderer.addToDrawList(() => {
        this.renderProp(renderer, p);
        this.renderPropDamage(renderer, p);
      }, p.sort != null ? p.sort : (p.x + p.y) * 100);
    }

    // 拆除后的废墟
    for (const rb of this.rubble) {
      if (!inView(rb.x, rb.y, Math.round(viewPad * 0.8))) continue;
      renderer.addToDrawList(() => this.renderRubble(renderer, rb),
        (rb.x + rb.y) * 100 - 25);
    }
    
    // 资源掉落
    for (const r of this.resourceDrops) {
      if (!inView(r.x, r.y, Math.round(viewPad * 0.65))) continue;
      renderer.addToDrawList(() => r.render(renderer), 
        (r.x + r.y) * 100);
    }
    
    // 挖掘机
    if (this.excavator) {
      renderer.addToDrawList(() => this.excavator.render(renderer), 
        (this.excavator.x + this.excavator.y) * 100 + this.excavator.z);
    }
    
    // 丧尸
    for (const z of this.zombies) {
      if (!inView(z.x, z.y, Math.round(viewPad * 0.55))) continue;
      renderer.addToDrawList(() => z.render(renderer), 
        (z.x + z.y) * 100 + z.z);
    }
    
    // NPC
    for (const npc of this.npcs) {
      if (!inView(npc.x, npc.y, Math.round(viewPad * 0.55))) continue;
      renderer.addToDrawList(() => npc.render(renderer), 
        (npc.x + npc.y) * 100 + npc.z);
    }
    
    // 眺望塔射击轨迹：画在所有实体之上
    if (this.towerShots && this.towerShots.length) {
      for (const sh of this.towerShots) {
        renderer.addToDrawList(() => this.drawTowerShot(renderer, sh), 1e7);
      }
    }

    // 建筑 / 大型物件的爆炸、燃烧、余烬：盖在所有世界实体之上
    if (this.destructionFx && this.destructionFx.length) {
      renderer.addToDrawList(() => this.renderDestructionFx(renderer), 1e8);
    }

    // 天气效果由 GameManager 在 flush 之后叠加（确保盖在建筑之上）
  }

  // ==========================================================
  // 破坏特效：爆炸冲击波 / 火球 / 碎片 / 火星 / 持续燃烧
  // ==========================================================
  renderDestructionFx(r) {
    const list = this.destructionFx;
    if (!list || !list.length) return;
    const ctx = r.ctx;
    if (!ctx) return;
    const W = r.width, H = r.height;
    const zoom = r.camZoom || 1;
    const now = r.time || 0;
    const hash = (seed, n) => {
      let v = (seed ^ Math.imul(n + 1, 2654435761)) >>> 0;
      v ^= v >>> 15;
      v = Math.imul(v, 2246822507);
      v ^= v >>> 13;
      return (v >>> 0) / 4294967296;
    };

    for (let fi = 0; fi < list.length; fi++) {
      const fx = list[fi];
      if (fx.t < 0) continue;
      const p = r.worldToScreen(fx.x, fx.y, 0.2);
      if (p.x < -320 || p.x > W + 320 || p.y < -420 || p.y > H + 220) continue;
      const k = Math.min(1, fx.t / fx.dur);
      const S = (fx.size || 2) * zoom;

      if (fx.type === 'blast') {
        const pB = r.worldToScreen(fx.x, fx.y, 0.35);
        const grow = 1 - Math.pow(1 - k, 3);
        const R = S * (16 + 62 * grow);
        // 地面冲击波
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = 'rgba(255,214,150,' + (0.5 * (1 - k)).toFixed(2) + ')';
        ctx.lineWidth = Math.max(1, 3.4 * zoom * (1 - k));
        ctx.beginPath();
        ctx.ellipse(pB.x, pB.y, R * 1.2, R * 0.54, 0, 0, Math.PI * 2);
        ctx.stroke();
        // 起爆闪光
        if (k < 0.22) {
          const a = 1 - k / 0.22;
          const rr = R * 1.45;
          const g = ctx.createRadialGradient(pB.x, pB.y - R * 0.2, 0, pB.x, pB.y - R * 0.2, rr);
          g.addColorStop(0, 'rgba(255,255,242,' + (0.92 * a).toFixed(2) + ')');
          g.addColorStop(0.3, 'rgba(255,236,170,' + (0.7 * a).toFixed(2) + ')');
          g.addColorStop(0.7, 'rgba(255,168,60,' + (0.35 * a).toFixed(2) + ')');
          g.addColorStop(1, 'rgba(255,140,40,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(pB.x, pB.y - R * 0.2, rr, 0, Math.PI * 2);
          ctx.fill();
        }
        // 火球：以球状膨胀为主，火舌只做边缘细节，避免变成一根火柱
        const fireA = Math.max(0, 1 - k * 1.15);
        if (fireA > 0.01) {
          const fy = pB.y - R * 0.32;
          const g = ctx.createRadialGradient(pB.x, fy, R * 0.03, pB.x, fy, R);
          g.addColorStop(0, 'rgba(255,248,206,' + (0.92 * fireA).toFixed(2) + ')');
          g.addColorStop(0.24, 'rgba(255,196,80,' + (0.86 * fireA).toFixed(2) + ')');
          g.addColorStop(0.52, 'rgba(244,106,28,' + (0.68 * fireA).toFixed(2) + ')');
          g.addColorStop(0.8, 'rgba(150,34,10,' + (0.4 * fireA).toFixed(2) + ')');
          g.addColorStop(1, 'rgba(60,20,8,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(pB.x, fy, R, R * 0.76, 0, 0, Math.PI * 2);
          ctx.fill();
          // 球面上的短火舌
          for (let i = 0; i < 8; i++) {
            const a = hash(fx.seed, i + 10) * Math.PI * 2;
            const d = R * (0.1 + hash(fx.seed, i + 30) * 0.42);
            const fw = Math.max(4, R * (0.07 + hash(fx.seed, i + 50) * 0.07));
            const fh = Math.max(8, R * (0.1 + hash(fx.seed, i + 70) * 0.16));
            if (r.flame) r.flame(pB.x + Math.cos(a) * d, pB.y - R * 0.3 + Math.sin(a) * d * 0.55, fw, fh, fireA * 0.6, i * 2.3);
          }
        }
        // 火星飞溅
        for (let i = 0; i < 18; i++) {
          const a = hash(fx.seed, i + 90) * Math.PI * 2;
          const spd = S * (32 + hash(fx.seed, i + 110) * 82);
          const px = pB.x + Math.cos(a) * spd * k;
          const py = pB.y - S * 16 + Math.sin(a) * spd * 0.45 * k + S * 86 * k * k;
          const al = Math.max(0, 1 - k * 1.1);
          ctx.fillStyle = 'rgba(255,' + (180 + Math.floor(hash(fx.seed, i + 130) * 60)) + ',90,' + al.toFixed(2) + ')';
          ctx.beginPath();
          ctx.arc(px, py, Math.max(1, (1.2 + hash(fx.seed, i + 150) * 1.8) * zoom), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // 碎片（普通混合，深色实体）
        ctx.save();
        for (let i = 0; i < 10; i++) {
          const a = hash(fx.seed, i + 170) * Math.PI * 2;
          const spd = S * (26 + hash(fx.seed, i + 190) * 60);
          const px = pB.x + Math.cos(a) * spd * k;
          const py = pB.y - S * 20 + Math.sin(a) * spd * 0.4 * k + S * 120 * k * k;
          const sz = Math.max(2, (2.4 + hash(fx.seed, i + 210) * 4.5) * zoom);
          const rot = k * (2 + hash(fx.seed, i + 230) * 7);
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(rot);
          ctx.fillStyle = 'rgba(48,38,30,' + (0.85 * (1 - k * 0.6)).toFixed(2) + ')';
          ctx.fillRect(-sz, -sz * 0.6, sz * 2, sz * 1.2);
          ctx.restore();
        }
        ctx.restore();

        // 烟团：爆炸后扩散升腾，压住火球上沿形成层次
        ctx.save();
        for (let i = 0; i < 9; i++) {
          const ph = Math.min(1, k * (0.7 + (i % 3) * 0.12));
          const sx = pB.x + (hash(fx.seed, i + 250) - 0.5) * R * 1.5;
          const sy = pB.y - R * 0.4 - ph * R * (0.5 + hash(fx.seed, i + 270) * 0.7);
          const rad = R * (0.2 + hash(fx.seed, i + 290) * 0.26) * (0.55 + k * 1.15);
          const al = Math.max(0, 0.36 * (1 - k) * (0.6 + hash(fx.seed, i + 330) * 0.5));
          ctx.fillStyle = 'rgba(40,34,30,' + al.toFixed(2) + ')';
          ctx.beginPath();
          ctx.arc(sx, sy, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        // 中心上升烟柱
        for (let i = 0; i < 4; i++) {
          const ph = (k * 0.8 + i * 0.23) % 1;
          const sx = pB.x + Math.sin(i * 2.1 + k * 4) * R * 0.14;
          const sy = pB.y - R * 0.45 - ph * R * (0.7 + k * 0.8);
          const rad = R * (0.16 + ph * 0.2);
          ctx.fillStyle = 'rgba(48,42,38,' + (0.22 * (1 - ph) * (1 - k)).toFixed(2) + ')';
          ctx.beginPath();
          ctx.arc(sx, sy, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (fx.type === 'pop') {
        const pP = r.worldToScreen(fx.x, fx.y, 0.4);
        const a = Math.max(0, 1 - k);
        const R = S * (7 + 20 * k);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(pP.x, pP.y, 0, pP.x, pP.y, R);
        g.addColorStop(0, 'rgba(255,246,200,' + (0.8 * a).toFixed(2) + ')');
        g.addColorStop(0.4, 'rgba(255,170,60,' + (0.6 * a).toFixed(2) + ')');
        g.addColorStop(1, 'rgba(190,60,20,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pP.x, pP.y, R, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (fx.type === 'burn') {
        const pB = r.worldToScreen(fx.x, fx.y, 0.05);
        const fadeIn = Math.min(1, fx.t * 1.4);
        const fadeOut = Math.min(1, Math.max(0, (fx.dur - fx.t) / 3.5));
        const intensity = fadeIn * fadeOut;
        if (intensity <= 0.01) continue;
        const SZ = S * zoom;
        const flick = 0.82 + Math.sin(now * 7.5 + fx.seed * 0.001) * 0.12;
        // 地面火光
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const R = SZ * (24 + 5 * Math.sin(now * 2.3 + fx.seed * 0.01));
        const g = ctx.createRadialGradient(pB.x, pB.y - 4, R * 0.05, pB.x, pB.y - 4, R);
        g.addColorStop(0, 'rgba(255,168,72,' + (0.3 * intensity * flick).toFixed(2) + ')');
        g.addColorStop(0.5, 'rgba(255,116,34,' + (0.14 * intensity).toFixed(2) + ')');
        g.addColorStop(1, 'rgba(255,90,20,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(pB.x, pB.y - 4, R, R * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        // 火苗
        const flames = Math.max(2, Math.min(6, Math.round(fx.size)));
        for (let i = 0; i < flames; i++) {
          const ph = now * 1.7 + i * 1.71 + fx.seed * 0.013;
          const px = pB.x + Math.sin(ph * 0.8 + i) * SZ * 8;
          const h = SZ * (14 + (i % 3) * 7 + Math.sin(ph * 1.6) * 3) * (0.75 + intensity * 0.35);
          const w = SZ * (4.5 + (i % 3) * 1.8);
          if (r.flame) r.flame(px, pB.y - SZ * 1.5, w, Math.max(8, h), 0.55 + 0.3 * intensity, fx.seed + i * 3.7);
        }
        // 余烬
        for (let i = 0; i < 6; i++) {
          const ph = (now * (0.5 + i * 0.06) + i * 0.21) % 1;
          const ex = pB.x + (hash(fx.seed, i + 310) - 0.5) * SZ * 30 + Math.sin(now * 2 + i) * 3;
          const ey = pB.y - SZ * 4 - ph * SZ * 42;
          ctx.fillStyle = 'rgba(255,190,96,' + (0.65 * (1 - ph) * intensity).toFixed(2) + ')';
          ctx.beginPath();
          ctx.arc(ex, ey, Math.max(1, (1.2 + (i % 2) * 0.8) * zoom), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        // 烟柱
        ctx.save();
        for (let i = 0; i < 4; i++) {
          const ph = (now * 0.32 + i * 0.27) % 1;
          const sx = pB.x + Math.sin(now * 0.9 + i * 2.1) * SZ * 6;
          const sy = pB.y - SZ * 6 - ph * SZ * 62;
          ctx.fillStyle = 'rgba(52,46,42,' + (0.18 * (1 - ph) * intensity).toFixed(2) + ')';
          ctx.beginPath();
          ctx.arc(sx, sy, SZ * (5 + ph * 10), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  // 夜间灯光叠加层（在光照之后用加法混合绘制，让废墟的灯火真正亮起来）
  renderNightLights(renderer) {
    const nk = renderer.darkK || 0;
    if (nk < 0.2) return;
    const ctx = renderer.ctx;
    const W = renderer.width, H = renderer.height;
    const zoom = renderer.camZoom;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const b of this.buildings) {
      const p = renderer.worldToScreen(b.x, b.y, b.height * 0.55);
      if (p.x < -120 || p.x > W + 120 || p.y < -120 || p.y > H + 120) continue;
      const R = (b.size || 3) * 24 * zoom;
      if (renderer.drawGlowSprite && renderer.drawGlowSprite(p.x, p.y, R, 0.46 * nk)) continue;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
      g.addColorStop(0, 'rgba(255,188,100,' + (0.42 * nk) + ')');
      g.addColorStop(0.45, 'rgba(255,166,74,' + (0.16 * nk) + ')');
      g.addColorStop(1, 'rgba(255,150,60,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, R, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.shelter) {
      const p = renderer.worldToScreen(this.shelter.x, this.shelter.y, 1.6);
      const R = 120 * zoom;
      const usedSprite = renderer.drawGlowSprite && renderer.drawGlowSprite(p.x, p.y, R, 0.5 * nk);
      if (!usedSprite) {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
        g.addColorStop(0, 'rgba(255,206,130,' + (0.46 * nk) + ')');
        g.addColorStop(0.5, 'rgba(255,180,96,' + (0.18 * nk) + ')');
        g.addColorStop(1, 'rgba(255,170,90,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, R, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 营地路灯：夜间在夜色压暗之后补一层暖光，避免灯光被压暗看不见
    if (this.props) {
      for (const p of this.props) {
        if (p.kind !== 'campLamp') continue;
        const s = renderer.worldToScreen(p.x, p.y, 2.0 * (p.s || 1));
        if (s.x < -60 || s.x > W + 60 || s.y < -60 || s.y > H + 60) continue;
        const R = 36 * zoom;
        if (renderer.drawGlowSprite && renderer.drawGlowSprite(s.x, s.y, R, 0.34 * nk)) continue;
        const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, R);
        g.addColorStop(0, 'rgba(255,208,124,' + (0.34 * nk) + ')');
        g.addColorStop(1, 'rgba(255,180,80,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(s.x, s.y, R, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 挖掘机车顶作业灯：夜里/沙暴暴雨时始终照亮机身周围，避免主角看不见
    if (this.excavator && this.excavator.renderWorkLight) this.excavator.renderWorkLight(renderer);

    ctx.restore();
  }

  renderWeather(renderer) {
    const ctx = renderer.ctx;
    const W = renderer.width, H = renderer.height;
    const time = Date.now() * 0.001;
    const wx = this.wx;
    // 晴天也保留缓慢漂移的高空云影（体感更真实）
    const clearCloud = (!wx || wx.k < 0.02) && (renderer.nightK || 0) < 0.5;
    if (!wx || (wx.k < 0.02 && !clearCloud)) return;
    const k = wx.k, type = wx.type;
    const wind = wx.wind || 0.3;
    ctx.save();

    if (clearCloud) {
      for (let i = 0; i < 2; i++) {
        const x = (((i * 0.53 + time * 0.007 * (0.6 + wind)) % 1.3) - 0.15) * W;
        const y = H * (0.5 + i * 0.22);
        const R = Math.max(W, H) * 0.3;
        const g = ctx.createRadialGradient(x, y, 0, x, y, R);
        g.addColorStop(0, 'rgba(40,34,26,0.04)');
        g.addColorStop(0.6, 'rgba(40,34,26,0.018)');
        g.addColorStop(1, 'rgba(40,34,26,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
    }

    if (type === CONFIG.WEATHER.SANDSTORM) {
      // 远景沙幕
      ctx.globalAlpha = 0.24 * k;
      ctx.fillStyle = '#C69A5E';
      ctx.fillRect(0, 0, W, H);
      // 风沙流
      ctx.globalAlpha = 0.5 * k;
      ctx.fillStyle = '#D8B078';
      const count = Math.floor(150 * k);
      for (let i = 0; i < count; i++) {
        const speed = 300 + (i % 5) * 90;
        const x = (i * 83 + time * speed * (0.45 + wind * 0.45)) % (W + 120) - 60;
        const y = (i * 137 + Math.sin(time * 1.5 + i) * 18 + time * 40) % H;
        const len = 6 + (i % 4) * 6;
        ctx.fillRect(x, y, len, 1.6 + (i % 3) * 0.8);
      }
      // 近景大颗粒
      ctx.globalAlpha = 0.3 * k;
      for (let i = 0; i < 28; i++) {
        const x = (i * 211 + time * 520) % (W + 80) - 40;
        const y = (i * 173 + time * 60) % H;
        ctx.beginPath();
        ctx.arc(x, y, 1.6 + (i % 3), 0, Math.PI * 2);
        ctx.fill();
      }
      // 边缘沙雾（能见度下降）
      const g = ctx.createRadialGradient(W / 2, H * 0.5, Math.min(W, H) * 0.22,
        W / 2, H * 0.5, Math.max(W, H) * 0.75);
      g.addColorStop(0, 'rgba(190,146,92,0)');
      g.addColorStop(1, 'rgba(190,146,92,' + (0.37 * k) + ')');
      ctx.globalAlpha = 1;
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);

    } else if (type === CONFIG.WEATHER.RAIN || type === CONFIG.WEATHER.THUNDERSTORM) {
      const heavy = type === CONFIG.WEATHER.THUNDERSTORM;
      ctx.globalAlpha = (heavy ? 0.18 : 0.1) * k;
      ctx.fillStyle = heavy ? '#3E4A5C' : '#4F6C80';
      ctx.fillRect(0, 0, W, H);
      // 雨丝（随风倾斜）
      ctx.globalAlpha = (heavy ? 0.5 : 0.34) * k;
      ctx.strokeStyle = '#BEE6FA';
      ctx.lineWidth = 1.1;
      const count = Math.floor((heavy ? 150 : 100) * k);
      const slant = 3 + wind * 9;
      for (let i = 0; i < count; i++) {
        const x = (i * 97 + time * 520) % W;
        const y = (i * 131 + time * 860) % H;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - slant, y + 18);
        ctx.stroke();
      }
      // 溅水
      ctx.globalAlpha = 0.2 * k;
      ctx.strokeStyle = '#CDEFFB';
      ctx.lineWidth = 1;
      for (let i = 0; i < 18; i++) {
        const sx0 = (i * 211 + Math.floor(time * 4) * 67) % W;
        const sy0 = H * 0.55 + ((i * 173 + Math.floor(time * 4) * 97) % (H * 0.45));
        ctx.beginPath();
        ctx.ellipse(sx0, sy0, 5, 2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      // 湿地面反光
      const wg = ctx.createLinearGradient(0, H * 0.55, 0, H);
      wg.addColorStop(0, 'rgba(120,160,190,0)');
      wg.addColorStop(1, 'rgba(120,160,190,' + (0.1 * k) + ')');
      ctx.globalAlpha = 1;
      ctx.fillStyle = wg;
      ctx.fillRect(0, 0, W, H);

    } else if (type === CONFIG.WEATHER.ACID_RAIN) {
      ctx.globalAlpha = 0.16 * k;
      ctx.fillStyle = '#76FF03';
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 0.42 * k;
      ctx.strokeStyle = '#B2FF59';
      ctx.lineWidth = 1.8;
      const slant2 = 4 + wind * 8;
      for (let i = 0; i < Math.floor(80 * k); i++) {
        const x = (i * 89 + time * 700) % W;
        const y = (i * 149 + time * 900) % H;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - slant2, y + 20);
        ctx.stroke();
      }
      // 地面酸液微光
      ctx.globalAlpha = 0.12 * k;
      for (let i = 0; i < 14; i++) {
        const x = (i * 173 + Math.floor(time * 3) * 53) % W;
        const y = H * 0.6 + ((i * 97 + Math.floor(time * 3) * 71) % (H * 0.4));
        ctx.fillStyle = '#9CFF4D';
        ctx.beginPath();
        ctx.ellipse(x, y, 7, 3, 0, 0, Math.PI * 2);
        ctx.fill();
      }

    } else if (type === CONFIG.WEATHER.SNOW) {
      ctx.globalAlpha = 0.5 * k;
      ctx.fillStyle = '#FFFFFF';
      for (let i = 0; i < Math.floor(80 * k); i++) {
        const x = (i * 73 + Math.sin(time + i) * 30 + time * 40 * (1 + wind)) % W;
        const y = (i * 137 + time * 55) % H;
        ctx.beginPath();
        ctx.arc(x, y, 1.4 + (i % 3) * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
      // 薄白地面积雪感
      ctx.globalAlpha = 0.11 * k;
      ctx.fillStyle = '#F2F8FF';
      ctx.fillRect(0, H * 0.45, W, H * 0.55);

    } else if (type === CONFIG.WEATHER.CLOUDY) {
      // 云影：柔和暗块随风飘过地面（阴天的“动态光”）
      for (let i = 0; i < 3; i++) {
        const x = (((i * 0.41 + time * 0.012 * (0.5 + wind)) % 1.3) - 0.15) * W;
        const y = H * (0.42 + i * 0.19);
        const R = Math.max(W, H) * (0.32 + i * 0.06);
        const g = ctx.createRadialGradient(x, y, 0, x, y, R);
        g.addColorStop(0, 'rgba(38,40,44,' + (0.11 * k) + ')');
        g.addColorStop(0.6, 'rgba(38,40,44,' + (0.05 * k) + ')');
        g.addColorStop(1, 'rgba(38,40,44,0)');
        ctx.globalAlpha = 1;
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
    }

    ctx.restore();
  }

  // ============================================================
  // 海面涌浪：底层海洋与岛内近岸海面共用同一套笔触，保证质感连成一片
  // ============================================================
  paintSeaWaves(ctx, r, W, H) {
    const t = r.time != null ? r.time : Date.now() * 0.001;
    const zoom = r.camZoom || 1;
    const HH = TILE_H / 2 * zoom;
    const HW = TILE_W / 2 * zoom;
    const camU = (r.camY || 0) / (TILE_H / 2);
    const camV = (r.camX || 0) / (TILE_W / 2);
    const camWorldY = (camU - camV) / 2;
    const camWorldX = (camU + camV) / 2;
    const rowH = 104;
    const anchorY = ((camWorldY * HH) % rowH + rowH) % rowH - rowH;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      const baseY = anchorY + i * rowH;
      if (baseY < -40 || baseY > H + 40) continue;
      // 分段涌浪：长短不一、错落分布，避免泳池泳道那种长直线
      for (let sg = 0; sg < 3; sg++) {
        const hs = ((i * 131 + sg * 97) * 7919) >>> 0;
        const len = 80 + (hs % 120);
        const sx0 = ((sg * 0.29 + (hs % 41) / 300) % 1.08) * W - len * 0.4;
        ctx.beginPath();
        for (let k = 0; k <= 5; k++) {
          const px = sx0 + (k / 5) * len;
          const py = baseY + Math.sin((px + camWorldX * 26) * 0.011 + t * 0.7 + i * 1.7) * 9;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.085)';
        ctx.lineWidth = 7;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(206,240,255,0.17)';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // ============================================================
  // 蓝天白云：高空云层 + 云影
  // 顶视角看不到天空，用“贴地漂过的大朵白云 + 下方云影”表现晴天的云
  // ============================================================
  cloudSprite(r, dark) {
    this._cloudSpr = this._cloudSpr || {};
    const key = dark ? 'dark' : 'light';
    if (this._cloudSpr[key]) return this._cloudSpr[key];
    const W = 340, H = 190;
    const cv = r && r.createCanvas ? r.createCanvas(W, H) : null;
    if (!cv || !cv.getContext) { this._cloudSpr[key] = null; return null; }
    const c = cv.getContext('2d');
    const rgb = dark ? '18,32,50' : '255,255,255';
    // 一朵云的团块：底部大团 + 上方几个小团，边缘更实，读起来才是云而不是雾
    const puffs = [
      [0.50, 0.66, 0.24, 1.00], [0.33, 0.70, 0.18, 0.90], [0.67, 0.68, 0.19, 0.92],
      [0.42, 0.52, 0.16, 0.86], [0.58, 0.50, 0.15, 0.84], [0.25, 0.62, 0.11, 0.62],
      [0.75, 0.60, 0.12, 0.66], [0.50, 0.42, 0.10, 0.58], [0.38, 0.44, 0.08, 0.44]
    ];
    for (const p of puffs) {
      const cx = p[0] * W, cy = p[1] * H, rr = p[2] * W;
      const g = c.createRadialGradient(cx, cy, rr * 0.25, cx, cy, rr);
      g.addColorStop(0, 'rgba(' + rgb + ',' + (0.95 * p[3]) + ')');
      g.addColorStop(0.72, 'rgba(' + rgb + ',' + (0.80 * p[3]) + ')');
      g.addColorStop(0.92, 'rgba(' + rgb + ',' + (0.34 * p[3]) + ')');
      g.addColorStop(1, 'rgba(' + rgb + ',0)');
      c.fillStyle = g;
      c.beginPath();
      c.ellipse(cx, cy, rr, rr * 0.72, 0, 0, Math.PI * 2);
      c.fill();
    }
    this._cloudSpr[key] = cv;
    return cv;
  }

  renderClouds(r) {
    const ctx = r.ctx, W = r.width, H = r.height;
    const nk = r.nightK || 0;
    const oc = r.overcast || 0;
    const lum = Math.max(0, 1 - nk * 1.45) * (1 - oc * 0.8);
    if (lum < 0.05) return;
    const t = r.time || 0;
    const wind = r.wind == null ? 0.2 : r.wind;
    const light = this.cloudSprite(r, false);
    const dark = this.cloudSprite(r, true);
    if (!light || !dark) return;
    this.drawClouds(ctx, W, H, t, wind, lum, 0.16, 0.11, light, dark);
  }

  // 云层绘制：body/shadow 透明度可调，海面用浓一些、陆地只留云影
  drawClouds(ctx, W, H, t, wind, lum, bodyA, shadowA, light, dark) {
    const drift = t * (7 + wind * 26);
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const s = Math.max(W, H) * (0.15 + (i % 3) * 0.045);
      const w = s * 1.85;
      const span = W + w * 1.4;
      const spd = 0.6 + (i % 3) * 0.35;
      const x = (((i * 0.21 + 0.05) * span) + drift * spd) % span - w * 0.7;
      const y = ((i * 0.37 + 0.03) % 1) * (H - s * 0.5) - s * 0.15;
      // 云影：往右下错开，读起来是高空云投在地面/海面上的影子
      if (shadowA > 0.001) {
        ctx.globalAlpha = shadowA * lum;
        ctx.drawImage(dark, x + s * 0.5, y + s * 0.36, w, s);
      }
      if (bodyA > 0.001) {
        ctx.globalAlpha = bodyA * lum;
        ctx.drawImage(light, x, y, w, s);
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }
  
  // 沙滩上的贝壳/碎石小图（一次烘焙，逐格 drawImage）
  beachPebbleSprite(r) {
    if (this._beachPebble) return this._beachPebble;
    const cv = r && r.createCanvas ? r.createCanvas(20, 14) : null;
    if (!cv || !cv.getContext) { this._beachPebble = null; return null; }
    const c = cv.getContext('2d');
    const dots = [[5, 7, 2.6, 'rgba(146,120,84,0.42)'], [11, 5, 1.8, 'rgba(160,134,96,0.34)'],
      [14, 9, 1.5, 'rgba(120,98,68,0.30)'], [8, 10, 1.2, 'rgba(236,222,190,0.55)']];
    for (const d of dots) {
      c.fillStyle = d[3];
      c.beginPath();
      c.ellipse(d[0], d[1], d[2] * 1.35, d[2], 0, 0, Math.PI * 2);
      c.fill();
    }
    this._beachPebble = { cv, w: 20, h: 14 };
    return this._beachPebble;
  }

  // ============================================================
  // 分区地表贴片：沙滩 / 草地 / 农田 / 水泥 / 柏油 / 砂砾 / 泥土
  // 同类型瓦片合并成一条路径，一次填充 + 只描外轮廓，避免菱形马赛克
  // ============================================================
  drawTerrainPatch(r, pts, kind) {
    if (!pts || !pts.length) return;
    const ctx = r.ctx;
    const HW = TILE_W / 2 * r.camZoom;
    const HH = TILE_H / 2 * r.camZoom;

    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (let i = 0; i < pts.length; i += 4) {
      const x = pts[i], y = pts[i + 1];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }

    const isKind = (tx, ty) => {
      const row = this.tiles[ty];
      const tl = row && row[tx];
      return !!(tl && tl.type === kind);
    };

    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += 4) {
      const x = pts[i], y = pts[i + 1];
      ctx.moveTo(x, y - HH - 1.6);
      ctx.lineTo(x + HW + 1.6, y);
      ctx.lineTo(x, y + HH + 1.6);
      ctx.lineTo(x - HW - 1.6, y);
      ctx.closePath();
    }

    const g = ctx.createLinearGradient(0, minY - HH, 0, maxY + HH);
    if (kind === 'beach') {
      // 沙滩：比荒野沙地更亮更暖，靠近海水的一侧更浅
      g.addColorStop(0, '#FCF1D4');
      g.addColorStop(0.5, '#F5E4B8');
      g.addColorStop(1, '#EAD3A4');
    } else if (kind === 'grass') {
      g.addColorStop(0, '#82995A');
      g.addColorStop(0.5, '#6E894E');
      g.addColorStop(1, '#5B7441');
    } else if (kind === 'field') {
      g.addColorStop(0, '#9A8B52');
      g.addColorStop(0.5, '#8A7A44');
      g.addColorStop(1, '#77683A');
    } else if (kind === 'asphalt') {
      g.addColorStop(0, '#5E5C58');
      g.addColorStop(0.5, '#514F4B');
      g.addColorStop(1, '#45433F');
    } else if (kind === 'concrete') {
      g.addColorStop(0, '#A5A096');
      g.addColorStop(0.5, '#948F85');
      g.addColorStop(1, '#837E74');
    } else if (kind === 'gravel') {
      g.addColorStop(0, '#948E82');
      g.addColorStop(0.5, '#837D72');
      g.addColorStop(1, '#736D63');
    } else {
      g.addColorStop(0, '#A2835C');
      g.addColorStop(0.5, '#916F4A');
      g.addColorStop(1, '#7E5F3D');
    }
    ctx.fillStyle = g;
    ctx.fill();

    // 农田：合并区域裁剪一次，再画平行垄沟
    if (kind === 'field') {
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = 'rgba(96,80,42,0.34)';
      ctx.lineWidth = Math.max(1, 1.3 * r.camZoom);
      ctx.lineCap = 'round';
      const step = Math.max(6, 13 * r.camZoom);
      for (let yy = minY - HH; yy < maxY + HH; yy += step) {
        ctx.beginPath();
        ctx.moveTo(minX - HW, yy);
        ctx.lineTo(maxX + HW, yy + (maxX - minX) * 0.5);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 外轮廓（只画与异类相邻的边）
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += 4) {
      const x = pts[i], y = pts[i + 1], tx = pts[i + 2], ty = pts[i + 3];
      if (!isKind(tx + 1, ty)) { ctx.moveTo(x, y + HH); ctx.lineTo(x + HW, y); }
      if (!isKind(tx - 1, ty)) { ctx.moveTo(x, y - HH); ctx.lineTo(x - HW, y); }
      if (!isKind(tx, ty + 1)) { ctx.moveTo(x - HW, y); ctx.lineTo(x, y + HH); }
      if (!isKind(tx, ty - 1)) { ctx.moveTo(x + HW, y); ctx.lineTo(x, y - HH); }
    }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (kind === 'grass' || kind === 'field') {
      ctx.strokeStyle = 'rgba(58,74,38,0.26)';
      ctx.lineWidth = 1.8 * r.camZoom;
    } else if (kind === 'asphalt') {
      ctx.strokeStyle = 'rgba(38,37,35,0.4)';
      ctx.lineWidth = 1.6 * r.camZoom;
    } else if (kind === 'beach') {
      ctx.strokeStyle = 'rgba(186,160,116,0.28)';
      ctx.lineWidth = 1.4 * r.camZoom;
    } else {
      ctx.strokeStyle = 'rgba(92,82,68,0.3)';
      ctx.lineWidth = 1.4 * r.camZoom;
    }
    ctx.stroke();
    ctx.restore();
  }

  // ============================================================
  // 单棵树木：松树 / 桦树 / 枯松，极简矢量，按视口裁剪
  // ============================================================
  drawTree(r, tr) {
    const ctx = r.ctx;
    const z = r.camZoom;
    const wind = r.wind || 0.2;
    const t = r.time || 0;
    const b = r.worldToScreen(tr.x, tr.y, 0);
    const s = tr.s;
    const sway = Math.sin(t * (1.1 + wind * 1.6) + tr.phase) * (0.8 + wind * 2.2) * z;
    r.shadow(tr.x, tr.y, 0.3 * s, 0.19 * s, 0.36);

    if (tr.kind === 'birch') {
      const h = 40 * s * z;
      ctx.save();
      ctx.strokeStyle = '#D8D2BE';
      ctx.lineWidth = 3.0 * s * z;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.quadraticCurveTo(b.x + 2 * z + sway * 0.4, b.y - h * 0.55, b.x + 3 * z + sway, b.y - h);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(70,60,48,0.55)';
      ctx.lineWidth = 1.2 * z;
      for (let i = 1; i < 5; i++) {
        const yy = b.y - h * (0.18 + i * 0.14);
        ctx.beginPath();
        ctx.moveTo(b.x - 2 * z, yy);
        ctx.lineTo(b.x + 2.4 * z, yy + 1.2 * z);
        ctx.stroke();
      }
      ctx.fillStyle = '#5E7A3E';
      for (let i = 0; i < 4; i++) {
        const a = tr.phase + i * 1.6;
        ctx.beginPath();
        ctx.ellipse(b.x + 3 * z + Math.cos(a) * 9 * z + sway, b.y - h * 0.86 + Math.sin(a) * 4 * z,
          8 * z * s, 5 * z * s, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    if (tr.kind === 'deadPine') {
      const h = 34 * s * z;
      ctx.save();
      ctx.strokeStyle = '#6B5438';
      ctx.lineCap = 'round';
      ctx.lineWidth = 2.6 * s * z;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x + sway * 0.6, b.y - h);
      ctx.stroke();
      ctx.lineWidth = 1.3 * z;
      for (let i = 0; i < 5; i++) {
        const yy = b.y - h * (0.28 + i * 0.13);
        const dir = i % 2 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(b.x + sway * 0.5, yy);
        ctx.lineTo(b.x + dir * (7 + i * 1.4) * z + sway, yy - 5 * z);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    // 松树：三层三角冠 + 树干
    const h = 46 * s * z;
    ctx.save();
    ctx.strokeStyle = '#59431F';
    ctx.lineWidth = 2.8 * s * z;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x + sway * 0.5, b.y - h * 0.38);
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const yy = b.y - h * (0.22 + i * 0.24);
      const ww = (13 - i * 2.6) * s * z;
      const hh = h * 0.46;
      ctx.beginPath();
      ctx.moveTo(b.x + sway * (0.4 + i * 0.2), yy - hh);
      ctx.lineTo(b.x + ww, yy);
      ctx.lineTo(b.x - ww, yy);
      ctx.closePath();
      ctx.fillStyle = i === 0 ? '#2F4735' : (i === 1 ? '#3A563F' : '#476A4A');
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(160,190,140,0.28)';
    ctx.lineWidth = 1.2 * z;
    ctx.beginPath();
    ctx.moveTo(b.x + sway * 0.6, b.y - h * 0.94);
    ctx.lineTo(b.x - 10 * s * z, b.y - h * 0.34);
    ctx.stroke();
    ctx.restore();
  }

  // 城区地面标线：主干道路缘与井盖
  renderRegionGround(r) {
    const ctx = r.ctx;
    const W = r.width;
    const P = (u, v) => r.worldToScreen(u / 2 + v / 2, u / 2 - v / 2, 0);
    const city = this.regionList && this.regionList[7];
    if (!city) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(214,208,196,0.32)';
    ctx.lineWidth = 2 * r.camZoom;
    for (const dv of [-32, 34]) {
      const a = P(city.u - city.ru + 4, city.v + dv);
      const b = P(city.u + city.ru - 4, city.v + dv);
      if (a.x < -60 && b.x < -60) continue;
      if (a.x > W + 60 && b.x > W + 60) continue;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const u = city.u - 18 + (i % 3) * 18;
      const v = city.v - 22 + Math.floor(i / 3) * 44;
      const p = P(u, v);
      if (p.x < -30 || p.x > W + 30) continue;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 6 * r.camZoom, 3 * r.camZoom, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(52,50,46,0.5)';
      ctx.fill();
    }
    ctx.restore();
  }

  // 颜色微调辅助（让瓦片有自然变化）
  varyColor(color, factor) {
    if (color.startsWith('#')) {
      const hex = color.slice(1);
      let r = parseInt(hex.slice(0, 2), 16);
      let g = parseInt(hex.slice(2, 4), 16);
      let b = parseInt(hex.slice(4, 6), 16);
      
      if (factor >= 0) {
        r = Math.min(255, Math.floor(r + (255 - r) * factor));
        g = Math.min(255, Math.floor(g + (255 - g) * factor));
        b = Math.min(255, Math.floor(b + (255 - b) * factor));
      } else {
        r = Math.max(0, Math.floor(r * (1 + factor)));
        g = Math.max(0, Math.floor(g * (1 + factor)));
        b = Math.max(0, Math.floor(b * (1 + factor)));
      }
      
      return `rgb(${r},${g},${b})`;
    }
    return color;
  }
}

module.exports = { install(Target) {
  const src = WorldRender.prototype;
  const keys = Object.getOwnPropertyNames(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'constructor') Target.prototype[k] = src[k];
  }
} };
