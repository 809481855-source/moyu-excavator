// 游戏 UI 主题与任务链配置（供 HUD / 面板 / 主逻辑共用）
const { Platform } = require('../engine/platform.js');

const UI = {
  panel: '#3B2A1C',
  panelLite: '#F5E9D2',
  panelMid: '#EADFC4',
  gold: '#E8B23C',
  goldDark: '#B8871E',
  text: '#3A2A1C',
  textLite: '#F7EEDA',
  green: '#6EC25A',
  red: '#E15241',
  blue: '#4E8FB8',
  shadow: 'rgba(30,18,8,0.35)'
};

// ============================================================
// 界面字号：按屏幕宽度分档
// ------------------------------------------------------------
// 设计分辨率固定 720×1440。手机 390 CSS 宽时整体缩放只有 0.54，
// 原来 11–13px 的文字落到屏幕上只剩 6–7 CSS px，几乎看不清。
// 这里把“设计字号”映射成可读的实际字号，所有 UI 文字统一走 UI.font()：
//   手机档：22 设计 px ≈ 12 CSS px（正文下限），26 ≈ 14（关键数字），34 ≈ 18（弹框标题）
//   桌面档：保持原字号（用户选“大”时整体 +20%）
// ============================================================
const FONT_PREF_KEY = 'moyu_ui_fontsize';

UI.cssW = 720;
UI.tier = 'desktop';
UI.fontPref = null;          // null = 跟随档位默认；'standard' | 'large'

// 手机档映射表：[设计字号上限, 手机档字号]
const PHONE_STEPS = [
  [9, 18], [12, 20], [14, 22], [17, 24], [20, 26],
  [24, 30], [30, 34], [40, 40]
];

function phoneSize(n) {
  for (let i = 0; i < PHONE_STEPS.length; i++) {
    if (n <= PHONE_STEPS[i][0]) return PHONE_STEPS[i][1];
  }
  return 52;
}

function fontRawGet(key) {
  return Platform.store.get(key);
}

function fontRawSet(key, value) {
  Platform.store.set(key, value);
}

// 窗口宽度变化时重新分档（≤480 CSS px 视为手机档）
UI.setViewport = function (cssW) {
  UI.cssW = cssW || 720;
  UI.tier = UI.cssW <= 480 ? 'phone' : 'desktop';
  return UI.tier;
};

UI.isPhone = function () { return UI.tier === 'phone'; };

UI.loadFontPref = function () {
  const v = fontRawGet(FONT_PREF_KEY);
  UI.fontPref = (v === 'standard' || v === 'large') ? v : null;
  return UI.fontPref;
};

// 当前是否用“大字号”：手机档默认大，桌面档默认标准；用户显式设置优先
UI.largeNow = function () {
  if (UI.fontPref === 'large') return true;
  if (UI.fontPref === 'standard') return false;
  return UI.isPhone();
};

UI.setFontPref = function (pref) {
  UI.fontPref = pref === 'large' ? 'large' : 'standard';
  fontRawSet(FONT_PREF_KEY, UI.fontPref);
};

// 设计字号 → 当前档位实际字号
UI.fs = function (n) {
  n = Number(n) || 0;
  if (!UI.isPhone()) return UI.largeNow() ? Math.round(n * 1.2) : n;
  const base = phoneSize(n);
  return UI.largeNow() ? base : Math.round(base * 0.9);
};

// 统一字体串：UI.font(15) / UI.font(20, true)
UI.font = function (size, bold, family) {
  return (bold ? 'bold ' : '') + UI.fs(size) + 'px ' +
    (family || '"PingFang SC", sans-serif');
};

// 按可用宽度自动缩字（容器不放大时防止文字溢出）
UI.fit = function (ctx, text, maxW, size, bold, family) {
  const fam = family || '"PingFang SC", sans-serif';
  let s = UI.fs(size);
  ctx.font = (bold ? 'bold ' : '') + s + 'px ' + fam;
  if (maxW > 0 && ctx.measureText) {
    const w = ctx.measureText(String(text)).width;
    if (w > maxW) {
      s = Math.max(9, Math.floor(s * maxW / w));
      ctx.font = (bold ? 'bold ' : '') + s + 'px ' + fam;
    }
  }
  return s;
};

