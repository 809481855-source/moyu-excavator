// ============================================================
// 平台适配层（微信小游戏 / 抖音小游戏 / 浏览器）
// ------------------------------------------------------------
// 同一件事在三个环境里的 API 完全不同：
//   微信：wx.setStorageSync / wx.onTouchStart
//   抖音：tt.setStorageSync / tt.onTouchStart
//   浏览器：localStorage / canvas.addEventListener
// 这些判断原先散落在 6 个文件里，且只认 tt + localStorage，
// 导致微信小游戏里存档丢失、触摸全失效。这里统一收口。
//
// 约定：所有平台检测都在调用时进行，不做模块级缓存
//（测试会临时注入 global.tt，缓存会让分支固化）。
// ============================================================

function getWx() {
  try {
    if (typeof wx !== 'undefined' && wx) return wx;
  } catch (e) { /* ignore */ }
  return null;
}

function getTT() {
  try {
    if (typeof tt !== 'undefined' && tt) return tt;
  } catch (e) { /* ignore */ }
  return null;
}

// 是否运行在小游戏容器里（微信 / 抖音）
function isMiniGame() {
  return !!(getWx() || getTT());
}

// ---------------- 本地存储 ----------------
// 读取：微信/抖音 Storage 优先，其次浏览器 localStorage；不存在返回 null
function storeGet(key) {
  const w = getWx();
  if (w && typeof w.getStorageSync === 'function') {
    try {
      const v = w.getStorageSync(key);
      return (v === '' || v === undefined || v === null) ? null : v;
    } catch (e) { return null; }
  }
  const t = getTT();
  if (t && typeof t.getStorageSync === 'function') {
    try {
      const v = t.getStorageSync(key);
      return (v === '' || v === undefined || v === null) ? null : v;
    } catch (e) { return null; }
  }
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(key);
  } catch (e) { /* ignore */ }
  return null;
}

// 写入：同一份数据只写当前平台，不再两边重复写
function storeSet(key, value) {
  const w = getWx();
  if (w && typeof w.setStorageSync === 'function') {
    try { w.setStorageSync(key, value); return true; } catch (e) { return false; }
  }
  const t = getTT();
  if (t && typeof t.setStorageSync === 'function') {
    try { t.setStorageSync(key, value); return true; } catch (e) { return false; }
  }
  try {
    if (typeof localStorage !== 'undefined') { localStorage.setItem(key, value); return true; }
  } catch (e) { /* ignore */ }
  return false;
}

function storeRemove(key) {
  const w = getWx();
  if (w && typeof w.removeStorageSync === 'function') {
    try { w.removeStorageSync(key); } catch (e) { /* ignore */ }
  }
  const t = getTT();
  if (t && typeof t.removeStorageSync === 'function') {
    try { t.removeStorageSync(key); } catch (e) { /* ignore */ }
  }
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } catch (e) { /* ignore */ }
}

const store = { get: storeGet, set: storeSet, remove: storeRemove };

// ---------------- 触摸 ----------------
// handlers: { start, move, end, cancel }
// 返回 true 表示已由小游戏原生事件接管，调用方不要再绑 Canvas 事件。
function bindTouch(handlers) {
  const w = getWx();
  if (w && typeof w.onTouchStart === 'function') {
    w.onTouchStart(handlers.start);
    if (typeof w.onTouchMove === 'function' && handlers.move) w.onTouchMove(handlers.move);
    if (typeof w.onTouchEnd === 'function' && handlers.end) w.onTouchEnd(handlers.end);
    if (typeof w.onTouchCancel === 'function' && handlers.cancel) w.onTouchCancel(handlers.cancel);
    return true;
  }
  const t = getTT();
  if (t && typeof t.onTouchStart === 'function') {
    t.onTouchStart(handlers.start);
    if (typeof t.onTouchMove === 'function' && handlers.move) t.onTouchMove(handlers.move);
    if (typeof t.onTouchEnd === 'function' && handlers.end) t.onTouchEnd(handlers.end);
    if (typeof t.onTouchCancel === 'function' && handlers.cancel) t.onTouchCancel(handlers.cancel);
    return true;
  }
  return false;
}

// ---------------- 键盘 ----------------
// handlers: { down, up }；微信/手机端没有物理键盘，返回 false 即可
function bindKeyboard(handlers) {
  const t = getTT();
  if (t && typeof t.onKeyDown === 'function') {
    t.onKeyDown(handlers.down);
    if (typeof t.onKeyUp === 'function' && handlers.up) t.onKeyUp(handlers.up);
    return true;
  }
  try {
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('keydown', handlers.down);
      if (handlers.up) window.addEventListener('keyup', handlers.up);
      return true;
    }
  } catch (e) { /* ignore */ }
  return false;
}

const Platform = { isMiniGame, store, bindTouch, bindKeyboard };

module.exports = { Platform };
