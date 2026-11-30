const assert = require('assert');
const { GameManager } = require('../js/game/gameManager.js');

const gm = Object.create(GameManager.prototype);
const messages = [];
Object.assign(gm, {
  gameTime: 0,
  guideStage: 0,
  guideReplay: null,
  toast(text) { messages.push(text); },
  audio: { unlock() {}, play() {}, muted: false, musicVolume: 0.5, engineVolume: 0.5, sfxVolume: 0.5 },
  ui: { showSettings: true },
  layout: { W: 800, H: 600 },
  renderer: { roundRect() {} },
  ctx: new Proxy({}, { get(target, key) { return target[key] || (() => {}); } })
});

for (const time of [7.1, 30.1, 45.1]) {
  gm.gameTime = time;
  gm.updateGuide();
}
assert.strictEqual(gm.guideStage, 3);
assert.match(messages[2], /尸潮/);
assert(45.1 < (0.66 - 0.24) * 180 - 20);

gm.drawSettings();
const button = gm.settingsGuideRect;
gm.onTap({ x: button.x + button.w / 2, y: button.y + button.h / 2 });
assert.strictEqual(gm.ui.showSettings, false);
assert.strictEqual(gm.guideStage, 3);
assert.strictEqual(messages.length, 4);
gm.gameTime += 3.9;
gm.updateGuide();
assert.strictEqual(messages.length, 4);
gm.gameTime += 0.1;
gm.updateGuide();
gm.gameTime += 4;
gm.updateGuide();
assert.deepStrictEqual(messages.slice(3), messages.slice(0, 3));
assert.strictEqual(gm.guideReplay, null);
assert.strictEqual(gm.guideStage, 3);
console.log('引导预警与重看测试通过');
