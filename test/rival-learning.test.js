import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { RouteMemory } from '../src/route-memory.js';
import { makeRivalTrap } from '../src/rival-trap.js';
import { validCandidates, selectPlan } from '../server/rival-plan.js';

test('death remembers recurring movement while waiting, resetting manually and standing at spawn do not train it', () => {
  const memory = new RouteMemory(), spawn = { x: 0, z: 0 };
  memory.sample(spawn, 'walk', spawn);
  memory.sample({ x: 35, z: 8 }, 'sprint', spawn);
  assert.equal(memory.finish(false).length, 0);
  for (let i = 0; i < 2; i++) {
    memory.sample({ x: 25, z: 0 }, 'sprint', spawn);
    memory.sample({ x: 25, z: 0 }, 'sprint', spawn);
    memory.sample({ x: 40, z: 0 }, 'sneak', spawn);
    memory.sample({ x: 25, z: 0 }, 'walk', spawn);
    memory.finish(true);
  }
  const [first] = memory.finish(false);
  assert.equal(first.loops, 2);
  assert.equal(first.passes, 4);
  assert.equal(first.sprint, 2);
});

test('a slowing trap can be jumped and triggers once on ground contact', () => {
  const trap = makeRivalTrap(new THREE.Scene(), { heightAt: () => 0 });
  const pos = { x: 0, z: 0 };
  trap.arm(pos);
  assert.equal(trap.tick(1.4, null, pos, 0.7), false);
  assert.equal(trap.tick(0.1, null, pos, 0), true);
  assert.ok(trap.slow > 2);
  assert.equal(trap.tick(0.1, null, pos, 0), false);
  trap.tick(3, null, pos, 0);
  assert.equal(trap.slow, 0);
});

test('planner sends only bounded summaries and accepts only a supplied prediction index', async () => {
  const row = { loops: 2, passes: 3, walk: 4, sprint: 2, sneak: 0, order: 1 };
  assert.equal(validCandidates([{ ...row, sprint: -1 }]), null);
  const candidates = validCandidates([{ ...row, point: { x: 10, z: 10 }, extra: 'discard' }, row]);
  assert.deepEqual(candidates[0], row);
  const fake = zone => async (_, opts) => {
    const query = JSON.parse(opts.body);
    assert.deepEqual(JSON.parse(query.input), candidates);
    assert.equal(query.store, false);
    return { ok: true, json: async () => ({ output: [{ content: [{ type: 'output_text', text: JSON.stringify({ zone }) }] }] }) };
  };
  assert.equal(await selectPlan(candidates, 'test-only', fake(1)), 1);
  assert.equal(await selectPlan(candidates, 'test-only', fake(9)), null);
});
