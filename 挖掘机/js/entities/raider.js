// 邪恶势力「掠夺者」— 趁夜摸向营地的强盗，比丧尸更聪明，专抢补给
// 复用 Zombie 的寻路 / 围栏 / 大门 AI，只替换外观、属性与掉落
const { CONFIG } = require('../engine/config.js');
const { Zombie } = require('./zombie.js');

class Raider extends Zombie {
  constructor(x, y) {
    super(x, y, CONFIG.ZOMBIE_TYPE.NORMAL);
    this.isRaider = true;
    this.hp = this.maxHp = 90;
    this.speed = 1.75;
    this.damage = 14;
    this.size = 1.02;
    this.color = '#4A3C46';
    this.skin = '#D9A77C';
    this.walkAnim = Math.random() * Math.PI * 2;
  }

  // 掠夺者不会像丧尸那样被车体撞懵，伤害固定
  hitDamage() { return this.damage; }

  getDrops() {
    const drops = [];
    if (Math.random() < 0.7) drops.push({ type: 'material', amount: 1 + Math.floor(Math.random() * 3) });
    if (Math.random() < 0.35) drops.push({ type: 'medicine', amount: 1 });
    if (Math.random() < 0.25) drops.push({ type: 'fuel', amount: 2 + Math.floor(Math.random() * 3) });
    return drops;
  }

  renderTag(r) {
    const p = r.worldToScreen(this.x, this.y, 0);
    const ctx = r.ctx;
    const z = r.camZoom * this.size;
    ctx.save();
    ctx.strokeStyle = 'rgba(196,120,58,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 27 * z, 13 * z, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    r.label(this.x, this.y, 1.9 * this.size, '🏴 掠夺者', '#FFA25A', 16, '#2A1206');
  }

  render(r) {
    if (!this.isAlive) return;
    const ctx = r.ctx;
    const p = r.worldToScreen(this.x, this.y, 0);
    const z = r.camZoom * this.size;
    const o = '#2A1A14';

    r.shadow(this.x, this.y, 0.32 * this.size, 0.28 * this.size, 0.45);

    const bob = this.moving ? Math.sin(this.walkAnim) * 1.5 : Math.sin((this.idleT || 0) * 2.2) * 0.6;
    const swing = this.moving ? Math.sin(this.walkAnim * 1.4) : 0;

    ctx.save();
    ctx.translate(p.x, p.y - 19 * z);
    const faceLeft = (Math.cos(this.rotation || 0) - Math.sin(this.rotation || 0)) < 0;
    ctx.scale(z * (faceLeft ? -1 : 1), z);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const coat = this.hitFlash > 0 ? '#FF9C8C' : this.color;
    const skin = this.hitFlash > 0 ? '#FFD0C4' : this.skin;

    // 腿
    ctx.strokeStyle = o;
    ctx.lineWidth = 5.2;
    ctx.beginPath();
    ctx.moveTo(-3.5, 6);
    ctx.lineTo(-3.5 - swing * 2, 15);
    ctx.moveTo(3.5, 6);
    ctx.lineTo(3.5 + swing * 2, 15);
    ctx.stroke();
    ctx.strokeStyle = '#2E3238';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-3.5, 6);
    ctx.lineTo(-3.5 - swing * 2, 15);
    ctx.moveTo(3.5, 6);
    ctx.lineTo(3.5 + swing * 2, 15);
    ctx.stroke();

    // 躯干（皮夹克）
    ctx.beginPath();
    ctx.moveTo(-7, -6 + bob);
    ctx.quadraticCurveTo(-8.4, 3 + bob, -5, 7 + bob);
    ctx.lineTo(5, 7 + bob);
    ctx.quadraticCurveTo(8.4, 3 + bob, 7, -6 + bob);
    ctx.closePath();
    ctx.fillStyle = coat;
    ctx.fill();
    ctx.strokeStyle = o;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // 胸前子弹带
    ctx.strokeStyle = 'rgba(226,178,70,0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-5, -4 + bob); ctx.lineTo(5, 2 + bob);
    ctx.stroke();

    // 手臂（一手扛钢管）
    ctx.strokeStyle = o;
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(-6.2, -3 + bob);
    ctx.lineTo(-8, 5 + bob - swing * 1.4);
    ctx.moveTo(6.2, -3 + bob);
    ctx.lineTo(8.4, 4 + bob + swing * 1.4);
    ctx.stroke();
    ctx.strokeStyle = skin;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-6.2, -3 + bob);
    ctx.lineTo(-8, 5 + bob - swing * 1.4);
    ctx.moveTo(6.2, -3 + bob);
    ctx.lineTo(8.4, 4 + bob + swing * 1.4);
    ctx.stroke();
    // 钢管武器
    ctx.strokeStyle = '#8E979B';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(8.4, 4 + bob + swing * 1.4);
    ctx.lineTo(11.6, -2 + bob + swing * 1.4);
    ctx.stroke();

    // 头 + 红头巾
    ctx.beginPath();
    ctx.arc(0, -12 + bob, 6.4, 0, Math.PI * 2);
    ctx.fillStyle = skin;
    ctx.fill();
    ctx.strokeStyle = o;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -13 + bob, 6.7, Math.PI * 1.02, Math.PI * 1.98);
    ctx.lineTo(4.4, -8.4 + bob);
    ctx.quadraticCurveTo(0, -11 + bob, -4.4, -8.4 + bob);
    ctx.closePath();
    ctx.fillStyle = '#A83A2A';
    ctx.fill();
    ctx.strokeStyle = o;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // 眼睛（凶狠的暗光）
    ctx.fillStyle = '#1E1410';
    ctx.beginPath();
    ctx.arc(-2.2, -11.6 + bob, 1.05, 0, Math.PI * 2);
    ctx.arc(2.2, -11.6 + bob, 1.05, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    if (this.hp < this.maxHp) {
      r.healthBar(this.x, this.y, 1.2 * this.size, this.hp, this.maxHp, 26 * this.size);
    }
    this.renderTag(r);
  }
}

module.exports = { Raider };
