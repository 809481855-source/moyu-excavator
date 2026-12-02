// 角色穿帮/接地/比例实测探针（诊断用）
// 用法：node tools/char_probe.js [url]
// 验证：①角色进入建筑 footprint 后的排序穿帮 ②脚部与阴影/红环的接地关系 ③角色与门高的像素比例
const path = require('path');
const os = require('os');
const fs = require('fs');
const puppeteer = require(process.env.PPTR || path.join(os.tmpdir(), 'pptr', 'node_modules', 'puppeteer-core'));
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = process.argv[2] || 'http://localhost:8123/';
const SHOT_DIR = process.env.SHOT_DIR || path.join(os.tmpdir(), 'char_probe');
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
  await page.keyboard.type('audit02');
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

  // 冻结相机与世界更新，保证取景稳定
  await page.evaluate(() => {
    const g = window.__game;
    g._auditUpdateCamera = g.updateCamera; g.updateCamera = () => {};
  });

  async function frame(wx, wy, zoom) {
    await page.evaluate(({ x, y, z }) => {
      const r = window.__game.renderer;
      r.camZoom = z; r.camX = (x - y) * 48; r.camY = (x + y) * 24;
      window.__game.render();
    }, { x: wx, y: wy, z: zoom });
  }
  async function shot(name, wx, wy, zoom) {
    await frame(wx, wy, zoom);
    await page.screenshot({ path: path.join(SHOT_DIR, name + '.png') });
  }

  const data = await page.evaluate(() => {
    const w = window.__game.world;
    const home = w.shelter || { x: 0, y: 0 };
    // 找一个离营地最近的小型独立建筑（小店类，周围 4 单位内无其他建筑，避免前景物二次遮挡）
    const clearOf = (x, y, list, rad) => list.every(o => Math.hypot(o.x - x, o.y - y) > rad);
    let pick = null;
    const cands = (w.buildings || [])
      .filter(b => b.sx <= 2.8 && b.sy <= 2.4)
      .map(b => ({ b, d: Math.hypot(b.x - home.x, b.y - home.y) }))
      .sort((a, c) => a.d - c.d);
    for (const c of cands) {
      if (clearOf(c.b.x, c.b.y, w.buildings.filter(o => o !== c.b), 3.5)) { pick = c.b; break; }
    }
    if (!pick) pick = cands[0]?.b || null;
    // 找一块半径 4 内无建筑/道具的空地
    let open = null;
    for (let r = 6; r <= 60 && !open; r += 3) {
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4, x = home.x + Math.cos(a) * r, y = home.y + Math.sin(a) * r;
        if (clearOf(x, y, w.buildings, 4) && clearOf(x, y, w.props || [], 2.5)) { open = { x, y }; break; }
      }
    }
    const z0 = (w.zombies || [])[0] || null;
    const n0 = (w.npcs || [])[0] || null;
    return {
      building: pick && { type: pick.type, x: pick.x, y: pick.y, sx: pick.sx, sy: pick.sy, height: pick.height, rotation: pick.rotation },
      open,
      zombie: z0 && { x: z0.x, y: z0.y }, npc: n0 && { x: n0.x, y: n0.y }
    };
  });

  // ① 建筑穿屋测试：把一只丧尸放到建筑中心及沿镜头方向(+x+y)的三个偏移点
  if (data.building) {
    for (const off of [[-0.8, -0.8], [0, 0], [0.8, 0.8]]) {
      await page.evaluate(({ b, off }) => {
        const z = window.__game.world.zombies[0];
        z.x = b.x + off[0]; z.y = b.y + off[1];
        if ('vx' in z) { z.vx = 0; z.vy = 0; }
      }, { b: data.building, off });
      await shot('10_clip_' + (off[0] > 0 ? 'front' : off[0] < 0 ? 'back' : 'center'),
        data.building.x, data.building.y, 1.0);
    }
  }

  // ② 接地特写：把丧尸/NPC 依次放到营地下方开阔空地，拍完恢复原位
  const open = { x: (data.building?.x || 6) + 4, y: (data.building?.y || 6) + 4 };
  for (const kind of ['zombies', 'npcs']) {
    const saved = await page.evaluate(({ k, pos }) => {
      const e = window.__game.world[k][0];
      if (!e) return null;
      const s = { x: e.x, y: e.y };
      e.x = pos.x; e.y = pos.y;
      if ('vx' in e) { e.vx = 0; e.vy = 0; }
      return s;
    }, { k: kind, pos: open });
    if (saved) {
      await shot('20_' + kind.slice(0, -1) + '_feet', open.x, open.y, 1.6);
      await page.evaluate(({ k, s }) => { Object.assign(window.__game.world[k][0], s); }, { k: kind, s: saved });
    }
  }

  // ③ 运行时抓取真实排序键：丧尸位于建筑 +0.8/+0.8 时，两者在 drawList 中的先后
  let sortEvidence = null;
  if (data.building) {
    sortEvidence = await page.evaluate((b) => {
      const g = window.__game, r = g.renderer;
      const z = g.world.zombies[0];
      z.x = b.x + 0.8; z.y = b.y + 0.8; if ('vx' in z) { z.vx = 0; z.vy = 0; }
      const bKey = (b.x + b.y) * 100, zKey = (z.x + z.y) * 100;
      const seen = [];
      const orig = r.addToDrawList.bind(r);
      r.addToDrawList = (fn, key) => { seen.push(key); orig(fn, key); };
      g.render();
      r.addToDrawList = orig;
      const order = seen.filter(k => Math.abs(k - bKey) < 400).sort((a, c) => a - c);
      return { bKey, zKey, zombieAfterBuilding: zKey > bKey, nearbyKeys: order };
    }, data.building);
    await shot('11_clip_tight', data.building.x + 0.8, data.building.y + 0.8, 1.45);
  }

  // 恢复
  await page.evaluate(() => { const g = window.__game; if (g._auditUpdateCamera) g.updateCamera = g._auditUpdateCamera; });
  console.log(JSON.stringify({ data, sortEvidence, errors }, null, 2));
  await browser.close();
  if (errors.length) process.exitCode = 1;
})().catch(e => { console.error(e); process.exitCode = 1; });
