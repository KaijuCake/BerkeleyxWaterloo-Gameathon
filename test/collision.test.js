import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { makeCampus } from '../src/campus.js';
import { footprintBlocks, moveOnGround, PLAYER_RADIUS } from '../src/collision.js';

const rectangle = (west, north, east, south) =>
  [[west, north], [east, north], [east, south], [west, south]];
const building = {
  bounds: [10, 10, 20, 20],
  rings: [rectangle(10, 10, 20, 20), rectangle(13, 13, 17, 17)],
  floor: 1,
  roof: 12,
};

test('player radius catches outside corners and preserves the courtyard', () => {
  assert.equal(footprintBlocks(building, 9.7, 9.7, PLAYER_RADIUS), true);
  assert.equal(footprintBlocks(building, 9.5, 9.5, PLAYER_RADIUS), false);
  assert.equal(footprintBlocks(building, 15, 15, PLAYER_RADIUS), false);
  assert.equal(footprintBlocks(building, 13.3, 15, PLAYER_RADIUS), true);
  assert.equal(footprintBlocks(building, 10.5, 12, 0.25, 13), false);
});

test('a long movement stops at the wall, then slides and follows the ground', () => {
  const map = {
    bounds: [-10, -10, 30, 30],
    blocked: (x, z, radius) => footprintBlocks(building, x, z, radius),
    heightAt: (x, z) => (x + z) / 2,
  };
  const position = { x: 5, y: 0, z: 12 };
  moveOnGround(position, 20, 0, map);
  assert(position.x > 9 && position.x <= 10 - PLAYER_RADIUS);
  moveOnGround(position, 2, 4, map);
  assert(position.x <= 10 - PLAYER_RADIUS);
  assert(Math.abs(position.z - 16) < 0.001);
  assert.equal(position.y, map.heightAt(position.x, position.z));
  moveOnGround(position, -70, 0, map);
  assert(position.x >= -10 + PLAYER_RADIUS);
  assert(position.x < -9);
});

test('the real Campanile block stops the player at its footprint', () => {
  const data = JSON.parse(readFileSync(new URL('../public/campus.json', import.meta.url)));
  const map = makeCampus(data, { masonry: {}, bark: null, leaves: null }, true, null, {});
  const tower = map.buildings.find((item) => /sather tower|campanile/i.test(item.name ?? ''));
  assert(tower);
  const position = { x: tower.bounds[0] - 2, y: 0, z: tower.z };
  assert.equal(map.blocked(position.x, position.z, PLAYER_RADIUS), false);
  moveOnGround(position, tower.bounds[2] - position.x + 4, 0, map);
  assert(position.x < tower.x);
  assert.equal(map.blocked(position.x, position.z, PLAYER_RADIUS), false);
  assert(map.blocked(position.x + PLAYER_RADIUS, position.z, PLAYER_RADIUS));
});
