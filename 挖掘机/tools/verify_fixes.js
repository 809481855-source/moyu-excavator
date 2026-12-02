// 修复验证：废墟渲染 / 建筑碰撞推离 / 脚部接地 / 控制台零错误
// 用法：node tools/verify_fixes.js [url]
const path = require('path');
const os = require('os');
const fs = require('fs');
const puppeteer = require(process.env.PPTR || path.join(os.tmpdir(), 'pptr', 'node_modules', 'puppeteer-core'));
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = process.argv[2] || 'http://localhost:8123/';
const SHOT_DIR = process.env.SHOT_DIR || path.join(os.tmpdir(), 'verify_fixes');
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
  await page.keyboard.type('vf01');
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
  await sleep(2000);

  await page.evaluate(() => {
    const g = window.__game;
    g._auditUpdateCamera = g.updateCamera; g.updateCamera = () => {};
  });

  async function frame(wx, wy, zoom) {
    await page.evaluate(({ x, y, z }) => {
      const r = window.__game.renderer;
      r.camZoom = z;
      // camX/camY 在 worldToScreen 里已经乘过 zoom，这里不能再乘
      r.camX = (x - y) * 48;
      r.camY = (x + y) * 24;
      window.__game.render();
    }, { x: wx, y: wy, z: zoom });
  }
  async function shot(name, wx, wy, zoom) {
    await frame(wx, wy, zoom);
    await page.screenshot({ path: path.join(SHOT_DIR, name + '.png') });
  }

  const out = { api: {}, collision: null, ruin: null, feet: {}, errors };

  // 1) API 是否就位
  out.api = await page.evaluate(() => ({
    resolveBuildings: typeof window.__game.world.resolveBuildings,
    pointInBuilding: typeof window.__game.world.pointInBuilding
  }));

  // 2) 建筑碰撞：把丧尸放到建筑中心，推离后应落在占地之外
  out.collision = await page.evaluate(() => {
    const w = window.__game.world;
    const b = (w.buildings || []).find(bb => bb.type === 'shop') || (w.buildings || [])[0];
    const z = w.zombies[0];
    if (!b || !z) return { skip: true };
    const saved = { x: z.x, y: z.y };
    z.x = b.x; z.y = b.y;
    const insideBefore = w.pointInBuilding(z.x, z.y, 0);
    w.resolveBuildings(z, 0.4);
    const insideAfter = w.pointInBuilding(z.x, z.y, 0);
    const moved = Math.hypot(z.x - b.x, z.y - b.y);
    z.x = saved.x; z.y = saved.y;
    return { buildingType: b.type, insideBefore, insideAfter, pushedDistance: +moved.toFixed(3) };
  });

  // 3) 废墟：世界里没有就临时造一栋来渲染，确认画的是断墙而不是完好便利店
  out.ruin = await page.evaluate(() => {
    const w = window.__game.world;
    let b = (w.buildings || []).find(bb => bb.type === 'house_ruin');
    let temp = false;
    if (!b && w.buildings && w.buildings.length) {
      const Ctor = w.buildings[0].constructor;
      b = new Ctor(200, 200, 'house_ruin');
      w.buildings.push(b); temp = true;
    }
    return b ? { x: b.x, y: b.y, height: b.height, temp } : { skip: true };
  });
  if (out.ruin && !out.ruin.skip) {
    await shot('01_house_ruin', out.ruin.x, out.ruin.y, 1.6);
  }
  // 移除临时废墟，避免污染后续画面
  await page.evaluate(() => {
    const w = window.__game.world;
    w.buildings = (w.buildings || []).filter(b => !(b.type === 'house_ruin' && b.x === 200 && b.y === 200));
  });

  // 4) 脚部接地：把丧尸/NPC 放到空地，1.7 倍特写
  const open = await page.evaluate(() => {
    const w = window.__game.world, home = w.shelter || { x: 0, y: 0 };
    for (let r = 8; r <= 60; r += 3) {
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4, x = home.x + Math.cos(a) * r, y = home.y + Math.sin(a) * r;
        const bad = (w.buildings || []).some(b => Math.hypot(b.x - x, b.y - y) < 5);
        if (!bad) return { x, y };
      }
    }
    return { x: home.x + 10, y: home.y + 10 };
  });
  for (const kind of ['zombies', 'npcs']) {
    const saved = await page.evaluate(({ k, pos }) => {
      const e = window.__game.world[k][0];
      if (!e) return null;
      const s = { x: e.x, y: e.y };
      e.x = pos.x; e.y = pos.y; e.moving = false;
      if ('vx' in e) { e.vx = 0; e.vy = 0; }
      return s;
    }, { k: kind, pos: open });
    if (saved) {
      await shot('02_' + kind.slice(0, -1) + '_feet', open.x, open.y, 2.0);
      await page.evaluate(({ k, s }) => { Object.assign(window.__game.world[k][0], s); }, { k: kind, s: saved });
    }
  }

  // 5) 待机踏步：静止（无目标、无位移）时 walkAnim 不应推进
  out.feet.idleWalkAnim = await page.evaluate(() => {
    const w = window.__game.world, z = w.zombies[0];
    if (!z) return null;
    const savedTarget = z.target;
    const savedFind = w.findNearestTarget;
    z.target = null;
    w.findNearestTarget = () => null;
    const a0 = z.walkAnim;
    for (let i = 0; i < 30; i++) z.update(1 / 60, w);
    const a1 = z.walkAnim;
    z.target = savedTarget;
    w.findNearestTarget = savedFind;
    return { before: +a0.toFixed(3), after: +a1.toFixed(3), advanced: a1 > a0 + 1e-6 };
  });

  await page.evaluate(() => { const g = window.__game; if (g._auditUpdateCamera) g.updateCamera = g._auditUpdateCamera; });
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
  if (errors.length) process.exitCode = 1;
})().catch(e => { console.error(e); process.exitCode = 1; });
