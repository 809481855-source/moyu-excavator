// 世界模块共用的常量（多个模块都要用，单独放一处避免重复定义）
// 箱体类荒野建筑：旋转后需要在背面补全立面细节（异形建筑跳过，避免浮空窗）
const BOXY_BUILDINGS = {
  warehouse: 1, garage: 1, diner: 1, stack: 1, shop: 1, house_ruin: 1,
  supermarket: 1, clinic: 1, rest_stop: 1, pesticide_depot: 1, bunker: 1,
  checkpoint: 1, tractor: 1, supply_truck: 1, school_bus: 1, highspeed_rail: 1,
  quarantine: 1, salt_works: 1
};

module.exports = { BOXY_BUILDINGS };
