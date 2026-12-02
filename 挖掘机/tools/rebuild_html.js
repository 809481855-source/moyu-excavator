// ============================================================
// 重建游戏 HTML bundle — 把所有 .js 源文件内嵌进末日挖掘机.html
// ------------------------------------------------------------
// 用法：node tools/rebuild_html.js [--publish]
// 说明：
//   1. 模块列表自动扫描（js/ 递归 + 固定入口/资源），新增文件无需手动登记；
//   2. 入口固定为 game.js，其余模块在运行时按 require 惰性加载；
//   3. 构建时输出体积报表，超过阈值会告警，避免再次长成巨型单文件。
// ============================================================
const fs = require('fs');
const path = require('path');

const PROJECT = path.resolve(__dirname, '..');
const OUT_HTML = path.join(PROJECT, '末日挖掘机.html');
const MAX_LINES = 900;   // 单模块行数告警阈值
const MAX_KB = 60;       // 单模块体积告警阈值

// 入口与静态资源（不参与扫描的部分）
const ENTRY = ['game.js'];
const ASSETS = ['assets/sprites/manifest.js', 'assets/audio/inline.js'];

// 位图精灵图集（约 1.3MB base64）默认不打包：当前使用矢量绘制模式。
// 需要 ?sprite=1 位图模式时置为 true 重新构建。
const INCLUDE_SPRITE_INLINE = false;

function walk(dir, out) {
  for (const name of fs.readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) {
      if (name === 'node_modules') continue;
      walk(full, out);
    } else if (name.endsWith('.js')) {
      out.push(path.relative(PROJECT, full).split(path.sep).join('/'));
    }
  }
}

function collectModules() {
  const jsFiles = [];
  walk(path.join(PROJECT, 'js'), jsFiles);
  const list = ENTRY.slice();
  for (const f of jsFiles) if (list.indexOf(f) < 0) list.push(f);
  for (const f of ASSETS) if (list.indexOf(f) < 0) list.push(f);
  if (INCLUDE_SPRITE_INLINE && list.indexOf('assets/sprites/inline.js') < 0) {
    list.push('assets/sprites/inline.js');
  }
  return list;
}

const modules = collectModules();
const src = {};
const oversized = [];
for (const mod of modules) {
  const full = path.join(PROJECT, mod);
  if (!fs.existsSync(full)) throw new Error('缺少构建模块: ' + mod);
  const content = fs.readFileSync(full, 'utf-8');
  src[mod] = content;
  const lines = content.split('\n').length;
  const kb = content.length / 1024;
  if ((lines > MAX_LINES || kb > MAX_KB) && mod.indexOf('assets/') !== 0) {
    oversized.push({ mod, lines, kb: kb.toFixed(1) });
  }
}

let srcJson = JSON.stringify(src, null, 2);
srcJson = srcJson.split('</script>').join('<\\/script>');

const template = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link rel="icon" href="data:,">
<title>末日挖掘机</title>
<style>
  html,body{margin:0;height:100%;background:#2b1b10;overflow:hidden;
    -webkit-tap-highlight-color:transparent;user-select:none}
  canvas{display:block;margin:0 auto;touch-action:none}
  #boot{position:fixed;inset:0;display:flex;flex-direction:column;gap:10px;
    align-items:center;justify-content:center;color:#6B4A2A;
    font:16px/1.7 "PingFang SC","Microsoft YaHei",sans-serif;
    background:linear-gradient(#F6E2C0,#D9A96F);z-index:99}
  #boot b{font-size:26px;letter-spacing:2px}
  #boot.hide{display:none}
  #err{display:none;position:fixed;left:0;right:0;bottom:0;max-height:45%;
    overflow:auto;background:rgba(150,20,16,0.95);color:#fff;
    font:12px/1.5 monospace;padding:8px;white-space:pre-wrap;z-index:100}
</style>
</head>
<body>
<div id="boot"><b>末日挖掘机</b><span>载入沙漠中…</span></div>
<div id="err"></div>
<script>
window.onerror = function (m, s, l, c, err) {
  var el = document.getElementById('err');
  if (!el) return;
  el.style.display = 'block';
  el.textContent += 'ERR: ' + m + ' @' + (s || '') + ':' + l + '\\n';
};
var SRC = ${srcJson};
(function () {
  var LOADED = {};
  function resolve(from, to) {
    if (to.charAt(0) !== '.') return to;
    var base = from.split('/').slice(0, -1);
    var parts = to.split('/');
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p === '.' || p === '') continue;
      if (p === '..') base.pop(); else base.push(p);
    }
    return base.join('/');
  }
  function requireSync(id) {
    if (LOADED[id]) return LOADED[id].exports;
    if (!SRC[id]) throw new Error('缺少模块: ' + id);
    var m = { exports: {} };
    LOADED[id] = m;
    var fn = new Function('require', 'module', 'exports', SRC[id] + '\\n//# sourceURL=' + id);
    fn(function (p) { return requireSync(resolve(id, p)); }, m, m.exports);
    return m.exports;
  }
  try {
    var g = requireSync('game.js');
    g.init();
    setTimeout(function () {
      var b = document.getElementById('boot');
      if (b) b.className = 'hide';
    }, 60);
  } catch (e) {
    var el = document.getElementById('err');
    el.style.display = 'block';
    el.textContent = '启动失败: ' + (e && e.stack ? e.stack : e);
  }
})();
</script>
</body>
</html>`;

fs.writeFileSync(OUT_HTML, template, 'utf-8');

// ---- 构建报表 ----
let totalLines = 0;
const largest = [];
for (const mod of modules) {
  const lines = src[mod].split('\n').length;
  totalLines += lines;
  largest.push({ mod, lines });
}
largest.sort((a, b) => b.lines - a.lines);
console.log('  模块数: ' + modules.length + '，源码总行数: ' + totalLines);
console.log('  最大模块 Top5:');
for (const it of largest.slice(0, 5)) console.log('    ' + String(it.lines).padStart(5) + ' 行  ' + it.mod);
if (oversized.length) {
  console.log('  [警告] 以下模块超过体积阈值（' + MAX_LINES + ' 行 / ' + MAX_KB + ' KB），建议继续拆分:');
  for (const it of oversized) console.log('    ' + it.mod + '  ' + it.lines + ' 行 / ' + it.kb + ' KB');
}

if (process.argv.includes('--publish')) {
  fs.copyFileSync(OUT_HTML, path.join(PROJECT, '..', 'docs', 'index.html'));
  console.log('     已同步 docs/index.html');
}
const kb = (fs.statSync(OUT_HTML).size / 1024).toFixed(1);
console.log('\n[OK] 已重建 HTML bundle: ' + OUT_HTML + ' (' + kb + ' KB)');
