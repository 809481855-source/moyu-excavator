// 弹窗面板：基地建设 / 设置 / 结算 / 重开确认
// 由主文件按功能块拆出：方法原样迁移，install() 挂到原型上，行为不变
const { UI } = require('./uiTheme.js');
const { CONFIG } = require('../engine/config.js');

// 车库改装：当前等级下的效果文案
function upgradeEffectText(key, lv) {
  const def = CONFIG.EXCAVATOR.UPGRADES[key];
  if (!def) return '';
  if (key === 'bucket') {
    return def.desc + ' ' + Math.round(CONFIG.EXCAVATOR.ATTACK_DAMAGE * (1 + lv * 0.08));
  }
  if (key === 'driveshaft') {
    return def.desc + ' ×' + (1 + lv * 0.06).toFixed(2);
  }
  if (key === 'armor') {
    return def.desc + ' +' + (lv * 8) + '%（' + Math.round(CONFIG.EXCAVATOR.MAX_HP * (1 + lv * 0.08)) + '）';
  }
  return def.desc + ' ' + (CONFIG.EXCAVATOR.FUEL_MAX + lv * 10);
}

class GamePanels {
  // ========================================================
  // 基地面板
  // ========================================================
  drawShelterPanel() {
    const r = this.renderer;
    const ctx = this.ctx;
    const W = this.layout.W, H = this.layout.H;
    const shelter = this.world.shelter;

    ctx.save();
    ctx.fillStyle = 'rgba(20,12,6,0.72)';
    ctx.fillRect(0, 0, W, H);

    // 手机档：面板几乎占满屏幕，行高整体放大，字号才放得下
    const phone = !!this.layout.phone;
    const pw = phone ? W - 40 : W - 56;
    // 桌面档按内容算高度，避免固定满屏高度导致人员列表下方出现一大片空白
    const crew = (this.world.npcs || []).filter(n => n && n.isAlive);
    const mods = Object.entries(shelter.modules);
    const modRows = Math.ceil(mods.length / 2);
    const rowH = phone ? 52 : (modRows >= 9 ? 28 : (modRows > 5 ? 30 : 34));
    const crewRowH = phone ? 32 : 21;
    const crewRows = Math.min(crew.length, phone ? 12 : 18);
    // 手机档同样按内容算高度：内容结束就收口，不再留出近三分之一屏的空白
    const ph = Math.min(H - (phone ? 40 : 120),
      (phone ? 368 : 340) + modRows * rowH + crewRows * crewRowH);
    const px = phone ? 20 : 28, py = Math.max(phone ? 20 : 60, (H - ph) / 2);
    const headH = phone ? 96 : 66;
    this.panelRect = { x: px, y: py, w: pw, h: ph };
    this.panelButtons = [];

    r.roundRect(px, py, pw, ph, 22, '#F6EBD4', '#8A6A44', 3);
    r.roundRect(px, py, pw, headH, 22, '#3B2A1C');
    ctx.fillStyle = '#3B2A1C';
    ctx.fillRect(px, py + headH - 20, pw, 20);

    const headCY = py + headH / 2;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(phone ? 24 : 20, true);
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('🏠 避难所  Lv.' + shelter.level, px + (phone ? 24 : 22), py + (phone ? 38 : 28));
    ctx.font = UI.font(phone ? 14 : 12);
    ctx.fillStyle = '#C7A981';
    ctx.fillText('仓库 · 建造 · 人员一屏掌握', px + (phone ? 24 : 22), py + (phone ? 70 : 50));

    // 加油按钮（油库有燃料时可直接补给）
    const fbw = phone ? 124 : 100, fbh = phone ? 56 : 38;
    const fbx = px + pw - fbw - (phone ? 84 : 70), fby = py + (headH - fbh) / 2;
    const fuelP = this.pointerInRect({ x: fbx, y: fby, w: fbw, h: fbh });
    this.chip(fbx, fby + (fuelP ? 1 : 0), fbw, fbh, fuelP ? '#D9A82E' : '#E8B23C', '#8A6A44', 1.4, 10);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#3A2A1C';
    ctx.font = UI.font(phone ? 16 : 15, true);
    ctx.fillText('⛽ 加油', fbx + fbw / 2, fby + fbh / 2 + (fuelP ? 1 : 0));
    this.panelButtons.push({ id: '__refuel', x: fbx, y: fby, w: fbw, h: fbh });

    // 天数紧贴加油按钮右侧留白，不再孤零零漂在标题和按钮中间
    ctx.textAlign = 'right';
    ctx.font = UI.font(phone ? 17 : 14, true);
    ctx.fillStyle = '#E8B23C';
    ctx.fillText('第 ' + shelter.day + ' 天', fbx - (phone ? 16 : 14), headCY);

    // 资源
    let yy = py + headH + (phone ? 26 : 26);
    ctx.textAlign = 'left';
    ctx.font = UI.font(phone ? 16 : 15, true);
    ctx.fillStyle = '#5A4023';
    ctx.fillText('📦 仓库资源', px + 24, yy);
    yy += phone ? 32 : 26;

    const resList = [
      ['💧 水', shelter.inventory.water], ['🍖 食物', shelter.inventory.food],
      ['🍜 泡面', shelter.inventory.noodle], ['🛢 石油', shelter.inventory.oil],
      ['☠ 尸油', shelter.inventory.corpse_oil], ['⛽ 燃料', shelter.inventory.fuel],
      ['💊 药品', shelter.inventory.medicine], ['🧱 建材', shelter.inventory.material]
    ];
    const colW = (pw - 48) / 4;
    const resH = phone ? 44 : 26;
    const resPitch = phone ? 50 : 30;
    for (let i = 0; i < resList.length; i++) {
      const cx = px + 24 + (i % 4) * colW;
      const cy = yy + Math.floor(i / 4) * resPitch;
      this.chip(cx, cy - 2, colW - 10, resH, 'rgba(255,255,255,0.6)', 'rgba(138,106,68,0.35)', 1, 8);
      ctx.fillStyle = '#4A3620';
      ctx.font = UI.font(phone ? 14 : 12, true);
      ctx.fillText(resList[i][0], cx + 10, cy + resH / 2 - 2);
      ctx.textAlign = 'right';
      ctx.fillText(String(resList[i][1]), cx + colW - 20, cy + resH / 2 - 2);
      ctx.textAlign = 'left';
    }
    yy += 2 * resPitch + (phone ? 10 : 18);

    // 模块
    ctx.fillStyle = '#5A4023';
    ctx.font = UI.font(phone ? 16 : 15, true);
    ctx.fillText('🔨 建造模块', px + 24, yy);
    yy += phone ? 32 : 26;
    const mcw = (pw - 48) / 2;
    for (let i = 0; i < mods.length; i++) {
      const [id, m] = mods[i];
      const col = i % 2, row = Math.floor(i / 2);
      const cx0 = px + 24 + col * mcw;
      const cy0 = yy + row * rowH;
      const cost = m.cost ? shelter.moduleCost(m) : 0;
      const can = shelter.inventory.material >= cost;
      const maxed = !m.cost || (m.built && m.level >= shelter.maxLevel);
      const status = m.built ? 'Lv.' + m.level : '未建造';
      this.chip(cx0, cy0 - 2, mcw - 12, rowH - 4, m.built ? 'rgba(110,194,90,0.18)' : 'rgba(232,178,60,0.16)',
        m.built ? 'rgba(110,194,90,0.5)' : 'rgba(232,178,60,0.5)', 1, 8);

      const bw = phone ? 104 : 74, bh = Math.min(phone ? 40 : 22, rowH - 6);
      const bx = cx0 + mcw - 12 - bw - 8, by = cy0 + (rowH - 4 - bh) / 2;
      ctx.fillStyle = '#4A3620';
      UI.fit(ctx, m.name + ' [' + status + ']', bx - cx0 - 20, phone ? 14 : 12, true);
      ctx.fillText(m.name + ' [' + status + ']', cx0 + 10, cy0 + (rowH - 4) / 2);

      const label = maxed ? '满级' : (m.built ? '升级 ' : '建造 ') + cost;
      // 材料不足不再整片飘红：用中性的米色禁用态，只有“可建造”才给金色主按钮
      const modP = !maxed && this.pointerInRect({ x: bx, y: by, w: bw, h: bh });
      this.chip(bx, by + (modP ? 1 : 0), bw, bh, maxed ? 'rgba(150,150,150,0.18)'
        : (can ? (modP ? '#D9A82E' : '#E8B23C') : 'rgba(138,106,68,0.10)'),
        maxed ? 'rgba(120,110,100,0.4)' : (can ? '#8A6A44' : 'rgba(138,106,68,0.38)'), 1.2, 8);
      ctx.textAlign = 'center';
      ctx.fillStyle = maxed ? '#8A7050' : (can ? '#3A2A1C' : '#7A5A32');
      UI.fit(ctx, label, bw - 10, phone ? 14 : 11, true);
      ctx.fillText(label, bx + bw / 2, by + bh / 2 + (modP ? 1 : 0));
      ctx.textAlign = 'left';
      if (!maxed) this.panelButtons.push({ id, x: bx, y: by, w: bw, h: bh });
    }
    yy += modRows * rowH + 4;

    yy += phone ? 14 : 10;
    // ---- 人员动态：外出搜集 / 回宿舍休整 / 随行 ----
    let outN = 0, restN = 0, followN = 0;
    for (const n of crew) {
      if (n.isRecruited) followN++;
      else if (n.mode === 'explore' || n.mode === 'gather' || n.mode === 'deliver') outN++;
      else restN++;
    }
    ctx.fillStyle = '#5A4023';
    ctx.font = UI.font(phone ? 16 : 15, true);
    ctx.textAlign = 'left';
    ctx.fillText('👥 人员动态', px + 24, yy);
    ctx.font = UI.font(phone ? 13 : 12, true);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#7A5A32';
    ctx.fillText('外出 ' + outN + ' · 休整 ' + restN + ' · 随行 ' + followN, px + pw - 24, yy);
    ctx.textAlign = 'left';
    yy += phone ? 30 : 24;

    if (crew.length === 0) {
      ctx.fillStyle = '#8A7050';
      ctx.font = UI.font(phone ? 15 : 13);
      ctx.fillText('还没有幸存者，外出救助他们吧', px + 34, yy);
    } else {
      const resName = { fuel: '汽油', oil: '石油', food: '食物', water: '饮水', medicine: '药品', material: '材料' };
      // 手机档一屏最多 12 行，超出的折叠成“还有 N 名”，避免冲出面板
      const maxRows = Math.max(2, Math.min(phone ? 12 : 24,
        Math.floor((py + ph - 26 - yy) / crewRowH)));
      const show = crew.slice(0, maxRows);
      for (const n of show) {
        const status = n.getStatusLabel ? n.getStatusLabel() : (n.isRecruited ? '随行' : '营地待命');
        const carrying = n.carry > 0 ? ('携带' + (resName[n.carryType] || '物资')) : '';
        // 状态色：外出偏暖、休整偏蓝、随行金色
        ctx.fillStyle = n.isRecruited ? '#8A6A1E' : (n.mode === 'rest' || n.mode === 'shelter' ? '#3D6F9E' : '#4A3620');
        ctx.font = UI.font(phone ? 14 : 13, true);
        ctx.fillText(n.name, px + 34, yy);
        ctx.fillStyle = '#6A5232';
        UI.fit(ctx, status + (carrying ? ' · ' + carrying : ''),
          pw - (phone ? 300 : 180), phone ? 13 : 13);
        ctx.fillText(status + (carrying ? ' · ' + carrying : ''), px + (phone ? 130 : 96), yy);
        ctx.textAlign = 'right';
        ctx.fillStyle = n.hp < n.maxHp * 0.45 ? '#B0402E' : '#7A5A32';
        ctx.font = UI.font(phone ? 13 : 12);
        ctx.fillText('HP ' + Math.round(n.hp), px + pw - 26, yy);
        ctx.textAlign = 'left';
        yy += crewRowH;
      }
      if (crew.length > show.length) {
        ctx.fillStyle = '#6A5232';
        ctx.font = UI.font(phone ? 13 : 12);
        ctx.fillText('还有 ' + (crew.length - show.length) + ' 名幸存者…', px + 34, yy);
      }
    }

    // 关闭按钮（手机档热区 ≥ 44 CSS px）
    const cbs = phone ? 56 : 40;
    const cbx = px + pw - cbs - (phone ? 14 : 12), cby = py + (headH - cbs) / 2;
    this.panelCloseRect = { x: cbx - 10, y: cby - 10, w: cbs + 20, h: cbs + 20 };
    const sCloseP = this.pointerInRect({ x: cbx, y: cby, w: cbs, h: cbs });
    r.roundRect(cbx, cby + (sCloseP ? 1 : 0), cbs, cbs, 12,
      sCloseP ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0.35)', 1.5);
    ctx.textAlign = 'center';
    ctx.font = UI.font(phone ? 22 : 20, true, 'sans-serif');
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('✕', cbx + cbs / 2, cby + cbs / 2 + 1 + (sCloseP ? 1 : 0));

    ctx.restore();
  }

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
    const headH = phone ? 96 : 66;
    const sectionH = phone ? 36 : 28;
    const footerH = phone ? 122 : 100;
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
    ctx.font = UI.font(phone ? 24 : 20, true);
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('🔧 车库改装', px + 24, py + (phone ? 38 : 28));
    ctx.font = UI.font(phone ? 14 : 12);
    ctx.fillStyle = '#C7A981';
    ctx.fillText('改装立刻生效 · 与幸存者加成叠加', px + 24, py + (phone ? 70 : 50));

