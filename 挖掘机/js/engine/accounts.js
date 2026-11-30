// ============================================================
// 本机账号系统（纯单机，离线可用）
// ------------------------------------------------------------
// 存储结构：
//   moyu_accounts_v1                 账号列表
//   moyu_last_account_v1             上次登录的账号 id
//   moyu_excavator_save_v1@<账号id>  每个账号独立的游戏存档
//
// 开发者模式数据是全局键（荒野摆放 moyu_dev_world_v2、
// 营地布局 moyu_camp_layout_v3），所有账号共用同一份，不随账号切换。
// ============================================================

const ACCOUNTS_KEY = 'moyu_accounts_v1';
const LAST_KEY = 'moyu_last_account_v1';
const LEGACY_SAVE_KEY = 'moyu_excavator_save_v1';
const SAVE_PREFIX = LEGACY_SAVE_KEY + '@';

const MAX_ACCOUNTS = 6;
const NAME_MAX = 16;
const PASS_MIN = 4;
const PASS_MAX = 16;

// ---------------- Storage 读写（抖音小游戏 / 浏览器） ----------------
function rawGet(key) {
  try {
    let s = null;
    if (typeof tt !== 'undefined' && tt.getStorageSync) s = tt.getStorageSync(key);
    if (!s && typeof localStorage !== 'undefined') s = localStorage.getItem(key);
    return s || null;
  } catch (e) { return null; }
}

function rawSet(key, value) {
  try {
    if (typeof tt !== 'undefined' && tt.setStorageSync) { tt.setStorageSync(key, value); return true; }
    if (typeof localStorage !== 'undefined') { localStorage.setItem(key, value); return true; }
  } catch (e) { /* 存储不可用时静默失败 */ }
  return false;
}

function rawRemove(key) {
  try {
    if (typeof tt !== 'undefined' && tt.removeStorageSync) tt.removeStorageSync(key);
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } catch (e) { /* ignore */ }
}

function readRaw(key) {
  const s = rawGet(key);
  if (!s) return null;
  try { return typeof s === 'string' ? JSON.parse(s) : s; } catch (e) { return null; }
}

