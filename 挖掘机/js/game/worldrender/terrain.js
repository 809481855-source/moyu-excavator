// 由 worldRender.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI } = require('../../ui/uiTheme.js');
const { CONFIG } = require('../../engine/config.js');
const { NPC } = require('../../entities/npc.js');
const { PALETTE, TILE_W, TILE_H } = require('../../engine/renderer.js');
const { BOXY_BUILDINGS } = require('../worldConsts.js');
// ============================================================
// 海面 / 云层 / 地表补丁 / 树木 / 分区地表
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  // ============================================================
  // 海面涌浪：底层海洋与岛内近岸海面共用同一套笔触，保证质感连成一片
  // ============================================================
  paintSeaWaves(ctx, r, W, H) {
    const t = r.time != null ? r.time : Date.now() * 0.001;
    const zoom = r.camZoom || 1;
    const HH = TILE_H / 2 * zoom;
    const HW = TILE_W / 2 * zoom;
    const camU = (r.camY || 0) / (TILE_H / 2);
    const camV = (r.camX || 0) / (TILE_W / 2);
    const camWorldY = (camU - camV) / 2;
    const camWorldX = (camU + camV) / 2;
    const rowH = 104;
    const anchorY = ((camWorldY * HH) % rowH + rowH) % rowH - rowH;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      const baseY = anchorY + i * rowH;
      if (baseY < -40 || baseY > H + 40) continue;
      // 分段涌浪：长短不一、错落分布，避免泳池泳道那种长直线
      for (let sg = 0; sg < 3; sg++) {
        const hs = ((i * 131 + sg * 97) * 7919) >>> 0;
        const len = 80 + (hs % 120);
        const sx0 = ((sg * 0.29 + (hs % 41) / 300) % 1.08) * W - len * 0.4;
        ctx.beginPath();
        for (let k = 0; k <= 5; k++) {
          const px = sx0 + (k / 5) * len;
          const py = baseY + Math.sin((px + camWorldX * 26) * 0.011 + t * 0.7 + i * 1.7) * 9;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.085)';
        ctx.lineWidth = 7;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(206,240,255,0.17)';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
    }
    ctx.restore();
  },
  // ============================================================
  // 蓝天白云：高空云层 + 云影
  // 顶视角看不到天空，用“贴地漂过的大朵白云 + 下方云影”表现晴天的云
  // ============================================================
  cloudSprite(r, dark) {
    this._cloudSpr = this._cloudSpr || {};
    const key = dark ? 'dark' : 'light';
    if (this._cloudSpr[key]) return this._cloudSpr[key];
    const W = 340, H = 190;
    const cv = r && r.createCanvas ? r.createCanvas(W, H) : null;
    if (!cv || !cv.getContext) { this._cloudSpr[key] = null; return null; }
    const c = cv.getContext('2d');
    const rgb = dark ? '18,32,50' : '255,255,255';
    // 一朵云的团块：底部大团 + 上方几个小团，边缘更实，读起来才是云而不是雾
    const puffs = [
      [0.50, 0.66, 0.24, 1.00], [0.33, 0.70, 0.18, 0.90], [0.67, 0.68, 0.19, 0.92],
      [0.42, 0.52, 0.16, 0.86], [0.58, 0.50, 0.15, 0.84], [0.25, 0.62, 0.11, 0.62],
      [0.75, 0.60, 0.12, 0.66], [0.50, 0.42, 0.10, 0.58], [0.38, 0.44, 0.08, 0.44]
    ];
    for (const p of puffs) {
      const cx = p[0] * W, cy = p[1] * H, rr = p[2] * W;
      const g = c.createRadialGradient(cx, cy, rr * 0.25, cx, cy, rr);
      g.addColorStop(0, 'rgba(' + rgb + ',' + (0.95 * p[3]) + ')');
      g.addColorStop(0.72, 'rgba(' + rgb + ',' + (0.80 * p[3]) + ')');
      g.addColorStop(0.92, 'rgba(' + rgb + ',' + (0.34 * p[3]) + ')');
      g.addColorStop(1, 'rgba(' + rgb + ',0)');
      c.fillStyle = g;
      c.beginPath();
      c.ellipse(cx, cy, rr, rr * 0.72, 0, 0, Math.PI * 2);
      c.fill();
    }
    this._cloudSpr[key] = cv;
    return cv;
  },
  renderClouds(r) {
    const ctx = r.ctx, W = r.width, H = r.height;
    const nk = r.nightK || 0;
    const oc = r.overcast || 0;
    const lum = Math.max(0, 1 - nk * 1.45) * (1 - oc * 0.8);
    if (lum < 0.05) return;
    const t = r.time || 0;
    const wind = r.wind == null ? 0.2 : r.wind;
    const light = this.cloudSprite(r, false);
    const dark = this.cloudSprite(r, true);
    if (!light || !dark) return;
    this.drawClouds(ctx, W, H, t, wind, lum, 0.16, 0.11, light, dark);
  },
  // 云层绘制：body/shadow 透明度可调，海面用浓一些、陆地只留云影
  drawClouds(ctx, W, H, t, wind, lum, bodyA, shadowA, light, dark) {
    const drift = t * (7 + wind * 26);
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const s = Math.max(W, H) * (0.15 + (i % 3) * 0.045);
      const w = s * 1.85;
      const span = W + w * 1.4;
      const spd = 0.6 + (i % 3) * 0.35;
      const x = (((i * 0.21 + 0.05) * span) + drift * spd) % span - w * 0.7;
      const y = ((i * 0.37 + 0.03) % 1) * (H - s * 0.5) - s * 0.15;
      // 云影：往右下错开，读起来是高空云投在地面/海面上的影子
      if (shadowA > 0.001) {
        ctx.globalAlpha = shadowA * lum;
        ctx.drawImage(dark, x + s * 0.5, y + s * 0.36, w, s);
      }
      if (bodyA > 0.001) {
        ctx.globalAlpha = bodyA * lum;
        ctx.drawImage(light, x, y, w, s);
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  },
  // 沙滩上的贝壳/碎石小图（一次烘焙，逐格 drawImage）
  beachPebbleSprite(r) {
    if (this._beachPebble) return this._beachPebble;
    const cv = r && r.createCanvas ? r.createCanvas(20, 14) : null;
    if (!cv || !cv.getContext) { this._beachPebble = null; return null; }
    const c = cv.getContext('2d');
    const dots = [[5, 7, 2.6, 'rgba(146,120,84,0.42)'], [11, 5, 1.8, 'rgba(160,134,96,0.34)'],
      [14, 9, 1.5, 'rgba(120,98,68,0.30)'], [8, 10, 1.2, 'rgba(236,222,190,0.55)']];
    for (const d of dots) {
      c.fillStyle = d[3];
      c.beginPath();
      c.ellipse(d[0], d[1], d[2] * 1.35, d[2], 0, 0, Math.PI * 2);
      c.fill();
    }
    this._beachPebble = { cv, w: 20, h: 14 };
    return this._beachPebble;
  },
  // ============================================================
  // 分区地表贴片：沙滩 / 草地 / 农田 / 水泥 / 柏油 / 砂砾 / 泥土
  // 同类型瓦片合并成一条路径，一次填充 + 只描外轮廓，避免菱形马赛克
  // ============================================================
  drawTerrainPatch(r, pts, kind) {
    if (!pts || !pts.length) return;
    const ctx = r.ctx;
    const HW = TILE_W / 2 * r.camZoom;
    const HH = TILE_H / 2 * r.camZoom;

    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (let i = 0; i < pts.length; i += 4) {
      const x = pts[i], y = pts[i + 1];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }

    const isKind = (tx, ty) => {
      const row = this.tiles[ty];
      const tl = row && row[tx];
      return !!(tl && tl.type === kind);
    };

    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += 4) {
      const x = pts[i], y = pts[i + 1];
      ctx.moveTo(x, y - HH - 1.6);
      ctx.lineTo(x + HW + 1.6, y);
      ctx.lineTo(x, y + HH + 1.6);
      ctx.lineTo(x - HW - 1.6, y);
      ctx.closePath();
    }

    const g = ctx.createLinearGradient(0, minY - HH, 0, maxY + HH);
    if (kind === 'beach') {
      // 沙滩：比荒野沙地更亮更暖，靠近海水的一侧更浅
      g.addColorStop(0, '#FCF1D4');
      g.addColorStop(0.5, '#F5E4B8');
      g.addColorStop(1, '#EAD3A4');
    } else if (kind === 'grass') {
      g.addColorStop(0, '#82995A');
      g.addColorStop(0.5, '#6E894E');
      g.addColorStop(1, '#5B7441');
    } else if (kind === 'field') {
      g.addColorStop(0, '#9A8B52');
      g.addColorStop(0.5, '#8A7A44');
      g.addColorStop(1, '#77683A');
    } else if (kind === 'asphalt') {
      g.addColorStop(0, '#5E5C58');
      g.addColorStop(0.5, '#514F4B');
      g.addColorStop(1, '#45433F');
    } else if (kind === 'concrete') {
      g.addColorStop(0, '#A5A096');
      g.addColorStop(0.5, '#948F85');
      g.addColorStop(1, '#837E74');
    } else if (kind === 'gravel') {
      g.addColorStop(0, '#948E82');
      g.addColorStop(0.5, '#837D72');
      g.addColorStop(1, '#736D63');
    } else {
      g.addColorStop(0, '#A2835C');
      g.addColorStop(0.5, '#916F4A');
      g.addColorStop(1, '#7E5F3D');
    }
    ctx.fillStyle = g;
    ctx.fill();

    // 农田：合并区域裁剪一次，再画平行垄沟
    if (kind === 'field') {
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = 'rgba(96,80,42,0.34)';
      ctx.lineWidth = Math.max(1, 1.3 * r.camZoom);
      ctx.lineCap = 'round';
      const step = Math.max(6, 13 * r.camZoom);
      for (let yy = minY - HH; yy < maxY + HH; yy += step) {
        ctx.beginPath();
        ctx.moveTo(minX - HW, yy);
        ctx.lineTo(maxX + HW, yy + (maxX - minX) * 0.5);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 外轮廓（只画与异类相邻的边）
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += 4) {
      const x = pts[i], y = pts[i + 1], tx = pts[i + 2], ty = pts[i + 3];
      if (!isKind(tx + 1, ty)) { ctx.moveTo(x, y + HH); ctx.lineTo(x + HW, y); }
      if (!isKind(tx - 1, ty)) { ctx.moveTo(x, y - HH); ctx.lineTo(x - HW, y); }
      if (!isKind(tx, ty + 1)) { ctx.moveTo(x - HW, y); ctx.lineTo(x, y + HH); }
      if (!isKind(tx, ty - 1)) { ctx.moveTo(x + HW, y); ctx.lineTo(x, y - HH); }
    }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (kind === 'grass' || kind === 'field') {
      ctx.strokeStyle = 'rgba(58,74,38,0.26)';
      ctx.lineWidth = 1.8 * r.camZoom;
    } else if (kind === 'asphalt') {
      ctx.strokeStyle = 'rgba(38,37,35,0.4)';
      ctx.lineWidth = 1.6 * r.camZoom;
    } else if (kind === 'beach') {
      ctx.strokeStyle = 'rgba(186,160,116,0.28)';
      ctx.lineWidth = 1.4 * r.camZoom;
    } else {
      ctx.strokeStyle = 'rgba(92,82,68,0.3)';
      ctx.lineWidth = 1.4 * r.camZoom;
    }
    ctx.stroke();
    ctx.restore();
  },
  // ============================================================
  // 单棵树木：松树 / 桦树 / 枯松，极简矢量，按视口裁剪
  // ============================================================
  drawTree(r, tr) {
    const ctx = r.ctx;
    const z = r.camZoom;
    const wind = r.wind || 0.2;
    const t = r.time || 0;
    const b = r.worldToScreen(tr.x, tr.y, 0);
    const s = tr.s;
    const sway = Math.sin(t * (1.1 + wind * 1.6) + tr.phase) * (0.8 + wind * 2.2) * z;
    r.shadow(tr.x, tr.y, 0.3 * s, 0.19 * s, 0.36);

    if (tr.kind === 'birch') {
      const h = 40 * s * z;
      ctx.save();
      ctx.strokeStyle = '#D8D2BE';
      ctx.lineWidth = 3.0 * s * z;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.quadraticCurveTo(b.x + 2 * z + sway * 0.4, b.y - h * 0.55, b.x + 3 * z + sway, b.y - h);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(70,60,48,0.55)';
      ctx.lineWidth = 1.2 * z;
      for (let i = 1; i < 5; i++) {
        const yy = b.y - h * (0.18 + i * 0.14);
        ctx.beginPath();
        ctx.moveTo(b.x - 2 * z, yy);
        ctx.lineTo(b.x + 2.4 * z, yy + 1.2 * z);
        ctx.stroke();
      }
      ctx.fillStyle = '#5E7A3E';
      for (let i = 0; i < 4; i++) {
        const a = tr.phase + i * 1.6;
        ctx.beginPath();
        ctx.ellipse(b.x + 3 * z + Math.cos(a) * 9 * z + sway, b.y - h * 0.86 + Math.sin(a) * 4 * z,
          8 * z * s, 5 * z * s, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    if (tr.kind === 'deadPine') {
      const h = 34 * s * z;
      ctx.save();
      ctx.strokeStyle = '#6B5438';
      ctx.lineCap = 'round';
      ctx.lineWidth = 2.6 * s * z;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x + sway * 0.6, b.y - h);
      ctx.stroke();
      ctx.lineWidth = 1.3 * z;
      for (let i = 0; i < 5; i++) {
        const yy = b.y - h * (0.28 + i * 0.13);
        const dir = i % 2 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(b.x + sway * 0.5, yy);
        ctx.lineTo(b.x + dir * (7 + i * 1.4) * z + sway, yy - 5 * z);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    // 松树：三层三角冠 + 树干
    const h = 46 * s * z;
    ctx.save();
    ctx.strokeStyle = '#59431F';
    ctx.lineWidth = 2.8 * s * z;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x + sway * 0.5, b.y - h * 0.38);
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const yy = b.y - h * (0.22 + i * 0.24);
      const ww = (13 - i * 2.6) * s * z;
      const hh = h * 0.46;
      ctx.beginPath();
      ctx.moveTo(b.x + sway * (0.4 + i * 0.2), yy - hh);
      ctx.lineTo(b.x + ww, yy);
      ctx.lineTo(b.x - ww, yy);
      ctx.closePath();
      ctx.fillStyle = i === 0 ? '#2F4735' : (i === 1 ? '#3A563F' : '#476A4A');
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(160,190,140,0.28)';
    ctx.lineWidth = 1.2 * z;
    ctx.beginPath();
    ctx.moveTo(b.x + sway * 0.6, b.y - h * 0.94);
    ctx.lineTo(b.x - 10 * s * z, b.y - h * 0.34);
    ctx.stroke();
    ctx.restore();
  },
  // 城区地面标线：主干道路缘与井盖
  renderRegionGround(r) {
    const ctx = r.ctx;
    const W = r.width;
    const P = (u, v) => r.worldToScreen(u / 2 + v / 2, u / 2 - v / 2, 0);
    const city = this.regionList && this.regionList[7];
    if (!city) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(214,208,196,0.32)';
    ctx.lineWidth = 2 * r.camZoom;
    for (const dv of [-32, 34]) {
      const a = P(city.u - city.ru + 4, city.v + dv);
      const b = P(city.u + city.ru - 4, city.v + dv);
      if (a.x < -60 && b.x < -60) continue;
      if (a.x > W + 60 && b.x > W + 60) continue;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const u = city.u - 18 + (i % 3) * 18;
      const v = city.v - 22 + Math.floor(i / 3) * 44;
      const p = P(u, v);
      if (p.x < -30 || p.x > W + 30) continue;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 6 * r.camZoom, 3 * r.camZoom, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(52,50,46,0.5)';
      ctx.fill();
    }
    ctx.restore();
  },
  // 颜色微调辅助（让瓦片有自然变化）
  varyColor(color, factor) {
    if (color.startsWith('#')) {
      const hex = color.slice(1);
      let r = parseInt(hex.slice(0, 2), 16);
      let g = parseInt(hex.slice(2, 4), 16);
      let b = parseInt(hex.slice(4, 6), 16);
      
      if (factor >= 0) {
        r = Math.min(255, Math.floor(r + (255 - r) * factor));
        g = Math.min(255, Math.floor(g + (255 - g) * factor));
        b = Math.min(255, Math.floor(b + (255 - b) * factor));
      } else {
        r = Math.max(0, Math.floor(r * (1 + factor)));
        g = Math.max(0, Math.floor(g * (1 + factor)));
        b = Math.max(0, Math.floor(b * (1 + factor)));
      }
      
      return `rgb(${r},${g},${b})`;
    }
    return color;
  }
    });
  }
};
