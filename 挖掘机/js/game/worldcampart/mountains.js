// 由 worldCampArt.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI } = require('../../ui/uiTheme.js');
const { TILE_W, TILE_H } = require('../../engine/renderer.js');
// ============================================================
// 营地背景山体与山脊
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  buildMountains() {
    const layers = [
      { u: -5.2,  depth: 2.4, base: 1.00, amp: 0.46,
        near: '#A8906E', far: '#6E5B41', top: '#CBB38C', trees: 8 },
      { u: -10.2, depth: 3.2, base: 2.85, amp: 1.00,
        near: '#97805F', far: '#5E4F3A', top: '#B69E7C', trees: 6 },
      { u: -16.4, depth: 4.8, base: 5.10, amp: 1.55,
        near: '#8C8068', far: '#574E3F', top: '#AA9D83', trees: 3 },
      { u: -24.5, depth: 6.6, base: 7.90, amp: 2.15,
        near: '#8C93A0', far: '#59616D', top: '#C3CCD8', trees: 0 }
    ];
    let seed = 90731;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

    // 山脊横向跨度覆盖整张放大后的地图（含视口余量）
    const vSpan = this.width * 1.15;
    const vStep = this.width > 100 ? 1.7 : 1.35;

    for (const L of layers) {
      L.phase = rnd() * 6.283;
      L.phase2 = rnd() * 6.283;
      L.pts = [];
      for (let v = -vSpan; v <= vSpan; v += vStep) {
        L.pts.push({ v: v, h: this.ridgeH(L, v) });
      }
      L.treeList = [];
      for (let i = 0; i < L.trees * 7 * this.scale; i++) {
        const v = -vSpan * 0.62 + rnd() * vSpan * 1.24;
        // 树根落在山脊线上，稍微往前一点，避免悬空
        const u = L.u - L.depth + rnd() * 0.55;
        L.treeList.push({
          x: (u + v) / 2, y: (u - v) / 2,
          z0: this.ridgeH(L, v) - 0.18,
          h: 0.9 + rnd() * 1.5,
          tone: rnd()
        });
      }
    }
    this.ridges = layers;

    // 山脚的大块岩体：让「山」读起来是岩石而不是沙丘
    this.crags = [];
    let cs = 24107;
    const crnd = () => { cs = (cs * 16807) % 2147483647; return cs / 2147483647; };
    const cragSpan = 14 * this.scale;
    for (let v = -cragSpan; v <= cragSpan; v += 4.2) {
      const u = -6.6 - crnd() * 1.4;
      const jv = v + (crnd() - 0.5) * 2.2;
      this.crags.push({
        x: (u + jv) / 2, y: (u - jv) / 2,
        r: 0.85 + crnd() * 0.75,
        h: 1.1 + crnd() * 1.5,
        tone: crnd()
      });
    }
  },
  // 山脊高度（v 是屏幕横向坐标）：宽峰 + 碎岩起伏，避免像一堵平滑的墙
  ridgeH(L, v) {
    const peak = Math.abs(Math.sin(v * 0.105 + L.phase));
    return L.base + L.amp * (
      0.55 * Math.pow(peak, 0.75) - 0.22 +
      0.22 * Math.sin(v * 0.47 + L.phase2) +
      0.10 * Math.sin(v * 1.9 + L.phase * 0.7)
    );
  },
  // 多层山脊：由远到近绘制，近层压住远层山脚，形成自然山势
  renderMountains(r) {
    const ctx = r.ctx;
    const W = r.width;

    for (let li = this.ridges.length - 1; li >= 0; li--) {
      const L = this.ridges[li];
      const topU = L.u - L.depth;
      const botU = li === 0 ? L.u : L.u + L.depth * 1.12;

      // ---- 坡面 ----
      for (let i = 0; i < L.pts.length - 1; i++) {
        const a = L.pts[i], b = L.pts[i + 1];
        const paT = r.worldToScreen((topU + a.v) / 2, (topU - a.v) / 2, a.h);
        const pbT = r.worldToScreen((topU + b.v) / 2, (topU - b.v) / 2, b.h);
        const paB = r.worldToScreen((botU + a.v) / 2, (botU - a.v) / 2, 0);
        const pbB = r.worldToScreen((botU + b.v) / 2, (botU - b.v) / 2, 0);
        if (paT.x < -120 && pbT.x < -120) continue;
        if (paT.x > W + 120 && pbT.x > W + 120) continue;

        const t = 0.5 + 0.5 * Math.sin(a.v * 0.17 + L.phase);
        ctx.beginPath();
        ctx.moveTo(paB.x, paB.y);
        ctx.lineTo(pbB.x, pbB.y);
        ctx.lineTo(pbT.x, pbT.y);
        ctx.lineTo(paT.x, paT.y);
        ctx.closePath();
        const g = ctx.createLinearGradient(0, paT.y, 0, paB.y);
        g.addColorStop(0, r.mix(L.top, '#FFF3DA', 0.08));
        g.addColorStop(0.32, r.mix(L.near, L.far, 0.12 + t * 0.34));
        g.addColorStop(1, L.far);
        ctx.fillStyle = g;
        ctx.fill();

        // 岩层横纹
        if (i % 3 === 0) {
          ctx.strokeStyle = 'rgba(58,48,36,0.15)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(paB.x, paB.y);
          ctx.lineTo(paT.x + (pbT.x - paT.x) * 0.18, paT.y);
          ctx.stroke();
        }
      }

      // ---- 顶脊亮边 ----
      ctx.beginPath();
      for (let i = 0; i < L.pts.length; i++) {
        const a = L.pts[i];
        const p = r.worldToScreen((topU + a.v) / 2, (topU - a.v) / 2, a.h);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = 'rgba(255,245,222,' + Math.max(0.08, 0.34 - li * 0.06) + ')';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // ---- 树线 ----
      for (const t of L.treeList) this.drawRidgeTree(r, t);

      // ---- 最近一层：山脚岩体 ----
      if (li === 0) {
        for (const c of this.crags) this.drawCrag(r, c);
      }

      // ---- 最近一层的山脚碎石带（打散笔直的接缝） ----
      if (li === 0) {
        for (let v = -26; v <= 26; v += 2.0) {
          const jv = v + Math.sin(v * 3.1) * 0.55;
          const u = L.u - 0.15 + (Math.sin(v * 5.3) + 1) * 0.3;
          const wxv = (u + jv) / 2, wyv = (u - jv) / 2;
          const p = r.worldToScreen(wxv, wyv, 0);
          if (p.x < -40 || p.x > W + 40) continue;
          const sc = 0.62 + (Math.sin(v * 7.7) + 1) * 0.3;
          const rr = 13 * sc * r.camZoom;
          r.shadow(wxv, wyv, 0.3 * sc, 0.22 * sc, 0.32);
          ctx.beginPath();
          ctx.ellipse(p.x, p.y - rr * 0.3, rr, rr * 0.64, 0, 0, Math.PI * 2);
          const gr = ctx.createLinearGradient(p.x, p.y - rr, p.x, p.y + rr * 0.3);
          gr.addColorStop(0, '#B6A283');
          gr.addColorStop(1, '#756349');
          ctx.fillStyle = gr;
          ctx.fill();
          ctx.strokeStyle = 'rgba(58,46,32,0.45)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }
    }
  },
  // 山脚岩块：暗面 + 受光亮面 + 底部压暗，读作岩石而不是沙丘
  drawCrag(r, c) {
    const ctx = r.ctx;
    const z = r.camZoom;
    const p = r.worldToScreen(c.x, c.y, 0);
    if (p.x < -80 || p.x > r.width + 80 || p.y < -180 || p.y > r.height + 80) return;
    const R = c.r * 30 * z;
    const Hh = c.h * 44 * z;
    const light = c.tone > 0.5 ? '#BCA886' : '#B09C7C';
    const mid = c.tone > 0.5 ? '#8E7B5D' : '#857254';
    const dark = '#5F4E36';

    r.shadow(c.x, c.y, c.r * 0.95, c.r * 0.62, 0.34);

    ctx.save();
    // 暗面主体
    ctx.beginPath();
    ctx.moveTo(p.x - R, p.y);
    ctx.lineTo(p.x - R * 0.62, p.y - Hh * 0.72);
    ctx.lineTo(p.x - R * 0.12, p.y - Hh);
    ctx.lineTo(p.x + R * 0.55, p.y - Hh * 0.66);
    ctx.lineTo(p.x + R, p.y - Hh * 0.06);
    ctx.closePath();
    ctx.fillStyle = mid;
    ctx.fill();
    // 左侧受光亮面
    ctx.beginPath();
    ctx.moveTo(p.x - R, p.y);
    ctx.lineTo(p.x - R * 0.62, p.y - Hh * 0.72);
    ctx.lineTo(p.x - R * 0.12, p.y - Hh);
    ctx.lineTo(p.x - R * 0.02, p.y - Hh * 0.32);
    ctx.closePath();
    ctx.fillStyle = light;
    ctx.fill();
    // 底部压暗
    ctx.beginPath();
    ctx.moveTo(p.x - R, p.y);
    ctx.lineTo(p.x - R * 0.02, p.y - Hh * 0.32);
    ctx.lineTo(p.x + R, p.y - Hh * 0.06);
    ctx.lineTo(p.x + R * 0.42, p.y + R * 0.14);
    ctx.closePath();
    ctx.fillStyle = dark;
    ctx.globalAlpha = 0.5;
    ctx.fill();
    ctx.globalAlpha = 1;
    // 顶棱高光
    ctx.beginPath();
    ctx.moveTo(p.x - R * 0.62, p.y - Hh * 0.72);
    ctx.lineTo(p.x - R * 0.12, p.y - Hh);
    ctx.strokeStyle = 'rgba(255,244,222,0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  },
  // 山脊上的针叶树
  drawRidgeTree(r, t) {
    const ctx = r.ctx;
    const W = r.width, H = r.height;
    const z = r.camZoom;
    const b = r.worldToScreen(t.x, t.y, t.z0 || 0);
    if (b.x < -60 || b.x > W + 60 || b.y < -240 || b.y > H + 60) return;
    const hp = t.h * 34 * z;
    const wp = hp * 0.42;
    const dark = t.tone > 0.5 ? '#2F4735' : '#354E3A';
    const mid = t.tone > 0.5 ? '#3A563F' : '#405B44';
    const lit = t.tone > 0.5 ? '#47654A' : '#4E6B4F';
    ctx.save();
    ctx.strokeStyle = '#43331F';
    ctx.lineWidth = Math.max(1, 1.8 * z);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x, b.y - hp * 0.3);
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const yy = b.y - hp * (0.22 + i * 0.24);
      const ww = wp * (1 - i * 0.24);
      const hh = hp * 0.48;
      ctx.beginPath();
      ctx.moveTo(b.x, yy - hh);
      ctx.lineTo(b.x + ww, yy);
      ctx.lineTo(b.x - ww, yy);
      ctx.closePath();
      ctx.fillStyle = i === 0 ? dark : (i === 1 ? mid : lit);
      ctx.fill();
    }
    ctx.restore();
  }
    });
  }
};
