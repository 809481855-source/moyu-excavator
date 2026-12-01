'use strict';

const path = require('path');
const os = require('os');
const fs = require('fs');
const puppeteer = require(process.env.PPTR || path.join(os.tmpdir(), 'pptr', 'node_modules', 'puppeteer-core'));

(async () => {
  const dir = process.env.SHOT_DIR || path.join(os.tmpdir(), 'track_ground_check');
  fs.mkdirSync(dir, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--no-sandbox', '--mute-audio'], defaultViewport: { width: 720, height: 1000 } });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(process.argv[2] || 'http://localhost:18479/', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__game.world && window.__game.world.excavator);
  await page.evaluate(() => {
    const g = window.__game;
    g.screen = 'game';
    g.world.zombies.length = 0;
  });
  const samples = [];
  for (let i = 0; i < 8; i++) {
    const sample = await page.evaluate(i => {
      const g = window.__game, ex = g.world.excavator, r = g.renderer;
      const angle = i * Math.PI / 4;
      const before = { x: ex.x, y: ex.y, left: ex.trackAnimL, right: ex.trackAnimR };
      ex.update(0.12, { getMoveDirection: () => ({ dx: Math.cos(angle), dy: Math.sin(angle), active: true }) }, g.world);
      const after = { x: ex.x, y: ex.y, left: ex.trackAnimL, right: ex.trackAnimR, rotation: ex.rotation, bob: ex.bodyBob };
      r.camX = (ex.x - ex.y) * 32;
      r.camY = (ex.x + ex.y) * 16;
      g.render();
      return { direction: i * 45, before, after };
    }, i);
    const file = path.join(dir, 'move-' + i * 45 + '.png');
    await page.screenshot({ path: file });
    samples.push({ ...sample, file });
  }
  console.log(JSON.stringify({ samples, errors }, null, 2));
  await browser.close();
  if (errors.length) process.exitCode = 1;
})().catch(e => { console.error(e); process.exitCode = 1; });
