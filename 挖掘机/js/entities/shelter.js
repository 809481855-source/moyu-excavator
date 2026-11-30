// 避难所系统 v4 — 适配高清渲染引擎

const { UI } = require('../ui/uiTheme.js');
class Shelter {
  constructor(x, y) {
    this.x = x; this.y = y; this.z = 0;
    this.isBuilt = false;
    this.buildProgress = 0;
    this.level = 1;
    this.maxLevel = 5;

    this.modules = {
      core:      { built: true,  level: 1, name: '核心基地' },
      // 起始营地已经有最基本的自给能力，其余靠玩家外出搜刮扩建
      storage:   { built: true,  level: 1, name: '资源仓库', cost: 30 },
      workshop:  { built: true,  level: 1, name: '工坊',     cost: 50 },
      garden:    { built: true,  level: 1, name: '种植园',   cost: 40 },
      infirmary: { built: false, level: 0, name: '医疗室',   cost: 60 },
      defense:   { built: false, level: 0, name: '防御工事', cost: 80 },
      refining:  { built: false, level: 0, name: '炼造室',   cost: 70 },
      cistern:   { built: false, level: 0, name: '蓄水池',   cost: 35 },
      // 第二批（中难度）营地设施
      radioTower:{ built: false, level: 0, name: '无线电塔', cost: 40 },
      purifier:  { built: false, level: 0, name: '净水装置', cost: 45 },
      repairShop:{ built: false, level: 0, name: '修理厂',   cost: 55 },
      greenhouse:{ built: false, level: 0, name: '温室大棚', cost: 50 },
      kennel:    { built: false, level: 0, name: '犬舍',     cost: 25 },
      // 第三批（高难度）营地设施
      generator: { built: false, level: 0, name: '发电机房', cost: 90 },
      watchtower:{ built: false, level: 0, name: '瞭望塔',   cost: 75 },
      wall:      { built: false, level: 0, name: '加固城墙', cost: 85 },
      morgue:    { built: false, level: 0, name: '停尸房',   cost: 65 }
    };

    this.inventory = {
      water: 10, food: 10, noodle: 5, oil: 20,
      corpse_oil: 0, fuel: 100, medicine: 5, material: 20
    };

    this.residents = [];
    this.size = 6;
    this.height = 2.6;
    this.day = 1;
    this.hp = 500;
    this.maxHp = 500;
    this.timeOfDay = 0;
    this.refiningProgress = 0;
    this.refiningNeeded = 30;
  }

  isPlayerInRange(px, py, range = 3) {
    const dx = px - this.x, dy = py - this.y;
    return Math.sqrt(dx * dx + dy * dy) < range;
  }

  // 避难所受到攻击（丧尸围城时）
  takeDamage(amount) {
    if (this.hp <= 0) return false;
    // 加固城墙：按等级减伤
    const armor = this.modules.wall && this.modules.wall.built
      ? Math.min(0.5, this.modules.wall.level * 0.08) : 0;
    this.hp = Math.max(0, this.hp - amount * 0.18 * (1 - armor));
    this.hitFlash = 0.2;
    return this.hp <= 0;
  }

  repair(amount) {
    this.hp = Math.min(this.maxHp, this.hp + amount);
  }

  unloadResources(resources) {
    let total = 0;
    for (const [type, amount] of Object.entries(resources)) {
      this.inventory[type] = (this.inventory[type] || 0) + amount;
      total += amount;
    }
    return total;
  }

  getResidentBonus(key) {
    return this.residents.reduce((best, npc) => {
      if (!npc || !npc.isRecruited || !npc.isAlive) return best;
      const value = npc.profile && npc.profile.bonus && npc.profile.bonus[key];
      return typeof value === 'number' && Number.isFinite(value) ? Math.max(best, value) : best;
    }, 0);
  }

  hasResidentBonus(key) {
    return this.residents.some(npc => {
      if (!npc || !npc.isRecruited || !npc.isAlive) return false;
      const v = npc.profile && npc.profile.bonus && npc.profile.bonus[key];
      return !!v;
    });
  }

