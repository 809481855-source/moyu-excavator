// 由 login.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI } = require('../uiTheme.js');
const { CONFIG, GameState } = require('../../engine/config.js');
const { World } = require('../../game/world.js');
const Accounts = require('../../engine/accounts.js');
const { C, pad2, fmtTime, fmtDuration, fmtShortTime, KB_ROWS } = require('./shared.js');
// ============================================================
// 登录界面通用美术：背景 / 沙丘 / 挖掘机剪影 / 面板与控件
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  // ========================================================
  // 通用绘制：背景 / 面板 / 按钮 / 输入框
  // ========================================================
  drawLoginBackdrop(ctx, W, H) {
    const t = this.loginT || 0;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0D0B14');
    sky.addColorStop(0.22, '#221726');
    sky.addColorStop(0.4, '#4A2830');
    sky.addColorStop(0.55, '#8E4B2E');
    sky.addColorStop(0.68, '#B96A36');
    sky.addColorStop(0.8, '#5E331F');
    sky.addColorStop(1, '#150D08');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // 落日（半沉在地平线上，露出暖色光晕）
    const sunX = 152, sunY = 346, sunR = 54;
    const glow = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 250);
    glow.addColorStop(0, 'rgba(255,226,170,0.92)');
    glow.addColorStop(0.25, 'rgba(255,164,92,0.4)');
    glow.addColorStop(1, 'rgba(255,120,60,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,220,166,0.92)';
    ctx.fill();

    // 高空薄云
    for (let i = 0; i < 3; i++) {
      const y = 118 + i * 72;
      const g = ctx.createLinearGradient(0, y - 12, 0, y + 12);
      g.addColorStop(0, 'rgba(255,190,140,0)');
      g.addColorStop(0.5, 'rgba(255,190,140,0.16)');
      g.addColorStop(1, 'rgba(255,190,140,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y - 12, W, 24);
    }

    // 沙丘（底部）
    this.drawDune(ctx, W, H, H * 0.80, H * 0.075, 0.0034, 'rgba(58,31,21,0.96)', 0.8);
    this.drawDune(ctx, W, H, H * 0.865, H * 0.10, 0.0026, 'rgba(38,20,14,1)', 2.4);
    this.drawDune(ctx, W, H, H * 0.94, H * 0.12, 0.0018, 'rgba(22,12,8,1)', 4.1);

    // 挖掘机剪影
    this.drawExcavatorSilhouette(ctx, 148, 1238, 1.0);

    // 浮尘
    for (let i = 0; i < 26; i++) {
      const sp = 0.25 + (i % 5) * 0.06;
      const x = ((i * 137 + t * 26 * sp) % (W + 60)) - 30;
      const y = H * 0.42 + Math.sin(t * 0.7 + i * 1.7) * 26 + (i % 7) * 42;
      const a = 0.05 + (i % 4) * 0.025;
      ctx.beginPath();
      ctx.arc(x, y, 1.2 + (i % 3) * 0.7, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,214,150,' + a + ')';
      ctx.fill();
    }

    // 四角压暗
    const vg = ctx.createRadialGradient(W / 2, H * 0.46, H * 0.2, W / 2, H * 0.5, H * 0.86);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  },
  drawDune(ctx, W, H, baseY, amp, freq, color, phase) {
    ctx.beginPath();
    ctx.moveTo(-4, H);
    ctx.lineTo(-4, baseY);
    for (let x = -4; x <= W + 4; x += 12) {
      const y = baseY - Math.sin(x * freq + phase) * amp - Math.sin(x * freq * 2.7 + phase) * amp * 0.22;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W + 4, H);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  },
  drawExcavatorSilhouette(ctx, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(14,9,6,0.96)';
    // 履带
    ctx.beginPath();
    ctx.ellipse(0, 0, 74, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    // 车体
    this.roundRectPath(ctx, -54, -64, 116, 48, 10);
    ctx.fill();
    // 驾驶室
    this.roundRectPath(ctx, -30, -104, 62, 46, 8);
    ctx.fill();
    // 大臂
    ctx.lineWidth = 15;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(14,9,6,0.96)';
    ctx.beginPath();
    ctx.moveTo(34, -86);
    ctx.lineTo(104, -128);
    ctx.lineTo(150, -74);
    ctx.stroke();
    // 铲斗
    ctx.beginPath();
    ctx.moveTo(140, -74);
    ctx.lineTo(168, -62);
    ctx.lineTo(152, -34);
    ctx.lineTo(130, -50);
    ctx.closePath();
    ctx.fill();
    // 轮廓亮边
    ctx.strokeStyle = 'rgba(232,150,86,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(34, -94);
    ctx.lineTo(104, -136);
    ctx.lineTo(150, -82);
    ctx.stroke();
    ctx.restore();
  },
  roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  },
  drawPanel(px, py, pw, ph, title, sub) {
    const r = this.renderer, ctx = this.ctx;
    const phone = UI.isPhone();
    const headH = phone ? 124 : 104;
    r.roundRect(px + 4, py + 6, pw, ph, 26, 'rgba(8,5,3,0.28)');
    r.roundRect(px, py, pw, ph, 26, C.cream, '#B99A6C', 2.6);
    r.roundRect(px, py, pw, headH, 26, C.brown);
    ctx.fillStyle = C.brown;
    ctx.fillRect(px, py + headH - 28, pw, 28);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(phone ? 26 : 30, true);
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText(title, px + 32, py + (phone ? 46 : 44));
    if (sub) {
      ctx.font = UI.font(phone ? 14 : 13);
      ctx.fillStyle = '#C7A981';
      ctx.fillText(sub, px + 32, py + (phone ? 90 : 76));
    }
    // 顶部金色细线
    ctx.fillStyle = 'rgba(232,178,60,0.85)';
    ctx.fillRect(px + 26, py + headH - 6, pw - 52, 2);
  },
  drawCloseButton(x, y, size, id) {
    const r = this.renderer, ctx = this.ctx;
    const pressed = this.pressed(id);
    r.roundRect(x, y + (pressed ? 2 : 0), size, size, 12,
      'rgba(255,255,255,0.14)', 'rgba(255,255,255,0.38)', 1.5);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(24, true, 'sans-serif');
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('✕', x + size / 2, y + size / 2 + 1);
    this.loginHits.push({ id, x, y, w: size, h: size });
  },
  drawButton(x, y, w, h, id, label, kind, fontSize) {
    const r = this.renderer, ctx = this.ctx;
    const pressed = this.pressed(id);
    const dy = pressed ? 2 : 0;
    const yy = y + dy;
    let fill, stroke, color, fs = fontSize || 20;
    if (kind === 'primary') {
      const g = ctx.createLinearGradient(0, yy, 0, yy + h);
      g.addColorStop(0, pressed ? '#E7B84E' : '#F6CE6E');
      g.addColorStop(1, pressed ? '#C98A20' : '#DFA02E');
      fill = g; stroke = '#8A6A44'; color = '#33230F';
    } else if (kind === 'danger') {
      fill = pressed ? '#A03626' : '#C34A34'; stroke = '#7E2A1E'; color = '#FFF3EA';
    } else if (kind === 'header') {
      fill = pressed ? 'rgba(232,178,60,0.3)' : 'rgba(232,178,60,0.16)';
      stroke = 'rgba(232,178,60,0.85)'; color = '#F1D79A';
    } else if (kind === 'ghost') {
      fill = pressed ? 'rgba(138,106,68,0.22)' : 'rgba(138,106,68,0.1)';
      stroke = 'rgba(138,106,68,0.55)'; color = C.brown2;
    } else {
      fill = pressed ? '#E4D3B2' : C.cream2;
      stroke = 'rgba(138,106,68,0.6)'; color = '#4A3620';
    }
    r.roundRect(x, yy, w, h, Math.min(20, h / 2), fill, stroke, 2.2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(fs, true, '"PingFang SC", sans-serif');
    ctx.fillStyle = color;
    ctx.fillText(label, x + w / 2, yy + h / 2 + 1);
    this.loginHits.push({ id, x, y, w, h });
  },
  drawInput(x, y, w, h, id, icon, value, placeholder, isPass) {
    const r = this.renderer, ctx = this.ctx;
    const phone = UI.isPhone();
    const focused = this.login.focus === id;
    r.roundRect(x, y, w, h, 16, focused ? C.cream3 : 'rgba(255,255,255,0.84)',
      focused ? C.gold : 'rgba(138,106,68,0.55)', focused ? 2.6 : 1.6);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const iconX = x + (phone ? 24 : 20);
    const textX = x + (phone ? 72 : 58);
    ctx.font = UI.font(phone ? 24 : 20, false, 'sans-serif');
    ctx.fillStyle = '#8A6A44';
    ctx.fillText(icon, iconX, y + h / 2 + 1);

    if (!value) {
      ctx.font = UI.font(phone ? 20 : 17);
      ctx.fillStyle = '#8A7050';
      UI.fit(ctx, placeholder, w - (textX - x) - (phone ? 60 : 52), phone ? 20 : 17);
      ctx.fillText(placeholder, textX, y + h / 2 + 1);
    } else {
      const show = isPass ? new Array(value.length + 1).join('●') : value;
      ctx.fillStyle = C.ink;
      ctx.font = UI.font(phone ? 24 : 21, true);
      UI.fit(ctx, show, w - (textX - x) - (phone ? 60 : 52), phone ? 24 : 21, true);
      ctx.fillText(show, textX, y + h / 2 + 1);
      if (focused) {
        const tw = Math.min(ctx.measureText(show).width, w - (textX - x) - 52);
        if (Math.floor(this.loginT * 2) % 2 === 0) {
          ctx.fillStyle = C.goldDark;
          ctx.fillRect(textX + tw + 2, y + h / 2 - (phone ? 16 : 13), 2.6, phone ? 32 : 26);
        }
      }
    }
    ctx.textAlign = 'right';
    ctx.font = UI.font(phone ? 20 : 16);
    ctx.fillStyle = focused ? C.goldDark : '#8A7050';
    ctx.fillText('✎', x + w - (phone ? 26 : 22), y + h / 2 + 1);
    this.loginHits.push({ id, x, y, w, h });
  },
  drawCheckbox(x, y, size, checked, id) {
    const r = this.renderer, ctx = this.ctx;
    const pressed = this.pressed(id);
    r.roundRect(x, y + (pressed ? 2 : 0), size, size, 13,
      checked ? 'rgba(232,178,60,0.24)' : 'rgba(255,255,255,0.86)',
      checked ? C.gold : 'rgba(138,106,68,0.6)', 2.2);
    if (checked) {
      ctx.strokeStyle = C.goldDark;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x + size * 0.26, y + size * 0.52);
      ctx.lineTo(x + size * 0.44, y + size * 0.7);
      ctx.lineTo(x + size * 0.76, y + size * 0.32);
      ctx.stroke();
    }
    this.loginHits.push({ id, x, y, w: size, h: size });
  }
    });
  }
};

