// 由 renderer.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { TILE_W, TILE_H, Z_UNIT, PALETTE, clamp } = require('./rendererConsts.js');
// ============================================================
// 建筑外挂组件：空调 / 水塔 / 卫星锅 / 楼梯 / 栏杆 / 围栏 /
// 木箱 / 油桶 / 轮胎 / 警示条 / 雨棚
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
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
  },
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
  },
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
  },
  // 楼梯（台阶盒体）
  stairs(wx, wy, wz, dirX, dirY, steps, width, stepH, stepD, color) {
    for (let i = 0; i < steps; i++) {
      this.box(
        wx + dirX * stepD * i, wy + dirY * stepD * i,
        wz, width, stepD, stepH * (i + 1),
        color, { outline: this.shade(color, 0.55), outlineWidth: 0.9, shadowAO: false, rim: false }
      );
    }
  },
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
  },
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
  },
  // 木箱
  crate(wx, wy, wz, s, color = PALETTE.wood) {
    this.box(wx, wy, wz, s, s, s * 0.85, color, { outline: PALETTE.woodDark });
    // 十字板条
    this.wline(wx, wy, wz, [-s / 2 + 0.02, s / 2 + 0.01, s * 0.75], [s / 2 - 0.02, s / 2 + 0.01, s * 0.15],
      this.rgba(PALETTE.woodDark, 0.7), 1.2);
  },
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
  },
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
  },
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
  },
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
    });
  }
};
