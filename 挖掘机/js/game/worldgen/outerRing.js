// ============================================================
// 外环区划建筑群：海岛扩大到 600×600 后新增的六处地标
// ------------------------------------------------------------
// 每个区划的 sites 都是 [type, du, dv, rot, scale]：
//  - 以区划中心为原点，在 u/v 平面里摆一组功能建筑
//  - 中心广场留给外环支路终点，建筑沿四周展开
//  - 全部使用现有建筑造型，只补充独立名称与掉落
// ============================================================
const { OUTER_REGIONS } = require('../worldRegions.js');
const { mulberry32 } = require('./shared.js');

module.exports = {
  install(Target) {
    Object.assign(Target.prototype, {
      _buildOuterRing() {
        const rng = mulberry32(0x0A7E12);
        for (let i = 0; i < OUTER_REGIONS.length; i++) {
          const rg = OUTER_REGIONS[i];
          const sites = rg.sites || [];
          for (let k = 0; k < sites.length; k++) {
            const s = sites[k];
            const type = s[0];
            const du = s[1] || 0;
            const dv = s[2] || 0;
            const rot = isFinite(s[3]) ? s[3] : (rng() - 0.5) * 1.2;
            const scale = isFinite(s[4]) ? s[4] : 1;
            this._addBuilding(type, rg.u + du, rg.v + dv, rot, rng, {
              scale: scale,
              zone: 'outer',
              clearing: type === 'lighthouse' ? 8 : 5
            });
          }
        }
      }
    });
  }
};
