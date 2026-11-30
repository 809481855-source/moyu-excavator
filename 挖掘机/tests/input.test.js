const assert = require('assert');
const { InputManager } = require('../js/engine/input.js');

function setup(platform) {
  const handlers = {};
  const canvas = { width: 720, height: 1440, addEventListener: (name, fn) => { handlers[name] = fn; } };
  if (platform === 'tt') {
    global.tt = {};
    for (const name of ['Start', 'Move', 'End', 'Cancel']) global.tt['onTouch' + name] = fn => { handlers['touch' + name.toLowerCase()] = fn; };
  } else delete global.tt;
  const input = new InputManager(canvas);
  const fire = (name, touches, changedTouches) => handlers[name]({ touches, changedTouches, preventDefault() {} });
  return { input, handlers, fire };
}

const touch = (identifier, x, y) => ({ identifier, clientX: x, clientY: y });

for (const platform of ['browser', 'tt']) {
  const { input, fire } = setup(platform);
  const taps = [];
  input.onTap(p => taps.push(p));
  const a = touch(1, 100, 100);
  fire('touchstart', [a], [a]);
  fire('touchend', [], [a]);
  assert.strictEqual(taps.length, 1, platform + ' 单击');
  assert.strictEqual(input.joystick.active, false);

  let presses = 0, releases = 0;
  input.registerActionButton('action', 300, 300, 100, 100, () => presses++, () => releases++);
  const b = touch(2, 320, 320);
  fire('touchstart', [a], [a]);
  fire('touchstart', [a, b], [b]);
  assert.strictEqual(presses, 1);
  fire('touchend', [b], [a]);
  assert.strictEqual(releases, 0, platform + ' 其他触点抬起不释放按钮');
  assert.strictEqual(input.pointer.down, true);
  fire('touchend', [], [b]);
  assert.strictEqual(releases, 1);
  assert.strictEqual(input.pointer.down, false);

  fire('touchstart', [a], [a]);
  fire('touchcancel', [], [a]);
  assert.strictEqual(taps.length, 2, platform + ' 取消不触发单击');
  assert.strictEqual(input.joystick.active, false);

  const c = touch(3, 330, 330);
  fire('touchstart', [b], [b]);
  fire('touchstart', [b, c], [c]);
  fire('touchend', [c], [b]);
  assert.strictEqual(releases, 1, platform + ' 同一按钮仍有触点');
  fire('touchend', [], [c]);
  assert.strictEqual(releases, 2);

  fire('touchstart', [a], [a]);
  fire('touchmove', [touch(1, 150, 100)], [touch(1, 150, 100)]);
  assert.strictEqual(input.joystick.active, true);
  assert.ok(input.joystick.dx > 0);
  fire('touchmove', [a], [a]);
  fire('touchend', [], [a]);
  assert.strictEqual(taps.length, 2, platform + ' 拖动后返回不触发单击');

  fire('touchstart', [a], [a]);
  fire('touchstart', [a, b], [b]);
  fire('touchcancel', [b], [a]);
  assert.strictEqual(input.pointer.down, true);
  assert.strictEqual(input.actionButtons.action.pressed, true);
  fire('touchcancel', [], [b]);
  assert.strictEqual(input.pointer.down, false);
}

delete global.tt;
const { input, handlers } = setup('browser');
let mouseTaps = 0;
input.onTap(() => mouseTaps++);
handlers.mousedown({ clientX: 50, clientY: 50 });
handlers.mouseup({ clientX: 50, clientY: 50 });
assert.strictEqual(mouseTaps, 1, '鼠标单击');
process.stdout.write('input tests passed\n');
