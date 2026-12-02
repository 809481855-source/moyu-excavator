// 废墟离屏直绘：绕过精灵烘焙与 drawList，直接调用 building.drawArt
// 用法：node tools/iso_ruin.js [url]
const path = require('path');
const os = require('os');
const fs = require('fs');
const puppeteer = require(process.env.PPTR || path.join(os.tmpdir(), 'pptr', 'node_modules', 'puppeteer-core'));
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = process.argv[2] || 'http://localhost:8123/';
const SHOT_DIR = process.env.SHOT_DIR || path.join(os.tmpdir(), 'iso_ruin');
if (!fs.existsSync(SHOT_DIR)) fs.mkdirSync(SHOT_DIR, { recursive: true });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME, headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--mute-audio', '--hide-scrollbars'],
    defaultViewport: { width: 720, height: 1440, deviceScaleFactor: 1 }
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  async function tapHit(id) {
    const h = await page.evaluate((pid) => (window.__game.loginHits || []).find(v => v.id === pid), id);
    if (!h) throw new Error('找不到热区: ' + id);
    const p = await page.evaluate((rect) => {
      const r = window.__game.renderer;
      return { x: (rect.x + rect.w / 2) * (r.viewScale || 1) + (r.viewOffX || 0),
               y: (rect.y + rect.h / 2) * (r.viewScale || 1) + (r.viewOffY || 0) };
    }, h);
    await page.mouse.click(p.x, p.y);
    await sleep(280);
  }

  await page.goto(URL + (URL.indexOf('?') >= 0 ? '&' : '?') + 'newgame=1', { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction('window.__game && window.__game.screen', { timeout: 15000 });
  await sleep(600);
  await tapHit('newBtn');
  await page.keyboard.type('r01');
  await page.keyboard.press('Tab'); await page.keyboard.type('abcd1234');
  await page.keyboard.press('Tab'); await page.keyboard.type('abcd1234');
  const hitsNow = await page.evaluate(() => (window.__game.loginHits || []).map(v => v.id));
  if (hitsNow.includes('kb:done')) await tapHit('kb:done');
  await tapHit('createOk'); await sleep(400);
  await tapHit('loginBtn');
  await page.waitForFunction('window.__game.screen === "start"', { timeout: 10000 }).catch(() => {});
  await sleep(500);
  await tapHit('startBtn');
  await page.waitForFunction('window.__game.screen === "game"', { timeout: 10000 }).catch(() => {});
  await sleep(1500);

  await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.id = 'iso'; c.width = 640; c.height = 640;
    c.style.cssText = 'position:fixed;left:0;top:0;z-index:99999';
    document.body.appendChild(c);
  });

  const info = await page.evaluate(() => {
    const g = window.__game, r = g.renderer, w = g.world;
    const cv = document.getElementById('iso');
    const ctx = cv.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#c9bda2'; ctx.fillRect(0, 0, 640, 640);
    const orig = { ctx: r.ctx, camZoom: r.camZoom, camX: r.camX, camY: r.camY, width: r.width, height: r.height };
    Object.assign(r, { ctx, camZoom: 2.6, camX: 0, camY: 0, width: 640, height: 640 });
    const Ctor = (w.buildings[0] || {}).constructor;
    let ok = false;
    if (Ctor) {
      const b = new Ctor(0, 0, 'house_ruin');
      // 直接把地面点移到画面中心下部
      ctx.save();
      // worldToScreen 已把世界原点放在画布中心(320,320)，这里只做垂直下移，让地基落在画面中下部
      ctx.translate(0, 150);
      b.drawArt(r, 0, 0, b.sx / 2, b.sy / 2);
      ctx.restore();
      ok = true;
    }
    Object.assign(r, orig);
    return { ok, height: Ctor ? new Ctor(0, 0, 'house_ruin').height : null };
  });

  await (await page.$('#iso')).screenshot({ path: path.join(SHOT_DIR, 'ruin_iso.png') });
  console.log(JSON.stringify({ info, errors }));
  await browser.close();
  if (errors.length) process.exitCode = 1;
})().catch(e => { console.error(e); process.exitCode = 1; });
