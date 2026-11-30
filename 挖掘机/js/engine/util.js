// 通用小工具（各模块共用）
// 角度归一到 [0, 2π)
function normAngle(a) {
  const TWO = Math.PI * 2;
  if (!isFinite(a)) return 0;
  return ((a % TWO) + TWO) % TWO;
}

module.exports = { normAngle };
