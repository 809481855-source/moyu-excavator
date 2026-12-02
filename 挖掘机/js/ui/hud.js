// HUD：状态栏 / 小地图 / 任务 / 波次 / 按钮 / 提示
// 由主文件按功能块拆出：方法原样迁移，install() 挂到原型上，行为不变
const { CONFIG } = require('../engine/config.js');
const { UI, QUESTS } = require('./uiTheme.js');

class GameHUD {
  // ========================================================
  // HUD
  // ========================================================
  chip(x, y, w, h, fill, stroke, lw, radius) {
    const r = this.renderer;
    r.roundRect(x, y, w, h, radius == null ? h / 2 : radius, fill, stroke, lw == null ? 2 : lw);
  }

  // 指针是否正压在某个矩形上：用于 HUD 芯片 / 弹窗按钮的按压反馈
  pointerInRect(r) {
    const p = this.input && this.input.pointer;
    return !!(p && p.down && r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
  }

  // HUD 次级工具按钮：左右两列统一尺寸、底色、描边和按压反馈
  drawHudChip(rect, label, opts) {
    const ctx = this.ctx;
    const o = opts || {};
    const phone = !!this.layout.phone;
    const pressed = this.pointerInRect(rect);
    const dy = pressed ? 1 : 0;
    this.chip(rect.x, rect.y + dy, rect.w, rect.h,
      pressed ? 'rgba(26,17,10,0.96)' : 'rgba(46,30,18,0.88)',
      o.danger ? 'rgba(225,82,65,0.7)' : 'rgba(232,178,60,0.5)', 1.4, 10);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    UI.fit(ctx, label, rect.w - 12, phone ? 16 : 12, true);
    ctx.fillStyle = o.danger ? '#F3B7A8' : (o.dim ? '#B7A68C' : '#F1DFAF');
    ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 1 + dy);
    ctx.restore();
  }

  drawHUD() {
    const r = this.renderer;
    const ctx = this.ctx;
    const L = this.layout;
    const W = L.W;
    const H = L.H;
    const ex = this.world.excavator;
    const shelter = this.world.shelter;

    ctx.save();
    // 世界层绘制可能留下 lighter / 低透明度的上下文状态，HUD 一律恢复默认，
    // 否则红屏警报会被叠加模式吃掉，看起来“警报没有出现”
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // 尸潮红屏警报：整夜持续，随警报节奏明暗，营地耐久越低越刺眼。
    // wave.flash 负责起波 / 新批次 / 警报拉响时的强闪光，保证一定会被看到。
    if (this.wave && this.wave.active) {
      const pulse = 0.5 + 0.5 * Math.sin((this.gameTime || 0) * 6.4);
      const flash = Math.max(0, Math.min(1, this.wave.flash || 0));
      const low = Math.max(0, Math.min(1, shelter.hp / shelter.maxHp));
      const edgeA = 0.20 + pulse * 0.13 + (low < 0.45 ? (0.45 - low) * 0.5 : 0) + flash * 0.16;
      const alarm = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.14,
        W * 0.5, H * 0.5, Math.max(W, H) * 0.74);
      alarm.addColorStop(0, 'rgba(150,12,8,0)');
      alarm.addColorStop(0.55, 'rgba(196,20,10,' + Math.min(0.4, edgeA * 0.55).toFixed(3) + ')');
      alarm.addColorStop(1, 'rgba(214,26,12,' + Math.min(0.72, edgeA).toFixed(3) + ')');
      ctx.fillStyle = alarm;
      ctx.fillRect(0, 0, W, H);

      // 起波 / 警报拉响瞬间：整屏红光短促压上，手机上也能一眼看到
      if (flash > 0.01) {
        ctx.fillStyle = 'rgba(206,26,14,' + (0.30 * flash).toFixed(3) + ')';
        ctx.fillRect(0, 0, W, H);
      }
      // 上下红色警示条 + 四角闪动，强化“营地被围攻”的压迫感
      const barH = Math.max(6, Math.round(H * 0.012));
      const barA = Math.min(0.9, 0.34 + pulse * 0.26 + flash * 0.35);
      ctx.fillStyle = 'rgba(222,34,18,' + barA.toFixed(3) + ')';
      ctx.fillRect(0, 0, W, barH);
      ctx.fillRect(0, H - barH, W, barH);
      const cornerW = Math.max(26, W * 0.07);
      const cornerA = Math.min(0.85, 0.22 + pulse * 0.2 + flash * 0.3);
      ctx.fillStyle = 'rgba(232,42,22,' + cornerA.toFixed(3) + ')';
      ctx.fillRect(0, 0, cornerW, barH * 2.2);
      ctx.fillRect(W - cornerW, 0, cornerW, barH * 2.2);
      ctx.fillRect(0, H - barH * 2.2, cornerW, barH * 2.2);
      ctx.fillRect(W - cornerW, H - barH * 2.2, cornerW, barH * 2.2);
    }

    // 受伤红屏
    if (this.hpFlash > 0.01) {
      const vg = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.22,
        W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
      vg.addColorStop(0, 'rgba(180,24,12,0)');
      vg.addColorStop(1, 'rgba(190,26,12,' + (0.5 * Math.min(1, this.hpFlash)) + ')');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
    }

