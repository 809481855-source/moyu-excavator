// 弹窗面板：基地建设 / 设置 / 结算 / 重开确认
// 由主文件按功能块拆出：方法原样迁移，install() 挂到原型上，行为不变
const { UI } = require('./uiTheme.js');
const { CONFIG } = require('../engine/config.js');
const { MODELS, getModel } = require('../entities/excavatorModels.js');
const { Excavator } = require('../entities/excavator.js');
const { vehicleScale, armPose, bucketSize } = require('../entities/excavatorRig.js');

// 圆角矩形裁剪路径（缩略图裁切用）
function clipRound(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

// 车型附加部件中文名（详情展示）
const MODEL_ACC_LABEL = {
  dozer: '前推铲', ripper: '松土器', spikes: '尖刺装甲', cage: '防滚护架',
  dualPipe: '双排气管', roofRack: '车顶货架', lightBar: '车顶灯排',
  tanks: '外挂油罐', flag: '识别旗'
};

function modelPartNames(m) {
  const out = [];
  for (const k in MODEL_ACC_LABEL) if (m.acc && m.acc[k]) out.push(MODEL_ACC_LABEL[k]);
  return out;
}

// 按宽度折行（最多 maxLines 行，超出用省略号收口）
function wrapLines(ctx, text, maxW, size, bold, maxLines) {
  const s = UI.fs(size);
  ctx.font = (bold ? 'bold ' : '') + s + 'px "PingFang SC", sans-serif';
  const chars = String(text).split('');
  const lines = [];
  let line = '';
  for (const ch of chars) {
    const cand = line + ch;
    if (line && ctx.measureText(cand).width > maxW) { lines.push(line); line = ch; }
    else line = cand;
  }
  if (line) lines.push(line);
  const max = maxLines || 2;
  if (lines.length > max) {
    const cut = lines.slice(0, max);
    cut[max - 1] = cut[max - 1].replace(/.$/, '') + '…';
    return cut;
  }
  return lines;
}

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
  }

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
    const headH = phone ? 96 : 66;
    const pad = phone ? 20 : 18;
    const previewH = phone ? 430 : 580;
    const infoH = phone ? 190 : 140;
    const cols = phone ? 2 : 5;
    const gap = phone ? 12 : 10;
    const cardH = phone ? 76 : 96;
    const rows = Math.ceil(MODELS.length / cols);
    const titleH = phone ? 30 : 26;
    const footerH = phone ? 68 : 56;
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
    ctx.font = UI.font(phone ? 24 : 20, true);
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('🚜 更换挖掘机', px + pad + 4, py + (phone ? 38 : 28));
    ctx.font = UI.font(phone ? 14 : 12);
    ctx.fillStyle = '#C7A981';
    UI.fit(ctx, '拖动可 360° 查看整车 · 只换外观，改装与数值全部保留', pw - pad * 2 - 84, phone ? 14 : 12);
    ctx.fillText('拖动可 360° 查看整车 · 只换外观，改装与数值全部保留',
      px + pad + 4, py + (phone ? 70 : 50));

    // 关闭按钮（与改装面板同一套规格）
    const cbs = phone ? 56 : 40;
    const cbx = px + pw - cbs - (phone ? 14 : 12), cby = py + (headH - cbs) / 2;
    this.modelPanelCloseRect = { x: cbx - 10, y: cby - 10, w: cbs + 20, h: cbs + 20 };
    const cCloseP = this.pointerInRect({ x: cbx, y: cby, w: cbs, h: cbs });
    r.roundRect(cbx, cby + (cCloseP ? 1 : 0), cbs, cbs, 12,
      cCloseP ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0.35)', 1.5);
    ctx.textAlign = 'center';
    ctx.font = UI.font(phone ? 22 : 20, true, 'sans-serif');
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
    ctx.font = UI.font(phone ? 14 : 12, true);
    const hintW = Math.min(pv.w - 24, (ctx.measureText('👆 左右拖动旋转').width || 120) + 22);
    const hx = pv.x + 12, hy = pv.y + 12;
    r.roundRect(hx, hy, hintW, hintH, hintH / 2, 'rgba(20,14,8,0.66)', 'rgba(232,178,60,0.45)', 1.2);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('👆 左右拖动旋转', hx + hintW / 2, hy + hintH / 2 + 1);

    const deg = ((this.modelPreviewAngle * 180 / Math.PI) % 360 + 360) % 360;
    const degText = '视角 ' + String(Math.round(deg)).padStart(3, '0') + '°';
    ctx.font = UI.font(phone ? 14 : 12, true);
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
      ctx.font = UI.font(phone ? 26 : 22, true, 'sans-serif');
      ctx.fillText(side < 0 ? '‹' : '›', bx + rbs / 2, rby + rbs / 2 + 2 + (pressed ? 1 : 0));
      this.modelPanelButtons.push({ id: side < 0 ? '__rotL' : '__rotR', x: bx, y: rby, w: rbs, h: rbs });
    }

    // ================= 车型详情 =================
    const ix = px + pad, iy = pv.y + pv.h + 10, iw = pw - pad * 2;
    r.roundRect(ix, iy, iw, infoH, 14, 'rgba(255,255,255,0.66)', 'rgba(138,106,68,0.35)', 1.2);

    const badge = phone ? 38 : 32;
    r.roundRect(ix + 10, iy + 10, badge, badge, 8, curModel.accent, 'rgba(60,42,24,0.45)', 1);
    ctx.textAlign = 'center';
    ctx.font = UI.font(phone ? 16 : 13, true, 'sans-serif');
    ctx.fillStyle = '#2A1C10';
    ctx.fillText(curModel.serial, ix + 10 + badge / 2, iy + 10 + badge / 2 + 1);

    const nameX = ix + 10 + badge + 10;
    const nameY = iy + 10 + badge / 2;
    const rightReserve = phone ? 118 : 92;
    const nameMaxW = iw - (nameX - ix) - rightReserve;
    ctx.textAlign = 'left';
    UI.fit(ctx, curModel.name, nameMaxW, phone ? 20 : 17, true);
    ctx.fillStyle = '#3A2A1C';
    ctx.fillText(curModel.name, nameX, nameY);
    const nameW = Math.min(nameMaxW, ctx.measureText(curModel.name).width);

    // 风格标签
    ctx.font = UI.font(phone ? 13 : 11, true);
    const tagW = Math.min(iw - nameW - 70, ctx.measureText(curModel.tag).width + 18);
    const tagX = nameX + nameW + 8;
    r.roundRect(tagX, nameY - (phone ? 12 : 10), tagW, phone ? 24 : 20, phone ? 12 : 10,
      'rgba(138,106,68,0.16)', 'rgba(138,106,68,0.35)', 1);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#6A4E2C';
    ctx.fillText(curModel.tag, tagX + tagW / 2, nameY);

    ctx.textAlign = 'right';
    ctx.font = UI.font(phone ? 14 : 12, true);
    ctx.fillStyle = '#8A6A1E';
    ctx.fillText('✓ 使用中', ix + iw - 12, nameY);

    // 描述（手机档允许两行）
    ctx.textAlign = 'left';
    ctx.fillStyle = '#5A4023';
    const descY = iy + 10 + badge + (phone ? 12 : 8);
    const dlines = wrapLines(ctx, curModel.desc, iw - 20, phone ? 14 : 12, false, phone ? 2 : 1);
    for (let i = 0; i < dlines.length; i++) {
      ctx.font = UI.font(phone ? 14 : 12);
      ctx.fillText(dlines[i], ix + 10, descY + i * (phone ? 20 : 16));
    }

    // 由 geom 推导的结构参数
    const stats = [
      ['车长', curModel.geom.trackLen.toFixed(2) + 'm'],
      ['车宽', (curModel.geom.trackV * 2 + curModel.geom.trackW).toFixed(2) + 'm'],
      ['车高', Math.max(curModel.geom.cabZ1, curModel.geom.launchZ || 0).toFixed(2) + 'm'],
      ['斗齿', (curModel.geom.teeth || 0) + ' 齿']
    ];
    const scols = phone ? 2 : 4;
    const statW = (iw - 20 - (scols - 1) * 8) / scols;
    const statH = phone ? 30 : 27;
    const statTop = iy + infoH - (phone ? 96 : 60);
    for (let i = 0; i < stats.length; i++) {
      const sx = ix + 10 + (i % scols) * (statW + 8);
      const sy = statTop + Math.floor(i / scols) * (statH + 6);
      r.roundRect(sx, sy, statW, statH, 8, 'rgba(232,178,60,0.15)', 'rgba(138,106,68,0.30)', 1);
      ctx.textAlign = 'center';
      ctx.font = UI.font(phone ? 13 : 11, true);
      ctx.fillStyle = '#4A3620';
      UI.fit(ctx, stats[i][0] + ' ' + stats[i][1], statW - 10, phone ? 13 : 11, true);
      ctx.fillText(stats[i][0] + ' ' + stats[i][1], sx + statW / 2, sy + statH / 2 + 1);
    }

    // 附加部件清单
    const parts = modelPartNames(curModel);
    const partsText = parts.length ? ('附加：' + parts.join(' · ')) : '附加：标准装甲，无外挂部件';
    ctx.textAlign = 'left';
    UI.fit(ctx, partsText, iw - 20, phone ? 13 : 11, false);
    ctx.fillStyle = '#6A5232';
    ctx.fillText(partsText, ix + 10, iy + infoH - (phone ? 14 : 12));

    // ================= 车型列表 =================
    const listTop = iy + infoH + 10;
    ctx.textAlign = 'left';
    ctx.font = UI.font(phone ? 16 : 14, true);
    ctx.fillStyle = '#5A4023';
    ctx.fillText('全部车型', ix, listTop + titleH / 2);
    ctx.textAlign = 'right';
    ctx.font = UI.font(phone ? 13 : 12);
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

      const tsize = phone ? 58 : cardH - 30;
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
        UI.fit(ctx, m.name, cx + cardW - textX - 12, 16, true);
        ctx.fillStyle = selected ? '#8A6A1E' : '#3A2A1C';
        ctx.fillText(m.name, textX, cy + dy + 26);
        ctx.font = UI.font(13, true);
        ctx.fillStyle = '#7A5A32';
        ctx.fillText(m.tag, textX, cy + dy + 52);
      } else {
        ctx.textAlign = 'center';
        UI.fit(ctx, m.name, cardW - 10, 12, true);
        ctx.fillStyle = selected ? '#8A6A1E' : '#3A2A1C';
        ctx.fillText(m.name, cx + cardW / 2, cy + dy + cardH - 14);
      }

      // 车型强调色（帮助快速区分）
      const sw = phone ? 13 : 11;
      r.roundRect(cx + cardW - sw - 8, cy + dy + 8, sw, sw, 4,
        m.accent, 'rgba(40,30,20,0.45)', 1);
      if (selected) {
        ctx.textAlign = 'center';
        ctx.font = UI.font(phone ? 14 : 12, true, 'sans-serif');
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
    ctx.font = UI.font(phone ? 18 : 16, true);
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('关闭', ix + fw / 2, fy + fh / 2 + 1 + (closePressed ? 1 : 0));
    this.modelPanelButtons.push({ id: '__close', x: ix, y: fy, w: fw, h: fh });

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
