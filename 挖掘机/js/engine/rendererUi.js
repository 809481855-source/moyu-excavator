// 由 renderer.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI } = require('../ui/uiTheme.js');
const { PALETTE, clamp } = require('./rendererConsts.js');
// ============================================================
// 世界锚定 UI 与背面补全：标签 / 血条 / 圆角框 / 气泡 / 后立面
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  // ==========================================================
  // 旋转建筑的背立面补全
  // 只在建筑的背面/左面朝向相机时，为这些原本没有装饰的墙
  // 补上窗户、通风口、落水管和墙缝，避免转到背面看到“假墙”。
  // 只画当前可见的两面，旋转回正面时不产生任何额外开销。
  // ==========================================================
  backFacadeDetail(cx, cy, hsx, hsy, rot, height, alsoRight) {
    if (!hsx || !hsy) return;
    const c = Math.cos(rot || 0), sn = Math.sin(rot || 0);
    const H = Math.max(1.0, height || 1.5);
    // 等距相机可见 +x/+y 面：本地 -v 面可见条件 sn-c>0，-u 面 -c-sn>0，+u 面 c+sn>0
    if (sn - c > 0.02) this._facadeWall(cx, cy, hsx, hsy, rot, 'v-', H, false);
    if (-c - sn > 0.02) this._facadeWall(cx, cy, hsx, hsy, rot, 'u-', H, false);
    // 右侧墙：0°/90° 时朝向相机。只在建筑本身没有右侧细节时补一扇高窗
    if (alsoRight && c + sn > 0.02) this._facadeWall(cx, cy, hsx, hsy, rot, 'u+', H, true);
  },
  _facadeWall(cx, cy, hsx, hsy, rot, face, H, high) {
    const c = Math.cos(rot), sn = Math.sin(rot);
    const isV = face[0] === 'v';
    const sign = face[1] === '+' ? 1 : -1;
    const half = isV ? hsy : hsx;
    const width = (isV ? hsx : hsy) * 2;
    const off = 0.008;
    const W = (u, v, z) => [cx + u * c - v * sn, cy + u * sn + v * c, z];
    // 沿墙面取点：u 为墙面横向位置，o 为离墙外扩距离
    const P = (u, z, o) => isV
      ? W(u, sign * (half + o), z)
      : W(sign * (half + o), u, z);
    const rect = (u1, u2, z1, z2, o, color) => {
      this.wpoly(0, 0, 0, [P(u1, z1, o), P(u2, z1, o), P(u2, z2, o), P(u1, z2, o)], color);
    };
    const line = (u1, u2, z, color, lw) => {
      this.wline(0, 0, 0, P(u1, z, off), P(u2, z, off), color, lw);
    };

    if (high) {
      // 右侧墙只补一扇高处的小窗 + 一道接缝，避免压住地面道具
      line(-width * 0.42, width * 0.42, H * 0.4, 'rgba(38,26,16,0.13)', 1);
      const ww = Math.min(0.5, width * 0.2);
      const wh = Math.min(0.34, Math.max(0.22, H * 0.2));
      const u0 = -width * 0.16;
      const z0 = Math.min(H - wh - 0.14, Math.max(0.72, H * 0.58));
      if (z0 > 0.4 && ww > 0.16) {
        rect(u0 - ww / 2 - 0.045, u0 + ww / 2 + 0.045, z0 - 0.04, z0 + wh + 0.04, off, '#3A2C20');
        rect(u0 - ww / 2, u0 + ww / 2, z0, z0 + wh, off + 0.004, '#45616F');
        rect(u0 - ww / 2, u0 + ww / 2, z0 + wh * 0.52, z0 + wh, off + 0.008, 'rgba(140,188,206,0.5)');
        rect(u0 - ww / 2 - 0.05, u0 + ww / 2 + 0.05, z0 - 0.075, z0 - 0.035, off, 'rgba(238,228,208,0.32)');
      }
      return;
    }

    // 墙板接缝
    line(-width * 0.46, width * 0.46, H * 0.62, 'rgba(38,26,16,0.16)', 1);
    line(-width * 0.46, width * 0.46, H * 0.31, 'rgba(38,26,16,0.11)', 1);

    // 小窗
    const ww = Math.min(0.56, width * 0.24);
    const wh = Math.min(0.4, Math.max(0.24, H * 0.26));
    const u0 = -width * 0.2;
    const z0 = Math.min(H - wh - 0.16, Math.max(0.5, H * 0.4));
    if (z0 > 0.35 && ww > 0.16) {
      rect(u0 - ww / 2 - 0.045, u0 + ww / 2 + 0.045, z0 - 0.04, z0 + wh + 0.04, off, '#3A2C20');
      rect(u0 - ww / 2, u0 + ww / 2, z0, z0 + wh, off + 0.004, '#45616F');
      rect(u0 - ww / 2, u0 + ww / 2, z0 + wh * 0.52, z0 + wh, off + 0.008, 'rgba(140,188,206,0.5)');
      rect(u0 - ww / 2 - 0.05, u0 + ww / 2 + 0.05, z0 - 0.075, z0 - 0.035, off, 'rgba(238,228,208,0.32)');
    }

    // 通风口
    const vw = Math.min(0.26, width * 0.12);
    const vu = width * 0.3;
    rect(vu - vw / 2, vu + vw / 2, 0.34, 0.46, off, '#4A4E50');
    for (let i = 0; i < 3; i++) {
      line(vu - vw * 0.36, vu + vw * 0.36, 0.365 + i * 0.032, 'rgba(158,168,172,0.42)', 1);
    }

    // 落水管
    const pu = width * 0.43;
    this.wline(0, 0, 0, P(pu, 0.1, off), P(pu, H * 0.9, off), 'rgba(50,56,58,0.55)', 2);
  },
  // ==========================================================
  // UI 辅助（世界锚定）
  // ==========================================================
  label(wx, wy, wz, text, color = '#fff', size = 13, outline = '#2B1A0E') {
    const ctx = this.ctx;
    const p = this.worldToScreen(wx, wy, wz);
    ctx.save();
    ctx.font = UI.font(size, true, '"PingFang SC", sans-serif');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 4;
    ctx.strokeText(text, p.x, p.y);
    ctx.fillStyle = color;
    ctx.fillText(text, p.x, p.y);
    ctx.restore();
  },
  healthBar(wx, wy, wz, cur, max, width = 46) {
    const ctx = this.ctx;
    const p = this.worldToScreen(wx, wy, wz);
    const x = p.x - width / 2, y = p.y - 26, h = 7;

    ctx.save();
    // 外框
    this.roundRect(x - 2, y - 2, width + 4, h + 4, 4, 'rgba(26,16,8,0.85)', 'rgba(255,240,210,0.35)', 1);
    ctx.fillStyle = 'rgba(30,20,12,0.9)';
    ctx.fillRect(x, y, width, h);

    const ratio = clamp(cur / max, 0, 1);
    const col = ratio > 0.55 ? '#6EC25A' : ratio > 0.28 ? '#F0B23C' : '#E15241';
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, this.lighten(col, 0.28));
    g.addColorStop(1, col);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, width * ratio, h);
    ctx.restore();
  },
  roundRect(x, y, w, h, r, fill, stroke, lw) {
    const ctx = this.ctx;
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
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
  },
  // 世界锚定气泡（参考图那种带倒计时的圆角气泡）
  bubble(wx, wy, wz, icon, text, progress) {
    const ctx = this.ctx;
    const p = this.worldToScreen(wx, wy, wz);
    const phone = UI.isPhone();
    const w = phone ? 104 : 62, h = phone ? 60 : 44;
    const x = p.x - w / 2, y = p.y - h - 16;
    const iconR = phone ? 13 : 10;
    const iconCX = x + (phone ? 24 : 17), iconCY = y + (phone ? 24 : 17);

    ctx.save();
    // 小尾巴
    ctx.beginPath();
    ctx.moveTo(p.x - 7, y + h - 1);
    ctx.lineTo(p.x, p.y - 2);
    ctx.lineTo(p.x + 7, y + h - 1);
    ctx.closePath();
    ctx.fillStyle = 'rgba(250,246,236,0.97)';
    ctx.fill();

    // 主体
    this.roundRect(x, y, w, h, 12, 'rgba(250,246,236,0.97)', 'rgba(60,40,22,0.85)', 2);

    // 图标底圆
    ctx.beginPath();
    ctx.arc(iconCX, iconCY, iconR, 0, Math.PI * 2);
    ctx.fillStyle = '#5B4B8A';
    ctx.fill();
    ctx.font = UI.font(phone ? 16 : 13, false, 'sans-serif');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.fillText(icon, iconCX, iconCY + 1);

    // 文字
    const textX = x + (phone ? 52 : 40);
    const maxTW = w - (phone ? 64 : 46);
    UI.fit(ctx, text, maxTW, phone ? 17 : 15, true, 'sans-serif');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#33261A';
    ctx.fillText(text, textX, y + (phone ? 24 : 18));

    // 进度
    if (progress != null) {
      const bw = w - (phone ? 20 : 16);
      ctx.fillStyle = 'rgba(80,60,40,0.22)';
      ctx.fillRect(x + (phone ? 10 : 8), y + (phone ? 44 : 31), bw, phone ? 7 : 5);
      ctx.fillStyle = '#7B63C9';
      ctx.fillRect(x + (phone ? 10 : 8), y + (phone ? 44 : 31), bw * clamp(progress, 0, 1), phone ? 7 : 5);
    }
    ctx.restore();
  }
    });
  }
};
