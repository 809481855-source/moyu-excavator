// 世界/地图管理 v3 — 扁平化卡通风格
const { CONFIG } = require('../engine/config.js');
const { REGIONS } = require('./worldRegions.js');

class World {
  constructor() {
    this.width = CONFIG.WORLD_WIDTH;
    this.height = CONFIG.WORLD_HEIGHT;
    this.tileSize = 1;
    // 相对最初 60×60 地图的放大倍数（荒野内容按面积等比生成）
    this.scale = this.width / 60;
    
    // 瓦片地图
    this.tiles = [];
    this.initTiles();
    
    // 实体列表
    this.buildings = [];
    this.zombies = [];
    this.npcs = [];
    this.resourceDrops = [];
    
    // 玩家控制的挖掘机（由GameManager设置）
    this.excavator = null;
    this.shelter = null;
    
    // 天气系统
    this.weather = CONFIG.WEATHER.CLEAR;
    this.weatherTimer = 30;  // 30秒后变化
    this.weatherParticles = [];
    // 天气状态机（类型 / 强度过渡 / 风 / 闪电）
    this.wx = {
      type: CONFIG.WEATHER.CLEAR,
      target: CONFIG.WEATHER.CLEAR,
      k: 0,
      timer: 24,
      wind: 0.22,
      flash: 0,
      nextBolt: 4,
      bolt: null
    };
    this.visibilityFactor = 1;
    this.clock = 0.3;   // 由 GameManager 每帧同步，用于夜间天气权重
    
    // 丧尸刷新
    this.zombieSpawnTimer = 5;
    
    // 探索过的商店/超市位置
    this.discoveredShops = [];

    // 地表散落道具（石块/枯树/轮胎/油桶/木板/仙人掌）
    this.props = [];
    // 可采集的资源节点（与 props 共用同一批对象，便于渲染剔除）
    this.resourceNodes = [];
    // 森林/湖畔树木（独立数组，不写入开发者荒野布局存档）
    this.trees = [];
    // 大地图分区（HUD 小地图与区域提示用）
    this.regionList = REGIONS;
    // 当前所在区划（HUD 与沙盘据此高亮）
    this.currentRegion = null;

    // 被拆除建筑留下的废墟
    this.rubble = [];

    // 可破坏物件：已摧毁记录（不可逆，写进存档）与本次破坏的反馈事件
    this.destroyedProps = new Set();
    this.destroyEvents = [];
    // 建筑/大型物件的破坏特效（爆炸、燃烧、余烬），世界坐标，临时存在
    this.destructionFx = [];
    // 丧尸血迹：世界坐标地面贴花，3 分钟生命周期，可反复叠加
    this.bloodStains = [];

    // 营地：栅栏 + 唯一入口（屏幕左下角）
    this.camp = null;
    this.fence = [];
    this.fencePosts = [];

    // 避难所背后的山体（多层山脊，前低后高）
    this.ridges = [];
    this.crags = [];
    // 营地固定建筑槽位（按规划摆放，不随机）
    this.campStructures = [];
    // 荒地旧公路（残骸沿路成排）
    this.roads = [];

    // 营地眺望塔：射击特效轨迹 / 待播放音效队列
    this.towerShots = [];
    this.sfxQueue = [];
    // 营地固定加油点（大门内侧油泵）
    this.fuelPoint = null;

    // 挖掘机野外断油：向营地发出呼救，由幸存者送汽油上门
    this.fuelCall = null;       // { x, y, t, retry, assignee, nightNoted }
    this.fuelCallDelay = 0;
    this.fuelCallCD = 0;        // 送油后的冷却，避免原地等油无限补给
    this.fuelMsg = [];          // 待播报的呼救 / 送油消息（由 GameManager 消费）
  }

}

require('./worldProps.js').install(World);
require('./worldGen.js').install(World);
require('./worldCampArt.js').install(World);
require('./worldLife.js').install(World);
require('./worldRender.js').install(World);

module.exports = { World };
