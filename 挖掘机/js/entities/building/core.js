// ============================================================
// Building 实体：状态 / 伤害 / 风化 / 涂装 / 渲染调度
// ============================================================
const { TILE_W, TILE_H, Z_UNIT } = require('../../engine/renderer.js');
const { BUILDING_TYPES, RENDERERS } = require('./types.js');
const {
  BUILDING_ACCENTS, WALLKIT_SKIP, buildingSeed, yardClutter, wallKit
} = require('./shared.js');

// ============================================================
class Building {
  constructor(x, y, type) {
    this.x = x;
    this.y = y;
    this.z = 0;
    this.type = type;
    this.hitFlash = 0;
    this.rotation = 0;

    const cfg = BUILDING_TYPES[type] || BUILDING_TYPES.shop;
    this.sx = cfg.sx;
    this.sy = cfg.sy;
    this.size = Math.max(cfg.sx, cfg.sy) * 0.9;   // 碰撞用
    // 每栋楼的高度、涂装、腰线/涂鸦做确定性变化（同一位置每次生成一致）
    const sd = buildingSeed(x, y);
    // 高度必须严格等于配置值：各渲染器里的墙顶、屋顶基面都按 cfg.height 硬编码，
    // 一旦随机缩放，天沟/落水管/檐口/血条就会脱离墙体浮空。
    this.height = cfg.height;
    this.styleId = Math.floor(sd.a * BUILDING_ACCENTS.length);
    this.accent = BUILDING_ACCENTS[this.styleId];
    this.hasBand = sd.b > 0.42;
    this.hasGraffiti = sd.a > 0.56;
    this.accentSeed = sd.a;
    // 独立个体：六套场地模板 + 三位挂件开关（同一坐标恒定，不同坐标不重样）
    this.variant = Math.floor(sd.c * 6) % 6;
    this.vFlags = Math.floor(sd.d * 8) % 8;
    this.hp = cfg.hp;
    this.maxHp = cfg.hp;
    this.name = cfg.name;
    this.hasHiddenResources = !!cfg.loot;
    this.lootTable = cfg.loot || null;
    this.searchProgress = 0;      // 0..1 搜刮进度
    this.searched = false;
  }

  isSolid() { return this.hp > 0; }

  takeDamage(amount) {
    this.hp -= amount;
    this.hitFlash = 0.15;
    return this.hp <= 0;
  }

  update(dt) {
    this.hitFlash = Math.max(0, this.hitFlash - dt);
  }

  // 风化细节：檐口雨渍、墙面裂缝、墙根碎石
  weathering(r, wx, wy, hsx, hsy) {
    const seed = Math.abs(this.x * 12.9898 + this.y * 78.233);
    const rnd = (i) => {
      const v = Math.sin(seed + i * 12.345) * 43758.5453;
      return v - Math.floor(v);
    };
    const H = this.height;
    for (let i = 0; i < 4; i++) {
      const u = -hsx + 0.35 + rnd(i) * Math.max(0.2, this.sx - 0.7);
      const top = H - 0.1 - rnd(i + 7) * 0.25;
      const len = 0.45 + rnd(i + 13) * Math.min(1.6, H * 0.55);
      r.wline(wx, wy, 0, [u, hsy + 0.006, top], [u + 0.02, hsy + 0.006, Math.max(0.2, top - len)],
        'rgba(66,48,30,0.22)', 1.6);
    }
    for (let i = 0; i < 3; i++) {
      const u = -hsy + 0.3 + rnd(i + 31) * Math.max(0.2, this.sy - 0.6);
      const top = H - 0.15 - rnd(i + 41) * 0.3;
      const len = 0.4 + rnd(i + 53) * Math.min(1.4, H * 0.45);
      r.wline(wx, wy, 0, [hsx + 0.006, u, top], [hsx + 0.006, u + 0.02, Math.max(0.2, top - len)],
        'rgba(60,44,28,0.2)', 1.4);
    }
    // 底部裂缝
    const cx0 = -hsx + rnd(3) * this.sx;
    r.wline(wx, wy, 0, [cx0, hsy + 0.008, 0.5], [cx0 + 0.25, hsy + 0.008, 0.22], 'rgba(44,30,18,0.4)', 1.2);
    r.wline(wx, wy, 0, [cx0 + 0.25, hsy + 0.008, 0.22], [cx0 + 0.5, hsy + 0.008, 0.34], 'rgba(44,30,18,0.32)', 1);
    // 墙根碎石
    for (let i = 0; i < 5; i++) {
      const u = -hsx + rnd(i + 61) * this.sx;
      const v = hsy + 0.1 + rnd(i + 71) * 0.28;
      r.wpoly(wx, wy, 0, [
        [u, v, 0], [u + 0.17, v + 0.03, 0], [u + 0.1, v + 0.01, 0.11]
      ], i % 2 ? '#B09A7A' : '#98836A');
    }
  }

