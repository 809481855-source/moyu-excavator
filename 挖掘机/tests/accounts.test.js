const assert = require('assert');

// ---------- Storage 模拟 ----------
const store = {};
global.localStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: k => { delete store[k]; }
};

const Accounts = require('../js/engine/accounts.js');
const { GameManager } = require('../js/game/gameManager.js');

// ---------- 账号创建 / 校验 ----------
let r = Accounts.createAccount('a', '1234');
assert.strictEqual(r.ok, false, '昵称过短应拒绝');
r = Accounts.createAccount('幸存者_01', '12');
assert.strictEqual(r.ok, false, '密码过短应拒绝');
r = Accounts.createAccount('幸存者_01', '1234');
assert.strictEqual(r.ok, true);
const acc = r.account;
assert.strictEqual(Accounts.listAccounts().length, 1);
assert.strictEqual(Accounts.findByName('幸存者_01').id, acc.id);
assert.strictEqual(Accounts.findByName('幸存者_01'.toLowerCase()).id, acc.id, '昵称查找不区分大小写');
assert.strictEqual(Accounts.createAccount('幸存者_01', 'abcd').ok, false, '同名账号应拒绝');
assert.strictEqual(Accounts.verifyPassword(acc.id, '1234'), true);
assert.strictEqual(Accounts.verifyPassword(acc.id, '4321'), false);

// ---------- 记住密码 ----------
Accounts.setRemember(acc.id, true, '1234');
let saved = Accounts.getAccount(acc.id);
assert.strictEqual(saved.remember, true);
assert.strictEqual(Accounts.decodePass(saved.savedPass), '1234');
Accounts.setRemember(acc.id, false, '');
saved = Accounts.getAccount(acc.id);
assert.strictEqual(saved.remember, false);
assert.strictEqual(saved.savedPass, '', '关闭记住密码要清掉已保存的密码');

// ---------- 每个账号独立存档 ----------
const key1 = Accounts.saveKeyFor(acc.id);
const key2 = Accounts.saveKeyFor('another');
assert.notStrictEqual(key1, key2);
store[key1] = JSON.stringify({ v: 3, day: 7, time: 100 });
assert.deepStrictEqual(Accounts.peekSave(acc.id), { day: 7, time: 100, kills: 0 });

// ---------- 开发者模式数据全局共用（账号操作不得影响） ----------
store['moyu_dev_world_v2'] = '{"v":2,"buildings":[]}';
store['moyu_camp_layout_v3'] = '[{"id":"workshop","u":10,"v":0}]';

// ---------- 旧版单存档迁移 ----------
delete store[key1];
store['moyu_excavator_save_v1'] = JSON.stringify({ v: 3, day: 9, time: 0 });
assert.strictEqual(Accounts.migrateLegacySave(acc.id), true);
assert.strictEqual(Accounts.peekSave(acc.id).day, 9);
assert.strictEqual(store['moyu_excavator_save_v1'], undefined, '迁移后旧存档应清掉，避免被下一个账号继承');

// ---------- 删除账号：连带删存档，不动开发者数据 ----------
assert.strictEqual(Accounts.deleteAccount(acc.id), true);
assert.strictEqual(Accounts.listAccounts().length, 0);
assert.strictEqual(store[key1], undefined);
assert.strictEqual(store['moyu_dev_world_v2'], '{"v":2,"buildings":[]}');
assert.strictEqual(store['moyu_camp_layout_v3'], '[{"id":"workshop","u":10,"v":0}]');

// ---------- 登录界面绘制 / 交互冒烟 ----------
function makeCtx() {
  const grad = { addColorStop() {} };
  const stub = { width: 40 };
  const state = {};
  return new Proxy(state, {
    get(t, p) {
      if (p === 'measureText') return () => ({ width: 40 });
      if (p === 'createLinearGradient' || p === 'createRadialGradient') return () => grad;
      if (p in t) return t[p];
      return () => stub;
    },
    set(t, p, v) { t[p] = v; return true; }
  });
}

