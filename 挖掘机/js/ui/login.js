// ============================================================
// 登录界面 / 开始界面 / 账号管理
// ------------------------------------------------------------
// 流程：登录界面 →（账号功能按钮：账号管理 / 新建账号）→ 开始界面 → 游戏
// 账号数据保存在本机；游戏存档按账号独立；
// 开发者模式数据（荒野摆放 / 营地布局）所有账号共用同一份。
// ============================================================
const { UI } = require('./uiTheme.js');
const { CONFIG, GameState } = require('../engine/config.js');
const { World } = require('../game/world.js');
const Accounts = require('../engine/accounts.js');

const C = {
  cream: '#F6EBD4',
  cream2: '#EFE2C6',
  cream3: '#FFFAEF',
  brown: '#3B2A1C',
  brown2: '#5A4023',
  gold: '#E8B23C',
  goldDark: '#B8871E',
  ink: '#3A2A1C',
  sub: '#6A5232',
  red: '#B0402E',
  green: '#4E8E4A'
};

function pad2(n) { return (n < 10 ? '0' : '') + n; }

function fmtTime(ts) {
  if (!ts) return '尚未登录';
  const d = new Date(ts);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
    ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function fmtDuration(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  return pad2(Math.floor(s / 60)) + ':' + pad2(s % 60);
}

// 账号列表用的短时间：只保留月-日 时:分，给底部信息行留足可读宽度
function fmtShortTime(ts) {
  if (!ts) return '尚未登录';
  const d = new Date(ts);
  return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' +
    pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

const KB_ROWS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm']
];

class LoginFlow {
  // ========================================================
  // 初始化
  // ========================================================
  initLoginFlow() {
    this.screen = 'login';
    this.loginT = 0;
    this.loginPress = null;
    this.loginHits = [];
    this.login = {
      name: '',
      pass: '',
      remember: false,
      selId: null,
      mode: 'login',          // login | accounts | create | confirmDelete
      focus: null,            // name | pass | createName | createPass | createPass2
      error: '',
      errorOk: false,
      acctMsg: '',
      draft: { name: '', pass: '', pass2: '' },
      pendingDelete: null,
      list: []
    };
    this.refreshAccounts();
    const lastId = Accounts.getLastAccountId();
    const acc = lastId ? Accounts.getAccount(lastId) : null;
    if (acc) {
      this.login.name = acc.name;
      this.login.selId = acc.id;
      if (acc.remember) {
        this.login.pass = Accounts.decodePass(acc.savedPass);
        this.login.remember = true;
      }
    }
    this.bindLoginKeyboard();
  }

  bindLoginKeyboard() {
    if (this._loginKbBound || typeof window === 'undefined' || !window.addEventListener) return;
    this._loginKbBound = true;
    window.addEventListener('keydown', (e) => {
      if (this.screen === 'game' || !this.login) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const focus = this.login.focus;
      if (focus) {
        if (e.key === 'Backspace') { this.loginKeyBack(); e.preventDefault(); return; }
        if (e.key === 'Enter') {
          if (focus === 'name') this.login.focus = 'pass';
          else if (focus === 'pass') { this.login.focus = null; this.doLogin(); }
          else this.login.focus = null;
          e.preventDefault(); return;
        }
        if (e.key === 'Tab') { this.loginCycleField(); e.preventDefault(); return; }
        if (e.key.length === 1) { this.loginKeyInsert(e.key); e.preventDefault(); }
        return;
      }
      if (e.key === 'Enter' && this.screen === 'login' && this.login.mode === 'login') this.doLogin();
    });
    // 中文输入法：keydown 拿到的是 Process，提交结果在 compositionend
    window.addEventListener('compositionend', (e) => {
      if (this.screen === 'game' || !this.login || !this.login.focus) return;
      if (e.data) this.loginKeyInsert(e.data);
    });
  }

  refreshAccounts() {
    this.login.list = Accounts.listAccounts();
  }

  // ========================================================
  // 每帧更新 / 绘制入口
  // ========================================================
  updateLoginFlow(dt) {
    this.loginT += dt;
    const L = this.login;
    if (!L) return;
    if (this.loginPress) {
      this.loginPress.t -= dt;
      if (this.loginPress.t <= 0) this.loginPress = null;
    }
    if (L.error && L.errorT > 0) {
      L.errorT -= dt;
      if (L.errorT <= 0 && !L.errorOk) L.error = '';
    }
  }

  drawLoginFlow() {
    if (!this.login) this.initLoginFlow();
    this.loginHits = [];
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.save();
    if (this.screen === 'start') this.drawStartScreen();
    else this.drawLoginScreen();
    if (this.login.mode === 'accounts') this.drawAccountsPanel();
    if (this.login.mode === 'create') this.drawCreatePanel();
    if (this.login.mode === 'confirmDelete') this.drawDeleteConfirm();
    // 桌面端直接用物理键盘输入，不再弹出会遮住表单的屏幕键盘；手机/触屏才显示
    if (this.login.focus && (UI.isPhone() || this.isTouch)) this.drawKeyboard();
    ctx.restore();
  }

  // ========================================================
  // 点击处理
  // ========================================================
  handleLoginTap(pos) {
    const L = this.login;
    if (!L) return;
    // 屏幕键盘打开时：只响应键盘；点键盘上方输入框可切换焦点
    if (L.focus) {
      const hit = this.findHit(pos);
      if (hit && hit.id.indexOf('kb:') === 0) { this.onKeyboardHit(hit.id); return; }
      if (this.pointInRect(pos, this.loginKbRect)) return;
      L.focus = null;
      if (hit) this.onLoginHit(hit.id);
      return;
    }
    const hit = this.findHit(pos);
    if (hit) { this.onLoginHit(hit.id); return; }
    // 点空白处：只有点在面板外才关闭
    if (L.mode === 'accounts') {
      if (!this.pointInRect(pos, this.loginPanelRect)) { L.mode = 'login'; L.acctMsg = ''; }
    } else if (L.mode === 'create') {
      if (!this.pointInRect(pos, this.loginCreateRect)) { L.mode = 'login'; L.acctMsg = ''; }
    } else if (L.mode === 'confirmDelete') {
      if (!this.pointInRect(pos, this.loginConfirmRect)) { L.mode = 'accounts'; L.pendingDelete = null; }
    }
  }

  pointInRect(pos, r) {
    return !!r && pos.x >= r.x && pos.x <= r.x + r.w && pos.y >= r.y && pos.y <= r.y + r.h;
  }

  findHit(pos) {
    for (let i = this.loginHits.length - 1; i >= 0; i--) {
      const h = this.loginHits[i];
      if (pos.x >= h.x && pos.x <= h.x + h.w && pos.y >= h.y && pos.y <= h.y + h.h) return h;
    }
    return null;
  }

  onLoginHit(id) {
    const L = this.login;
    this.loginPress = { id, t: 0.16 };
    if (id.indexOf('kb:') === 0) { this.onKeyboardHit(id); return; }
    this.audio.play('tap');

    if (this.screen === 'start') {
      if (id === 'startBtn') this.enterGame();
      else if (id === 'switchBtn') this.logoutToLogin();
      else if (id === 'logoutBtn') this.logoutToLogin();
      return;
    }

    if (id === 'acctField') { L.focus = 'name'; L.error = ''; return; }
    if (id === 'passField') { L.focus = 'pass'; L.error = ''; return; }
    if (id === 'remember') { L.remember = !L.remember; return; }
    if (id === 'loginBtn') { this.doLogin(); return; }
    if (id === 'newBtn') { this.openCreate(); return; }
    if (id === 'acctBtn') { this.openAccounts(); return; }
    if (id === 'accClose') { L.mode = 'login'; L.acctMsg = ''; this.audio.play('ui_close'); return; }
    if (id === 'accNew') { this.openCreate(); return; }
    if (id.indexOf('accUse:') === 0) { this.useAccount(id.slice(7)); return; }
    if (id.indexOf('accDel:') === 0) { this.requestDelete(id.slice(7)); return; }
    if (id === 'createOk') { this.doCreate(); return; }
    if (id === 'createCancel' || id === 'createClose') {
      L.mode = 'login'; L.focus = null; this.audio.play('ui_close'); return;
    }
    if (id === 'cName') { L.focus = 'createName'; return; }
    if (id === 'cPass') { L.focus = 'createPass'; return; }
    if (id === 'cPass2') { L.focus = 'createPass2'; return; }
    if (id === 'delYes') { this.doDelete(); return; }
    if (id === 'delNo') { L.mode = 'accounts'; L.pendingDelete = null; return; }
  }

  onKeyboardHit(id) {
    if (id === 'kb:done') { this.login.focus = null; return; }
    if (id === 'kb:cancel') { this.login.focus = null; return; }
    if (id === 'kb:back') { this.loginKeyBack(); return; }
    if (id.indexOf('kb:c:') === 0) { this.loginKeyInsert(id.slice(5)); return; }
  }

  pressed(id) {
    const p = this.loginPress;
    return !!(p && p.id === id && p.t > 0);
  }

  // ========================================================
  // 登录 / 账号逻辑
  // ========================================================
  setError(msg, ok) {
    this.login.error = msg || '';
    this.login.errorOk = !!ok;
    this.login.errorT = ok ? 6 : 3;
  }

  doLogin() {
    const L = this.login;
    const name = (L.name || '').trim();
    if (!name) { this.setError('请输入账号名，或点「新建账号」创建'); return; }
    const acc = Accounts.findByName(name);
    if (!acc) { this.setError('账号不存在，请先新建账号'); return; }
    if (!Accounts.verifyPassword(acc.id, L.pass)) { this.setError('密码错误，请重新输入'); return; }
    Accounts.setRemember(acc.id, L.remember, L.remember ? L.pass : '');
    this.refreshAccounts();
    this.startAccount(acc);
  }

  openAccounts() {
    this.login.mode = 'accounts';
    this.login.focus = null;
    this.login.acctMsg = '';
    this.refreshAccounts();
    this.audio.play('ui_open');
  }

  openCreate() {
    const L = this.login;
    L.mode = 'create';
    L.draft.name = (L.name || '').trim();
    L.draft.pass = '';
    L.draft.pass2 = '';
    L.focus = 'createName';
    L.error = '';
    this.audio.play('ui_open');
  }

  useAccount(id) {
    const acc = Accounts.getAccount(id);
    if (!acc) return;
    const L = this.login;
    L.name = acc.name;
    L.selId = acc.id;
    L.pass = acc.remember ? Accounts.decodePass(acc.savedPass) : '';
    L.remember = !!acc.remember;
    L.mode = 'login';
    L.focus = null;
    L.error = '';
    this.refreshAccounts();
  }

  requestDelete(id) {
    const acc = Accounts.getAccount(id);
    if (!acc) return;
    this.login.pendingDelete = acc;
    this.login.mode = 'confirmDelete';
    this.login.focus = null;
  }

  doDelete() {
    const acc = this.login.pendingDelete;
    if (!acc) return;
    Accounts.deleteAccount(acc.id);
    const L = this.login;
    if (L.selId === acc.id) { L.selId = null; L.name = ''; L.pass = ''; L.remember = false; }
    L.pendingDelete = null;
    L.mode = 'accounts';
    L.acctMsg = '已删除账号「' + acc.name + '」及其存档';
    this.refreshAccounts();
    this.audio.play('ui_close');
  }

  doCreate() {
    const L = this.login;
    const d = L.draft;
    const errName = Accounts.validateName(d.name);
    if (errName) { this.setError(errName); return; }
    const errPass = Accounts.validatePassword(d.pass);
    if (errPass) { this.setError(errPass); return; }
    if (d.pass !== d.pass2) { this.setError('两次输入的密码不一致'); return; }
    const res = Accounts.createAccount(d.name, d.pass);
    if (!res.ok) { this.setError(res.error || '创建失败'); return; }
    Accounts.setRemember(res.account.id, true, d.pass);
    L.name = res.account.name;
    L.pass = d.pass;
    L.remember = true;
    L.selId = res.account.id;
    L.mode = 'login';
    L.focus = null;
    this.refreshAccounts();
    this.setError('账号已创建，点击「登录」进入末日', true);
    this.audio.play('quest');
  }

  // 屏幕键盘 / 物理键盘共用的输入缓冲
  bufferOf(focus) {
    const L = this.login;
    if (focus === 'name') return { get: L.name, set: v => { L.name = v; }, max: Accounts.NAME_MAX };
    if (focus === 'pass') return { get: L.pass, set: v => { L.pass = v; }, max: 16 };
    if (focus === 'createName') return { get: L.draft.name, set: v => { L.draft.name = v; }, max: Accounts.NAME_MAX };
    if (focus === 'createPass') return { get: L.draft.pass, set: v => { L.draft.pass = v; }, max: 16 };
    if (focus === 'createPass2') return { get: L.draft.pass2, set: v => { L.draft.pass2 = v; }, max: 16 };
    return null;
  }

  loginKeyInsert(ch) {
    const focus = this.login.focus;
    if (!focus || !ch) return;
    const buf = this.bufferOf(focus);
    if (!buf) return;
    let add = '';
    for (let i = 0; i < ch.length; i++) {
      const c = ch.charAt(i);
      if (c === ' ') continue;
      if (focus === 'name' || focus === 'createName') {
        if (!/[0-9A-Za-z_\u4e00-\u9fa5]/.test(c)) continue;
      }
      add += c;
    }
    if (!add) return;
    const cur = buf.get;
    if (cur.length >= buf.max) return;
    buf.set((cur + add).slice(0, buf.max));
    this.login.error = '';
    this.audio.play('tap');
  }

  loginKeyBack() {
    const buf = this.bufferOf(this.login.focus);
    if (!buf) return;
    const cur = buf.get;
    if (!cur) return;
    buf.set(cur.slice(0, -1));
    this.login.error = '';
  }

  loginCycleField() {
    const L = this.login;
    const order = L.mode === 'create'
      ? ['createName', 'createPass', 'createPass2']
      : ['name', 'pass'];
    let i = order.indexOf(L.focus);
    i = (i + 1) % order.length;
    L.focus = order[i];
  }

  // ========================================================
  // 进入账号 / 游戏 / 登出
  // ========================================================
  startAccount(acc) {
    if (this.screen === 'game') this.saveGame();
    this.account = acc;
    this.saveKey = Accounts.saveKeyFor(acc.id);
    Accounts.setLastAccountId(acc.id);
    Accounts.touchAccount(acc.id);
    // touchAccount 只在 Storage 里更新登录时间，界面要用刷新后的对象
    this.account = Accounts.getAccount(acc.id) || acc;
    // 旧版全局存档迁移给第一个登录的账号
    if (!this.opts.noSave) Accounts.migrateLegacySave(acc.id);

    // 先取该账号存档里的世界种子，init 才能生成同一张地图
    this._bootSave = this.opts.noSave ? null : this.readSaveData();

    // 重建世界，避免上一个账号的实体残留
    this.world = new World();
    this.resetAccountRuntime();
    this.init();
    if (this.opts.noSave) this.clearSave();
    else this.loadGame();
    if (this._fuelRescue) {
      this._fuelRescue = false;
      this.toast('⛽ 燃油耗尽，已发放应急燃油 10', 3.2);
    }

    this.screen = 'start';
    this.state = GameState.PLAYING;
    this.login.mode = 'login';
    this.login.focus = null;
    this.login.error = '';
    this.refreshAccounts();
    this.audio.play('ui_open');
  }

  resetAccountRuntime() {
    CONFIG.EXCAVATOR.CARRY_CAPACITY = 300;
    this.ui = { showShelterPanel: false, showGarage: false, showModelPanel: false, confirmRestart: false, showSettings: false };
    this.devMode = false;
    this.editMode = false;
    if (this.input) this.input.editMode = false;
    this.devSelected = null;
    this.editSel = null;
    this.devPalette = null;
    this._editDrag = null;
    this._faceDrag = null;
    this.renderer.camZoom = 0.65;
    this._lastWxTarget = null;
    this.saveTimer = 0;
  }

  enterGame() {
    this.screen = 'game';
    this.login.mode = 'login';
    this.login.focus = null;
    this.audio.unlock();
    this.audio.play('ui_open');
    this.toast('🎮 进入末日沙漠 · 第 ' + this.world.shelter.day + ' 天', 2.6);
  }

  logoutToLogin() {
    if (this.screen === 'game') this.saveGame();
    this.screen = 'login';
    this.account = null;
    this.saveKey = 'moyu_excavator_save_v1';
    this.devMode = false;
    this.editMode = false;
    if (this.input) this.input.editMode = false;
    this.ui = { showShelterPanel: false, showGarage: false, showModelPanel: false, confirmRestart: false, showSettings: false };
    this.login.mode = 'login';
    this.login.focus = null;
    this.login.error = '';
    this.login.pass = '';
    this.login.remember = false;
    const lastId = Accounts.getLastAccountId();
    const acc = lastId ? Accounts.getAccount(lastId) : null;
    if (acc) {
      this.login.name = acc.name;
      this.login.selId = acc.id;
      if (acc.remember) {
        this.login.pass = Accounts.decodePass(acc.savedPass);
        this.login.remember = true;
      }
    }
    this.refreshAccounts();
    this.audio.play('ui_close');
  }

  // ========================================================
  // 通用绘制：背景 / 面板 / 按钮 / 输入框
  // ========================================================
  drawLoginBackdrop(ctx, W, H) {
    const t = this.loginT || 0;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0D0B14');
    sky.addColorStop(0.22, '#221726');
    sky.addColorStop(0.4, '#4A2830');
    sky.addColorStop(0.55, '#8E4B2E');
    sky.addColorStop(0.68, '#B96A36');
    sky.addColorStop(0.8, '#5E331F');
    sky.addColorStop(1, '#150D08');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // 落日（半沉在地平线上，露出暖色光晕）
    const sunX = 152, sunY = 346, sunR = 54;
    const glow = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 250);
    glow.addColorStop(0, 'rgba(255,226,170,0.92)');
    glow.addColorStop(0.25, 'rgba(255,164,92,0.4)');
    glow.addColorStop(1, 'rgba(255,120,60,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,220,166,0.92)';
    ctx.fill();

    // 高空薄云
    for (let i = 0; i < 3; i++) {
      const y = 118 + i * 72;
      const g = ctx.createLinearGradient(0, y - 12, 0, y + 12);
      g.addColorStop(0, 'rgba(255,190,140,0)');
      g.addColorStop(0.5, 'rgba(255,190,140,0.16)');
      g.addColorStop(1, 'rgba(255,190,140,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y - 12, W, 24);
    }

    // 沙丘（底部）
    this.drawDune(ctx, W, H, H * 0.80, H * 0.075, 0.0034, 'rgba(58,31,21,0.96)', 0.8);
    this.drawDune(ctx, W, H, H * 0.865, H * 0.10, 0.0026, 'rgba(38,20,14,1)', 2.4);
    this.drawDune(ctx, W, H, H * 0.94, H * 0.12, 0.0018, 'rgba(22,12,8,1)', 4.1);

    // 挖掘机剪影
    this.drawExcavatorSilhouette(ctx, 148, 1238, 1.0);

    // 浮尘
    for (let i = 0; i < 26; i++) {
      const sp = 0.25 + (i % 5) * 0.06;
      const x = ((i * 137 + t * 26 * sp) % (W + 60)) - 30;
      const y = H * 0.42 + Math.sin(t * 0.7 + i * 1.7) * 26 + (i % 7) * 42;
      const a = 0.05 + (i % 4) * 0.025;
      ctx.beginPath();
      ctx.arc(x, y, 1.2 + (i % 3) * 0.7, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,214,150,' + a + ')';
      ctx.fill();
    }

    // 四角压暗
    const vg = ctx.createRadialGradient(W / 2, H * 0.46, H * 0.2, W / 2, H * 0.5, H * 0.86);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }

  drawDune(ctx, W, H, baseY, amp, freq, color, phase) {
    ctx.beginPath();
    ctx.moveTo(-4, H);
    ctx.lineTo(-4, baseY);
    for (let x = -4; x <= W + 4; x += 12) {
      const y = baseY - Math.sin(x * freq + phase) * amp - Math.sin(x * freq * 2.7 + phase) * amp * 0.22;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W + 4, H);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  drawExcavatorSilhouette(ctx, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(14,9,6,0.96)';
    // 履带
    ctx.beginPath();
    ctx.ellipse(0, 0, 74, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    // 车体
    this.roundRectPath(ctx, -54, -64, 116, 48, 10);
    ctx.fill();
    // 驾驶室
    this.roundRectPath(ctx, -30, -104, 62, 46, 8);
    ctx.fill();
    // 大臂
    ctx.lineWidth = 15;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(14,9,6,0.96)';
    ctx.beginPath();
    ctx.moveTo(34, -86);
    ctx.lineTo(104, -128);
    ctx.lineTo(150, -74);
    ctx.stroke();
    // 铲斗
    ctx.beginPath();
    ctx.moveTo(140, -74);
    ctx.lineTo(168, -62);
    ctx.lineTo(152, -34);
    ctx.lineTo(130, -50);
    ctx.closePath();
    ctx.fill();
    // 轮廓亮边
    ctx.strokeStyle = 'rgba(232,150,86,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(34, -94);
    ctx.lineTo(104, -136);
    ctx.lineTo(150, -82);
    ctx.stroke();
    ctx.restore();
  }

  roundRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  drawPanel(px, py, pw, ph, title, sub) {
    const r = this.renderer, ctx = this.ctx;
    const phone = UI.isPhone();
    const headH = phone ? 124 : 104;
    r.roundRect(px + 4, py + 6, pw, ph, 26, 'rgba(8,5,3,0.28)');
    r.roundRect(px, py, pw, ph, 26, C.cream, '#B99A6C', 2.6);
    r.roundRect(px, py, pw, headH, 26, C.brown);
    ctx.fillStyle = C.brown;
    ctx.fillRect(px, py + headH - 28, pw, 28);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(phone ? 26 : 30, true);
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText(title, px + 32, py + (phone ? 46 : 44));
    if (sub) {
      ctx.font = UI.font(phone ? 14 : 13);
      ctx.fillStyle = '#C7A981';
      ctx.fillText(sub, px + 32, py + (phone ? 90 : 76));
    }
    // 顶部金色细线
    ctx.fillStyle = 'rgba(232,178,60,0.85)';
    ctx.fillRect(px + 26, py + headH - 6, pw - 52, 2);
  }

  drawCloseButton(x, y, size, id) {
    const r = this.renderer, ctx = this.ctx;
    const pressed = this.pressed(id);
    r.roundRect(x, y + (pressed ? 2 : 0), size, size, 12,
      'rgba(255,255,255,0.14)', 'rgba(255,255,255,0.38)', 1.5);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(24, true, 'sans-serif');
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('✕', x + size / 2, y + size / 2 + 1);
    this.loginHits.push({ id, x, y, w: size, h: size });
  }

  drawButton(x, y, w, h, id, label, kind, fontSize) {
    const r = this.renderer, ctx = this.ctx;
    const pressed = this.pressed(id);
    const dy = pressed ? 2 : 0;
    const yy = y + dy;
    let fill, stroke, color, fs = fontSize || 20;
    if (kind === 'primary') {
      const g = ctx.createLinearGradient(0, yy, 0, yy + h);
      g.addColorStop(0, pressed ? '#E7B84E' : '#F6CE6E');
      g.addColorStop(1, pressed ? '#C98A20' : '#DFA02E');
      fill = g; stroke = '#8A6A44'; color = '#33230F';
    } else if (kind === 'danger') {
      fill = pressed ? '#A03626' : '#C34A34'; stroke = '#7E2A1E'; color = '#FFF3EA';
    } else if (kind === 'header') {
      fill = pressed ? 'rgba(232,178,60,0.3)' : 'rgba(232,178,60,0.16)';
      stroke = 'rgba(232,178,60,0.85)'; color = '#F1D79A';
    } else if (kind === 'ghost') {
      fill = pressed ? 'rgba(138,106,68,0.22)' : 'rgba(138,106,68,0.1)';
      stroke = 'rgba(138,106,68,0.55)'; color = C.brown2;
    } else {
      fill = pressed ? '#E4D3B2' : C.cream2;
      stroke = 'rgba(138,106,68,0.6)'; color = '#4A3620';
    }
    r.roundRect(x, yy, w, h, Math.min(20, h / 2), fill, stroke, 2.2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(fs, true, '"PingFang SC", sans-serif');
    ctx.fillStyle = color;
    ctx.fillText(label, x + w / 2, yy + h / 2 + 1);
    this.loginHits.push({ id, x, y, w, h });
  }

  drawInput(x, y, w, h, id, icon, value, placeholder, isPass) {
    const r = this.renderer, ctx = this.ctx;
    const phone = UI.isPhone();
    const focused = this.login.focus === id;
    r.roundRect(x, y, w, h, 16, focused ? C.cream3 : 'rgba(255,255,255,0.84)',
      focused ? C.gold : 'rgba(138,106,68,0.55)', focused ? 2.6 : 1.6);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const iconX = x + (phone ? 24 : 20);
    const textX = x + (phone ? 72 : 58);
    ctx.font = UI.font(phone ? 24 : 20, false, 'sans-serif');
    ctx.fillStyle = '#8A6A44';
    ctx.fillText(icon, iconX, y + h / 2 + 1);

    if (!value) {
      ctx.font = UI.font(phone ? 20 : 17);
      ctx.fillStyle = '#8A7050';
      UI.fit(ctx, placeholder, w - (textX - x) - (phone ? 60 : 52), phone ? 20 : 17);
      ctx.fillText(placeholder, textX, y + h / 2 + 1);
    } else {
      const show = isPass ? new Array(value.length + 1).join('●') : value;
      ctx.fillStyle = C.ink;
      ctx.font = UI.font(phone ? 24 : 21, true);
      UI.fit(ctx, show, w - (textX - x) - (phone ? 60 : 52), phone ? 24 : 21, true);
      ctx.fillText(show, textX, y + h / 2 + 1);
      if (focused) {
        const tw = Math.min(ctx.measureText(show).width, w - (textX - x) - 52);
        if (Math.floor(this.loginT * 2) % 2 === 0) {
          ctx.fillStyle = C.goldDark;
          ctx.fillRect(textX + tw + 2, y + h / 2 - (phone ? 16 : 13), 2.6, phone ? 32 : 26);
        }
      }
    }
    ctx.textAlign = 'right';
    ctx.font = UI.font(phone ? 20 : 16);
    ctx.fillStyle = focused ? C.goldDark : '#8A7050';
    ctx.fillText('✎', x + w - (phone ? 26 : 22), y + h / 2 + 1);
    this.loginHits.push({ id, x, y, w, h });
  }

  drawCheckbox(x, y, size, checked, id) {
    const r = this.renderer, ctx = this.ctx;
    const pressed = this.pressed(id);
    r.roundRect(x, y + (pressed ? 2 : 0), size, size, 13,
      checked ? 'rgba(232,178,60,0.24)' : 'rgba(255,255,255,0.86)',
      checked ? C.gold : 'rgba(138,106,68,0.6)', 2.2);
    if (checked) {
      ctx.strokeStyle = C.goldDark;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x + size * 0.26, y + size * 0.52);
      ctx.lineTo(x + size * 0.44, y + size * 0.7);
      ctx.lineTo(x + size * 0.76, y + size * 0.32);
      ctx.stroke();
    }
    this.loginHits.push({ id, x, y, w: size, h: size });
  }

  // ========================================================
  // 登录界面
  // ========================================================
  drawLoginScreen() {
    const ctx = this.ctx, W = this.layout.W, H = this.layout.H;
    const phone = UI.isPhone();
    this.drawLoginBackdrop(ctx, W, H);

    // 标题
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(62, true);
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('末日挖掘机', W / 2, phone ? 132 : 172);

    ctx.strokeStyle = 'rgba(232,178,60,0.7)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const lineY = phone ? 182 : 226;
    ctx.moveTo(W / 2 - 236, lineY); ctx.lineTo(W / 2 - 118, lineY);
    ctx.moveTo(W / 2 + 118, lineY); ctx.lineTo(W / 2 + 236, lineY);
    ctx.stroke();
    ctx.font = UI.font(phone ? 17 : 16, true);
    ctx.fillStyle = '#E8B23C';
    ctx.fillText('末日生存 · 挖掘远征', W / 2, lineY);
    ctx.font = UI.font(phone ? 14 : 12);
    ctx.fillStyle = 'rgba(232,210,178,0.78)';
    ctx.fillText('本机账号 · 离线存档 · 开发者模式全账号共用', W / 2, phone ? 216 : 258);

    // 手机档：面板加宽加高，输入框 96 高、按钮 104 高
    const px = phone ? 30 : 60;
    const pw = phone ? W - 60 : 600;
    const py = phone ? 250 : 352;
    const ph = phone ? 1040 : 778;
    this.drawPanel(px, py, pw, ph, '幸存者登录', '账号与本机存档绑定，离线可用');

    // 账号功能按钮（登录界面的核心入口）
    const abW = phone ? 132 : 116, abH = phone ? 60 : 52;
    this.drawButton(px + pw - 24 - abW, py + (phone ? 34 : 26), abW, abH, 'acctBtn', '👥 账号', 'header', phone ? 21 : 19);

    // 账号 / 密码（位置都相对面板 py，手机档与桌面档共用一套逻辑）
    const inH = phone ? 96 : 78;
    const label1Y = py + (phone ? 158 : 140);
    const input1Y = label1Y + (phone ? 28 : 16);
    const label2Y = input1Y + inH + (phone ? 44 : 30);
    const input2Y = label2Y + (phone ? 28 : 16);
    const remY = input2Y + inH + (phone ? 34 : 24);
    const remS = phone ? 52 : 44;
    const errY = remY + remS + (phone ? 78 : 46);
    const btnY = errY + (phone ? 52 : 28);
    const btnH = phone ? 104 : 92;
    const newY = btnY + btnH + (phone ? 20 : 24);
    const newH = phone ? 76 : 62;
    const noteY = newY + newH + (phone ? 66 : 54);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(phone ? 18 : 15, true);
    ctx.fillStyle = C.sub;
    ctx.fillText('账号', px + 40, label1Y);
    ctx.fillText('密码', px + 40, label2Y);

    this.drawInput(px + 40, input1Y, pw - 80, inH, 'name', '👤', this.login.name, '输入账号昵称', false);
    this.drawInput(px + 40, input2Y, pw - 80, inH, 'pass', '🔒', this.login.pass, '输入密码（4-16 位）', true);

    // 记住密码：勾选框 + 文字整行都可点，避免只点中一个小方块
    this.drawCheckbox(px + 40, remY, remS, this.login.remember, 'remember');
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(phone ? 18 : 18, true);
    ctx.fillStyle = '#4A3620';
    const remTextX = px + 40 + remS + (phone ? 18 : 14);
    ctx.fillText('记住密码', remTextX, remY + remS / 2);
    const remTextW = ctx.measureText('记住密码').width;
    this.loginHits.push({ id: 'remember', x: px + 40, y: remY, w: remS + (phone ? 18 : 14) + remTextW + 8, h: remS });
    ctx.textAlign = 'right';
    ctx.font = UI.font(phone ? 14 : 13);
    ctx.fillStyle = '#7A5A32';
    ctx.fillText('本机已有 ' + this.login.list.length + ' 个账号', px + pw - 40, remY + remS / 2);

    // 提示 / 报错
    ctx.textAlign = 'center';
    const errText = this.login.error ||
      (this.login.list.length ? '选择账号并输入密码即可继续' : '还没有账号，点下方「新建账号」创建');
    if (this.login.error) {
      ctx.font = UI.font(phone ? 17 : 15, true);
      ctx.fillStyle = this.login.errorOk ? C.green : C.red;
    } else {
      ctx.font = UI.font(phone ? 15 : 13);
      ctx.fillStyle = '#6A5232';
    }
    UI.fit(ctx, errText, pw - 40, phone ? (this.login.error ? 17 : 15) : (this.login.error ? 15 : 13), !!this.login.error);
    ctx.fillText(errText, W / 2, errY);

    this.drawButton(px + 40, btnY, pw - 80, btnH, 'loginBtn', '登  录', 'primary', phone ? 28 : 30);
    this.drawButton(px + 40, newY, pw - 80, newH, 'newBtn', '＋ 新建账号', 'cream', phone ? 23 : 20);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(phone ? 14 : 12);
    ctx.fillStyle = '#6A5232';
    UI.fit(ctx, '🛠 开发者模式数据（荒野摆放 / 营地布局）由全部账号共用', pw - 40, phone ? 14 : 12);
    ctx.fillText('🛠 开发者模式数据（荒野摆放 / 营地布局）由全部账号共用', W / 2, noteY);

    // 底部版本
    ctx.font = UI.font(phone ? 14 : 12);
    ctx.fillStyle = 'rgba(232,210,178,0.5)';
    ctx.fillText('v1.0 · 本机账号数据 · 离线可玩', W / 2, H - 26);
  }

  // ========================================================
  // 开始界面
  // ========================================================
  drawStartScreen() {
    const ctx = this.ctx, W = this.layout.W, H = this.layout.H;
    this.drawLoginBackdrop(ctx, W, H);
    const acc = this.account || {};
    const name = acc.name || '幸存者';
    const shelter = this.world && this.world.shelter;
    const ex = this.world && this.world.excavator;
    const day = shelter ? shelter.day : 1;
    const inv = (shelter && shelter.inventory) || {};

    const phone = UI.isPhone();
    const px = phone ? 30 : 60;
    const pw = phone ? W - 60 : 600;
    const py = phone ? 170 : 260;
    const ph = phone ? 1180 : 900;
    this.drawPanel(px, py, pw, ph, '准备出发', '登录成功，随时可以回到末日沙漠');

    // 头像
    const cx = W / 2, cy = phone ? 372 : 448, R = phone ? 86 : 76;
    const g = ctx.createRadialGradient(cx - 18, cy - 22, 8, cx, cy, R);
    g.addColorStop(0, '#F7D488');
    g.addColorStop(1, '#C98A2A');
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(138,106,68,0.9)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, R - 9, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,248,232,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(phone ? 68 : 64, true);
    ctx.fillStyle = '#4A2E12';
    ctx.fillText(String(name).trim().charAt(0).toUpperCase(), cx, cy + 2);

    // 昵称 / 信息
    const nameY = phone ? 506 : 566;
    ctx.font = UI.font(34, true);
    ctx.fillStyle = C.ink;
    UI.fit(ctx, name, pw - 80, 34, true);
    ctx.fillText(name, cx, nameY);
    ctx.font = UI.font(phone ? 15 : 13);
    ctx.fillStyle = C.sub;
    ctx.fillText('本机账号 · 独立存档 · ' + fmtTime(acc.lastLogin), cx, nameY + (phone ? 44 : 34));

    // 存档概况
    const kx = phone ? 60 : 100, ky = phone ? 590 : 626;
    const kw = phone ? 600 : 520, kh = phone ? 236 : 152;
    this.renderer.roundRect(kx, ky, kw, kh, 18, 'rgba(255,255,255,0.7)', 'rgba(138,106,68,0.4)', 1.6);
    const divX = kx + (phone ? 300 : 232);
    const stripY = ky + kh - (phone ? 48 : 36);
    ctx.strokeStyle = 'rgba(138,106,68,0.3)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(divX, ky + 22);
    ctx.lineTo(divX, stripY - 12);
    ctx.stroke();
    // 资源条横向分隔线：资源信息独占整行，避免挤在右半栏里互相压字
    ctx.beginPath();
    ctx.moveTo(kx + 24, stripY);
    ctx.lineTo(kx + kw - 24, stripY);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = UI.font(34, true);
    ctx.fillStyle = C.goldDark;
    ctx.fillText('第 ' + day + ' 天', kx + 28, ky + (phone ? 64 : 54));
    ctx.font = UI.font(phone ? 15 : 13);
    ctx.fillStyle = C.sub;
    ctx.fillText('沙漠日夜循环中', kx + 30, ky + (phone ? 112 : 86));
    ctx.fillText('🏠 避难所 Lv.' + (shelter ? shelter.level : 1), kx + 30, ky + (phone ? 152 : 110));

    const rx2 = divX + (phone ? 28 : 30);
    ctx.font = UI.font(phone ? 18 : 19, true);
    ctx.fillStyle = '#4A3620';
    ctx.fillText('存活 ' + fmtDuration(this.gameTime), rx2, ky + (phone ? 60 : 54));
    ctx.fillStyle = C.brown2;
    ctx.font = UI.font(phone ? 15 : 14);
    ctx.fillText('击杀 ' + (this.kills || 0) + ' 只丧尸', rx2, ky + (phone ? 108 : 86));
    const alive = (this.world.npcs || []).filter(n => n && n.isAlive).length;
    ctx.fillStyle = '#6A5232';
    ctx.fillText('👥 幸存者 ' + alive + ' 名', rx2, ky + (phone ? 152 : 110));

    // 资源条：整卡宽度四等分，图标与数值严格对齐
    const resRow = [
      ['🧱', inv.material || 0], ['⛽', ex ? Math.round(ex.fuel) : 0],
      ['🍖', inv.food || 0], ['💧', inv.water || 0]
    ];
    const resX = kx + 30, resCol = (kw - 60) / 4;
    ctx.font = UI.font(phone ? 15 : 14, true);
    ctx.fillStyle = '#5A4023';
    for (let i = 0; i < resRow.length; i++) {
      ctx.textAlign = 'left';
      ctx.fillText(resRow[i][0] + ' ' + resRow[i][1], resX + i * resCol, ky + kh - (phone ? 20 : 14));
    }

    const startY = phone ? 866 : 810;
    const startH = phone ? 106 : 96;
    const swY = startY + startH + (phone ? 22 : 24);
    const swH = phone ? 78 : 66;
    const loY = swY + swH + (phone ? 16 : 16);
    this.drawButton(px + 40, startY, pw - 80, startH, 'startBtn', '开始游戏', 'primary', phone ? 28 : 30);
    this.drawButton(px + 40, swY, pw - 80, swH, 'switchBtn', '切换账号', 'cream', phone ? 22 : 21);
    this.drawButton(px + 40, loY, pw - 80, swH, 'logoutBtn', '退出登录', 'ghost', phone ? 22 : 21);

    ctx.textAlign = 'center';
    ctx.font = UI.font(phone ? 13 : 12);
    ctx.fillStyle = '#6A5232';
    UI.fit(ctx, '🛠 开发者模式数据由全部账号共用，游戏进度按账号独立保存', pw - 30, phone ? 13 : 12);
    ctx.fillText('🛠 开发者模式数据由全部账号共用，游戏进度按账号独立保存', W / 2, loY + swH + (phone ? 44 : 46));
    ctx.fillStyle = 'rgba(232,210,178,0.5)';
    ctx.fillText('v1.0 · 本机账号数据 · 离线可玩', W / 2, H - 26);
  }

  // ========================================================
  // 账号管理面板
  // ========================================================
  drawAccountsPanel() {
    const ctx = this.ctx, W = this.layout.W, H = this.layout.H;
    ctx.fillStyle = 'rgba(10,6,3,0.72)';
    ctx.fillRect(0, 0, W, H);

    const phone = UI.isPhone();
    const list = this.login.list;
    const rowH = phone ? 144 : 112, gap = phone ? 14 : 10;
    const rows = Math.max(1, Math.min(list.length, phone ? 5 : 6));
    const px = phone ? 20 : 40, pw = phone ? W - 40 : 640;
    const topPad = phone ? 210 : 186;
    const botPad = phone ? 120 : 104;
    const ph = Math.max(phone ? 520 : 460, topPad + rows * (rowH + gap) + botPad);
    const py = Math.max(60, (H - ph) / 2);
    this.loginPanelRect = { x: px, y: py, w: pw, h: ph };
    this.drawPanel(px, py, pw, ph, '👥 账号管理', '本机最多 ' + Accounts.MAX_ACCOUNTS + ' 个账号');
    this.drawCloseButton(px + pw - (phone ? 76 : 64), py + (phone ? 34 : 30), phone ? 56 : 44, 'accClose');

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(phone ? 14 : 14, true);
    ctx.fillStyle = '#6A5232';
    const tipY1 = py + (phone ? 152 : 136);
    UI.fit(ctx, '🛠 开发者模式（荒野摆放 / 营地布局）由全部账号共用', pw - 40, phone ? 14 : 14, true);
    ctx.fillText('🛠 开发者模式（荒野摆放 / 营地布局）由全部账号共用', W / 2, tipY1);
    const msgY = py + (phone ? 192 : 160);
    if (this.login.acctMsg) {
      ctx.fillStyle = C.green;
      ctx.font = UI.font(phone ? 15 : 13, true);
      UI.fit(ctx, this.login.acctMsg, pw - 40, phone ? 15 : 13, true);
      ctx.fillText(this.login.acctMsg, W / 2, msgY);
    } else {
      ctx.fillStyle = '#6A5232';
      ctx.font = UI.font(phone ? 14 : 12);
      ctx.fillText('游戏进度、资源与幸存者按账号独立保存', W / 2, msgY);
    }

    const listTop = py + topPad;
    const maxRows = rows;

    if (!list.length) {
      ctx.textAlign = 'center';
      ctx.font = UI.font(phone ? 22 : 20, true);
      ctx.fillStyle = '#6A5232';
      ctx.fillText('还没有本机账号', W / 2, listTop + (phone ? 90 : 96));
      ctx.font = UI.font(phone ? 16 : 15);
      ctx.fillText('点下方「＋ 新建账号」创建第一个幸存者', W / 2, listTop + (phone ? 138 : 132));
    }

    for (let i = 0; i < Math.min(list.length, maxRows); i++) {
      const acc = list[i];
      const y = listTop + i * (rowH + gap);
      const x = px + 24, w = pw - 48;
      this.renderer.roundRect(x, y, w, rowH, 16, 'rgba(255,255,255,0.72)', 'rgba(138,106,68,0.38)', 1.6);

      // 头像
      const avR = phone ? 36 : 30, avX = x + (phone ? 58 : 52);
      ctx.beginPath();
      ctx.arc(avX, y + rowH / 2, avR, 0, Math.PI * 2);
      ctx.fillStyle = '#EAD3A6';
      ctx.fill();
      ctx.strokeStyle = 'rgba(138,106,68,0.55)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = UI.font(phone ? 28 : 26, true);
      ctx.fillStyle = '#5A3A16';
      ctx.fillText(String(acc.name).trim().charAt(0).toUpperCase(), avX, y + rowH / 2 + 1);

      // 昵称 / 信息
      const nameX = avX + avR + (phone ? 16 : 14);
      const btnW = phone ? 108 : 92;
      const delW = phone ? 96 : 84, bh = phone ? 60 : 48;
      const delX = x + w - (phone ? 18 : 20) - delW;
      const useX = delX - (phone ? 12 : 8) - btnW;
      ctx.textAlign = 'left';
      ctx.fillStyle = C.ink;
      UI.fit(ctx, acc.name, useX - nameX - 10, phone ? 22 : 21, true);
      ctx.fillText(acc.name, nameX, y + (phone ? 44 : 38));
      // 信息行放到按钮下方的整行宽度里：不再被“使用 / 删除”挤成 8px 小字
      const saveInfo = Accounts.peekSave(acc.id);
      const state = saveInfo ? ('第 ' + saveInfo.day + ' 天') : '暂无存档';
      const infoText = fmtShortTime(acc.lastLogin) + ' · ' + state +
        (acc.remember ? ' · 已记住密码' : '');
      ctx.fillStyle = C.sub;
      const infoMax = x + w - 24 - nameX;
      UI.fit(ctx, infoText, infoMax, phone ? 13 : 13);
      ctx.fillText(infoText, nameX, y + rowH - (phone ? 22 : 20));

      // 整行点击 = 使用这个账号
      this.loginHits.push({ id: 'accUse:' + acc.id, x, y, w, h: rowH });

      const by = y + (rowH - bh) / 2;
      // 使用
      const up = this.pressed('accUse:' + acc.id);
      this.renderer.roundRect(useX, by + (up ? 1 : 0), btnW, bh, 12,
        up ? '#D9AE55' : '#EBCB87', 'rgba(138,106,68,0.55)', 1.6);
      ctx.textAlign = 'center';
      ctx.font = UI.font(phone ? 18 : 18, true);
      ctx.fillStyle = '#4A3216';
      ctx.fillText('使用', useX + btnW / 2, by + bh / 2 + 1);
      this.loginHits.push({ id: 'accUse:' + acc.id, x: useX, y: by, w: btnW, h: bh });

      // 删除
      const dp = this.pressed('accDel:' + acc.id);
      this.renderer.roundRect(delX, by + (dp ? 1 : 0), delW, bh, 12,
        dp ? 'rgba(176,64,46,0.28)' : 'rgba(176,64,46,0.14)', 'rgba(176,64,46,0.55)', 1.6);
      ctx.font = UI.font(phone ? 17 : 17, true);
      ctx.fillStyle = C.red;
      ctx.fillText('删除', delX + delW / 2, by + bh / 2 + 1);
      this.loginHits.push({ id: 'accDel:' + acc.id, x: delX, y: by, w: delW, h: bh });
    }

    // 操作提示
    const bY = py + ph - (phone ? 108 : 96);
    const bH = phone ? 84 : 72;
    if (phone) {
      this.drawButton(px + 24, bY, (pw - 60) / 2, bH, 'accNew', '＋ 新建账号', 'primary', 22);
      this.drawButton(px + 36 + (pw - 60) / 2, bY, (pw - 60) / 2, bH, 'accClose', '关闭', 'cream', 22);
    } else {
      this.drawButton(px + 24, bY, 360, bH, 'accNew', '＋ 新建账号', 'primary', 22);
      this.drawButton(px + 400, bY, pw - 424, bH, 'accClose', '关闭', 'cream', 21);
    }
  }

  // ========================================================
  // 新建账号面板
  // ========================================================
  drawCreatePanel() {
    const ctx = this.ctx, W = this.layout.W, H = this.layout.H;
    ctx.fillStyle = 'rgba(10,6,3,0.7)';
    ctx.fillRect(0, 0, W, H);

    const phone = UI.isPhone();
    const px = phone ? 30 : 60, pw = phone ? W - 60 : 600;
    // 手机端键盘弹出时把面板上移，保证三个输入框都在键盘上方可见
    const kbOpen = !!this.login.focus && (phone || this.isTouch);
    const py = phone ? (kbOpen ? 96 : 240) : 300, ph = phone ? 880 : 720;
    this.loginCreateRect = { x: px, y: py, w: pw, h: ph };
    this.drawPanel(px, py, pw, ph, '新建账号', '账号只保存在本机，不会上传');
    this.drawCloseButton(px + pw - (phone ? 76 : 64), py + (phone ? 34 : 30), phone ? 56 : 44, 'createClose');

    const d = this.login.draft;
    const inH = phone ? 96 : 78;
    const y1 = phone ? py + 190 : 456;
    const y2 = phone ? py + 330 : 578;
    const y3 = phone ? py + 470 : 700;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(phone ? 17 : 14, true);
    ctx.fillStyle = C.sub;
    ctx.fillText('昵称', px + 40, y1 - (phone ? 30 : 26));
    ctx.fillText('密码', px + 40, y2 - (phone ? 30 : 26));
    ctx.fillText('确认密码', px + 40, y3 - (phone ? 30 : 26));

    this.drawInput(px + 40, y1, pw - 80, inH, 'cName', '👤', d.name, '2-16 位，中英文/数字/下划线', false);
    this.drawInput(px + 40, y2, pw - 80, inH, 'cPass', '🔒', d.pass, '4-16 位密码', true);
    this.drawInput(px + 40, y3, pw - 80, inH, 'cPass2', '🔒', d.pass2, '再输入一次密码', true);

    ctx.textAlign = 'center';
    // 手机键盘展开时隐藏说明行，把“创建账号”按钮整体抬到键盘上方，避免按钮被切一半
    if (!(phone && kbOpen)) {
      ctx.font = UI.font(phone ? 14 : 13);
      ctx.fillStyle = '#6A5232';
      const noteY = phone ? py + 640 : 810;
      UI.fit(ctx, '每个账号拥有独立的游戏存档；开发者模式数据全账号共用', pw - 40, phone ? 14 : 13);
      ctx.fillText('每个账号拥有独立的游戏存档；开发者模式数据全账号共用', W / 2, noteY);
    }

    if (this.login.error) {
      ctx.font = UI.font(phone ? 17 : 15, true);
      ctx.fillStyle = this.login.errorOk ? C.green : C.red;
      UI.fit(ctx, this.login.error, pw - 40, phone ? 17 : 15, true);
      ctx.fillText(this.login.error, W / 2, phone ? py + (kbOpen ? 604 : 688) : 842);
    }

    const btnY = phone ? py + (kbOpen ? 648 : 730) : 876;
    const btnH = phone ? 96 : 80;
    this.drawButton(px + 40, btnY, phone ? (pw - 100) / 2 : 220, btnH, 'createCancel', '取消', 'cream', phone ? 22 : 21);
    this.drawButton(phone ? px + 60 + (pw - 100) / 2 : px + 280, btnY,
      phone ? (pw - 100) / 2 : pw - 320, btnH, 'createOk', '创建账号', 'primary', phone ? 23 : 23);
  }

  // ========================================================
  // 删除账号确认
  // ========================================================
  drawDeleteConfirm() {
    const ctx = this.ctx, W = this.layout.W, H = this.layout.H;
    ctx.fillStyle = 'rgba(8,5,3,0.76)';
    ctx.fillRect(0, 0, W, H);

    const phone = UI.isPhone();
    const acc = this.login.pendingDelete || {};
    const pw = phone ? W - 40 : 560, ph = phone ? 470 : 380;
    const px = (W - pw) / 2, py = (H - ph) / 2;
    const headH = phone ? 88 : 76;
    this.loginConfirmRect = { x: px, y: py, w: pw, h: ph };
    this.renderer.roundRect(px + 4, py + 6, pw, ph, 22, 'rgba(8,5,3,0.3)');
    this.renderer.roundRect(px, py, pw, ph, 22, C.cream, '#B99A6C', 2.6);
    this.renderer.roundRect(px, py, pw, headH, 22, C.brown);
    ctx.fillStyle = C.brown;
    ctx.fillRect(px, py + headH - 20, pw, 20);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(phone ? 24 : 24, true);
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText('删除账号', px + pw / 2, py + headH / 2);

    ctx.font = UI.font(phone ? 20 : 20, true);
    ctx.fillStyle = C.ink;
    UI.fit(ctx, '确定删除「' + (acc.name || '') + '」吗？', pw - 60, phone ? 20 : 20, true);
    ctx.fillText('确定删除「' + (acc.name || '') + '」吗？', px + pw / 2, py + (phone ? 140 : 126));
    ctx.font = UI.font(phone ? 16 : 15);
    ctx.fillStyle = '#6A5232';
    ctx.fillText('该账号的游戏存档会一并删除，无法恢复。', px + pw / 2, py + (phone ? 190 : 166));
    ctx.font = UI.font(phone ? 14 : 13);
    ctx.fillStyle = '#6A5232';
    ctx.fillText('开发者模式数据由全部账号共用，不会被删除。', px + pw / 2, py + (phone ? 232 : 198));

    const bw = phone ? (pw - 72) / 2 : 210, bh = phone ? 84 : 72;
    const by = py + ph - bh - (phone ? 32 : 28);
    this.drawButton(px + (phone ? 24 : 40), by, bw, bh, 'delNo', '取消', 'cream', phone ? 21 : 21);
    this.drawButton(px + pw - (phone ? 24 : 40) - bw, by, bw, bh, 'delYes', '确认删除', 'danger', phone ? 21 : 21);
  }

  // ========================================================
  // 屏幕键盘（手机端 / 触屏输入）
  // ========================================================
  keyboardTitle() {
    const map = {
      name: '输入账号昵称',
      pass: '输入密码',
      createName: '输入昵称',
      createPass: '设置密码',
      createPass2: '确认密码'
    };
    return map[this.login.focus] || '输入';
  }

  drawKeyboard() {
    const ctx = this.ctx, W = this.layout.W, H = this.layout.H;
    ctx.fillStyle = 'rgba(8,5,3,0.42)';
    ctx.fillRect(0, 0, W, H);

    const phone = UI.isPhone();
    const px = 16, pw = W - 32;
    const headH = phone ? 84 : 72;
    const kh = phone ? 76 : 62;
    const kgap = phone ? 8 : 8;
    const bh = phone ? 80 : 66;
    const ph = phone ? (headH + 14 + 4 * (kh + kgap) + bh + 28) : 470;
    const py = phone ? H - ph - 16 : 740;
    this.loginKbRect = { x: px, y: py, w: pw, h: ph };
    this.renderer.roundRect(px + 3, py + 4, pw, ph, 22, 'rgba(8,5,3,0.32)');
    this.renderer.roundRect(px, py, pw, ph, 22, C.cream, '#B99A6C', 2.6);
    this.renderer.roundRect(px, py, pw, headH, 22, C.brown);
    ctx.fillStyle = C.brown;
    ctx.fillRect(px, py + headH - 20, pw, 20);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(phone ? 20 : 19, true);
    ctx.fillStyle = '#F7EEDA';
    ctx.fillText(this.keyboardTitle(), px + 22, py + headH / 2);

    // 当前输入预览
    const buf = this.bufferOf(this.login.focus);
    const raw = buf ? buf.get : '';
    const isPass = this.login.focus === 'pass' || this.login.focus === 'createPass' || this.login.focus === 'createPass2';
    const preview = isPass ? new Array(raw.length + 1).join('●') : raw;
    ctx.textAlign = 'right';
    ctx.font = UI.font(phone ? 19 : 18, true);
    ctx.fillStyle = '#F1D79A';
    ctx.fillText(preview ? preview : '…', px + pw - 22, py + headH / 2);

    const gap = 6;
    const kw = (pw - 32 - gap * 9) / 10;
    let y = py + headH + 14;
    for (let row = 0; row < KB_ROWS.length; row++) {
      const keys = KB_ROWS[row];
      const rowW = keys.length * kw + (keys.length - 1) * gap;
      const sx = px + (pw - rowW) / 2;
      for (let i = 0; i < keys.length; i++) {
        const ch = keys[i];
        const x = sx + i * (kw + gap);
        this.drawKey(x, y, kw, kh, ch, 'kb:c:' + ch);
      }
      y += kh + kgap;
    }

    const cy = y + 4;
    if (phone) {
      const cw = 190, bw2 = 220, dw = 240;
      this.drawButton(px + 16, cy, cw, bh, 'kb:cancel', '取消', 'cream', 21);
      this.drawButton(px + 16 + cw + 12, cy, bw2, bh, 'kb:back', '⌫ 删除', 'cream', 21);
      this.drawButton(px + pw - 16 - dw, cy, dw, bh, 'kb:done', '完成', 'primary', 23);
    } else {
      const cw = 170, bw2 = 200, dw = 250;
      this.drawButton(px + 16, cy, cw, bh, 'kb:cancel', '取消', 'cream', 20);
      this.drawButton(px + 16 + cw + 12, cy, bw2, bh, 'kb:back', '⌫ 删除', 'cream', 20);
      this.drawButton(px + pw - 16 - dw, cy, dw, bh, 'kb:done', '完成', 'primary', 22);
    }
  }

  drawKey(x, y, w, h, label, id) {
    const r = this.renderer, ctx = this.ctx;
    const pressed = this.pressed(id);
    r.roundRect(x, y + (pressed ? 2 : 0), w, h, 12,
      pressed ? '#E0C894' : 'rgba(255,255,255,0.82)', 'rgba(138,106,68,0.42)', 1.4);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = UI.font(UI.isPhone() ? 26 : 24, true);
    ctx.fillStyle = C.ink;
    ctx.fillText(label, x + w / 2, y + h / 2 + 1);
    this.loginHits.push({ id, x, y, w, h });
  }
}

module.exports = { install(Target) {
  const src = LoginFlow.prototype;
  const keys = Object.getOwnPropertyNames(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'constructor') Target.prototype[k] = src[k];
  }
} };
