// ============================================================
// 弹窗面板共用：圆角裁剪 / 车型部件名 / 文本换行 / 升级效果文案
// ============================================================
const { UI } = require('../uiTheme.js');
const { CONFIG } = require('../../engine/config.js');


function clipRound(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

// 车型附加部件中文名（详情展示）
const MODEL_ACC_LABEL = {
  dozer: '前推铲', ripper: '松土器', spikes: '尖刺装甲', cage: '防滚护架',
  dualPipe: '双排气管', roofRack: '车顶货架', lightBar: '车顶灯排',
  tanks: '外挂油罐', flag: '识别旗'
};

function modelPartNames(m) {
  const out = [];
  for (const k in MODEL_ACC_LABEL) if (m.acc && m.acc[k]) out.push(MODEL_ACC_LABEL[k]);
  return out;
}

// 按宽度折行（最多 maxLines 行，超出用省略号收口）
// floor：字号下限，弹框统一传 20，保证换行后也不会缩到看不清
function wrapLinesCore(ctx, text, maxW, size, bold, maxLines, floor) {
  const s = Math.max(floor || 0, UI.fs(size));
  ctx.font = (bold ? 'bold ' : '') + s + 'px "PingFang SC", sans-serif';
  const chars = String(text).split('');
  const lines = [];
  let line = '';
  for (const ch of chars) {
    const cand = line + ch;
    if (line && ctx.measureText(cand).width > maxW) { lines.push(line); line = ch; }
    else line = cand;
  }
  if (line) lines.push(line);
  const max = maxLines || 2;
  if (lines.length > max) {
    const cut = lines.slice(0, max);
    cut[max - 1] = cut[max - 1].replace(/.$/, '') + '…';
    return cut;
  }
  return lines;
}

function wrapLines(ctx, text, maxW, size, bold, maxLines) {
  return wrapLinesCore(ctx, text, maxW, size, bold, maxLines, 0);
}

function wrapLinesDialog(ctx, text, maxW, size, bold, maxLines) {
  return wrapLinesCore(ctx, text, maxW, size, bold, maxLines, UI.DIALOG_MIN);
}

// 车库改装：当前等级下的效果文案
function upgradeEffectText(key, lv) {
  const def = CONFIG.EXCAVATOR.UPGRADES[key];
  if (!def) return '';
  if (key === 'bucket') {
    return def.desc + ' ' + Math.round(CONFIG.EXCAVATOR.ATTACK_DAMAGE * (1 + lv * 0.08));
  }
  if (key === 'driveshaft') {
    return def.desc + ' ×' + (1 + lv * 0.06).toFixed(2);
  }
  if (key === 'armor') {
    return def.desc + ' +' + (lv * 8) + '%（' + Math.round(CONFIG.EXCAVATOR.MAX_HP * (1 + lv * 0.08)) + '）';
  }
  return def.desc + ' ' + (CONFIG.EXCAVATOR.FUEL_MAX + lv * 10);
}


module.exports = {
  clipRound, MODEL_ACC_LABEL, modelPartNames, wrapLines, wrapLinesDialog, upgradeEffectText
};
