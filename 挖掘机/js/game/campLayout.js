// ============================================================
// 营地布局：默认方案 + 玩家自定义摆放（配合游戏内布局编辑器）
// ------------------------------------------------------------
// 坐标用营地的屏幕坐标系（和栅栏、主街、山脊同一套）：
//   u = x + y   纵向：uMin 是贴山的后墙，uMax 是大门
//   v = x - y   横向：v = 0 是主街
// 玩家拖动建筑后，[{id,u,v}] 会存进抖音 Storage / localStorage，
// 下次进游戏由 world.generateCamp() 自动套用。
// ============================================================
const STORAGE_KEY = 'moyu_camp_layout_v4';

// 营地可用范围（world.generateCamp 用同一套数字）
// 正方形营地：44 × 44（屏幕上是 44×44 的等距正方形）
const CAMP_BOUNDS = {
  uMin: -5.0,
  uMax: 39.0,
  V: 22.0,
  streetV: 2.8,     // 主街净空：建筑中心 |v| 必须大于它
  plazaU: 6.4       // 避难所前广场净空：建筑中心 u 必须大于它
};

// 默认布局（“恢复默认”用的也是这份）
// 三大功能区：工业区（左翼）→ 生活区（中轴）→ 军事区（右翼），双哨塔守门
const DEFAULT_LAYOUT = [
  { id: 'workshop',   name: '工坊',   u: 9.0,  v: -16.0, w: 2.2, d: 1.7 },
  { id: 'storage',    name: '仓库',   u: 16.0, v: -16.0, w: 2.2, d: 1.7 },
  { id: 'refinery',   name: '炼油厂', u: 23.0, v: -16.0, w: 2.2, d: 1.7 },
  { id: 'garage',     name: '机修棚', u: 30.0, v: -16.0, w: 2.2, d: 1.7 },
  { id: 'dorm',       name: '宿舍',   u: 9.0,  v: -6.4,  w: 2.2, d: 1.7 },
  { id: 'kitchen',    name: '厨房',   u: 9.0,  v: 6.4,   w: 2.2, d: 1.7 },
  { id: 'garden',     name: '菜园',   u: 17.0, v: -6.4,  w: 2.2, d: 1.7 },
  { id: 'infirmary',  name: '医疗站', u: 17.0, v: 6.4,   w: 2.2, d: 1.7 },
  { id: 'water',      name: '水塔',   u: 25.0, v: 6.4,   w: 2.2, d: 1.7 },
  { id: 'armory',     name: '军械库', u: 9.0,  v: 16.0,  w: 2.2, d: 1.7 },
  { id: 'barracks',   name: '兵营',   u: 17.0, v: 16.0,  w: 2.2, d: 1.7 },
  { id: 'watchtower', name: '瞭望塔', u: 25.0, v: 16.0,  w: 0.9, d: 0.9 },
  { id: 'guardL',     name: '左哨塔', u: 36.4, v: -5.2,  w: 0.9, d: 0.9 },
  { id: 'guardR',     name: '右哨塔', u: 36.4, v: 5.2,   w: 0.9, d: 0.9 },
  // 后勤保障区（左翼外侧）：种植 / 储水 / 净水 / 发电
  { id: 'greenhouse', name: '温室大棚', u: 9.0,  v: -10.5, w: 2.2, d: 1.7 },
  { id: 'cistern',    name: '蓄水池',   u: 16.0, v: -10.5, w: 2.2, d: 1.7 },
  { id: 'purifier',   name: '净水站',   u: 23.0, v: -10.5, w: 2.2, d: 1.7 },
  { id: 'generator',  name: '发电机房', u: 30.0, v: -10.5, w: 2.2, d: 1.7 },
  // 情报与善后区（右翼内院后排）：通信 / 维修 / 警戒 / 停尸
  { id: 'radio',      name: '无线电塔', u: 9.0,  v: 19.5,  w: 2.2, d: 1.7 },
  { id: 'repair',     name: '修理厂',   u: 16.0, v: 19.5,  w: 2.2, d: 1.7 },
  { id: 'kennel',     name: '犬舍',     u: 23.0, v: 19.5,  w: 2.2, d: 1.7 },
  { id: 'morgue',     name: '停尸房',   u: 30.0, v: 19.5,  w: 2.2, d: 1.7 },
  // 门口防御工事与城墙加固
  { id: 'defense',    name: '防御工事', u: 36.4, v: -16.0, w: 2.2, d: 1.7 },
  { id: 'wall',       name: '加固城墙', u: 36.4, v: 16.0,  w: 2.2, d: 1.7 }
];

