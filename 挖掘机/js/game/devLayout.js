// ============================================================
// 开发者模式：营地外的荒野摆放（建筑 / 地面道具 / 资源掉落）
// ------------------------------------------------------------
// 拖动、复制、删除、添加后的结果存在 Storage 里，
// 下次世界生成时由 world.applyDevLayout() 自动套用。
// ============================================================
const STORAGE_KEY = 'moyu_dev_world_v2';

// 可添加的建筑（对应 Building 的类型表）
const BUILDING_LIST = [
  { id: 'warehouse',         label: '废弃仓库' },
  { id: 'garage',            label: '维修车库' },
  { id: 'diner',             label: '路边餐厅' },
  { id: 'stack',             label: '集装箱' },
  { id: 'shop',              label: '便利店' },
  { id: 'house_ruin',        label: '房屋废墟' },
  { id: 'gas_station',       label: '加油站' },
  { id: 'airplane_fuselage', label: '飞机残骸' },
  { id: 'highspeed_rail',    label: '高铁车厢' },
  { id: 'tractor',           label: '农具棚' },
  { id: 'supermarket',       label: '掩埋超市' },
  { id: 'clinic',            label: '废弃诊所' },
  { id: 'rest_stop',         label: '沙埋服务区' },
  { id: 'pesticide_depot',   label: '农药仓库' },
  { id: 'pipe_node',         label: '输油管节点' },
  { id: 'fuel_cistern',      label: '地下油罐' },
  { id: 'school_bus',        label: '校车残骸' },
  // 第二批新增荒野建筑
  { id: 'water_tower',       label: '倒塌水塔' },
  { id: 'supply_truck',      label: '军用补给卡车' },
  { id: 'comms_tower',       label: '通讯基站' },
  { id: 'drive_in',          label: '汽车影院' },
  { id: 'rail_yard',         label: '铁路调车场' },
  { id: 'solar_farm',        label: '光伏电站' },
  { id: 'wind_pump',         label: '风车水泵' },
  { id: 'checkpoint',        label: '军事检查站' },
  { id: 'concrete_plant',    label: '混凝土搅拌站' },
  // 第三批高难度地标
  { id: 'suspension_bridge', label: '塌陷斜拉桥' },
  { id: 'bunker',            label: '地下军事地堡' },
  { id: 'refinery',          label: '废弃炼油厂' },
  { id: 'dam_gate',          label: '大坝泄洪闸' }
];

