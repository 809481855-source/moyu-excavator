const { RENDERERS } = require('./building/types.js');
const { Building } = require('./building/core.js');
const base = require('./building/renderers/base.js');
require('./building/renderers/extra1.js');
require('./building/renderers/extra2.js');
require('./building/renderers/extra3.js');
Object.assign(RENDERERS, base);

// ============================================================
// 建筑实体 v4 — 参考图式多层等距建筑
// 结构拆分：地基 / 墙身(分层材质) / 窗门 / 雨棚 / 屋顶 / 屋顶设备
//           / 地面道具(围栏、油桶、木箱、轮胎)
// ============================================================
RENDERERS.supermarket = RENDERERS.warehouse;
RENDERERS['airplane_fuselage'] = RENDERERS.plane;
RENDERERS['highspeed_rail'] = RENDERERS.rail;
RENDERERS.tractor = RENDERERS.shed;
// 加油站用专用造型：便利小店 + 加油棚 + 加油机 + 立式招牌
RENDERERS.gas_station = RENDERERS.gas;
// 外环地标：复用同类体量的专用造型，只换配置尺寸与名称
RENDERERS.lighthouse = RENDERERS.comms_tower;
RENDERERS.wind_turbine = RENDERERS.wind_pump;
RENDERERS.salt_works = RENDERERS.concrete_plant;
RENDERERS.quarantine = RENDERERS.clinic;
RENDERERS.bridge_gate = RENDERERS.suspension_bridge;

module.exports = { Building };