function defaultOf(id) {
  for (let i = 0; i < DEFAULT_LAYOUT.length; i++) {
    if (DEFAULT_LAYOUT[i].id === id) return DEFAULT_LAYOUT[i];
  }
  return null;
}

// u/v → 相对营地中心的世界偏移
function uvToWorld(u, v) { return { x: (u + v) / 2, y: (u - v) / 2 }; }

// 能否把这个建筑放在 (u,v)：返回 null 表示可以，否则返回原因
// list 是当前所有建筑 [{id,u,v,w,d}]
function validatePlacement(id, u, v, list) {
  const b = CAMP_BOUNDS;
  let w = 2.2, d = 1.7;
  if (list) {
    for (const o of list) if (o.id === id) { w = o.w || w; d = o.d || d; break; }
  }
  const margin = w / 2 + 0.25;
  if (u < b.uMin + margin) return '太靠后墙了';
  if (u > b.uMax - margin) return '挡到大门了';
  if (Math.abs(v) > b.V - margin) return '压到栅栏了';
  if (u < b.plazaU) return '避难所前广场要留空';
  if (Math.abs(v) < b.streetV) return '主街要留出来';

  if (list) {
    const self = uvToWorld(u, v);
    for (const o of list) {
      if (o.id === id) continue;
      const p = uvToWorld(o.u, o.v);
      const dist = Math.hypot(self.x - p.x, self.y - p.y);
      const small = (w < 1.5) || ((o.w || 2.2) < 1.5);
      const need = small ? 1.45 : 2.0;
      if (dist < need) return '和「' + (o.name || o.id) + '」挤在一起了';
    }
  }
  return null;
}

function readRaw() {
  try {
    if (typeof tt !== 'undefined' && tt.getStorageSync) {
      const s = tt.getStorageSync(STORAGE_KEY);
      if (s) return typeof s === 'string' ? JSON.parse(s) : s;
    }
    if (typeof localStorage !== 'undefined') {
      const s = localStorage.getItem(STORAGE_KEY);
      if (s) return JSON.parse(s);
    }
  } catch (e) { /* 存储不可用时忽略 */ }
  return null;
}

// 读取玩家保存的布局：{ id: {u,v} }
function loadLayoutMap() {
  const raw = readRaw();
  const out = {};
  if (!raw || !raw.length) return out;
  for (let i = 0; i < raw.length; i++) {
    const it = raw[i];
    if (!it || !it.id) continue;
    if (!isFinite(it.u) || !isFinite(it.v)) continue;
    out[it.id] = { u: it.u, v: it.v, rot: isFinite(it.rot) ? it.rot : 0 };
  }
  return out;
}

// 保存：list 为 [{id,u,v}]
function saveLayoutList(list) {
  const data = [];
  for (let i = 0; i < list.length; i++) {
    data.push({
      id: list[i].id,
      u: Math.round(list[i].u * 100) / 100,
      v: Math.round(list[i].v * 100) / 100,
      rot: Math.round((list[i].rot || 0) * 1000) / 1000
    });
  }
  const s = JSON.stringify(data);
  try {
    if (typeof tt !== 'undefined' && tt.setStorageSync) { tt.setStorageSync(STORAGE_KEY, s); return true; }
    if (typeof localStorage !== 'undefined') { localStorage.setItem(STORAGE_KEY, s); return true; }
  } catch (e) { /* ignore */ }
  return false;
}

function clearSavedLayout() {
  try {
    if (typeof tt !== 'undefined' && tt.removeStorageSync) tt.removeStorageSync(STORAGE_KEY);
    if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEY);
  } catch (e) { /* ignore */ }
}

module.exports = {
  DEFAULT_LAYOUT,
  defaultOf,
  validatePlacement,
  loadLayoutMap,
  saveLayoutList,
  clearSavedLayout
};
