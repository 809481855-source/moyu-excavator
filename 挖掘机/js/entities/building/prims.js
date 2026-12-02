// ============================================================
// 建筑绘制通用小件：墙面开口 / 墙面分格 / 栏杆 / 线缆 / 管路
// ============================================================
const { PALETTE } = require('../../engine/renderer.js');

// ---------- 墙面开口（窗/门）辅助 ----------
// 在 y+ 面（屏幕左面）贴一个矩形：u 为沿 x 的偏移，z 为高度
function panelY(r, wx, wy, halfY, u, z, w, h, color, stroke) {
  r.wpoly(wx, wy, 0, [
    [u - w / 2, halfY, z],
    [u + w / 2, halfY, z],
    [u + w / 2, halfY, z + h],
    [u - w / 2, halfY, z + h]
  ], color, stroke ? { stroke: stroke, lineWidth: 1 } : {});
}

// 在 x+ 面（屏幕右面）贴一个矩形：u 为沿 y 的偏移
// 朝向判断：旋转后的渲染器会提供 faceShown；未旋转时始终为真
function frontShown(r, face) {
  return !r.faceShown || r.faceShown(face || 'vp');
}

function panelX(r, wx, wy, halfX, u, z, w, h, color, stroke) {
  r._uDecor = true; // 右侧墙已有细节，旋转补全时不再重复加窗
  r.wpoly(wx, wy, 0, [
    [halfX, u - w / 2, z],
    [halfX, u + w / 2, z],
    [halfX, u + w / 2, z + h],
    [halfX, u - w / 2, z + h]
  ], color, stroke ? { stroke: stroke, lineWidth: 1 } : {});
}

// 夜间亮窗判定：由窗户位置决定，避免每帧闪烁
function windowLit(u, z) {
  const v = Math.sin(u * 12.9898 + z * 7.233) * 43758.5453;
  return (v - Math.floor(v)) > 0.42;
}

// 窗户（带窗框、玻璃分色、高光；夜里亮灯）
function windowY(r, wx, wy, halfY, u, z, w, h) {
  const lit = r.darkK > 0.25 && windowLit(u, z);
  panelY(r, wx, wy, halfY, u, z, w, h, '#2E241B');
  panelY(r, wx, wy, halfY, u, z + 0.045, w - 0.07, h - 0.09, lit ? '#4E3418' : PALETTE.glassDark);
  panelY(r, wx, wy, halfY, u, z + h * 0.52, w - 0.07, h * 0.4, lit ? '#FFCB7D' : PALETTE.glass);
  r.wpoly(wx, wy, 0, [
    [u - w / 2 + 0.03, halfY + 0.004, z + h * 0.55],
    [u - w / 2 + 0.03, halfY + 0.004, z + h - 0.07],
    [u - w / 2 + w * 0.3, halfY + 0.004, z + h - 0.07],
    [u - w / 2 + w * 0.16, halfY + 0.004, z + h * 0.55]
  ], lit ? 'rgba(255,240,200,0.55)' : 'rgba(255,255,255,0.35)');
  // 窗台与窗楣阴影
  panelY(r, wx, wy, halfY, u, z - 0.038, w + 0.08, 0.045, 'rgba(244,234,214,0.55)');
  panelY(r, wx, wy, halfY, u, z + h, w + 0.06, 0.028, 'rgba(28,18,10,0.32)');
  // 窗棂
  panelY(r, wx, wy, halfY, u, z, 0.035, h, 'rgba(46,36,27,0.85)');
  if (lit) r.windowGlow(wx + u, wy + halfY, z + h * 0.5, w * 0.95);
}

function windowX(r, wx, wy, halfX, u, z, w, h) {
  const lit = r.darkK > 0.25 && windowLit(u, z);
  panelX(r, wx, wy, halfX, u, z, w, h, '#2E241B');
  panelX(r, wx, wy, halfX, u, z + 0.045, w - 0.07, h - 0.09, lit ? '#4E3418' : PALETTE.glassDark);
  panelX(r, wx, wy, halfX, u, z + h * 0.52, w - 0.07, h * 0.4, lit ? '#FFCB7D' : PALETTE.glass);
  r.wpoly(wx, wy, 0, [
    [halfX + 0.004, u - w / 2 + 0.03, z + h * 0.55],
    [halfX + 0.004, u - w / 2 + 0.03, z + h - 0.07],
    [halfX + 0.004, u - w / 2 + w * 0.3, z + h - 0.07],
    [halfX + 0.004, u - w / 2 + w * 0.16, z + h * 0.55]
  ], lit ? 'rgba(255,240,200,0.5)' : 'rgba(255,255,255,0.32)');
  // 窗台与窗楣阴影
  panelX(r, wx, wy, halfX, u, z - 0.038, w + 0.08, 0.045, 'rgba(244,234,214,0.5)');
  panelX(r, wx, wy, halfX, u, z + h, w + 0.06, 0.028, 'rgba(28,18,10,0.3)');
  panelX(r, wx, wy, halfX, u, z, 0.035, h, 'rgba(46,36,27,0.85)');
  if (lit) r.windowGlow(wx + halfX, wy + u, z + h * 0.5, w * 0.95);
}

