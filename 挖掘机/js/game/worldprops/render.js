// 由 worldProps.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI } = require('../../ui/uiTheme.js');
const { Zombie } = require('../../entities/zombie.js');
const { renderWildProp, NODE_DEFS, NODE_SPAWN, NODE_KINDS } = require('../wildProps.js');
const { REGIONS, ROADS, regionAt, randomPointInRegion } = require('../worldRegions.js');
const { DESTRUCT_DEFS, TREE_DESTRUCT_DEFS, FALLBACK_DESTRUCT, rollLoot } = require('./shared.js');
// ============================================================
// 道具与废墟绘制：损伤表现 / 破坏特效 / 碎石
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  // 物件损坏状态 + 血条：受损时常驻血条，完好时靠近才显示
  renderPropDamage(r, obj) {
    if (!obj || obj.destroyed) return;
    if (obj.maxHp == null) this.ensurePropDestructible(obj);
    const ratio = Math.max(0, Math.min(1, obj.hp / obj.maxHp));
    if (obj.hitFlash > 0) obj.hitFlash = Math.max(0, obj.hitFlash - 0.016);
    const ctx = r.ctx;
    if (!ctx) return;
    const z = r.camZoom || 1;

    // 受击闪白
    if (obj.hitFlash > 0) {
      const p0 = r.worldToScreen(obj.x, obj.y, (obj.barZ || 0.6) * 0.55);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(0.7, obj.hitFlash * 3.4);
      ctx.fillStyle = 'rgba(255,150,110,0.55)';
      ctx.beginPath();
      ctx.ellipse(p0.x, p0.y, Math.max(8, (obj.r || 0.4) * 34 * z), Math.max(10, (obj.barZ || 0.6) * 22 * z), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (ratio < 0.999) this.drawDamageOverlay(r, obj, ratio);

    const ex = this.excavator;
    let show = ratio < 0.999;
    if (!show && ex) {
      const dx = ex.x - obj.x, dy = ex.y - obj.y;
      show = dx * dx + dy * dy < 12;   // 贴近时才显示，避免整屏挂满血条
    }
    if (!show) return;
    const width = Math.max(22, Math.min(78, ((obj.r || 0.4) * 2 + 0.28) * 32 * z));
    r.healthBar(obj.x, obj.y, obj.barZ || 0.7, obj.hp, obj.maxHp, width);
  },
  // 损坏状态：裂纹 / 焦痕 / 低耐久冒烟（确定性随机，不逐帧抖动）
  drawDamageOverlay(r, obj, ratio) {
    const ctx = r.ctx;
    if (!ctx) return;
    const z = r.camZoom || 1;
    const p = r.worldToScreen(obj.x, obj.y, (obj.barZ || 0.7) * 0.55);
    const halfW = Math.max(8, Math.min(72, ((obj.r || 0.4) * 30 + 6) * z));
    const H = Math.max(12, Math.min(96, (obj.barZ || 0.7) * 40 * z));
    let v = (obj.seed || 1) >>> 0;
    const rnd = () => {
      v = (Math.imul(v, 1664525) + 1013904223) >>> 0;
      return v / 4294967296;
    };
    const hits = ratio < 0.3 ? 7 : ratio < 0.62 ? 4 : 2;
    ctx.save();
    ctx.lineCap = 'round';
    const topY = p.y - H * 0.98;
    for (let i = 0; i < hits; i++) {
      let xx = p.x + (rnd() - 0.5) * halfW * 1.5;
      let yy = p.y - 2 - rnd() * H * 0.4;
      ctx.strokeStyle = ratio < 0.35 ? 'rgba(26,16,10,0.68)' : 'rgba(48,32,18,0.5)';
      ctx.lineWidth = (0.7 + rnd() * 1.0) * Math.max(0.7, z);
      ctx.beginPath();
      ctx.moveTo(xx, yy);
      const seg = 2 + Math.floor(rnd() * 3);
      for (let k = 0; k < seg; k++) {
        xx += (rnd() - 0.5) * halfW * 0.5;
        yy -= (0.25 + rnd() * 0.6) * H * 0.2;
        if (xx < p.x - halfW) xx = p.x - halfW;
        if (xx > p.x + halfW) xx = p.x + halfW;
        if (yy < topY) yy = topY;
        ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    }
    // 墙脚/地面的焦黑与碎屑
    ctx.fillStyle = 'rgba(28,18,12,' + (0.10 + (1 - ratio) * 0.16).toFixed(2) + ')';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, halfW * 0.8, Math.max(2.5, H * 0.1), 0, 0, Math.PI * 2);
    ctx.fill();
    // 低耐久：缓慢冒烟
    if (ratio < 0.35) {
      const t = r.time || 0;
      for (let i = 0; i < 3; i++) {
        const ph = (t * 0.65 + i * 0.37) % 1;
        const sx = p.x + (i - 1) * halfW * 0.35 + Math.sin(t * 1.7 + i) * 2 * z;
        const sy = p.y - H * 0.65 - ph * H * 0.9;
        ctx.fillStyle = 'rgba(54,46,40,' + (0.22 * (1 - ph)).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(sx, sy, (3 + ph * 8) * z, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  },
  // 生成破坏特效：爆炸（含冲击波/火球/碎片/火星）+ 持续燃烧
  spawnDestructionFx(x, y, size, opts) {
    const o = opts || {};
    if (!this.destructionFx) this.destructionFx = [];
    const s = Math.max(0.8, size || 2);
    const seed = (Math.random() * 2147483000) | 0;
    if (o.blast !== false) {
      this.destructionFx.push({
        type: 'blast', x: x, y: y, t: 0,
        dur: 1.55 + Math.min(0.85, s * 0.16),
        size: s, seed: seed, explosive: !!o.explosive
      });
      // 二次小爆点，制造连续炸裂感
      const pops = s >= 2.4 ? 3 : 1;
      for (let i = 0; i < pops; i++) {
        this.destructionFx.push({
          type: 'pop', x: x + (Math.random() - 0.5) * s * 0.9,
          y: y + (Math.random() - 0.5) * s * 0.9,
          t: -0.12 - i * 0.16, dur: 0.55,
          size: Math.max(0.7, s * 0.42), seed: seed + i * 977
        });
      }
    }
    if (o.burn !== false) {
      this.destructionFx.push({
        // 有爆炸时先放完爆焰，残骸再逐渐起火
        type: 'burn', x: x, y: y, t: o.blast === false ? 0 : -0.8,
        dur: o.burnTime || (s >= 2.4 ? 26 : 12),
        size: s, seed: seed + 131
      });
    }
    // 防止极端情况下堆积过多特效
    if (this.destructionFx.length > 64) {
      this.destructionFx.splice(0, this.destructionFx.length - 64);
    }
  },
  updateDestructionFx(dt) {
    const list = this.destructionFx;
    if (!list || !list.length) return;
    for (let i = list.length - 1; i >= 0; i--) {
      const fx = list[i];
      fx.t += dt;
      if (fx.t > fx.dur) list.splice(i, 1);
    }
  },
  renderProp(r, p) {
    // 朝向：编辑器里可按 15/30/45/60/90° 旋转（p.ang）
    r = this.spinRenderer(r, p);
    // 新增道具与资源节点：交给独立模块绘制
    if (renderWildProp(r, p)) return;
    const ctx = r.ctx;
    const z = r.camZoom;
    const x = p.x, y = p.y, s = p.s;
    // 风让植被摆动（风力越大摆幅越大）
    const wind = r.wind || 0.2;
    const sway = Math.sin(r.time * (1.5 + wind * 2.1) + p.rot) * (0.8 + wind * 3.2);

    if (p.kind === 'rock') {
      r.shadow(x, y, 0.5 * s, 0.34 * s, 0.4);
      const base = r.worldToScreen(x, y, 0);
      const n = 2 + Math.floor(s * 2);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + p.rot;
        const ox = Math.cos(a) * 0.16 * s;
        const oy = Math.sin(a) * 0.1 * s;
        const c = r.worldToScreen(x + ox, y + oy, 0.03);
        const rr = (0.16 + (i % 2) * 0.08) * s * 26 * z;
        const g = ctx.createRadialGradient(c.x - rr * 0.3, c.y - rr * 0.5, rr * 0.1, c.x, c.y, rr);
        g.addColorStop(0, '#C8AE8A');
        g.addColorStop(0.6, '#A98E6A');
        g.addColorStop(1, '#7E6647');
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, rr, rr * 0.62, 0, 0, Math.PI * 2);
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(70,52,32,0.6)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
      return;
    }

    if (p.kind === 'deadTree') {
      r.shadow(x, y, 0.42 * s, 0.3 * s, 0.42);
      const b = r.worldToScreen(x, y, 0);
      const h = 42 * s * z;
      ctx.save();
      ctx.strokeStyle = '#6E5236';
      ctx.lineCap = 'round';
      ctx.lineWidth = 3.2 * s * z;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.quadraticCurveTo(b.x + 2 * z + sway * 0.5, b.y - h * 0.6, b.x + 2 * z + sway, b.y - h);
      ctx.stroke();
      ctx.lineWidth = 1.8 * s * z;
      const dn = 3 + (Math.abs(Math.round(x * 41 + y * 23)) % 3);
      for (let i = 0; i < dn; i++) {
        const t = 0.4 + i * (0.5 / dn);
        const sx = b.x + 2 * z * t;
        const sy = b.y - h * t;
        const dir = i % 2 === 0 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(sx + dir * 10 * z, sy - 6 * z, sx + dir * 16 * z, sy - 13 * z);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    if (p.kind === 'tires') {
      r.shadow(x, y, 0.36, 0.3, 0.35);
      r.tires(x, y, 0, 1 + Math.round(p.s));
      return;
    }

    if (p.kind === 'barrel') {
      r.shadow(x, y, 0.3, 0.24, 0.4);
      const cols = ['#8C5A3C', '#5A6E72', '#A8862E'];
      r.barrel(x, y, 0, cols[Math.abs(Math.round(x * 7 + y * 13)) % 3]);
      return;
    }

    if (p.kind === 'planks') {
      r.shadow(x, y, 0.5, 0.35, 0.3);
      // 每处木板堆的层数与歪斜角度不同
      const pv = Math.abs(Math.round(x * 31 + y * 17)) % 3;
      const pn = 2 + pv;
      for (let i = 0; i < pn; i++) {
        r.obox(x + (i - (pn - 1) / 2) * (0.22 - pv * 0.03), y + (i - (pn - 1) / 2) * 0.14, 0.02 + i * 0.06,
          0.9 * s, 0.16, 0.06, p.rot + i * (0.22 + pv * 0.08),
          pv === 2 ? '#8A6A46' : '#9A7448', { outline: '#6A4C2A', outlineWidth: 0.8, rim: false });
      }
      return;
    }

    // 干枯灌木（枝条数与形态按位置不同）
    if (p.kind === 'shrub') {
      r.shadow(x, y, 0.34 * s, 0.24 * s, 0.34);
      const b = r.worldToScreen(x, y, 0);
      const sv = Math.abs(Math.round(x * 53 + y * 29)) % 3;
      const branches = 5 + sv * 2;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#8E7B4C';
      for (let i = 0; i < branches; i++) {
        const a = p.rot + i * (6.283 / branches);
        const len = (10 + (i % 3) * 5 + sv * 2) * s * z;
        ctx.lineWidth = (1.7 - (i % 2) * 0.5) * z;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.quadraticCurveTo(b.x + Math.cos(a) * len * 0.45 + sway * 0.5, b.y - len * 0.7,
          b.x + Math.cos(a) * len + sway, b.y - len);
        ctx.stroke();
      }
      ctx.fillStyle = sv === 1 ? 'rgba(150,138,96,0.6)' : 'rgba(168,146,88,0.65)';
      for (let i = 0; i < 3 + sv; i++) {
        const a = p.rot + i * 1.5;
        const len = (9 + (i % 3) * 4) * s * z;
        ctx.beginPath();
        ctx.ellipse(b.x + Math.cos(a) * len, b.y - len * 0.95, 2.4 * z, 1.4 * z, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    // 风滚草
    if (p.kind === 'tumbleweed') {
      r.shadow(x, y, 0.3 * s, 0.2 * s, 0.3);
      const b = r.worldToScreen(x, y, 0);
      const R = 13 * s * z;
      ctx.save();
      ctx.strokeStyle = '#B79C66';
      ctx.lineWidth = 1.05 * z;
      ctx.lineCap = 'round';
      for (let i = 0; i < 9; i++) {
        const a = p.rot + i * 0.7;
        ctx.beginPath();
        ctx.ellipse(b.x, b.y - R * 0.85, R, R * 0.56, a, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(120,98,60,0.5)';
      ctx.beginPath();
      ctx.arc(b.x, b.y - R * 0.85, R * 0.92, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // 枯棕榈
    if (p.kind === 'palm') {
      r.shadow(x, y, 0.46 * s, 0.3 * s, 0.4);
      const b = r.worldToScreen(x, y, 0);
      const hh = (48 + 8 * Math.sin(x * 7.3 + y * 3.1)) * s * z;
      const tipX = b.x + 4 * z + sway * 1.4, tipY = b.y - hh;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#8A6A44';
      ctx.lineWidth = 5.2 * s * z;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.quadraticCurveTo(b.x + 9 * z, b.y - hh * 0.55, tipX, tipY);
      ctx.stroke();
      // 树干环纹
      ctx.strokeStyle = 'rgba(92,68,42,0.5)';
      ctx.lineWidth = 1 * z;
      for (let i = 1; i < 7; i++) {
        const t = i / 7;
        const px = b.x + (tipX - b.x) * t + Math.sin(t * Math.PI) * 4 * z;
        const py = b.y - hh * t;
        ctx.beginPath();
        ctx.moveTo(px - 2.6 * z, py);
        ctx.lineTo(px + 2.6 * z, py);
        ctx.stroke();
      }
      // 叶片
      ctx.strokeStyle = '#5E7A3E';
      ctx.lineWidth = 2.4 * z;
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * 0.12 + (i / 6) * Math.PI * 0.76;
        const dir = i % 2 === 0 ? 1 : -1;
        const len = (20 + (i % 3) * 5) * s * z;
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        ctx.quadraticCurveTo(tipX + dir * len * 0.55, tipY - 4 * z,
          tipX + dir * len, tipY + Math.sin(a) * 5 * z - 2 * z);
        ctx.stroke();
      }
      // 椰枣
      ctx.fillStyle = '#A9632E';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(tipX - 2 * z + i * 2.4 * z, tipY + (2 + i % 2) * z, 1.7 * z, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    // 报废汽车
    if (p.kind === 'wreck') {
      r.shadow(x, y, 0.62 * s, 0.38 * s, 0.45);
      const a = p.rot;
      const cos = Math.cos(a), sin = Math.sin(a);
      // 车身 / 车顶 / 挡风玻璃
      r.obox(x, y, 0.03, 1.45 * s, 0.82 * s, 0.3 * s, a, '#8E4C36',
        { outline: '#5E3024', outlineWidth: 1 });
      r.obox(x - cos * 0.1 * s, y - sin * 0.1 * s, 0.33 * s, 0.78 * s, 0.66 * s, 0.22 * s, a, '#7C4230',
        { outline: '#522A20', outlineWidth: 1 });
      r.obox(x + cos * 0.3 * s, y + sin * 0.3 * s, 0.33 * s, 0.42 * s, 0.6 * s, 0.17 * s, a, '#43606E',
        { outline: '#2C4450', outlineWidth: 0.8, shadowAO: false });
      // 轮子
      ctx.save();
      ctx.fillStyle = '#2E2A24';
      for (let k = -1; k <= 1; k += 2) {
        const wp = r.worldToScreen(x + cos * 0.45 * s * k - sin * 0.34 * s,
          y + sin * 0.45 * s * k + cos * 0.34 * s, 0.13 * s);
        ctx.beginPath();
        ctx.ellipse(wp.x, wp.y, 5 * s * z, 7.2 * s * z, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // 锈斑
      ctx.fillStyle = 'rgba(190,110,60,0.35)';
      const rp = r.worldToScreen(x, y, 0.3 * s);
      ctx.beginPath();
      ctx.ellipse(rp.x, rp.y, 15 * s * z, 6 * s * z, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // 路边招牌
    if (p.kind === 'sign') {
      r.shadow(x, y, 0.3 * s, 0.2 * s, 0.32);
      r.box(x, y, 0, 0.12, 0.12, 1.5 * s, '#7C7A70',
        { outline: '#56544C', outlineWidth: 0.9, shadowAO: false });
      const tp = r.worldToScreen(x, y, 1.5 * s);
      ctx.save();
      ctx.translate(tp.x, tp.y);
      const tilt = (p.rot % 0.5) - 0.25;
      ctx.rotate(tilt);
      const pw = 34 * z, ph = 22 * z;
      ctx.fillStyle = '#CDBD90';
      ctx.strokeStyle = '#6E5A3A';
      ctx.lineWidth = 1.4;
      ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
      ctx.strokeRect(-pw / 2, -ph / 2, pw, ph);
      ctx.fillStyle = 'rgba(120,92,54,0.25)';
      ctx.fillRect(-pw / 2, ph * 0.12, pw, ph * 0.16);
      ctx.fillStyle = '#6E4620';
      ctx.font = UI.font((10 * z), true, '"PingFang SC", sans-serif');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('加油站', 0, -3 * z);
      ctx.font = UI.font((7 * z), true, 'sans-serif');
      ctx.fillStyle = '#8A6A3A';
      ctx.fillText('GAS · 12km', 0, 6 * z);
      ctx.restore();
      return;
    }

    // 白骨
    if (p.kind === 'bones') {
      r.shadow(x, y, 0.3 * s, 0.2 * s, 0.28);
      const b = r.worldToScreen(x, y, 0);
      ctx.save();
      ctx.strokeStyle = 'rgba(232,224,202,0.85)';
      ctx.lineWidth = 1.8 * s * z;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(b.x - 10 * z, b.y);
      ctx.lineTo(b.x + 10 * z, b.y + 2 * z);
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(b.x - 6 * z + i * 4 * z, b.y + i * 0.5 * z);
        ctx.quadraticCurveTo(b.x - 4 * z + i * 4 * z, b.y - 5 * z, b.x - 2 * z + i * 4 * z, b.y + i * 0.5 * z);
        ctx.stroke();
      }
      ctx.fillStyle = '#EDE6D4';
      ctx.beginPath();
      ctx.arc(b.x + 12 * z, b.y + 2 * z, 3.2 * z, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3A2A1C';
      ctx.beginPath();
      ctx.arc(b.x + 13.2 * z, b.y + 1.4 * z, 0.9 * z, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // 弹坑
    if (p.kind === 'crater') {
      r.shadow(x, y, 0.9 * s, 0.55 * s, 0.5);
      const b = r.worldToScreen(x, y, 0);
      const RX = 30 * s * z, RY = 15 * s * z;
      ctx.save();
      // 外圈翻土
      const og = ctx.createRadialGradient(b.x, b.y, RX * 0.3, b.x, b.y, RX);
      og.addColorStop(0, 'rgba(120,92,62,0.85)');
      og.addColorStop(0.6, 'rgba(160,126,88,0.55)');
      og.addColorStop(1, 'rgba(190,156,116,0)');
      ctx.fillStyle = og;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, RX, RY, 0, 0, Math.PI * 2);
      ctx.fill();
      // 坑底阴影
      const ig = ctx.createRadialGradient(b.x - RX * 0.05, b.y - RY * 0.1, 0, b.x, b.y, RX * 0.72);
      ig.addColorStop(0, 'rgba(48,32,18,0.72)');
      ig.addColorStop(0.7, 'rgba(70,48,26,0.42)');
      ig.addColorStop(1, 'rgba(96,68,38,0)');
      ctx.fillStyle = ig;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, RX * 0.72, RY * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
      // 边缘亮土
      ctx.strokeStyle = 'rgba(232,204,164,0.35)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y - RY * 0.12, RX * 0.86, RY * 0.6, 0, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      // 飞溅碎石
      for (let i = 0; i < 5; i++) {
        const a = p.rot + i * 1.9;
        const rr = RX * (0.9 + (i % 3) * 0.14);
        ctx.fillStyle = i % 2 ? '#A8906C' : '#8E7654';
        ctx.beginPath();
        ctx.ellipse(b.x + Math.cos(a) * rr, b.y + Math.sin(a) * rr * 0.5,
          2.4 * z, 1.5 * z, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    // 巨岩
    if (p.kind === 'boulder') {
      r.shadow(x, y, 0.78 * s, 0.5 * s, 0.5);
      const b = r.worldToScreen(x, y, 0);
      const H = 30 * s * z, RW = 22 * s * z;
      ctx.save();
      const g = ctx.createLinearGradient(b.x, b.y - H, b.x, b.y);
      g.addColorStop(0, '#CDB48C');
      g.addColorStop(0.55, '#A98C66');
      g.addColorStop(1, '#7E6446');
      ctx.beginPath();
      ctx.moveTo(b.x - RW, b.y);
      ctx.lineTo(b.x - RW * 0.86, b.y - H * 0.55);
      ctx.lineTo(b.x - RW * 0.3, b.y - H);
      ctx.lineTo(b.x + RW * 0.55, b.y - H * 0.82);
      ctx.lineTo(b.x + RW, b.y - H * 0.28);
      ctx.lineTo(b.x + RW * 0.9, b.y);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(76,56,34,0.75)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      // 受光切面
      ctx.beginPath();
      ctx.moveTo(b.x - RW * 0.86, b.y - H * 0.55);
      ctx.lineTo(b.x - RW * 0.3, b.y - H);
      ctx.lineTo(b.x - RW * 0.05, b.y - H * 0.62);
      ctx.lineTo(b.x - RW * 0.52, b.y - H * 0.3);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,240,208,0.28)';
      ctx.fill();
      // 裂纹
      ctx.strokeStyle = 'rgba(70,52,32,0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(b.x + RW * 0.1, b.y - H * 0.75);
      ctx.lineTo(b.x + RW * 0.3, b.y - H * 0.4);
      ctx.lineTo(b.x + RW * 0.16, b.y - H * 0.1);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // 仙人掌
    r.shadow(x, y, 0.3, 0.24, 0.35);
    const base = r.worldToScreen(x, y, 0);
    const hh = 26 * s * z;
    ctx.save();
    ctx.strokeStyle = '#4E7A3E';
    ctx.lineWidth = 6 * s * z;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(base.x, base.y - hh);
    ctx.stroke();
    ctx.lineWidth = 4 * s * z;
    ctx.beginPath();
    ctx.moveTo(base.x, base.y - hh * 0.55);
    ctx.quadraticCurveTo(base.x - 9 * z, base.y - hh * 0.6, base.x - 9 * z, base.y - hh * 0.85);
    ctx.moveTo(base.x, base.y - hh * 0.7);
    ctx.quadraticCurveTo(base.x + 9 * z, base.y - hh * 0.75, base.x + 9 * z, base.y - hh * 0.95);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(180,220,150,0.4)';
    ctx.lineWidth = 1.4 * z;
    ctx.beginPath();
    ctx.moveTo(base.x - 1.5 * z, base.y);
    ctx.lineTo(base.x - 1.5 * z, base.y - hh);
    ctx.stroke();
    ctx.restore();
  },
  // 被拆除建筑的废墟堆
  renderRubble(r, rb) {
    const ctx = r.ctx, z = r.camZoom;
    const p = r.worldToScreen(rb.x, rb.y, 0);
    const RX = rb.r * 46 * z, RY = rb.r * 23 * z;
    r.shadow(rb.x, rb.y, rb.r * 0.95, rb.r * 0.55, 0.38);
    ctx.save();
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, RX);
    g.addColorStop(0, 'rgba(110,88,62,0.78)');
    g.addColorStop(0.7, 'rgba(138,112,82,0.48)');
    g.addColorStop(1, 'rgba(160,136,104,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, RX, RY, 0, 0, Math.PI * 2);
    ctx.fill();

    const chunks = this.ensureRubbleChunks(rb);
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      const bx = r.worldToScreen(c.x, c.y, 0.02);
      const bw = (10 + (c.variant || 0) * 6) * z;
      const bh = (5 + ((c.variant || 0) % 2) * 4) * z;
      ctx.save();
      ctx.translate(bx.x, bx.y);
      ctx.rotate(c.rot || 0);
      ctx.fillStyle = c.variant === 0 ? '#A08A6A' : (c.variant === 1 ? '#8C8C86' : '#B49E7C');
      ctx.beginPath();
      ctx.moveTo(-bw / 2, 0);
      ctx.lineTo(-bw * 0.2, -bh);
      ctx.lineTo(bw * 0.55, -bh * 0.75);
      ctx.lineTo(bw / 2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,44,28,0.5)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.restore();
    }

    ctx.strokeStyle = 'rgba(90,74,56,0.6)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(p.x - RX * 0.5, p.y + 3);
    ctx.lineTo(p.x + RX * 0.15, p.y - 5);
    ctx.stroke();
    ctx.restore();
  }
    });
  }
};
