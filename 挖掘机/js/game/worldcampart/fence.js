// 由 worldCampArt.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI } = require('../../ui/uiTheme.js');
const { TILE_W, TILE_H } = require('../../engine/renderer.js');
// ============================================================
// 营地栅栏
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  // 营地铁丝网分件绘制（参与深度排序）：菱形网面 + 金属立柱 + 顶部刺铁丝
  drawFencePiece(r, piece) {
    // 栅栏是静态无动画的，烘焙成精灵后每段只需一次 drawImage
    const spr = this.fenceSprite(r, piece);
    if (spr && r.ctx.drawImage) {
      r.drawWorldSprite(spr, spr.bx, spr.by);
      return;
    }
    this.drawFenceArt(r, piece);
  },
  fenceSprite(r, piece) {
    if (!r.worldSprite) return null;
    const a = piece.a, b = piece.b;
    // 用相机局部坐标算包围盒（临时清零相机后投影四个角，避免网面被裁掉）
    const sx = r.camX, sy = r.camY, sw = r.width, sh = r.height;
    r.camX = 0; r.camY = 0; r.width = 0; r.height = 0;
    const a0 = r.worldToScreen(a.x, a.y, 0);
    const b0 = r.worldToScreen(b.x, b.y, 0);
    const a1 = r.worldToScreen(a.x, a.y, 1.7);
    const b1 = r.worldToScreen(b.x, b.y, 1.7);
    r.camX = sx; r.camY = sy; r.width = sw; r.height = sh;
    const minX = Math.min(a0.x, b0.x, a1.x, b1.x) - 5;
    const maxX = Math.max(a0.x, b0.x, a1.x, b1.x) + 5;
    const minY = Math.min(a0.y, b0.y, a1.y, b1.y) - 5;
    const maxY = Math.max(a0.y, b0.y, a1.y, b1.y) + 5;
    const bx = minX, by = minY, bw = maxX - minX, bh = maxY - minY;
    // 同长度 + 同朝向的栅栏共用一张精灵（加固城墙建成后换一张加粗版）
    const len = Math.round(Math.hypot(b.x - a.x, b.y - a.y) * 4);
    const dx = Math.round((b.x - a.x) * 4), dy = Math.round((b.y - a.y) * 4);
    const wall = this.shelter && this.shelter.modules && this.shelter.modules.wall;
    const key = 'fence|' + dx + '|' + dy + '|' + len + '|' + (wall && wall.built ? 1 : 0);
    const spr = r.worldSprite(key, bx, by, bw, bh, 6, (rr) => this.drawFenceArt(rr, piece));
    if (!spr) return null;
    return { canvas: spr.canvas, w: spr.w, h: spr.h, bx: bx, by: by };
  },
  drawFenceArt(r, piece) {
    const ctx = r.ctx;
    const z = r.camZoom;
    const a = piece.a, b = piece.b;
    // 加固城墙模块建成后：围栏整体加高、加粗，并在底部补一道混凝土矮墙
    const wall = this.shelter && this.shelter.modules && this.shelter.modules.wall;
    const reinforced = !!(wall && wall.built);
    const H0 = reinforced ? 0.34 : 0.08;   // 网面底高
    const H = reinforced ? 1.46 : 1.16;    // 网面顶高
    const postH = reinforced ? 1.76 : 1.42;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const P = (t, h) => r.worldToScreen(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, h);

    ctx.save();
    ctx.lineCap = 'round';

    // ---- 加固城墙：底部混凝土矮墙 ----
    if (reinforced) {
      const b0 = P(0, 0), b1 = P(1, 0), b2 = P(1, H0), b3 = P(0, H0);
      ctx.beginPath();
      ctx.moveTo(b0.x, b0.y); ctx.lineTo(b1.x, b1.y);
      ctx.lineTo(b2.x, b2.y); ctx.lineTo(b3.x, b3.y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(146,142,132,0.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(88,84,76,0.85)';
      ctx.lineWidth = Math.max(1, 1.6 * z);
      ctx.stroke();
    }

    // ---- 网面整体淡淡一层，给铁丝网“面”的密度感 ----
    const pA = P(0, H), pB = P(1, H), pC = P(1, H0), pD = P(0, H0);
    ctx.beginPath();
    ctx.moveTo(pA.x, pA.y); ctx.lineTo(pB.x, pB.y);
    ctx.lineTo(pC.x, pC.y); ctx.lineTo(pD.x, pD.y);
    ctx.closePath();
    ctx.fillStyle = reinforced ? 'rgba(190,200,206,0.16)' : 'rgba(190,200,206,0.09)';
    ctx.fill();

    // ---- 菱形交叉铁丝 ----
    const cols = Math.max(2, Math.round(len / 0.3));
    const run = Math.max(1, Math.round(cols * (H - H0) / len));
    ctx.strokeStyle = reinforced ? 'rgba(190,202,210,0.72)' : 'rgba(176,188,196,0.58)';
    ctx.lineWidth = Math.max(0.9, (reinforced ? 1.5 : 1.15) * z);
    ctx.beginPath();
    for (let i = 0; i + run <= cols; i++) {
      const t0 = i / cols, t1 = (i + run) / cols;
      let p = P(t0, H0), q = P(t1, H);
      ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y);
      p = P(t0, H); q = P(t1, H0);
      ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y);
    }
    ctx.stroke();

    // ---- 上下横杆 ----
    for (const h of [H0, H]) {
      const p1 = P(0, h), p2 = P(1, h);
      ctx.strokeStyle = '#3E484D';
      ctx.lineWidth = Math.max(1.4, 2.4 * z);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      ctx.strokeStyle = '#A3B0B7';
      ctx.lineWidth = Math.max(0.7, 1.1 * z);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y - 0.6 * z); ctx.lineTo(p2.x, p2.y - 0.6 * z); ctx.stroke();
    }

    // ---- 顶部双股刺铁丝 + 倒刺 ----
    for (const h of [H + 0.1, H + 0.2]) {
      const p1 = P(0, h), p2 = P(1, h);
      ctx.strokeStyle = 'rgba(206,214,218,0.75)';
      ctx.lineWidth = Math.max(0.6, 0.9 * z);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(214,222,226,0.7)';
    ctx.lineWidth = Math.max(0.5, 0.8 * z);
    ctx.beginPath();
    for (let i = 1; i < 6; i++) {
      const t = i / 6;
      const q1 = P(t, H - 0.04), q2 = P(t, H + 0.14);
      ctx.moveTo(q1.x - 2 * z, q1.y + 2 * z); ctx.lineTo(q2.x + 2 * z, q2.y - 2 * z);
      ctx.moveTo(q2.x - 2 * z, q2.y + 2 * z); ctx.lineTo(q1.x + 2 * z, q1.y - 2 * z);
    }
    ctx.stroke();

    // ---- 末端金属立柱 ----
    const base = r.worldToScreen(b.x, b.y, 0);
    const top = r.worldToScreen(b.x, b.y, postH);
    ctx.strokeStyle = '#3A4247';
    ctx.lineWidth = Math.max(1.6, 4.4 * z);
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    ctx.strokeStyle = '#8E9BA2';
    ctx.lineWidth = Math.max(0.8, 2.2 * z);
    ctx.beginPath();
    ctx.moveTo(base.x - 0.7 * z, base.y);
    ctx.lineTo(top.x - 0.7 * z, top.y);
    ctx.stroke();
    // 柱帽
    const cap = r.worldToScreen(b.x, b.y, postH + 0.05);
    ctx.beginPath();
    ctx.arc(cap.x, cap.y, Math.max(1.4, 2.6 * z), 0, Math.PI * 2);
    ctx.fillStyle = '#5C686E';
    ctx.fill();
    ctx.strokeStyle = '#2F363A';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }
    });
  }
};
