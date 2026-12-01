'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { MODELS } = require('../js/entities/excavatorModels.js');
const { GameState } = require('../js/engine/config.js');
const { ACTIONS } = require('../js/entities/excavatorRig.js');
const puppeteer = require(process.env.PPTR || path.join(os.tmpdir(), 'pptr', 'node_modules', 'puppeteer-core'));

const output = process.env.SHOT_DIR || path.join(os.tmpdir(), 'excavator-redesign');
const url = process.argv[2] || 'http://localhost:8123/';
const chrome = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const sweep = process.argv.includes('--sweep');

async function main() {
  fs.mkdirSync(output, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--no-sandbox', '--mute-audio'] });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.evaluateOnNewDocument(() => { window.requestAnimationFrame = () => 0; });
    await page.setViewport({ width: 1280, height: 900 });
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__game?.world?.excavator);
    const data = await page.evaluate(({ models, actions, sweep }) => {
      const game = window.__game, r = game.renderer, Vehicle = game.world.excavator.constructor;
      const saved = { ctx: r.ctx, width: r.width, height: r.height, camZoom: r.camZoom, camX: r.camX, camY: r.camY, darkK: r.darkK };
      const poses = [null, 'dig', 'attack'];
      const times = [];
      const sheets = {};
      const makeVehicle = (model, angle, pose) => {
        const ex = new Vehicle(0, 0);
        ex.setModel(model.id);
        ex.rotation = angle * Math.PI / 180;
        if (pose) ex.toolAction = { kind: pose, elapsed: actions[pose].duration * actions[pose].contact };
        return ex;
      };
      function drawSheet(key, rows, cols, entry, monochrome = false) {
        const cellW = 244, cellH = 192;
        const canvas = document.createElement('canvas');
        canvas.width = cols * cellW; canvas.height = rows * cellH;
        const ctx = canvas.getContext('2d');
        Object.assign(r, { ctx, width: cellW, height: cellH, camZoom: 0.51, camX: 0, camY: 0, darkK: 0 });
        for (let index = 0; index < rows * cols; index++) {
          const { model, angle, pose, label } = entry(index);
          const ex = makeVehicle(model, angle, pose);
          const left = index % cols * cellW, top = Math.floor(index / cols) * cellH;
          ctx.save();
          ctx.beginPath(); ctx.rect(left, top, cellW, cellH); ctx.clip();
          ctx.fillStyle = monochrome ? '#bbb9b4' : (index % 2 ? '#D3C2A4' : '#D9C9AD');
          ctx.fillRect(left, top, cellW, cellH);
          const anchor = r.localPoint(0, 0, ex.rotation, 0.56, 0, 0);
          ctx.translate(left + cellW / 2 - anchor.x, top + 125 - anchor.y);
          if (monochrome) ctx.filter = 'grayscale(1)';
          const start = performance.now();
          ex.render(r);
          times.push(performance.now() - start);
          ctx.restore();
          ctx.fillStyle = '#302B24'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
          ctx.fillText(label, left + cellW / 2, top + cellH - 10);
        }
        sheets[key] = canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
      }
      for (const pose of poses) drawSheet(pose || 'idle', 10, 8, index => {
        const model = models[Math.floor(index / 8)], angle = index % 8 * 45;
        return { model, angle, pose, label: `${model.serial} · ${angle}°` };
      });
      drawSheet('lineup', 2, 5, index => ({ model: models[index], angle: 0, pose: null, label: models[index].name }));
      drawSheet('silhouettes', 1, 3, index => {
        const model = models[[0, 1, 5][index]];
        return { model, angle: 315, pose: null, label: model.name };
      }, true);
      let sweepPoses = 0;
      if (sweep) {
        const canvas = document.createElement('canvas');
        canvas.width = 400; canvas.height = 400;
        Object.assign(r, { ctx: canvas.getContext('2d'), width: 400, height: 430, camZoom: 0.82 });
        const angles = Array.from({ length: 72 }, (_, index) => 5 * index);
        for (const axis of [45, 135, 225, 315]) angles.push(axis - 0.2, axis + 0.2);
        for (const model of models) for (const pose of poses) for (const angle of angles) {
          r.ctx.clearRect(0, 0, canvas.width, canvas.height);
          const ex = makeVehicle(model, angle, pose);
          ex.totalCarried = pose === 'dig' ? 40 : 0;
          ex.render(r);
          sweepPoses++;
        }
        const variants = [models[0], models[1], models[5], models[7], models[8]];
        const comparisons = [44, 45, 46, 134, 136, 224, 226, 270, 314, 316];
        drawSheet('rotation-seams', variants.length, comparisons.length, index => {
          const model = variants[Math.floor(index / comparisons.length)];
          const angle = comparisons[index % comparisons.length];
          return { model, angle, pose: null, label: `${model.serial} · ${angle}°` };
        });
      }
      Object.assign(r, saved);
      times.sort((left, right) => left - right);
      return { sheets, testedPoses: models.length * poses.length * 8, sweepPoses,
        renderSamples: times.length, renderP95Ms: times[Math.floor(times.length * 0.95)] };
    }, { models: MODELS.map(({ id, name, serial }) => ({ id, name, serial })), actions: ACTIONS, sweep });
    for (const [key, encoded] of Object.entries(data.sheets)) {
      fs.writeFileSync(path.join(output, key + '.jpg'), Buffer.from(encoded, 'base64'));
    }
    delete data.sheets;
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.__game?.world?.excavator);
    await page.waitForFunction(() => !document.getElementById('boot') || document.getElementById('boot').classList.contains('hide'));
    const mobile = await page.evaluate(({ state, modelIds }) => {
      const game = window.__game;
      game.screen = 'game'; game.state = state;
      game.clock = 0.27; game.renderer.setClock(game.clock);
      game.render();
      return { thumbnails: modelIds.filter(id => game.modelThumb(id, 90)).length };
    }, { state: GameState.PLAYING, modelIds: MODELS.map(model => model.id) });
    await page.screenshot({ path: path.join(output, 'mobile-day.png') });
    await page.evaluate(() => {
      const game = window.__game;
      game.clock = 0.78; game.nightStarted = true; game.renderer.setClock(game.clock);
      game.world.excavator.setModel('stealth');
      game.render();
    });
    await page.screenshot({ path: path.join(output, 'mobile-night.png') });
    await page.evaluate(() => { window.__game.ui.showModelPanel = true; window.__game.render(); });
    await page.screenshot({ path: path.join(output, 'mobile-garage.png') });
    const selection = await page.evaluate(() => {
      const game = window.__game, ex = game.world.excavator;
      const tap = id => {
        const button = game.modelPanelButtons.find(item => item.id === id);
        if (!button) throw Error('Missing garage button ' + id);
        game.onTap({ x: button.x + button.w / 2, y: button.y + button.h / 2 });
      };
      const previewAngle = game.modelPreviewAngle, stats = [ex.maxHp, ex.maxFuel, ex.attackDamage, ex.speed];
      tap('__rotR');
      tap('model_forest');
      return { selected: ex.modelId, rotated: game.modelPreviewAngle !== previewAngle,
        sameStats: [ex.maxHp, ex.maxFuel, ex.attackDamage, ex.speed].every((value, index) => value === stats[index]) };
    });
    const preview = sweep ? await page.evaluate(ids => {
      const game = window.__game, Vehicle = game.world.excavator.constructor;
      const render = Vehicle.prototype.render;
      const frames = [];
      Vehicle.prototype.render = function (renderer) {
        const { e, f } = renderer.ctx.getTransform();
        frames.push([renderer.camZoom, e, f]);
        return render.call(this, renderer);
      };
      try {
        for (const id of ids) {
          const start = frames.length;
          for (let angle = 0; angle < 360; angle += 5) {
            game.drawModelPreview(game.modelPreviewRect, id, angle * Math.PI / 180);
          }
          const first = frames[start];
          if (frames.length !== start + 72 || !first.every(Number.isFinite) || first[0] <= 0 ||
              frames.slice(start).some(frame => frame.some((value, index) => Math.abs(value - first[index]) > 1e-8))) {
            throw Error(`Preview scale or pivot changed during rotation: ${id}`);
          }
        }
        return { stablePreviewFrames: frames.length };
      } finally {
        Vehicle.prototype.render = render;
      }
    }, MODELS.map(model => model.id)) : {};
    console.log(JSON.stringify({ output, ...data, ...mobile, ...selection, ...preview, errors }, null, 2));
    if (errors.length || mobile.thumbnails !== MODELS.length || selection.selected !== 'forest' || !selection.rotated || !selection.sameStats) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
