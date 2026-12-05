import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWalkingDirections } from '../src/walking-directions.js';

test('route guidance follows an open mapped corner before pointing at an obstructed door', () => {
  const blocked = (x, z) => x >= 4 && x <= 12 && Math.abs(z) < 5;
  const directions = makeWalkingDirections([['walk', [[0, 0], [0, 9], [16, 9], [16, 0]]]], blocked);
  const door = { x: 16, z: 0 };
  const first = directions({ x: 0, z: 0 }, door);
  assert.ok(first.z >= 5);
  assert.ok(first.cost > 0);
  assert.deepEqual(directions({ x: 16, z: 9 }, door), door);
  const nextGoal = { x: 20, z: 9 };
  assert.deepEqual(directions({ x: 16, z: 9 }, nextGoal), nextGoal);
});
