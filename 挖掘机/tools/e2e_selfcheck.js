// 真实浏览器自检脚本（puppeteer-core）
// 用法：node tools/e2e_selfcheck.js [url]
// 依赖：puppeteer-core（可用环境变量 PPTR 指向安装目录）
const path = require('path');
const os = require('os');
const fs = require('fs');

function loadPptr() {
  const candidates = [
    process.env.PPTR,
    'puppeteer-core',
    path.join(os.tmpdir(), 'pptr', 'node_modules', 'puppeteer-core')
  ].filter(Boolean);
  for (const c of candidates) {
    try { return require(c); } catch (e) {}
  }
  throw new Error('未找到 puppeteer-core，请先安装或设置 PPTR 环境变量');
}

const puppeteer = loadPptr();
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = process.argv[2] || 'http://localhost:8123/';
const SHOT_DIR = process.env.SHOT_DIR || path.join(os.tmpdir(), 'exc_selfcheck');
// 视口可用 VW / VH 覆盖：手机档自检用 VW=390 VH=844
const VW = parseInt(process.env.VW || '720', 10);
const VH = parseInt(process.env.VH || '1440', 10);
if (!fs.existsSync(SHOT_DIR)) fs.mkdirSync(SHOT_DIR, { recursive: true });

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--mute-audio', '--hide-scrollbars'],
    defaultViewport: { width: VW, height: VH, deviceScaleFactor: VW < 500 ? 2 : 1 }
  });
  const page = await browser.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  const failedReq = [];
  page.on('console', (msg) => {
    const t = msg.type();
    if (t === 'error' || t === 'warning') consoleErrors.push(t + ': ' + msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err && err.stack || err)));
  page.on('requestfailed', (req) => failedReq.push(req.url() + ' -> ' + (req.failure() && req.failure().errorText)));

  const shots = [];
  async function shot(name) {
    const p = path.join(SHOT_DIR, name + '.png');
    await page.screenshot({ path: p });
    shots.push(p);
  }
  async function state() {
    return page.evaluate(() => {
      const g = window.__game;
      if (!g) return null;
      return {
        screen: g.screen, state: g.state, day: g.world && g.world.shelter && g.world.shelter.day,
        ui: g.ui, clock: g.clock, nightStarted: g.nightStarted,
        wave: g.wave, hp: g.world.excavator && g.world.excavator.hp,
        fuel: g.world.excavator && g.world.excavator.fuel,
        pos: g.world.excavator && { x: +g.world.excavator.x.toFixed(2), y: +g.world.excavator.y.toFixed(2) },
        zombies: g.world.zombies && g.world.zombies.length,
        npcs: g.world.npcs && g.world.npcs.length,
        err: (document.getElementById('err') || {}).textContent || ''
      };
    });
  }
  async function hits() {
    return page.evaluate(() => (window.__game.loginHits || []).map(h => ({ id: h.id, x: h.x, y: h.y, w: h.w, h: h.h })));
  }
  // 设计坐标（720×1440）→ 浏览器 CSS 坐标（手机视口要按 viewScale 换算）
  async function tapXY(x, y) {
    const p = await page.evaluate((dx, dy) => {
      const r = window.__game && window.__game.renderer;
      if (!r) return { x: dx, y: dy };
      return {
        x: dx * (r.viewScale || 1) + (r.viewOffX || 0),
        y: dy * (r.viewScale || 1) + (r.viewOffY || 0)
      };
    }, x, y);
    await page.mouse.click(p.x, p.y);
    await sleep(260);
  }
  async function tapHit(id) {
    const list = await hits();
    const h = list.find(v => v.id === id);
    if (!h) throw new Error('找不到点击热区: ' + id + '（现有: ' + list.map(v => v.id).join(',') + '）');
    await tapXY(h.x + h.w / 2, h.y + h.h / 2);
  }

  const report = { steps: [], consoleErrors, pageErrors, failedReq, shots };
  function log(step, detail) {
    report.steps.push(Object.assign({ step }, detail || {}));
    console.log('[' + step + ']', JSON.stringify(detail || {}));
  }

  try {
    await page.goto(URL + (URL.indexOf('?') >= 0 ? '&' : '?') + 'newgame=1', { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction('window.__game && window.__game.screen', { timeout: 15000 });
    await sleep(600);
    log('启动', await state());
    await shot('01_login');

    // ---- 新建账号 ----
    await tapHit('newBtn');
    await shot('02_create');
    await page.keyboard.type('e2etest');
    await page.keyboard.press('Tab');
    await page.keyboard.type('abcd1234');
    await page.keyboard.press('Tab');
    await page.keyboard.type('abcd1234');
    // 桌面档使用物理键盘，不再弹出屏幕键盘；仅手机/触屏档需要点“完成”收键盘
    if ((await hits()).some(v => v.id === 'kb:done')) await tapHit('kb:done');
    await tapHit('createOk');
    await sleep(400);
    log('创建账号', await state());
    await shot('03_created');

    // ---- 登录 ----
    await tapHit('loginBtn');
    await page.waitForFunction('window.__game.screen === "start"', { timeout: 8000 }).catch(() => {});
    await sleep(500);
    log('登录后', await state());
    await shot('04_start');

    // ---- 进入游戏 ----
    await tapHit('startBtn');
    await page.waitForFunction('window.__game.screen === "game"', { timeout: 8000 }).catch(() => {});
    await sleep(1200);
    log('进入游戏', await state());
    await shot('05_game');

    // ---- 键盘移动 ----
    const before = await state();
    await page.keyboard.down('KeyD');
    await sleep(1200);
    await page.keyboard.up('KeyD');
    await sleep(300);
    const afterMove = await state();
    log('键盘移动', { before: before.pos, after: afterMove.pos });

    // ---- 基地面板 ----
    const base = await page.evaluate(() => window.__game.layout.baseChip);
    await tapXY(base.x + base.w / 2, base.y + base.h / 2);
    await sleep(400);
    log('打开基地', await state());
    await shot('06_shelter');
    // 基地面板打开时点「设置」所在区域：不应叠出看不见的设置面板
    const setChip0 = await page.evaluate(() => window.__game.layout.settingsChip);
    await tapXY(setChip0.x + setChip0.w / 2, setChip0.y + setChip0.h / 2);
    log('基地内点设置区', (await state()).ui);
    const closeR = await page.evaluate(() => window.__game.panelCloseRect);
    if (closeR) await tapXY(closeR.x + closeR.w / 2, closeR.y + closeR.h / 2);
    await sleep(300);
    log('关闭基地', await state());

    // ---- 设置面板 ----
    const set = await page.evaluate(() => window.__game.layout.settingsChip);
    await tapXY(set.x + set.w / 2, set.y + set.h / 2);
    await sleep(400);
    await shot('07_settings');
    const settingsOpen = await page.evaluate(() => !!window.__game.ui.showSettings);
    const sc = await page.evaluate(() => window.__game.settingsCloseRect);
    if (sc) await tapXY(sc.x + sc.w / 2, sc.y + sc.h / 2);
    await sleep(300);
    log('设置开关', { settingsOpen, after: (await state()).ui });

    // ---- 车库面板 ----
    const gg = await page.evaluate(() => window.__game.layout.garageChip);
    await tapXY(gg.x + gg.w / 2, gg.y + gg.h / 2);
    await sleep(400);
    await shot('08_garage');
    const garageOpen = await page.evaluate(() => !!window.__game.ui.showGarage);
    const gc = await page.evaluate(() => window.__game.garageCloseRect);
    if (gc) await tapXY(gc.x + gc.w / 2, gc.y + gc.h / 2);
    await sleep(300);
    log('车库开关', { garageOpen, after: (await state()).ui });

    // ---- 重开确认（打开后取消）----
    const rs = await page.evaluate(() => window.__game.layout.restartChip);
    await tapXY(rs.x + rs.w / 2, rs.y + rs.h / 2);
    await sleep(300);
    await shot('09_restart_confirm');
    const confirmOpen = await page.evaluate(() => !!window.__game.ui.confirmRestart);
    const cbtn = await page.evaluate(() => (window.__game.confirmButtons || []).map(b => b.id));
    if (cbtn.indexOf('no') >= 0) {
      const r = await page.evaluate(() => window.__game.confirmButtons.find(b => b.id === 'no'));
      await tapXY(r.x + r.w / 2, r.y + r.h / 2);
    }
    await sleep(250);
    log('重开确认', { confirmOpen, buttons: cbtn, after: (await state()).ui });

    // ---- 移动 + 挖掘 12 秒，观察战斗/采集/任务/粒子 ----
    const startState = await state();
    await page.keyboard.down('KeyA');
    await sleep(900);
    await page.keyboard.up('KeyA');
    for (let i = 0; i < 14; i++) {
      await page.keyboard.down('Space');
      await sleep(120);
      await page.keyboard.up('Space');
      await page.keyboard.press('KeyJ');
      await sleep(120);
    }
    await sleep(800);
    const endState = await state();
    log('采集战斗', { start: startState, end: endState });
    await shot('10_after_play');

    // ---- 切夜评估夜袭（把时钟推到夜里，跑 8 秒）----
    await page.evaluate(() => { const g = window.__game; g.clock = 0.7; });
    await sleep(8000);
    const nightState = await state();
    log('夜袭', nightState);
    await shot('11_night');

    // ---- 存档 / 重载 ----
    const saved = await page.evaluate(() => window.__game.saveGame());
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction('window.__game && window.__game.screen', { timeout: 15000 });
    await sleep(900);
    const reloadState = await state();
    log('重载存档', { saved, reloadState });
    await shot('12_reload');

    // ---- 手机尺寸适配 ----
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
    await sleep(1200);
    await shot('13_mobile');
    const mobile = await page.evaluate(() => {
      const c = document.querySelector('canvas');
      return { cssW: c && c.style.width, cssH: c && c.style.height, innerW: innerWidth, innerH: innerHeight };
    });
    log('手机尺寸', mobile);

    report.ok = pageErrors.length === 0 && consoleErrors.filter(e => e.startsWith('error')).length === 0;
    console.log('\n=== 自检结果 ===');
    console.log('pageErrors:', pageErrors.length, 'consoleErrors:', consoleErrors.length, 'failedReq:', failedReq.length);
    if (pageErrors.length) console.log(pageErrors.join('\n'));
    if (consoleErrors.length) console.log(consoleErrors.join('\n'));
    if (failedReq.length) console.log(failedReq.join('\n'));
    console.log('截图目录:', SHOT_DIR);
    fs.writeFileSync(path.join(SHOT_DIR, 'report.json'), JSON.stringify(report, null, 2));
  } catch (e) {
    console.error('E2E 失败:', e);
    report.fatal = String(e && e.stack || e);
    fs.writeFileSync(path.join(SHOT_DIR, 'report.json'), JSON.stringify(report, null, 2));
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
