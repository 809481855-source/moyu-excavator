// ============================================================
// 登录界面共用：配色 / 时间格式化 / 虚拟键盘布局
// ============================================================

const C = {
  cream: '#F6EBD4',
  cream2: '#EFE2C6',
  cream3: '#FFFAEF',
  brown: '#3B2A1C',
  brown2: '#5A4023',
  gold: '#E8B23C',
  goldDark: '#B8871E',
  ink: '#3A2A1C',
  sub: '#6A5232',
  red: '#B0402E',
  green: '#4E8E4A'
};

function pad2(n) { return (n < 10 ? '0' : '') + n; }

function fmtTime(ts) {
  if (!ts) return '尚未登录';
  const d = new Date(ts);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
    ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

function fmtDuration(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  return pad2(Math.floor(s / 60)) + ':' + pad2(s % 60);
}

// 账号列表用的短时间：只保留月-日 时:分，给底部信息行留足可读宽度
function fmtShortTime(ts) {
  if (!ts) return '尚未登录';
  const d = new Date(ts);
  return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' +
    pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

const KB_ROWS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm']
];


module.exports = { C, pad2, fmtTime, fmtDuration, fmtShortTime, KB_ROWS };
