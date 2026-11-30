// 本地静态服务器（自检用，非游戏运行依赖）
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PORT = parseInt(process.argv[2] || '8123', 10);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
  '.css': 'text/css; charset=utf-8'
};

http.createServer(function (req, res) {
  const rawPath = (req.url || '/').split('?')[0];
  console.log('REQ ' + rawPath);
  const candidates = [decodeURIComponent(rawPath), Buffer.from(rawPath, 'latin1').toString('utf8')];
  let file = null;
  for (let i = 0; i < candidates.length; i++) {
    const urlPath = candidates[i] === '/' ? '/末日挖掘机.html' : candidates[i];
    const full = path.join(ROOT, urlPath);
    if (full.startsWith(ROOT) && fs.existsSync(full) && !fs.statSync(full).isDirectory()) {
      file = full;
      break;
    }
  }
  if (!file) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, function () {
  console.log('serving ' + ROOT + ' at http://localhost:' + PORT + '/');
});
