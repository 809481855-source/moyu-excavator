// ============================================================
// 建筑类型配置与渲染器注册表
// ============================================================

// ============================================================
// 类型配置
// ============================================================
const BUILDING_TYPES = {
  warehouse:        { sx: 4.2, sy: 3.2, height: 2.36, rise: 1.0, hp: 420, name: '废弃仓库',
    loot: { material: [6, 12], food: [2, 5], medicine: [0, 2] } },
  garage:           { sx: 3.4, sy: 2.9, height: 2.41, rise: 0.4, hp: 320, name: '维修车库',
    loot: { material: [5, 10], fuel: [1, 3] } },
  diner:            { sx: 4.6, sy: 2.6, height: 2.31, rise: 0.72, hp: 300, name: '路边餐厅',
    loot: { food: [5, 10], water: [4, 8], noodle: [2, 4] } },
  stack:            { sx: 3.0, sy: 2.6, height: 2.11, rise: 0.4, hp: 260, name: '集装箱堆场',
    loot: { material: [8, 14], fuel: [1, 2] } },
  shop:             { sx: 2.4, sy: 2.0, height: 1.86, rise: 0.55, hp: 180, name: '便利店',
    loot: { food: [3, 6], water: [3, 6], medicine: [1, 3] } },
  house_ruin:       { sx: 2.2, sy: 1.9, height: 1.16, rise: 0.9, hp: 120, name: '房屋废墟',
    loot: { material: [2, 5] } },
  gas_station:      { sx: 3.6, sy: 2.6, height: 2.6, rise: 0.3, hp: 220, name: '加油站',
    loot: { fuel: [3, 6], oil: [3, 7] } },
  airplane_fuselage:{ sx: 3.2, sy: 3.0, height: 2.0, rise: 0.5, hp: 340, name: '飞机残骸',
    loot: { medicine: [2, 5], material: [4, 8] } },
  highspeed_rail:   { sx: 5.2, sy: 2.2, height: 2.38, rise: 0.3, hp: 380, name: '高铁车厢',
    loot: { material: [6, 12], food: [3, 7] } },
  tractor:          { sx: 2.8, sy: 2.4, height: 1.66, rise: 0.68, hp: 160, name: '农具棚',
    loot: { material: [4, 8], fuel: [1, 3] } },

  // 渲染映射
  supermarket:      { sx: 4.2, sy: 3.2, height: 2.36, rise: 1.0, hp: 400, name: '掩埋超市',
    loot: { food: [6, 12], water: [5, 10], medicine: [1, 3] } },

  // ---- 第一批新增建筑（复用现有渲染器 + 标识物） ----
  clinic:           { sx: 2.6, sy: 2.2, height: 1.86, rise: 0.55, hp: 200, name: '废弃诊所',
    loot: { medicine: [3, 6], water: [2, 4] } },
  rest_stop:        { sx: 4.6, sy: 2.6, height: 2.31, rise: 0.72, hp: 260, name: '沙埋服务区',
    loot: { food: [4, 8], water: [3, 6], noodle: [1, 3] } },
  pesticide_depot:  { sx: 4.2, sy: 3.2, height: 2.36, rise: 1.0, hp: 380, name: '农药仓库',
    loot: { material: [4, 8], food: [1, 3] } },
  pipe_node:        { sx: 2.8, sy: 2.4, height: 1.66, rise: 0.68, hp: 240, name: '输油管节点',
    loot: { oil: [6, 12], fuel: [4, 8] } },
  fuel_cistern:     { sx: 4.0, sy: 3.0, height: 2.6, rise: 0.3, hp: 300, name: '地下油罐',
    loot: { oil: [12, 20] } },
  school_bus:       { sx: 3.4, sy: 2.2, height: 1.6, rise: 0.4, hp: 200, name: '校车残骸',
    loot: { food: [2, 5], material: [3, 6] } },

  // ---- 第二批新增建筑（中难度） ----
  water_tower:      { sx: 3.2, sy: 3.0, height: 2.2, rise: 0.6, hp: 260, name: '倒塌水塔',
    loot: { water: [10, 16], material: [2, 4] } },
  supply_truck:     { sx: 3.8, sy: 2.2, height: 2.3, rise: 0.4, hp: 240, name: '军用补给卡车',
    loot: { medicine: [2, 5], material: [3, 6], fuel: [2, 4] } },
  comms_tower:      { sx: 3.0, sy: 2.6, height: 5.2, rise: 0.5, hp: 300, name: '通讯基站',
    loot: { material: [4, 8], fuel: [2, 4] } },
  drive_in:         { sx: 4.8, sy: 3.0, height: 3.6, rise: 0.6, hp: 300, name: '汽车影院',
    loot: { material: [5, 10], food: [1, 3] } },
  rail_yard:        { sx: 5.2, sy: 2.6, height: 2.6, rise: 0.3, hp: 380, name: '铁路调车场',
    loot: { material: [6, 12], fuel: [2, 5] } },
  solar_farm:       { sx: 5.0, sy: 3.4, height: 1.9, rise: 0.4, hp: 320, name: '光伏电站',
    loot: { material: [6, 12], fuel: [1, 3] } },
  wind_pump:        { sx: 3.0, sy: 2.8, height: 4.6, rise: 0.4, hp: 260, name: '风车水泵',
    loot: { water: [10, 16], material: [2, 4] } },
  checkpoint:       { sx: 4.2, sy: 3.0, height: 2.8, rise: 0.5, hp: 340, name: '军事检查站',
    loot: { medicine: [2, 5], material: [4, 8], fuel: [1, 3] } },
  concrete_plant:   { sx: 5.2, sy: 3.6, height: 3.4, rise: 0.5, hp: 400, name: '混凝土搅拌站',
    loot: { material: [12, 20], fuel: [1, 3] } },

  // ---- 第三批新增建筑（高难度地标） ----
  suspension_bridge:{ sx: 6.0, sy: 2.8, height: 3.4, rise: 1.0, hp: 600, name: '塌陷斜拉桥',
    loot: { material: [10, 18], fuel: [1, 3] } },
  lighthouse:       { sx: 3.4, sy: 3.2, height: 5.2, rise: 0.5, hp: 420, name: '断潮灯塔',
    loot: { medicine: [2, 5], water: [6, 10], material: [3, 6] } },
  wind_turbine:     { sx: 4.0, sy: 3.6, height: 4.6, rise: 0.4, hp: 460, name: '巨型风机',
    loot: { material: [6, 12], fuel: [2, 4] } },
  salt_works:       { sx: 5.2, sy: 3.6, height: 3.4, rise: 0.5, hp: 400, name: '盐田泵站',
    loot: { water: [10, 16], material: [5, 10] } },
  quarantine:       { sx: 2.6, sy: 2.2, height: 1.86, rise: 0.55, hp: 260, name: '隔离医疗舱',
    loot: { medicine: [5, 9], water: [2, 5] } },
  bridge_gate:      { sx: 6.0, sy: 2.8, height: 3.4, rise: 1.0, hp: 620, name: '断桥桥头',
    loot: { material: [8, 14], fuel: [2, 4] } },
  bunker:           { sx: 4.2, sy: 3.4, height: 1.7, rise: 0.6, hp: 800, name: '地下军事地堡',
    loot: { medicine: [4, 8], material: [6, 12], fuel: [2, 5] } },
  refinery:         { sx: 5.6, sy: 4.0, height: 4.4, rise: 0.5, hp: 700, name: '废弃炼油厂',
    loot: { oil: [15, 25], fuel: [8, 15], material: [4, 8] } },
  dam_gate:         { sx: 6.0, sy: 3.0, height: 3.4, rise: 0.6, hp: 750, name: '大坝泄洪闸',
    loot: { water: [15, 24], material: [6, 12] } }
};

const RENDERERS = {};

module.exports = { BUILDING_TYPES, RENDERERS };
