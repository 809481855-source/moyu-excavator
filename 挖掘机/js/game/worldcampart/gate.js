// 由 worldCampArt.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI } = require('../../ui/uiTheme.js');
const { TILE_W, TILE_H } = require('../../engine/renderer.js');
// ============================================================
// 营地大门 / 加油点 / 塔台与门柱
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  // 大门门柱：金属门柱 + 混凝土基座，顶端挂灯
  // ============================================================
  // 营地自动门：两扇金属推拉门叶
  // ============================================================
  drawCampGate(r) {
    const c = this.camp;
    if (!c || !c.gateA || !c.gateB) return;
    const open = Math.max(0, Math.min(1, this.gateOpen || 0));
    this.drawGateLeaf(r, c.gate, c.gateA, open);
    this.drawGateLeaf(r, c.gate, c.gateB, open);
    // 地面门槛警戒线
    if (open < 0.15) {
      const a = c.gateA, b = c.gateB;
      r.wline(0, 0, 0, [a.x, a.y, 0.05], [b.x, b.y, 0.05], 'rgba(220,180,60,0.75)', 2.2);
      r.wline(0, 0, 0, [a.x, a.y, 0.06], [b.x, b.y, 0.06], 'rgba(30,26,20,0.5)', 0.9);
    }
  },
  drawGateLeaf(r, G, P, open) {
    const dx = P.x - G.x, dy = P.y - G.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) return;
    const ux = dx / len, uy = dy / len;
    const t = open * (len - 0.05);
    const ix = G.x + ux * t, iy = G.y + uy * t;
    const ox = G.x + ux * (t + len), oy = G.y + uy * (t + len);
    const H = 1.72, Z0 = 0.24;
    const line = (x1, y1, z1, x2, y2, z2, col, w) =>
      r.wline(0, 0, 0, [x1, y1, z1], [x2, y2, z2], col, w);

    // 上下横梁
    line(ix, iy, Z0, ox, oy, Z0, '#3C464B', 3.4);
    line(ix, iy, H, ox, oy, H, '#465258', 3.2);
    line(ix, iy, H + 0.05, ox, oy, H + 0.05, 'rgba(180,196,202,0.5)', 1.2);
    // 竖栅
    for (let i = 0; i <= 6; i++) {
      const f = i / 6;
      const x = ix + (ox - ix) * f, y = iy + (oy - iy) * f;
      line(x, y, Z0, x, y, H, '#394348', 1.5);
    }
    // 中横杆 + 斜撑
    line(ix, iy, H * 0.55, ox, oy, H * 0.55, '#394348', 1.2);
    line(ix, iy, Z0 + 0.05, ox, oy, H - 0.05, 'rgba(92,104,110,0.85)', 1.3);
    // 门叶内侧的红色反光条，夜间更容易看清门是否关闭
    if (open < 0.4) {
      const a = 0.18 + open * 0.4;
      line(ix + (ox - ix) * a, iy + (oy - iy) * a, H * 0.68,
        ix + (ox - ix) * (a + 0.12), iy + (oy - iy) * (a + 0.12), H * 0.68,
        'rgba(224,74,58,0.85)', 2.4);
    }
  },
  // ============================================================
  // 营地加油点：油泵 + 标牌
  // ============================================================
  drawFuelPoint(r) {
    const p = this.fuelPoint;
    if (!p) return;
    const x = p.x, y = p.y;
    r.shadow(x, y, 1.15, 0.85, 0.42, 0);
    // 混凝土台
    r.box(x, y, 0, 1.6, 1.05, 0.12, '#8C8578', { outline: '#5E5A50', outlineWidth: 1 });
    // 加油机
    r.box(x - 0.32, y, 0.12, 0.56, 0.44, 1.0, '#D8B24C', { outline: '#8A6A1E' });
    r.box(x - 0.32, y, 0.78, 0.42, 0.05, 0.22, '#2A2620', { outline: '#141210', outlineWidth: 0.6, shadowAO: false });
    r.box(x + 0.32, y, 0.12, 0.46, 0.4, 0.62, '#B84A3A', { outline: '#7A2E26' });
    // 油管
    r.wline(x - 0.05, y + 0.26, 0.8, [0, 0, 0], [0.32, 0.42, -0.28], '#26261F', 2.4);
    // 标牌
    r.wline(x + 0.78, y - 0.58, 0, [0, 0, 0], [0, 0, 1.95], '#6E6A62', 2.2);
    r.box(x + 0.78, y - 0.58, 1.95, 0.94, 0.12, 0.58, '#3B2A1C', { outline: '#1F1710' });
    // 指示文字
    const lp = r.worldToScreen(x + 0.78, y - 0.6, 2.24);
    const ctx = r.ctx, z = r.camZoom;
    ctx.save();
    ctx.font = UI.font(Math.round(11 * z), true, '"PingFang SC", sans-serif');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFD86A';
    ctx.fillText('⛽ 加油', lp.x, lp.y);
    ctx.restore();
    if (r.nightK > 0.25) r.windowGlow(x + 0.78, y - 0.6, 2.15, 1.2);
  },
  // 眺望塔曳光弹 / 枪口闪光 / 命中火花（每发只活 0.12 秒）
  drawTowerShot(r, sh) {
    const ctx = r.ctx;
    const z = r.camZoom;
    const k = Math.max(0, sh.life / (sh.max || 0.12));
    const a = r.worldToScreen(sh.x0, sh.y0, sh.z0);
    const b = r.worldToScreen(sh.x1, sh.y1, 0.75);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // 曳光弹
    ctx.strokeStyle = 'rgba(255,232,150,' + (0.9 * k) + ')';
    ctx.lineWidth = 2.2 * z;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    // 枪口闪光
    const r1 = 15 * z;
    const g1 = ctx.createRadialGradient(a.x, a.y, 0, a.x, a.y, r1);
    g1.addColorStop(0, 'rgba(255,244,190,' + (0.95 * k) + ')');
    g1.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = g1;
    ctx.beginPath();
    ctx.arc(a.x, a.y, r1, 0, Math.PI * 2);
    ctx.fill();
    // 命中火花
    const r2 = 9 * z;
    const g2 = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, r2);
    g2.addColorStop(0, 'rgba(255,214,120,' + (0.85 * k) + ')');
    g2.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = g2;
    ctx.beginPath();
    ctx.arc(b.x, b.y, r2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  },
  drawGatePost(r, g) {
    const ctx = r.ctx;
    const z = r.camZoom;
    const base = r.worldToScreen(g.x, g.y, 0);
    const top = r.worldToScreen(g.x, g.y, 1.95);
    ctx.save();
    ctx.lineCap = 'round';
    // 混凝土基座
    const fb = r.worldToScreen(g.x, g.y, 0.18);
    ctx.fillStyle = '#9B958A';
    ctx.beginPath();
    ctx.ellipse(base.x, fb.y, 7 * z, 3.6 * z, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6E685E';
    ctx.lineWidth = 1;
    ctx.stroke();
    // 金属柱身
    ctx.strokeStyle = '#2E363B';
    ctx.lineWidth = 6.5 * z;
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    ctx.strokeStyle = '#96A3AA';
    ctx.lineWidth = 4.0 * z;
    ctx.beginPath();
    ctx.moveTo(base.x - 0.9 * z, base.y);
    ctx.lineTo(top.x - 0.9 * z, top.y);
    ctx.stroke();
    // 柱顶的刺铁丝箍
    const hoop = r.worldToScreen(g.x, g.y, 1.72);
    ctx.strokeStyle = 'rgba(214,222,226,0.8)';
    ctx.lineWidth = Math.max(0.8, 1.1 * z);
    ctx.beginPath();
    ctx.ellipse(hoop.x, hoop.y, 4.2 * z, 1.9 * z, 0, 0, Math.PI * 2);
    ctx.stroke();
    // 挂灯：绿色=已开，红色闪烁=识别到丧尸且关闭，琥珀=待机/动作中
    const lp = r.worldToScreen(g.x, g.y, 2.1);
    let lamp = '#FFE9A8';
    if ((this.gateOpen || 0) > 0.85) lamp = '#8FE38A';
    else if ((this.gateZombies || 0) > 0) {
      lamp = (Math.sin((this.clock || 0) * 9) > 0) ? '#FF5A4A' : '#7A2E26';
    }
    ctx.beginPath();
    ctx.arc(lp.x, lp.y, 4.4 * z, 0, Math.PI * 2);
    ctx.fillStyle = lamp;
    ctx.fill();
    ctx.strokeStyle = '#4A3220';
    ctx.lineWidth = 1.4 * z;
    ctx.stroke();
    ctx.restore();
  }
    });
  }
};
