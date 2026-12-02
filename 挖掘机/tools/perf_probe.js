// 帧时间实测探针（puppeteer-core）
// 用途：在同一台机器、同一构建上测 update / render / 整帧回调耗时，输出 avg/p95/p99/max。
// 用法：node tools/perf_probe.js [url] [scene]
//   scene: all（默认，跑营地静止 / 行驶 / 尸潮 三段） | idle | drive | horde
// 依赖：puppeteer-core（可用环境变量 PPTR 指向安装目录）

const path = require('path');
const os = require('os');

function loadPptr() {
  const cands = [
    'puppeteer-core',
    path.join(os.tmpdir(), 'pptr', 'node_modules', 'puppeteer-core')
  ];
  for (const c of cands) {
    try { return require(c); } catch (e) {}
  }
  throw new Error('未找到 puppeteer-core，请先安装或设置 PPTR 环境变量');
}

const puppeteer = loadPptr();
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = process.argv[2] || 'http://127.0.0.1:8123/';
const SCENE = process.argv[3] || 'all';
const HEADLESS = process.env.HEADLESS === '1';
const VW = parseInt(process.env.VW || '900', 10);
const VH = parseInt(process.env.VH || '1440', 10);

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function stats(arr) {
  if (!arr.length) return null;
  const a = arr.slice().sort((x, y) => x - y);
  const sum = a.reduce((s, v) => s + v, 0);
  const pick = (p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
  return {
    n: a.length,
    avg: +(sum / a.length).toFixed(2),
    p50: +pick(0.5).toFixed(2),
    p95: +pick(0.95).toFixed(2),
    p99: +pick(0.99).toFixed(2),
    max: +a[a.length - 1].toFixed(2)
  };
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: HEADLESS,
    args: ['--no-sandbox', '--mute-audio', '--hide-scrollbars', '--window-size=' + VW + ',' + VH],
    defaultViewport: { width: VW, height: VH, deviceScaleFactor: 1 }
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e && e.message || e)));

  // 在页面脚本执行前接管 rAF：记录回调本身的墙钟耗时（不含等垂直同步的时间）
  await page.evaluateOnNewDocument(() => {
    window.__prof = { frameMs: [], upd: [], ren: [], ts: [] };
    const orig = window.requestAnimationFrame;
    window.requestAnimationFrame = function (cb) {
      return orig.call(window, function (ts) {
        const t0 = performance.now();
        try { cb(ts); } finally {
          window.__prof.frameMs.push(performance.now() - t0);
          window.__prof.ts.push(ts);
        }
      });
    };
  });

  const tapHit = async (id) => {
    const p = await page.evaluate((want) => {
      const g = window.__game;
      const h = (g.loginHits || []).find(v => v.id === want);
      if (!h) return null;
      const r = g.renderer;
      return {
        x: (h.x + h.w / 2) * (r.viewScale || 1) + (r.viewOffX || 0),
        y: (h.y + h.h / 2) * (r.viewScale || 1) + (r.viewOffY || 0)
      };
    }, id);
    if (!p) throw new Error('未找到点击目标 ' + id);
    await page.mouse.click(p.x, p.y);
  };

  async function resetProf() {
    await page.evaluate(() => {
      const p = window.__prof;
      p.frameMs.length = 0; p.upd.length = 0; p.ren.length = 0; p.ts.length = 0;
    });
  }

  async function collect(label) {
    const raw = await page.evaluate(() => {
      const p = window.__prof;
      const g = window.__game;
      const w = g && g.world;
      return {
        frameMs: p.frameMs.slice(), upd: p.upd.slice(), ren: p.ren.slice(),
        info: {
          quality: g && g.renderer && g.renderer.quality,
          zoom: g && g.renderer && +(g.renderer.camZoom || 0).toFixed(2),
          zombies: w && w.zombies ? w.zombies.length : 0,
          npcs: w && w.npcs ? w.npcs.length : 0,
          buildings: w && w.buildings ? w.buildings.length : 0,
          props: w && w.props ? w.props.length : 0,
          particles: g ? g.particles.length : 0
        }
      };
    });
    const f = stats(raw.frameMs);
    const u = stats(raw.upd);
    const r = stats(raw.ren);
    const budget = 16.67;
    const over = raw.frameMs.filter(v => v > budget).length;
    const over2x = raw.frameMs.filter(v => v > budget * 2).length;
    return {
      scene: label,
      frames: raw.frameMs.length,
      frame: f, update: u, render: r,
      over16: over + '/' + raw.frameMs.length,
      over33: over2x + '/' + raw.frameMs.length,
      info: raw.info
    };
  }

  const out = [];
  try {
    await page.goto(URL + (URL.indexOf('?') >= 0 ? '&' : '?') + 'newgame=1', { waitUntil: 'load', timeout: 40000 });
    await page.waitForFunction('window.__game && window.__game.screen', { timeout: 20000 });
    await sleep(800);
    await tapHit('newBtn');
    await page.keyboard.type('perftest');
    await page.keyboard.press('Tab');
    await page.keyboard.type('abcd1234');
    await page.keyboard.press('Tab');
    await page.keyboard.type('abcd1234');
    const hasDone = await page.evaluate(() => (window.__game.loginHits || []).some(v => v.id === 'kb:done'));
    if (hasDone) await tapHit('kb:done');
    await tapHit('createOk');
    await sleep(400);
    await tapHit('loginBtn');
    await page.waitForFunction('window.__game.screen === "start"', { timeout: 10000 }).catch(() => {});
    await sleep(400);
    await tapHit('startBtn');
    await page.waitForFunction('window.__game.screen === "game"', { timeout: 10000 });
    await sleep(2000);

    // 关闭开局自动弹出的面板，保证测的是世界里真实的绘制量
    await page.evaluate(() => {
      const g = window.__game;
      g.ui.showShelterPanel = false; g.ui.showSettings = false; g.ui.showGarage = false;
      g.ui.showModelPanel = false; g.ui.showIslandMap = false;
      const u = g.update.bind(g), r = g.render.bind(g);
      g.update = function (dt) { const t = performance.now(); u(dt); window.__prof.upd.push(performance.now() - t); };
      g.render = function () { const t = performance.now(); r(); window.__prof.ren.push(performance.now() - t); };
    });

    // PROFILE=1：用 CDP 采样 5 秒，输出自耗时最高的函数（定位渲染热点）
    if (process.env.PROFILE === '1') {
      const client = await page.createCDPSession();
      await client.send('Profiler.enable');
      await client.send('Profiler.setSamplingInterval', { interval: 200 });
      if (SCENE === 'horde' || SCENE === 'all') {
        await page.evaluate(() => {
          const g = window.__game, w = g.world, ex = w.excavator;
          for (let i = 0; i < 80; i++) {
            const a = (i / 80) * Math.PI * 2, d = 6 + (i % 5) * 2;
            w.spawnZombieAt(ex.x + Math.cos(a) * d, ex.y + Math.sin(a) * d, 'normal');
          }
        });
      }
      await client.send('Profiler.start');
      await page.keyboard.down('KeyW');
      await sleep(5000);
      await page.keyboard.up('KeyW');
      const { profile } = await client.send('Profiler.stop');
      const byId = new Map();
      for (const n of profile.nodes) byId.set(n.id, n);
      const acc = new Map();
      let total = 0;
      for (let i = 0; i < profile.samples.length; i++) {
        const dt = (profile.timeDeltas[i] || 0) / 1000;
        total += dt;
        const n = byId.get(profile.samples[i]);
        if (!n) continue;
        const cf = n.callFrame;
        const key = (cf.functionName || '(anonymous)') + ' @ ' + (cf.url || '').split('/').pop() + ':' + (cf.lineNumber + 1);
        acc.set(key, (acc.get(key) || 0) + dt);
      }
      const top = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 22)
        .map(([k, v]) => ({ fn: k, ms: +v.toFixed(1), pct: +(v / total * 100).toFixed(1) }));
      console.log(JSON.stringify({ profile_seconds: +(total / 1000).toFixed(1), top }, null, 2));
    }

    if (SCENE === 'feel') {
      // 手感验证：营地内禁止刷怪，先把车开到营地外，再沿直线铺丧尸碾过去
      await page.evaluate(() => {
        const g = window.__game, w = g.world, ex = w.excavator;
        ex.x += 40; ex.y += 12;
        window.__feel = { hits: 0, kills0: g.kills, x0: ex.x, y0: ex.y };
        const orig = g.addHitStop.bind(g);
        g.addHitStop = function (s) { window.__feel.hits++; return orig(s); };
        const ang = 0.7;
        const tx = ex.x + Math.cos(ang) * 7, ty = ex.y + Math.sin(ang) * 7;
        window.__spawned = 0;
        for (let i = 0; i < 26; i++) {
          const t = i / 25;
          for (const s of [-0.3, 0.3]) {
            const want = {
              x: ex.x + (tx - ex.x) * t + Math.cos(ang + Math.PI / 2) * s,
              y: ex.y + (ty - ex.y) * t + Math.sin(ang + Math.PI / 2) * s
            };
            const z = w.spawnZombieAt(want.x, want.y, 'normal');
            if (Math.hypot(z.x - want.x, z.y - want.y) < 0.6) window.__spawned++;
          }
        }
        ex.moveTarget = { x: tx, y: ty };
        ex.moveTimer = 12;
      });
      await resetProf();
      await sleep(4000);
      const feel = await page.evaluate(() => ({
        triggers: window.__feel.hits,
        kills: window.__game.kills - window.__feel.kills0,
        spawnedInPlace: window.__spawned,
        moved: +Math.hypot(window.__game.world.excavator.x - window.__feel.x0,
          window.__game.world.excavator.y - window.__feel.y0).toFixed(2),
        zombiesLeft: window.__game.world.zombies.length,
        updates: window.__prof.upd.length,
        frames: window.__prof.frameMs.length
      }));
      out.push({ scene: 'feel_crush', ...feel, ...(await collect('feel_crush')) });
    }

    if (SCENE === 'all' || SCENE === 'idle') {
      await resetProf();
      await sleep(5000);
      out.push(await collect('idle_camp'));
    }

    if (SCENE === 'all' || SCENE === 'drive') {
      await resetProf();
      await page.keyboard.down('KeyW');
      await sleep(4000);
      await page.keyboard.up('KeyW');
      out.push(await collect('drive'));
      await sleep(300);
    }

    if (SCENE === 'all' || SCENE === 'horde') {
      await page.evaluate(() => {
        const g = window.__game, w = g.world, ex = w.excavator;
        for (let i = 0; i < 80; i++) {
          const a = (i / 80) * Math.PI * 2;
          const d = 6 + (i % 5) * 2;
          w.spawnZombieAt(ex.x + Math.cos(a) * d, ex.y + Math.sin(a) * d, 'normal');
        }
      });
      await resetProf();
      await page.keyboard.down('KeyW');
      await sleep(5000);
      await page.keyboard.up('KeyW');
      out.push(await collect('horde80'));
    }
  } catch (e) {
    out.push({ error: String(e && e.stack || e) });
  } finally {
    await browser.close();
  }

  console.log(JSON.stringify({ url: URL, headless: HEADLESS, viewport: VW + 'x' + VH, results: out, errors: errors.slice(0, 10) }, null, 2));
})();
