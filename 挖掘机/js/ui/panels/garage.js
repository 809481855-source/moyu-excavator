// 由 panels.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI } = require('../uiTheme.js');
const { CONFIG } = require('../../engine/config.js');
const { MODELS, getModel } = require('../../entities/excavatorModels.js');
const { Excavator } = require('../../entities/excavator.js');
const { vehicleScale, armPose, bucketSize } = require('../../entities/excavatorRig.js');
const {
  clipRound, MODEL_ACC_LABEL, modelPartNames, wrapLines, upgradeEffectText
} = require('./shared.js');
// ============================================================
// 车库面板与车型预览
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  // ---------- 车库改装面板（铲斗 / 传动轴 / 装甲 / 油箱） ----------
  drawGaragePanel() {
    const r = this.renderer, ctx = this.ctx;
    const W = this.layout.W, H = this.layout.H;
    const ex = this.world.excavator;
    const shelter = this.world.shelter;
    if (!ex) return;
    const defs = CONFIG.EXCAVATOR.UPGRADES;

    ctx.save();
    ctx.fillStyle = 'rgba(20,12,6,0.72)';
    ctx.fillRect(0, 0, W, H);

    const phone = !!this.layout.phone;
    const keys = ['bucket', 'driveshaft', 'armor', 'tank'];
    const pw = phone ? W - 40 : Math.min(560, W - 48);
    const rowH = phone ? 104 : 80;
    const headH = phone ? 96 : 76;
    const sectionH = phone ? 36 : 34;
    const footerH = phone ? 122 : 112;
    const ph = headH + (phone ? 50 : 48) + sectionH + keys.length * rowH + footerH;
    const px = (W - pw) / 2, py = Math.max(12, (H - ph) / 2);
    this.garageRect = { x: px, y: py, w: pw, h: ph };
    this.garageButtons = [];

    r.roundRect(px, py, pw, ph, 22, '#F6EBD4', '#8A6A44', 3);
    r.roundRect(px, py, pw, headH, 22, '#3B2A1C');
    ctx.fillStyle = '#3B2A1C';
    ctx.fillRect(px, py + headH - 20, pw, 20);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = UI.fontDialog(phone ? 24 : 20, true);
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('🔧 车库改装', px + 24, py + (phone ? 38 : 26));
    ctx.font = UI.fontDialog(phone ? 14 : 13);
    ctx.fillStyle = '#C7A981';
    ctx.fillText('改装立刻生效 · 与幸存者加成叠加', px + 24, py + (phone ? 70 : 54));

    // 关闭按钮
    const cbs = phone ? 56 : 40;
    const cbx = px + pw - cbs - (phone ? 14 : 12), cby = py + (headH - cbs) / 2;
    this.garageCloseRect = { x: cbx - 12, y: cby - 12, w: cbs + 24, h: cbs + 24 };
    const gCloseP = this.pointerInRect(this.garageCloseRect);
    r.roundRect(cbx, cby + (gCloseP ? 1 : 0), cbs, cbs, 12,
      gCloseP ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0.35)', 1.5);
    ctx.textAlign = 'center';
    ctx.font = UI.fontDialog(phone ? 22 : 20, true, 'sans-serif');
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('✕', cbx + cbs / 2, cby + cbs / 2 + 1 + (gCloseP ? 1 : 0));

    // 分区标题行：左侧“改装项”，右侧建材余量，避免余量数字孤零零漂浮
    const secY = py + headH + (phone ? 26 : 24);
    ctx.textAlign = 'left';
    ctx.font = UI.fontDialog(phone ? 16 : 13, true);
    ctx.fillStyle = '#5A4023';
    ctx.fillText('改装项', px + 26, secY);
    ctx.textAlign = 'right';
    ctx.font = UI.fontDialog(phone ? 16 : 13, true);
    ctx.fillStyle = '#7A5A32';
    ctx.fillText('🧱 建材 ' + (shelter.inventory.material || 0), px + pw - 26, secY);

    let yy = py + headH + (phone ? 50 : 48) + sectionH;
    for (const key of keys) {
      const def = defs[key];
      const lv = (ex.upgrades && ex.upgrades[key]) || 0;
      const maxLv = def.costs.length;
      const maxed = lv >= maxLv;
      const cost = ex.upgradeCost(key);
      const can = !maxed && (shelter.inventory.material || 0) >= cost;

      this.chip(px + 22, yy, pw - 44, rowH - (phone ? 14 : 10), 'rgba(255,255,255,0.62)',
        'rgba(138,106,68,0.35)', 1, 12);

      ctx.textAlign = 'left';
      ctx.font = UI.fontDialog(phone ? 18 : 16, true);
      ctx.fillStyle = '#3A2A1C';
      ctx.fillText(def.icon + ' ' + def.name, px + 38, yy + (phone ? 28 : 22));

      // 等级点阵
      const dotR = phone ? 7 : 5, dotGap = phone ? 22 : 16;
      for (let i = 0; i < maxLv; i++) {
        const dx = px + 40 + i * dotGap;
        ctx.beginPath();
        ctx.arc(dx, yy + (phone ? 62 : 44), dotR, 0, Math.PI * 2);
        ctx.fillStyle = i < lv ? UI.gold : 'rgba(255,255,255,0.55)';
        ctx.fill();
        ctx.strokeStyle = i < lv ? 'rgba(138,106,68,0.75)' : 'rgba(138,106,68,0.35)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      // 升级按钮（先算出按钮位置，效果文案只占按钮左侧剩余宽度）
      const bw = phone ? 128 : 124, bh = phone ? 58 : 44;
      const bx = px + pw - 22 - 16 - bw, by2 = yy + (rowH - (phone ? 14 : 10) - bh) / 2;
      const effX = px + 40 + maxLv * dotGap + 12;
      ctx.fillStyle = '#5A4023';
      UI.fitDialog(ctx, upgradeEffectText(key, lv), bx - effX - 12, phone ? 13 : 12);
      ctx.fillText(upgradeEffectText(key, lv), effX, yy + (phone ? 62 : 45));

      const upRect = { x: bx, y: by2, w: bw, h: bh };
      const upPressed = !maxed && this.pointerInRect(upRect);
      this.chip(bx, by2 + (upPressed ? 1 : 0), bw, bh, maxed ? 'rgba(150,150,150,0.18)'
        : (can ? (upPressed ? '#D9A82E' : '#E8B23C') : 'rgba(138,106,68,0.10)'),
        maxed ? 'rgba(120,110,100,0.4)' : (can ? '#8A6A44' : 'rgba(138,106,68,0.38)'), 1.2, 10);
      ctx.textAlign = 'center';
      ctx.font = UI.fontDialog(phone ? 15 : 13, true);
      ctx.fillStyle = maxed ? '#8A7050' : (can ? '#3A2A1C' : '#7A5A32');
      ctx.fillText(maxed ? '已满级' : '升级 ' + cost, bx + bw / 2, by2 + bh / 2 + (upPressed ? 1 : 0));
      ctx.textAlign = 'left';
      if (!maxed) this.garageButtons.push({ id: 'up_' + key, x: bx, y: by2, w: bw, h: bh });

      yy += rowH;
    }

    // 底部：按喇叭 / 关闭（留出独立的说明行，文字不再压到面板描边）
    const fw = (pw - 64) / 2, fh = phone ? 64 : 56;
    const fy = py + ph - fh - (phone ? 34 : 38);
    const hornRect = { x: px + 24, y: fy, w: fw, h: fh };
    const hornPressed = this.pointerInRect(hornRect);
    this.chip(hornRect.x, fy + (hornPressed ? 1 : 0), fw, fh,
      hornPressed ? '#DCC49A' : '#E6D3B0', '#8A6A44', 2, 14);
    ctx.textAlign = 'center';
    ctx.font = UI.fontDialog(phone ? 18 : 16, true);
    ctx.fillStyle = '#4A3620';
    ctx.fillText('🔔 按喇叭', px + 24 + fw / 2, fy + fh / 2 + 1 + (hornPressed ? 1 : 0));
    this.garageButtons.push({ id: '__horn', x: px + 24, y: fy, w: fw, h: fh });

    const gx = px + 40 + fw;
    const closeRect = { x: gx, y: fy, w: fw, h: fh };
    const closePressed = this.pointerInRect(closeRect);
    this.chip(gx, fy + (closePressed ? 1 : 0), fw, fh,
      closePressed ? '#2B1D12' : '#3B2A1C', '#8A6A44', 2, 14);
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('关闭', gx + fw / 2, fy + fh / 2 + 1 + (closePressed ? 1 : 0));
    this.garageButtons.push({ id: '__close', x: gx, y: fy, w: fw, h: fh });

    ctx.font = UI.fontDialog(phone ? 13 : 12);
    ctx.fillStyle = '#6A5232';
    ctx.fillText('改装效果与幸存者加成叠加 · 升级立刻生效', px + pw / 2, py + ph - (phone ? 16 : 16));

    ctx.restore();
  },
  // ---------- 车型缩略图：与实机共用车体渲染并缓存 ----------
  modelThumb(modelId, size) {
    const r = this.renderer;
    this._modelThumbs = this._modelThumbs || {};
    const dpr = Math.min(2, r.dpr || 1);
    const key = modelId + '|' + size + '|' + dpr;
    if (this._modelThumbs[key] !== undefined) return this._modelThumbs[key];
    const cv = this.opts && this.opts.createCanvas
      ? this.opts.createCanvas(Math.round(size * dpr), Math.round(size * dpr)) : null;
    if (!cv || !cv.getContext) { this._modelThumbs[key] = null; return null; }

    const c2 = cv.getContext('2d');
    c2.setTransform(1, 0, 0, 1, 0, 0);
    c2.clearRect(0, 0, cv.width, cv.height);
    c2.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 借用主渲染器的投影/明暗方法，但换成独立画布与独立取景
    const tr = Object.create(Object.getPrototypeOf(r));
    tr.ctx = c2;
    tr.width = 0; tr.height = 0;
    tr.camX = 0; tr.camY = 0;
    tr.camZoom = size / 243;
    tr.dpr = 1; tr.viewScale = 1; tr.outlineWidth = 1;
    tr.darkK = 0; tr.nightK = 0; tr.weatherK = 0; tr.quality = 1;
    tr.shadowK = 0;
    tr.time = 0.75;
    tr._colorMap = r._colorMap; tr._shadeMap = r._shadeMap;
    tr._rgbaMap = r._rgbaMap; tr._mixMap = r._mixMap;

    const probe = new Excavator(0, 0);
    probe.setModel(modelId);
    probe.rotation = -Math.PI / 18;
    c2.save();
    c2.translate(size * 0.5, size * 0.70);
    try {
      probe.render(tr);
    } catch (e) {
      this._modelThumbs[key] = null;
      c2.restore();
      return null;
    }
    c2.restore();
    this._modelThumbs[key] = cv;
    return cv;
  },
  // ---------- 大预览：把整车按几何包围盒铺满预览区（可任意角度） ----------
  drawModelPreview(rect, modelId, angle) {
    const r = this.renderer, ctx = this.ctx;
    const m = getModel(modelId), G = m.geom;
    const S = vehicleScale(m);

    // 借用主渲染器的投影方法，但独立取景（宽高 0 → 原点在 0,0）
    const tr = Object.create(Object.getPrototypeOf(r));
    tr.ctx = ctx;
    tr.width = 0; tr.height = 0;
    tr.camX = 0; tr.camY = 0; tr.camZoom = 1;
    tr.dpr = 1; tr.viewScale = 1;
    tr.outlineWidth = Math.max(1, r.outlineWidth || 1);
    tr.darkK = 0; tr.nightK = 0; tr.weatherK = 0;
    tr.quality = 1; tr.time = 0.75;
    tr.shadowK = 0;   // 阴影由面板自己画转台，避免额外离屏贴图
    tr._colorMap = r._colorMap; tr._shadeMap = r._shadeMap;
    tr._rgbaMap = r._rgbaMap; tr._mixMap = r._mixMap;

    const probe = new Excavator(0, 0);
    probe.setModel(modelId);
    probe.rotation = angle;
    const pose = armPose(probe, m);
    const bScale = bucketSize(probe, m);
    const basis = tr.worldToScreen(1, 0, 0);
    const horizontal = Math.SQRT2 * Math.abs(basis.x);
    const vertical = Math.SQRT2 * Math.abs(basis.y);
    const elevation = Math.abs(tr.worldToScreen(0, 0, 1).y);
    let halfWidth = 0, y0 = 0, y1 = 0;
    const sweep = (u, v, zMin, zMax) => {
      const radius = Math.hypot(u, v);
      halfWidth = Math.max(halfWidth, radius * horizontal);
      y0 = Math.min(y0, -radius * vertical - zMax * elevation);
      y1 = Math.max(y1, radius * vertical - zMin * elevation);
    };
    sweep(Math.max(G.trackLen / 2, G.hullLen / 2, m.acc.ripper ? 1.55 : 0),
      Math.max(G.trackV + G.trackW / 2, G.hullW / 2 + 0.15), 0, 0.75);
    if (m.acc.dozer) sweep(G.trackLen / 2 + 0.35, G.bladeW / 2, G.bladeLift, G.bladeLift + G.bladeH);
    sweep(Math.abs(G.cabU) + G.cabW / 2 + 0.08, G.cabV + G.cabD / 2 + 0.07,
      G.cabZ0, G.cabZ1 + 0.25);
    sweep(Math.abs(G.launchU) + 0.45, G.launchV + 0.10, G.launchZ - 0.40, G.launchZ + 0.50);
    sweep(G.gunU + 0.42, G.gunV + 0.08, G.gunZ - 0.15, G.gunZ + 0.12);
    sweep(pose.boomTip[0] + 0.16, 0.28, pose.boomTip[1] - 0.25, pose.boomTip[1] + 0.22);
    sweep(Math.max(pose.tooth[0] + 0.10, pose.stickTip[0] + 0.42 * bScale), G.bucketWidth / 2 + 0.06,
      Math.max(0, pose.tooth[2] - 0.16 * bScale), pose.stickTip[1] + 0.38 * bScale);
    const zoom = Math.min((rect.w - 24) / (2 * halfWidth * S), (rect.h - 24) / ((y1 - y0) * S));
    tr.camZoom = zoom;
    const ox = rect.x + rect.w / 2;
    const oy = rect.y + rect.h / 2 - (y0 + y1) / 2 * S * zoom;

    // 转台地面 + 落影
    const trackRx = (G.trackLen * 0.5 + G.trackW * 0.95) * Math.abs(basis.x) * zoom * S;
    ctx.save();
    ctx.translate(ox, oy);
    const sh = ctx.createRadialGradient(0, 0, trackRx * 0.12, 0, 0, trackRx * 1.18);
    sh.addColorStop(0, 'rgba(6,4,2,0.66)');
    sh.addColorStop(0.62, 'rgba(6,4,2,0.30)');
    sh.addColorStop(1, 'rgba(6,4,2,0)');
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.ellipse(0, 0, trackRx * 1.2, trackRx * 0.47, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(232,178,60,0.22)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, trackRx * 1.08, trackRx * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(232,178,60,0.10)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, trackRx * 1.42, trackRx * 0.56, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // 整车（与战斗中同一套绘制，所见即所得）
    ctx.save();
    ctx.translate(ox, oy);
    try { probe.render(tr); } catch (e) { /* 预览失败不影响面板 */ }
    ctx.restore();
  }
    });
  }
};

