import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWalkingDirections } from '../src/walking-directions.js';
import { indoorDirections } from '../src/indoor-directions.js';

test('the archive bearing leads through a doorway before pointing at the shelf', () => {
  const room = { origin: { x: 80, z: 120 }, spec: { width: 16, depth: 16 },
    open: (x, z) => Math.abs(x) < 7.8 && Math.abs(z) < 7.8 && (Math.abs(z) > 0.3 || x > 2.4) };
  const bearing = indoorDirections(room);
  const start = { x: 75, z: 124 }, shelf = { x: 75, z: 116 };
  assert.ok(bearing(start, shelf).x > 80);
  assert.deepEqual(bearing({ x: 76, z: 116 }, shelf), shelf);
});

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
