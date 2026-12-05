import test from 'node:test';
import assert from 'node:assert/strict';
import { crossing, createLampCue } from '../src/lighting/cues.js';

test('the rift cools the skyline before the path and recovers its gate lights', () => {
  assert.deepEqual(crossing(0), { sky: 0, ground: 0, gate: 1 });
  assert.deepEqual(crossing(1), { sky: 1, ground: 1, gate: 1 });
  assert(crossing(0.24).sky > 0 && crossing(0.24).ground === 0);
  assert(crossing(0.65).gate < 0.5);
});

test('a lamp cuts and returns once per loop and pauses on its current frame', () => {
  const lamp = createLampCue();
  lamp.start();
  lamp.update(0.5);
  lamp.start();
  assert(lamp.update(0.3).short);
  const dark = lamp.update(0.3);
  assert.equal(dark.power, 0);
  assert.deepEqual(lamp.update(0), dark);
  assert(lamp.update(1.3).relay);
  assert.equal(lamp.update(2).power, 1);
  lamp.start();
  assert.equal(lamp.update(1).active, false);
  lamp.reset();
  lamp.start();
  assert(lamp.update(1).short);
});

test('reduced-motion dimming is gradual and keeps the same sound timing', () => {
  const a = createLampCue(),
    b = createLampCue();
  a.start();
  b.start();
  const sharp = a.update(0.83),
    soft = b.update(0.83, true);
  assert.equal(sharp.short, soft.short);
  assert.equal(sharp.power, 0);
  assert(soft.power > 0.7 && soft.power < 1);
});
