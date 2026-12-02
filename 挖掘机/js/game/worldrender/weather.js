// 由 worldRender.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI } = require('../../ui/uiTheme.js');
const { CONFIG } = require('../../engine/config.js');
const { NPC } = require('../../entities/npc.js');
const { PALETTE, TILE_W, TILE_H } = require('../../engine/renderer.js');
const { BOXY_BUILDINGS } = require('../worldConsts.js');
// ============================================================
// 夜间灯光与天气表现
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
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
  },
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
    });
  }
};
