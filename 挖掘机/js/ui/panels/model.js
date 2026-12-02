// 由 panels.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI } = require('../uiTheme.js');
const { CONFIG } = require('../../engine/config.js');
const { MODELS, getModel } = require('../../entities/excavatorModels.js');
const { Excavator } = require('../../entities/excavator.js');
const { vehicleScale, armPose, bucketSize } = require('../../entities/excavatorRig.js');
const {
  clipRound, MODEL_ACC_LABEL, modelPartNames, wrapLines, wrapLinesDialog, upgradeEffectText
} = require('./shared.js');
// ============================================================
// 车型选择面板
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  // ---------- 换车面板：大预览可旋转 + 车型详情 + 10 款快速切换 ----------
  drawModelPanel() {
    const r = this.renderer, ctx = this.ctx;
    const W = this.layout.W, H = this.layout.H;
    const ex = this.world.excavator;
    if (!ex) return;
    const cur = ex.modelId;
    const curModel = getModel(cur);
    if (this.modelPreviewAngle == null) this.modelPreviewAngle = -Math.PI / 9;

    ctx.save();
    ctx.fillStyle = 'rgba(20,12,6,0.78)';
    ctx.fillRect(0, 0, W, H);

    const phone = !!this.layout.phone;
    const headH = phone ? 96 : 76;
    const pad = phone ? 20 : 18;
    const previewH = phone ? 430 : 380;
    const infoH = phone ? 190 : 210;
    const cols = phone ? 2 : 3;
    const gap = phone ? 12 : 10;
    const cardH = phone ? 84 : 128;
    const rows = Math.ceil(MODELS.length / cols);
    const titleH = phone ? 30 : 30;
    const footerH = phone ? 72 : 66;
    const pw = phone ? W - 40 : Math.min(660, W - 40);
    const ph = headH + 10 + previewH + 10 + infoH + 10 + titleH +
      rows * cardH + (rows - 1) * gap + 10 + footerH + 16;
    const px = (W - pw) / 2, py = Math.max(10, (H - ph) / 2);
    this.modelPanelRect = { x: px, y: py, w: pw, h: ph };
    this.modelPanelButtons = [];

    r.roundRect(px, py, pw, ph, 22, '#F6EBD4', '#8A6A44', 3);
    r.roundRect(px, py, pw, headH, 22, '#3B2A1C');
    ctx.fillStyle = '#3B2A1C';
    ctx.fillRect(px, py + headH - 20, pw, 20);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = UI.fontDialog(phone ? 24 : 20, true);
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('🚜 更换挖掘机', px + pad + 4, py + (phone ? 38 : 26));
    ctx.font = UI.fontDialog(phone ? 14 : 13);
    ctx.fillStyle = '#C7A981';
    UI.fitDialog(ctx, '拖动查看整车 · 只换外观，改装与数值保留', pw - pad * 2 - 84, phone ? 14 : 13);
    ctx.fillText('拖动查看整车 · 只换外观，改装与数值保留',
      px + pad + 4, py + (phone ? 70 : 54));

    // 关闭按钮（与改装面板同一套规格）
    const cbs = phone ? 56 : 40;
    const cbx = px + pw - cbs - (phone ? 14 : 12), cby = py + (headH - cbs) / 2;
    this.modelPanelCloseRect = { x: cbx - 12, y: cby - 12, w: cbs + 24, h: cbs + 24 };
    const cCloseP = this.pointerInRect(this.modelPanelCloseRect);
    r.roundRect(cbx, cby + (cCloseP ? 1 : 0), cbs, cbs, 12,
      cCloseP ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0.35)', 1.5);
    ctx.textAlign = 'center';
    ctx.font = UI.fontDialog(phone ? 22 : 20, true, 'sans-serif');
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('✕', cbx + cbs / 2, cby + cbs / 2 + 1 + (cCloseP ? 1 : 0));

    // ================= 大预览区 =================
    const pv = { x: px + pad, y: py + headH + 10, w: pw - pad * 2, h: previewH };
    this.modelPreviewRect = pv;

    ctx.save();
    clipRound(ctx, pv.x, pv.y, pv.w, pv.h, 16);
    ctx.clip();
    const pg = ctx.createLinearGradient(0, pv.y, 0, pv.y + pv.h);
    pg.addColorStop(0, '#4B3927');
    pg.addColorStop(0.45, '#2E2417');
    pg.addColorStop(1, '#181310');
    ctx.fillStyle = pg;
    ctx.fillRect(pv.x, pv.y, pv.w, pv.h);
    const gx = pv.x + pv.w / 2, gy = pv.y + pv.h * 0.40;
    const rg = ctx.createRadialGradient(gx, gy, 8, gx, gy, pv.w * 0.62);
    rg.addColorStop(0, 'rgba(232,178,60,0.24)');
    rg.addColorStop(0.55, 'rgba(232,178,60,0.07)');
    rg.addColorStop(1, 'rgba(232,178,60,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(pv.x, pv.y, pv.w, pv.h);
    const vg = ctx.createLinearGradient(0, pv.y + pv.h * 0.55, 0, pv.y + pv.h);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.52)');
    ctx.fillStyle = vg;
    ctx.fillRect(pv.x, pv.y, pv.w, pv.h);
    this.drawModelPreview(pv, cur, this.modelPreviewAngle);
    ctx.restore();
    r.roundRect(pv.x, pv.y, pv.w, pv.h, 16, null, '#8A6A44', 2);

    // 拖动提示 + 当前视角角度
    const hintH = phone ? 38 : 30;
    ctx.font = UI.fontDialog(phone ? 14 : 12, true);
    const hintText = '👆 左右拖动旋转';
    const hintW = Math.min(pv.w - 24, (ctx.measureText(hintText).width || 120) + 22);
    const hx = pv.x + 12, hy = pv.y + 12;
    r.roundRect(hx, hy, hintW, hintH, hintH / 2, 'rgba(20,14,8,0.66)', 'rgba(232,178,60,0.45)', 1.2);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText(hintText, hx + hintW / 2, hy + hintH / 2 + 1);

    const deg = ((this.modelPreviewAngle * 180 / Math.PI) % 360 + 360) % 360;
    const degText = '视角 ' + String(Math.round(deg)).padStart(3, '0') + '°';
    ctx.font = UI.fontDialog(phone ? 14 : 12, true);
    const degW = Math.min(pv.w * 0.4, (ctx.measureText(degText).width || 80) + 22);
    const dx0 = pv.x + pv.w - 12 - degW, dy0 = pv.y + 12;
    r.roundRect(dx0, dy0, degW, hintH, hintH / 2, 'rgba(20,14,8,0.66)', 'rgba(232,178,60,0.35)', 1.2);
    ctx.fillStyle = '#E8B23C';
    ctx.fillText(degText, dx0 + degW / 2, dy0 + hintH / 2 + 1);

    // 左右旋转按钮（点按也能转，方便单手操作）
    const rbs = phone ? 56 : 48;
    const rby = pv.y + pv.h / 2 - rbs / 2;
    for (const side of [-1, 1]) {
      const bx = side < 0 ? pv.x + 10 : pv.x + pv.w - 10 - rbs;
      const hit = { x: bx, y: rby, w: rbs, h: rbs };
      const pressed = this.pointerInRect(hit);
      ctx.beginPath();
      ctx.arc(bx + rbs / 2, rby + rbs / 2 + (pressed ? 1 : 0), rbs / 2, 0, Math.PI * 2);
      ctx.fillStyle = pressed ? 'rgba(232,178,60,0.34)' : 'rgba(20,14,8,0.58)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(232,178,60,0.55)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#F7EEDA';
      ctx.font = UI.fontDialog(phone ? 26 : 22, true, 'sans-serif');
      ctx.fillText(side < 0 ? '‹' : '›', bx + rbs / 2, rby + rbs / 2 + 2 + (pressed ? 1 : 0));
      this.modelPanelButtons.push({ id: side < 0 ? '__rotL' : '__rotR', x: bx, y: rby, w: rbs, h: rbs });
    }

    // ================= 车型详情 =================
    const ix = px + pad, iy = pv.y + pv.h + 10, iw = pw - pad * 2;
    r.roundRect(ix, iy, iw, infoH, 14, 'rgba(255,255,255,0.66)', 'rgba(138,106,68,0.35)', 1.2);

    const badge = phone ? 38 : 38;
    r.roundRect(ix + 10, iy + 10, badge, badge, 8, curModel.accent, 'rgba(60,42,24,0.45)', 1);
    ctx.textAlign = 'center';
    ctx.font = UI.fontDialog(phone ? 16 : 13, true, 'sans-serif');
    ctx.fillStyle = '#2A1C10';
    ctx.fillText(curModel.serial, ix + 10 + badge / 2, iy + 10 + badge / 2 + 1);

    const nameX = ix + 10 + badge + 10;
    const nameY = iy + 10 + badge / 2;
    const rightReserve = phone ? 118 : 118;
    const nameMaxW = iw - (nameX - ix) - rightReserve;
    ctx.textAlign = 'left';
    UI.fitDialog(ctx, curModel.name, nameMaxW, phone ? 20 : 17, true);
    ctx.fillStyle = '#3A2A1C';
    ctx.fillText(curModel.name, nameX, nameY);
    const nameW = Math.min(nameMaxW, ctx.measureText(curModel.name).width);

    // 风格标签
    ctx.font = UI.fontDialog(phone ? 13 : 11, true);
    const tagW = Math.min(iw - nameW - 70, ctx.measureText(curModel.tag).width + 18);
    const tagX = nameX + nameW + 8;
    r.roundRect(tagX, nameY - 13, tagW, 26, 13,
      'rgba(138,106,68,0.16)', 'rgba(138,106,68,0.35)', 1);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#6A4E2C';
    ctx.fillText(curModel.tag, tagX + tagW / 2, nameY);

    ctx.textAlign = 'right';
    ctx.font = UI.fontDialog(phone ? 14 : 12, true);
    ctx.fillStyle = '#8A6A1E';
    ctx.fillText('✓ 使用中', ix + iw - 12, nameY);

    // 描述（两档都允许两行，字号不小于 20）
    ctx.textAlign = 'left';
    ctx.fillStyle = '#5A4023';
    const descY = iy + 10 + badge + (phone ? 12 : 8);
    const dlines = wrapLinesDialog(ctx, curModel.desc, iw - 20, phone ? 14 : 12, false, 2);
    for (let i = 0; i < dlines.length; i++) {
      ctx.font = UI.fontDialog(phone ? 14 : 12);
      ctx.fillText(dlines[i], ix + 10, descY + i * 26);
    }

    // 由 geom 推导的结构参数（两列，字号 20 也放得下）
    const stats = [
      ['车长', curModel.geom.trackLen.toFixed(2) + 'm'],
      ['车宽', (curModel.geom.trackV * 2 + curModel.geom.trackW).toFixed(2) + 'm'],
      ['车高', Math.max(curModel.geom.cabZ1, curModel.geom.launchZ || 0).toFixed(2) + 'm'],
      ['斗齿', (curModel.geom.teeth || 0) + ' 齿']
    ];
    const scols = 2;
    const statW = (iw - 20 - (scols - 1) * 8) / scols;
    const statH = phone ? 30 : 34;
    const statTop = iy + infoH - (phone ? 96 : 106);
    for (let i = 0; i < stats.length; i++) {
      const sx = ix + 10 + (i % scols) * (statW + 8);
      const sy = statTop + Math.floor(i / scols) * (statH + 6);
      r.roundRect(sx, sy, statW, statH, 8, 'rgba(232,178,60,0.15)', 'rgba(138,106,68,0.30)', 1);
      ctx.textAlign = 'center';
      ctx.font = UI.fontDialog(phone ? 13 : 11, true);
      ctx.fillStyle = '#4A3620';
      UI.fitDialog(ctx, stats[i][0] + ' ' + stats[i][1], statW - 10, phone ? 13 : 11, true);
      ctx.fillText(stats[i][0] + ' ' + stats[i][1], sx + statW / 2, sy + statH / 2 + 1);
    }

    // 附加部件清单
    const parts = modelPartNames(curModel);
    const partsText = parts.length ? ('附加：' + parts.join(' · ')) : '附加：标准装甲，无外挂部件';
    ctx.textAlign = 'left';
    UI.fitDialog(ctx, partsText, iw - 20, phone ? 13 : 11, false);
    ctx.fillStyle = '#6A5232';
    ctx.fillText(partsText, ix + 10, iy + infoH - (phone ? 14 : 18));

    // ================= 车型列表 =================
    const listTop = iy + infoH + 10;
    ctx.textAlign = 'left';
    ctx.font = UI.fontDialog(phone ? 16 : 14, true);
    ctx.fillStyle = '#5A4023';
    ctx.fillText('全部车型', ix, listTop + titleH / 2);
    ctx.textAlign = 'right';
    ctx.font = UI.fontDialog(phone ? 13 : 12);
    ctx.fillStyle = '#8A7050';
    ctx.fillText('共 ' + MODELS.length + ' 款 · 点击切换', ix + iw, listTop + titleH / 2);

    const y0 = listTop + titleH;
    const cardW = (iw - gap * (cols - 1)) / cols;
    for (let i = 0; i < MODELS.length; i++) {
      const m = MODELS[i];
      const col = i % cols, row = Math.floor(i / cols);
      const cx = ix + col * (cardW + gap);
      const cy = y0 + row * (cardH + gap);
      const selected = m.id === cur;
      const cardRect = { x: cx, y: cy, w: cardW, h: cardH };
      const pressed = this.pointerInRect(cardRect);
      const dy = pressed ? 1 : 0;

      r.roundRect(cx, cy + dy, cardW, cardH, 12,
        selected ? 'rgba(232,178,60,0.26)' : (pressed ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.62)'),
        selected ? '#E8B23C' : 'rgba(138,106,68,0.35)', selected ? 2.4 : 1);

      const tsize = phone ? 62 : 78;
      const tx = phone ? cx + 9 : cx + (cardW - tsize) / 2;
      const ty = phone ? cy + dy + (cardH - tsize) / 2 : cy + dy + 7;
      r.roundRect(tx, ty, tsize, tsize, 8, 'rgba(58,38,22,0.14)', 'rgba(138,106,68,0.25)', 1);
      const thumb = this.modelThumb(m.id, Math.round(tsize));
      if (thumb) {
        ctx.save();
        clipRound(ctx, tx + 1, ty + 1, tsize - 2, tsize - 2, 7);
        ctx.clip();
        ctx.drawImage(thumb, tx, ty, tsize, tsize);
        ctx.restore();
      }

      if (phone) {
        const textX = tx + tsize + 12;
        ctx.textAlign = 'left';
        UI.fitDialog(ctx, m.name, cx + cardW - textX - 12, 16, true);
        ctx.fillStyle = selected ? '#8A6A1E' : '#3A2A1C';
        ctx.fillText(m.name, textX, cy + dy + 30);
        ctx.font = UI.fontDialog(13, true);
        ctx.fillStyle = '#7A5A32';
        ctx.fillText(m.tag, textX, cy + dy + 58);
      } else {
        ctx.textAlign = 'center';
        UI.fitDialog(ctx, m.name, cardW - 14, 16, true);
        ctx.fillStyle = selected ? '#8A6A1E' : '#3A2A1C';
        ctx.fillText(m.name, cx + cardW / 2, cy + dy + cardH - 20);
      }

      // 车型强调色（帮助快速区分）
      const sw = phone ? 13 : 12;
      r.roundRect(cx + cardW - sw - 8, cy + dy + 8, sw, sw, 4,
        m.accent, 'rgba(40,30,20,0.45)', 1);
      if (selected) {
        ctx.textAlign = 'center';
        ctx.font = UI.fontDialog(phone ? 14 : 12, true, 'sans-serif');
        ctx.fillStyle = '#8A6A1E';
        ctx.fillText('✓', cx + cardW - sw - 8 + sw / 2, cy + dy + 8 + sw / 2 + 1);
      }

      this.modelPanelButtons.push({ id: 'model_' + m.id, x: cx, y: cy, w: cardW, h: cardH });
    }

    // ================= 底部关闭 =================
    const fw = iw, fh = footerH - 10;
    const fy = py + ph - footerH - 4;
    const closeRect = { x: ix, y: fy, w: fw, h: fh };
    const closePressed = this.pointerInRect(closeRect);
    this.chip(ix, fy + (closePressed ? 1 : 0), fw, fh,
      closePressed ? '#2B1D12' : '#3B2A1C', '#8A6A44', 2, 14);
    ctx.textAlign = 'center';
    ctx.font = UI.fontDialog(phone ? 18 : 16, true);
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('关闭', ix + fw / 2, fy + fh / 2 + 1 + (closePressed ? 1 : 0));
    this.modelPanelButtons.push({ id: '__close', x: ix, y: fy, w: fw, h: fh });

    ctx.restore();
  }
    });
  }
};

