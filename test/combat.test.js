import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_HEALTH } from '../src/combat.js';
import { CampusRun } from '../src/run.js';

test('successive hits cost health by enemy strength, stop at zero, and reset next loop', () => {
  const run = new CampusRun(MAX_HEALTH);
  assert.equal(run.hp, 100);
  assert.equal(run.takeHit('scout'), 10);
  assert.equal(run.takeHit('prefect'), 18);
  assert.equal(run.takeHit('hunter'), 28);
  assert.equal(run.hp, 44);
  assert.equal(run.takeHit('hunter'), 28);
  assert.equal(run.takeHit('hunter'), 16);
  assert.equal(run.takeHit('scout'), 0);
  assert.equal(run.hp, 0);
  run.reset();
  assert.equal(run.hp, 100);
});

test('the purchased jacket halves hits across loops', () => {
  const run = new CampusRun(MAX_HEALTH);
  run.pay('delivery', 8);
  assert.ok(run.buy('jacket'));
  assert.equal(run.takeHit('hunter'), 14);
  run.reset();
  assert.equal(run.takeHit('scout'), 5);
  assert.equal(run.takeHit('prefect'), 9);
  assert.equal(run.hp, 86);
});

test('three distinct weapon slots and the selected weapon persist across loops', () => {
  const run = new CampusRun(MAX_HEALTH);
  assert.ok(run.equip(2, 'backpack'));
  assert.ok(run.selectSlot(2));
  for (const slot of [-1, 3, '1', 1.5]) {
    assert.equal(run.equip(slot, 'bottle'), false);
    assert.equal(run.selectSlot(slot), false);
  }
  assert.equal(run.equip(0, 'backpack'), false);
  assert.equal(run.equip(0, 'unknown'), false);
  assert.equal(run.equip(0, 'toString'), false);
  run.reset();
  assert.deepEqual(run.slots, ['ruler', 'textbook', 'backpack']);
  assert.equal(run.activeSlot, 2);
  assert.ok(run.equip(2, null));
  assert.equal(run.activeSlot, 0);
  assert.equal(run.selectSlot(2), false);
  assert.ok(run.equip(0, null));
  assert.ok(run.equip(1, null));
  assert.equal(run.activeSlot, -1);
  assert.ok(run.equip(1, 'bottle'));
  assert.equal(run.activeSlot, 1);
});

test('unknown attackers and further actions after victory leave the run intact', () => {
  const run = new CampusRun(MAX_HEALTH);
  assert.equal(run.takeHit('toString'), 0);
  assert.equal(run.takeHit('unknown'), 0);
  run.tower = 'summit';
  assert.ok(run.ring());
  assert.equal(run.takeHit('hunter'), 0);
  assert.equal(run.equip(2, null), false);
  assert.equal(run.selectSlot(1), false);
  assert.equal(run.hp, 100);
  assert.deepEqual(run.slots, ['ruler', 'textbook', 'bottle']);
  assert.equal(run.activeSlot, 0);
});
