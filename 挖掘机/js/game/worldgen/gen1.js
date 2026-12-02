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
// 基础地形生成：瓦片铺设 / 分区判定 / 世界主体
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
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
  },
  // 当前所在分区（供 HUD / 刷怪 / 资源分布使用）
  regionAt(x, y) { return regionAt(x, y); },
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
  },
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
    // 重开时 freshScenery = true：只套用建筑布局，场景杂物用新地图的干净生成
    this.applyDevLayout({ freshProps: !!this.freshScenery });

    // 营地钢丝网内外堆的沙袋 / 杂物 / 废弃物件（纯装饰掩体）
    this.generateCampDefenses();
    // 外围第二道防线与栅栏挂件（铁丝网 / 路障 / 拒马 / 警示牌）
    this.generateCampBarriers();
    // 营地内部的功能分区装饰（路灯、岗亭、堆放物、中央广场）
    this.generateCampDecor();
  },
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
  },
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
    });
  }
};
