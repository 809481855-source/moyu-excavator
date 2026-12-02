// 世界模型实测采集脚本（诊断用，不参与游戏运行）
// 用法：node tools/world_audit_capture.js [url]
// 产出：营地总览、各类型建筑近景、道具近景、NPC/丧尸接地、挖掘机实机画面
const path = require('path');
const os = require('os');
const fs = require('fs');

const puppeteer = require(process.env.PPTR || path.join(os.tmpdir(), 'pptr', 'node_modules', 'puppeteer-core'));
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = process.argv[2] || 'http://localhost:8123/';
const SHOT_DIR = process.env.SHOT_DIR || path.join(os.tmpdir(), 'world_audit');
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
    const h = await page.evaluate((pid) => {
      const list = window.__game.loginHits || [];
      return list.find(v => v.id === pid) || null;
    }, id);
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
  await page.keyboard.type('audit01');
  await page.keyboard.press('Tab');
  await page.keyboard.type('abcd1234');
  await page.keyboard.press('Tab');
  await page.keyboard.type('abcd1234');
  const hitsNow = await page.evaluate(() => (window.__game.loginHits || []).map(v => v.id));
  if (hitsNow.includes('kb:done')) await tapHit('kb:done');
  await tapHit('createOk');
  await sleep(400);
  await tapHit('loginBtn');
  await page.waitForFunction('window.__game.screen === "start"', { timeout: 10000 }).catch(() => {});
  await sleep(500);
  await tapHit('startBtn');
  await page.waitForFunction('window.__game.screen === "game"', { timeout: 10000 }).catch(() => {});
  await sleep(2000);

  // 冻结相机跟随，否则每帧 updateCamera 会把镜头拉回挖掘机
  await page.evaluate(() => {
    const g = window.__game;
    g._auditUpdateCamera = g.updateCamera;
    g.updateCamera = () => {};
  });

  // 采集世界对象清单
  const manifest = await page.evaluate(() => {
    const w = window.__game.world;
    const pickB = (o) => ({ x: +o.x.toFixed(2), y: +o.y.toFixed(2), type: o.type,
      sx: o.sx, sy: o.sy, height: o.height, rotation: o.rotation, hp: o.hp, maxHp: o.maxHp });
    const pickP = (o) => ({ x: +o.x.toFixed(2), y: +o.y.toFixed(2), kind: o.kind, s: o.s, rot: o.rot, ang: o.ang });
    const pickA = (o) => ({ x: +o.x.toFixed(2), y: +o.y.toFixed(2), kind: o.kind || o.type, rot: o.rotation || o.facing });
    return {
      excavator: { x: +w.excavator.x.toFixed(2), y: +w.excavator.y.toFixed(2), modelId: w.excavator.modelId },
      shelter: w.shelter ? { x: +w.shelter.x.toFixed(2), y: +w.shelter.y.toFixed(2) } : null,
      camp: w.camp ? { x: +(w.camp.x || 0).toFixed(2), y: +(w.camp.y || 0).toFixed(2) } : null,
      buildings: (w.buildings || []).map(pickB),
      props: (w.props || []).slice(0, 400).map(pickP),
      npcs: (w.npcs || []).map(pickA),
      zombies: (w.zombies || []).slice(0, 60).map(pickA),
      counts: { buildings: (w.buildings || []).length, props: (w.props || []).length,
        npcs: (w.npcs || []).length, zombies: (w.zombies || []).length }
    };
  });
  fs.writeFileSync(path.join(SHOT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));

  // 自由取景：把相机中心移到指定世界坐标，调焦后单帧渲染截图
  async function capture(name, wx, wy, zoom) {
    await page.evaluate(({ x, y, z }) => {
      const g = window.__game, r = g.renderer;
      r._auditZoom = r.camZoom;
      r.camZoom = z;
      r.camX = (x - y) * 48;
      r.camY = (x + y) * 24;
      g.render();
    }, { x: wx, y: wy, z: zoom });
    await page.screenshot({ path: path.join(SHOT_DIR, name + '.png') });
  }

  // 1) 挖掘机实机近景（两个倍率）
  await capture('01_excavator_near', manifest.excavator.x, manifest.excavator.y, 1.15);
  await capture('02_excavator_mid', manifest.excavator.x, manifest.excavator.y, 0.8);

  // 2) 营地/庇护所总览
  const home = manifest.shelter || manifest.camp || manifest.excavator;
  await capture('03_camp_overview', home.x, home.y, 0.62);

  // 3) 每种建筑类型取一个最近实例近景
  const byType = new Map();
  for (const b of manifest.buildings) {
    const d = Math.hypot(b.x - home.x, b.y - home.y);
    if (!byType.has(b.type) || d < byType.get(b.type)._d) byType.set(b.type, Object.assign({ _d: d }, b));
  }
  let idx = 10;
  const shotTypes = [];
  for (const [type, b] of byType) {
    await capture(String(idx) + '_bld_' + type, b.x, b.y, 1.0);
    shotTypes.push({ type, x: b.x, y: b.y, sx: b.sx, sy: b.sy, height: b.height, rotation: b.rotation });
    idx++;
  }

  // 4) 道具近景（取距离营地最近的 6 个，用实时 kind 命名）
  const propsSorted = manifest.props
    .map(p => ({ p, d: Math.hypot(p.x - home.x, p.y - home.y) }))
    .sort((a, b) => a.d - b.d).slice(0, 6);
  for (let i = 0; i < propsSorted.length; i++) {
    const p = propsSorted[i].p;
    await capture('30_prop_' + i + '_' + (p.kind || 'na'), p.x, p.y, 1.1);
  }

  // 5) NPC 接地近景（角色会走动，截图前取实时坐标）
  for (let i = 0; i < Math.min(3, manifest.npcs.length); i++) {
    const live = await page.evaluate((idx) => {
      const n = window.__game.world.npcs[idx];
      return n ? { x: +n.x.toFixed(2), y: +n.y.toFixed(2) } : null;
    }, i);
    if (live) await capture('40_npc_' + i, live.x, live.y, 1.25);
  }
  // 6) 丧尸接地近景（同上，实时坐标）
  for (let i = 0; i < Math.min(3, manifest.zombies.length); i++) {
    const live = await page.evaluate((idx) => {
      const z = window.__game.world.zombies[idx];
      return z ? { x: +z.x.toFixed(2), y: +z.y.toFixed(2) } : null;
    }, i);
    if (live) await capture('50_zombie_' + i, live.x, live.y, 1.25);
  }

  // 恢复相机跟随
  await page.evaluate(() => {
    const g = window.__game;
    if (g._auditUpdateCamera) g.updateCamera = g._auditUpdateCamera;
  });

  console.log(JSON.stringify({
    shotDir: SHOT_DIR, counts: manifest.counts, buildingTypes: shotTypes,
    propSamples: propsSorted.map(s => ({ kind: s.p.kind, s: s.p.s, x: s.p.x, y: s.p.y })),
    npcShots: Math.min(3, manifest.npcs.length), zombieShots: Math.min(3, manifest.zombies.length),
    errors
  }, null, 2));
  await browser.close();
  if (errors.length) process.exitCode = 1;
})().catch(e => { console.error(e); process.exitCode = 1; });
