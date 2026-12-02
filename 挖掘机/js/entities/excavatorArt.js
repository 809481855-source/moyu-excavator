// ============================================================
// 挖掘机结构绘制（分部件精细建模）
// ------------------------------------------------------------
// 纯绘制模块：不保存状态，姿态由 Excavator 实体传入。
// 坐标约定（车身局部坐标）：
//   u = 车头方向   v = 车身左侧（屏幕左下）   z = 高度
// 部件拆解：履带总成 / 底盘X架 / 回转支承 / 回转平台 / 配重 /
//          发动机罩 / 油箱 / 驾驶室 / 扶手与踏板 / 动臂 / 斗杆 /
//          挖斗（侧板·背板·刃口·斗齿·侧刃·耳板）/ 四连杆
// 实现按功能拆分到 excavatorart/ 目录
// ============================================================
'use strict';

const { projectedWinding } = require('./excavatorart/shared.js');
const { drawExcavator } = require('./excavatorart/body.js');
const { bucketVHalf } = require('./excavatorart/bucket.js');

module.exports = { drawExcavator, bucketVHalf, projectedWinding };
