// 由 renderer.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { TILE_W, TILE_H, Z_UNIT, PALETTE, clamp } = require('./rendererConsts.js');
// ============================================================
// 光影与特效：接触阴影 / 投影 / 沙地纹理 / 光晕 / 火焰 / 窗灯
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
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
  },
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
  },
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
  },
  // 沙地细颗粒纹理（无缝平铺，世界锁定）
  sandPattern() {
    if (this._sandPat !== undefined) return this._sandPat;
    const tex = this.sandTexture();
    if (!tex) { this._sandPat = null; return null; }
    try { this._sandPat = this.ctx.createPattern(tex, 'repeat'); }
    catch (e) { this._sandPat = null; }
    return this._sandPat;
  },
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
  },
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
  },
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
  },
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
  },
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
    });
  }
};
