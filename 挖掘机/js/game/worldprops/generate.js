// 由 worldProps.js 按功能拆分：方法原样迁移，install() 挂到原型，行为不变
const { UI } = require('../../ui/uiTheme.js');
const { Zombie } = require('../../entities/zombie.js');
const { renderWildProp, NODE_DEFS, NODE_SPAWN, NODE_KINDS } = require('../wildProps.js');
const { REGIONS, ROADS, regionAt, randomPointInRegion } = require('../worldRegions.js');
const { DESTRUCT_DEFS, TREE_DESTRUCT_DEFS, FALLBACK_DESTRUCT, rollLoot } = require('./shared.js');
// ============================================================
// 地表道具 / 资源节点的生成与刷新
// ============================================================
module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
  generateProps() {
    // 开阔荒野的基础点缀
    const base = ['rock', 'rock', 'rock', 'deadTree', 'tires', 'barrel', 'planks', 'cactus',
      'shrub', 'shrub', 'tumbleweed', 'palm', 'wreck', 'sign', 'bones',
      'crater', 'boulder', 'boulder'];
    const desertKinds = base.concat(base).concat([
      'container', 'billboard', 'powerPole', 'camelBones', 'busStop', 'piano',
      'motorcycle', 'stroller', 'sandbags', 'radSign', 'tentCamp', 'clothesline',
      'fireBarrel', 'satelliteDish', 'trafficLight', 'vendingMachine']);

    const place = (x, y, kind, opts) => {
      const o = opts || {};
      if (Math.abs(x) > this.width / 2 - 3 || Math.abs(y) > this.height / 2 - 3) return false;
      if (this.inCamp(x, y, -2.2)) return false;
      const tl = this.getTileAt(x, y);
      if (!tl) return false;
      const wet = tl.type === 'water' || tl.type === 'mud' || tl.type === 'sea';
      if (o.water ? !wet : wet) return false;
      if (o.water === 'mud' && tl.type !== 'mud') return false;
      for (const b of this.buildings) {
        if (Math.abs(b.x - x) < b.size * 0.72 && Math.abs(b.y - y) < b.size * 0.72) return false;
      }
      const gap = o.gap || 1.25;
      for (const p of this.props) {
        if (Math.abs(p.x - x) < gap && Math.abs(p.y - y) < gap) return false;
      }
      this.props.push({
        x, y, kind,
        s: o.s == null ? (0.7 + Math.random() * 0.7) : o.s,
        rot: o.rot == null ? Math.random() * Math.PI * 2 : o.rot,
        ang: 0
      });
      return true;
    };

    // ---- 各分区基础散落（只铺一层底，主要道具围绕建筑和街道成组） ----
    for (const rg of REGIONS) {
      const list = rg.propKinds || [];
      if (!list.length) continue;
      const want = Math.round((rg.propTarget || 100) * 0.34);
      let tries = 0, placed = 0;
      while (placed < want && tries < want * 8) {
        tries++;
        const p = randomPointInRegion(rg);
        const kind = list[Math.floor(Math.random() * list.length)];
        const opts = { gap: rg.kind === 'forest' ? 1.05 : 1.35 };
        if (kind === 'reed') { opts.water = 'mud'; opts.gap = 0.8; }
        else if (kind === 'lilyPad') { opts.water = true; opts.gap = 0.9; }
        if (place(p.x, p.y, kind, opts)) placed++;
      }
    }

    // ---- 建筑物前后院：按建筑功能堆对应杂物，形成成群的生活痕迹 ----
    const yardKinds = {
      warehouse: ['container', 'container', 'barrel', 'planks', 'tires'],
      shop: ['stroller', 'tires', 'barrel', 'vendingMachine', 'sign'],
      diner: ['piano', 'tires', 'barrel', 'stroller', 'clothesline'],
      clinic: ['barrel', 'sandbags', 'planks', 'tires'],
      garage: ['tires', 'tires', 'barrel', 'motorcycle', 'planks'],
      gas_station: ['barrel', 'tires', 'wreck', 'sign'],
      house_ruin: ['planks', 'tires', 'clothesline', 'barrel', 'bones', 'shrub'],
      stack: ['container', 'barrel', 'sandbags', 'planks'],
      refinery: ['barrel', 'barrel', 'radSign', 'container', 'fireBarrel'],
      fuel_cistern: ['barrel', 'sandbags', 'fireBarrel', 'radSign'],
      concrete_plant: ['sandbags', 'barrel', 'planks', 'container'],
      rail_yard: ['container', 'planks', 'tires', 'barrel'],
      supermarket: ['stroller', 'tires', 'barrel', 'vendingMachine'],
      rest_stop: ['wreck', 'barrel', 'tires', 'busStop'],
      school_bus: ['tires', 'planks', 'busStop'],
      checkpoint: ['sandbags', 'trafficLight', 'barrel', 'radSign'],
      bunker: ['sandbags', 'radSign', 'barrel'],
      comms_tower: ['barrel', 'sandbags', 'satelliteDish'],
      dam_gate: ['sandbags', 'barrel', 'planks'],
      water_tower: ['barrel', 'planks', 'tires'],
      wind_pump: ['planks', 'barrel', 'tires'],
      tractor: ['hayBale', 'planks', 'barrel'],
      solar_farm: ['planks', 'barrel', 'sandbags'],
      drive_in: ['stroller', 'wreck', 'tires', 'billboard'],
      airplane_fuselage: ['crater', 'bones', 'planks', 'barrel'],
      highspeed_rail: ['planks', 'tires', 'barrel', 'crater']
    };
    const countByZone = { city: 2, town: 2, village: 3, forest: 2, industrial: 3, military: 3, lake: 2, wreck: 4, roadside: 2, wild: 1 };
    for (const b of this.buildings) {
      const pool = yardKinds[b.type];
      if (!pool) continue;
      const n = Math.floor(Math.random() * 2) + (countByZone[b.zone] || 1);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const dist = 3.2 + Math.random() * 3.4;
        const x = b.x + Math.cos(a) * dist;
        const y = b.y + Math.sin(a) * dist;
        const kind = pool[Math.floor(Math.random() * pool.length)];
        place(x, y, kind, { gap: kind === 'container' ? 1.9 : 1.1 });
      }
    }

    // ---- 城区空地：废弃停车场 / 小广场，保证街区有疏有密 ----
    for (const lot of (this.buildingLots || [])) {
      if (Math.random() < 0.35) continue;
      const n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const x = lot.x + (Math.random() - 0.5) * 7;
        const y = lot.y + (Math.random() - 0.5) * 7;
        const kind = ['wreck', 'wreck', 'tires', 'barrel', 'stroller', 'streetLamp', 'billboard'][Math.floor(Math.random() * 7)];
        place(x, y, kind, { gap: 1.4 });
      }
    }

    // ---- 街道家具：城区与小镇沿街路灯、车辆，强化“街”的感觉 ----
    const city = REGIONS[7];
    for (let du = -22; du <= 22; du += 11) {
      for (const dv of [-4.1, 4.1]) {
        const u = city.u + du, v = city.v + dv;
        place((u + v) / 2, (u - v) / 2, 'streetLamp', { gap: 1.6 });
      }
      if (Math.random() < 0.6) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const u = city.u + du + 3, v = city.v + side * 2.6;
        place((u + v) / 2, (u - v) / 2, Math.random() < 0.5 ? 'wreck' : 'motorcycle',
          { gap: 1.4, rot: Math.PI / 4 });
      }
    }
    const town = REGIONS[3];
    for (let du = -18; du <= 18; du += 9) {
      for (const dv of [-5.0, 5.0]) {
        const u = town.u + du, v = town.v + dv;
        place((u + v) / 2, (u - v) / 2, 'streetLamp', { gap: 1.6 });
      }
      if (Math.random() < 0.5) {
        const u = town.u + du, v = town.v + (Math.random() < 0.5 ? -2.4 : 2.4);
        place((u + v) / 2, (u - v) / 2, 'wreck', { gap: 1.4 });
      }
    }

    // ---- 村庄：田埂上的干草垛与农具 ----
    const village = REGIONS[4];
    for (let i = 0; i < 90; i++) {
      const p = randomPointInRegion(village);
      const tl = this.getTileAt(p.x, p.y);
      if (!tl) continue;
      if (tl.type === 'field' && Math.random() < 0.5) {
        place(p.x, p.y, 'hayBale', { gap: 2.0, s: 0.85 + Math.random() * 0.4 });
      } else if (Math.random() < 0.18) {
        place(p.x, p.y, Math.random() < 0.5 ? 'planks' : 'tires', { gap: 1.6 });
      }
    }

    // ---- 工业区：厂区围栏与油桶阵 ----
    const ind = REGIONS[6];
    const iu0 = ind.u - 12, iu1 = ind.u + 12, iv0 = ind.v - 16, iv1 = ind.v + 16;
    for (let u = iu0; u <= iu1; u += 4.2) {
      place(((u + iv0) / 2), ((u - iv0) / 2), (Math.random() < 0.5 ? 'razorWire' : 'jerseyBarrier'), { gap: 1.4 });
      place(((u + iv1) / 2), ((u - iv1) / 2), (Math.random() < 0.5 ? 'razorWire' : 'jerseyBarrier'), { gap: 1.4 });
    }
    for (let v = iv0; v <= iv1; v += 4.2) {
      place(((iu0 + v) / 2), ((iu0 - v) / 2), (Math.random() < 0.5 ? 'razorWire' : 'jerseyBarrier'), { gap: 1.4 });
      place(((iu1 + v) / 2), ((iu1 - v) / 2), (Math.random() < 0.5 ? 'razorWire' : 'jerseyBarrier'), { gap: 1.4 });
    }

    // ---- 军事禁区：铁丝网围栏，入口留缺口 ----
    const mil = REGIONS[2];
    for (let a = 0; a < Math.PI * 2; a += 0.22) {
      const du = Math.cos(a) * 15, dv = Math.sin(a) * 13;
      if (du > 2 && Math.abs(dv) < 4.8) continue;   // 南侧入口
      const u = mil.u + du, v = mil.v + dv;
      place((u + v) / 2, (u - v) / 2, Math.random() < 0.65 ? 'razorWire' : 'sandbags', { gap: 1.3 });
    }

    // ---- 坠机荒原：沿坠毁方向的残骸带 ----
    const wreckSite = REGIONS[1];
    for (let i = 0; i < 34; i++) {
      const t = i / 34;
      const u = wreckSite.u - 12 + t * 30 + (Math.random() - 0.5) * 3;
      const v = wreckSite.v - 10 + t * 26 + (Math.random() - 0.5) * 3;
      place((u + v) / 2, (u - v) / 2,
        ['crater', 'planks', 'bones', 'barrel', 'tires'][Math.floor(Math.random() * 5)],
        { gap: 1.05 });
    }

    // ---- 湖畔：岸边破船与芦苇丛 ----
    const lake = REGIONS[0];
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * Math.PI * 2;
      const u = lake.u + Math.cos(a) * (lake.ru - 2);
      const v = lake.v + Math.sin(a) * (lake.rv - 2);
      const x = (u + v) / 2, y = (u - v) / 2;
      const tl = this.getTileAt(x, y);
      if (!tl) continue;
      if (tl.type === 'mud' || tl.type === 'grass') {
        place(x, y, Math.random() < 0.18 ? 'boatWreck' : 'reed', { gap: 1.1 });
      }
    }

    // ---- 公路沿线的车祸与路牌 ----
    const roadKinds = ['wreck', 'busStop', 'powerPole', 'sign', 'trafficLight', 'barrel'];
    for (const rd of ROADS) {
      const du = rd.u2 - rd.u1, dv = rd.v2 - rd.v1;
      const len = Math.hypot(du, dv) || 1;
      const ux = du / len, uy = dv / len;
      const nx = -uy, ny = ux;
      for (let t = 18; t < len - 4; t += 22 + Math.random() * 14) {
        if (Math.random() < 0.42) continue;
        const side = Math.random() < 0.5 ? 1 : -1;
        const off = rd.w / 2 + 1.4 + Math.random() * 1.4;
        const u = rd.u1 + ux * t + nx * off * side;
        const v = rd.v1 + uy * t + ny * off * side;
        const p = { x: (u + v) / 2, y: (u - v) / 2 };
        place(p.x, p.y, roadKinds[Math.floor(Math.random() * roadKinds.length)], { gap: 1.4 });
      }
    }

    // ---- 开阔荒野 ----
    const half = this.width / 2 - 6;
    const target = Math.round(150 * this.scale);
    let placedDesert = 0;
    let tries = 0;
    while (placedDesert < target && tries < target * 6) {
      tries++;
      const x = (Math.random() - 0.5) * half * 2;
      const y = (Math.random() - 0.5) * half * 2;
      if (regionAt(x, y)) continue;           // 分区内已有专属布置
      if (this.inCamp(x, y, -2.5)) continue;
      const dtl = this.getTileAt(x, y);
      if (!dtl || dtl.type === 'sea' || dtl.type === 'water') continue;   // 海面不放杂物
      this.props.push({
        x, y,
        kind: desertKinds[Math.floor(Math.random() * desertKinds.length)],
        s: 0.7 + Math.random() * 0.7,
        rot: Math.random() * Math.PI * 2,
        ang: 0
      });
      placedDesert++;
    }
  },
  // 可采集资源节点：按分区投放不同资源，靠近自动采集，之后原地再生
  generateResourceNodes() {
    this.resourceNodes = [];
    const poolDesert = NODE_SPAWN && NODE_SPAWN.length ? NODE_SPAWN : NODE_KINDS;

    const addNode = (x, y, kind) => {
      if (this.inCamp(x, y, -3)) return false;
      const tl = this.getTileAt(x, y);
      if (!tl || tl.type === 'water' || tl.type === 'mud' || tl.type === 'sea') return false;
      for (const b of this.buildings) {
        if (Math.abs(b.x - x) < b.size * 0.9 && Math.abs(b.y - y) < b.size * 0.9) return false;
      }
      for (const p of this.resourceNodes) {
        if (Math.abs(p.x - x) < 1.2 && Math.abs(p.y - y) < 1.2) return false;
      }
      const node = {
        x, y,
        kind,
        s: 0.9 + Math.random() * 0.45,
        rot: Math.random() * Math.PI * 2,
        ang: 0,
        node: true,
        ready: true,
        regrow: 0
      };
      this.props.push(node);
      this.resourceNodes.push(node);
      return true;
    };

    // 分区资源：森林多食物，城区多材料药品，工业区多油料，军事区多军火
    for (const rg of REGIONS) {
      const pool = rg.nodePool || [];
      if (!pool.length) continue;
      const want = rg.nodeCount || 6;
      let tries = 0, placed = 0;
      while (placed < want && tries < want * 60) {
        tries++;
        const p = randomPointInRegion(rg);
        if (addNode(p.x, p.y, pool[Math.floor(Math.random() * pool.length)])) placed++;
      }
    }

    // 荒野零散节点
    const half = this.width / 2 - 8;
    let tries = 0;
    const want = Math.round(8 * this.scale);
    let placed = 0;
    while (placed < want && tries < want * 40) {
      tries++;
      const x = (Math.random() - 0.5) * half * 2;
      const y = (Math.random() - 0.5) * half * 2;
      if (regionAt(x, y)) continue;
      if (addNode(x, y, poolDesert[Math.floor(Math.random() * poolDesert.length)])) placed++;
    }

    // 营地门口的资源带：沿大门外的公路两侧布置，居民出门就能采
    const c = this.camp;
    if (c) {
      const gateSpots = [
        ['oilShale', 7, -5.5], ['batteryPack', 9, 6.0], ['tankerTruck', 17, -7.5],
        ['scrapPile', 6, 7.5], ['cans', 12, 8.5], ['seaberry', 6, -7.0],
        ['medbox', 15, 5.0], ['scrapPile', 19, -5.5], ['cactusFruit', 11, -8.5]
      ];
      for (const [kind, du, dv] of gateSpots) {
        const u = c.uMax + du + (Math.random() - 0.5) * 1.6;
        const v = (c.gateV || 0) + dv + (Math.random() - 0.5) * 1.6;
        addNode(c.x + (u + v) / 2, c.y + (u - v) / 2, kind);
      }
    }
  },
  // 资源节点产出对应的入库类型（燃料/石油优先，其次是食物、饮水、药品、材料）
  carryTypeForNode(kind) {
    const def = NODE_DEFS[kind];
    if (!def) return 'material';
    const outs = def.outputs || [{ type: def.type }];
    const order = ['fuel', 'oil', 'food', 'water', 'medicine', 'material'];
    for (const t of order) {
      if (outs.some(o => o && o.type === t)) return t;
    }
    return 'material';
  },
  // 这个资源节点能否产油/产燃料（幸存者找油、营地送油用）
  isFuelNode(kind) {
    const def = NODE_DEFS[kind];
    if (!def) return false;
    const outs = def.outputs || [{ type: def.type }];
    return outs.some(o => o && (o.type === 'oil' || o.type === 'fuel'));
  },
  // 节点采集：挖掘机靠近 → 掉出资源 → 进入再生计时
  updateResourceNodes(dt) {
    const ex = this.excavator;
    if (!ex || !this.resourceNodes.length) return;
    for (const n of this.resourceNodes) {
      if (!n.ready) {
        n.regrow -= dt;
        if (n.regrow <= 0) { n.ready = true; n.regrow = 0; }
        continue;
      }
      const dx = ex.x - n.x, dy = ex.y - n.y;
      const d2 = dx * dx + dy * dy;
      const def = NODE_DEFS[n.kind];
      if (!def) continue;
      // 高难度节点：靠近会持续受到辐射伤害
      if (def.hazard && d2 < 4.4) ex.takeDamage(3 * dt);
      if (d2 > 2.1) continue;
      // 兼容单产出（type/amount）与多产出（outputs）两种定义
      const outs = def.outputs || [{ type: def.type, amount: def.amount }];
      for (const o of outs) {
        if (!o || !o.type || !o.amount) continue;
        const amount = o.amount[0] + Math.floor(Math.random() * (o.amount[1] - o.amount[0] + 1));
        this.spawnResourceDrop(n.x, n.y, o.type, amount);
      }
      // 变异巢穴：采集会惊醒丧尸
      if (def.spawnZombie) {
        for (let i = 0; i < def.spawnZombie; i++) {
          const zx = n.x + (Math.random() - 0.5) * 1.8;
          const zy = n.y + (Math.random() - 0.5) * 1.8;
          this.zombies.push(new Zombie(zx, zy, this.getRandomZombieType()));
        }
      }
      n.ready = false;
      n.regrow = def.regrow || 150;
    }
  },
  // ==========================================================
  // 可破坏物件：初始化 / 命中 / 摧毁 / 碰撞 / 状态渲染
  // ==========================================================

  // 物件的稳定标识：同一张地图（种子一致）刷新后仍能对应上
  propKey(p) {
    const prefix = p && p.isTree ? 'tree|' : 'prop|';
    return prefix + (p && p.kind ? p.kind : '?') + '|' +
      Math.round((p ? p.x : 0) * 10) + '|' + Math.round((p ? p.y : 0) * 10);
  }
    });
  }
};