    // 导弹爆炸白闪：短促叠加光，强化命中冲击感
    if (this.blastFlash > 0.01) {
      const k = Math.min(1, this.blastFlash);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const bg = ctx.createRadialGradient(W * 0.5, H * 0.5, 0,
        W * 0.5, H * 0.5, Math.max(W, H) * 0.75);
      bg.addColorStop(0, 'rgba(255,244,214,' + (0.42 * k) + ')');
      bg.addColorStop(0.55, 'rgba(255,206,130,' + (0.22 * k) + ')');
      bg.addColorStop(1, 'rgba(255,160,70,0)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // ---------- 顶部：天数 + 天气 + 时刻 ----------
    const phone = !!L.phone;
    const dc = L.dateChip;
    const padX = dc.x, topY = dc.y;
    this.chip(dc.x, dc.y, dc.w, dc.h, 'rgba(58,38,22,0.86)', UI.gold, 2, 14);
    const weatherIcon = this.weatherIcon();
    const mins = Math.floor((6 + this.clock * 24) * 60) % 1440;
    const hh = Math.floor(mins / 60), mm = mins % 60;
    const timeStr = (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    if (phone) {
      // 手机档：两行信息，行距 32，字号 20/17（≈11/9 CSS px）
      ctx.fillStyle = UI.textLite;
      ctx.font = UI.font(20, false, 'sans-serif');
      ctx.fillText(weatherIcon, dc.x + 14, dc.y + 28);
      UI.fit(ctx, '第' + shelter.day + '天', dc.w - 46 - (ctx.measureText(this.weatherName()).width || 0) - 20, 20, true);
      ctx.fillText('第' + shelter.day + '天', dc.x + 46, dc.y + 28);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#E4CCA0';
      ctx.font = UI.font(16);
      ctx.fillText(this.weatherName(), dc.x + dc.w - 12, dc.y + 28);
      ctx.textAlign = 'left';
      ctx.fillStyle = this.nightStarted ? '#9BB6E8' : '#CBB48C';
      ctx.font = UI.font(16);
      ctx.fillText(timeStr + (this.nightStarted ? ' 夜' : ' 昼'), dc.x + 46, dc.y + 62);
    } else {
      ctx.fillStyle = UI.textLite;
      ctx.font = UI.font(17, true);
      ctx.fillText(weatherIcon, padX + 13, topY + 26);
      ctx.font = UI.font(15, true);
      ctx.fillText('第' + shelter.day + '天', padX + 45, topY + 21);
      ctx.font = UI.font(12);
      ctx.fillStyle = this.nightStarted ? '#9BB6E8' : '#CBB48C';
      ctx.fillText(timeStr + (this.nightStarted ? ' 夜' : ' 昼'), padX + 45, topY + 40);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#E4CCA0';
      ctx.font = UI.font(12);
      ctx.fillText(this.weatherName(), padX + 162, topY + 40);
      ctx.textAlign = 'left';
    }

    // ---------- 顶部：资源条 ----------
    const icons = [
      { k: 'material', icon: '🧱' },
      { k: 'fuel', icon: '⛽' },
      { k: 'food', icon: '🍖' },
      { k: 'water', icon: '💧' }
    ];
    let rx = L.resStart;
    const rw = (W - rx - L.resPadRight) / 4;
    const resH = L.resH;
    const resY = dc.y + (dc.h - resH) / 2;
    for (const it of icons) {
      const val = shelter.inventory[it.k] || 0;
      this.chip(rx, resY, rw - 8, resH, 'rgba(247,238,218,0.94)', 'rgba(90,64,38,0.55)', 1.6, 12);
      ctx.textAlign = 'left';
      ctx.font = UI.font(phone ? 20 : 17, false, 'sans-serif');
      ctx.fillStyle = '#3A2A1C';
      ctx.fillText(it.icon, rx + 8, resY + resH / 2);
      const valX = rx + (phone ? 40 : 32);
      ctx.fillStyle = '#4A3620';
      UI.fit(ctx, String(val), rw - 8 - (phone ? 48 : 38), phone ? 20 : 15, true);
      ctx.fillText(String(val), valX, resY + resH / 2);
      rx += rw;
    }

    // ---------- 区域名提示（进入分区时显示） ----------
    if (this.world.regionAt && this.world.excavator) {
      const rg = this.world.regionAt(this.world.excavator.x, this.world.excavator.y);
      if (rg) {
        const label = rg.name;
        ctx.font = UI.font(phone ? 16 : 12, true);
        const tw = ctx.measureText(label).width;
        const cw = tw + (phone ? 44 : 34), ch = phone ? 36 : 24;
        // 分区名放在载重条上方，远离顶部通知区，避免和尸潮 / Boss 血条抢位置
        const cx = W / 2 - cw / 2;
        const cy = L.loadBar.y - ch - (phone ? 8 : 16);
        this.chip(cx, cy, cw, ch, 'rgba(30,26,20,0.72)',
          (rg.mini && rg.mini.text) || UI.gold, 1.2, 12);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = UI.font(phone ? 16 : 12, false, 'sans-serif');
        ctx.fillStyle = (rg.mini && rg.mini.text) || '#E8D8B0';
        ctx.fillText('📍', cx + 9, cy + ch / 2);
        ctx.font = UI.font(phone ? 16 : 12, true);
        ctx.fillStyle = (rg.mini && rg.mini.text) || '#E8D8B0';
        ctx.fillText(label, cx + (phone ? 32 : 24), cy + ch / 2 + 0.5);
      }
    }

    // ---------- 右上：基地 ----------
    const bc = L.baseChip;
    const bsz = bc.w;
    const bPressed = this.pointerInRect(bc);
    const bdy = bPressed ? 1 : 0;
    this.chip(bc.x, bc.y + bdy, bc.w, bc.h, bPressed ? 'rgba(42,28,16,0.96)' : 'rgba(58,38,22,0.9)', UI.gold, 2, 16);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(phone ? 30 : 26, false, 'sans-serif');
    ctx.fillText('🏠', bc.x + bsz / 2, bc.y + bc.h * 0.42 + bdy);
    ctx.font = UI.font(phone ? 16 : 11, true);
    ctx.fillStyle = '#F1DFAF';
    ctx.fillText('基地', bc.x + bsz / 2, bc.y + bc.h * 0.8 + bdy);

    // ---------- 右轨：布局 / 沙盘 / 重开 / 开发者（与小地图同宽，统一风格） ----------
    this.drawHudChip(L.editChip, '🧩 布局');
    this.drawHudChip(L.mapChip, '🗺 沙盘');
    this.drawHudChip(L.restartChip, '↻ 重开', { danger: true });
    this.drawHudChip(L.devChip, '🛠 开发者');

    // ---------- 小地图 ----------
    this.drawMinimap();

    // ---------- 当前任务 ----------
    this.drawQuestPanel();

    // ---------- 车体状态（耐久 / 燃料） ----------
    this.drawVehicleStatus();

    // ---------- 左轨：设置 / 车库改装（与右轨同宽） ----------
    const soundOn = !this.audio.muted;
    this.drawHudChip(L.settingsChip, soundOn ? '⚙ 设置' : '🔇 设置', { dim: !soundOn });
    this.drawHudChip(L.garageChip, '🔧 改装');
    this.drawHudChip(L.modelChip, '🚜 换车');

    // ---------- 夜袭横幅 ----------
    this.drawWaveBanner();

    // ---------- 车厢载重 ----------
    if (ex) {
      const lb = L.loadBar;
      const cw = lb.w, chh = lb.h;
      const cx = lb.x, cy = lb.y;
      this.chip(cx, cy, cw, chh, 'rgba(58,38,22,0.8)', 'rgba(232,178,60,0.6)', 1.6, 12);
      const ratio = ex.totalCarried / CONFIG.EXCAVATOR.CARRY_CAPACITY;
      const barH = phone ? 10 : 6;
      const barY = cy + (phone ? 30 : 26);
      // 进度底
      r.roundRect(cx + 10, barY, cw - 20, barH, barH / 2, 'rgba(255,240,210,0.2)');
      r.roundRect(cx + 10, barY, (cw - 20) * ratio, barH, barH / 2, ratio > 0.95 ? UI.red : UI.gold);
      ctx.textAlign = 'center';
      UI.fit(ctx, '📦 载重 300 / 300', cw - 20, phone ? 20 : 12, true);
      ctx.fillStyle = '#F5E7C8';
      ctx.fillText('📦 载重 ' + ex.totalCarried + ' / ' + CONFIG.EXCAVATOR.CARRY_CAPACITY,
        cx + cw / 2, cy + (phone ? 17 : 16));
    }

    // ---------- 键位提示（桌面端） ----------
    // 先铺一条底部渐隐暗带，避免浅色沙地 / 掉字与提示文字叠在一起导致看不清
    if (!this.isTouch && !phone) {
      ctx.save();
      const hy = L.H - 30;
      const hg = ctx.createLinearGradient(0, hy, 0, L.H);
      hg.addColorStop(0, 'rgba(16,10,6,0)');
      hg.addColorStop(0.45, 'rgba(16,10,6,0.58)');
      hg.addColorStop(1, 'rgba(16,10,6,0.82)');
      ctx.fillStyle = hg;
      ctx.fillRect(0, hy, W, 30);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = UI.font(11, false, '"PingFang SC", sans-serif');
      ctx.fillStyle = 'rgba(247,238,218,0.92)';
      // 桌面端只保留操作键位，不再把触屏无关的说明塞满整条底栏
      ctx.fillText('WASD 移动 · 空格 挖掘 · J 攻击 · E 交互 · B 基地 · L 布局 · P 沙盘 · F2 开发者 · M 静音', 18, L.H - 15);
      ctx.restore();
    }

    // ---------- 动作按钮 ----------
    for (const b of L.buttons) {
      this.drawActionButton(b);
    }

    // ---------- 摇杆 ----------
    this.input.drawJoystick(ctx);

    // ---------- 提示 ----------
    this.drawContextTip();

    // ---------- 夜间倒计时 ----------
    this.drawNightCountdown();

    // ---------- 消息 ----------
    this.drawMessages();

    // ---------- 昼夜切换横幅（黑色遮罩 + 大字，盖在所有 HUD 之上） ----------
    this.drawPhaseBanner();

    ctx.restore();
  }

  // ---------- 天黑倒计时：黑红长条，越接近天亮越急促 ----------
  drawNightCountdown() {
    if (!this.nightStarted || !this.nightRemainSeconds) return;
    const remain = this.nightRemainSeconds();
    if (!(remain > 0)) return;
    const r = this.renderer, ctx = this.ctx, L = this.layout;
    const W = L.W;
    const phone = !!L.phone;
    const sec = Math.ceil(remain);
    const mm = Math.floor(sec / 60), ss = sec % 60;
    const txt = '🌙 天黑倒计时 ' + mm + ':' + (ss < 10 ? '0' : '') + ss;
    const pulse = 0.5 + 0.5 * Math.sin((this.gameTime || 0) * 5.2);
    const h = phone ? 38 : 28;
    const w = phone ? 226 : 188;
    const x = W / 2 - w / 2;
    // 桌面放顶部资源条下方，手机放到载重条上方，都不压左右两列 HUD
    const y = phone ? (L.loadBar.y - h - 10) : (L.dateChip.y + L.dateChip.h + 6);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    r.roundRect(x, y, w, h, h / 2, 'rgba(18,4,3,0.88)',
      'rgba(226,54,32,' + (0.55 + pulse * 0.35).toFixed(3) + ')', 1.8);
    // 剩余时长进度芯：整夜长度按 0.66 → 0.97 计算
    const total = Math.max(1, 0.31 * (this.dayLength || 1));
    const ratio = Math.max(0, Math.min(1, remain / total));
    r.roundRect(x + 5, y + h - (phone ? 7 : 5), (w - 10) * ratio, phone ? 4 : 3, 2,
      'rgba(232,62,36,' + (0.55 + pulse * 0.3).toFixed(3) + ')');
    ctx.font = UI.font(phone ? 17 : 12, true);
    ctx.fillStyle = '#FF6A4E';
    ctx.fillText(txt, W / 2, y + h / 2 - (phone ? 2 : 1));
    ctx.restore();
  }

  // ---------- 昼夜切换横幅 ----------
  drawPhaseBanner() {
    const b = this.phaseBanner;
    if (!b) return;
    const ctx = this.ctx, L = this.layout;
    const W = L.W, H = L.H, phone = !!L.phone;
    const t = b.t, dur = b.dur;
    const fadeIn = Math.min(1, t / 0.35);
    const fadeOut = Math.min(1, Math.max(0, (dur - t) / 0.75));
    const a = Math.max(0, Math.min(fadeIn, fadeOut));
    if (a <= 0.001) return;
    const night = b.kind === 'night';
    ctx.save();
    ctx.globalAlpha = 1;
    // 黑色遮罩：90% 不透明度
    ctx.fillStyle = 'rgba(0,0,0,' + (0.9 * a).toFixed(3) + ')';
    ctx.fillRect(0, 0, W, H);
    // 天黑时边缘再压一层血色，强化危险感
    if (night) {
      const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.18,
        W / 2, H / 2, Math.max(W, H) * 0.7);
      vg.addColorStop(0, 'rgba(120,10,6,0)');
      vg.addColorStop(1, 'rgba(150,14,8,' + (0.42 * a).toFixed(3) + ')');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
    }
    // 大字：先轻微放大再回落，像钟声砸下来（字号为原来的两倍）
    const pop = 1 + 0.16 * Math.max(0, 1 - t / 0.5);
    let titleSize = (phone ? 144 : 104) * pop;
    const cx = W / 2, cy = H * 0.46;
    ctx.globalAlpha = a;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(titleSize, true, '"PingFang SC", "Microsoft YaHei", sans-serif');
    // 超宽时按 88% 屏宽等比收缩，保证大字不出屏
    const tw = ctx.measureText(b.title).width;
    if (tw > W * 0.88) {
      titleSize *= (W * 0.88) / tw;
      ctx.font = UI.font(titleSize, true, '"PingFang SC", "Microsoft YaHei", sans-serif');
    }
    ctx.fillStyle = night ? '#E8381F' : '#FFF1C9';
    ctx.fillText(b.title, cx, cy);
    // 副标题一行小字
    ctx.font = UI.font(phone ? 26 : 20, true, '"PingFang SC", "Microsoft YaHei", sans-serif');
    ctx.fillStyle = night ? '#F3B3A2' : '#EFDCB8';
    ctx.fillText(b.sub, cx, cy + titleSize * 0.58);
    ctx.restore();
  }

  drawContextTip() {
    const ex = this.world.excavator;
    if (this.isNearFuelPoint()) {
      this.drawBottomTip('⛽ 按「交互」加油 · 油库 ' + Math.round(this.world.shelter.inventory.fuel));
    } else if (this.world.shelter.isPlayerInRange(ex.x, ex.y, 4.5)) {
      this.drawBottomTip(ex.totalCarried > 0 ? '按「交互」卸货并补给燃料' : '按「交互」补给或打开基地面板');
    } else if ((this.world.npcs || []).some(n => n.isAlive && !n.isRecruited && Math.hypot(ex.x - n.x, ex.y - n.y) < 2.2)) {
      this.drawBottomTip('按「交互」招募附近幸存者');
    } else if (this.nearBuilding && !this.searching) {
      const b = this.nearBuilding;
      const tip = b.searched ? '已搜刮完成' : '靠近后按「交互」搜索 · ' + b.name;
      this.drawBottomTip(tip);
    } else if (this.world.fuelCall || ex.fuel <= 0.6) {
      this.drawBottomTip('🆘 燃油不足' + (this.world.fuelCall ? '，等待营地救援' : '') + ' · 油库 ' +
        Math.round(this.world.shelter.inventory.fuel));
    }

  }

  weatherIcon() {
    const type = this.world.wx ? this.world.wx.type : this.world.weather;
    return {
      clear: '☀️', cloudy: '☁️', sandstorm: '🌪️', rain: '🌧️', acid_rain: '☣️', snow: '❄️', thunderstorm: '⛈️'
    }[type] || '☀️';
  }

  weatherName() {
    const wx = this.world.wx;
    const type = wx ? wx.type : this.world.weather;
    const base = {
      clear: '晴', cloudy: '多云', sandstorm: '沙暴', rain: '降雨',
      acid_rain: '酸雨', snow: '降雪', thunderstorm: '雷暴'
    }[type] || '晴';
    if (wx && wx.type !== wx.target) return base + '·转';
    return base;
  }

  // ---------- 小地图 ----------
  drawMinimap() {
    const r = this.renderer, ctx = this.ctx;
    const phone = !!this.layout.phone;
    const mini = this.layout.mini || { x: this.layout.W - this.layout.margin - 100, y: 88, size: 100 };
    const size = mini.size;
    const x = mini.x;
    const y = mini.y;

    ctx.save();
    r.roundRect(x, y, size, size, 14, 'rgba(36,24,14,0.76)', 'rgba(232,178,60,0.5)', 1.6);
    r.roundRect(x + 3, y + 3, size - 6, size - 6, 11);
    ctx.clip();

    const cx = x + size / 2, cy = y + size / 2;
    const R = size * 0.46;
    // 小地图聚焦整座海岛（u/v 坐标覆盖外扩后的八个分区）
    const U0 = -260, U1 = 320, VC = (U0 + U1) / 2;
    const V0 = -300, V1 = 300;
    const kX = (2 * R) / (V1 - V0);
    const kY = (2 * R) / (U1 - U0);
    const mp = (wx, wy) => ({
      x: cx + ((wx - wy) - 0) * kX,
      y: cy + ((wx + wy) - VC) * kY
    });

    // 底纹菱形
    ctx.strokeStyle = 'rgba(232,178,60,0.16)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 2; i++) {
      const t = i / 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy - R * t); ctx.lineTo(cx + R * t, cy);
      ctx.lineTo(cx, cy + R * t); ctx.lineTo(cx - R * t, cy);
      ctx.closePath(); ctx.stroke();
    }

