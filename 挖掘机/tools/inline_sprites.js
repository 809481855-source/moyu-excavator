// ============================================================
// 把精灵图集打包成 base64 内联模块
//   node tools/inline_sprites.js
// 生成：assets/sprites/inline.js  （module.exports = { 路径: dataURI }）
// 作用：运行环境读不到 assets 目录时（单文件 HTML、预览器、
//       被裁剪的小游戏包）依然能显示所有精灵，不再退回矢量图。
// ============================================================
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MANIFEST = require(path.join(ROOT, 'assets/sprites/manifest.js'));
const OUT = path.join(ROOT, 'assets/sprites/inline.js');

const clips = MANIFEST.clips || MANIFEST;
const map = {};
let total = 0, n = 0;

for (const key of Object.keys(clips)) {
  const c = clips[key];
  if (!c || !c.states) continue;
  for (const st of Object.keys(c.states)) {
    const src = c.states[st].src;
    if (map[src]) continue;
    const abs = path.join(ROOT, src);
    if (!fs.existsSync(abs)) {
      console.warn('[skip] 缺失: ' + src);
      continue;
    }
    const b = fs.readFileSync(abs);
    map[src] = 'data:image/png;base64,' + b.toString('base64');
    total += map[src].length;
    n++;
  }
}

const header = '// 自动生成，请勿手改：node tools/inline_sprites.js\n';
fs.writeFileSync(OUT, header + 'module.exports = ' + JSON.stringify(map) + ';\n', 'utf8');
console.log('内联 ' + n + ' 张图集，' + (total / 1048576).toFixed(2) + ' MB -> assets/sprites/inline.js');
