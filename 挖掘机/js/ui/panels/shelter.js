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
// 基地建设面板
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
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
    // 模块行改成“名称 / 状态”两行，字号统一 ≥20 后仍不互相压字
    const rowH = phone ? 64 : 48;
    const crewRowH = phone ? 32 : 30;
    const crewRows = Math.min(crew.length, phone ? 12 : 18);
    // 手机档同样按内容算高度：内容结束就收口，不再留出近三分之一屏的空白
    const ph = Math.min(H - (phone ? 40 : 120),
      (phone ? 368 : 340) + modRows * rowH + crewRows * crewRowH);
    const px = phone ? 20 : 28, py = Math.max(phone ? 20 : 60, (H - ph) / 2);
    const headH = phone ? 96 : 76;
    this.panelRect = { x: px, y: py, w: pw, h: ph };
    this.panelButtons = [];

    r.roundRect(px, py, pw, ph, 22, '#F6EBD4', '#8A6A44', 3);
    r.roundRect(px, py, pw, headH, 22, '#3B2A1C');
    ctx.fillStyle = '#3B2A1C';
    ctx.fillRect(px, py + headH - 20, pw, 20);

    const headCY = py + headH / 2;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = UI.fontDialog(phone ? 24 : 20, true);
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('🏠 避难所  Lv.' + shelter.level, px + (phone ? 24 : 22), py + (phone ? 38 : 26));
    ctx.font = UI.fontDialog(phone ? 14 : 13);
    ctx.fillStyle = '#C7A981';
    ctx.fillText('仓库 · 建造 · 人员一屏掌握', px + (phone ? 24 : 22), py + (phone ? 70 : 54));

    // 加油按钮（油库有燃料时可直接补给）
    const fbw = phone ? 124 : 100, fbh = phone ? 56 : 38;
    const fbx = px + pw - fbw - (phone ? 84 : 70), fby = py + (headH - fbh) / 2;
    const fuelP = this.pointerInRect({ x: fbx, y: fby, w: fbw, h: fbh });
    this.chip(fbx, fby + (fuelP ? 1 : 0), fbw, fbh, fuelP ? '#D9A82E' : '#E8B23C', '#8A6A44', 1.4, 10);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#3A2A1C';
    ctx.font = UI.fontDialog(phone ? 16 : 15, true);
    ctx.fillText('⛽ 加油', fbx + fbw / 2, fby + fbh / 2 + (fuelP ? 1 : 0));
    this.panelButtons.push({ id: '__refuel', x: fbx, y: fby, w: fbw, h: fbh });

    // 天数紧贴加油按钮右侧留白，不再孤零零漂在标题和按钮中间
    ctx.textAlign = 'right';
    ctx.font = UI.fontDialog(phone ? 17 : 14, true);
    ctx.fillStyle = '#E8B23C';
    ctx.fillText('第 ' + shelter.day + ' 天', fbx - (phone ? 16 : 14), headCY);

    // 资源
    let yy = py + headH + (phone ? 26 : 26);
    ctx.textAlign = 'left';
    ctx.font = UI.fontDialog(phone ? 16 : 15, true);
    ctx.fillStyle = '#5A4023';
    ctx.fillText('📦 仓库资源', px + 24, yy);
    yy += phone ? 32 : 30;

    const resList = [
      ['💧 水', shelter.inventory.water], ['🍖 食物', shelter.inventory.food],
      ['🍜 泡面', shelter.inventory.noodle], ['🛢 石油', shelter.inventory.oil],
      ['☠ 尸油', shelter.inventory.corpse_oil], ['⛽ 燃料', shelter.inventory.fuel],
      ['💊 药品', shelter.inventory.medicine], ['🧱 建材', shelter.inventory.material]
    ];
    const colW = (pw - 48) / 4;
    const resH = phone ? 44 : 34;
    const resPitch = phone ? 50 : 44;
    for (let i = 0; i < resList.length; i++) {
      const cx = px + 24 + (i % 4) * colW;
      const cy = yy + Math.floor(i / 4) * resPitch;
      this.chip(cx, cy - 2, colW - 10, resH, 'rgba(255,255,255,0.6)', 'rgba(138,106,68,0.35)', 1, 8);
      ctx.fillStyle = '#4A3620';
      ctx.font = UI.fontDialog(phone ? 14 : 12, true);
      ctx.fillText(resList[i][0], cx + 10, cy + resH / 2 - 2);
      ctx.textAlign = 'right';
      ctx.fillText(String(resList[i][1]), cx + colW - 20, cy + resH / 2 - 2);
      ctx.textAlign = 'left';
    }
    yy += 2 * resPitch + (phone ? 10 : 16);

    // 模块
    ctx.fillStyle = '#5A4023';
    ctx.font = UI.fontDialog(phone ? 16 : 15, true);
    ctx.fillText('🔨 建造模块', px + 24, yy);
    yy += phone ? 32 : 30;
    const mcw = (pw - 48) / 2;
    const mbw = phone ? 112 : 124;
    const mbh = phone ? 52 : 34;
    for (let i = 0; i < mods.length; i++) {
      const [id, m] = mods[i];
      const col = i % 2, row = Math.floor(i / 2);
      const cx0 = px + 24 + col * mcw;
      const cy0 = yy + row * rowH;
      const cost = m.cost ? shelter.moduleCost(m) : 0;
      const can = shelter.inventory.material >= cost;
      const maxed = !m.cost || (m.built && m.level >= shelter.maxLevel);
      const status = m.built ? 'Lv.' + m.level : '未建造';
      // 手机档整张模块卡都是热区（≈32 CSS px），比只点小按钮更容易命中
      const hitRect = phone
        ? { x: cx0, y: cy0, w: mcw - 12, h: rowH - 4 }
        : null;
      this.chip(cx0, cy0, mcw - 12, rowH - 4, m.built ? 'rgba(110,194,90,0.18)' : 'rgba(232,178,60,0.16)',
        m.built ? 'rgba(110,194,90,0.5)' : 'rgba(232,178,60,0.5)', 1, 8);

      const bx = cx0 + mcw - 12 - mbw - 8, by = cy0 + (rowH - 4 - mbh) / 2;
      ctx.fillStyle = '#4A3620';
      UI.fitDialog(ctx, m.name, bx - cx0 - 16, phone ? 15 : 14, true);
      ctx.fillText(m.name, cx0 + 10, cy0 + (phone ? 18 : 14));
      ctx.fillStyle = m.built ? '#3D6F9E' : '#8A7050';
      ctx.font = UI.fontDialog(phone ? 13 : 12, true);
      ctx.fillText(status, cx0 + 10, cy0 + (phone ? 42 : 34));

      const label = maxed ? '满级' : (m.built ? '升级 ' : '建造 ') + cost;
      // 材料不足不再整片飘红：用中性的米色禁用态，只有“可建造”才给金色主按钮
      const modP = !maxed && this.pointerInRect(hitRect || { x: bx, y: by, w: mbw, h: mbh });
      this.chip(bx, by + (modP ? 1 : 0), mbw, mbh, maxed ? 'rgba(150,150,150,0.18)'
        : (can ? (modP ? '#D9A82E' : '#E8B23C') : 'rgba(138,106,68,0.10)'),
        maxed ? 'rgba(120,110,100,0.4)' : (can ? '#8A6A44' : 'rgba(138,106,68,0.38)'), 1.2, 8);
      ctx.textAlign = 'center';
      ctx.fillStyle = maxed ? '#8A7050' : (can ? '#3A2A1C' : '#7A5A32');
      UI.fitDialog(ctx, label, mbw - 10, phone ? 14 : 12, true);
      ctx.fillText(label, bx + mbw / 2, by + mbh / 2 + (modP ? 1 : 0));
      ctx.textAlign = 'left';
      if (!maxed) this.panelButtons.push(hitRect ? { id, ...hitRect } : { id, x: bx, y: by, w: mbw, h: mbh });
    }
    yy += modRows * rowH + 4;

    yy += phone ? 14 : 12;
    // ---- 人员动态：外出搜集 / 回宿舍休整 / 随行 ----
    let outN = 0, restN = 0, followN = 0;
    for (const n of crew) {
      if (n.isRecruited) followN++;
      else if (n.mode === 'explore' || n.mode === 'gather' || n.mode === 'deliver') outN++;
      else restN++;
    }
    ctx.fillStyle = '#5A4023';
    ctx.font = UI.fontDialog(phone ? 16 : 15, true);
    ctx.textAlign = 'left';
    ctx.fillText('👥 人员动态', px + 24, yy);
    ctx.font = UI.fontDialog(phone ? 13 : 12, true);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#7A5A32';
    ctx.fillText('外出 ' + outN + ' · 休整 ' + restN + ' · 随行 ' + followN, px + pw - 24, yy);
    ctx.textAlign = 'left';
    yy += phone ? 30 : 28;

    if (crew.length === 0) {
      ctx.fillStyle = '#8A7050';
      ctx.font = UI.fontDialog(phone ? 15 : 13);
      ctx.fillText('还没有幸存者，外出救助他们吧', px + 34, yy);
    } else {
      const resName = { fuel: '汽油', oil: '石油', food: '食物', water: '饮水', medicine: '药品', material: '材料' };
      // 手机档一屏最多 12 行，超出的折叠成“还有 N 名”，避免冲出面板
      const maxRows = Math.max(2, Math.min(phone ? 12 : 24,
        Math.floor((py + ph - 26 - yy) / crewRowH)));
      const show = crew.slice(0, maxRows);
      // 名字 / 状态 / HP 三列固定：名字过长时在列内缩字，不再压到状态文字上
      const nameX = px + 34;
      const statusX = px + (phone ? 176 : 156);
      const hpRight = px + pw - 26;
      for (const n of show) {
        const status = n.getStatusLabel ? n.getStatusLabel() : (n.isRecruited ? '随行' : '营地待命');
        const carrying = n.carry > 0 ? ('携带' + (resName[n.carryType] || '物资')) : '';
        // 状态色：外出偏暖、休整偏蓝、随行金色
        ctx.fillStyle = n.isRecruited ? '#8A6A1E' : (n.mode === 'rest' || n.mode === 'shelter' ? '#3D6F9E' : '#4A3620');
        ctx.font = UI.fontDialog(phone ? 14 : 13, true);
        UI.fitDialog(ctx, (n.getJobIcon ? n.getJobIcon() + ' ' : '') + n.name,
          statusX - nameX - 12, phone ? 14 : 13, true);
        ctx.fillText((n.getJobIcon ? n.getJobIcon() + ' ' : '') + n.name, nameX, yy);
        ctx.fillStyle = '#6A5232';
        UI.fitDialog(ctx, status + (carrying ? ' · ' + carrying : ''),
          hpRight - 60 - statusX, phone ? 13 : 13);
        ctx.fillText(status + (carrying ? ' · ' + carrying : ''), statusX, yy);
        ctx.textAlign = 'right';
        ctx.fillStyle = n.hp < n.maxHp * 0.45 ? '#B0402E' : '#7A5A32';
        ctx.font = UI.fontDialog(phone ? 13 : 12);
        ctx.fillText('HP ' + Math.round(n.hp), hpRight, yy);
        ctx.textAlign = 'left';
        yy += crewRowH;
      }
      if (crew.length > show.length) {
        ctx.fillStyle = '#6A5232';
        ctx.font = UI.fontDialog(phone ? 13 : 12);
        ctx.fillText('还有 ' + (crew.length - show.length) + ' 名幸存者…', px + 34, yy);
      }
    }

    // 关闭按钮（手机档热区 ≥ 44 CSS px）
    const cbs = phone ? 56 : 40;
    const cbx = px + pw - cbs - (phone ? 14 : 12), cby = py + (headH - cbs) / 2;
    this.panelCloseRect = { x: cbx - 12, y: cby - 12, w: cbs + 24, h: cbs + 24 };
    const sCloseP = this.pointerInRect(this.panelCloseRect);
    r.roundRect(cbx, cby + (sCloseP ? 1 : 0), cbs, cbs, 12,
      sCloseP ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.12)', 'rgba(255,255,255,0.35)', 1.5);
    ctx.textAlign = 'center';
    ctx.font = UI.fontDialog(phone ? 22 : 20, true, 'sans-serif');
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('✕', cbx + cbs / 2, cby + cbs / 2 + 1 + (sCloseP ? 1 : 0));

    ctx.restore();
  }
    });
  }
};