// ---------------- 弹框字号下限 ----------------
// 用户硬约束：所有弹框内文字不小于 20px。桌面档原来沿用 10–16 的设计字号，
// 在竖屏设计分辨率缩放到横屏窗口后只剩几像素，这里统一抬到 20 的下限；
// 手机档 UI.fs 本来就映射到 20–40，取 max 后字号不变，不会破坏已验证的手机排版。
UI.DIALOG_MIN = 20;
UI.fsDialog = function (n) {
  return Math.max(UI.DIALOG_MIN, UI.fs(n));
};
UI.fontDialog = function (size, bold, family) {
  return (bold ? 'bold ' : '') + UI.fsDialog(size) + 'px ' +
    (family || '"PingFang SC", sans-serif');
};
// 弹框专用自适应：只允许缩到 20px，再小就交给换行处理
UI.fitDialog = function (ctx, text, maxW, size, bold, family) {
  const fam = family || '"PingFang SC", sans-serif';
  let s = UI.fsDialog(size);
  ctx.font = (bold ? 'bold ' : '') + s + 'px ' + fam;
  if (maxW > 0 && ctx.measureText) {
    const w = ctx.measureText(String(text)).width;
    if (w > maxW) {
      s = Math.max(UI.DIALOG_MIN, Math.floor(s * maxW / w));
      ctx.font = (bold ? 'bold ' : '') + s + 'px ' + fam;
    }
  }
  return s;
};

// ---------------- 主线任务链 ----------------
// key 对应 addQuestProgress 的事件类型
const QUESTS = [
  { id: 'loot',   title: '搜刮两处废墟',       hint: '靠近建筑按「交互」搜索',   key: 'loot',   need: 2, reward: { material: 12, water: 6 } },
  { id: 'dig',    title: '挖出 5 份埋藏物资',   hint: '沙地上的★就是埋藏点',      key: 'dig',    need: 5, reward: { fuel: 20, material: 8 } },
  { id: 'kill',   title: '清理 5 只丧尸',       hint: '用挖斗把它们砸碎',          key: 'kill',   need: 5, reward: { medicine: 2, material: 10 } },
  { id: 'unload', title: '把物资运回避难所',   hint: '回车库按「交互」卸货',      key: 'unload', need: 1, reward: { material: 15, food: 8 } },
  { id: 'build',  title: '建造「资源仓库」',   hint: '基地面板里花建材建造',      key: 'build',  need: 1, reward: { material: 20, fuel: 15 } },
  { id: 'recruit', title: '救助 1 名幸存者',   hint: '地图上的蓝点就是幸存者',    key: 'recruit', need: 1, reward: { water: 12, food: 12 } },
  { id: 'night',  title: '撑过第一次夜袭',     hint: '天黑后尸潮会围上来',        key: 'night',  need: 1, reward: { material: 30, fuel: 20, medicine: 2 } },
  // ---- 长期目标：营地成型之后的经营与生存 ----
  { id: 'recruit3', title: '营地扩到 3 名幸存者', hint: '蓝点幸存者可以救助招募',    key: 'recruit', need: 3, reward: { material: 30, medicine: 2 } },
  { id: 'infirmary', title: '建造医疗室',         hint: '基地面板花建材建造医疗室',  key: 'infirmary', need: 1, reward: { material: 25, medicine: 3 } },
  { id: 'day5',   title: '存活到第 5 天',        hint: '白天搜刮，夜里守住营地',    key: 'day',    need: 5, reward: { fuel: 40, material: 30 } },
  { id: 'boss',   title: '击杀一只尸王',         hint: '夜袭后期尸王会出现，躲开砸地', key: 'boss', need: 1, reward: { material: 50, medicine: 4, corpse_oil: 15 } },
  { id: 'day10',  title: '存活到第 10 天',       hint: '把营地经营成真正的据点',    key: 'day',    need: 10, reward: { material: 60, fuel: 60, medicine: 5 } },
  // ---- 海岛探索：把 600×600 的外环区划串成长期目标 ----
  { id: 'explore4', title: '勘探 4 处区划', hint: '打开「沙盘」，把车开进未勘探区域', key: 'explore', need: 4, reward: { material: 40, fuel: 30 } },
  { id: 'explore8', title: '勘探 8 处区划', hint: '外环的港口、灯塔与高地都值得跑一趟', key: 'explore', need: 8, reward: { material: 60, fuel: 40, medicine: 2 } },
  { id: 'explore14', title: '走遍全岛 14 处区划', hint: '完成海岛规划沙盘，把所有地标点亮', key: 'explore', need: 14, reward: { material: 90, fuel: 70, medicine: 6 } }
];

const REWARD_ICON = {
  water: '💧', food: '🍖', fuel: '⛽', medicine: '💊', material: '🧱',
  oil: '🛢', noodle: '🍜', corpse_oil: '☠'
};

module.exports = { UI, QUESTS, REWARD_ICON };
