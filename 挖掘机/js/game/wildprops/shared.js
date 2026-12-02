// ============================================================
// 荒野道具绘制共用小工具
// 说明：各绘制子模块共用，避免重复实现
// ============================================================

// ---------- 小工具 ----------
function ground(r, x, y, rx, ry, a) {
  r.shadow(x, y, rx, ry, a);
}

// 圆角矩形路径（避免依赖 ctx.roundRect，兼容小游戏 canvas）
function rrect(ctx, x, y, w, h, rad) {
  const r = Math.min(rad, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function tired(p, alpha) {
  // 再生中的节点稍微褪色
  return p.ready === false ? Math.max(0.35, alpha * 0.5) : alpha;
}

// 道具个体编号（0..3）：同一坐标恒定，不同坐标互不重样
// 让同一种道具在场上不再是复制品（箱堆码法、油桶色、轮胎数各不相同）
function propVariant(p) {
  const v = Math.sin(p.x * 73.13 + p.y * 41.71) * 43758.5453;
  const f = v - Math.floor(v);
  return Math.floor(f * 4) % 4;
}

function viOf(p) {
  return p.vi == null ? propVariant(p) : p.vi;
}

module.exports = { ground, rrect, tired, propVariant, viOf };