// 可添加的地面道具（与 world.renderProp 支持的绘制类型一致）
const PROP_LIST = [
  { id: 'rock',       label: '岩石' },
  { id: 'boulder',    label: '巨石' },
  { id: 'deadTree',   label: '枯树' },
  { id: 'palm',       label: '枯棕榈' },
  { id: 'shrub',      label: '枯灌木' },
  { id: 'tumbleweed', label: '风滚草' },
  { id: 'tires',      label: '废轮胎' },
  { id: 'barrel',     label: '油桶' },
  { id: 'planks',     label: '木板' },
  { id: 'wreck',      label: '车残骸' },
  { id: 'sign',       label: '路牌' },
  { id: 'bones',      label: '骸骨' },
  { id: 'crater',     label: '弹坑' },
  // 第一批新增荒野道具
  { id: 'container',      label: '集装箱残骸' },
  { id: 'billboard',      label: '断裂广告牌' },
  { id: 'powerPole',      label: '倒塌电塔' },
  { id: 'camelBones',     label: '骆驼骨架' },
  { id: 'busStop',        label: '废候车亭' },
  { id: 'piano',          label: '沙埋钢琴' },
  { id: 'motorcycle',     label: '抛锚摩托' },
  { id: 'stroller',       label: '婴儿车' },
  { id: 'sandbags',       label: '沙袋路障' },
  { id: 'radSign',        label: '辐射警示牌' },
  { id: 'tentCamp',       label: '破帐篷' },
  { id: 'clothesline',    label: '晾衣绳' },
  { id: 'fireBarrel',     label: '燃烧油桶' },
  { id: 'satelliteDish',  label: '卫星天线' },
  { id: 'trafficLight',   label: '倒伏红绿灯' },
  { id: 'vendingMachine', label: '废售货机' },
  // 第一批资源节点
  { id: 'cactusFruit',    label: '仙人掌果' },
  { id: 'seaberry',       label: '沙棘丛' },
  { id: 'scrapPile',      label: '废铁堆' },
  { id: 'medbox',         label: '医疗箱' },
  { id: 'batteryPack',    label: '电池组' },
  { id: 'clothRoll',      label: '布料卷' },
  { id: 'electronics',    label: '电子元件' },
  { id: 'waterTablets',   label: '净水片' },
  { id: 'cans',           label: '罐头堆' },
  // 第二批资源节点（可采集）
  { id: 'oilShale',       label: '油页岩露头' },
  { id: 'aquifer',        label: '地下水脉' },
  { id: 'ammoBox',        label: '军火箱' },
  { id: 'chemicalBarrel', label: '化学品桶' },
  { id: 'seedPack',       label: '种子包' },
  { id: 'tankerTruck',    label: '侧翻油罐车' },
  { id: 'armoredCar',     label: '报废装甲车' },
  { id: 'helicopterWreck',label: '直升机残骸' },
  // 第三批高难度节点
  { id: 'tankWreck',      label: '坦克残骸' },
  { id: 'nuclearBarrel',  label: '核废料桶' },
  { id: 'mutantNest',     label: '变异巢穴' },
  // 大地图分区场景道具
  { id: 'campLamp',       label: '营地路灯' },
  { id: 'campSign',       label: '营地门牌' },
  { id: 'streetLamp',     label: '城市路灯' },
  { id: 'reed',           label: '芦苇丛' },
  { id: 'lilyPad',        label: '睡莲' },
  { id: 'hayBale',        label: '干草垛' },
  { id: 'boatWreck',      label: '搁浅破船' },
  { id: 'logPile',        label: '木料堆' }
];

// 可添加的资源掉落
const RESOURCE_LIST = [
  { id: 'water',    label: '💧 水' },
  { id: 'food',     label: '🍖 食物' },
  { id: 'noodle',   label: '🍜 泡面' },
  { id: 'oil',      label: '🛢 石油' },
  { id: 'medicine', label: '💊 药品' },
  { id: 'material', label: '🧱 建材' }
];

function labelOf(list, id) {
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id) return list[i].label;
  }
  return id || '物体';
}

function propLabel(kind) { return labelOf(PROP_LIST, kind); }
function resourceLabel(type) { return labelOf(RESOURCE_LIST, type); }
function buildingLabel(type) { return labelOf(BUILDING_LIST, type); }

function readRaw() {
  try {
    let s = null;
    if (typeof tt !== 'undefined' && tt.getStorageSync) s = tt.getStorageSync(STORAGE_KEY);
    if (!s && typeof localStorage !== 'undefined') s = localStorage.getItem(STORAGE_KEY);
    if (!s) return null;
    return typeof s === 'string' ? JSON.parse(s) : s;
  } catch (e) { return null; }
}

// 读取荒野摆放；没有保存过返回 null
function loadWorldLayout() {
  const data = readRaw();
  if (!data || data.v !== 2) return null;
  return data;
}

function hasWorldLayout() {
  return !!loadWorldLayout();
}

function saveWorldLayout(data) {
  try {
    const s = JSON.stringify(data);
    if (typeof tt !== 'undefined' && tt.setStorageSync) { tt.setStorageSync(STORAGE_KEY, s); return true; }
    if (typeof localStorage !== 'undefined') { localStorage.setItem(STORAGE_KEY, s); return true; }
  } catch (e) { /* 存储不可用时静默失败 */ }
  return false;
}

module.exports = {
  BUILDING_LIST,
  PROP_LIST,
  RESOURCE_LIST,
  buildingLabel,
  propLabel,
  resourceLabel,
  loadWorldLayout,
  hasWorldLayout,
  saveWorldLayout
};