    // 关闭按钮
    const cbs = phone ? 56 : 40;
    const cbx = px + pw - cbs - (phone ? 14 : 12), cby = py + (headH - cbs) / 2;
    this.garageCloseRect = { x: cbx - 10, y: cby - 10, w: cbs + 20, h: cbs + 20 };
    const gCloseP = this.pointerInRect({ x: cbx, y: cby, w: cbs, h: cbs });
    r.roundRect(cbx, cby + (gCloseP ? 1 : 0), cbs, cbs, 12,
      gCloseP ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0.35)', 1.5);
    ctx.textAlign = 'center';
    ctx.font = UI.font(phone ? 22 : 20, true, 'sans-serif');
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('✕', cbx + cbs / 2, cby + cbs / 2 + 1 + (gCloseP ? 1 : 0));

    // 分区标题行：左侧“改装项”，右侧建材余量，避免余量数字孤零零漂浮
    const secY = py + headH + (phone ? 26 : 24);
    ctx.textAlign = 'left';
    ctx.font = UI.font(phone ? 16 : 13, true);
    ctx.fillStyle = '#5A4023';
    ctx.fillText('改装项', px + 26, secY);
    ctx.textAlign = 'right';
    ctx.font = UI.font(phone ? 16 : 13, true);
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
      ctx.font = UI.font(phone ? 18 : 16, true);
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
      ctx.fillStyle = '#5A4023';
      UI.fit(ctx, upgradeEffectText(key, lv),
        pw - (px + 40 + maxLv * dotGap + 12 - px) - (phone ? 160 : 130),
        phone ? 13 : 12);
      ctx.fillText(upgradeEffectText(key, lv), px + 40 + maxLv * dotGap + 12, yy + (phone ? 62 : 45));

