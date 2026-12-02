'use strict';

const path = require('path');
const os = require('os');
const fs = require('fs');
const puppeteer = require(process.env.PPTR || path.join(os.tmpdir(), 'pptr', 'node_modules', 'puppeteer-core'));

(async () => {
  const dir = process.env.SHOT_DIR || path.join(os.tmpdir(), 'excavator_views');
  fs.mkdirSync(dir, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--no-sandbox', '--mute-audio'], defaultViewport: { width: 720, height: 1000 } });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(process.argv[2] || 'http://localhost:18347/', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__game.world && window.__game.world.excavator);
  const modelArg = (process.argv.find(a => a.startsWith('--model=')) || '').split('=')[1];
  if (modelArg) await page.evaluate((id) => window.__game.world.excavator.setModel(id), modelArg);
  const poses = [
    { name: 'idle', bucketRotation: 0, boomExtra: 0, stickExtra: 0 },
    { name: 'dig', bucketRotation: 0.8, boomExtra: -16, stickExtra: 30 },
    { name: 'attack', bucketRotation: 1.5, boomExtra: 0, stickExtra: 0 }
  ];
  await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.id = 'inspection';
    canvas.width = 720;
    canvas.height = 600;
    canvas.style.cssText = 'position:fixed;left:0;top:0;z-index:9999';
    document.body.appendChild(canvas);
  });
  for (const pose of poses) for (let i = 0; i < 8; i++) {
    await page.evaluate(({ i, pose }) => {
      const r = window.__game.renderer;
      const canvas = document.getElementById('inspection');
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#b5a788';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const ex = window.__game.world.excavator;
      const state = { x: ex.x, y: ex.y, rotation: ex.rotation, bucketRotation: ex.bucketRotation, boomExtra: ex.boomExtra, stickExtra: ex.stickExtra };
      const original = { ctx: r.ctx, camZoom: r.camZoom, camX: r.camX, camY: r.camY, width: r.width, height: r.height };
      Object.assign(r, { ctx, camZoom: 0.95, camX: 0, camY: -35, width: 720, height: 600 });
      const target = r.localPoint(0, 0, i * Math.PI / 4, 0, 0, 0.22);
      ctx.save();
      ctx.translate(360 - target.x, 395 - target.y);
      Object.assign(ex, { x: 0, y: 0, rotation: i * Math.PI / 4, ...pose });
      ex.render(r);
      ctx.restore();
      Object.assign(ex, state);
      Object.assign(r, original);
    }, { i, pose });
    const file = path.join(dir, pose.name + '-angle-' + i + '.png');
    await (await page.$('#inspection')).screenshot({ path: file });
    console.log(JSON.stringify({ file, pose: pose.name, angle: i * 45 }));
  }
  console.log(JSON.stringify({ errors }));
  await browser.close();
  if (errors.length) process.exitCode = 1;
})().catch(e => { console.error(e); process.exitCode = 1; });
