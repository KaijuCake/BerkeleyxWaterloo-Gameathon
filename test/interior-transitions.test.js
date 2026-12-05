import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Scene } from 'three';
import { makeCampus } from '../src/campus.js';
import { indoorDirections } from '../src/indoor-directions.js';
import { INTERIOR_PLANS } from '../src/interior-plans.js';
import { configureInteriors } from '../src/interiors.js';

test('exterior doors, floor changes and skybridges land on the correct walkable floor', (t) => {
  // Only texture painting needs a canvas. The room meshes and collision checks are real.
  const context = {
    fillRect() {}, fillText() {}, putImageData() {},
    createRadialGradient: () => ({ addColorStop() {} }),
    createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
  };
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  t.after(() => { delete globalThis.document; });
  const art = { indoor: { wood: null, tile: null }, masonry: {}, bark: null, leaves: null };
  const data = JSON.parse(readFileSync(new URL('../public/campus.json', import.meta.url)));
  const map = makeCampus(data, art, true, null, {});
  const interiors = configureInteriors(map, new Scene(), null, art, 0.28);

  for (const plan of INTERIOR_PLANS) {
    const doors = interiors.entries.filter(entry => entry.plan === plan);
    assert.equal(doors.length, plan.entries.length, plan.name);
    for (const door of doors) {
      const { x, z } = door.outside;
      assert.equal(interiors.nearest(x, z), door);
      assert.ok(!map.blocked(x, z, 0.28) && !map.borderBlocked(x, z, 0.28));
      const room = interiors.enter(door);
      assert.equal(room.entry, door);
      assert.ok(room.hasExit && room.open(room.arrival.x, room.arrival.z));
      interiors.leave();
      assert.equal(map.group.visible, true);
    }
    for (const level of plan.levels.keys()) {
      const source = interiors.enter(doors[0], level);
      for (const link of source.links) {
        assert.ok(source.open(link.x, link.z), plan.name + ' / ' + link.label);
        if (link.atrium || plan.name === 'Doe Library') {
          walkToStairs(source, link);
        }
        const targetDoor = link.building
          ? interiors.entries.find(entry => entry.plan.id === link.building)
          : source.entry;
        const room = interiors.enter(targetDoor, link.target, false);
        const back = room.links.find(item => item.target === level && (item.building ?? room.entry.plan.id) === plan.id);
        assert.ok(back, link.label);
        const { x, z } = room.arrival;
        assert.ok(room.open(x, z), link.label);
        assert.equal(room.at(x, z), 0, link.label);
        assert.ok(Math.hypot(x - (back.upperX ?? back.x), z - (back.stair ? back.start : back.z)) < 2, link.label);
        if (room.hasExit) assert.equal(room.entry.level, room.level);
        interiors.enter(source.entry, level, false);
      }
    }
  }
});

function walkToStairs(room, link) {
  const directions = indoorDirections(room);
  const position = { x: room.origin.x, z: room.origin.z + room.spec.depth / 2 - 2.1 };
  const goal = { x: room.origin.x + link.x, z: room.origin.z + link.z };
  let height = room.at(position.x - room.origin.x, position.z - room.origin.z);
  for (let i = 0; i < 1000; i++) {
    if (Math.hypot(goal.x - position.x, goal.z - position.z) < 1.3 && Math.abs(height - link.rise) < 0.52) return;
    const leg = directions(position, goal);
    const dx = leg.x - position.x, dz = leg.z - position.z;
    const dist = Math.hypot(dx, dz);
    assert.ok(dist > 0, 'stalled on the way to ' + link.label);
    const step = Math.min(1, 0.15 / dist);
    // The normal movement controller resolves each axis separately to slide along walls.
    for (const [axis, offset] of [['x', dx * step], ['z', dz * step]]) {
      const next = { ...position, [axis]: position[axis] + offset };
      const x = next.x - room.origin.x, z = next.z - room.origin.z;
      const nextHeight = room.at(x, z);
      if (room.open(x, z) && Math.abs(nextHeight - height) <= 0.42) {
        position[axis] = next[axis];
        height = nextHeight;
      }
    }
  }
  assert.fail('did not reach ' + link.label);
}