  // 建筑工程师：材料消耗降低（最高 30%）
  moduleCost(m) {
    if (!m || !m.cost) return 0;
    const base = m.cost * (m.level + 1);
    const off = Math.min(0.3, this.getResidentBonus('buildSpeed') * 0.4);
    return Math.max(1, Math.round(base * (1 - off)));
  }

  getResidentCount() {
    return this.residents.filter(npc => npc && npc.isRecruited && npc.isAlive).length;
  }

  consumeDaily() {
    const n = this.getResidentCount() + 1;
    const needWater = n * 2;
    const needFood = n * 2;
    let foodDebt = 0, waterDebt = 0;

    if (this.inventory.water >= needWater) {
      this.inventory.water -= needWater;
    } else {
      waterDebt = needWater - this.inventory.water;
      this.inventory.water = 0;
    }
    if (this.inventory.food >= needFood) {
      this.inventory.food -= needFood;
    } else {
      foodDebt = needFood - this.inventory.food;
      this.inventory.food = 0;
    }

    if (this.modules.garden.built) this.inventory.food += this.modules.garden.level * 2;
    // 蓄水池：每天收集露水/存水
    if (this.modules.cistern.built) this.inventory.water += this.modules.cistern.level * 3;
    // 净水装置：每天净化存水
    if (this.modules.purifier.built) this.inventory.water += this.modules.purifier.level * 6;
    // 温室大棚：稳定产菜
    if (this.modules.greenhouse.built) this.inventory.food += this.modules.greenhouse.level * 8;
    // 犬舍：养狗要消耗食物
    if (this.modules.kennel.built) {
      this.inventory.food = Math.max(0, this.inventory.food - this.modules.kennel.level * 5);
    }
    // 发电机房：烧油发电，补充燃料储备
    if (this.modules.generator.built) {
      const use = Math.min(this.inventory.oil, this.modules.generator.level * 4);
      this.inventory.oil -= use;
      this.inventory.fuel += use * 2;
    }
    // 停尸房：处理尸体提炼尸油
    if (this.modules.morgue.built) {
      this.inventory.corpse_oil += this.modules.morgue.level * 4;
    }
    if (this.modules.refining.built) {
      const fuel = Math.floor(Math.min(this.inventory.corpse_oil, this.modules.refining.level * 10) / 3);
      this.inventory.corpse_oil -= fuel * 3;
      this.inventory.fuel += Math.ceil(fuel * (1 + this.getResidentBonus('fuelRefine')));
    }

    // 当天产出先抵缺口，再动用泡面（1 份泡面顶 3 份口粮）
    if (waterDebt > 0 && this.inventory.water > 0) {
      const pay = Math.min(this.inventory.water, waterDebt);
      this.inventory.water -= pay;
      waterDebt -= pay;
    }
    if (foodDebt > 0 && this.inventory.food > 0) {
      const pay = Math.min(this.inventory.food, foodDebt);
      this.inventory.food -= pay;
      foodDebt -= pay;
    }
    let noodleUsed = 0;
    while (foodDebt > 0 && this.inventory.noodle > 0) {
      this.inventory.noodle -= 1;
      noodleUsed += 1;
      foodDebt = Math.max(0, foodDebt - 3);
    }
    this.lastDaily = { waterShort: waterDebt, foodShort: foodDebt, noodleUsed };
    return this.lastDaily;
  }

  // 口粮见底：居民掉状态但不致死（最低保留 20 HP），作为压力提示而非惩罚性死亡
  applyShortage() {
    const d = this.lastDaily;
    if (!d) return null;
    const hungry = d.foodShort > 0 && this.inventory.food <= 0;
    const thirsty = d.waterShort > 0 && this.inventory.water <= 0;
    if (!hungry && !thirsty) return null;
    const dmg = (hungry ? 10 : 0) + (thirsty ? 10 : 0);
    let count = 0;
    for (const npc of this.residents) {
      if (!npc || !npc.isRecruited || !npc.isAlive) continue;
      npc.hp = Math.max(20, npc.hp - dmg);
      count++;
    }
    return { hungry, thirsty, count };
  }