const gm = Object.create(GameManager.prototype);
gm.ctx = makeCtx();
gm.renderer = { roundRect() {}, camZoom: 0.65 };
gm.layout = { W: 720, H: 1440 };
gm.audio = { play() {}, unlock() {} };
gm.getHit = id => gm.loginHits.find(h => h.id === id);
gm.tapHit = id => {
  const h = gm.getHit(id);
  assert(h, '缺少点击热区: ' + id);
  gm.handleLoginTap({ x: h.x + h.w / 2, y: h.y + h.h / 2 });
};
gm.initLoginFlow();

// 登录页
gm.screen = 'login';
gm.drawLoginFlow();
for (const id of ['name', 'pass', 'remember', 'loginBtn', 'newBtn', 'acctBtn']) {
  assert(gm.getHit(id), '登录界面缺少: ' + id);
}
gm.tapHit('acctBtn');
assert.strictEqual(gm.login.mode, 'accounts', '账号功能按钮应打开账号管理');
gm.drawLoginFlow();
assert(gm.getHit('accNew'), '账号管理缺少新建按钮');
gm.login.mode = 'login';

// 新建账号：走界面逻辑
gm.openCreate();
gm.drawLoginFlow();
assert(gm.getHit('cName') && gm.getHit('cPass') && gm.getHit('cPass2') && gm.getHit('createOk'));
gm.login.draft = { name: '挖掘队长', pass: '1234', pass2: '12345' };
gm.doCreate();
assert(/不一致/.test(gm.login.error), '两次密码不一致要报错');
gm.login.draft = { name: '挖掘队长', pass: '1234', pass2: '1234' };
gm.doCreate();
assert.strictEqual(gm.login.errorOk, true);
assert.strictEqual(Accounts.listAccounts().length, 1);
assert.strictEqual(gm.login.name, '挖掘队长');

// 屏幕键盘输入（屏幕键盘只在手机/触屏档显示，桌面档使用物理键盘）
gm.isTouch = true;
gm.login.focus = 'name';
gm.login.name = '';
gm.drawLoginFlow();
gm.tapHit('kb:c:a');
gm.tapHit('kb:c:b');
assert.strictEqual(gm.login.name, 'ab');
gm.tapHit('kb:back');
assert.strictEqual(gm.login.name, 'a');
gm.login.focus = null;

// 登录校验（成功路径桩掉 startAccount，避免跑整张世界）
gm.login.name = '挖掘队长';
gm.login.pass = 'wrong';
gm.startAccount = acc2 => { gm.account = acc2; gm.screen = 'start'; };
gm.drawLoginFlow();
gm.tapHit('loginBtn');
assert(/密码错误/.test(gm.login.error));
gm.login.pass = '1234';
gm.drawLoginFlow();
gm.tapHit('loginBtn');
assert.strictEqual(gm.screen, 'start', '密码正确后进入开始界面');

// 开始界面
gm.world = {
  shelter: { day: 3, level: 1, inventory: { material: 12, fuel: 5, water: 3, food: 2 } },
  excavator: { fuel: 45, maxFuel: 100 }
};
gm.gameTime = 120;
gm.kills = 4;
gm.drawLoginFlow();
for (const id of ['startBtn', 'switchBtn', 'logoutBtn']) {
  assert(gm.getHit(id), '开始界面缺少: ' + id);
}
gm.logoutToLogin();
assert.strictEqual(gm.screen, 'login');

// 删除账号确认框
gm.login.mode = 'accounts';
const target = Accounts.listAccounts()[0];
gm.requestDelete(target.id);
gm.drawLoginFlow();
assert(gm.getHit('delYes') && gm.getHit('delNo'));
gm.tapHit('delYes');
assert.strictEqual(Accounts.listAccounts().length, 0, '删除确认后账号应移除');
assert.strictEqual(store['moyu_dev_world_v2'], '{"v":2,"buildings":[]}', '开发者模式数据必须保持共用');

console.log('账号系统 / 登录界面测试通过');
