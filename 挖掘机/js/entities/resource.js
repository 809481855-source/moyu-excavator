// 资源掉落 v3 — 扁平化图标风格：圆形底 + Emoji + 描边
const { UI } = require('../ui/uiTheme.js');
class ResourceDrop {
  constructor(x, y, type, amount) {
    this.x = x + (Math.random() - 0.5) * 0.5;
    this.y = y + (Math.random() - 0.5) * 0.5;
    this.z = 0;
    this.type = type;
    this.amount = amount;
    this.bobPhase = Math.random() * Math.PI * 2;
    this.isCollected = false;
    this.lifetime = 0;
    this.maxLifetime = 600;
  }

  update(dt) {
    this.bobPhase += dt * 3;
    this.lifetime += dt;
    if (this.lifetime > this.maxLifetime) this.isCollected = true;
  }

  render(renderer) {
    const ctx = renderer.ctx;
    const p = renderer.worldToScreen(this.x, this.y, Math.sin(this.bobPhase) * 0.2);

    if (this.lifetime > this.maxLifetime - 60) {
      if (Math.floor(this.lifetime * 10) % 2 === 0) return;
    }

    renderer.drawShadow(this.x, this.y, 0.4);

    ctx.save();
    // 固定屏幕尺寸（不随相机缩放），保证资源图标在任意缩放下都清晰可见
    ctx.translate(p.x, p.y);
    const pulse = 1 + Math.sin(this.bobPhase * 1.5) * 0.06;
    ctx.scale(pulse, pulse);

    // 图标配置
    const icons = {
      water: { color: '#29B6F6', label: '💧' },
      food: { color: '#EF5350', label: '🍖' },
      noodle: { color: '#FFA726', label: '🍜' },
      oil: { color: '#5D4037', label: '🛢' },
      fuel: { color: '#F9A825', label: '⛽' },
      corpse_oil: { color: '#7B1FA2', label: '☠' },
      medicine: { color: '#EC407A', label: '✚' },
      material: { color: '#8D6E63', label: '🧱', square: true },
      shop_resource: { color: '#FFC107', label: '★', glow: true },
      tool: { color: '#78909C', label: '🔧' }
    };
    const ic = icons[this.type] || { color: '#888', label: '?' };
    const s = 18;                   // 固定半径（设计像素，缩放后仍清晰）
    const o = renderer.outlineColor || '#2B1A0E';

    // 外圈光晕，远处也能看到
    const glowR = s + 10;
    const halo = ctx.createRadialGradient(0, 0, s * 0.6, 0, 0, glowR);
    halo.addColorStop(0, ic.color);
    halo.addColorStop(0.62, ic.color);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, glowR, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // 底形
    ctx.lineWidth = 3.6;
    ctx.strokeStyle = '#1A120A';
    if (ic.square) {
      ctx.fillStyle = ic.color;
      ctx.fillRect(-s, -s, s * 2, s * 2);
      ctx.strokeRect(-s, -s, s * 2, s * 2);
    } else {
      ctx.fillStyle = ic.color;
      ctx.beginPath();
      ctx.arc(0, 0, s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // 内圈亮边
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(255,245,220,0.85)';
    if (ic.square) ctx.strokeRect(-s + 4, -s + 4, s * 2 - 8, s * 2 - 8);
    else {
      ctx.beginPath();
      ctx.arc(0, 0, s - 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 符号
    ctx.fillStyle = '#fff';
    ctx.font = UI.font(24, true, 'sans-serif');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ic.label, 0, 1);

    // 数量
    if (this.amount > 1) {
      ctx.strokeStyle = '#1A120A';
      ctx.lineWidth = 5;
      ctx.font = UI.font(18, true, 'sans-serif');
      ctx.strokeText('x' + this.amount, 0, -s - 11);
      ctx.fillStyle = '#FFD700';
      ctx.fillText('x' + this.amount, 0, -s - 11);
    }

    ctx.restore();
  }
}

module.exports = { ResourceDrop };