// 墙面横向板材分缝
function claddingY(r, wx, wy, halfY, halfX, z0, z1, step, color) {
  for (let z = z0 + step; z < z1 - 0.02; z += step) {
    r.wline(wx, wy, 0, [-halfX, halfY + 0.004, z], [halfX, halfY, z], color, 1, 0.35);
  }
}
function claddingX(r, wx, wy, halfX, halfY, z0, z1, step, color) {
  r._uDecor = true;
  for (let z = z0 + step; z < z1 - 0.02; z += step) {
    r.wline(wx, wy, 0, [halfX + 0.004, -halfY, z], [halfX, halfY, z], color, 1, 0.3);
  }
}

// 波纹板竖纹
function corrugationY(r, wx, wy, halfY, halfX, z0, z1) {
  for (let x = -halfX + 0.1; x < halfX; x += 0.22) {
    r.wline(wx, wy, 0, [x, halfY + 0.004, z0 + 0.05], [x, halfY, z1 - 0.03],
      'rgba(0,0,0,0.10)', 1);
    r.wline(wx, wy, 0, [x + 0.08, halfY + 0.004, z0 + 0.05], [x + 0.08, halfY, z1 - 0.03],
      'rgba(255,255,255,0.10)', 1);
  }
}

// ============================================================
// 管路 / 栏杆 / 线缆通用小件（世界坐标，供各渲染器复用）
// ============================================================

// 沿世界线段的栏杆：立柱 + 上扶手 + 中横杆
function railLine(r, x1, y1, x2, y2, z, h, color, postStep) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const n = Math.max(1, Math.round(len / (postStep || 0.55)));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const px = x1 + (x2 - x1) * t, py = y1 + (y2 - y1) * t;
    r.wline(0, 0, 0, [px, py, z], [px, py, z + h], color, 1.5, 0.9);
  }
  r.wline(0, 0, 0, [x1, y1, z + h], [x2, y2, z + h], color, 1.6, 0.92);
  r.wline(0, 0, 0, [x1, y1, z + h * 0.52], [x2, y2, z + h * 0.52], color, 1.1, 0.8);
}

// 悬垂电缆：两端固定，中间下垂
function cableLine(r, x1, y1, z1, x2, y2, z2, sag, color, w) {
  const n = 6;
  let px = x1, py = y1, pz = z1;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const nx = x1 + (x2 - x1) * t, ny = y1 + (y2 - y1) * t;
    const nz = z1 + (z2 - z1) * t - Math.sin(Math.PI * t) * sag;
    r.wline(0, 0, 0, [px, py, pz], [nx, ny, nz], color, w || 1.1, 0.9);
    px = nx; py = ny; pz = nz;
  }
}

// 管路：主管 + 若干道管箍
function pipeRun(r, x1, y1, z1, x2, y2, z2, color, w, collars) {
  r.wline(0, 0, 0, [x1, y1, z1], [x2, y2, z2], color, w || 2, 0.95);
  const n = collars == null ? 2 : collars;
  const dx = x2 - x1, dy = y2 - y1;
  const dl = Math.hypot(dx, dy) || 1;
  const ox = (-dy / dl) * 0.07, oy = (dx / dl) * 0.07;
  for (let i = 1; i <= n; i++) {
    const t = i / (n + 1);
    const px = x1 + dx * t, py = y1 + dy * t, pz = z1 + (z2 - z1) * t;
    r.wline(0, 0, 0, [px - ox, py - oy, pz], [px + ox, py + oy, pz], color, (w || 2) * 1.55, 0.9);
  }
}

// 阀门手轮
function valveWheel(r, x, y, z, color) {
  const ctx = r.ctx, zz = r.camZoom;
  const p = r.worldToScreen(x, y, z);
  ctx.save();
  ctx.strokeStyle = color || '#B84A3A';
  ctx.lineWidth = Math.max(1, 1.5 * zz);
  ctx.beginPath();
  ctx.arc(p.x, p.y, Math.max(1.8, 2.8 * zz), 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(p.x - 2.8 * zz, p.y); ctx.lineTo(p.x + 2.8 * zz, p.y);
  ctx.moveTo(p.x, p.y - 2.8 * zz); ctx.lineTo(p.x, p.y + 2.8 * zz);
  ctx.stroke();
  ctx.restore();
}

// 直爬梯：两根立杆 + 横档（沿 x 方向排布）
function ladder(r, x, y, z0, z1, w, color) {
  r.wline(0, 0, 0, [x, y, z0], [x, y, z1], color, 1.5, 0.9);
  r.wline(0, 0, 0, [x + w, y, z0], [x + w, y, z1], color, 1.5, 0.9);
  const n = Math.max(2, Math.round((z1 - z0) / 0.26));
  for (let i = 1; i < n; i++) {
    const zz = z0 + (z1 - z0) * (i / n);
    r.wline(0, 0, 0, [x, y, zz], [x + w, y, zz], color, 1.1, 0.85);
  }
}

module.exports = {
  panelY, frontShown, panelX, windowLit, windowY, windowX,
  claddingY, claddingX, corrugationY,
  railLine, cableLine, pipeRun, valveWheel, ladder
};
