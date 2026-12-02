// 由 worldGen.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { Building } = require('../../entities/building.js');
const { Zombie } = require('../../entities/zombie.js');
const { NPC } = require('../../entities/npc.js');
const { ResourceDrop } = require('../../entities/resource.js');
const { loadLayoutMap } = require('../campLayout.js');
const { loadWorldLayout, saveWorldLayout } = require('../devLayout.js');
const { DEF_PILES } = require('../wildProps.js');
const {
  REGIONS, ROADS, regionAt, terrainAt, randomPointInRegion, distToRoadUV, worldFromUV
} = require('../worldRegions.js');
const { ROT45, mulberry32 } = require('./shared.js');
// ============================================================
// 森林 / 落点校验 / 营地布局与碰撞
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  // ============================================================
  // 森林 / 湖畔 / 村庄的树木
  //  - 树木单独存进 this.trees，不写入开发者布局存档
  //  - 避开公路、营地、建筑与水塘
  // ============================================================
  generateForestTrees() {
    this.trees = [];
    const addTree = (x, y, kind, s) => {
      const u = x + y, v = x - y;
      if (distToRoadUV(u, v).d < 3.2) return false;
      const tl = this.getTileAt(x, y);
      if (!tl || tl.type === 'water' || tl.type === 'mud' || tl.type === 'sea' ||
        tl.type === 'asphalt' || tl.type === 'concrete') return false;
      for (const b of this.buildings) {
        if (Math.abs(b.x - x) < b.size * 0.7 + 0.7 && Math.abs(b.y - y) < b.size * 0.7 + 0.7) return false;
      }
      for (const c of (this.clearings || [])) {
        if (Math.hypot(c.x - x, c.y - y) < c.r) return false;
      }
      this.trees.push({ x, y, kind, s: s || (0.8 + Math.random() * 0.6), phase: Math.random() * 6.283 });
      return true;
    };

    const kinds = ['pine', 'pine', 'pine', 'birch', 'birch', 'deadPine'];

    // 森林：按网格撒树，保证成片但不过密
    const fs = REGIONS[5];
    for (let du = -fs.ru; du <= fs.ru; du += 2.2) {
      for (let dv = -fs.rv; dv <= fs.rv; dv += 2.2) {
        const u = fs.u + du + (Math.random() - 0.5) * 1.6;
        const v = fs.v + dv + (Math.random() - 0.5) * 1.6;
        const k = Math.sqrt(((u - fs.u) / fs.ru) ** 2 + ((v - fs.v) / fs.rv) ** 2);
        if (k > 1.02) continue;
        if (Math.random() < 0.12) continue;
        const p = worldFromUV(u, v);
        if (this.inCamp(p.x, p.y, -3)) continue;
        addTree(p.x, p.y, kinds[Math.floor(Math.random() * kinds.length)]);
      }
    }

    // 村庄周边与湖畔：稀疏大树，给地标当背景
    for (const id of [4, 0]) {
      const rg = REGIONS[id];
      for (let i = 0; i < 90; i++) {
        const p = randomPointInRegion(rg);
        if (Math.random() < 0.55) continue;
        const tl = this.getTileAt(p.x, p.y);
        if (!tl || tl.type === 'water' || tl.type === 'sea') continue;
        addTree(p.x, p.y, Math.random() < 0.6 ? 'birch' : 'deadPine', 0.75 + Math.random() * 0.5);
      }
    }
  },
  // 屏幕包围盒（u/v）判定：真正保证等距视角下不互相压盖
  // 旋转建筑按 45°/任意角放大包围盒，避免斜放后穿模
  canPlaceBuilding(b) {
    // u/v 平面里的实际包围盒：u/v 轴相对世界轴转了 45°，
    // 按真实投影算每根轴的半宽，避免旋转后过度膨胀把整条街廓撑空
    const halfUV = (o) => {
      const rot = (o.rotation || 0) + Math.PI / 4;
      const a = o.sx / 2, bb = o.sy / 2;
      const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot));
      return { u: a * c + bb * s, v: a * s + bb * c };
    };
    const hb = halfUV(b);
    const bu = b.x + b.y, bv = b.x - b.y;
    for (const o of this.buildings) {
      const ho = halfUV(o);
      const ou = o.x + o.y, ov = o.x - o.y;
      if (Math.abs(bu - ou) < hb.u + ho.u + 0.9 &&
        Math.abs(bv - ov) < hb.v + ho.v + 0.9) return false;
    }
    if (this.shelter) {
      const su = this.shelter.x + this.shelter.y, sv = this.shelter.x - this.shelter.y;
      if (Math.abs(bu - su) < hb.u + 5.4 && Math.abs(bv - sv) < hb.v + 5.4) return false;
    }
    return true;
  },
  // ============================================================
  // 营地：规划式布局（屏幕坐标系 u = x+y 纵向，v = x-y 横向）
  //  - 后墙贴着山脚，避难所嵌在山前
  //  - 营地是一块竖长条院落：中央主街从大门直通避难所前广场
  //  - 两侧按功能分区排布固定建筑槽位，不再随机撒建筑
  // ============================================================
  generateCamp() {
    const cx = this.shelter ? this.shelter.x : 0;
    const cy = this.shelter ? this.shelter.y : 0;
    const U0 = -5.0;        // 后墙（紧贴山脚）
    const U1 = 39.0;        // 前墙（大门所在）
    const V = 22.0;         // 横向半径：44 × 44 的正方形营地，向左右各扩 11 格
    const gateV = 0;        // 大门在正前方中央
    const gateHalf = 3.0;

    const W2 = (u, v) => ({ x: cx + (u + v) / 2, y: cy + (u - v) / 2 });
    const gate = W2(U1, gateV);

    this.camp = {
      x: cx, y: cy, uMin: U0, uMax: U1, V, gateV, gateHalf,
      gate,
      corners: [W2(U0, -V), W2(U0, V), W2(U1, V), W2(U1, -V)]
    };

    const segs = [];
    const addSeg = (u1, v1, u2, v2) => {
      if (Math.abs(u2 - u1) < 0.15 && Math.abs(v2 - v1) < 0.15) return;
      const a = W2(u1, v1), b = W2(u2, v2);
      segs.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y });
    };
    // 军事区独立内院：右翼单独围一圈墙，东外墙开侧门（车辆出入口），
    // 靠生活区一侧留一个内院门洞，方便从营内进院。
    const innerU = 5.5;            // 内院后墙
    const innerV = 11.0;           // 内院临生活区的隔断（与军事区色带对齐）
    const sideGateU = 17.4, sideGateHalf = 2.2;   // 东外墙侧门
    const doorU = 17.4, doorHalf = 1.6;           // 内院门洞

    addSeg(U0, -V, U0, V);                     // 后墙（山脚）
    addSeg(U0, -V, U1, -V);                    // 左墙
    addSeg(U0, V, sideGateU - sideGateHalf, V); // 右墙（侧门以北）
    addSeg(sideGateU + sideGateHalf, V, U1, V); // 右墙（侧门以南）
    addSeg(U1, -V, U1, gateV - gateHalf);      // 前墙左段
    addSeg(U1, gateV + gateHalf, U1, V);       // 前墙右段
    addSeg(innerU, innerV, innerU, V);         // 内院后墙
    addSeg(innerU, innerV, doorU - doorHalf, innerV);  // 隔断（门洞以北）
    addSeg(doorU + doorHalf, innerV, U1, innerV);      // 隔断（门洞以南）
    this.fence = segs;

    this.camp.inner = {
      u0: innerU, u1: U1, v0: innerV, v1: V,
      gateU: sideGateU, gateHalf: sideGateHalf,
      doorU: doorU, doorHalf: doorHalf,
      sideGate: W2(sideGateU, V), door: W2(doorU, innerV)
    };

    // 拆分成立柱 + 横杆，供深度排序分件绘制
    this.fencePosts = [];
    for (const s of segs) {
      const len = Math.hypot(s.bx - s.ax, s.by - s.ay);
      const n = Math.max(1, Math.round(len / 1.9));
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n;
        const a = { x: s.ax + (s.bx - s.ax) * t0, y: s.ay + (s.by - s.ay) * t0 };
        const b = { x: s.ax + (s.bx - s.ax) * t1, y: s.ay + (s.by - s.ay) * t1 };
        this.fencePosts.push({ a, b, sort: (a.x + a.y + b.x + b.y) * 50 });
      }
    }
    this.gatePosts = [
      W2(U1, gateV + gateHalf), W2(U1, gateV - gateHalf),
      W2(sideGateU - sideGateHalf, V), W2(sideGateU + sideGateHalf, V)
    ];
    // 自动门：两扇推拉门叶，沿前墙滑向两侧门柱
    this.camp.gateA = W2(U1, gateV - gateHalf);
    this.camp.gateB = W2(U1, gateV + gateHalf);
    this.gateOpen = 0;        // 0 关闭，1 全开
    this.gateFriend = false;  // 挖机/友方是否在门前
    this.gateZombies = 0;     // 门口附近的丧尸数量
    this.gateHold = 0;        // 触发消失后的保持时间
    this.gateLatch = false;   // 长时间停在门口后强制关门，离开门口区域才解除
    this.gateOpenT = 0;       // 本次连续开门时长（用于强制自动关闭）

    // ---- 固定建筑槽位：正方形营地分三大功能区 ----
    //   工业区（左翼 v -16）：工坊 / 仓库 / 炼油厂 / 机修棚
    //   生活区（中轴 |v| 6.4）：宿舍 / 厨房 / 菜园 / 医疗站 / 水塔
    //   军事区（右翼 v 16）：军械库 / 兵营 / 瞭望塔
    //   前哨：左右哨塔夹住大门
    // module 为空表示常驻建筑；否则跟随避难所模块的建造状态显示
    const plan = [
      // 工业区（左翼）
      { id: 'workshop',   kind: 'workshop', u: 9.0,  v: -16.0, module: 'workshop' },
      { id: 'storage',    kind: 'storage',  u: 16.0, v: -16.0, module: 'storage' },
      { id: 'refinery',   kind: 'refinery', u: 23.0, v: -16.0, module: 'refining' },
      { id: 'garage',     kind: 'workshop', u: 30.0, v: -16.0, module: null },
      // 生活区（中轴）
      { id: 'dorm',       kind: 'dorm',     u: 9.0,  v: -6.4, module: null },
      { id: 'kitchen',    kind: 'kitchen',  u: 9.0,  v: 6.4,  module: null },
      { id: 'garden',     kind: 'garden',   u: 17.0, v: -6.4, module: 'garden' },
      { id: 'infirmary',  kind: 'infirmary', u: 17.0, v: 6.4, module: 'infirmary' },
      { id: 'water',      kind: 'water',    u: 25.0, v: 6.4,  module: null },
      // 军事区（右翼）
      { id: 'armory',     kind: 'storage',  u: 9.0,  v: 16.0, module: null },
      { id: 'barracks',   kind: 'dorm',     u: 17.0, v: 16.0, module: null },
      { id: 'watchtower', kind: 'guard',    u: 25.0, v: 16.0, module: null },
      // 前哨
      { id: 'guardL',     kind: 'guard',    u: 36.4, v: -5.2, module: null },
      { id: 'guardR',     kind: 'guard',    u: 36.4, v: 5.2,  module: null },
      // 后勤保障区（左翼外侧）：温室 / 蓄水 / 净水 / 发电
      { id: 'greenhouse', kind: 'greenhouse', u: 9.0,  v: -10.5, module: 'greenhouse' },
      { id: 'cistern',    kind: 'cistern',    u: 16.0, v: -10.5, module: 'cistern' },
      { id: 'purifier',   kind: 'purifier',   u: 23.0, v: -10.5, module: 'purifier' },
      { id: 'generator',  kind: 'generator',  u: 30.0, v: -10.5, module: 'generator' },
      // 情报与善后区（右翼内院后排）：通信 / 维修 / 警戒 / 停尸
      { id: 'radio',      kind: 'radio',      u: 9.0,  v: 19.5,  module: 'radioTower' },
      { id: 'repair',     kind: 'repair',     u: 16.0, v: 19.5,  module: 'repairShop' },
      { id: 'kennel',     kind: 'kennel',     u: 23.0, v: 19.5,  module: 'kennel' },
      { id: 'morgue',     kind: 'morgue',     u: 30.0, v: 19.5,  module: 'morgue' },
      // 门口防御工事与城墙加固
      { id: 'defense',    kind: 'defense',    u: 36.4, v: -16.0, module: 'defense' },
      { id: 'wall',       kind: 'wall',       u: 36.4, v: 16.0,  module: 'wall' }
    ];
    // 玩家在“布局编辑器”里保存过的位置优先（没存过的沿用默认槽位）
    const savedLayout = loadLayoutMap();
    this.campStructures = plan.map((s) => {
      const saved = savedLayout[s.id];
      const u = (saved && isFinite(saved.u)) ? saved.u : s.u;
      const v = (saved && isFinite(saved.v)) ? saved.v : s.v;
      const rot = (saved && isFinite(saved.rot)) ? saved.rot : (s.rot || 0);
      const p = W2(u, v);
      return Object.assign({}, s, { u: u, v: v, rot: rot, x: p.x, y: p.y, sort: (p.x + p.y) * 100 + 4 });
    });
    // 营地固定加油点：大门内侧，油泵 + 指示牌
    this.fuelPoint = W2(33.2, -4.6);
  },
  // 旋转一座营地建筑（90° 一步），朝向存进布局
  rotateStructure(s, delta) {
    if (!s) return;
    s.rot = ((s.rot || 0) + delta) % (Math.PI * 2);
    if (s.rot < 0) s.rot += Math.PI * 2;
  },
  // 移动一座营地建筑（布局编辑器用），同步世界坐标与绘制排序
  moveStructure(s, u, v) {
    const c = this.camp;
    if (!c || !s) return;
    s.u = u;
    s.v = v;
    s.x = c.x + (u + v) / 2;
    s.y = c.y + (u - v) / 2;
    s.sort = (s.x + s.y) * 100 + 4;
  },
  // 把 Storage 里的营地布局再套用一次（重开 / 读档兜底，只改位置与朝向）
  applySavedCampLayout() {
    const saved = loadLayoutMap();
    if (!saved || !this.campStructures || !this.campStructures.length) return false;
    let n = 0;
    for (const s of this.campStructures) {
      const it = saved[s.id];
      if (!it || !isFinite(it.u) || !isFinite(it.v)) continue;
      this.moveStructure(s, it.u, it.v);
      s.rot = isFinite(it.rot) ? it.rot : 0;
      n++;
    }
    return n > 0;
  },
  // 槽位是否已建造
  structureBuilt(s) {
    if (!s.module) return true;
    const sh = this.shelter;
    return !!(sh && sh.modules && sh.modules[s.module] && sh.modules[s.module].built);
  },
  // 某点是否在营地内（shrink > 0 向内收缩；负数向外扩张）
  inCamp(x, y, shrink) {
    const c = this.camp;
    if (!c) return false;
    const du = (x - c.x) + (y - c.y);
    const dv = (x - c.x) - (y - c.y);
    const s = shrink || 0;
    return du > c.uMin + s && du < c.uMax - s && Math.abs(dv) < c.V - s;
  },
  // 栅栏碰撞：把实体推离每一段栅栏
  resolveFence(e, radius) {
    if (!this.fence || !this.fence.length) return;
    for (const s of this.fence) {
      const abx = s.bx - s.ax, aby = s.by - s.ay;
      const len2 = abx * abx + aby * aby || 1;
      let t = ((e.x - s.ax) * abx + (e.y - s.ay) * aby) / len2;
      t = t < 0 ? 0 : (t > 1 ? 1 : t);
      const cx = s.ax + abx * t, cy = s.ay + aby * t;
      let dx = e.x - cx, dy = e.y - cy;
      let d = Math.sqrt(dx * dx + dy * dy);
      if (d >= radius) continue;
      if (d < 1e-4) { dx = 1; dy = 0; d = 1; }
      const push = radius - d;
      e.x += (dx / d) * push;
      e.y += (dy / d) * push;
    }
  },
  // 点是否落在建筑占地内（支持旋转），用于刷怪/摆放避让
  pointInBuilding(x, y, pad) {
    const p = pad || 0;
    if (!this.buildings) return false;
    for (const b of this.buildings) {
      if (b.isSolid && !b.isSolid()) continue;
      if (!b.sx || !b.sy) continue;
      const rot = -(b.rotation || 0);
      const dx = x - b.x, dy = y - b.y;
      const cs = Math.cos(rot), sn = Math.sin(rot);
      const lx = dx * cs - dy * sn;
      const ly = dx * sn + dy * cs;
      if (Math.abs(lx) < b.sx / 2 + p && Math.abs(ly) < b.sy / 2 + p) return true;
    }
    return false;
  },
  // 建筑碰撞：把实体推出建筑占地（支持旋转楼体）
  // 角色一旦走进楼内，中心点排序会让它后画而盖在墙/屋顶上，形成穿帮
  resolveBuildings(e, radius) {
    if (!this.buildings || !this.buildings.length) return;
    const R = radius || 0.4;
    for (const b of this.buildings) {
      if (b.isSolid && !b.isSolid()) continue;
      if (!b.sx || !b.sy) continue;
      // 旋转/尺寸缓存：同一栋楼的 cos/sin 与外接半宽只算一次，
      // 实体每帧只做两次比较就能排除掉绝大多数建筑（结果与逐栋旋转计算完全一致）
      const rotv = b.rotation || 0;
      let c = b._rotCache;
      if (!c || c.rot !== rotv || c.sx !== b.sx || c.sy !== b.sy) {
        const cr = Math.cos(rotv), sr = Math.sin(rotv);
        c = b._rotCache = {
          rot: rotv, sx: b.sx, sy: b.sy, cos: cr, sin: sr,
          ex: (Math.abs(cr) * b.sx + Math.abs(sr) * b.sy) / 2,
          ey: (Math.abs(sr) * b.sx + Math.abs(cr) * b.sy) / 2
        };
      }
      const dx = e.x - b.x, dy = e.y - b.y;
      const bx = c.ex + R, by = c.ey + R;
      if (dx > bx || dx < -bx || dy > by || dy < -by) continue;
      const rot = -(b.rotation || 0);
      const cs = c.cos, sn = -c.sin;
      const lx = dx * cs - dy * sn;
      const ly = dx * sn + dy * cs;
      // 局部 AABB 外扩半径，取最小穿透方向推出
      const ox = b.sx / 2 + R - Math.abs(lx);
      const oy = b.sy / 2 + R - Math.abs(ly);
      if (ox <= 0 || oy <= 0) continue;
      let px = 0, py = 0;
      if (ox < oy) px = lx >= 0 ? ox : -ox;
      else py = ly >= 0 ? oy : -oy;
      // 局部推出量转回世界坐标
      const wc = c.cos, ws = c.sin;
      e.x += px * wc - py * ws;
      e.y += px * ws + py * wc;
    }
  }
    });
  }
};