  // 每栋建筑的涂装层：墙裙、腰线、檐口、涂鸦
  //  - 只画在可见的正面/侧面，旋转后仍跟着楼体一起转
  accentDetail(r, wx, wy, hsx, hsy) {
    const a = this.accent;
    if (!a) return;
    const H = this.height;
    const z0 = 0.18;
    // 墙裙
    r.wline(wx, wy, 0, [-hsx + 0.06, hsy + 0.014, z0], [hsx - 0.06, hsy + 0.014, z0],
      a.trim, Math.max(1.4, 2.8 * r.camZoom), 0.85);
    r.wline(wx, wy, 0, [hsx + 0.014, -hsy + 0.06, z0], [hsx + 0.014, hsy - 0.06, z0],
      a.trim, Math.max(1.2, 2.2 * r.camZoom), 0.7);
    // 檐口
    r.wline(wx, wy, 0, [-hsx, hsy + 0.018, H - 0.12], [hsx, hsy + 0.018, H - 0.12],
      a.roof, Math.max(1.2, 2.4 * r.camZoom), 0.75);
    // 腰线
    if (this.hasBand) {
      const z = Math.max(0.55, Math.min(1.8, H * 0.52));
      r.wline(wx, wy, 0, [-hsx + 0.04, hsy + 0.016, z], [hsx - 0.04, hsy + 0.016, z],
        a.band, Math.max(1.4, 2.8 * r.camZoom), 0.72);
    }
    // 侧墙落水管
    r.wline(wx, wy, 0, [hsx + 0.02, -hsy + 0.25, 0.15], [hsx + 0.02, -hsy + 0.25, H - 0.22],
      'rgba(58,54,50,0.48)', Math.max(1, 1.3 * r.camZoom));
    // 涂鸦
    if (this.hasGraffiti && this.sy > 2.2) {
      const u0 = -hsx + 0.45 + this.accentSeed * Math.max(0.2, this.sx - 1.4);
      const z = 0.42 + (1 - this.accentSeed) * 0.35;
      r.wpoly(wx, wy, 0, [
        [u0, hsy + 0.02, z],
        [u0 + 0.72, hsy + 0.02, z + 0.06],
        [u0 + 0.56, hsy + 0.02, z + 0.46],
        [u0 + 0.08, hsy + 0.02, z + 0.34]
      ], a.graffiti);
    }
  }

  totalHeight() { return this.height + (BUILDING_TYPES[this.type] || {}).rise || this.height; }

  render(renderer, excavator) {
    if (this.hp <= 0) return;
    const r = renderer;
    const wx = this.x, wy = this.y;
    const hsx = this.sx / 2, hsy = this.sy / 2;

    // 投影（长度由楼体高度决定）
    r.castShadow(wx - hsx, wy - hsy, wx + hsx, wy + hsy, 0.5, this.height + 0.8);
    // 贴地接触阴影（墙脚 AO，避免建筑像贴纸浮在沙面上）
    r.shadow(wx, wy, hsx * 1.08, hsy * 1.08, 0.44, 0);

    // 建筑本体是静态的，烘焙成精灵后每帧只需一次 drawImage
    const spr = this.artSprite(r);
    if (spr) {
      r.drawWorldSprite(spr, spr.bx, spr.by);
    } else {
      this.drawArt(r, wx, wy, hsx, hsy);
    }

    // 受击闪白
    if (this.hitFlash > 0) {
      const p = r.worldToScreen(wx, wy, this.height * 0.5);
      r.ctx.save();
      r.ctx.globalAlpha = this.hitFlash * 2.2;
      r.ctx.globalCompositeOperation = 'lighter';
      r.ctx.fillStyle = 'rgba(255,120,90,0.5)';
      r.ctx.beginPath();
      r.ctx.ellipse(p.x, p.y, hsx * 66, this.height * 30, 0, 0, Math.PI * 2);
      r.ctx.fill();
      r.ctx.restore();
    }

    // 损坏状态：裂纹 / 焦痕 / 低耐久冒烟
    if (this.hp < this.maxHp) this.renderDamage(r);

    // 血条：受损时必显；完好建筑只在玩家附近显示，避免整座营地挂满绿条
    const ratio = this.hp / this.maxHp;
    let showBar = ratio < 0.999;
    if (!showBar && excavator) {
      const dx = excavator.x - this.x, dy = excavator.y - this.y;
      showBar = dx * dx + dy * dy < 12;
    }
    if (showBar) {
      r.healthBar(wx, wy, this.height + 0.6, this.hp, this.maxHp, Math.max(40, this.sx * 20));
    }
  }

