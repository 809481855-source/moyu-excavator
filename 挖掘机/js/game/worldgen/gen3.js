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
// 建筑群与地标：城市 / 小镇 / 村庄 / 工业区 / 军事区
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  _pick(rng, arr) { return arr[Math.floor(rng() * arr.length) % arr.length]; },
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
  },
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
  },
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
  },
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
  },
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
  },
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
  },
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
  },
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
  },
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
  },
  // ---------- 坠机荒原：沿坠毁方向散落残骸 ----------
  _buildWreck() {
    const rg = REGIONS[1];
    const rng = mulberry32(0xC4A5);
    this._addBuilding('airplane_fuselage', rg.u - 2, rg.v, 0.9, rng, { scale: 1, zone: 'wreck', clearing: 8 });
    this._addBuilding('highspeed_rail', rg.u + 8, rg.v + 12, 0.55, rng, { scale: 1, zone: 'wreck', clearing: 5 });
    this._addBuilding('supply_truck', rg.u - 12, rg.v - 10, 0.9, rng, { scale: 1, zone: 'wreck' });
  },
  // ---------- 公路沿线建筑 ----------
  _buildRoadside() {
    const rng = mulberry32(0x20AD);
    // 西林公路边的加油站（面向公路）
    this._addBuilding('gas_station', 51, -30, ROT45, rng, { scale: 1, zone: 'roadside', clearing: 5 });
    // 林区土路边的餐厅
    this._addBuilding('diner', 36, -100, ROT45, rng, { scale: 0.95, zone: 'roadside', clearing: 4 });
    // 北环线旁的仓库
    this._addBuilding('warehouse', 100, -92, ROT45, rng, { scale: 0.95, zone: 'roadside', clearing: 4 });
  },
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
  },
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
    });
  }
};