    // ---------- 大地图分区与公路 ----------
    const regions = this.world.regionList || [];
    // 分区底色统一压暗：底色只用于交代区域轮廓，不再盖过玩家/威胁图标
    ctx.save();
    ctx.globalAlpha = 0.56;
    for (const rg of regions) {
      const c = mp((rg.u + rg.v) / 2, (rg.u - rg.v) / 2);
      ctx.fillStyle = rg.mini ? rg.mini.fill : 'rgba(180,170,150,0.4)';
      if (rg.shape === 'rect') {
        const w = rg.rv * 2 * kX, h = rg.ru * 2 * kY;
        ctx.fillRect(c.x - w / 2, c.y - h / 2, w, h);
      } else {
        ctx.beginPath();
        ctx.ellipse(c.x, c.y, rg.rv * kX, rg.ru * kY, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    // 公路
    if (this.world.roads) {
      ctx.strokeStyle = 'rgba(226,220,200,0.42)';
      ctx.lineWidth = 1.4;
      for (const rd of this.world.roads) {
        const a = mp(rd.a.x, rd.a.y), b = mp(rd.b.x, rd.b.y);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    // 营地范围
    if (this.world.camp) {
      const c = this.world.camp;
      const p1 = mp((c.uMin + (-c.V)) / 2, (c.uMin - (-c.V)) / 2);
      const p2 = mp((c.uMax + c.V) / 2, (c.uMax - c.V) / 2);
      ctx.strokeStyle = 'rgba(120,200,110,0.6)';
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.min(p1.x, p2.x), Math.min(p1.y, p2.y),
        Math.abs(p2.x - p1.x), Math.abs(p2.y - p1.y));
    }
    // 分区名（手机档 120px 小地图放不下 7px 地名，直接省略，避免糊成一团）
    if (!phone) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = UI.font(7, true);
      for (const rg of regions) {
        const c = mp((rg.u + rg.v) / 2, (rg.u - rg.v) / 2);
        ctx.fillStyle = rg.mini ? rg.mini.text : 'rgba(255,255,255,0.8)';
        ctx.globalAlpha = 0.9;
        ctx.fillText(rg.mini ? rg.mini.label : '', c.x, c.y);
      }
      ctx.restore();
    }

    // 雷达扫描扇形
    const sweep = (this.gameTime * 1.1) % (Math.PI * 2);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const wedge = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    wedge.addColorStop(0, 'rgba(232,178,60,0.16)');
    wedge.addColorStop(1, 'rgba(232,178,60,0)');
    ctx.fillStyle = wedge;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, R, sweep - 0.62, sweep);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,200,120,0.4)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(sweep) * R, cy + Math.sin(sweep) * R);
    ctx.stroke();
    ctx.restore();