// ---------------- 密码：本机校验用的轻量散列 ----------------
function hashPassword(pw) {
  const s = 'moyu|' + (pw || '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

// 记住密码用的可逆编码（避免明文直接躺在 Storage 里）
function encodePass(pw) {
  let out = '';
  for (let i = 0; i < pw.length; i++) {
    const c = pw.charCodeAt(i) ^ (0x5A + (i % 7));
    out += ('000' + c.toString(16)).slice(-4);
  }
  return out;
}

function decodePass(code) {
  if (!code) return '';
  let out = '';
  for (let i = 0; i + 4 <= code.length; i += 4) {
    const c = parseInt(code.slice(i, i + 4), 16) ^ (0x5A + ((i / 4) % 7));
    out += String.fromCharCode(c);
  }
  return out;
}

// ---------------- 账号列表 ----------------
function normalize(acc) {
  if (!acc || !acc.id || !acc.name) return null;
  return {
    id: String(acc.id),
    name: String(acc.name),
    pass: acc.pass || '',
    createdAt: acc.createdAt || 0,
    lastLogin: acc.lastLogin || 0,
    remember: !!acc.remember,
    savedPass: acc.remember ? (acc.savedPass || '') : ''
  };
}

function listAccounts() {
  const raw = readRaw(ACCOUNTS_KEY);
  const arr = Array.isArray(raw) ? raw : [];
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const a = normalize(arr[i]);
    if (a) out.push(a);
  }
  out.sort((a, b) => (b.lastLogin - a.lastLogin) || (a.createdAt - b.createdAt));
  return out;
}

function writeAccounts(list) {
  return rawSet(ACCOUNTS_KEY, JSON.stringify(list));
}

function getAccount(id) {
  if (!id) return null;
  const list = listAccounts();
  for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
  return null;
}

function findByName(name) {
  const key = String(name || '').trim().toLowerCase();
  if (!key) return null;
  const list = listAccounts();
  for (let i = 0; i < list.length; i++) {
    if (list[i].name.toLowerCase() === key) return list[i];
  }
  return null;
}

// ---------------- 校验 ----------------
function validateName(name) {
  const n = String(name || '').trim();
  if (n.length < 2) return '昵称至少 2 个字符';
  if (n.length > NAME_MAX) return '昵称最多 ' + NAME_MAX + ' 个字符';
  if (!/^[0-9A-Za-z_\u4e00-\u9fa5]+$/.test(n)) return '昵称只能包含中英文、数字和下划线';
  return '';
}

function validatePassword(pw) {
  const p = String(pw || '');
  if (p.length < PASS_MIN) return '密码至少 ' + PASS_MIN + ' 位';
  if (p.length > PASS_MAX) return '密码最多 ' + PASS_MAX + ' 位';
  if (/\s/.test(p)) return '密码不能包含空格';
  return '';
}

// ---------------- 创建 / 验证 / 删除 ----------------
function createAccount(name, password) {
  const n = String(name || '').trim();
  const errName = validateName(n);
  if (errName) return { ok: false, error: errName };
  const errPass = validatePassword(password);
  if (errPass) return { ok: false, error: errPass };
  const list = listAccounts();
  if (list.length >= MAX_ACCOUNTS) return { ok: false, error: '本机最多创建 ' + MAX_ACCOUNTS + ' 个账号' };
  for (let i = 0; i < list.length; i++) {
    if (list[i].name.toLowerCase() === n.toLowerCase()) return { ok: false, error: '该昵称已被使用' };
  }
  const acc = {
    id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name: n,
    pass: hashPassword(password),
    createdAt: Date.now(),
    lastLogin: 0,
    remember: false,
    savedPass: ''
  };
  list.push(acc);
  writeAccounts(list);
  return { ok: true, account: acc };
}

function verifyPassword(id, password) {
  const acc = getAccount(id);
  if (!acc) return false;
  return acc.pass === hashPassword(password);
}

// 记住密码开关（关掉时立刻清掉已保存的密码）
function setRemember(id, remember, password) {
  const list = listAccounts();
  for (let i = 0; i < list.length; i++) {
    if (list[i].id !== id) continue;
    list[i].remember = !!remember;
    list[i].savedPass = remember && password ? encodePass(String(password)) : '';
    writeAccounts(list);
    return true;
  }
  return false;
}

function touchAccount(id) {
  const list = listAccounts();
  for (let i = 0; i < list.length; i++) {
    if (list[i].id !== id) continue;
    list[i].lastLogin = Date.now();
    writeAccounts(list);
    return true;
  }
  return false;
}

function deleteAccount(id) {
  const list = listAccounts();
  const next = list.filter(a => a.id !== id);
  if (next.length === list.length) return false;
  writeAccounts(next);
  rawRemove(saveKeyFor(id));
  if (getLastAccountId() === id) rawRemove(LAST_KEY);
  return true;
}

// ---------------- 上次登录账号 ----------------
function getLastAccountId() {
  const v = rawGet(LAST_KEY);
  if (!v) return null;
  if (typeof v === 'string') {
    try { return JSON.parse(v); } catch (e) { return v; }
  }
  return v;
}

function setLastAccountId(id) {
  return rawSet(LAST_KEY, JSON.stringify(id));
}

// ---------------- 存档键 ----------------
function saveKeyFor(id) {
  return SAVE_PREFIX + String(id || 'guest');
}

function hasSave(id) {
  return !!rawGet(saveKeyFor(id));
}

// 存档概况（账号列表 / 开始界面展示用）
function peekSave(id) {
  const data = readRaw(saveKeyFor(id));
  if (!data || (data.v !== 2 && data.v !== 3)) return null;
  return {
    day: data.day || 1,
    time: data.time || 0,
    kills: 0
  };
}

// 旧版单存档（无账号）迁移给当前登录账号：只迁移一次
function migrateLegacySave(id) {
  const target = saveKeyFor(id);
  if (rawGet(target)) return false;
  const legacy = rawGet(LEGACY_SAVE_KEY);
  if (!legacy) return false;
  rawSet(target, legacy);
  rawRemove(LEGACY_SAVE_KEY);
  return true;
}

module.exports = {
  MAX_ACCOUNTS,
  NAME_MAX,
  listAccounts,
  getAccount,
  findByName,
  createAccount,
  verifyPassword,
  setRemember,
  touchAccount,
  deleteAccount,
  getLastAccountId,
  setLastAccountId,
  saveKeyFor,
  hasSave,
  peekSave,
  migrateLegacySave,
  encodePass,
  decodePass,
  validateName,
  validatePassword
};
