# ============================================================
# 重建游戏 HTML bundle — 把所有 .js 源文件内嵌进末日挖掘机.html
# ------------------------------------------------------------
# 用法： blender -b -P tools/rebuild_html.py
# ============================================================
import os, json, sys

PROJECT = r'f:\挖掘机'
OUT_HTML = os.path.join(PROJECT, '末日挖掘机.html')

# 要内嵌的模块路径（相对 PROJECT）
MODULES = [
    'js/engine/config.js',
    'js/engine/util.js',
    'js/engine/input.js',
    'js/engine/audio.js',
    'js/engine/renderer.js',
    'js/engine/audio.js',
    'js/entities/building.js',
    'js/entities/excavator.js',
    'js/entities/zombie.js',
    'js/entities/npc.js',
    'js/entities/resource.js',
    'js/entities/shelter.js',
    # ---- 世界（按功能拆分） ----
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
    # ---- 游戏主循环 / UI（按功能拆分） ----
    'js/game/gameManager.js',
    'js/game/renderPipeline.js',
    'js/ui/uiTheme.js',
    'js/ui/campEditor.js',
    'js/ui/devMode.js',
    'js/ui/hud.js',
    'js/ui/panels.js',
    'game.js',
    'js/engine/sprites.js',
    'assets/sprites/manifest.js',
    # 引擎声采样（内联 base64，单文件 HTML 也能播放真实音效）
    'assets/audio/inline.js',
]

# 位图精灵图集（1.3MB base64）默认不打包：游戏当前使用矢量绘制模式。
# 需要 ?sprite=1 位图模式时，把本项设为 True 重新构建。
INCLUDE_SPRITE_INLINE = False
if INCLUDE_SPRITE_INLINE:
    MODULES.append('assets/sprites/inline.js')

def escape_src(s):
    """把 JS 源码转成 JSON-safe 字符串（双引号 + 转义）"""
    s = s.replace('\\', '\\\\')
    s = s.replace('"', '\\"')
    s = s.replace('\r\n', '\\n')
    s = s.replace('\n', '\\n')
    return s

src_obj = {}
for mod in MODULES:
    full = os.path.join(PROJECT, mod)
    if os.path.exists(full):
        with open(full, 'r', encoding='utf-8') as f:
            content = f.read()
        src_obj[mod] = content
        lines = content.count('\n') + 1
        print(f'  [ok] {mod} ({lines} 行)')
    else:
        print(f'  [MISS] {mod}')

src_json = json.dumps(src_obj, ensure_ascii=False, indent=2)
# json.dumps 已经处理了转义，但要确保在 HTML 里安全
src_json = src_json.replace('</script>', '<\\/script>')

# 读取原 HTML 模板（取 <script> 前半段 + </script> 后半段）
template = '''<!doctype html>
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
var SRC = ''' + src_json + ''';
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
</html>'''

with open(OUT_HTML, 'w', encoding='utf-8') as f:
    f.write(template)

sz = os.path.getsize(OUT_HTML) / 1024
print(f'\n[OK] 已重建 HTML bundle: {OUT_HTML} ({sz:.1f} KB)')
print(f'     模块数: {len(src_obj)}')
