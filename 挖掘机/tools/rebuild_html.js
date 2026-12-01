// ============================================================
// 重建游戏 HTML bundle — 把所有 .js 源文件内嵌进末日挖掘机.html
// ------------------------------------------------------------
// 用法：node tools/rebuild_html.js
// 说明：与 tools/rebuild_html.py 等价（Python 在部分环境不可用时的替代）
//       新增 js 模块时必须同步加进 MODULES，否则运行时会报“缺少模块”
// ============================================================
const fs = require('fs');
const path = require('path');

const PROJECT = path.resolve(__dirname, '..');
const OUT_HTML = path.join(PROJECT, '末日挖掘机.html');

const MODULES = [
  'js/engine/config.js',
  'js/engine/util.js',
  'js/engine/input.js',
  'js/engine/audio.js',
  'js/engine/accounts.js',
  'js/engine/renderer.js',
  'js/entities/building.js',
  'js/entities/excavator.js',
  'js/entities/excavatorModels.js',
  'js/entities/excavatorRig.js',
  'js/entities/excavatorArt.js',
  'js/entities/zombie.js',
  'js/entities/npc.js',
  'js/entities/resource.js',
  'js/entities/shelter.js',
  // ---- 世界（按功能拆分） ----
  'js/game/world.js',
  'js/game/worldConsts.js',
  'js/game/worldRegions.js',
  'js/game/worldProps.js',
  'js/game/worldGen.js',
  'js/game/worldCampArt.js',
  'js/game/worldLife.js',
  'js/game/worldRender.js',
  'js/game/wildProps.js',
  'js/game/campLayout.js',
  'js/game/devLayout.js',
  // ---- 游戏主循环 / UI（按功能拆分） ----
  'js/game/gameManager.js',
  'js/game/renderPipeline.js',
  'js/ui/uiTheme.js',
  'js/ui/campEditor.js',
  'js/ui/devMode.js',
  'js/ui/login.js',
  'js/ui/hud.js',
  'js/ui/panels.js',
  'game.js',
  'js/engine/sprites.js',
  'assets/sprites/manifest.js',
  'assets/audio/inline.js'
];

// 位图精灵图集（约 1.3MB base64）默认不打包：当前使用矢量绘制模式。
// 需要 ?sprite=1 位图模式时置为 true 重新构建。
const INCLUDE_SPRITE_INLINE = false;
if (INCLUDE_SPRITE_INLINE) MODULES.push('assets/sprites/inline.js');

const src = {};
for (const mod of MODULES) {
  const full = path.join(PROJECT, mod);
  if (fs.existsSync(full)) {
    const content = fs.readFileSync(full, 'utf-8');
    src[mod] = content;
    const lines = content.split('\n').length;
    console.log('  [ok] ' + mod + ' (' + lines + ' 行)');
  } else {
    throw new Error('缺少构建模块: ' + mod);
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
if (process.argv.includes('--publish')) {
  fs.copyFileSync(OUT_HTML, path.join(PROJECT, '..', 'docs', 'index.html'));
  console.log('     已同步 docs/index.html');
}
const kb = (fs.statSync(OUT_HTML).size / 1024).toFixed(1);
console.log('\n[OK] 已重建 HTML bundle: ' + OUT_HTML + ' (' + kb + ' KB)');
console.log('     模块数: ' + Object.keys(src).length);