      // 升级按钮
      const bw = phone ? 118 : 96, bh = phone ? 50 : 36;
      const bx = px + pw - 22 - 16 - bw, by2 = yy + (rowH - (phone ? 14 : 10) - bh) / 2;
      const upRect = { x: bx, y: by2, w: bw, h: bh };
      const upPressed = !maxed && this.pointerInRect(upRect);
      this.chip(bx, by2 + (upPressed ? 1 : 0), bw, bh, maxed ? 'rgba(150,150,150,0.18)'
        : (can ? (upPressed ? '#D9A82E' : '#E8B23C') : 'rgba(138,106,68,0.10)'),
        maxed ? 'rgba(120,110,100,0.4)' : (can ? '#8A6A44' : 'rgba(138,106,68,0.38)'), 1.2, 10);
      ctx.textAlign = 'center';
      ctx.font = UI.font(phone ? 15 : 13, true);
      ctx.fillStyle = maxed ? '#8A7050' : (can ? '#3A2A1C' : '#7A5A32');
      ctx.fillText(maxed ? '已满级' : '升级 ' + cost, bx + bw / 2, by2 + bh / 2 + (upPressed ? 1 : 0));
      ctx.textAlign = 'left';
      if (!maxed) this.garageButtons.push({ id: 'up_' + key, x: bx, y: by2, w: bw, h: bh });

