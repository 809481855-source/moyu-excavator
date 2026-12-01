// 瓦片地图与荒野生成（营地、公路、建筑摆放、遗迹布局）
// 由主文件按功能块拆出：方法原样迁移，install() 挂到原型上，行为不变
const { Building } = require('../entities/building.js');
const { Zombie } = require('../entities/zombie.js');
const { NPC } = require('../entities/npc.js');
const { ResourceDrop } = require('../entities/resource.js');
const { loadLayoutMap } = require('./campLayout.js');
const { loadWorldLayout, saveWorldLayout } = require('./devLayout.js');
const { DEF_PILES } = require('./wildProps.js');
const {
  REGIONS, ROADS, regionAt, terrainAt, randomPointInRegion, distToRoadUV, worldFromUV
} = require('./worldRegions.js');

const ROT45 = Math.PI / 4;

// 确定性随机数：保证同一张地图每次开局布局一致
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class WorldGen {
  // 大地图地形：按分区规划铺草地 / 农田 / 水泥 / 柏油 / 砂砾 / 水体
  initTiles() {
    const halfW = this.width / 2;
    const halfH = this.height / 2;

    for (let y = -halfH; y < halfH; y++) {
      this.tiles[y] = [];
      for (let x = -halfW; x < halfW; x++) {
        const u = x + y, v = x - y;
        const type = terrainAt(u, v);
        let buriedResource = null;

        // 随机埋资源：只在可挖掘的地表（沙地 / 草地 / 泥土 / 农田）
        if ((type === 'sand' || type === 'grass' || type === 'dirt' || type === 'field') &&
          Math.random() < 0.028) {
          const resourceTypes = [
            { type: 'water', amount: 3 + Math.floor(Math.random() * 5) },
            { type: 'food', amount: 2 + Math.floor(Math.random() * 4) },
            { type: 'noodle', amount: 1 + Math.floor(Math.random() * 3) },
            { type: 'medicine', amount: 1 + Math.floor(Math.random() * 2) },
            { type: 'material', amount: 2 + Math.floor(Math.random() * 4) }
          ];
          buriedResource = resourceTypes[Math.floor(Math.random() * resourceTypes.length)];
        }

        this.tiles[y][x] = {
          type,
          buriedResource,
          exposedResource: null,
          digDepth: 0,
          explored: false
        };
      }
    }
  }

  // 当前所在分区（供 HUD / 刷怪 / 资源分布使用）
  regionAt(x, y) { return regionAt(x, y); }

  // seed 存在时用确定性随机生成整张地图：
  //  - 同一存档每次进入的地图/道具位置一致
  //  - 已摧毁的物件才能按坐标精确地从地图上移除（破坏不可逆）
  generateWorld(seed) {
    if (Number.isFinite(seed) && seed > 0) {
      const orig = Math.random;
      const rnd = mulberry32(seed >>> 0);
      Math.random = rnd;
      try {
        this._generateWorldBody();
      } finally {
        Math.random = orig;
      }
    } else {
      this._generateWorldBody();
    }
    if (this.initDestructibles) this.initDestructibles();
  }

  _generateWorldBody() {
    const halfW = this.width / 2;

    // 先规划营地（栅栏 + 主街 + 固定建筑槽位）
    // 海岛布局：营地居中，营地后方不再有山体，四周都是海岛荒野
    this.generateCamp();
    // 公路网：中央大道贯穿旧城区，支路连接小镇 / 村庄 / 湖区 / 工业区
    this.buildRoads();
    // 分区建筑（森林哨站、望沙镇、旧城区、青禾村、湖区、工业区、军事禁区）
    this.placeWastelandBuildings();
    // 森林与湖畔的树木
    this.generateForestTrees();

    // 生成初始丧尸：城镇/城区是热点，荒野只留少量游荡者
    let regionZombies = 0;
    for (const rg of REGIONS) {
      const n = rg.zombies || 0;
      for (let i = 0; i < n; i++) {
        const p = this.randomPointInRegionSafe(rg, 30);
        if (p) { this.zombies.push(new Zombie(p.x, p.y, this.getRandomZombieType())); regionZombies++; }
      }
    }
    const desertZombies = Math.max(6, Math.round(6 * this.scale));
    for (let i = 0; i < desertZombies; i++) {
      const p = this.randomSpawnOutsideCamp(34, halfW * 0.8);
      if (p) this.zombies.push(new Zombie(p.x, p.y, this.getRandomZombieType()));
    }

    // NPC 幸存者：更常出现在城镇与村庄的废墟里
    for (const rg of REGIONS) {
      const n = rg.npcs || 0;
      for (let i = 0; i < n; i++) {
        const p = this.randomPointInRegionSafe(rg, 34);
        if (p) this.npcs.push(NPC.createRandom(p.x, p.y));
      }
    }
    for (let i = 0; i < Math.max(2, Math.round(2 * this.scale)); i++) {
      const p = this.randomSpawnOutsideCamp(36, halfW * 0.7);
      if (p) this.npcs.push(NPC.createRandom(p.x, p.y));
    }
    // 幸存者档案只有 8 套，大地图会生成十几名；同名时追加序号，
    // 避免营地名单里出现一长串完全相同的名字。
    const seenNames = {};
    for (const npc of this.npcs) {
      const base = npc.name;
      const count = (seenNames[base] = (seenNames[base] || 0) + 1);
      if (count > 1) npc.name = base + '·' + count;
    }

    // 初始资源掉落
    const dropCount = Math.round(10 * this.scale * this.scale / 3);
    for (let i = 0; i < dropCount; i++) {
      const p = this.randomSpawnOutsideCamp(30, halfW * 0.85);
      if (!p) continue;
      const types = ['water', 'food', 'oil', 'material'];
      const type = types[Math.floor(Math.random() * types.length)];
      this.resourceDrops.push(new ResourceDrop(p.x, p.y, type, 1 + Math.floor(Math.random() * 3)));
    }

    this.generateProps();
    this.generateResourceNodes();

    // 开发者模式保存过的荒野摆放优先（建筑 / 道具 / 资源掉落）
    this.applyDevLayout();

    // 营地钢丝网内外堆的沙袋 / 杂物 / 废弃物件（纯装饰掩体）
    this.generateCampDefenses();
    // 外围第二道防线与栅栏挂件（铁丝网 / 路障 / 拒马 / 警示牌）
    this.generateCampBarriers();
    // 营地内部的功能分区装饰（路灯、岗亭、堆放物、中央广场）
    this.generateCampDecor();
  }

  // 分区内的安全落点：避开水面、泥滩、营地与地图边缘
  randomPointInRegionSafe(rg, campGap) {
    for (let i = 0; i < 30; i++) {
      const p = randomPointInRegion(rg);
      if (Math.abs(p.x) > this.width / 2 - 3 || Math.abs(p.y) > this.height / 2 - 3) continue;
      if (this.inCamp(p.x, p.y, -(campGap || 6))) continue;
      const tl = this.getTileAt(p.x, p.y);
      if (!tl) continue;
      if (tl.type === 'water' || tl.type === 'mud' || tl.type === 'sea') continue;
      return p;
    }
    return null;
  }

  // 建筑能否落在该地表（水面 / 泥滩上不允许）
  canBuildOnGround(b) {
    const pts = [
      [0, 0],
      [-b.sx * 0.42, -b.sy * 0.42], [b.sx * 0.42, -b.sy * 0.42],
      [-b.sx * 0.42, b.sy * 0.42], [b.sx * 0.42, b.sy * 0.42]
    ];
    for (const o of pts) {
      const tl = this.getTileAt(b.x + o[0], b.y + o[1]);
      if (!tl) return false;
      if (tl.type === 'water' || tl.type === 'mud' || tl.type === 'sea') return false;
    }
    // 建筑绝不允许压在路面上：用建筑外接圆半径做保守判定，
    // 保证旋转后的任何一个角都在沥青之外（沿路铺面也至少留 0.1 的路肩）。
    const bu = b.x + b.y, bv = b.x - b.y;
    const rOut = Math.hypot(b.sx, b.sy) * 0.5;
    for (const rd of ROADS) {
      const du = rd.u2 - rd.u1, dv = rd.v2 - rd.v1;
      const len = Math.hypot(du, dv) || 1;
      const cx = (rd.u1 + rd.u2) / 2, cy = (rd.v1 + rd.v2) / 2;
      if (Math.hypot(cx - bu, cy - bv) > len / 2 + rd.w / 2 + rOut + 2) continue;
      let t = ((bu - rd.u1) * du + (bv - rd.v1) * dv) / (len * len);
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(bu - (rd.u1 + du * t), bv - (rd.v1 + dv * t));
      const need = rd.w / 2 + rOut + (b.roadside ? 0.1 : 0.35);
      if (d < need) return false;
    }
    return true;
  }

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
        defense: true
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
  }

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
      const o = { x, y, kind, s: def ? def.s : 1, rot, ang: 0, defense: true };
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
  }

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
        ang: 0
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
  }

  // 套用开发者模式保存的荒野摆放
  applyDevLayout() {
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

    if (Array.isArray(data.props)) {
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
  }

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
  }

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
  }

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
  }

  _pick(rng, arr) { return arr[Math.floor(rng() * arr.length) % arr.length]; }

  // 统一的建筑落位：朝向随街道/聚落方向变化，占地按分区缩放
  // 若目标点被占，就在附近按环形小范围腾挪，保持朝向与设计意图
  _addBuilding(type, u, v, rot, rng, opts) {
    const o = opts || {};
    const put = (uu, vv) => {
      const p = worldFromUV(uu, vv);
      if (Math.abs(p.x) > this.width / 2 - 5 || Math.abs(p.y) > this.height / 2 - 5) return null;
      if (this.inCamp(p.x, p.y, -2)) return null;
      const b = new Building(p.x, p.y, type);
      const scale = o.scale || 1;
      if (scale !== 1) {
        b.sx *= scale;
        b.sy *= scale;
        b.size = Math.max(b.sx, b.sy) * 0.9;
      }
      b.rotation = rot || 0;
      b.zone = o.zone || 'wild';
      b.site = o.site || null;
      b.roadside = !!o.roadside;
      if (!this.canBuildOnGround(b)) return null;
      if (!this.canPlaceBuilding(b)) return null;
      this.buildings.push(b);
      if (o.clearing) this.clearings.push({ x: p.x, y: p.y, r: o.clearing });
      return b;
    };
    const hit = put(u, v);
    if (hit) return hit;
    if (o.noNudge) return null;
    const step = o.nudge || 1.8;
    for (let r = step; r <= step * 4 + 0.01; r += step) {
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 + r;
        const b2 = put(u + Math.cos(a) * r, v + Math.sin(a) * r);
        if (b2) return b2;
      }
    }
    return null;
  }

  // ---------- 旧城区：方格街廓 ----------
  _buildCity() {
    const rg = REGIONS[7];
    const rng = mulberry32(0x51A7C17);
    const CU = [-21, -7, 7, 21];
    const CV = [-30, -18, -9, 9, 18, 30];
    const core = ['stack', 'stack', 'comms_tower', 'clinic', 'shop'];
    const commercial = ['shop', 'diner', 'clinic', 'garage', 'house_ruin', 'rest_stop'];
    const residential = ['house_ruin', 'house_ruin', 'garage', 'school_bus', 'diner'];
    const edge = ['warehouse', 'concrete_plant', 'solar_farm', 'stack', 'fuel_cistern'];

    // 规划好的开敞空间：市中心小广场 + 三处公园 + 一处停车场，
    // 让城市有明确的“密—疏—密”节奏，而不是均匀铺满
    const OPEN_LOTS = { '1,2': 'plaza', '2,4': 'park', '0,4': 'park', '3,1': 'parking', '3,4': 'park' };
    // 倒塌街区：整块只剩残垣断壁，是城区里的“负空间”，也是绝佳的物资点
    const RUBBLE_LOTS = { '0,1': 1, '2,0': 1, '1,5': 1 };

    for (let iu = 0; iu < CU.length; iu++) {
      for (let iv = 0; iv < CV.length; iv++) {
        const cu = CU[iu], cv = CV[iv];
        const au = Math.abs(cu), av = Math.abs(cv);
        let types, density, scale = 0.84;
        if (au <= 8 && av <= 9) {
          types = core; density = 0.95;          // 市中心：商圈，几乎满铺
        } else if (av <= 18) {
          types = commercial; density = 0.9;     // 沿街商业
        } else {
          types = residential; density = 0.78;   // 住宅外圈，带院子
        }
        if (au >= 18 && av >= 18) {
          types = edge; density = 0.5; scale = 0.8;   // 城市边缘：仓库与堆场
        }
        // 到市中心的距离决定衰减：越靠外越稀，形成明确的密度梯度
        const rad = Math.hypot(au, av);
        const grad = Math.max(0.62, Math.min(1.05, 1.2 - rad / 75));
        density *= grad;
        const open = OPEN_LOTS[iu + ',' + iv];
        if (open || rng() > density * 1.02) {
          this.buildingLots.push({
            u: rg.u + cu, v: rg.v + cv,
            x: (rg.u + cu + rg.v + cv) / 2,
            y: (rg.u + cu - rg.v - cv) / 2,
            kind: open || 'city'
          });
          continue;
        }
        // 倒塌街区：只留三四处残垣，其余全是废墟空地
        if (RUBBLE_LOTS[iu + ',' + iv]) {
          for (let k = 0; k < 4; k++) {
            const a = rng() * Math.PI * 2, rr = 2.2 + rng() * 5.2;
            this._addBuilding('house_ruin',
              rg.u + cu + Math.cos(a) * rr, rg.v + cv + Math.sin(a) * rr * 0.8,
              rng() * Math.PI, rng, { scale: 0.52, zone: 'city', clearing: 5 });
          }
          this.buildingLots.push({
            u: rg.u + cu, v: rg.v + cv,
            x: (rg.u + cu + rg.v + cv) / 2,
            y: (rg.u + cu - rg.v - cv) / 2,
            kind: 'city'
          });
          continue;
        }
        // 一个街廓两排楼：临街一排 + 背街一排，中间围出后院
        // （楼体本来就小，一排排满才能形成真正的连续街墙）
        const frontV = (iv % 2 === 0) ? -1 : 1;
        const slots = [-4.7, -1.6, 1.6, 4.7];
        let placedHere = 0;
        for (let ri = 0; ri < 2; ri++) {
          const facing = (ri === 0 ? frontV : -frontV) > 0 ? ROT45 : -ROT45;
          const rv = (ri === 0 ? frontV : -frontV) * 3.0;
          // 背街那排更稀疏，留出后院和巷道
          const rowDensity = ri === 0 ? density : density * 0.52;
          for (let si = 0; si < slots.length; si++) {
            if (rng() > rowDensity * 0.94) continue;
            const type = this._pick(rng, types);
            const jitter = type === 'house_ruin' ? (rng() - 0.5) * 0.36 : (rng() - 0.5) * 0.1;
            const b = this._addBuilding(type,
              rg.u + cu + slots[si] + (rng() - 0.5) * 0.5,
              rg.v + cv + rv + (rng() - 0.5) * 0.5,
              facing + jitter, rng, { scale, zone: 'city' });
            if (b) placedHere++;
          }
        }
        if (!placedHere) {
          this.buildingLots.push({
            u: rg.u + cu, v: rg.v + cv,
            x: (rg.u + cu + rg.v + cv) / 2,
            y: (rg.u + cu - rg.v - cv) / 2,
            kind: 'city'
          });
        }
      }
    }

    // 城外的大型地标：超市、汽车影院、检查站
    this._addBuilding('supermarket', rg.u + 34, rg.v - 8, ROT45 + 0.04, rng, { scale: 1, zone: 'city' });
    this._addBuilding('drive_in', rg.u + 34, rg.v + 30, ROT45 + 0.1, rng, { scale: 1, zone: 'city' });
    this._addBuilding('checkpoint', rg.u - 32, rg.v, ROT45, rng, { scale: 0.95, zone: 'city' });
  }

  // ---------- 城郊接合部：出城公路两侧的低密度住区与沿路厂店 ----------
  _buildCitySuburb() {
    const rng = mulberry32(0x5B0B5);
    // 城北入口：进城前的最后一排住家，越靠近城门越密
    for (let i = 0; i < 3; i++) {
      this._addBuilding(i === 1 ? 'shop' : 'house_ruin', 41 + i * 4.4, -6.6,
        ROT45 + (rng() - 0.5) * 0.25, rng, { scale: 0.82, zone: 'city', clearing: 3 });
      this._addBuilding('house_ruin', 42.5 + i * 4.4, 6.6,
        -ROT45 + (rng() - 0.5) * 0.25, rng, { scale: 0.82, zone: 'city', clearing: 3 });
    }
    // 城门外的沿路厂店（中央大道两侧的过路经济）
    this._addBuilding('warehouse', 58, -8, -ROT45 + 0.06, rng, { scale: 0.86, zone: 'wild' });
    this._addBuilding('garage', 62, 8, ROT45 - 0.08, rng, { scale: 0.84, zone: 'wild' });
  }

  // ---------- 望沙镇：一条主街 + 后排住宅 ----------
  _buildTown() {
    const rg = REGIONS[3];
    const rng = mulberry32(0x70A9D);
    const front = [-18, -6, 6, 18];
    const north = ['gas_station', 'diner', 'shop', 'clinic'];
    const south = ['rest_stop', 'shop', 'diner', 'shop'];

    for (let i = 0; i < front.length; i++) {
      // 街道两侧的铺面相对而立，正立面朝向主街
      this._addBuilding(north[i], rg.u + front[i], rg.v + 7.5, ROT45 + (rng() - 0.5) * 0.06, rng,
        { scale: 0.92, zone: 'town' });
      this._addBuilding(south[i], rg.u + front[i], rg.v - 7.5, -ROT45 + (rng() - 0.5) * 0.06, rng,
        { scale: 0.92, zone: 'town' });
    }
    // 后排民居，留出后院和巷道（两进院落：临街铺面 → 巷道 → 住宅 → 镇外农舍）
    for (const du of [-13, 0, 13]) {
      this._addBuilding('house_ruin', rg.u + du, rg.v + 13.2, ROT45 + (rng() - 0.5) * 0.3, rng,
        { scale: 0.86, zone: 'town', clearing: 3.5 });
      this._addBuilding('house_ruin', rg.u + du, rg.v - 13.2, -ROT45 + (rng() - 0.5) * 0.3, rng,
        { scale: 0.86, zone: 'town', clearing: 3.5 });
    }
    // 第三进：后院巷道里的小院与柴房，屋顶朝内，形成连续的街屋肌理
    for (const du of [-19, -6.5, 6.5, 19]) {
      this._addBuilding(du % 2 ? 'garage' : 'house_ruin', rg.u + du, rg.v + 18.6, ROT45 + (rng() - 0.5) * 0.4, rng,
        { scale: 0.78, zone: 'town', clearing: 3 });
      this._addBuilding('house_ruin', rg.u + du, rg.v - 18.6, -ROT45 + (rng() - 0.5) * 0.4, rng,
        { scale: 0.78, zone: 'town', clearing: 3 });
    }
    // 街口两端再补两间铺面，主街不再是一眼看到头
    this._addBuilding('shop', rg.u - 23, rg.v + 7.5, ROT45, rng, { scale: 0.86, zone: 'town' });
    this._addBuilding('diner', rg.u + 23, rg.v - 7.5, -ROT45, rng, { scale: 0.86, zone: 'town' });
    this._addBuilding('garage', rg.u + 23, rg.v + 7.5, ROT45, rng, { scale: 0.8, zone: 'town' });
    // 镇外零散农舍：密度自然衰减
    this._addBuilding('house_ruin', rg.u - 21, rg.v + 17, 0.9, rng, { scale: 0.84, zone: 'town', clearing: 3 });
    this._addBuilding('house_ruin', rg.u + 21, rg.v - 18, 0.6, rng, { scale: 0.84, zone: 'town', clearing: 3 });
    this._addBuilding('house_ruin', rg.u - 18, rg.v - 19, 0.75, rng, { scale: 0.82, zone: 'town', clearing: 3 });
    this._addBuilding('water_tower', rg.u + 20, rg.v + 12, ROT45, rng, { scale: 1, zone: 'town' });
    this._addBuilding('wind_pump', rg.u - 20, rg.v - 13, ROT45, rng, { scale: 1, zone: 'town' });
    this._addBuilding('school_bus', rg.u + 20, rg.v - 15, ROT45 + 0.2, rng, { scale: 1, zone: 'town' });
    this._addBuilding('garage', rg.u - 1, rg.v - 17, ROT45 + 0.1, rng, { scale: 0.9, zone: 'town' });
  }

  // ---------- 青禾村：农家院落 + 公共水井 ----------
  _buildVillage() {
    const rg = REGIONS[4];
    const rng = mulberry32(0x9E5A11);
    const farms = [
      { u: -7, v: -6, rot: 0.95 },
      { u: 7.5, v: 5.5, rot: 0.55 },
      { u: -6.5, v: 8, rot: 1.15 },
      { u: 9, v: -7, rot: 0.8 },
      { u: -10, v: -3, rot: 1.0 },
      { u: 3.5, v: 12.5, rot: 0.7 },
      { u: -13, v: 9.5, rot: 1.05 }
    ];
    for (const f of farms) {
      this._addBuilding('house_ruin', rg.u + f.u, rg.v + f.v, f.rot, rng,
        { scale: 0.9, zone: 'village', clearing: 4.5 });
      this._addBuilding('garage', rg.u + f.u + 5.2, rg.v + f.v - 1.4, f.rot + 0.15, rng,
        { scale: 0.85, zone: 'village' });
      this._addBuilding('tractor', rg.u + f.u - 4.6, rg.v + f.v + 2.2, f.rot - 0.2, rng,
        { scale: 0.9, zone: 'village' });
    }
    // 村口的大谷仓与粮囤
    this._addBuilding('warehouse', rg.u + 2, rg.v - 17, 0.6, rng, { scale: 0.78, zone: 'village', clearing: 4 });
    this._addBuilding('water_tower', rg.u + 9, rg.v - 19, ROT45, rng, { scale: 0.9, zone: 'village' });
    this._addBuilding('water_tower', rg.u, rg.v - 4, ROT45, rng, { scale: 1, zone: 'village' });
    this._addBuilding('wind_pump', rg.u + 16, rg.v - 10, ROT45 + 0.2, rng, { scale: 1, zone: 'village' });
    this._addBuilding('clinic', rg.u - 16, rg.v + 4, ROT45 + 0.3, rng, { scale: 0.9, zone: 'village' });
    this._addBuilding('rest_stop', rg.u + 1, rg.v + 18, ROT45, rng, { scale: 0.95, zone: 'village' });
    // 村道旁的零散住户
    this._addBuilding('house_ruin', rg.u + 17, rg.v + 16, 0.85, rng, { scale: 0.82, zone: 'village', clearing: 3 });
    this._addBuilding('house_ruin', rg.u - 18, rg.v - 14, 1.1, rng, { scale: 0.82, zone: 'village', clearing: 3 });
    // 谷仓院：柴房、农机棚与散放的拖拉机，把村口补成一处完整院落
    this._addBuilding('garage', rg.u - 9, rg.v - 14, 1.2, rng, { scale: 0.8, zone: 'village' });
    this._addBuilding('house_ruin', rg.u + 13, rg.v - 2, 0.5, rng, { scale: 0.82, zone: 'village', clearing: 3.5 });
    this._addBuilding('tractor', rg.u - 15, rg.v - 8, 0.8, rng, { scale: 0.9, zone: 'village' });
  }

  // ---------- 枯木森林：护林站与地堡 ----------
  _buildForestSite() {
    const rg = REGIONS[5];
    const rng = mulberry32(0xF0257);
    this._addBuilding('rest_stop', rg.u, rg.v + 14, ROT45 + 0.15, rng, { scale: 0.95, zone: 'forest', clearing: 7 });
    this._addBuilding('warehouse', rg.u + 8, rg.v + 6, ROT45 - 0.1, rng, { scale: 0.9, zone: 'forest', clearing: 6 });
    this._addBuilding('checkpoint', rg.u + 18, rg.v + 18, ROT45 + 0.25, rng, { scale: 0.95, zone: 'forest', clearing: 6 });
    this._addBuilding('bunker', rg.u - 10, rg.v - 16, ROT45 - 0.2, rng, { scale: 1, zone: 'forest', clearing: 7 });
    this._addBuilding('comms_tower', rg.u - 18, rg.v - 20, ROT45 + 0.35, rng, { scale: 1, zone: 'forest', clearing: 5 });
    this._addBuilding('house_ruin', rg.u - 22, rg.v + 6, 0.9, rng, { scale: 0.95, zone: 'forest', clearing: 4 });
    this._addBuilding('house_ruin', rg.u + 24, rg.v - 6, 0.55, rng, { scale: 0.95, zone: 'forest', clearing: 4 });
  }

  // ---------- 月牙湖：北岸渔村 + 水坝 ----------
  _buildLakeShore() {
    const rg = REGIONS[0];
    const rng = mulberry32(0xA4CE0);
    this._addBuilding('dam_gate', rg.u - 4, rg.v - 30, ROT45 + 0.05, rng, { scale: 1, zone: 'lake', clearing: 5 });
    this._addBuilding('water_tower', rg.u - 22, rg.v - 30, ROT45 + 0.2, rng, { scale: 1, zone: 'lake', clearing: 5 });
    this._addBuilding('house_ruin', rg.u - 28, rg.v - 22, 1.1, rng, { scale: 0.95, zone: 'lake', clearing: 4 });
    this._addBuilding('house_ruin', rg.u - 14, rg.v - 30, 0.8, rng, { scale: 0.95, zone: 'lake', clearing: 4 });
    this._addBuilding('wind_pump', rg.u + 18, rg.v - 30, ROT45, rng, { scale: 1, zone: 'lake', clearing: 4 });
    this._addBuilding('rest_stop', rg.u + 20, rg.v - 26, ROT45 + 0.1, rng, { scale: 0.95, zone: 'lake', clearing: 5 });
    this._addBuilding('supply_truck', rg.u + 29, rg.v, ROT45 + 0.3, rng, { scale: 1, zone: 'lake' });
  }

  // ---------- 铁锈工业区：厂区行列式布局 ----------
  _buildIndustrial() {
    const rg = REGIONS[6];
    const rng = mulberry32(0x1D0577);
    this._addBuilding('refinery', rg.u, rg.v, ROT45, rng, { scale: 1, zone: 'industrial', clearing: 7 });
    this._addBuilding('fuel_cistern', rg.u - 14, rg.v - 10, -ROT45, rng, { scale: 1, zone: 'industrial' });
    this._addBuilding('fuel_cistern', rg.u + 12, rg.v - 10, -ROT45, rng, { scale: 1, zone: 'industrial' });
    this._addBuilding('pipe_node', rg.u - 14, rg.v + 12, ROT45, rng, { scale: 1, zone: 'industrial' });
    this._addBuilding('concrete_plant', rg.u - 16, rg.v - 24, ROT45, rng, { scale: 1, zone: 'industrial', clearing: 5 });
    this._addBuilding('rail_yard', rg.u + 14, rg.v + 18, ROT45, rng, { scale: 1, zone: 'industrial', clearing: 5 });
    this._addBuilding('warehouse', rg.u + 12, rg.v - 26, -ROT45, rng, { scale: 0.95, zone: 'industrial' });
    this._addBuilding('solar_farm', rg.u - 24, rg.v - 2, ROT45, rng, { scale: 1, zone: 'industrial', clearing: 5 });
    this._addBuilding('stack', rg.u + 20, rg.v + 2, ROT45, rng, { scale: 1, zone: 'industrial' });
    // 罐区第二排 + 厂区后侧的备件库与管廊
    this._addBuilding('fuel_cistern', rg.u + 12, rg.v + 4, -ROT45, rng, { scale: 1, zone: 'industrial' });
    this._addBuilding('fuel_cistern', rg.u + 17, rg.v - 4, -ROT45, rng, { scale: 1, zone: 'industrial' });
    this._addBuilding('fuel_cistern', rg.u - 24, rg.v - 12, -ROT45, rng, { scale: 0.95, zone: 'industrial' });
    this._addBuilding('warehouse', rg.u - 20, rg.v + 14, ROT45, rng, { scale: 0.92, zone: 'industrial' });
    this._addBuilding('warehouse', rg.u + 20, rg.v - 14, ROT45, rng, { scale: 0.92, zone: 'industrial' });
    this._addBuilding('pipe_node', rg.u - 4, rg.v + 20, ROT45, rng, { scale: 1, zone: 'industrial' });
    this._addBuilding('supply_truck', rg.u - 30, rg.v - 22, ROT45 + 0.2, rng, { scale: 1, zone: 'industrial' });
  }

  // ---------- 军事禁区 ----------
  _buildMilitary() {
    const rg = REGIONS[2];
    const rng = mulberry32(0x91A17);
    this._addBuilding('checkpoint', rg.u, rg.v + 12, ROT45, rng, { scale: 1, zone: 'military', clearing: 5 });
    this._addBuilding('bunker', rg.u, rg.v - 2, ROT45, rng, { scale: 1, zone: 'military', clearing: 6 });
    this._addBuilding('warehouse', rg.u + 14, rg.v - 10, -ROT45, rng, { scale: 0.95, zone: 'military' });
    this._addBuilding('comms_tower', rg.u - 16, rg.v - 10, ROT45, rng, { scale: 1, zone: 'military' });
    this._addBuilding('supply_truck', rg.u - 14, rg.v + 8, ROT45 + 0.15, rng, { scale: 1, zone: 'military' });
    this._addBuilding('house_ruin', rg.u + 12, rg.v + 4, 1.0, rng, { scale: 0.95, zone: 'military' });
  }

  // ---------- 坠机荒原：沿坠毁方向散落残骸 ----------
  _buildWreck() {
    const rg = REGIONS[1];
    const rng = mulberry32(0xC4A5);
    this._addBuilding('airplane_fuselage', rg.u - 2, rg.v, 0.9, rng, { scale: 1, zone: 'wreck', clearing: 8 });
    this._addBuilding('highspeed_rail', rg.u + 8, rg.v + 12, 0.55, rng, { scale: 1, zone: 'wreck', clearing: 5 });
    this._addBuilding('supply_truck', rg.u - 12, rg.v - 10, 0.9, rng, { scale: 1, zone: 'wreck' });
  }

  // ---------- 公路沿线建筑 ----------
  _buildRoadside() {
    const rng = mulberry32(0x20AD);
    // 西林公路边的加油站（面向公路）
    this._addBuilding('gas_station', 51, -30, ROT45, rng, { scale: 1, zone: 'roadside', clearing: 5 });
    // 林区土路边的餐厅
    this._addBuilding('diner', 36, -100, ROT45, rng, { scale: 0.95, zone: 'roadside', clearing: 4 });
    // 北环线旁的仓库
    this._addBuilding('warehouse', 100, -92, ROT45, rng, { scale: 0.95, zone: 'roadside', clearing: 4 });
  }

  // ---------- 荒野小村：几户人家围着水井 / 晒场聚成院落群 ----------
  //  不再随机撒孤屋：每个聚落由正屋 + 偏房 + 车棚 + 仓棚组成，
  //  彼此相距 4~7 单位，中间留出晒场，外围才是空旷荒野，形成疏密对比。
  _buildHamlets() {
    const rng = mulberry32(0xB1D5);
    const hamlets = [
      // 沙岭村：荒原支路以南的两进院落，靠一口老井取水
      {
        u: -64, v: -20, rot: 0.62,
        plan: [
          ['house_ruin', -5.0, -4.0, 0.9], ['house_ruin', 4.6, -3.4, 0.55],
          ['house_ruin', -3.4, 5.2, 1.02], ['garage', 6.8, 5.4, 0.68],
          ['water_tower', 0.4, 9.6, ROT45], ['tractor', -8.6, 2.2, 0.4],
          ['garage', -9.2, -7.6, 1.3], ['house_ruin', 8.4, -8.2, 0.8]
        ]
      },
      // 湖南农庄：环湖路南侧的独门独院，正屋 + 仓棚 + 风泵
      {
        u: 40, v: 70, rot: 0.48,
        plan: [
          ['house_ruin', -4.2, -3.6, 0.72], ['house_ruin', 5.0, -2.8, 0.95],
          ['garage', 4.4, 6.0, 0.6], ['warehouse', -6.4, 5.4, 0.8],
          ['wind_pump', 0.2, 10.2, ROT45], ['tractor', 8.2, 2.0, 0.35],
          ['house_ruin', -9.4, -8.0, 1.15], ['garage', 9.6, -6.8, 0.5]
        ]
      },
      // 东湖渔舍：湖东环线旁的矮屋与船棚
      {
        u: 8, v: 140, rot: 0.8,
        plan: [
          ['house_ruin', -4.0, -3.0, 1.05], ['house_ruin', 4.4, -2.4, 0.62],
          ['garage', 2.6, 5.6, 0.9], ['rest_stop', -6.6, 5.0, 0.7],
          ['garage', 8.8, -6.4, 1.1], ['wind_pump', -8.6, 8.4, ROT45],
          ['house_ruin', 1.0, -9.4, 0.75]
        ]
      }
    ];
    for (const h of hamlets) {
      for (const [type, du, dv, rot] of h.plan) {
        this._addBuilding(type, h.u + du, h.v + dv, rot, rng,
          { scale: 0.84, zone: 'wild', clearing: 4 });
      }
    }
  }

  // ---------- 荒野地标：空旷沙地上值得专门跑一趟的几处 ----------
  //  北部风电场 / 南部采石场 / 废车坟场 / 主路服务区 / 北缘农场
  _buildWildSites() {
    const rng = mulberry32(0x5EED21);

    // 北部风电场：几台风机立在缓坡上，远处就能看见
    for (let i = 0; i < 4; i++) {
      this._addBuilding('wind_pump', 30 + (i % 2) * 7, 92 + i * 14,
        ROT45 + (rng() - 0.5) * 0.3, rng, { scale: 1, zone: 'wild', clearing: 4 });
    }
    this._addBuilding('warehouse', 44, 102, -ROT45, rng, { scale: 0.85, zone: 'wild', clearing: 4 });

    // 南部采石场：碎石堆、料仓和一条料场路
    this._addBuilding('concrete_plant', 146, 6, ROT45 + 0.08, rng, { scale: 0.9, zone: 'wild', clearing: 6 });
    this._addBuilding('stack', 138, 22, ROT45, rng, { scale: 0.9, zone: 'wild' });
    this._addBuilding('warehouse', 154, -8, -ROT45, rng, { scale: 0.85, zone: 'wild' });

    // 废车坟场：堆叠车厢和一间修车棚
    this._addBuilding('garage', 150, -62, ROT45 + 0.12, rng, { scale: 0.9, zone: 'wild', clearing: 5 });
    this._addBuilding('stack', 143, -76, -ROT45, rng, { scale: 0.8, zone: 'wild' });

    // 主路服务区：出城后第一个能补给的地方（加油站 + 休息站 + 修车铺）
    this._addBuilding('rest_stop', 112, 16, ROT45, rng, { scale: 0.9, zone: 'wild', clearing: 4 });
    this._addBuilding('gas_station', 113, 30, -ROT45, rng, { scale: 0.9, zone: 'wild', clearing: 4 });
    this._addBuilding('garage', 120, -4, -ROT45 + 0.1, rng, { scale: 0.9, zone: 'wild', clearing: 4 });

    // 北缘农场：一栋民居、一台拖拉机、一口风泵
    this._addBuilding('house_ruin', 18, -96, 0.72, rng, { scale: 0.9, zone: 'wild', clearing: 4 });
    this._addBuilding('tractor', 27, -105, 0.5, rng, { scale: 0.9, zone: 'wild' });
    this._addBuilding('wind_pump', 11, -84, ROT45 + 0.15, rng, { scale: 1, zone: 'wild', clearing: 3 });
  }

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
  }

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
  }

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
      { id: 'guardR',     kind: 'guard',    u: 36.4, v: 5.2,  module: null }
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
  }

  // 旋转一座营地建筑（90° 一步），朝向存进布局
  rotateStructure(s, delta) {
    if (!s) return;
    s.rot = ((s.rot || 0) + delta) % (Math.PI * 2);
    if (s.rot < 0) s.rot += Math.PI * 2;
  }

  // 移动一座营地建筑（布局编辑器用），同步世界坐标与绘制排序
  moveStructure(s, u, v) {
    const c = this.camp;
    if (!c || !s) return;
    s.u = u;
    s.v = v;
    s.x = c.x + (u + v) / 2;
    s.y = c.y + (u - v) / 2;
    s.sort = (s.x + s.y) * 100 + 4;
  }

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
  }

  // 槽位是否已建造
  structureBuilt(s) {
    if (!s.module) return true;
    const sh = this.shelter;
    return !!(sh && sh.modules && sh.modules[s.module] && sh.modules[s.module].built);
  }

  // 某点是否在营地内（shrink > 0 向内收缩；负数向外扩张）
  inCamp(x, y, shrink) {
    const c = this.camp;
    if (!c) return false;
    const du = (x - c.x) + (y - c.y);
    const dv = (x - c.x) - (y - c.y);
    const s = shrink || 0;
    return du > c.uMin + s && du < c.uMax - s && Math.abs(dv) < c.V - s;
  }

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
  }

}

module.exports = { install(Target) {
  const src = WorldGen.prototype;
  const keys = Object.getOwnPropertyNames(src);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k !== 'constructor') Target.prototype[k] = src[k];
  }
} };
