// ============================================================
// 基础建筑渲染器 — 聚合入口
// 实现按体量拆到 base1.js / base2.js
// ============================================================
const base1 = require('./base1.js');
const base2 = require('./base2.js');

module.exports = Object.assign({}, base1, base2);
