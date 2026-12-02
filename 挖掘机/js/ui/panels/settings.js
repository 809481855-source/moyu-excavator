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
// 设置 / 结算 / 重开确认
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  // ---------- 设置面板（背景音乐 / 挖掘机引擎 / 音效 三档独立调节） ----------
  drawSettings() {
    const r = this.renderer, ctx = this.ctx;
    const W = this.layout.W, H = this.layout.H;
    ctx.save();
    ctx.fillStyle = 'rgba(20,12,6,0.72)';
    ctx.fillRect(0, 0, W, H);

    const phone = !!this.layout.phone;
    const pw = phone ? W - 40 : Math.min(560, W - 56);
    const ph = phone ? 748 : 712;
    const headH = phone ? 96 : 76;
    const px = (W - pw) / 2, py = Math.max(12, (H - ph) / 2);
    this.settingsRect = { x: px, y: py, w: pw, h: ph };

    r.roundRect(px, py, pw, ph, 22, '#F6EBD4', '#8A6A44', 3);
    r.roundRect(px, py, pw, headH, 22, '#3B2A1C');
    ctx.fillStyle = '#3B2A1C';
    ctx.fillRect(px, py + headH - 20, pw, 20);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = UI.fontDialog(phone ? 24 : 20, true);
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('⚙ 设置', px + 24, py + (phone ? 38 : 26));
    ctx.font = UI.fontDialog(phone ? 14 : 13);
    ctx.fillStyle = '#C7A981';
    ctx.fillText('声音与界面字号 · 按本机保存', px + 24, py + (phone ? 70 : 54));

    // 关闭按钮
    const cbs = phone ? 56 : 40;
    const cbx = px + pw - cbs - (phone ? 14 : 14), cby = py + (headH - cbs) / 2;
    this.settingsCloseRect = { x: cbx - 12, y: cby - 12, w: cbs + 24, h: cbs + 24 };
    const stCloseP = this.pointerInRect(this.settingsCloseRect);
    r.roundRect(cbx, cby + (stCloseP ? 1 : 0), cbs, cbs, 12,
      stCloseP ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0.35)', 1.5);
    ctx.textAlign = 'center';
    ctx.font = UI.fontDialog(phone ? 22 : 20, true, 'sans-serif');
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('✕', cbx + cbs / 2, cby + cbs / 2 + 1 + (stCloseP ? 1 : 0));

    // 三个音量滑块（背景音乐 / 挖掘机引擎 / 音效 完全独立）
    const rows = [
      { id: 'music', icon: '🎵', label: '背景音乐', value: this.audio.musicVolume },
      { id: 'engine', icon: '🚜', label: '挖掘机引擎', value: this.audio.engineVolume },
      { id: 'sfx', icon: '🔊', label: '音效', value: this.audio.sfxVolume }
    ];
    const startY = py + (phone ? 152 : 136);
    const pitch = phone ? 100 : 90;
    const trackX = px + (phone ? 240 : 210);
    const trackW = pw - (phone ? 240 : 210) - (phone ? 120 : 96);
    const trackH = phone ? 16 : 12;
    const knobR = phone ? 13 : 9;
    this.settingsTracks = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const ry = startY + i * pitch;
      ctx.textAlign = 'left';
      ctx.font = UI.fontDialog(phone ? 18 : 16, true);
      ctx.fillStyle = '#4A3620';
      ctx.fillText(row.icon + ' ' + row.label, px + 28, ry);

      const tx = trackX, tw = trackW;
      const x0 = tx + 8, x1 = tx + tw - 8;
      const kx = x0 + (x1 - x0) * row.value;
      const active = !this.audio.muted;

      r.roundRect(tx, ry - trackH / 2, tw, trackH, trackH / 2, 'rgba(138,106,68,0.18)');
      r.roundRect(tx, ry - trackH / 2, tw * row.value, trackH, trackH / 2,
        active ? UI.gold : 'rgba(160,148,132,0.75)');
      ctx.beginPath();
      ctx.arc(kx, ry, knobR, 0, Math.PI * 2);
      ctx.fillStyle = '#FBF1DA';
      ctx.fill();
      ctx.strokeStyle = '#8A6A44';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.textAlign = 'right';
      ctx.font = UI.fontDialog(phone ? 16 : 15, true);
      ctx.fillStyle = '#5A4023';
      ctx.fillText(Math.round(row.value * 100) + '%', px + pw - 30, ry);

      // 拖动热区比视觉轨道更高，手指更好抓
      this.settingsTracks.push({ id: row.id, x: tx, y: ry - (phone ? 32 : 24), w: tw, h: phone ? 64 : 48 });
    }

    // ---- 界面字号：标准 / 大（手机档默认大，写进本机 Storage） ----
    const fry = startY + rows.length * pitch;
    ctx.textAlign = 'left';
    ctx.font = UI.fontDialog(phone ? 18 : 16, true);
    ctx.fillStyle = '#4A3620';
    ctx.fillText('Aa 界面字号', px + 28, fry);
    const fw2 = phone ? 168 : 140, fh2 = phone ? 56 : 44;
    const fx2 = px + pw - 30 - fw2, fy2 = fry - fh2 / 2;
    // 整行（标题 + 右侧按钮）都可点击，避免用户点文字没反应；
    // 给整行加一层淡底，让“这一行可点”在视觉上成立
    const rowH2 = phone ? 76 : 70;
    this.settingsFontRect = { x: px + 16, y: fry - rowH2 / 2, w: pw - 32, h: rowH2 };
    const fp = this.pointerInRect(this.settingsFontRect);
    r.roundRect(this.settingsFontRect.x, this.settingsFontRect.y, this.settingsFontRect.w, this.settingsFontRect.h,
      14, fp ? 'rgba(232,178,60,0.16)' : 'rgba(255,255,255,0.42)', 'rgba(138,106,68,0.22)', 1);
    r.roundRect(fx2, fy2, fw2, fh2, 12, fp ? '#DBC28F' : '#E6D3B0', '#8A6A44', 2);
    ctx.textAlign = 'center';
    ctx.font = UI.fontDialog(phone ? 16 : 15, true);
    ctx.fillStyle = '#4A3620';
    ctx.fillText(UI.largeNow() ? '大字号' : '标准', fx2 + fw2 / 2, fry + 1);

    // 全部静音 / 恢复
    const bw = Math.min(phone ? 280 : 220, (pw - 72) / 2), bh = phone ? 72 : 56;
    const bx = px + pw / 2 - bw - 8, by = py + (phone ? 524 : 500);
    this.settingsMuteRect = { x: bx, y: by, w: bw, h: bh };
    const on = !this.audio.muted;
    const mutePressed = this.pointerInRect(this.settingsMuteRect);
    r.roundRect(bx, by + (mutePressed ? 1 : 0), bw, bh, 16, on ? '#E6D3B0' : '#E15241',
      on ? '#8A6A44' : '#8A2A20', 2.4);
    ctx.textAlign = 'center';
    ctx.font = UI.fontDialog(phone ? 18 : 17, true);
    ctx.fillStyle = on ? '#4A3620' : '#FFF3EA';
    ctx.fillText(on ? '🔊 全部声音开启' : '🔇 全部静音', bx + bw / 2, by + bh / 2 + 1 + (mutePressed ? 1 : 0));

    const gx = px + pw / 2 + 8;
    this.settingsGuideRect = { x: gx, y: by, w: bw, h: bh };
    const guidePressed = this.pointerInRect(this.settingsGuideRect);
    r.roundRect(gx, by + (guidePressed ? 1 : 0), bw, bh, 16, guidePressed ? '#DCC49A' : '#E6D3B0', '#8A6A44', 2.4);
    ctx.fillStyle = '#4A3620';
    ctx.fillText('🧭 重看引导', gx + bw / 2, by + bh / 2 + 1 + (guidePressed ? 1 : 0));

    // 切换账号：保存当前进度后回到登录界面，可改登其他账号
    const aw = pw - (phone ? 40 : 48), ah = phone ? 72 : 56;
    const ax = px + (pw - aw) / 2, ay = by + bh + (phone ? 14 : 16);
    this.settingsAccountRect = { x: ax, y: ay, w: aw, h: ah };
    const accPressed = this.pointerInRect(this.settingsAccountRect);
    r.roundRect(ax, ay + (accPressed ? 1 : 0), aw, ah, 16,
      accPressed ? '#DCC49A' : '#E6D3B0', '#8A6A44', 2.4);
    ctx.textAlign = 'center';
    ctx.font = UI.fontDialog(phone ? 18 : 17, true);
    ctx.fillStyle = '#4A3620';
    ctx.fillText('👤 切换账号', ax + aw / 2, ay + ah / 2 + 1 + (accPressed ? 1 : 0));

    ctx.font = UI.fontDialog(phone ? 13 : 12);
    ctx.fillStyle = '#6A5232';
    ctx.fillText('音乐 / 引擎 / 音效独立保存 · 点面板外关闭', px + pw / 2, py + ph - (phone ? 20 : 18));
    ctx.restore();
  },
  drawGameOver() {
    const r = this.renderer;
    const ctx = this.ctx;
    const W = this.layout.W, H = this.layout.H;
    const phone = !!this.layout.phone;
    const excavatorDead = this.world.excavator.hp <= 0;

    ctx.save();
    // 双层压暗：整体红黑 + 中心径向，让结算面板成为唯一视觉焦点
    ctx.fillStyle = 'rgba(42,8,6,0.78)';
    ctx.fillRect(0, 0, W, H);
    const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.12,
      W / 2, H / 2, Math.max(W, H) * 0.72);
    vg.addColorStop(0, 'rgba(60,10,6,0.1)');
    vg.addColorStop(1, 'rgba(20,4,2,0.6)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    const pw = phone ? W - 56 : 520;
    const ph = phone ? 500 : 460;
    const px = (W - pw) / 2, py = (H - ph) / 2;
    const headH = phone ? 96 : 78;
    r.roundRect(px + 4, py + 6, pw, ph, 24, 'rgba(8,5,3,0.32)');
    r.roundRect(px, py, pw, ph, 24, '#F6EBD4', '#8A6A44', 3);
    r.roundRect(px, py, pw, headH, 24, '#3B2A1C');
    ctx.fillStyle = '#3B2A1C';
    ctx.fillRect(px, py + headH - 22, pw, 22);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = UI.fontDialog(phone ? 30 : 26, true);
    ctx.fillStyle = '#FFB3A2';
    ctx.fillText(excavatorDead ? '☠ 挖掘机报废' : '☠ 基地失守', px + pw / 2, py + (phone ? 40 : 32));
    ctx.font = UI.fontDialog(phone ? 14 : 12);
    ctx.fillStyle = '#C7A981';
    ctx.fillText('本次远征结束 · 营地布局与建筑等级会保留', px + pw / 2, py + (phone ? 74 : 58));
    ctx.fillStyle = 'rgba(232,178,60,0.85)';
    ctx.fillRect(px + 24, py + headH - 6, pw - 48, 2);

    // 三列战绩：重要数字用金色，标签退后一层
    const stats = [
      { label: '存活时长', value: this.fmtSurviveTime(this.gameTime) },
      { label: '坚持天数', value: '第 ' + this.world.shelter.day + ' 天' },
      { label: '击杀丧尸', value: String(this.kills || 0) }
    ];
    const statTop = py + headH + (phone ? 34 : 30);
    const colW = (pw - 56) / 3;
    const statH = phone ? 84 : 84;
    ctx.strokeStyle = 'rgba(138,106,68,0.24)';
    ctx.lineWidth = 1.2;
    for (let i = 1; i < 3; i++) {
      const dx = px + 28 + colW * i;
      ctx.beginPath();
      ctx.moveTo(dx, statTop + 6);
      ctx.lineTo(dx, statTop + statH - 6);
      ctx.stroke();
    }
    for (let i = 0; i < stats.length; i++) {
      const cx = px + 28 + colW * i + colW / 2;
      ctx.font = UI.fontDialog(phone ? 14 : 12, true);
      ctx.fillStyle = '#7A5A32';
      ctx.fillText(stats[i].label, cx, statTop + (phone ? 20 : 20));
      ctx.font = UI.fontDialog(phone ? 28 : 24, true);
      ctx.fillStyle = '#B8871E';
      ctx.fillText(stats[i].value, cx, statTop + (phone ? 56 : 56));
    }

    ctx.font = UI.fontDialog(phone ? 14 : 12);
    ctx.fillStyle = '#6A5232';
    UI.fitDialog(ctx, '物资、油量与天数已重置，建筑等级与营地外掉落保留', pw - 56, phone ? 14 : 12);
    ctx.fillText('物资、油量与天数已重置，建筑等级与营地外掉落保留', px + pw / 2, py + (phone ? 272 : 230));

    const bw = pw - 80, bh = phone ? 88 : 64;
    const bx = px + 40, by = py + ph - bh - (phone ? 56 : 52);
    r.roundRect(bx, by, bw, bh, 16, '#E8B23C', '#8A6A44', 2.4);
    ctx.fillStyle = '#3A2A1C';
    ctx.font = UI.fontDialog(phone ? 24 : 21, true);
    ctx.fillText('重新开始', bx + bw / 2, by + bh / 2 + 1);

    ctx.font = UI.fontDialog(phone ? 13 : 12);
    ctx.fillStyle = '#6A5232';
    ctx.fillText('点击任意位置也可重新开始', px + pw / 2, py + ph - (phone ? 24 : 20));
    ctx.restore();
  },
  fmtSurviveTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const mm = Math.floor(s / 60), ss = s % 60;
    return (mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss;
  },
  // ---------- 重新开局确认 ----------
  drawRestartConfirm() {
    const r = this.renderer, ctx = this.ctx;
    const W = this.layout.W, H = this.layout.H;
    ctx.save();
    ctx.fillStyle = 'rgba(12,8,4,0.66)';
    ctx.fillRect(0, 0, W, H);

    const phone = !!this.layout.phone;
    // 与其他二级弹框统一：同宽、同头部高度、同关闭按钮位置
    const pw = phone ? W - 40 : Math.min(520, W - 72);
    const ph = phone ? 440 : 340;
    const px = (W - pw) / 2, py = (H - ph) / 2;
    const headH = phone ? 96 : 76;
    r.roundRect(px, py, pw, ph, 22, '#F6EBD4', '#8A6A44', 3);
    r.roundRect(px, py, pw, headH, 22, '#3B2A1C');
    ctx.fillStyle = '#3B2A1C';
    ctx.fillRect(px, py + headH - 20, pw, 20);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = UI.fontDialog(phone ? 24 : 20, true);
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('⚠ 重新开局', px + 24, py + (phone ? 38 : 26));
    ctx.font = UI.fontDialog(phone ? 14 : 13);
    ctx.fillStyle = '#C7A981';
    ctx.fillText('此操作不可撤销 · 请确认', px + 24, py + (phone ? 70 : 54));

    // 与其他面板一致的右上关闭按钮
    const cbs = phone ? 56 : 40;
    const cbx = px + pw - cbs - (phone ? 14 : 12), cby = py + (headH - cbs) / 2;
    this.confirmCloseRect = { x: cbx - 12, y: cby - 12, w: cbs + 24, h: cbs + 24 };
    const clP = this.pointerInRect(this.confirmCloseRect);
    r.roundRect(cbx, cby + (clP ? 1 : 0), cbs, cbs, 12,
      clP ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0.35)', 1.5);
    ctx.textAlign = 'center';
    ctx.font = UI.fontDialog(phone ? 22 : 20, true, 'sans-serif');
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('✕', cbx + cbs / 2, cby + cbs / 2 + 1 + (clP ? 1 : 0));

    ctx.textAlign = 'center';
    ctx.font = UI.fontDialog(phone ? 17 : 16, true);
    ctx.fillStyle = '#5A4023';
    ctx.fillText('当前天数、物资和油量会清空', px + pw / 2, py + (phone ? 150 : 132));
    ctx.font = UI.fontDialog(phone ? 15 : 13);
    ctx.fillStyle = '#6A5232';
    ctx.fillText('营地布局与建筑等级保留，营地外建筑重置为完好', px + pw / 2, py + (phone ? 196 : 172));

    const bw = phone ? (pw - 60) / 2 : (pw - 72) / 2, bh = phone ? 84 : 56;
    const by = py + ph - bh - (phone ? 40 : 28);
    const defs = [
      { id: 'no', label: '取消', x: px + (phone ? 20 : 24), fill: '#E6D3B0', stroke: '#8A6A44', color: '#4A3620' },
      { id: 'yes', label: '确认重开', x: px + pw - (phone ? 20 : 24) - bw, fill: '#E15241', stroke: '#8A2A20', color: '#FFF3EA' }
    ];
    this.confirmButtons = [];
    for (const d of defs) {
      const rect = { id: d.id, x: d.x, y: by, w: bw, h: bh };
      const pressed = this.pointerInRect(rect);
      r.roundRect(d.x, by + (pressed ? 1 : 0), bw, bh, 16,
        pressed ? (d.id === 'yes' ? '#C8432F' : '#DCC49A') : d.fill, d.stroke, 2.4);
      ctx.fillStyle = d.color;
      ctx.font = UI.fontDialog(phone ? 19 : 18, true);
      ctx.fillText(d.label, d.x + bw / 2, by + bh / 2 + (pressed ? 1 : 0));
      this.confirmButtons.push(rect);
    }
    ctx.restore();
  }
    });
  }
};

