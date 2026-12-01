'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { IsometricRenderer } = require('../js/engine/renderer.js');
const { Excavator } = require('../js/entities/excavator.js');
const { drawExcavator } = require('../js/entities/excavatorArt.js');

function recordForest(degrees) {
  const events = [];
  let path = [];
  const point = (x, y) => path.push({ x, y });
  const noop = () => {};
  const gradient = () => ({ stops: [], addColorStop(offset, color) { this.stops.push([offset, color]); } });
  const ctx = {
    beginPath() { path = []; }, moveTo: point, lineTo: point, closePath: noop,
    save: noop, restore: noop, clip: noop, arc: noop, ellipse: noop,
    createLinearGradient: gradient, createRadialGradient: gradient,
    fill() { events.push({ fill: this.fillStyle }); },
    stroke() { events.push({ stroke: this.strokeStyle, path }); }
  };
  const renderer = Object.assign(Object.create(IsometricRenderer.prototype), {
    ctx, width: 320, height: 260, camZoom: 1, camX: 0, camY: 0, darkK: 0, time: 0,
    shade: color => color, obox: noop, cylinder: noop
  });
  const excavator = new Excavator(0, 0);
  const model = excavator.setModel('forest');
  excavator.rotation = degrees * Math.PI / 180;
  drawExcavator(renderer, excavator);
  return { events, renderer, excavator, model };
}

test('cab covers the boom only when on the near side of the camera', () => {
  for (const [angle, cabInFront] of [[44, true], [46, false], [224, false], [226, true], [270, true]]) {
    const { events, model } = recordForest(angle);
    const cab = events.findIndex(event => event.fill === model.palette.cab);
    const boom = events.findIndex(event => event.fill?.stops?.[0][1] === model.palette.bodyTop);
    assert.ok(boom >= 0 && cab >= 0, `missing draw pass at ${angle}°`);
    assert.equal(cab > boom, cabInFront, `incorrect cab/boom order at ${angle}°`);
  }
});

test('the far roll-cage post is masked by the cab, not painted through it', () => {
  for (const [angle, postInFront] of [[0, false], [180, true]]) {
    const { events, renderer, excavator, model } = recordForest(angle);
    const { cabU, cabV, cabW, cabD, cabZ1 } = model.geom;
    const postU = cabU - cabW / 2 - 0.03;
    const postV = cabV - cabD / 2 - 0.03;
    const ends = [0.74, cabZ1 + 0.24].map(z => renderer.localPoint(0, 0, excavator.rotation, postU, postV, z));
    const cab = events.findIndex(event => event.fill === model.palette.cab);
    const post = events.findIndex(event => event.stroke === '#AEB4B8' && event.path.length === 2 &&
      event.path.every((point, index) => Math.hypot(point.x - ends[index].x, point.y - ends[index].y) < 1e-8));
    assert.ok(post >= 0 && cab >= 0, `missing cab or post at ${angle}°`);
    assert.equal(post > cab, postInFront, `incorrect cab/post order at ${angle}°`);
  }
});
