// 由 gameManager.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI } = require('../ui/uiTheme.js');
const { CONFIG, GameState } = require('../engine/config.js');
const { normAngle } = require('../engine/util.js');
const { IsometricRenderer, TILE_W, TILE_H } = require('../engine/renderer.js');
const { InputManager } = require('../engine/input.js');
const { AudioEngine } = require('../engine/audio.js');
const { World } = require('./world.js');
const { Excavator } = require('../entities/excavator.js');
const { Shelter } = require('../entities/shelter.js');
const { Building } = require('../entities/building.js');
const { NPC } = require('../entities/npc.js');
const { ResourceDrop } = require('../entities/resource.js');
const { Zombie } = require('../entities/zombie.js');
const { QUESTS, REWARD_ICON } = require('../ui/uiTheme.js');
// ============================================================
// 输入 / 点击热区 / 操作反馈（Toast、飘字、粒子、键盘与指针）
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  // ========================================================
  toast(text, dur = 2.2) {
    this.messages.push({ text, time: dur, total: dur });
    if (this.messages.length > 4) this.messages.shift();
  },
  floatText(x, y, text, color = '#FFD86A') {
    // 巨量尸潮时击杀飘字会刷屏，限制数量（文字描边很贵）
    if (this.floatTexts.length > (this.phonePerf ? 22 : 60)) return;
    this.floatTexts.push({ x, y, text, color, life: 1.1, max: 1.1, vy: -0.9 });
  },
  burst(x, y, color, count = 8, power = 1.6, z = 0.3) {
    // 粒子总量硬上限：巨量尸潮集中死亡时避免上千粒子叠满屏幕导致手机发热
    const cap = this.phonePerf ? 260 : 760;
    if (this.particles.length >= cap) return;
    if (this.particles.length + count > cap) count = Math.max(1, cap - this.particles.length);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.6 + Math.random()) * power;
      this.particles.push({
        x, y, z,
        vx: Math.cos(a) * sp * 0.5,
        vy: Math.sin(a) * sp * 0.5,
        vz: 1.4 + Math.random() * 1.8,
        life: 0.5 + Math.random() * 0.45,
        max: 0.95,
        color,
        size: 2 + Math.random() * 3
      });
    }
  },
  // 爆炸式血雾：高速血滴向冲击方向迸射，并在地面留下 3 分钟可叠加的血迹
  bloodSpray(x, y, angle, power = 1) {
    const p = Math.max(0.5, Math.min(2.2, power));
    const base = angle == null ? Math.random() * Math.PI * 2 : angle;
    let count = Math.round(18 * p);
    const cap = this.phonePerf ? 260 : 760;
    if (this.particles.length >= cap) count = 0;
    else if (this.particles.length + count > cap) count = Math.max(1, cap - this.particles.length);
    for (let i = 0; i < count; i++) {
      const a = base + (Math.random() - 0.5) * 2.6;
      const sp = (1.4 + Math.random() * 3.8) * p;
      this.particles.push({
        x, y, z: 0.25 + Math.random() * 0.9,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        vz: 1.6 + Math.random() * 3.2,
        life: 0.28 + Math.random() * 0.42,
        max: 0.7,
        color: i % 3 ? 'rgba(138,16,12,0.95)' : 'rgba(92,8,10,0.95)',
        size: 1.6 + Math.random() * 2.8
      });
    }
    if (this.world && this.world.spawnBloodSplat) {
      this.world.spawnBloodSplat(x, y, base, p);
    }
  },
  // ========================================================
  inRect(pos, r) {
    return !!r && pos.x >= r.x && pos.x <= r.x + r.w && pos.y >= r.y && pos.y <= r.y + r.h;
  },
  // HUD 上不参与走位的区域（顶部信息条 / 左侧任务车况 / 右侧小地图按钮 / 载重条），
  // 这些位置上的点击按 UI 判定处理：允许手指抖动与稍长按压
  // HUD 可交互 / 不可穿过的矩形清单：布局调整后这里自动同步，
  // 不再散落硬编码的坐标范围，避免漏掉某个按钮造成点地误移动
  hudUiRects() {
    const L = this.layout;
    if (!L) return [];
    return [L.dateChip, L.quest, L.vehicle, L.miniRect, L.baseChip,
      L.editChip, L.mapChip, L.restartChip, L.devChip, L.settingsChip,
      L.garageChip, L.modelChip, L.loadBar];
  },
  isHudUiPoint(x, y) {
    const L = this.layout;
    if (!L) return false;
    // 顶部天数 + 资源条整行都算 UI
    if (y < L.dateChip.y + L.dateChip.h + 12) return true;
    const pad = 8;
    const list = this.hudUiRects();
    for (const r of list) {
      if (!r) continue;
      if (x >= r.x - pad && x <= r.x + r.w + pad &&
        y >= r.y - pad && y <= r.y + r.h + pad) return true;
    }
    return false;
  },
  onTap(pos) {
    // 任何一次点击都尝试解锁音频（移动端必须由手势触发）
    this.audio.unlock();
    // 登录 / 开始界面：点击交给账号界面处理
    if (this.screen && this.screen !== 'game') { this.handleLoginTap(pos); return; }
    // 海岛规划沙盘：全屏接管点击（关面板 / 选区划）
    if (this.ui.showIslandMap) { this.handleIslandMapTap(pos); return; }
    // 布局编辑 / 开发者模式下 HUD 隐藏，点击只交给编辑器处理
    if (this.editMode || this.devMode) return;

    // 设置面板打开时：只处理面板内的按钮，滑条拖动交给 updateSettingsDrag
    if (this.ui.showSettings) {
      if (this.inRect(pos, this.settingsCloseRect)) {
        this.audio.play('ui_close');
        this.ui.showSettings = false;
        this._setDrag = null;
        return;
      }
      if (this.inRect(pos, this.settingsFontRect)) {
        this.audio.play('tap');
        UI.setFontPref(UI.largeNow() ? 'standard' : 'large');
        this.toast('🔤 界面字号已切换为「' + (UI.largeNow() ? '大' : '标准') + '」', 1.8);
        return;
      }
      if (this.inRect(pos, this.settingsMuteRect)) {
        this.audio.play('tap');
        this.audio.toggleMute();
        return;
      }
      if (this.inRect(pos, this.settingsAccountRect)) {
        this.audio.play('tap');
        this.ui.showSettings = false;
        this._setDrag = null;
        // 先存档再回登录界面，切换账号不会丢进度
        this.logoutToLogin();
        return;
      }
      if (this.inRect(pos, this.settingsGuideRect)) {
        this.audio.play('tap');
        this.ui.showSettings = false;
        this._setDrag = null;
        this.guideReplay = { stage: 0, next: this.gameTime };
        this.updateGuide();
        return;
      }
      // 直接点击滑条也能调节，不必按住拖动（方便一下点到 0 关掉音乐）
      for (const tr of this.settingsTracks || []) {
        if (!this.inRect(pos, tr)) continue;
        const x0 = tr.x + 8, x1 = tr.x + tr.w - 8;
        const v = Math.max(0, Math.min(1, (pos.x - x0) / Math.max(1, x1 - x0)));
        this.audio.unlock();
        if (this.audio.muted) this.audio.setMuted(false);
        this.applyVolumeTrack(tr.id, v);
        this._setDrag = tr.id;
        return;
      }
      // 点击面板外关闭
      const sp = this.settingsRect;
      if (sp && (pos.x < sp.x || pos.x > sp.x + sp.w || pos.y < sp.y || pos.y > sp.y + sp.h)) {
        this.audio.play('ui_close');
        this.ui.showSettings = false;
        this._setDrag = null;
      }
      return;
    }

    // 换车面板：选车 / 关闭 / 点面板外关闭
    if (this.ui.showModelPanel) {
      if (this.inRect(pos, this.modelPanelCloseRect)) {
        this.audio.play('ui_close');
        this.ui.showModelPanel = false;
        return;
      }
      for (const b of this.modelPanelButtons || []) {
        if (!this.inRect(pos, b)) continue;
        if (b.id === '__close') {
          this.audio.play('ui_close');
          this.ui.showModelPanel = false;
        } else if (b.id === '__rotL' || b.id === '__rotR') {
          const step = Math.PI / 12 * (b.id === '__rotL' ? -1 : 1);
          this.modelPreviewAngle = (this.modelPreviewAngle || 0) + step;
          this._modelDrag = null;
          this._modelSpin = 0;
          this.audio.play('tap');
        } else {
          this.selectExcavatorModel(b.id.slice(6));   // 'model_' 前缀
        }
        return;
      }
      const mp = this.modelPanelRect;
      if (mp && (pos.x < mp.x || pos.x > mp.x + mp.w || pos.y < mp.y || pos.y > mp.y + mp.h)) {
        this.audio.play('ui_close');
        this.ui.showModelPanel = false;
      }
      return;
    }

    // 车库改装面板：按钮 / 关闭 / 点面板外关闭
    if (this.ui.showGarage) {
      if (this.inRect(pos, this.garageCloseRect)) {
        this.audio.play('ui_close');
        this.ui.showGarage = false;
        return;
      }
      for (const b of this.garageButtons || []) {
        if (!this.inRect(pos, b)) continue;
        if (b.id === '__close') {
          this.audio.play('ui_close');
          this.ui.showGarage = false;
        } else if (b.id === '__horn') this.honkHorn();
        else this.tryUpgrade(b.id.slice(3));
        return;
      }
      const gp = this.garageRect;
      if (gp && (pos.x < gp.x || pos.x > gp.x + gp.w || pos.y < gp.y || pos.y > gp.y + gp.h)) {
        this.audio.play('ui_close');
        this.ui.showGarage = false;
      }
      return;
    }

    // 重新开局确认框优先接管点击
    if (this.ui.confirmRestart) {
      if (this.inRect(pos, this.confirmCloseRect)) {
        this.audio.play('ui_close');
        this.ui.confirmRestart = false;
        return;
      }
      for (const b of this.confirmButtons || []) {
        if (this.inRect(pos, b)) {
          this.audio.play('tap');
          if (b.id === 'yes') this.restartGame();
          else this.ui.confirmRestart = false;
          return;
        }
      }
      return;
    }

    if (this.state === GameState.GAME_OVER) {
      this.restartGame();
      return;
    }

    if (this.ui.showShelterPanel) {
      // 关闭按钮
      if (this.inRect(pos, this.panelCloseRect)) {
        this.audio.play('ui_close');
        this.ui.showShelterPanel = false;
        return;
      }
      // 建造 / 升级按钮
      if (this.panelButtons) {
        for (const b of this.panelButtons) {
          if (this.inRect(pos, b)) {
            if (b.id === '__refuel') this.refuelAtPump();
            else this.tryBuildModule(b.id);
            return;
          }
        }
      }
      // 点击面板外关闭
      const p = this.panelRect;
      if (p && (pos.x < p.x || pos.x > p.x + p.w || pos.y < p.y || pos.y > p.y + p.h)) {
        this.audio.play('ui_close');
        this.ui.showShelterPanel = false;
      }
      return;
    }

    // 设置入口 / 车库入口（仅在没有任何弹窗时响应，避免叠出看不见的面板）
    if (this.inRect(pos, this.layout.settingsChip)) {
      this.audio.play('ui_open');
      this.ui.showSettings = true;
      this._setDrag = null;
      return;
    }
    if (this.inRect(pos, this.layout.garageChip)) {
      this.audio.play('ui_open');
      this.ui.showGarage = true;
      return;
    }
    // 「换车」入口：10 款挖掘机任选
    if (this.inRect(pos, this.layout.modelChip)) {
      this.audio.play('ui_open');
      this.ui.showModelPanel = true;
      this._modelDrag = null;
      this._modelSpin = 0;
      return;
    }

    // 点车况面板 = 打开车库改装（喇叭按钮在面板内）
    const vp = this.layout.vehicle;
    if (this.state === GameState.PLAYING && vp &&
      pos.x >= vp.x && pos.x <= vp.x + vp.w && pos.y >= vp.y && pos.y <= vp.y + vp.h) {
      this.audio.play('ui_open');
      this.ui.showGarage = true;
      return;
    }

    // 「沙盘」按钮 / 点击小地图：打开全岛规划沙盘
    if (this.inRect(pos, this.layout.mapChip) || this.inRect(pos, this.layout.miniRect)) {
      this.openIslandMap();
      return;
    }
    // 顶部「基地」按钮
    if (this.inRect(pos, this.layout.baseChip)) {
      this.audio.play('ui_open');
      this.ui.showShelterPanel = true;
      return;
    }
    // 「重开」按钮
    if (this.inRect(pos, this.layout.restartChip)) {
      this.audio.play('ui_open');
      this.ui.confirmRestart = true;
      return;
    }
    // 「开发者」按钮：荒野摆放编辑器
    if (this.inRect(pos, this.layout.devChip)) {
      this.audio.play('ui_open');
      this.toggleDevMode();
      return;
    }
    // 「布局」按钮：营地摆放编辑器（与其它 HUD 按钮一样走点击通道，
    // 不再依赖逐帧轮询 pointer.down，低帧率下轻点也不会失效）
    if (this.inRect(pos, this.layout.editChip)) {
      this.audio.play('ui_open');
      this.toggleCampEditor();
      return;
    }

    // 空白处点击：移动到这个位置（摇杆 / WASD 会随时打断）
    this.handleClickMove(pos);
  },
  // ========================================================
  // 点击移动：把点击位置换算成世界坐标，交给挖掘机当作目标点
  // HUD / 摇杆 / 按钮区域不触发，避免误触
  // ========================================================
  handleClickMove(pos) {
    if (this.state !== GameState.PLAYING) return;
    if (this.editMode || this.devMode) return;
    const ex = this.world.excavator;
    if (!ex) return;
    if (ex.fuel <= 0.01) {
      // 断油不再凭空发油：车已经向营地呼救，等幸存者送油过来
      this.toast('⛽ 挖掘机断油停摆，请等待营地救援', 2.4);
      return;
    }
    const L = this.layout, W = L.W, H = L.H;
    // HUD 上的所有卡片 / 按钮 / 小地图 / 载重条都不触发点地移动
    if (this.isHudUiPoint(pos.x, pos.y)) return;
    // 固定摇杆本体
    const j = this.input.joystick;
    if (j && Math.hypot(pos.x - j.cx, pos.y - j.cy) < j.radius + 14) return;
    // 底部键位提示
    if (pos.y > H - 34) return;

    const w = this.renderer.screenToWorld(pos.x, pos.y);
    // 目标点收进地图内
    const half = CONFIG.WORLD_WIDTH / 2 - 2;
    w.x = Math.max(-half, Math.min(half, w.x));
    w.y = Math.max(-half, Math.min(half, w.y));
    // 海岛：点海面也只会走到岸边，不会开进海里
    if (this.world.seaClamp) {
      const land = this.world.seaClamp(w.x, w.y);
      w.x = land.x;
      w.y = land.y;
    }
    ex.moveTarget = { x: w.x, y: w.y };
    ex.moveTimer = 10;
  },
  // ========================================================
  handleActions() {
    const ex = this.world.excavator;
    if (!ex) return;

    if (this.actions.missile) {
      this.actions.missile = false;
      if (this.actionTimers.missile <= 0) {
        if (ex.launchMissile(this.world)) {
          this.actionTimers.missile = this.actionCooldowns.missile;
          this.audio.play('missile_launch');
          this.toast('🚀 导弹连射 ×4', 1.2);
        } else if (ex.missileCooldown <= 0) this.toast('没有可锁定的目标', 1.2);
      }
    }

    if (this.actions.dig && this.actionTimers.dig <= 0 && ex.tryDig()) {
      this.actionTimers.dig = this.actionCooldowns.dig;
    }
    if (this.actions.attack && this.actionTimers.attack <= 0 && ex.tryAttack()) {
      this.actionTimers.attack = this.actionCooldowns.attack;
      this.audio.play('swing');
    }

    // 交互
    if (this.actions.interact && this.actionTimers.interact <= 0) {
      this.actionTimers.interact = this.actionCooldowns.interact;
      this.handleInteract();
    }

    // 基地
    if (this.actions.shelter && this.actionTimers.shelter <= 0) {
      this.actionTimers.shelter = this.actionCooldowns.shelter;
      this.audio.play(this.ui.showShelterPanel ? 'ui_close' : 'ui_open');
      this.ui.showShelterPanel = !this.ui.showShelterPanel;
    }

    // 自动拾取
    const picked = this.world.pickupNearbyResources(ex, 1.6);
    if (picked.length > 0) {
      this.audio.play('pickup');
      const total = picked.reduce((s, p) => s + p.amount, 0);
      if (total > 0) this.floatText(ex.x, ex.y, '+' + total + ' 物资');
    }
  },
  handleToolImpact(res) {
    if (res.kind === 'dig') {
      this.audio.play('dig');
      this.burst(res.x, res.y, '#C9A172', 10, 2.2);
      switch (res.action) {
        case 'demolish': {
          this.audio.play('metal_break');
          this.toast('💥 建筑拆除，获得材料', 1.6);
          this.shake = Math.max(this.shake, 11);
          this.blastFlash = Math.max(this.blastFlash, 0.4);
          const t = res.target;
          if (t) {
            this.burst(t.x, t.y, '#C9A172', 22, 2.8, 0.7);
            this.burst(t.x, t.y, '#8C7A66', 14, 1.8, 0.25);
          }
          break;
        }
        case 'dig_up_resource':
          this.audio.play('dig_found');
          this.toast('✨ 挖到埋藏物资！', 1.6);
          this.floatText(res.x, res.y, '发现物资', '#FFE27A');
          this.addQuestProgress('dig', 1);
          break;
        case 'lucky_dig':
          this.audio.play('dig_found');
          this.toast('🎁 运气不错，挖到 ' + res.resourceType, 1.6);
          this.addQuestProgress('dig', 1);
          break;
        case 'hitting_building': {
          // 铲斗砸墙：金属闷响 + 碎屑 + 轻微震屏，让每一击都有实感
          this.audio.play('metal');
          this.shake = Math.max(this.shake, 3.5);
          const t = res.target;
          if (t) this.burst(t.x, t.y, '#C9A172', 10, 2.0, 0.7);
          break;
        }
        case 'hitting_prop':
          this.audio.play('metal');
          if (res.target) this.burst(res.target.x, res.target.y, '#C9A172', 6, 1.6, 0.5);
          break;
        case 'prop_destroyed':
          this.shake = Math.max(this.shake, 4);
          break;
      }
      if (this.world.excavator.fuel < 2) this.toast('⛽ 燃料不足，回基地补给', 2);
      return;
    }
    if (res.hitCount || res.propHits) {
      this.audio.play('hit');
      this.shake = Math.max(this.shake, 6);
      if (res.hitCount) {
        const ex = this.world.excavator;
        this.bloodSpray(res.x, res.y, ex ? ex.rotation : null, 1);
      } else {
        this.burst(res.x, res.y, '#C9A172', 10, 2.4, 0.5);
      }
    }
    if (res.killed.length) {
      this.audio.play('kill');
      this.kills += res.killed.length;
      this.toast('🗡️ 击杀 ' + res.killed.length + ' 只丧尸', 1.5);
      this.floatText(res.x, res.y, '+' + res.killed.length + ' 击杀', '#FF9B7A');
      for (const z of res.killed) this.bloodSpray(z.x, z.y, null, 1.1);
      this.addQuestProgress('kill', res.killed.length);
    }
  },
  // ========================================================
  // 键盘快捷键（桌面端）
  // ========================================================
  handleKeyboard() {
    if (!this._kbHeld) this._kbHeld = {};
    const k = this.input.keys;
    const map = { Space: 'dig', KeyJ: 'attack', KeyE: 'interact', KeyB: 'shelter' };
    for (const code in map) {
      const id = map[code];
      const down = !!k[code];
      if (down && !this._kbHeld[id]) {
        this.actions[id] = true;
        this._kbHeld[id] = true;
      } else if (!down && this._kbHeld[id]) {
        this.actions[id] = false;
        this._kbHeld[id] = false;
      }
    }
  },
  // ========================================================
  // 设置面板：音乐 / 音效两个音量滑块（按住拖动，松手保持）
  // ========================================================
  // 按滑条 id 写入音量（拖动与点击共用）
  applyVolumeTrack(id, v) {
    if (id === 'music') this.audio.setMusicVolume(v);
    else if (id === 'engine') this.audio.setEngineVolume(v);
    else this.audio.setSfxVolume(v);
  },
  updateSettingsDrag() {
    const pt = this.input.pointer;
    if (!this.ui.showSettings || !pt.down) { this._setDrag = null; return; }
    if (!this._setDrag) {
      for (const tr of this.settingsTracks || []) {
        if (this.inRect(pt, tr)) { this._setDrag = tr.id; break; }
      }
      if (!this._setDrag) return;
      this.audio.unlock();
      if (this.audio.muted) {
        this.audio.setMuted(false);
        this.toast('🔊 声音已开启', 1.4);
      }
    }
    const tr = (this.settingsTracks || []).find(t => t.id === this._setDrag);
    if (!tr) { this._setDrag = null; return; }
    const x0 = tr.x + 8, x1 = tr.x + tr.w - 8;
    const v = Math.max(0, Math.min(1, (pt.x - x0) / Math.max(1, x1 - x0)));
    this.applyVolumeTrack(tr.id, v);
  },
  // 换车面板：预览区左右拖动 = 旋转整车视角（带惯性），不影响车辆行驶
  updateModelPreviewDrag(dt) {
    if (!this.ui.showModelPanel) {
      this._modelDrag = null;
      this._modelSpin = 0;
      return;
    }
    const pt = this.input.pointer;
    const rect = this.modelPreviewRect;
    if (!pt || !rect) { this._modelDrag = null; return; }
    if (this.modelPreviewAngle == null) this.modelPreviewAngle = -Math.PI / 9;
    if (pt.down && this.inRect(pt, rect)) {
      if (!this._modelDrag) this._modelDrag = { x: pt.x };
      const dx = pt.x - this._modelDrag.x;
      this._modelDrag.x = pt.x;
      if (Math.abs(dx) > 0.01) {
        const d = dx * 0.013;
        this.modelPreviewAngle += d;
        this._modelSpin = d / Math.max(dt, 0.008) * 0.5;
      }
    } else {
      if (this._modelDrag) this._modelDrag = null;
      if (Math.abs(this._modelSpin) > 0.0005) {
        this.modelPreviewAngle += this._modelSpin * dt;
        this._modelSpin *= Math.pow(0.015, dt);
        if (Math.abs(this._modelSpin) < 0.0005) this._modelSpin = 0;
      } else if (this._modelSpin) {
        this._modelSpin = 0;
      }
    }
  },
  // ========================================================
  // 营地布局编辑器
  //  - 入口：小地图下方「布局」按钮 / 桌面端 L 键
  //  - 拖动建筑到位 → 保存布局（写进 Storage，下次进游戏自动套用）
  //  - 编辑时冻结玩法、固定白天光照、镜头对准营地
  // ========================================================
  pollPointer() {
    const pt = this.input.pointer;
    if (pt.down && !this._ptDown) {
      this._ptDown = true;
      this.onPointerDown(pt);
    } else if (!pt.down && this._ptDown) {
      this._ptDown = false;
      this._editDrag = null;
      // 朝向箭头：只点不拖 → 转 90°；拖过 → 按拖动方向吸附
      if (this._faceDrag) {
        const f = this._faceDrag;
        if (!f.moved) {
          if (f.kind === 'camp') {
            this.world.rotateStructure(f.s, (this.campRotDeg || 90) * Math.PI / 180);
          } else f.s.rotation = normAngle((f.s.rotation || 0) + Math.PI / 2);
          if (this.devMode) this.devDirty = true;
        }
        this._faceDrag = null;
      }
      if (this.devMode) {
        // 拖动结束：保存并记录一次可撤销的改动
        if (this.devDirty) {
          this.saveDevLayout();
          this.devCommitHistory();
          this.devDirty = false;
        }
        this.devDrag = null;
        this.devPan = null;
        this.devRotDrag = false;
      }
    } else if (pt.down && (this._editDrag || this.devDrag || this.devPan || this.devRotDrag || this._faceDrag)) {
      this.onPointerDrag(pt);
    }
  },
  onPointerDown(pt) {
    if (this.devMode) { this.onDevPointerDown(pt); return; }
    // 非编辑模式：进入编辑器由 onTap 统一处理（避免逐帧轮询漏掉轻点，也避免与点击回调重复触发）
    if (!this.editMode) return;
    for (const b of this.editorButtons()) {
      if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) {
        this.onEditorButton(b.id);
        return;
      }
    }
    // 旋转步进 chips：15/30/45/60/90°（选中建筑时立即按该角度转一步）
    for (const b of this.campAngleButtons()) {
      if (pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h) {
        this.campRotDeg = b.deg;
        if (this.editSel) this.rotateSelected();
        else { this._editMsg = '先在下方选中一栋建筑'; this._editMsgT = 1.5; }
        return;
      }
    }
    // 建筑选择栏：点一下选中，再点地面就能放过去
    for (const c of this.editorCards()) {
      if (pt.x >= c.x && pt.x <= c.x + c.w && pt.y >= c.y && pt.y <= c.y + c.h) {
        this.editSel = (this.editSel === c.id) ? null : c.id;
        this._editMsg = '';
        return;
      }
    }
    // 朝向箭头手柄：点箭头转 90°，按住箭头还能拖着调向
    if (this.editSel) {
      const selS = this.campStructureById(this.editSel);
      if (selS) {
        const h = this.facingHandle(selS, 'camp');
        if (this.hitFacing(h, pt)) {
          this._editDrag = null;
          this._faceDrag = { s: selS, kind: 'camp', moved: false, sx: pt.x, sy: pt.y };
          this._editMsg = '';
          return;
        }
      }
    }
    const s = this.structureAt(pt.x, pt.y);
    if (s) {
      this.editSel = s.id;
      const uv = this.pointerUV(pt.x, pt.y);
      this._editDrag = { s: s, du: s.u - uv.u, dv: s.v - uv.v };
      this._editMsg = '';
      return;
    }
    // 点空地：把选中的建筑挪到手指位置
    if (this.editSel) this.placeSelected(pt);
  }
    });
  }
};
