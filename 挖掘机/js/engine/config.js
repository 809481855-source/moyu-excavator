// 简单的游戏状态和配置
const CONFIG = {
  SCREEN_WIDTH: 720,
  SCREEN_HEIGHT: 1440,
  
  // 世界尺寸（瓦片数）— 60×60 的 10 倍大地图（海岛整体再扩大一倍）
  WORLD_WIDTH: 600,
  WORLD_HEIGHT: 600,
  
  // 游戏速度
  TARGET_FPS: 60,

  // 一个游戏日对应的现实秒数（昼夜流速：越大越慢）
  DAY_LENGTH: 360,

  // 恶劣天气开关：暂时关闭沙暴/雨/雷暴/酸雨/雪，只保留晴天
  HARSH_WEATHER_OFF: true,
  
  // 资源类型
  RESOURCE: {
    WATER: 'water',
    FOOD: 'food',
    OIL: 'oil',
    NOODLE: 'noodle',
    MEDICINE: 'medicine',
    BUILDING_MATERIAL: 'material'
  },
  
  // 丧尸类型
  ZOMBIE_TYPE: {
    NORMAL: 'normal',      // 普通丧尸
    FAST: 'fast',          // 快速丧尸
    TANK: 'tank',          // 坦克丧尸
    ACID: 'acid'           // 酸雨变异丧尸
  },
  
  // 天气类型
  WEATHER: {
    CLEAR: 'clear',
    CLOUDY: 'cloudy',
    SANDSTORM: 'sandstorm',
    RAIN: 'rain',
    ACID_RAIN: 'acid_rain',
    SNOW: 'snow',
    THUNDERSTORM: 'thunderstorm'
  },
  
  // 挖掘机参数
  EXCAVATOR: {
    SPEED: 3.5,           // 世界坐标/秒（基础速度，平时就按这个走）
    MOVE_GAIN: 2,         // 履带推进倍率：实际每帧位移 = SPEED × 该值 × dt
    // 赶路加速：连续开车一段时间后临时提速，停下随即回落
    CRUISE_MULT: 1.35,    // 连续赶路时的最高倍率
    CRUISE_RAMP: 2.5,     // 连续开多少秒拉满（期间线性加速）
    CRUISE_DECAY: 4,      // 停车后每秒回落多少倍率
    ROTATION_SPEED: 3.0,  // 弧度/秒
    DIG_RANGE: 3,         // 挖掘距离
    ATTACK_DAMAGE: 25,    // 攻击伤害
    MAX_HP: 500,
    FUEL_MAX: 100,
    CARRY_CAPACITY: 300,  // 最大运载量
    // 车库改装：每项 1~5 级，建材消耗按等级递增
    UPGRADES: {
      bucket:     { name: '铲斗',   icon: '⛏️', costs: [40, 60, 80, 100, 120],   desc: '挖斗伤害' },
      driveshaft: { name: '传动轴', icon: '⚙️', costs: [45, 70, 95, 120, 145],   desc: '移动速度' },
      armor:      { name: '装甲',   icon: '🛡', costs: [50, 75, 100, 125, 150],  desc: '耐久上限' },
      tank:       { name: '油箱',   icon: '⛽', costs: [35, 55, 75, 95, 115],    desc: '燃料上限' }
    }
  },
  
  // 玩家参数
  PLAYER: {
    MAX_HP: 100,
    MAX_HUNGER: 100,
    MAX_THIRST: 100
  }
};

// 游戏状态枚举
const GameState = {
  MENU: 'menu',
  PLAYING: 'playing',
  PAUSED: 'paused',
  GAME_OVER: 'game_over',
  SHELTER: 'shelter'
};

module.exports = { CONFIG, GameState };
