// 由 worldRender.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI } = require('../../ui/uiTheme.js');
const { CONFIG } = require('../../engine/config.js');
const { NPC } = require('../../entities/npc.js');
const { PALETTE, TILE_W, TILE_H } = require('../../engine/renderer.js');
const { BOXY_BUILDINGS } = require('../worldConsts.js');
// ============================================================
// 地表基础绘制：水域 / 贴花 / 埋藏光点 / 大气层
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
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
  },
  // 地面血迹：世界锚定的贴花，3 分钟寿命，可反复叠加
  // 画在实体之前，车辆 / 丧尸经过时会盖在上面，形成“踩过血泊”的层次
  renderBloodStains(r) {
    const list = this.bloodStains;
    if (!list || !list.length) return;
    const ctx = r.ctx;
    const zoom = r.camZoom || 1;
    const W = r.width, H = r.height;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const p = r.worldToScreen(s.x, s.y, 0.015);
      if (p.x < -120 || p.x > W + 120 || p.y < -90 || p.y > H + 90) continue;
      const spr = this.decalSprite('blood' + (s.variant || 0), r);
      if (!spr) continue;
      const fade = Math.min(1, s.life / 15);   // 最后 15 秒淡出
      if (fade <= 0) continue;
      const w = Math.max(8, s.r * 112 * zoom);
      const h = w * (spr.h / spr.w);
      ctx.save();
      ctx.translate(p.x, p.y);
      if (s.flip) ctx.scale(-1, 1);
      ctx.globalAlpha = 0.92 * fade;
      ctx.drawImage(spr.cv, -w * 0.5, -h * 0.5, w, h);
      ctx.restore();
    }
  },
  // 地面贴花小图（一次性烘焙，之后每处只需一次 drawImage）
  decalSprite(kind, r) {
    this._decal = this._decal || {};
    const cached = this._decal[kind];
    if (cached) return cached.none ? null : cached;
    const R = 2;  // 2x 烘焙，缩放后依然清晰
    const defs = {
      stone: [14, 10], grass: [20, 16], crack: [24, 12],
      tire: [34, 12], rubble: [28, 18], oil: [28, 16],
      blood0: [56, 30], blood1: [48, 26], blood2: [62, 32]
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
    } else if (kind === 'blood0' || kind === 'blood1' || kind === 'blood2') {
      // 血腥喷溅：血泊 + 深色核心 + 飞散液滴 + 细长喷射痕
      const idx = kind === 'blood0' ? 0 : (kind === 'blood1' ? 1 : 2);
      let sd = 9173 + idx * 7919;
      const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
      c.fillStyle = 'rgba(96,10,10,0.78)';
      c.beginPath();
      c.ellipse(cx, cy, d[0] * 0.26, d[1] * 0.27, 0, 0, TAU);
      c.fill();
      c.fillStyle = 'rgba(56,4,8,0.72)';
      c.beginPath();
      c.ellipse(cx - d[0] * 0.03, cy + 1, d[0] * 0.14, d[1] * 0.15, 0, 0, TAU);
      c.fill();
      for (let k = 0; k < 14; k++) {
        const a = rnd() * TAU;
        const dist = (0.18 + rnd() * 0.4) * d[0];
        const rr = 0.7 + rnd() * 2.1;
        c.fillStyle = 'rgba(' + (68 + Math.floor(rnd() * 42)) + ',6,8,' +
          (0.5 + rnd() * 0.35).toFixed(2) + ')';
        c.beginPath();
        c.ellipse(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist * 0.55,
          rr, rr * 0.6, a, 0, TAU);
        c.fill();
      }
      c.strokeStyle = 'rgba(86,8,10,0.62)';
      for (let k = 0; k < 4; k++) {
        const a = -0.9 + rnd() * 1.8;
        c.lineWidth = 0.8 + rnd();
        c.beginPath();
        c.moveTo(cx, cy);
        c.lineTo(cx + Math.cos(a) * d[0] * 0.44, cy + Math.sin(a) * d[1] * 0.9);
        c.stroke();
      }
    }
    const out = { w: d[0], h: d[1], cv: cv };
    this._decal[kind] = out;
    return out;
  },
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
  },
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
    });
  }
};