  // 损坏状态叠加层：随耐久下降逐步加深
  renderDamage(r) {
    const ctx = r.ctx;
    if (!ctx || this.hp <= 0) return;
    const ratio = Math.max(0, Math.min(1, this.hp / this.maxHp));
    if (ratio >= 0.999) return;
    const z = r.camZoom || 1;
    const base = r.worldToScreen(this.x, this.y, 0);
    const halfW = Math.max(18, Math.min(150, (this.sx + this.sy) * 0.5 * 25 * z));
    const H = Math.max(28, this.height * 46 * z);
    let v = ((Math.round(this.x * 97) * 73856093) ^ (Math.round(this.y * 131) * 19349663)) >>> 0;
    const rnd = () => {
      v = (Math.imul(v, 1664525) + 1013904223) >>> 0;
      return v / 4294967296;
    };
    const hits = ratio < 0.3 ? 10 : ratio < 0.62 ? 6 : 3;
    ctx.save();
    ctx.lineCap = 'round';
    const topY = base.y - H * 0.95;
    for (let i = 0; i < hits; i++) {
      let xx = base.x + (rnd() - 0.5) * halfW * 1.6;
      let yy = base.y - 2 - rnd() * H * 0.35;
      ctx.strokeStyle = ratio < 0.35 ? 'rgba(24,14,8,0.68)' : 'rgba(46,30,18,0.5)';
      ctx.lineWidth = (0.8 + rnd() * 1.1) * Math.max(0.7, z);
      ctx.beginPath();
      ctx.moveTo(xx, yy);
      const seg = 2 + Math.floor(rnd() * 3);
      for (let k = 0; k < seg; k++) {
        xx += (rnd() - 0.5) * halfW * 0.36;
        yy -= (0.22 + rnd() * 0.5) * H * 0.16;
        if (xx < base.x - halfW) xx = base.x - halfW;
        if (xx > base.x + halfW) xx = base.x + halfW;
        if (yy < topY) yy = topY;
        ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    }
    // 墙脚焦黑 / 坍塌阴影
    ctx.fillStyle = 'rgba(26,16,10,' + (0.12 + (1 - ratio) * 0.2).toFixed(2) + ')';
    ctx.beginPath();
    ctx.ellipse(base.x, base.y, halfW * 0.92, Math.max(5, H * 0.07), 0, 0, Math.PI * 2);
    ctx.fill();
    const time = r.time || 0;
    // 起火：耐久越低，火点越多、火势越大
    const fireLevel = ratio < 0.2 ? 3 : ratio < 0.42 ? 2 : ratio < 0.64 ? 1 : 0;
    if (fireLevel > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const fcount = 1 + fireLevel;
      for (let i = 0; i < fcount; i++) {
        const fx = base.x + (rnd() - 0.5) * halfW * 1.35;
        const fy = base.y - H * (0.08 + rnd() * 0.5);
        const R = (16 + fireLevel * 9) * z;
        const g = ctx.createRadialGradient(fx, fy - R * 0.35, R * 0.04, fx, fy - R * 0.35, R);
        g.addColorStop(0, 'rgba(255,196,96,' + (0.30 + fireLevel * 0.08).toFixed(2) + ')');
        g.addColorStop(0.5, 'rgba(255,126,42,' + (0.16 + fireLevel * 0.05).toFixed(2) + ')');
        g.addColorStop(1, 'rgba(255,100,30,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(fx, fy - R * 0.2, R, R * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
        if (r.flame) {
          const fw = Math.max(4, halfW * (0.07 + fireLevel * 0.015));
          const fh = Math.max(10, H * (0.10 + fireLevel * 0.045));
          r.flame(fx, fy, fw, fh, 0.55 + fireLevel * 0.12, i * 3.1 + 1.7);
        }
        // 火星 / 余烬
        for (let s = 0; s < fireLevel + 1; s++) {
          const ph = (time * (0.7 + s * 0.18) + i * 0.37 + s * 0.23) % 1;
          const sx = fx + Math.sin(time * 2.2 + s * 2.1) * halfW * 0.12;
          const sy = fy - ph * H * 0.5;
          ctx.fillStyle = 'rgba(255,' + (170 + s * 20) + ',80,' + (0.7 * (1 - ph)).toFixed(2) + ')';
          ctx.beginPath();
          ctx.arc(sx, sy, Math.max(1, (1.4 + s * 0.4) * z), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
      // 濒临倒塌：间歇性小型爆燃
      if (ratio < 0.22) {
        const cyc = (time * 1.1 + this.x * 0.37 + this.y * 0.11) % 1;
        if (cyc < 0.08) {
          const a = cyc / 0.08;
          const px = base.x + Math.sin(time * 0.9 + this.x) * halfW * 0.5;
          const py = base.y - H * (0.18 + ((this.y * 0.31) % 1) * 0.32);
          const R = (10 + a * 24) * z;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const g = ctx.createRadialGradient(px, py, R * 0.05, px, py, R);
          g.addColorStop(0, 'rgba(255,246,204,' + (0.75 * (1 - a)).toFixed(2) + ')');
          g.addColorStop(0.35, 'rgba(255,168,58,' + (0.55 * (1 - a)).toFixed(2) + ')');
          g.addColorStop(1, 'rgba(200,60,20,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(px, py, R, R * 0.8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }
    // 受损墙体的碎屑/尘土持续掉落
    if (ratio < 0.62) {
      const chips = ratio < 0.3 ? 4 : 2;
      for (let i = 0; i < chips; i++) {
        const ph = (time * 0.4 + i * 0.31 + Math.abs(this.x * 0.07)) % 1;
        const dx = base.x + Math.sin(i * 2.3 + this.y) * halfW * 0.75;
        const startY = base.y - H * (0.7 + (i % 3) * 0.06);
        const dy = startY + ph * H * 0.65;
        ctx.fillStyle = 'rgba(70,54,40,' + (0.55 * (1 - ph)).toFixed(2) + ')';
        ctx.fillRect(dx, dy, Math.max(1.5, 2.6 * z), Math.max(2, 3.6 * z));
      }
    }
    // 烟雾：受损即起烟，濒毁时浓烟
    if (ratio < 0.6) {
      const heavy = ratio < 0.35;
      const topY = base.y - H * 0.86;
      const puffs = heavy ? 4 : 2;
      for (let i = 0; i < puffs; i++) {
        const ph = (time * (heavy ? 0.5 : 0.34) + i * 0.29) % 1;
        const sx = base.x + (i - (puffs - 1) / 2) * halfW * 0.36 + Math.sin(time * 1.4 + i) * 3 * z;
        const sy = topY - ph * H * (heavy ? 0.55 : 0.35);
        ctx.fillStyle = 'rgba(50,42,36,' + ((heavy ? 0.2 : 0.11) * (1 - ph)).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(sx, sy, (3 + ph * (heavy ? 12 : 8)) * z, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 静态建筑本体（地基 + 墙体 / 屋顶 / 风化细节）
  drawArt(r, wx, wy, hsx, hsy) {
    r.box(wx, wy, 0, this.sx + 0.36, this.sy + 0.36, 0.16, '#A98B68',
      { outline: '#7C6042', outlineWidth: 1, shadowAO: false, rim: false });

    const fn = RENDERERS[this.type] || RENDERERS.shop;
    // 院子杂物：画在楼体之前，让楼前围栏/台阶正确遮挡
    yardClutter(r, wx, wy, hsx, hsy, this.variant, this.vFlags);
    fn.call(this, r, wx, wy, hsx, hsy);

    // 塔架 / 桥 / 场地类没有连续外墙，墙面挂件与墙身风化、涂装会浮空，跳过
    const bare = WALLKIT_SKIP[this.type];
    if (!bare) {
      // 独立个体：墙面挂件（每栋楼的外挂结构各不相同）
      wallKit(r, wx, wy, hsx, hsy, this.height, this.variant);
      // 风化细节（雨渍/裂缝/碎石）
      this.weathering(r, wx, wy, hsx, hsy);
      // 每栋建筑的独立涂装
      this.accentDetail(r, wx, wy, hsx, hsy);
    }
  }

  // 取（必要时烘焙）建筑美术精灵；旋转中的建筑、或不支持离屏画布时返回 null
  artSprite(r) {
    if (!r.worldSprite || !r.drawWorldSprite) return null;
    if (isFinite(this.rotation) && this.rotation) return null;
    const z = r.camZoom;
    const HW = TILE_W / 2 * z, HH = TILE_H / 2 * z, ZU = Z_UNIT * z;
    const hsx = this.sx / 2, hsy = this.sy / 2;
    const cx = (this.x - this.y) * HW;
    const cy = (this.x + this.y) * HH;
    const ex = (hsx + hsy) * HW + 6;
    const eyTop = (hsx + hsy) * HH + (this.height + 3.2) * ZU + 6;
    const eyBot = (hsx + hsy) * HH + 8;
    // 夜间窗灯是另一套外观，昼夜各烘焙一份
    const night = (r.darkK || 0) > 0.25 ? 'n' : 'd';
    const key = 'bld|' + this.type + '|' + this.styleId + '|' +
      Math.round(this.height * 10) + '|' + this.variant + this.vFlags + '|' + night;
    const bx = cx - ex, by = cy - eyTop;
    const spr = r.worldSprite(key, bx, by, ex * 2, eyTop + eyBot, 4,
      (rr) => this.drawArt(rr, this.x, this.y, hsx, hsy));
    if (!spr) return null;
    // 同类型建筑共用精灵，贴图位置按各自包围盒
    return { canvas: spr.canvas, w: spr.w, h: spr.h, bx: bx, by: by };
  }
}

module.exports = { Building };