  // 医疗室 / 随队医生：每天治疗居民，药品是主要消耗品
  treatDaily() {
    const inf = this.modules.infirmary;
    const lvl = inf && inf.built ? inf.level : 0;
    const rate = this.getResidentBonus('healRate');
    if (lvl <= 0 && rate <= 0) return null;
    const injured = this.residents.filter(npc =>
      npc && npc.isRecruited && npc.isAlive && npc.hp < npc.maxHp);
    if (!injured.length) return null;
    const useMed = (this.inventory.medicine || 0) > 0;
    if (useMed) this.inventory.medicine -= 1;
    const base = lvl * 10 + (rate > 0 ? 8 : 0);
    const heal = Math.max(1, Math.round(base * (1 + rate) * (useMed ? 1 : 0.5)));
    for (const npc of injured) npc.hp = Math.min(npc.maxHp, npc.hp + heal);
    return { heal, healed: injured.length, med: useMed };
  }

  // 居民每天自动产出（人数越多产出越高，工坊有加成）
  // 种植园的食物在 consumeDaily 里结算，这里不再重复计入，避免双倍产出
  produceDaily() {
    const n = this.getResidentCount();
    if (n <= 0) return null;
    const material = n * 2 + (this.modules.workshop.built ? this.modules.workshop.level * 3 : 0);
    const food = Math.floor(Math.floor(n * 1.2) * (1 + this.getResidentBonus('foodProduction')));
    const water = Math.floor(n * 0.7);
    this.inventory.material += material;
    this.inventory.food += food;
    this.inventory.water += water;
    return { material, food, water };
  }

  buildModule(id) {
    const m = this.modules[id];
    if (!m || (m.built && m.level >= this.maxLevel)) return false;
    const cost = this.moduleCost(m);
    if (this.inventory.material < cost) return false;
    this.inventory.material -= cost;
    m.built = true;
    m.level = (m.level || 0) + 1;
    const built = Object.values(this.modules).filter(x => x.built).length;
    this.level = Math.min(this.maxLevel, Math.floor(built / 2));
    return true;
  }

  recruitNPC(npc) {
    if (!npc || !npc.isAlive || npc.isRecruited || this.getResidentCount() >= 8 || this.residents.includes(npc)) return false;
    npc.isRecruited = true;
    npc.x = this.x + (Math.random() - 0.5) * 3;
    npc.y = this.y + (Math.random() - 0.5) * 3;
    this.residents.push(npc);
    return true;
  }

  supplyExcavator(ex) {
    const need = ex.maxFuel - ex.fuel;
    const fromReserve = Math.min(this.inventory.fuel, need);
    ex.refuel(fromReserve);
    this.inventory.fuel -= fromReserve;
    const rest = need - fromReserve;
    if (rest > 0 && this.inventory.oil > 0) {
      const used = Math.min(this.inventory.oil, rest);
      ex.refuel(used);
      this.inventory.oil -= used;
    }
  }

