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
// 营地防御 / 公路 / 荒野摆件
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  // ============================================================
  // 营地防御堆垛：沿铁丝网内外侧交错堆放沙袋、杂物与废弃物件
  //  - 贴墙 0.6~0.9 单位，外侧略松，营造“堆满”的防御感
  //  - 大门两侧留空，不影响车辆进出
  //  - 纯装饰，不参与碰撞 / 采集
  // ============================================================
  generateCampDefenses() {
    const c = this.camp;
    if (!c || !this.fence || !this.fence.length) return 0;
    const kinds = ['sandbagWall', 'sandbagWall', 'sandbagWall', 'sandbagWall', 'junkPile',
      'crateStack', 'tireStack', 'barrelCluster', 'carHull'];
    const near = (list, x, y, dist) => {
      for (const it of list) {
        if (Math.hypot(it.x - x, it.y - y) < dist) return true;
      }
      return false;
    };
    const gatePosts = this.gatePosts || [];
    let added = 0;

    const place = (x, y, rot, inner) => {
      // 大门口与门柱附近留出通道
      for (const g of gatePosts) {
        if (Math.hypot(g.x - x, g.y - y) < 1.5) return;
      }
      // 不压到营地建筑 / 避难所 / 荒野建筑 / 已有道具
      if (near(this.campStructures, x, y, 1.8)) return;
      if (this.shelter && Math.hypot(this.shelter.x - x, this.shelter.y - y) < 4.0) return;
      if (near(this.buildings, x, y, 2.2)) return;
      for (const p of this.props) {
        if (p.defense && Math.hypot(p.x - x, p.y - y) < 0.9) return;
      }
      for (const p of this.props) {
        if (Math.hypot(p.x - x, p.y - y) < 1.05) return;
      }
      const kind = kinds[Math.floor(Math.random() * kinds.length)];
      const def = DEF_PILES[kind];
      this.props.push({
        x, y, kind,
        s: def ? def.s : 0.9,
        rot: rot,
        ang: 0,
        defense: true,
        protected: true
      });
      added++;
      // 外侧再补一小堆零碎，内侧保持通畅
      if (!inner && Math.random() < 0.5) {
        const jx = x + (Math.random() - 0.5) * 0.7;
        const jy = y + (Math.random() - 0.5) * 0.7;
        if (!near(this.props, jx, jy, 0.95)) {
          const jk = Math.random() < 0.6 ? 'junkPile' : 'tireStack';
          const jd = DEF_PILES[jk];
          this.props.push({
            x: jx, y: jy,
            kind: jk,
            s: jd ? jd.s : 0.85,
            rot: rot,
            ang: 0,
            defense: true,
            protected: true,
            defense: true
          });
          added++;
        }
      }
    };

    for (const seg of this.fence) {
      const dx = seg.bx - seg.ax, dy = seg.by - seg.ay;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const rot = Math.atan2(uy, ux);
      // 法线指向营地内部
      let nx = -uy, ny = ux;
      const mx = (seg.ax + seg.bx) * 0.5, my = (seg.ay + seg.by) * 0.5;
      if ((c.x - mx) * nx + (c.y - my) * ny < 0) { nx = -nx; ny = -ny; }

      let t = 0.55 + Math.random() * 0.5;
      while (t < len - 0.5) {
        // 内侧：整齐一排，贴墙更近
        const offIn = 0.5 + Math.random() * 0.14;
        place(seg.ax + ux * t + nx * offIn, seg.ay + uy * t + ny * offIn, rot, true);
        // 外侧：错开半个间隔再放，稍远一点
        if (Math.random() < 0.85) {
          const t2 = t + 0.95;
          if (t2 < len - 0.5) {
            const offOut = 0.54 + Math.random() * 0.24;
            place(seg.ax + ux * t2 - nx * offOut, seg.ay + uy * t2 - ny * offOut, rot, false);
          }
        }
        t += 1.35 + Math.random() * 0.7;
      }
    }
    return added;
  },
  // ============================================================
  // 营地外围防御细节：蛇腹铁丝网 / 木路障 / 拒马 / 隔离墩 / 栅栏挂件
  //  - 拉在沙袋堆外侧，形成第二道防线
  //  - 栅栏网面上挂警示牌与铁皮补丁
  //  - 大门正前方保持净空，只在两侧做引导
  // ============================================================
  generateCampBarriers() {
    const c = this.camp;
    if (!c || !this.fence || !this.fence.length) return 0;
    const W2 = (u, v) => ({ x: c.x + (u + v) / 2, y: c.y + (u - v) / 2 });
    const gatePosts = this.gatePosts || [];
    let added = 0;
    const add = (x, y, kind, rot, minDist, sortBoost) => {
      // 大门口与门柱附近留出通道
      for (const g of gatePosts) {
        if (Math.hypot(g.x - x, g.y - y) < 2.0) return false;
      }
      if (this.shelter && Math.hypot(this.shelter.x - x, this.shelter.y - y) < 3.6) return false;
      for (const st of this.campStructures) {
        if (Math.hypot(st.x - x, st.y - y) < 1.6) return false;
      }
      for (const b of this.buildings) {
        if (Math.hypot(b.x - x, b.y - y) < 2.0) return false;
      }
      for (const p of this.props) {
        if (Math.hypot(p.x - x, p.y - y) < minDist) return false;
      }
      const def = DEF_PILES[kind];
      const o = { x, y, kind, s: def ? def.s : 1, rot, ang: 0, defense: true, protected: true };
      if (sortBoost) o.sort = (x + y) * 100 + sortBoost;
      this.props.push(o);
      added++;
      return true;
    };

    for (const seg of this.fence) {
      const dx = seg.bx - seg.ax, dy = seg.by - seg.ay;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const rot = Math.atan2(uy, ux);
      let nx = -uy, ny = ux;
      const mx = (seg.ax + seg.bx) * 0.5, my = (seg.ay + seg.by) * 0.5;
      if ((c.x - mx) * nx + (c.y - my) * ny < 0) { nx = -nx; ny = -ny; }

      // 第二道防线：蛇腹铁丝网 / 木路障，间隔拉开
      for (let t = 1.8; t < len - 1.0; t += 3.1 + Math.random() * 2.7) {
        const wire = Math.random() < 0.62;
        const off = wire ? 1.5 + Math.random() * 0.4 : 2.2 + Math.random() * 0.45;
        add(seg.ax + ux * t - nx * off, seg.ay + uy * t - ny * off,
          wire ? 'razorWire' : 'woodBarricade', rot, wire ? 0.6 : 1.0);
      }
      // 栅栏网面挂件：警示牌 / 铁皮补丁
      for (let t = 2.4 + Math.random() * 2.5; t < len - 0.8; t += 6.5 + Math.random() * 3.5) {
        const kind = Math.random() < 0.42 ? 'fenceSign' : 'fencePatch';
        add(seg.ax + ux * t + nx * 0.15, seg.ay + uy * t + ny * 0.15, kind, rot, 0.45, 160);
      }
    }

    // 四角外侧：反坦克拒马
    for (const cn of (c.corners || [])) {
      const dx = cn.x - c.x, dy = cn.y - c.y;
      const d = Math.hypot(dx, dy) || 1;
      add(cn.x + dx / d * 2.35, cn.y + dy / d * 2.35, 'hedgehog',
        Math.atan2(dy, dx) + 0.5, 0.75);
    }

    // 大门外两侧：隔离墩 + 拒马，形成引导口（中央保持净空）
    const guides = [
      ['jerseyBarrier', 4.3], ['jerseyBarrier', -4.3],
      ['hedgehog', 5.6], ['hedgehog', -5.6]
    ];
    for (const g of guides) {
      for (const u of [42.6, 44.4, 46.2]) {
        const pt = W2(u, g[1]);
        if (add(pt.x, pt.y, g[0], Math.atan2(-0.5, 0.5), 0.7)) break;
      }
    }
    return added;
  },
  // ============================================================
  // 营地内部装饰：主街路灯、中央广场、各功能区堆放物、门口岗亭
  //  - 全部避开主街中心线，车辆进出不挡路（道具本身不参与碰撞）
  // ============================================================
  generateCampDecor() {
    const c = this.camp;
    if (!c) return 0;
    const W2 = (u, v) => ({ x: c.x + (u + v) / 2, y: c.y + (u - v) / 2 });
    let added = 0;

    const add = (u, v, kind, s, rot) => {
      const p = W2(u, v);
      if (p.x + p.y < -4) return false;
      for (const st of this.campStructures) {
        if (Math.hypot(st.x - p.x, st.y - p.y) < 1.55) return false;
      }
      if (this.shelter && Math.hypot(this.shelter.x - p.x, this.shelter.y - p.y) < 3.1) return false;
      for (const g of (this.gatePosts || [])) {
        if (Math.hypot(g.x - p.x, g.y - p.y) < 1.2) return false;
      }
      for (const o of this.props) {
        if (Math.hypot(o.x - p.x, o.y - p.y) < 0.85) return false;
      }
      this.props.push({
        x: p.x, y: p.y, kind,
        s: s == null ? 1 : s,
        rot: rot == null ? Math.atan2(1, 0) : rot,
        ang: 0,
        protected: true
      });
      added++;
      return true;
    };

    // 主街两侧的路灯，从门口一直排到避难所前
    for (const u of [8, 15, 22, 29, 36]) {
      add(u, -2.45, 'campLamp', 1);
      add(u, 2.45, 'campLamp', 1);
    }

    // 中央广场：火桶、木箱、轮胎、木板，形成营地的生活重心
    add(20.0, -4.4, 'fireBarrel', 1.05);
    add(21.6, -3.6, 'crateStack', 0.85);
    add(21.0, 4.2, 'tireStack', 0.95);
    add(18.8, 4.4, 'planks', 1.0, 0.4);

    // 生活区：晾衣绳、破帐篷、水桶
    add(13.0, -4.6, 'clothesline', 1.0, 0.1);
    add(13.2, 4.8, 'tentCamp', 0.9, 0.3);
    add(21.2, 5.0, 'barrelCluster', 0.9);
    add(8.0, 4.4, 'barrel', 1.0);

    // 工业区（左翼）：集装箱、油桶阵、管材、轮胎堆
    add(12.4, -12.6, 'container', 1.0, 0.0);
    add(9.2, -19.6, 'crateStack', 1.0);
    add(16.2, -19.8, 'planks', 1.1, 0.5);
    add(23.4, -19.6, 'barrelCluster', 1.0);
    add(29.6, -19.8, 'tireStack', 1.0);
    add(33.0, -12.4, 'barrelCluster', 0.9);
    add(26.6, -12.2, 'planks', 0.9, 1.2);
    add(19.4, -12.4, 'tireStack', 0.9);

    // 军事区（右翼）：沙袋墙、弹药箱、拒马、帐篷、探照灯
    add(9.4, 12.4, 'sandbagWall', 1.0, Math.PI / 4);
    add(17.2, 12.2, 'sandbagWall', 1.0, Math.PI / 4);
    add(12.4, 19.6, 'crateStack', 1.0);
    add(20.4, 19.8, 'barrelCluster', 0.9);
    add(26.4, 19.6, 'hedgehog', 0.9);
    add(30.2, 12.6, 'tentCamp', 1.0, 0.6);
    add(23.0, 12.4, 'ammoBox', 1.0);
    add(33.0, 16.0, 'hedgehog', 0.9);
    // 内院东侧门：沙袋工事与照明
    add(20.4, 20.4, 'sandbagWall', 1.0, Math.PI / 4);
    add(14.6, 20.6, 'hedgehog', 0.95);
    add(11.4, 20.8, 'barrelCluster', 0.9);
    // 内院院内：集装箱仓、弹药堆、待修军车
    add(33.2, 20.4, 'container', 1.0, 0.0);
    add(6.4, 20.2, 'crateStack', 0.95);
    add(31.2, 12.4, 'wreck', 0.95, 1.1);

    // 大门内侧：岗亭沙袋与两侧引导
    add(37.4, -4.4, 'sandbagWall', 1.0, Math.PI / 4);
    add(37.4, 4.4, 'sandbagWall', 1.0, Math.PI / 4);
    add(36.9, 0.0, 'campSign', 1.0);

    // 停放在营地里的车辆
    add(13.4, 5.4, 'wreck', 0.95, 0.35);
    add(14.2, -4.2, 'motorcycle', 0.9, -0.4);

    return added;
  },
  // 套用开发者模式保存的荒野摆放
  // opts.freshProps = true 时只取建筑与摆件结构，场景杂物沿用新地图的干净生成（重开用）
  applyDevLayout(opts) {
    const freshProps = !!(opts && opts.freshProps);
    const data = loadWorldLayout();
    if (!data) return false;

    if (Array.isArray(data.buildings)) {
      const generated = this.buildings;
      const list = data.buildings.map((it) => {
        if (!it || !it.type) return null;
        const b = new Building(it.x, it.y, it.type);
        b.searched = !!it.searched;
        if (isFinite(it.rot)) b.rotation = it.rot;
        if (typeof it.hp === 'number' && it.hp > 0) b.hp = Math.min(it.hp, b.maxHp);
        return b;
      }).filter(Boolean);
      this.buildings = list;
      // 旧版荒野布局没有外环区划：把新生成的外环地标补回去
      for (const b of generated) {
        if (b.zone !== 'outer') continue;
        if (list.some(o => Math.hypot(o.x - b.x, o.y - b.y) < 3.2)) continue;
        list.push(b);
      }

      // 老的自定义荒野布局里缺少的新建筑：按类型逐个补齐并回写，保证版本更新能看到新内容
      const NEW_TYPES = [
        'clinic', 'rest_stop', 'pesticide_depot', 'pipe_node', 'fuel_cistern', 'school_bus',
        'water_tower', 'supply_truck', 'comms_tower', 'drive_in', 'rail_yard',
        'solar_farm', 'wind_pump', 'checkpoint', 'concrete_plant',
        'suspension_bridge', 'bunker', 'refinery', 'dam_gate'
      ];
      const present = {};
      for (const b of list) present[b.type] = true;
      const missing = NEW_TYPES.filter(t => !present[t]);
      if (missing.length) {
        for (const b of generated) {
          if (missing.indexOf(b.type) < 0) continue;
          if (list.some(o => Math.hypot(o.x - b.x, o.y - b.y) < 3.2)) continue;
          list.push(b);
        }
        try {
          saveWorldLayout(Object.assign({}, data, {
            buildings: list.map(b => ({
              type: b.type,
              x: Math.round(b.x * 100) / 100,
              y: Math.round(b.y * 100) / 100,
              searched: !!b.searched,
              hp: b.hp,
              rot: Math.round((b.rotation || 0) * 1000) / 1000
            }))
          }));
        } catch (e) { /* 存储不可用时不阻断游戏 */ }
      }
    }

    if (Array.isArray(data.props) && !freshProps) {
      const savedProps = data.props.map((it) => {
        if (!it || !it.kind) return null;
        return {
          x: it.x, y: it.y, kind: it.kind,
          s: isFinite(it.s) ? it.s : 1,
          rot: isFinite(it.rot) ? it.rot : 0,
          ang: isFinite(it.ang) ? it.ang : 0
        };
      }).filter(Boolean);
      // 新世界生成的资源节点属于玩法资源（重开后应按新地图重新生长），
      // 不能被开发者摆放覆盖掉，逐个补回 props，保证能渲染也能被采集
      for (const n of (this.resourceNodes || [])) {
        if (savedProps.some(o => Math.hypot(o.x - n.x, o.y - n.y) < 0.6)) continue;
        savedProps.push(n);
      }
      this.props = savedProps;
    }

    if (Array.isArray(data.resourceDrops)) {
      // 存档只记录开发者手动摆放的掉落；地图自带的初始掉落不能因此被清空，
      // 按位置去重后合并（重开后荒野里仍然有掉落，不会变成 0）
      for (let i = 0; i < data.resourceDrops.length; i++) {
        const it = data.resourceDrops[i];
        if (!it || !it.type) continue;
        const near = this.resourceDrops.some(d => d && Math.hypot(d.x - it.x, d.y - it.y) < 0.6);
        if (near) continue;
        const d = new ResourceDrop(it.x, it.y, it.type, Math.max(1, it.amount || 1));
        d.x = it.x;
        d.y = it.y;
        d.dev = true;
        this.resourceDrops.push(d);
      }
    }
    return true;
  },
  // ============================================================
  // 公路网：u/v 屏幕坐标里的主干道 + 各分区支路
  //  - 中央大道从营地大门直通旧城区与工业区
  //  - 支路分别通往望沙镇、枯木森林、青禾村、月牙湖、军事禁区
  // ============================================================
  buildRoads() {
    const W2 = (u, v) => ({ x: u / 2 + v / 2, y: u / 2 - v / 2 });
    this.roads = ROADS.map((rd) => {
      const a = W2(rd.u1, rd.v1), b = W2(rd.u2, rd.v2);
      return {
        id: rd.id, name: rd.name, kind: rd.kind,
        a, b, w: rd.w,
        u1: rd.u1, v1: rd.v1, u2: rd.u2, v2: rd.v2,
        crossings: rd.crossings || null
      };
    });
  },
  // 公路：柏油国道 / 土路，带中心线、车辙与城区路口斑马线
  renderWastelandRoads(r) {
    if (!this.roads || !this.roads.length) return;
    const ctx = r.ctx;
    const W = r.width, H = r.height;
    for (const rd of this.roads) {
      const du = rd.u2 - rd.u1, dv = rd.v2 - rd.v1;
      const L = Math.hypot(du, dv) || 1;
      const half = rd.w / 2;
      const pux = -dv / L * half, puv = du / L * half;
      const P = (u, v) => r.worldToScreen(u / 2 + v / 2, u / 2 - v / 2, 0);
      const c1 = P(rd.u1 + pux, rd.v1 + puv);
      const c2 = P(rd.u2 + pux, rd.v2 + puv);
      const c3 = P(rd.u2 - pux, rd.v2 - puv);
      const c4 = P(rd.u1 - pux, rd.v1 - puv);
      const minX = Math.min(c1.x, c2.x, c3.x, c4.x), maxX = Math.max(c1.x, c2.x, c3.x, c4.x);
      const minY = Math.min(c1.y, c2.y, c3.y, c4.y), maxY = Math.max(c1.y, c2.y, c3.y, c4.y);
      if (maxX < -50 || minX > W + 50 || maxY < -50 || minY > H + 50) continue;

      const dirt = rd.kind === 'dirt';
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(c1.x, c1.y);
      ctx.lineTo(c2.x, c2.y);
      ctx.lineTo(c3.x, c3.y);
      ctx.lineTo(c4.x, c4.y);
      ctx.closePath();
      ctx.fillStyle = dirt ? 'rgba(132,104,70,0.78)' : 'rgba(74,72,68,0.92)';
      ctx.fill();
      ctx.strokeStyle = dirt ? 'rgba(96,74,48,0.5)' : 'rgba(44,43,40,0.6)';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      if (!dirt) {
        // 车道边缘线
        ctx.strokeStyle = 'rgba(226,220,200,0.28)';
        ctx.lineWidth = 1.4;
        for (const s of [-1, 1]) {
          const a = P(rd.u1 + pux * 0.72 * s, rd.v1 + puv * 0.72 * s);
          const b = P(rd.u2 + pux * 0.72 * s, rd.v2 + puv * 0.72 * s);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        // 中央虚线
        ctx.setLineDash && ctx.setLineDash([10, 12]);
        ctx.strokeStyle = 'rgba(238,226,198,0.55)';
        ctx.lineWidth = 2;
        const m1 = P(rd.u1, rd.v1), m2 = P(rd.u2, rd.v2);
        ctx.beginPath();
        ctx.moveTo(m1.x, m1.y);
        ctx.lineTo(m2.x, m2.y);
        ctx.stroke();
        ctx.setLineDash && ctx.setLineDash([]);
        // 裂缝
        ctx.strokeStyle = 'rgba(30,28,26,0.32)';
        ctx.lineWidth = 1;
        for (let k = 1; k < 7; k++) {
          const t = k / 7;
          const u = rd.u1 + du * t, v = rd.v1 + dv * t;
          const p1 = P(u, v);
          const p2 = P(u + pux * 0.6, v + puv * 0.6);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }
      } else {
        // 土路车辙
        ctx.strokeStyle = 'rgba(92,70,46,0.42)';
        ctx.lineWidth = 2;
        for (const s of [-1, 1]) {
          const a = P(rd.u1 + pux * 0.38 * s, rd.v1 + puv * 0.38 * s);
          const b = P(rd.u2 + pux * 0.38 * s, rd.v2 + puv * 0.38 * s);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }

      // 城区路口的斑马线
      if (rd.crossings && rd.crossings.length) {
        ctx.fillStyle = 'rgba(232,228,214,0.5)';
        for (const cu of rd.crossings) {
          for (let cv = -half + 0.7; cv < half - 0.4; cv += 1.5) {
            const a = P(cu - 0.8, cv), b = P(cu + 0.8, cv);
            const c = P(cu + 0.8, cv + 0.75), d = P(cu - 0.8, cv + 0.75);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.lineTo(c.x, c.y);
            ctx.lineTo(d.x, d.y);
            ctx.closePath();
            ctx.fill();
          }
        }
      }
      ctx.restore();
    }
  },
  // ============================================================
  // 荒野建筑：按真实聚落逻辑生成
  //  旧城区：方格街廓 + 核心商圈 + 住宅外圈 + 工业边缘，空地留白
  //  望沙镇：一条主街，两侧连续商铺，后排住宅
  //  青禾村：三个农家院落围绕田埂和公共水井
  //  森林 / 湖区 / 工业区 / 军事禁区 / 坠机荒原：各自的地标与附属建筑
  // ============================================================
  placeWastelandBuildings() {
    this.buildingLots = [];
    this.clearings = [];
    this._buildCity();
    this._buildCitySuburb();
    this._buildTown();
    this._buildVillage();
    this._buildForestSite();
    this._buildLakeShore();
    this._buildIndustrial();
    this._buildMilitary();
    this._buildWreck();
    this._buildRoadside();
    this._buildHamlets();
    this._buildWildSites();
    this._buildOuterRing();
  }
    });
  }
};
