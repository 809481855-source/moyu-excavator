// ============================================================
// 外围防御细节（蛇腹铁丝网 / 拒马 / 隔离墩 / 木路障 / 栅栏挂件）
// ============================================================
const { UI } = require('../../ui/uiTheme.js');
const { ground, rrect, tired, propVariant, viOf, isoBox } = require('./shared.js');

// ============================================================
// 外围防御细节：蛇腹铁丝网 / 拒马 / 隔离墩 / 木路障 / 栅栏挂件
// ============================================================

// 蛇腹形铁丝网（铺在栅栏外侧地面）
function razorWire(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s, a = p.rot;
  const vi = viOf(p);
  const ca = Math.cos(a), sa = Math.sin(a);
  const c = r.worldToScreen(x, y, 0.12);
  const e = r.worldToScreen(x + ca, y + sa, 0.12);
  const ang = Math.atan2(e.y - c.y, e.x - c.x);
  const half = Math.max(10, Math.hypot(e.x - c.x, e.y - c.y) * 1.05 * s);
  // 镀锌的新网 / 锈蚀的旧网
  const wireC = vi === 2 ? 'rgba(176,138,104,0.82)' : 'rgba(186,194,198,0.82)';
  const coilR = vi === 3 ? 7.2 : 8.2;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(ang);
  // 一圈圈弹簧状线圈（松紧与圈数按个体）
  ctx.strokeStyle = wireC;
  ctx.lineWidth = Math.max(0.9, 1.1 * z);
  const step = Math.max(3.2, half / (5 + vi));
  const n = 5 + vi;
  for (let i = -n; i <= n; i++) {
    ctx.beginPath();
    ctx.ellipse(i * step * 0.58, -3 * z, 3.0 * z, coilR * z, i % 2 ? 0.3 : -0.3, 0, Math.PI * 2);
    ctx.stroke();
  }
  // 被压塌的一段（贴着地面变扁）
  if (vi === 1 || vi === 3) {
    ctx.strokeStyle = 'rgba(170,178,182,0.65)';
    ctx.beginPath();
    for (let i = -2; i <= 2; i++) {
      ctx.ellipse(i * step * 0.58 + step * 1.2, 1.2 * z, 3.2 * z, 3.4 * z, 0.05, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  // 贴地的双绞线
  ctx.strokeStyle = vi === 2 ? 'rgba(150,118,88,0.7)' : 'rgba(152,160,164,0.7)';
  ctx.lineWidth = Math.max(0.8, 1 * z);
  ctx.beginPath();
  ctx.moveTo(-half, 1.6 * z);
  ctx.lineTo(half, 1.6 * z);
  ctx.stroke();
  // 顶部倒刺
  ctx.strokeStyle = wireC;
  ctx.lineWidth = Math.max(0.7, 0.8 * z);
  ctx.beginPath();
  for (let i = -4; i <= 4; i += 2) {
    const bx = i * step * 0.58;
    ctx.moveTo(bx, -10 * z);
    ctx.lineTo(bx + 2.4 * z, -13 * z);
  }
  ctx.stroke();
  // 被剪断后拖在地上的断头
  if (vi >= 2) {
    ctx.strokeStyle = wireC;
    ctx.lineWidth = Math.max(0.8, 1 * z);
    ctx.beginPath();
    ctx.moveTo(half - 4 * z, 1.6 * z);
    ctx.quadraticCurveTo(half + 6 * z, 12 * z, half + (vi === 2 ? 2 : 12) * z, 22 * z);
    ctx.stroke();
  }
  ctx.restore();
  // 两端压住铁网的木桩/砖块
  if (vi === 0 || vi === 3) {
    for (const d of [-1, 1]) {
      const bp = r.worldToScreen(x + ca * d * 1.02 * s, y + sa * d * 1.02 * s, 0.05);
      ctx.fillStyle = vi === 0 ? '#7A5E3C' : '#8A8578';
      ctx.fillRect(bp.x - 3 * z, bp.y - 2 * z, 6 * z, 4 * z);
    }
  }
  return true;
}

// 反坦克拒马（三向交叉钢梁）
function hedgehog(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s, a = p.rot;
  const vi = viOf(p);
  const ca = Math.cos(a), sa = Math.sin(a);
  const P = (u, v, h) => r.worldToScreen(x + ca * u - sa * v, y + sa * u + ca * v, h);
  const dirs = [[1, 0], [-0.5, 0.86], [-0.5, -0.86]];
  const steel = ['#55584F', '#5E5A46', '#4A4E46', '#6A5E4E'][vi];
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const d = dirs[i];
    // 有一根梁被撞弯/截短，长度按个体不同
    const bend = (vi === 3 && i === 1) ? 0.72 : 1;
    const pa = P(d[0] * 0.62 * s, d[1] * 0.62 * s, 0.12);
    const pb = P(-d[0] * 0.62 * s * bend, -d[1] * 0.62 * s * bend, 0.98 * s * (bend === 1 ? 1 : 0.82));
    ctx.strokeStyle = steel;
    ctx.lineWidth = Math.max(2, 3.6 * z * s);
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
    // 钢梁高光棱
    ctx.strokeStyle = 'rgba(188,194,196,' + (vi === 2 ? 0.3 : 0.45) + ')';
    ctx.lineWidth = Math.max(0.8, 1.1 * z * s);
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y - 1.4 * z);
    ctx.lineTo(pb.x, pb.y - 1.4 * z);
    ctx.stroke();
    // 梁端的切割斜口/锈斑
    if (vi >= 1) {
      ctx.fillStyle = 'rgba(150,88,48,0.5)';
      ctx.beginPath();
      ctx.arc(pb.x, pb.y, 2.4 * z * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 中心焊点（有的焊了一圈加强板）
  const c = P(0, 0, 0.52 * s);
  ctx.fillStyle = '#6E716E';
  ctx.beginPath();
  ctx.arc(c.x, c.y, 2.6 * z * s, 0, Math.PI * 2);
  ctx.fill();
  if (vi === 1 || vi === 2) {
    ctx.strokeStyle = 'rgba(120,124,120,0.85)';
    ctx.lineWidth = Math.max(0.8, 1.1 * z);
    ctx.beginPath();
    ctx.arc(c.x, c.y, 5.2 * z * s, 0, Math.PI * 2);
    ctx.stroke();
    // 焊渣飞溅
    ctx.fillStyle = 'rgba(110,110,102,0.7)';
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(c.x + (i - 1) * 7 * z * s, c.y + (i % 2 ? 4 : -3) * z * s, 1.6 * z, 1.6 * z);
    }
  }
  // 半埋在沙里的支座
  if (vi === 2) {
    const sp = P(0, 0.3 * s, 0.04);
    ctx.fillStyle = 'rgba(190,166,124,0.5)';
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, 13 * z * s, 5 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 挂在上面的警示小牌
  if (vi === 0) {
    const tp = P(0.1 * s, 0.06 * s, 0.66 * s);
    ctx.fillStyle = '#C8B24A';
    ctx.fillRect(tp.x - 3 * z, tp.y - 4 * z, 6 * z, 5 * z);
    ctx.strokeStyle = '#5A4A1E';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(tp.x - 3 * z, tp.y - 4 * z, 6 * z, 5 * z);
  }
  return true;
}

// 混凝土隔离墩（下宽上窄，带警示斜纹）
function jerseyBarrier(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s, a = p.rot;
  const vi = viOf(p);
  const ca = Math.cos(a), sa = Math.sin(a);
  // 四套混凝土色：新浇的 / 泛黄的 / 起皮的 / 雨水泡深的
  const tones = [
    ['#CFC9BA', '#ADA79A', '#989285'],
    ['#CBC2AC', '#A89F8A', '#948B77'],
    ['#C6C2B6', '#A29E92', '#8E8A7E'],
    ['#BEB8AC', '#9A9488', '#868074']
  ][vi];
  isoBox(r, x, y, 0.02, a, 0.95 * s, 0.34 * s, 0.3 * s, tones[0], tones[1], tones[2]);
  isoBox(r, x, y, 0.32, a, 0.88 * s, 0.2 * s, 0.2 * s, tones[0], tones[1], tones[2]);
  // 正面红色警示斜纹
  const vy = (-sa + ca > 0) ? 1 : -1;
  const P = (u, h) => r.worldToScreen(x + ca * u - sa * (vy * 0.34 * s),
    y + sa * u + ca * (vy * 0.34 * s), h);
  for (let i = -2; i <= 1; i++) {
    const u0 = i * 0.34 * s;
    r.poly([P(u0, 0.06), P(u0 + 0.15 * s, 0.06), P(u0 + 0.19 * s, 0.28), P(u0 + 0.04 * s, 0.28)],
      vi === 2 ? 'rgba(168,80,56,0.5)' : 'rgba(188,72,46,0.72)');
  }
  // 顶部被撞掉的缺口
  if (vi === 2) {
    r.poly([P(-0.1 * s, 0.52), P(0.16 * s, 0.52), P(0.1 * s, 0.4), P(-0.02 * s, 0.42)],
      'rgba(120,114,102,0.9)');
  }
  // 侧面的细裂纹
  if (vi >= 1) {
    const cp = P(-0.24 * s, 0.24);
    ctx.strokeStyle = 'rgba(96,90,80,0.5)';
    ctx.lineWidth = Math.max(0.7, 0.9 * z);
    ctx.beginPath();
    ctx.moveTo(cp.x + 4 * z, cp.y - 6 * z);
    ctx.lineTo(cp.x - 1 * z, cp.y + 2 * z);
    ctx.lineTo(cp.x + 2 * z, cp.y + 8 * z);
    if (vi === 3) {
      ctx.moveTo(cp.x - 1 * z, cp.y + 2 * z);
      ctx.lineTo(cp.x - 7 * z, cp.y + 5 * z);
    }
    ctx.stroke();
  }
  // 顶部反光片（有的贴了，有的被刮掉一半）
  if (vi === 0 || vi === 3) {
    const tp = r.worldToScreen(x + ca * 0.2 * s, y + sa * 0.2 * s, 0.53 * s);
    ctx.fillStyle = 'rgba(226,214,150,0.7)';
    ctx.fillRect(tp.x - 4 * z, tp.y - 2 * z, 8 * z, 3 * z);
    if (vi === 3) {
      ctx.fillStyle = 'rgba(120,112,96,0.5)';
      ctx.fillRect(tp.x - 4 * z, tp.y - 2 * z, 4 * z, 3 * z);
    }
  }
  // 侧面喷的编号
  if (vi === 1) {
    const np = P(0.28 * s, 0.16);
    ctx.fillStyle = 'rgba(60,56,48,0.55)';
    ctx.font = UI.font(6 * z * s, true, 'sans-serif');
    ctx.textAlign = 'center';
    ctx.fillText('B-' + (3 + vi), np.x, np.y);
  }
  // 墩脚的积沙与落叶
  if (vi === 3) {
    const sp = r.worldToScreen(x + ca * 0.3 * s, y + sa * 0.3 * s + 0.24 * s, 0.04);
    ctx.fillStyle = 'rgba(190,166,124,0.45)';
    ctx.beginPath();
    ctx.ellipse(sp.x, sp.y, 11 * z * s, 4 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return true;
}

// 木制路障（A 字支架 + 红白反光横板）
function woodBarricade(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s, a = p.rot;
  const vi = viOf(p);
  const ca = Math.cos(a), sa = Math.sin(a);
  const P = (u, v, h) => r.worldToScreen(x + ca * u - sa * v, y + sa * u + ca * v, h);
  const wood = ['#6E5433', '#7A5C38', '#65502F', '#7E6440'][vi];
  ctx.lineCap = 'round';
  // 四条斜腿（有一副断了一条腿）
  ctx.strokeStyle = wood;
  ctx.lineWidth = Math.max(1.6, 2.6 * z * s);
  ctx.beginPath();
  for (const sd of [-1, 1]) {
    if (vi === 2 && sd === 1) continue;
    const lean = 0.18 + vi * 0.012;
    const pa = P(-0.5 * s, sd * 0.24 * s, 0);
    const pb = P(lean * s, sd * 0.1 * s, (0.86 - (vi === 1 ? 0.06 : 0)) * s);
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    const qa = P(0.5 * s, sd * 0.24 * s, 0);
    const qb = P(-lean * s, sd * 0.1 * s, (0.86 - (vi === 1 ? 0.06 : 0)) * s);
    ctx.moveTo(qa.x, qa.y);
    ctx.lineTo(qb.x, qb.y);
  }
  ctx.stroke();
  // 横撑（有一条横木被撞掉了）
  if (vi !== 3) {
    const lp = P(0, -0.06 * s, 0.3 * s);
    ctx.strokeStyle = wood;
    ctx.lineWidth = Math.max(1.2, 1.8 * z * s);
    ctx.beginPath();
    ctx.moveTo(lp.x - 9 * z * s, lp.y);
    ctx.lineTo(lp.x + 9 * z * s, lp.y);
    ctx.stroke();
  } else {
    // 掉在地上的一根横木
    const dp = r.worldToScreen(x + ca * 0.5 * s, y + sa * 0.5 * s + 0.3 * s, 0.05);
    ctx.strokeStyle = wood;
    ctx.lineWidth = Math.max(1.4, 2 * z * s);
    ctx.beginPath();
    ctx.moveTo(dp.x - 8 * z, dp.y);
    ctx.lineTo(dp.x + 8 * z, dp.y - 2 * z);
    ctx.stroke();
  }
  // 横板 + 反光条（撞歪的那块整体下移一点）
  const vy = (-sa + ca > 0) ? 1 : -1;
  const sag = vi === 1 ? 0.05 : 0;
  const bars = vi === 3 ? [0.74] : [0.5, 0.74];
  const stripe = vi === 2 ? 'rgba(152,64,44,0.7)' : 'rgba(192,68,46,0.85)';
  for (const hh of bars) {
    const zt = (hh + 0.1 - sag) * s, zb = (hh - 0.01 - sag) * s;
    r.poly([P(-0.6 * s, 0.13 * s, zt), P(0.6 * s, 0.13 * s, zt),
      P(0.6 * s, -0.13 * s, zt), P(-0.6 * s, -0.13 * s, zt)],
      vi === 3 ? '#CEC3AC' : '#DCD3BF');
    const vf = vy * 0.132 * s;
    for (let i = -2; i <= 1; i++) {
      const u0 = i * 0.3 * s;
      r.poly([P(u0, vf, zt - 0.015 * s), P(u0 + 0.13 * s, vf, zt - 0.015 * s),
        P(u0 + 0.17 * s, vf, zb), P(u0 + 0.04 * s, vf, zb)], stripe);
    }
    // 板上的钉头与木纹
    const np = P(-0.5 * s, vy * 0.14 * s, zt - 0.02 * s);
    ctx.fillStyle = 'rgba(70,58,44,0.7)';
    ctx.fillRect(np.x - 1 * z, np.y - 1 * z, 2 * z, 2 * z);
    ctx.strokeStyle = 'rgba(120,98,66,0.35)';
    ctx.lineWidth = Math.max(0.6, 0.8 * z);
    ctx.beginPath();
    ctx.moveTo(np.x + 6 * z, np.y + 2 * z);
    ctx.lineTo(np.x + 20 * z, np.y + 1 * z);
    ctx.stroke();
  }
  // 压腿的沙袋 / 地上的木屑
  if (vi === 0 || vi === 3) {
    const bp = r.worldToScreen(x - ca * 0.42 * s, y - sa * 0.42 * s + 0.26 * s, 0.12);
    ctx.fillStyle = '#B8A179';
    ctx.beginPath();
    ctx.ellipse(bp.x, bp.y, 6 * z * s, 3 * z * s, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  if (vi === 1) {
    const dp = r.worldToScreen(x + ca * 0.62 * s, y + sa * 0.62 * s + 0.2 * s, 0.03);
    ctx.fillStyle = 'rgba(206,180,132,0.5)';
    ctx.beginPath();
    ctx.ellipse(dp.x, dp.y, 8 * z * s, 2.8 * z * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return true;
}

// 栅栏上的警示牌（禁区）
function fenceSign(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const base = r.worldToScreen(x, y, 0.58);
  const top = r.worldToScreen(x, y, 1.14);
  const w = 32 * z * s, h = 22 * z * s;
  ctx.save();
  ctx.translate(base.x, (base.y + top.y) / 2);
  // 绑扎铁丝
  ctx.strokeStyle = 'rgba(158,164,168,0.8)';
  ctx.lineWidth = Math.max(0.8, 1 * z);
  ctx.beginPath();
  ctx.moveTo(-w * 0.3, -h * 0.44);
  ctx.lineTo(-w * 0.5, -h * 0.72);
  ctx.moveTo(w * 0.3, -h * 0.44);
  ctx.lineTo(w * 0.5, -h * 0.72);
  ctx.stroke();
  // 牌面
  ctx.fillStyle = '#D9C98B';
  ctx.strokeStyle = '#6E5A2E';
  ctx.lineWidth = 1.4;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  // 顶部黑黄警示条
  ctx.fillStyle = '#C6A02A';
  for (let i = 0; i < 4; i++) ctx.fillRect(-w / 2 + 2 + i * (w / 4.4), -h / 2 + 2, w / 10, 3.5 * z);
  // 文字
  ctx.fillStyle = '#3A2C14';
  ctx.font = UI.font((9 * z), true, '"PingFang SC", sans-serif');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('禁区', 0, 0.5 * z);
  ctx.font = UI.font((5 * z), true, 'sans-serif');
  ctx.fillText('KEEP OUT', 0, h * 0.28);
  // 四角螺栓
  ctx.fillStyle = 'rgba(90,76,44,0.7)';
  for (const bx of [-1, 1]) {
    for (const by of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(bx * (w / 2 - 3 * z), by * (h / 2 - 3 * z), 1.2 * z, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  return true;
}

// 栅栏上的铁皮补丁
function fencePatch(r, p) {
  const { ctx, camZoom: z } = r;
  const x = p.x, y = p.y, s = p.s;
  const c = r.worldToScreen(x, y, 0.82);
  const w = 26 * z * s, h = 22 * z * s;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(0.07);
  // 不规则铁皮
  ctx.fillStyle = '#8A6C4E';
  ctx.strokeStyle = '#5A422C';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-w / 2, -h / 2 + 2 * z);
  ctx.lineTo(w / 2 - 2 * z, -h / 2);
  ctx.lineTo(w / 2, h / 2 - 3 * z);
  ctx.lineTo(-w / 2 + 3 * z, h / 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // 波纹与锈斑
  ctx.strokeStyle = 'rgba(90,66,44,0.4)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = -1; i <= 1; i++) {
    ctx.moveTo(-w / 2 + 2 * z, i * 6 * z);
    ctx.lineTo(w / 2 - 2 * z, i * 6 * z);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(168,96,52,0.42)';
  ctx.beginPath();
  ctx.ellipse(w * 0.18, -h * 0.1, 5 * z, 3.4 * z, 0.4, 0, Math.PI * 2);
  ctx.fill();
  // 绑丝
  ctx.strokeStyle = 'rgba(160,166,170,0.75)';
  ctx.lineWidth = Math.max(0.8, 1 * z);
  ctx.beginPath();
  ctx.moveTo(-w * 0.36, -h * 0.3);
  ctx.lineTo(-w * 0.5, -h * 0.6);
  ctx.moveTo(w * 0.36, -h * 0.3);
  ctx.lineTo(w * 0.5, -h * 0.6);
  ctx.stroke();
  ctx.restore();
  return true;
}

module.exports = {
  razorWire, hedgehog, jerseyBarrier, woodBarricade, fenceSign, fencePatch
};
