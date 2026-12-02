// 由 login.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI } = require('../uiTheme.js');
const { CONFIG, GameState } = require('../../engine/config.js');
const { World } = require('../../game/world.js');
const Accounts = require('../../engine/accounts.js');
const { C, pad2, fmtTime, fmtDuration, fmtShortTime, KB_ROWS } = require('./shared.js');
// ============================================================
// 登录流程：账号列表 / 登录 / 新建 / 删除 / 进入游戏
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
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
  },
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
  },
  refreshAccounts() {
    this.login.list = Accounts.listAccounts();
  },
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
  },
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
  },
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
  },
  pointInRect(pos, r) {
    return !!r && pos.x >= r.x && pos.x <= r.x + r.w && pos.y >= r.y && pos.y <= r.y + r.h;
  },
  findHit(pos) {
    for (let i = this.loginHits.length - 1; i >= 0; i--) {
      const h = this.loginHits[i];
      if (pos.x >= h.x && pos.x <= h.x + h.w && pos.y >= h.y && pos.y <= h.y + h.h) return h;
    }
    return null;
  },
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
  },
  onKeyboardHit(id) {
    if (id === 'kb:done') { this.login.focus = null; return; }
    if (id === 'kb:cancel') { this.login.focus = null; return; }
    if (id === 'kb:back') { this.loginKeyBack(); return; }
    if (id.indexOf('kb:c:') === 0) { this.loginKeyInsert(id.slice(5)); return; }
  },
  pressed(id) {
    const p = this.loginPress;
    return !!(p && p.id === id && p.t > 0);
  },
  // ========================================================
  // 登录 / 账号逻辑
  // ========================================================
  setError(msg, ok) {
    this.login.error = msg || '';
    this.login.errorOk = !!ok;
    this.login.errorT = ok ? 6 : 3;
  },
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
  },
  openAccounts() {
    this.login.mode = 'accounts';
    this.login.focus = null;
    this.login.acctMsg = '';
    this.refreshAccounts();
    this.audio.play('ui_open');
  },
  openCreate() {
    const L = this.login;
    L.mode = 'create';
    L.draft.name = (L.name || '').trim();
    L.draft.pass = '';
    L.draft.pass2 = '';
    L.focus = 'createName';
    L.error = '';
    this.audio.play('ui_open');
  },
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
  },
  requestDelete(id) {
    const acc = Accounts.getAccount(id);
    if (!acc) return;
    this.login.pendingDelete = acc;
    this.login.mode = 'confirmDelete';
    this.login.focus = null;
  },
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
  },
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
  },
  // 屏幕键盘 / 物理键盘共用的输入缓冲
  bufferOf(focus) {
    const L = this.login;
    if (focus === 'name') return { get: L.name, set: v => { L.name = v; }, max: Accounts.NAME_MAX };
    if (focus === 'pass') return { get: L.pass, set: v => { L.pass = v; }, max: 16 };
    if (focus === 'createName') return { get: L.draft.name, set: v => { L.draft.name = v; }, max: Accounts.NAME_MAX };
    if (focus === 'createPass') return { get: L.draft.pass, set: v => { L.draft.pass = v; }, max: 16 };
    if (focus === 'createPass2') return { get: L.draft.pass2, set: v => { L.draft.pass2 = v; }, max: 16 };
    return null;
  },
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
  },
  loginKeyBack() {
    const buf = this.bufferOf(this.login.focus);
    if (!buf) return;
    const cur = buf.get;
    if (!cur) return;
    buf.set(cur.slice(0, -1));
    this.login.error = '';
  },
  loginCycleField() {
    const L = this.login;
    const order = L.mode === 'create'
      ? ['createName', 'createPass', 'createPass2']
      : ['name', 'pass'];
    let i = order.indexOf(L.focus);
    i = (i + 1) % order.length;
    L.focus = order[i];
  },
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
  },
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
  },
  enterGame() {
    this.screen = 'game';
    this.login.mode = 'login';
    this.login.focus = null;
    // 真正进入游戏后 5 秒再弹「天亮了」，避免登录界面耗时把提示吃掉
    this.phaseBanner = null;
    this._introDawnT = 5;
    this.audio.unlock();
    this.audio.play('ui_open');
    this.toast('🎮 进入末日沙漠 · 第 ' + this.world.shelter.day + ' 天', 2.6);
  },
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
    });
  }
};

