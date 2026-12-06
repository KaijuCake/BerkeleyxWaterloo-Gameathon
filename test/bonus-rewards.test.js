import assert from 'node:assert/strict';
import test from 'node:test';
import { CampusRun, collectBonus } from '../src/run.js';

test('optional chests and loose tokens pay once across bell cycles without advancing the Return Key', () => {
  const run = new CampusRun();
  const pickup = { id: 'test-side-path-token', kind: 'token' };
  const chest = { id: 'test-bonus-chest', kind: 'field-case' };
  collectBonus(run, pickup);
  collectBonus(run, pickup);
  collectBonus(run, chest);
  assert.equal(run.wallet, 8);
  assert.equal(run.open.size, 0);
  assert.equal(run.keys.size, 0);
  assert.ok(run.buy('jacket'));
  run.reset();
  collectBonus(run, chest);
  collectBonus(run, pickup);
  assert.equal(run.wallet, 0);
  assert.ok(run.gear.has('jacket'));

  for (const id of ['club', 'archive', 'glade']) {
    run.keys.add(id);
    assert.ok(run.chest(id));
  }
  assert.equal(run.open.size, 3);
  assert.equal(run.takeReturn(chest.id), false);
  assert.ok(run.takeReturn('glade'));
  assert.ok(run.unlock());
  assert.ok(run.ride());
  assert.ok(run.ring());
  collectBonus(run, { id: 'test-bonus-after-ending', kind: 'token' });
  assert.equal(run.wallet, 45);

  const freshRun = new CampusRun();
  collectBonus(freshRun, pickup);
  assert.equal(freshRun.wallet, 2);
});
