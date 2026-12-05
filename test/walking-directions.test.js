import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeCampus } from '../src/campus.js';
import { makeWalkingDirections } from '../src/walking-directions.js';
import { indoorDirections } from '../src/indoor-directions.js';

test('the archive bearing leads through a doorway before pointing at the shelf', () => {
  const room = { origin: { x: 80, z: 120 }, spec: { width: 16, depth: 16 }, at: () => 0,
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

test('a player following the Campanile marker reaches the checkpoint from the fight and the west approach', () => {
  const data = JSON.parse(readFileSync(new URL('../public/campus.json', import.meta.url)));
  const map = makeCampus(data, { masonry: {}, bark: null, leaves: null }, true, null, {});
  const blocked = (x, z) => map.blocked(x, z, 0.28) || map.borderBlocked(x, z, 0.28);
  const directions = makeWalkingDirections(data.paths, blocked);
  const checkpoint = { x: -22, z: -60 };
  for (const position of [{ x: -167, z: 70 }, { x: -195, z: -45 }]) {
    let walked = 0;
    while (Math.hypot(position.x - checkpoint.x, position.z - checkpoint.z) >= 5.2) {
      const waypoint = directions(position, checkpoint);
      const dx = waypoint.x - position.x, dz = waypoint.z - position.z;
      const scale = 0.3 / Math.hypot(dx, dz);
      const x = position.x + dx * scale, z = position.z + dz * scale;
      assert.equal(blocked(x, z), false, 'the marker must lead past walls and borders');
      assert.ok(map.heightAt(x, z) <= map.heightAt(position.x, position.z) + 0.42, 'step exceeds player climb height');
      Object.assign(position, { x, z });
      walked += 0.3;
      assert.ok(walked < 300, 'the route must make progress toward the checkpoint');
    }
  }
});
