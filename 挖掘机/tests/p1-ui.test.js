const assert = require('assert');
const { GameManager } = require('../js/game/gameManager.js');

const gm = Object.create(GameManager.prototype);
const ex = { x: 0, y: 0, fuel: 0, hp: 100, totalCarried: 1 };
const shelter = { hp: 100, day: 1, inventory: { fuel: 0 }, isPlayerInRange() { return true; } };
gm.world = { excavator: ex, shelter, fuelPoint: { x: 0, y: 0 }, fuelCall: {} };
gm.nearBuilding = { name: '商店', searched: false };
gm.searching = null;
let tips = [];
gm.drawBottomTip = text => tips.push(text);
let refuels = 0;
gm.refuelAtPump = () => refuels++;

for (const [distance, expected] of [[3.39, true], [3.4, false], [4, false]]) {
  ex.x = distance;
  tips = [];
  gm.drawContextTip();
  assert.strictEqual(tips.length, 1);
  assert.strictEqual(tips[0].includes('加油'), expected);
  assert.strictEqual(gm.isNearFuelPoint(), expected);
  if (expected) gm.handleInteract();
}
assert.strictEqual(refuels, 1);
ex.x = 4;
tips = [];
gm.drawContextTip();
assert(tips[0].includes('卸货'));
shelter.isPlayerInRange = () => false;
tips = [];
gm.drawContextTip();
assert(tips[0].includes('商店'));
gm.nearBuilding = null;
tips = [];
gm.drawContextTip();
assert(tips[0].includes('等待营地救援'));
assert(!tips[0].includes('正在派人'));
gm.world.fuelCall = null;
tips = [];
gm.drawContextTip();
assert(!tips[0].includes('等待营地救援'));
gm.nearBuilding = { name: '商店', searched: false };
gm.world.npcs = [{ x: ex.x + 2, y: ex.y, isAlive: true, isRecruited: false }];
tips = [];
gm.drawContextTip();
assert(tips[0].includes('招募'));
let recruited = 0;
shelter.recruitNPC = () => { recruited++; return true; };
gm.audio = { play() {} };
gm.toast = () => {};
gm.floatText = () => {};
gm.addQuestProgress = () => {};
gm.handleInteract();
assert.strictEqual(recruited, 1);
gm.world.npcs[0].x = ex.x + 2.2;
tips = [];
gm.drawContextTip();
assert(tips[0].includes('商店'));

const texts = [];
// 结算面板用到渐变 / 路径 / 文字测量，这里用 Proxy 提供最小可用的 2D 上下文
gm.ctx = new Proxy({}, {
  get(target, prop) {
    if (prop === 'fillText') return (text) => { texts.push(text); };
    if (prop === 'createRadialGradient') return () => ({ addColorStop() {} });
    if (prop === 'measureText') return () => ({ width: 12 });
    return () => {};
  },
  set() { return true; }
});
gm.renderer = { roundRect() {} };
gm.layout = { W: 720, H: 1000 };
gm.gameTime = 10;
gm.kills = 0;
shelter.hp = 0;
gm.drawGameOver();
assert(texts[0].includes('基地失守'));
texts.length = 0;
ex.hp = 0;
shelter.hp = 100;
gm.drawGameOver();
assert(texts[0].includes('挖掘机报废'));
console.log('P1 交互提示和结算测试通过');