  render(r) {
    const wx = this.x, wy = this.y;
    const S = 6;
    const hs = S / 2;
    const z = r.camZoom;

    r.castShadow(wx - hs - 0.8, wy - hs - 1.2, wx + hs + 0.8, wy + hs + 0.8, 0.46, 3.4);

    // ================= 1. 凿山三级石台（后高前低） =================
    const stoneD = '#5C5344';
    const stoneM = '#7E7464';
    const stoneL = '#968B78';
    const conc = '#9E9584';
    const concD = '#6E6759';

    // 一级：贴着山脚的挡土石台（最高）
    r.box(wx, wy - 3.5, 0, 7.0, 2.0, 1.72, stoneM, { outline: stoneD });
    r.box(wx, wy - 3.5, 1.72, 7.2, 2.2, 0.14, stoneL, { outline: stoneD, outlineWidth: 0.8 });
    // 台面上插着的岩块（与背后山崖咬合）
    const rocks = [[-2.6, -3.9, 0.5], [-1.2, -4.2, 0.8], [1.4, -4.1, 0.7], [2.7, -3.8, 0.45]];
    for (const rk of rocks) {
      r.box(wx + rk[0], wy + rk[1], 1.78, rk[2] * 2, rk[2] * 1.6, rk[2] * 1.5,
        '#93876F', { outline: stoneD, outlineWidth: 0.8, rim: false });
    }

    // 二级：主楼基座
    r.box(wx, wy - 2.2, 0, 7.6, 1.7, 0.95, stoneL, { outline: stoneD });
    // 石阶（从前院上到二级台）
    for (let i = 0; i < 4; i++) {
      r.box(wx - 2.7, wy - 0.95 + i * 0.24, 0, 1.5, 0.3, 0.24 + i * 0.18,
        i % 2 ? '#9E9382' : '#A79C8A', { outline: stoneD, outlineWidth: 0.7, rim: false });
    }

    // 前院混凝土地台
    r.box(wx, wy + 0.6, 0, 7.0, 3.2, 0.22, conc, { outline: concD });
    for (let i = -1; i <= 1; i++) {
      r.wline(wx, wy + 0.6, 0.23, [i * 2.2, -1.5, 0], [i * 2.2, 1.5, 0],
        'rgba(110,96,78,0.35)', 1);
    }
    // 前坡道（挖掘机上下）
    r.box(wx + 2.7, wy + 2.2, 0, 2.0, 1.4, 0.14, '#968C7A', { outline: concD, outlineWidth: 0.8 });

    // ================= 2. 主楼（混凝土，背靠山体） =================
    const bx = wx, by = wy - 2.05;
    // 楼体
    r.box(bx, by, 0.95, 4.6, 2.7, 2.35, conc, { outline: '#6E685A' });
    // 勒脚石带
    r.box(bx, by, 0.95, 4.72, 2.82, 0.34, '#8C8271', { outline: stoneD, outlineWidth: 0.8 });
    // 正面：大铁门 + 门框
    r.wpoly(bx, by, 0, [
      [-0.72, 1.356, 0.34], [0.70, 1.356, 0.34], [0.70, 1.356, 1.86], [-0.72, 1.356, 1.86]
    ], '#4A4F52', { stroke: '#2E3234', lineWidth: 1.2 });
    r.wline(bx, by, 0, [0, 1.362, 0.34], [0, 1.362, 1.86], '#8E979B', 1.6);
    r.wline(bx, by, 0, [-0.72, 1.362, 1.10], [0.70, 1.362, 1.10], 'rgba(30,32,34,0.5)', 1);
    // 铁门警示斜纹
    for (let i = 0; i < 4; i++) {
      r.wline(bx, by, 0, [-0.7 + i * 0.34, 1.365, 0.42], [-0.42 + i * 0.34, 1.365, 1.02],
        'rgba(226,178,70,0.55)', 2.2);
    }
    // 侧窗（射击孔）
    for (let i = 0; i < 2; i++) {
      r.wpoly(bx, by, 0, [
        [-1.86, 0.62 + i * 0.42, 1.42], [-1.62, 0.62 + i * 0.42, 1.42],
        [-1.62, 0.62 + i * 0.42, 1.72], [-1.86, 0.62 + i * 0.42, 1.72]
      ], '#2F3A3E', { stroke: '#5E6A6E', lineWidth: 0.8 });
    }
    // 平屋顶 + 女儿墙
    r.roofFlat(bx, by, 3.30, 4.7, 2.8, '#7C8384', { thickness: 0.16, parapetHeight: 0.2 });
    // 屋顶设备：水塔 / 天线 / 太阳能板
    r.waterTank(bx - 1.25, by - 0.45, 3.46, 0.42, 0.66);
    r.dish(bx + 1.35, by - 0.55, 3.46, 0.7);
    r.box(bx + 0.45, by + 0.55, 3.46, 1.1, 0.72, 0.05, '#3F4E63', { outline: '#2A3546', outlineWidth: 0.7 });
    // 天线杆
    r.wline(bx - 0.35, by - 0.25, 3.46, [0, 0, 0], [0, 0, 1.5], '#6E7477', 1.6);
    r.wline(bx - 0.35, by - 0.25, 5.0, [-0.28, 0, 0], [0.28, 0, 0], '#8A9092', 1.2);

    // 背面凿入山体的混凝土拱（视觉上把楼和山连起来）
    r.box(bx, by - 1.55, 0.95, 5.2, 1.0, 2.2, '#9B9384', { outline: '#6F685B', outlineWidth: 0.9 });
    r.wpoly(bx, by - 1.55, 0, [
      [-1.4, 0.505, 1.15], [1.4, 0.505, 1.15], [1.1, 0.505, 2.5], [-1.1, 0.505, 2.5]
    ], '#3A3E40', { stroke: '#5E6669', lineWidth: 1 });

    // ================= 3. 哨塔 =================
    const tx = wx - 3.35, ty = wy - 2.55;
    r.box(tx, ty, 0.95, 1.3, 1.3, 2.5, '#8E8676', { outline: '#635C4F' });
    r.box(tx, ty, 3.45, 1.6, 1.6, 0.9, '#9A9182', { outline: '#635C4F' });
    r.wpoly(tx, ty, 0, [
      [-0.55, 0.81, 3.75], [0.55, 0.81, 3.75], [0.55, 0.81, 4.18], [-0.55, 0.81, 4.18]
    ], '#2F3A3E', { stroke: '#5E6A6E', lineWidth: 0.8 });
    r.roofPyramid(tx, ty, 4.35, 1.9, 1.9, 0.75, '#6E7A6C', {});
    // 塔梯
    for (let i = 0; i < 6; i++) {
      r.wline(tx + 0.7, ty + 0.3, 1.0 + i * 0.34, [0, 0, 0], [0.28, 0, 0.06], '#5A5245', 1.6);
    }

    // ================= 4. 前院细节 =================
    // 沙袋胸墙（正对入口方向）
    for (let i = -3; i <= 3; i++) {
      const s = i % 2 ? 0.34 : 0.3;
      r.box(wx + i * 0.52, wy + 2.55, 0.3, 0.48, 0.42, s,
        i % 2 ? '#A89675' : '#B6A582', { outline: '#7C6C50', outlineWidth: 0.7, rim: false });
    }
    // 脚手架
    for (let k = 0; k < 2; k++) {
      const sx2 = wx + 3.1 + k * 0.55;
      r.wline(sx2, wy - 0.4, 0.3, [0, 0, 0], [0, 0, 2.6], '#7A6A4E', 1.8);
      r.wline(sx2, wy + 1.1, 0.3, [0, 0, 0], [0, 0, 2.0], '#7A6A4E', 1.8);
    }
    r.wline(wx + 3.1, wy - 0.4, 2.1, [0, 0, 0], [0.55, 0, 0], '#8A7857', 1.5);
    r.wline(wx + 3.1, wy + 1.1, 1.7, [0, 0, 0], [0.55, 0, 0], '#8A7857', 1.5);
    // 油桶堆
    r.box(wx - 3.3, wy + 1.5, 0.3, 0.5, 0.5, 0.62, '#8C5A3C', { outline: '#5E3A26', outlineWidth: 0.7 });
    r.box(wx - 3.3, wy + 1.5, 0.92, 0.5, 0.5, 0.62, '#5A6E72', { outline: '#3C4A4E', outlineWidth: 0.7 });

    // ================= 5. 模块建筑（建在前院） =================
    const mods = {
      storage:   { x: -2.3, y: 1.0, w: 1.4, c: '#8D6E63', roof: '#6D4C41', type: 'flat' },
      workshop:  { x: 2.3, y: 1.0, w: 1.4, c: '#7E8C93', roof: '#5C7C93', type: 'gable' },
      garden:    { x: -2.4, y: -0.3, w: 1.4, c: '#7CB342', roof: '#558B2F', type: 'flat' },
      infirmary: { x: 2.4, y: -0.3, w: 1.35, c: '#E57373', roof: '#C62828', type: 'gable' },
      defense:   { x: -3.6, y: 0.35, w: 1.05, c: '#8A9296', roof: '#6A7478', type: 'flat' },
      refining:  { x: 3.6, y: 0.35, w: 1.15, c: '#8E7BA0', roof: '#6A4E8A', type: 'pyramid' },
      cistern:   { x: 0.9, y: 1.75, w: 1.1, c: '#4E8FB8', roof: '#2F6C92', type: 'flat' },
      // 第二批设施（前院后排）
      radioTower:{ x: -1.05, y: 1.95, w: 0.85, c: '#7E8C93', roof: '#5C7C93', type: 'flat' },
      purifier:  { x: 0.05, y: 0.45, w: 0.85, c: '#4E8FB8', roof: '#2F6C92', type: 'flat' },
      repairShop:{ x: 3.5, y: 2.2, w: 0.9, c: '#8A9296', roof: '#6A7478', type: 'flat' },
      greenhouse:{ x: 2.15, y: 2.2, w: 1.0, c: '#9CCC65', roof: '#7CB342', type: 'flat' },
      kennel:    { x: -3.45, y: 1.85, w: 0.85, c: '#A1887F', roof: '#795548', type: 'gable' },
      // 第三批设施
      generator: { x: 0.6, y: -0.55, w: 0.95, c: '#8A8E84', roof: '#6E7268', type: 'flat' },
      watchtower:{ x: 1.15, y: 0.6, w: 0.8, c: '#9A9182', roof: '#6E7A6C', type: 'pyramid' },
      morgue:    { x: -0.75, y: 0.9, w: 0.8, c: '#9A9A94', roof: '#6E6E68', type: 'flat' },
      wall:      { x: 0, y: 2.95, w: 1.2, c: '#8E8A80', roof: '#6E6A60', type: 'flat' }
    };
    const baseZ = 0.3;

    for (const [id, m] of Object.entries(mods)) {
      const mm = this.modules[id];
      const bx2 = wx + m.x, by2 = wy + m.y;
      // 加固城墙：沿前院边缘横着砌，不走普通模块造型
      if (id === 'wall') {
        if (mm.built) {
          for (let i = -3; i <= 3; i++) {
            if (i === 0) continue;   // 中间留门
            r.box(bx2 + i * 1.1, by2, baseZ, 1.05, 0.5, 0.85, '#8E8A80',
              { outline: '#5E5A50', outlineWidth: 0.9 });
            // 墙顶钢筋
            r.wline(bx2 + i * 1.1, by2, baseZ + 0.86, [-0.3, 0, 0], [0.3, 0, 0],
              '#7A4A32', 1.2, 0.8);
          }
        }
        continue;
      }
      if (mm.built) {
        r.box(bx2, by2, baseZ, m.w, m.w, 0.9, m.c, { outline: '#4A3A2C' });
        if (m.type === 'gable') r.roofGable(bx2, by2, baseZ + 0.9, m.w, m.w, 0.45, m.roof, { overhang: 0.12 });
        else if (m.type === 'pyramid') r.roofPyramid(bx2, by2, baseZ + 0.9, m.w, m.w, 0.55, m.roof, {});
        else r.roofFlat(bx2, by2, baseZ + 0.9, m.w, m.w, m.roof, { thickness: 0.1, parapetHeight: 0.14 });
        if (id === 'garden') {
          for (let i = 0; i < 4; i++) {
            r.box(bx2 - 0.4 + (i % 2) * 0.5, by2 - 0.3 + Math.floor(i / 2) * 0.5, baseZ + 1.0, 0.3, 0.3, 0.16,
              '#4E7A2A', { outline: '#3A5C1E', outlineWidth: 0.8, shadowAO: false, rim: false });
          }
        }
        // 第二批设施的辨识细节
        if (id === 'radioTower') {
          r.wline(bx2, by2, baseZ + 1.02, [0, 0, 0], [0, 0, 1.55], '#8A9092', 1.5);
          r.dish(bx2, by2, baseZ + 2.35, 0.5);
        }
        if (id === 'purifier') {
          r.cylinder(bx2, by2, baseZ + 0.9, 0.3, 0.52, '#5EA8C8');
        }
        if (id === 'greenhouse') {
          // 棚膜 + 菜畦
          r.box(bx2, by2, baseZ + 0.92, 0.9, 0.9, 0.3, 'rgba(210,240,225,0.5)',
            { shadowAO: false, rim: false });
          for (let i = 0; i < 3; i++) {
            r.box(bx2 - 0.28 + i * 0.28, by2, baseZ + 1.24, 0.16, 0.78, 0.1, '#6A9A3E',
              { outline: '#4E7A2A', outlineWidth: 0.6, shadowAO: false, rim: false });
          }
        }
        if (id === 'repairShop') {
          // 卷帘门
          r.box(bx2, by2 + m.w * 0.5 + 0.01, baseZ + 0.08, 0.6, 0.05, 0.64, '#5E6668',
            { outline: '#3A4244', outlineWidth: 0.8, shadowAO: false, rim: false });
        }
        if (id === 'kennel') {
          // 狗屋门洞 + 食盆
          const kp = r.worldToScreen(bx2, by2 + m.w * 0.5 + 0.02, baseZ + 0.42);
          r.ctx.save();
          r.ctx.fillStyle = '#3A2A20';
          r.ctx.beginPath();
          r.ctx.arc(kp.x, kp.y + 4 * r.camZoom, 9 * r.camZoom, Math.PI, 0);
          r.ctx.fill();
          r.ctx.restore();
          r.box(bx2 + 0.55, by2 + m.w * 0.5 + 0.26, baseZ + 0.02, 0.18, 0.18, 0.07, '#9E9E9E',
            { shadowAO: false, rim: false });
        }
        if (id === 'generator') {
          // 排气管 + 油桶 + 噪声灯
          r.cylinder(bx2 + 0.32, by2 - 0.28, baseZ + 0.9, 0.1, 0.8, '#5E6258');
          r.cylinder(bx2 + 0.32, by2 - 0.28, baseZ + 1.7, 0.14, 0.08, '#3E4238');
          r.barrel(bx2 - 0.6, by2 + 0.45, baseZ, '#8C5A3C');
          if (r.darkK > 0.25) r.windowGlow(bx2, by2, baseZ + 0.5, 0.5);
        }
        if (id === 'watchtower') {
          // 高桅杆 + 探照灯
          r.wline(bx2, by2, baseZ + 0.95, [0, 0, 0], [0, 0, 2.0], '#6E6A5E', 1.6);
          r.box(bx2 + 0.18, by2, baseZ + 2.85, 0.22, 0.22, 0.18, '#4E4A40', { shadowAO: false });
          if (r.darkK > 0.2) r.windowGlow(bx2, by2, baseZ + 0.8, 0.65);
        }
        if (id === 'morgue') {
          // 烟囱 + 冷柜风机
          r.cylinder(bx2 - 0.28, by2 - 0.28, baseZ + 0.9, 0.12, 0.9, '#7E7E78');
          r.box(bx2 + 0.28, by2 + 0.38, baseZ + 0.1, 0.4, 0.3, 0.32, '#8A8E88',
            { outline: '#5E625C', outlineWidth: 0.7, shadowAO: false });
        }
      } else {
        // 未建造：虚线地基
        const ctx = r.ctx;
        const p = r.worldToScreen(bx2, by2, baseZ);
        ctx.save();
        ctx.setLineDash && ctx.setLineDash([5, 4]);
        ctx.strokeStyle = 'rgba(80,60,40,0.55)';
        ctx.lineWidth = 1.4;
        const a = r.worldToScreen(bx2 - m.w / 2, by2 - m.w / 2, baseZ);
        const b = r.worldToScreen(bx2 + m.w / 2, by2 - m.w / 2, baseZ);
        const c = r.worldToScreen(bx2 + m.w / 2, by2 + m.w / 2, baseZ);
        const d = r.worldToScreen(bx2 - m.w / 2, by2 + m.w / 2, baseZ);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
        ctx.closePath();
        ctx.stroke();
        ctx.setLineDash && ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(80,60,40,0.65)';
        ctx.font = UI.font((13 * r.camZoom), true, 'sans-serif');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+', p.x, p.y);
        ctx.restore();
      }
    }

    // 资源看板
    const bp = r.worldToScreen(wx, wy - 2.0, 4.9);
    const ctx = r.ctx;
    const bw = 132 * r.camZoom, bh = 58 * r.camZoom;
    ctx.save();
    r.roundRect(bp.x - bw / 2, bp.y, bw, bh, 10, 'rgba(38,28,20,0.82)', 'rgba(232,178,60,0.75)', 2);
    ctx.font = UI.font((11 * r.camZoom), true, 'sans-serif');
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#F3E4C6';
    const rows = [
      '💧 ' + this.inventory.water + '    🍖 ' + this.inventory.food,
      '⛽ ' + this.inventory.fuel + '   🧱 ' + this.inventory.material,
      '👥 ' + this.getResidentCount() + '/8'
    ];
    for (let i = 0; i < rows.length; i++) {
      ctx.fillText(rows[i], bp.x - bw / 2 + 12, bp.y + 15 * r.camZoom + i * 16 * r.camZoom);
    }
    ctx.restore();

    // 夜间：铁门灯串 + 哨塔探照灯 + 篝火
    if (r.darkK > 0.22) {
      const nk = r.darkK;
      const bulbs = [
        [-2.1, -0.68, 2.05], [-1.0, -0.68, 2.12], [0.1, -0.68, 2.12],
        [1.2, -0.68, 2.05], [2.0, -0.6, 1.95]
      ];
      for (const bb of bulbs) r.windowGlow(wx + bb[0], wy + bb[1], bb[2], 0.22);
      const c2 = r.ctx;
      c2.save();
      c2.fillStyle = '#FFD88A';
      for (const bb of bulbs) {
        const p = r.worldToScreen(wx + bb[0], wy + bb[1], bb[2]);
        c2.beginPath();
        c2.arc(p.x, p.y, 2.2 * r.camZoom, 0, Math.PI * 2);
        c2.fill();
      }
      // 篝火
      const fx = wx - 3.6, fy = wy + 2.9;
      const fp = r.worldToScreen(fx, fy, 0.14);
      const flick = 0.74 + 0.26 * Math.sin(r.time * 11) * Math.sin(r.time * 5.3);
      const R = 48 * r.camZoom * flick;
      c2.globalCompositeOperation = 'lighter';
      const fg = c2.createRadialGradient(fp.x, fp.y, 0, fp.x, fp.y, R);
      fg.addColorStop(0, 'rgba(255,190,100,' + (0.5 * nk) + ')');
      fg.addColorStop(0.5, 'rgba(255,142,62,' + (0.18 * nk) + ')');
      fg.addColorStop(1, 'rgba(255,120,50,0)');
      c2.fillStyle = fg;
      c2.beginPath();
      c2.arc(fp.x, fp.y, R, 0, Math.PI * 2);
      c2.fill();
      c2.beginPath();
      c2.moveTo(fp.x - 4 * r.camZoom, fp.y);
      c2.quadraticCurveTo(fp.x - 2 * r.camZoom, fp.y - 10 * r.camZoom * flick,
        fp.x, fp.y - 15 * r.camZoom * flick);
      c2.quadraticCurveTo(fp.x + 3 * r.camZoom, fp.y - 8 * r.camZoom * flick,
        fp.x + 4 * r.camZoom, fp.y);
      c2.closePath();
      c2.fillStyle = 'rgba(255,172,76,0.88)';
      c2.fill();
      c2.restore();
      r.wline(fx, fy, 0.05, [-0.3, 0, 0], [0.3, 0, 0], '#5A3A22', 3);
    }

    // 耐久条与破损痕迹
    if (this.hp < this.maxHp) {
      r.healthBar(this.x, this.y, 5.0, this.hp, this.maxHp, 90 * r.camZoom);
    }
    if (this.hp < this.maxHp * 0.5) {
      r.wpoly(wx, wy - 2.05, 0, [
        [-1.9, 1.366, 0.5], [-0.9, 1.366, 0.42], [-1.1, 1.366, 1.5], [-2.0, 1.366, 1.35]
      ], 'rgba(46,30,20,0.45)');
      r.wline(wx, wy - 2.05, 0, [1.5, 1.368, 2.2], [1.0, 1.368, 0.9], 'rgba(40,26,16,0.55)', 1.4);
    }
  }
}

module.exports = { Shelter };
