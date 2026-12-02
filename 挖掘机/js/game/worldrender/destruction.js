// 由 worldRender.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI } = require('../../ui/uiTheme.js');
const { CONFIG } = require('../../engine/config.js');
const { NPC } = require('../../entities/npc.js');
const { PALETTE, TILE_W, TILE_H } = require('../../engine/renderer.js');
const { BOXY_BUILDINGS } = require('../worldConsts.js');
// ============================================================
// 破坏特效绘制
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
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
    });
  }
};