    // 建筑
    for (const b of this.world.buildings) {
      const p = mp(b.x, b.y);
      ctx.fillStyle = b.searched ? 'rgba(150,132,110,0.55)' : 'rgba(238,196,124,0.88)';
      ctx.fillRect(p.x - 1.4, p.y - 1.4, 2.8, 2.8);
    }
    // 侦察员随队：资源节点也会出现在雷达上
    if (this.world.shelter && this.world.shelter.hasResidentBonus('revealMap')) {
      const colorOf = {
        fuel: '#E8B23C', oil: '#C77A3A', food: '#7FD06A',
        water: '#63B8E8', medicine: '#EC407A', material: '#C8B48A'
      };
      for (const n of (this.world.resourceNodes || [])) {
        if (!n || n.ready === false) continue;
        const p = mp(n.x, n.y);
        const t = this.world.carryTypeForNode ? this.world.carryTypeForNode(n.kind) : 'material';
        ctx.fillStyle = colorOf[t] || '#C8B48A';
        ctx.fillRect(p.x - 1.1, p.y - 1.1, 2.2, 2.2);
      }
    }
    // 幸存者
    for (const n of this.world.npcs) {
      if (!n.isAlive || n.isRecruited) continue;
      const p = mp(n.x, n.y);
      ctx.fillStyle = 'rgba(110,200,232,0.9)';
      ctx.beginPath(); ctx.arc(p.x, p.y, 1.9, 0, Math.PI * 2); ctx.fill();
    }
    // 丧尸：数量大时只保留离玩家最近的 60 只，缩小点径并降低透明度，
    // 保留威胁分布感但不再把小地图糊成一片红点
    const ex0 = this.world.excavator;
    let zs = this.world.zombies;
    if (zs.length > 36 && ex0) {
      zs = zs.slice().sort((a, b) =>
        ((a.x - ex0.x) * (a.x - ex0.x) + (a.y - ex0.y) * (a.y - ex0.y)) -
        ((b.x - ex0.x) * (b.x - ex0.x) + (b.y - ex0.y) * (b.y - ex0.y)));
      zs = zs.slice(0, 36);
    }
    for (const z of zs) {
      const p = mp(z.x, z.y);
      ctx.fillStyle = 'rgba(230,72,56,0.6)';
      ctx.beginPath(); ctx.arc(p.x, p.y, 1.2, 0, Math.PI * 2); ctx.fill();
    }
    // 基地
    const sp = mp(this.world.shelter.x, this.world.shelter.y);
    ctx.fillStyle = '#6EC25A';
    ctx.beginPath(); ctx.arc(sp.x, sp.y, 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 事件标记
    for (const m of this.markers) {
      const p = mp(m.x, m.y);
      const pulse = 0.5 + 0.5 * Math.sin(this.gameTime * 5);
      ctx.fillStyle = 'rgba(255,214,110,' + (0.55 + pulse * 0.4) + ')';
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.6 + pulse * 1.4, 0, Math.PI * 2); ctx.fill();
    }
    // 尸王
    if (this.bossRef && this.bossRef.isAlive) {
      const bp = mp(this.bossRef.x, this.bossRef.y);
      ctx.fillStyle = '#C8402A';
      ctx.beginPath(); ctx.arc(bp.x, bp.y, 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#FFD86A';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // 玩家箭头
    const ex = this.world.excavator;
    const pp = mp(ex.x, ex.y);
    const dirX = Math.cos(ex.rotation) - Math.sin(ex.rotation);
    const dirY = (Math.cos(ex.rotation) + Math.sin(ex.rotation)) * 0.5;
    ctx.save();
    ctx.translate(pp.x, pp.y);
    ctx.rotate(Math.atan2(dirY, dirX));
    ctx.fillStyle = '#FFE479';
    ctx.beginPath();
    ctx.moveTo(5, 0); ctx.lineTo(-3.5, 3.2); ctx.lineTo(-3.5, -3.2);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(60,40,15,0.9)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();

    // 尸潮脉冲
    if (this.wave.active) {
      const pulse = 0.5 + 0.5 * Math.sin(this.gameTime * 6);
      ctx.strokeStyle = 'rgba(230,72,56,' + (0.3 + pulse * 0.5) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(pp.x, pp.y, 7 + pulse * 5, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // 左上角罗盘徽标：给雷达一个固定参照，同时不再让 N 字压在地图红点上
    const nr = phone ? 10 : 8;
    ctx.beginPath();
    ctx.arc(x + nr + 5, y + nr + 5, nr, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(22,14,8,0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(232,178,60,0.42)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#E8B23C';
    ctx.font = UI.font(phone ? 11 : 8, true);
    ctx.fillText('N', x + nr + 5, y + nr + 5.5);
    ctx.restore();
  }

  // ---------- 任务追踪 ----------
  drawQuestPanel() {
    const r = this.renderer, ctx = this.ctx;
    const q = this.currentQuest();
    const qb = this.layout.quest || { x: 16, y: 82, w: 234, h: 64 };
    const phone = !!this.layout.phone;
    const x = qb.x, y = qb.y, w = qb.w, h = qb.h;

    this.chip(x, y, w, h, 'rgba(38,26,16,0.84)', 'rgba(232,178,60,0.55)', 1.5, 12);
    // 纸张质感与左侧金线
    const pg = ctx.createLinearGradient(0, y, 0, y + h);
    pg.addColorStop(0, 'rgba(70,48,28,0.42)');
    pg.addColorStop(1, 'rgba(24,16,10,0.34)');
    r.roundRect(x + 2, y + 2, w - 4, h - 4, 10, pg);
    r.roundRect(x + 7, y + 12, 3, h - 24, 1.5, 'rgba(232,178,60,0.85)');
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    if (!q) {
      ctx.fillStyle = '#FFD86A';
      ctx.font = UI.font(phone ? 17 : 13, true);
      ctx.fillText('🎖 主线完成 · 自由探索', x + 12, y + (phone ? 34 : 24));
      ctx.fillStyle = '#C9B08A';
      ctx.font = UI.font(phone ? 16 : 11);
      ctx.fillText('活下去，把避难所经营到满级', x + 12, y + (phone ? 68 : 45));
      ctx.restore();
      return;
    }

    ctx.fillStyle = '#E8B23C';
    ctx.font = UI.font(phone ? 16 : 11, true);
    ctx.fillText('📜 任务 ' + (this.questIndex + 1) + '/' + QUESTS.length, x + 12, y + (phone ? 22 : 15));
    ctx.fillStyle = '#F7EEDA';
    UI.fit(ctx, q.title, w - 24, phone ? 17 : 13, true);
    ctx.fillText(q.title, x + 12, y + (phone ? 52 : 34));

    // 进度条
    const bw = w - (phone ? 100 : 66);
    const barY = y + (phone ? 72 : 50);
    const barH = phone ? 8 : 5;
    const ratio = Math.min(1, this.questProgress / q.need);
    r.roundRect(x + 12, barY, bw, barH, barH / 2, 'rgba(255,240,210,0.16)');
    r.roundRect(x + 12, barY, bw * ratio, barH, barH / 2, UI.gold);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#C9B08A';
    ctx.font = UI.font(phone ? 16 : 10, true);
    ctx.fillText(this.questProgress + '/' + q.need, x + w - 12, y + (phone ? 76 : 52));
    ctx.restore();
  }

  // ---------- 车体状态 ----------
  drawVehicleStatus() {
    const r = this.renderer, ctx = this.ctx;
    const ex = this.world.excavator;
    if (!ex) return;
    const vb = this.layout.vehicle || { x: 16, y: 152, w: 234, h: 64 };
    const phone = !!this.layout.phone;
    const x = vb.x, y = vb.y, w = vb.w, h = vb.h;
    const pressed = this.pointerInRect(vb);
    this.chip(x, y, w, h, pressed ? 'rgba(50,34,20,0.9)' : 'rgba(38,26,16,0.84)',
      pressed ? 'rgba(232,178,60,0.75)' : 'rgba(232,178,60,0.42)', 1.3, 12);
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    // 卡片标题 + 改装入口（整张卡都可点，右侧给明确的可点击暗示）
    ctx.font = UI.font(phone ? 15 : 12, true);
    ctx.fillStyle = '#F1DFAF';
    ctx.fillText('🚜 车况', x + (phone ? 14 : 12), y + (phone ? 22 : 15));
    ctx.textAlign = 'right';
    ctx.font = UI.font(phone ? 13 : 10, true);
    ctx.fillStyle = '#E8B23C';
    ctx.fillText('改装 ›', x + w - (phone ? 14 : 12), y + (phone ? 22 : 15));

    // 标题下的细分隔线，让“标题 / 数据”层级清楚
    ctx.strokeStyle = 'rgba(232,178,60,0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 12, y + (phone ? 38 : 27));
    ctx.lineTo(x + w - 12, y + (phone ? 38 : 27));
    ctx.stroke();

    const iconX = x + (phone ? 14 : 12);
    const barX = x + (phone ? 42 : 30);
    const barH = phone ? 12 : 7;
    const row = (yy, icon, ratio, color, text) => {
      ctx.textAlign = 'left';
      ctx.font = UI.font(phone ? 17 : 11, false, 'sans-serif');
      ctx.fillStyle = '#EBD9B4';
      ctx.fillText(icon, iconX, yy);
      const bw = w - (phone ? 156 : 100);
      r.roundRect(barX, yy - barH / 2, bw, barH, barH / 2, 'rgba(255,240,210,0.16)');
      r.roundRect(barX, yy - barH / 2, bw * Math.max(0, Math.min(1, ratio)), barH, barH / 2, color);
      ctx.textAlign = 'right';
      ctx.font = UI.font(phone ? 15 : 10, true);
      ctx.fillStyle = '#F0DFBE';
      ctx.fillText(text, x + w - 12, yy);
    };

    const hpR = ex.hp / ex.maxHp;
    const r1 = phone ? y + 58 : y + 39;
    const r2 = phone ? y + 81 : y + 55;
    row(r1, '🛡', hpR, hpR < 0.3 ? '#E0523F' : (hpR < 0.6 ? '#E8A33C' : '#6EC25A'),
      Math.round(ex.hp) + ' / ' + ex.maxHp);
    row(r2, '⛽', ex.fuel / ex.maxFuel, ex.fuel < 20 ? '#E0523F' : '#E8B23C',
      Math.round(ex.fuel) + ' / ' + ex.maxFuel);
    ctx.restore();
  }

  // ---------- 尸潮横幅 ----------
  drawWaveBanner() {
    if (!this.wave.active) return;
    const ctx = this.ctx;
    const phone = !!this.layout.phone;
    const center = this.layout.center || { x: this.layout.W / 2, w: 320, y: 112 };
    // 整夜无限分批：显示当前批次、本批剩余与累计击杀
    const killed = this.wave.killed || 0;
    const batch = this.wave.batch || 0;
    const left = Math.max(0, this.wave.left || 0);
    const text = batch <= 0
      ? '🚨 尸潮集结中 · 准备迎敌'
      : (left > 0
        ? ('🚨 第 ' + batch + ' 批尸潮 · 本批剩余 ' + left + ' · 击杀 ' + killed)
        : ('🚨 第 ' + batch + ' 批已压上 · 击杀 ' + killed + ' · 下一批逼近'));
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const pulse = 0.5 + 0.5 * Math.sin(this.gameTime * 8);
    const bh = phone ? 46 : 30;
    const y = center.y;
    UI.fit(ctx, text, center.w - (phone ? 40 : 30), phone ? 17 : 13, true);
    const w = Math.min(center.w, ctx.measureText(text).width + (phone ? 44 : 34));
    this.chip(center.x - w / 2, y, w, bh, 'rgba(122,26,18,' + (0.72 + pulse * 0.16) + ')',
      'rgba(255,140,110,0.9)', 1.6, 15);
    ctx.fillStyle = '#FFD9C8';
    ctx.fillText(text, center.x, y + bh / 2);

    let below = y + bh;

    // 营地守备：四类职业各自的夜间分工，让玩家知道谁在守营
    const jobN = { builder: 0, medic: 0, guard: 0, supplier: 0 };
    for (const n of (this.world.npcs || [])) {
      if (n && n.isAlive && !n.isRecruited) {
        const j = n.job || 'supplier';
        if (jobN[j] != null) jobN[j]++;
      }
    }
    if (jobN.builder + jobN.medic + jobN.guard + jobN.supplier > 0) {
      const jh = phone ? 30 : 22;
      const jt = '🔧' + jobN.builder + ' 抢修   🩺' + jobN.medic + ' 治疗   🎯' +
        jobN.guard + ' 火力   📦' + jobN.supplier + ' 补给';
      const jy = below + (phone ? 6 : 4);
      UI.fit(ctx, jt, center.w - 24, phone ? 16 : 11, true);
      const jw = Math.min(center.w, ctx.measureText(jt).width + 26);
      this.chip(center.x - jw / 2, jy, jw, jh, 'rgba(46,24,14,0.84)', 'rgba(232,178,60,0.5)', 1.2, 10);
      ctx.fillStyle = '#F3DDB0';
      ctx.fillText(jt, center.x, jy + jh / 2);
      below = jy + jh;
    }

    // 尸王血条：与尸潮横幅同一条中轴，宽度受两列 HUD 限制，不压任务栏
    const boss = this.bossRef;
    if (boss && boss.isAlive) {
      const bw = center.w;
      const barH = phone ? 32 : 20;
      const bx = center.x - bw / 2;
      const by = below + (phone ? 8 : 8);
      this.chip(bx, by, bw, barH, 'rgba(40,12,8,0.88)', 'rgba(255,130,100,0.8)', 1.4, 10);
      const ratio = Math.max(0, boss.hp / boss.maxHp);
      ctx.save();
      ctx.beginPath();
      this.renderer.roundRect(bx + 3, by + 3, bw - 6, barH - 6, 7);
      ctx.clip();
      ctx.fillStyle = '#A8302A';
      ctx.fillRect(bx, by, (bw - 6) * ratio, barH);
      ctx.restore();
      UI.fit(ctx, '☠ 尸王  ' + Math.ceil(boss.hp) + ' / ' + boss.maxHp, bw - 16, phone ? 16 : 11, true);
      ctx.fillStyle = '#FFE1D2';
      ctx.fillText('☠ 尸王  ' + Math.ceil(boss.hp) + ' / ' + boss.maxHp, center.x, by + barH / 2);
      below = by + barH;
    }

    // 避难所耐久
    const sh = this.world.shelter;
    if (sh.hp < sh.maxHp) {
      const bw2 = center.w;
      const barH2 = phone ? 28 : 18;
      const bx2 = center.x - bw2 / 2;
      const by2 = below + (phone ? 8 : 6);
      this.chip(bx2, by2, bw2, barH2, 'rgba(30,20,12,0.82)', 'rgba(232,178,60,0.45)', 1.2, 9);
      const rr = Math.max(0, sh.hp / sh.maxHp);
      ctx.save();
      ctx.beginPath();
      this.renderer.roundRect(bx2 + 3, by2 + 3, bw2 - 6, barH2 - 6, 6);
      ctx.clip();
      ctx.fillStyle = rr < 0.35 ? '#C8402A' : (rr < 0.7 ? '#E8A33C' : '#6EC25A');
      ctx.fillRect(bx2, by2, (bw2 - 6) * rr, barH2);
      ctx.restore();
      UI.fit(ctx, '🏠 避难所 ' + Math.ceil(sh.hp) + ' / ' + sh.maxHp, bw2 - 16, phone ? 16 : 10, true);
      ctx.fillStyle = '#F3E2C2';
      ctx.fillText('🏠 避难所 ' + Math.ceil(sh.hp) + ' / ' + sh.maxHp, center.x, by2 + barH2 / 2);
    }
    ctx.restore();
  }

  drawActionButton(b) {
    const r = this.renderer;
    const ctx = this.ctx;
    const bs = this.layout.bs;

    // 阴影
    ctx.save();
    r.roundRect(b.x + 2, b.y + 4, bs, bs, 20, 'rgba(30,18,8,0.35)');
    const g = ctx.createLinearGradient(b.x, b.y, b.x, b.y + bs);
    g.addColorStop(0, '#FBF1DA');
    g.addColorStop(1, '#E6D3B0');
    r.roundRect(b.x, b.y, bs, bs, 20, g, '#8A6A44', 2.4);

    // 顶部高光
    r.roundRect(b.x + 5, b.y + 4, bs - 10, bs * 0.32, 14, 'rgba(255,255,255,0.45)');

    // 按下反馈
    if (this.actions[b.id]) {
      ctx.save();
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = '#000';
      r.roundRect(b.x + 3, b.y + 4, bs - 6, bs - 6, 17);
      ctx.restore();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (this.layout.phone) {
      // 按钮本身已经放大到 96，图标/文字直接用设计 px，不再二次放大
      ctx.font = Math.round(bs * 0.42) + 'px sans-serif';
      ctx.fillText(b.icon, b.x + bs / 2, b.y + bs * 0.44);
      ctx.font = 'bold 24px "PingFang SC", sans-serif';
    } else {
      ctx.font = Math.round(bs * 0.44) + 'px sans-serif';
      ctx.fillText(b.icon, b.x + bs / 2, b.y + bs * 0.45);
      ctx.font = 'bold ' + Math.round(bs * 0.19) + 'px "PingFang SC", sans-serif';
    }
    ctx.fillStyle = '#4A3620';
    ctx.fillText(b.label, b.x + bs / 2, b.y + bs * 0.82);

    // 冷却遮罩
    const timer = this.actionTimers[b.id];
    if (timer > 0 && this.actionCooldowns[b.id]) {
      const ratio = timer / this.actionCooldowns[b.id];
      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.beginPath();
      ctx.arc(b.x + bs / 2, b.y + bs / 2, bs * 0.6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.lineTo(b.x + bs / 2, b.y + bs / 2);
      ctx.closePath();
      ctx.fillStyle = '#000';
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  drawBottomTip(text, yy) {
    const r = this.renderer;
    const ctx = this.ctx;
    const W = this.layout.W;
    const L = this.layout;
    const y = yy == null ? (L.tipY == null ? L.H - 192 : L.tipY) : yy;
    ctx.save();
    ctx.font = UI.font(L.phone ? 17 : 13, true);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const maxW = W - 48;
    let w = ctx.measureText(text).width + (L.phone ? 40 : 28);
    if (w > maxW) {
      UI.fit(ctx, text, maxW - 40, L.phone ? 17 : 13, true);
      w = Math.min(maxW, ctx.measureText(text).width + (L.phone ? 40 : 28));
    }
    const bh = L.phone ? 42 : 30;
    r.roundRect(W / 2 - w / 2, y - bh / 2, w, bh, bh / 2,
      'rgba(45,30,18,0.78)', 'rgba(232,178,60,0.55)', 1.5);
    ctx.fillStyle = '#F5E7C8';
    ctx.fillText(text, W / 2, y);
    ctx.restore();
  }

  drawMessages() {
    const ctx = this.ctx;
    const W = this.layout.W;
    const phone = !!this.layout.phone;
    // 顶部通知区下方（车况卡以下），手机档再避开左右两列工具按钮
    let y = phone ? 440 : 236;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const m of this.messages) {
      const alpha = Math.min(1, m.time / m.total * 2, (m.total - m.time) * 6);
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = UI.font(phone ? 17 : 14, true);
      const maxW = W - 48;
      let w = ctx.measureText(m.text).width + (phone ? 44 : 34);
      if (w > maxW) {
        UI.fit(ctx, m.text, maxW - 44, phone ? 17 : 14, true);
        w = maxW;
      }
      const bh = phone ? 44 : 34;
      this.renderer.roundRect(W / 2 - w / 2, y, w, bh, bh / 2,
        'rgba(40,26,14,0.85)', 'rgba(232,178,60,0.7)', 1.6);
      ctx.fillStyle = '#FFE9B0';
      ctx.fillText(m.text, W / 2, y + bh / 2);
      y += bh + (phone ? 8 : 8);
    }
    ctx.restore();
  }

}

module.exports = { install(Target) {
  const src = GameHUD.prototype;
  const keys = Object.getOwnPropertyNames(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'constructor') Target.prototype[k] = src[k];
  }
} };