      yy += rowH;
    }

    // 底部：按喇叭 / 关闭（留出独立的说明行，文字不再压到面板描边）
    const fw = (pw - 64) / 2, fh = phone ? 64 : 50;
    const fy = py + ph - fh - 34;
    const hornRect = { x: px + 24, y: fy, w: fw, h: fh };
    const hornPressed = this.pointerInRect(hornRect);
    this.chip(hornRect.x, fy + (hornPressed ? 1 : 0), fw, fh,
      hornPressed ? '#DCC49A' : '#E6D3B0', '#8A6A44', 2, 14);
    ctx.textAlign = 'center';
    ctx.font = UI.font(phone ? 18 : 16, true);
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

    ctx.font = UI.font(phone ? 13 : 12);
    ctx.fillStyle = '#6A5232';
    ctx.fillText('改装效果与幸存者加成叠加 · 升级立刻生效', px + pw / 2, py + ph - (phone ? 16 : 14));

    ctx.restore();
  }

  // ---------- 设置面板（背景音乐 / 挖掘机引擎 / 音效 三档独立调节） ----------
  drawSettings() {
    const r = this.renderer, ctx = this.ctx;
    const W = this.layout.W, H = this.layout.H;
    ctx.save();
    ctx.fillStyle = 'rgba(20,12,6,0.72)';
    ctx.fillRect(0, 0, W, H);

    const phone = !!this.layout.phone;
    const pw = phone ? W - 40 : Math.min(560, W - 56);
    const ph = phone ? 660 : 520;
    const headH = phone ? 96 : 66;
    const px = (W - pw) / 2, py = Math.max(12, (H - ph) / 2);
    this.settingsRect = { x: px, y: py, w: pw, h: ph };

    r.roundRect(px, py, pw, ph, 22, '#F6EBD4', '#8A6A44', 3);
    r.roundRect(px, py, pw, headH, 22, '#3B2A1C');
    ctx.fillStyle = '#3B2A1C';
    ctx.fillRect(px, py + headH - 20, pw, 20);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(phone ? 24 : 20, true);
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('⚙ 设置', px + 24, py + (phone ? 38 : 28));
    ctx.font = UI.font(phone ? 14 : 12);
    ctx.fillStyle = '#C7A981';
    ctx.fillText('声音与界面字号 · 按本机保存', px + 24, py + (phone ? 70 : 50));

    // 关闭按钮
    const cbs = phone ? 56 : 40;
    const cbx = px + pw - cbs - (phone ? 14 : 14), cby = py + (headH - cbs) / 2;
    this.settingsCloseRect = { x: cbx - 10, y: cby - 10, w: cbs + 20, h: cbs + 20 };
    const stCloseP = this.pointerInRect({ x: cbx, y: cby, w: cbs, h: cbs });
    r.roundRect(cbx, cby + (stCloseP ? 1 : 0), cbs, cbs, 12,
      stCloseP ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0.35)', 1.5);
    ctx.textAlign = 'center';
    ctx.font = UI.font(phone ? 22 : 20, true, 'sans-serif');
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('✕', cbx + cbs / 2, cby + cbs / 2 + 1 + (stCloseP ? 1 : 0));

    // 三个音量滑块（背景音乐 / 挖掘机引擎 / 音效 完全独立）
    const rows = [
      { id: 'music', icon: '🎵', label: '背景音乐', value: this.audio.musicVolume },
      { id: 'engine', icon: '🚜', label: '挖掘机引擎', value: this.audio.engineVolume },
      { id: 'sfx', icon: '🔊', label: '音效', value: this.audio.sfxVolume }
    ];
    const startY = py + (phone ? 152 : 118);
    const pitch = phone ? 100 : 80;
    const trackX = px + (phone ? 240 : 210);
    const trackW = pw - (phone ? 240 : 210) - (phone ? 120 : 96);
    const trackH = phone ? 16 : 12;
    const knobR = phone ? 13 : 9;
    this.settingsTracks = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const ry = startY + i * pitch;
      ctx.textAlign = 'left';
      ctx.font = UI.font(phone ? 18 : 16, true);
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
      ctx.font = UI.font(phone ? 16 : 15, true);
      ctx.fillStyle = '#5A4023';
      ctx.fillText(Math.round(row.value * 100) + '%', px + pw - 30, ry);

      // 拖动热区比视觉轨道更高，手指更好抓
      this.settingsTracks.push({ id: row.id, x: tx, y: ry - (phone ? 26 : 18), w: tw, h: phone ? 52 : 36 });
    }

    // ---- 界面字号：标准 / 大（手机档默认大，写进本机 Storage） ----
    const fry = startY + rows.length * pitch;
    ctx.textAlign = 'left';
    ctx.font = UI.font(phone ? 18 : 16, true);
    ctx.fillStyle = '#4A3620';
    ctx.fillText('Aa 界面字号', px + 28, fry);
    const fw2 = phone ? 168 : 130, fh2 = phone ? 56 : 40;
    const fx2 = px + pw - 30 - fw2, fy2 = fry - fh2 / 2;
    // 整行（标题 + 右侧按钮）都可点击，避免用户点文字没反应；
    // 给整行加一层淡底，让“这一行可点”在视觉上成立
    const rowH2 = phone ? 76 : 64;
    this.settingsFontRect = { x: px + 16, y: fry - rowH2 / 2, w: pw - 32, h: rowH2 };
    const fp = this.pointerInRect(this.settingsFontRect);
    r.roundRect(this.settingsFontRect.x, this.settingsFontRect.y, this.settingsFontRect.w, this.settingsFontRect.h,
      14, fp ? 'rgba(232,178,60,0.16)' : 'rgba(255,255,255,0.42)', 'rgba(138,106,68,0.22)', 1);
    r.roundRect(fx2, fy2, fw2, fh2, 12, fp ? '#DBC28F' : '#E6D3B0', '#8A6A44', 2);
    ctx.textAlign = 'center';
    ctx.font = UI.font(phone ? 16 : 15, true);
    ctx.fillStyle = '#4A3620';
    ctx.fillText(UI.largeNow() ? '大字号' : '标准', fx2 + fw2 / 2, fry + 1);

    // 全部静音 / 恢复
    const bw = Math.min(phone ? 280 : 190, (pw - 72) / 2), bh = phone ? 72 : 52;
    const bx = px + pw / 2 - bw - 8, by = py + (phone ? 524 : 404);
    this.settingsMuteRect = { x: bx, y: by, w: bw, h: bh };
    const on = !this.audio.muted;
    const mutePressed = this.pointerInRect(this.settingsMuteRect);
    r.roundRect(bx, by + (mutePressed ? 1 : 0), bw, bh, 16, on ? '#E6D3B0' : '#E15241',
      on ? '#8A6A44' : '#8A2A20', 2.4);
    ctx.textAlign = 'center';
    ctx.font = UI.font(phone ? 18 : 17, true);
    ctx.fillStyle = on ? '#4A3620' : '#FFF3EA';
    ctx.fillText(on ? '🔊 全部声音开启' : '🔇 全部静音', bx + bw / 2, by + bh / 2 + 1 + (mutePressed ? 1 : 0));

    const gx = px + pw / 2 + 8;
    this.settingsGuideRect = { x: gx, y: by, w: bw, h: bh };
    const guidePressed = this.pointerInRect(this.settingsGuideRect);
    r.roundRect(gx, by + (guidePressed ? 1 : 0), bw, bh, 16, guidePressed ? '#DCC49A' : '#E6D3B0', '#8A6A44', 2.4);
    ctx.fillStyle = '#4A3620';
    ctx.fillText('🧭 重看引导', gx + bw / 2, by + bh / 2 + 1 + (guidePressed ? 1 : 0));

    ctx.font = UI.font(phone ? 13 : 12);
    ctx.fillStyle = '#6A5232';
    ctx.fillText('音乐 / 引擎 / 音效 独立保存 · 点面板外可关闭', px + pw / 2, py + ph - (phone ? 20 : 18));
    ctx.restore();
  }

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
    const ph = phone ? 480 : 380;
    const px = (W - pw) / 2, py = (H - ph) / 2;
    const headH = phone ? 96 : 78;
    r.roundRect(px + 4, py + 6, pw, ph, 24, 'rgba(8,5,3,0.32)');
    r.roundRect(px, py, pw, ph, 24, '#F6EBD4', '#8A6A44', 3);
    r.roundRect(px, py, pw, headH, 24, '#3B2A1C');
    ctx.fillStyle = '#3B2A1C';
    ctx.fillRect(px, py + headH - 22, pw, 22);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(phone ? 30 : 26, true);
    ctx.fillStyle = '#FFB3A2';
    ctx.fillText(excavatorDead ? '☠ 挖掘机报废' : '☠ 基地失守', px + pw / 2, py + (phone ? 40 : 32));
    ctx.font = UI.font(phone ? 14 : 12);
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
    const statH = phone ? 84 : 72;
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
      ctx.font = UI.font(phone ? 14 : 12, true);
      ctx.fillStyle = '#7A5A32';
      ctx.fillText(stats[i].label, cx, statTop + (phone ? 20 : 18));
      ctx.font = UI.font(phone ? 28 : 24, true);
      ctx.fillStyle = '#B8871E';
      ctx.fillText(stats[i].value, cx, statTop + (phone ? 56 : 48));
    }

    ctx.font = UI.font(phone ? 14 : 12);
    ctx.fillStyle = '#6A5232';
    UI.fit(ctx, '物资、油量与天数已重置，建筑等级与营地外掉落保留', pw - 56, phone ? 14 : 12);
    ctx.fillText('物资、油量与天数已重置，建筑等级与营地外掉落保留', px + pw / 2, py + (phone ? 252 : 206));

    const bw = pw - 80, bh = phone ? 88 : 64;
    const bx = px + 40, by = py + ph - bh - (phone ? 56 : 52);
    r.roundRect(bx, by, bw, bh, 16, '#E8B23C', '#8A6A44', 2.4);
    ctx.fillStyle = '#3A2A1C';
    ctx.font = UI.font(phone ? 24 : 21, true);
    ctx.fillText('重新开始', bx + bw / 2, by + bh / 2 + 1);

    ctx.font = UI.font(phone ? 13 : 12);
    ctx.fillStyle = '#6A5232';
    ctx.fillText('点击任意位置也可重新开始', px + pw / 2, py + ph - (phone ? 24 : 20));
    ctx.restore();
  }

  fmtSurviveTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const mm = Math.floor(s / 60), ss = s % 60;
    return (mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss;
  }

  // ---------- 重新开局确认 ----------
  drawRestartConfirm() {
    const r = this.renderer, ctx = this.ctx;
    const W = this.layout.W, H = this.layout.H;
    ctx.save();
    ctx.fillStyle = 'rgba(12,8,4,0.66)';
    ctx.fillRect(0, 0, W, H);

    const phone = !!this.layout.phone;
    const pw = phone ? W - 56 : Math.min(520, W - 72);
    const ph = phone ? 400 : 300;
    const px = (W - pw) / 2, py = (H - ph) / 2;
    const headH = phone ? 88 : 62;
    r.roundRect(px, py, pw, ph, 22, '#F6EBD4', '#8A6A44', 3);
    r.roundRect(px, py, pw, headH, 22, '#3B2A1C');
    ctx.fillStyle = '#3B2A1C';
    ctx.fillRect(px, py + headH - 20, pw, 20);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(phone ? 22 : 20, true);
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('⚠ 重新开局', px + pw / 2, py + headH / 2);

    ctx.font = UI.font(phone ? 17 : 16, true);
    ctx.fillStyle = '#5A4023';
    ctx.fillText('当前天数、物资和油量会清空', px + pw / 2, py + (phone ? 130 : 104));
    ctx.font = UI.font(phone ? 15 : 13);
    ctx.fillStyle = '#6A5232';
    ctx.fillText('营地布局、建筑等级和营地外的掉落会保留', px + pw / 2, py + (phone ? 176 : 136));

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
      ctx.font = UI.font(phone ? 19 : 18, true);
      ctx.fillText(d.label, d.x + bw / 2, by + bh / 2 + (pressed ? 1 : 0));
      this.confirmButtons.push(rect);
    }
    ctx.restore();
  }

  // 自适应画质：持续掉帧时逐档关闭锦上添花的效果，恢复流畅后再逐档打开
}

module.exports = { install(Target) {
  const src = GamePanels.prototype;
  const keys = Object.getOwnPropertyNames(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'constructor') Target.prototype[k] = src[k];
  }
} };
