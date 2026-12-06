import test from 'node:test';
import assert from 'node:assert/strict';
import { CampusRun } from '../src/run.js';

for (const first of ['club', 'archive', 'glade']) {
  for (const second of ['club', 'archive', 'glade'].filter((id) => id !== first)) {
    const third = ['club', 'archive', 'glade'].find((id) => id !== first && id !== second);
    test('Recover the final key in order ' + [first, second, third].join(', '), () => {
      const run = new CampusRun();
      assert.equal(run.ride(), false);
      assert.equal(run.unlock(), false);
      assert.equal(run.ring(), false);
      for (const id of [first, second, third]) {
        assert.equal(run.chest(id), false);
        run.keys.add(id);
        assert.ok(run.chest(id));
        assert.equal(run.chest(id), false);
      }
      run.reset();
      assert.equal(run.takeReturn(first), false);
      assert.ok(run.takeReturn(third));
      assert.ok(run.unlock());
      assert.equal(run.ring(), false);
      assert.ok(run.ride());
      run.reset();
      assert.equal(run.ring(), false);
      assert.ok(run.unlock());
      assert.ok(run.ride());
      assert.ok(run.ring());
      assert.equal(run.ring(), false);
      assert.equal(run.wallet, 45);
    });
  }
}
test('Partial rewards and equipment persist; tracking and deadlines reset', () => {
  const run = new CampusRun();
  for (const id of ['cup1', 'cup2', 'page1', 'page2']) run.pay(id, 2);
  assert.ok(run.buy('jacket'));
  run.cursed = true;
  run.timer = 0;
  run.reset();
  assert.equal(run.timer, 180);
  assert.equal(run.cursed, false);
  assert.equal(run.wallet, 0);
  assert.ok(run.gear.has('jacket'));
  assert.equal(run.pay('cup1', 2), 0);
  assert.equal(run.buy('jacket'), false);
  assert.equal(run.buy('paw'), false);
});

test('shop upgrades apply in order, spend once, and survive a bell reset', () => {
  const run = new CampusRun();
  const basic = run.swipe;
  run.pay('side-jobs', 28);
  assert.equal(run.buy('pennant'), false);
  assert.equal(run.buy('constructor'), false);
  assert.equal(run.wallet, 28);
  assert.ok(run.buy('paw'));
  assert.ok(run.swipe.rivalReach > basic.rivalReach);
  assert.equal(run.buy('paw'), false);
  assert.equal(run.wallet, 16);
  run.reset();
  assert.ok(run.buy('pennant'));
  assert.ok(run.swipe.sweep);
  assert.equal(run.wallet, 0);
  assert.equal(run.spent, 28);
  run.reset();
  assert.ok(run.swipe.sweep);
  assert.equal(run.pay('side-jobs', 28), 0);
});

test('equipped tutorial armor and the campus jacket protect the same health pool', () => {
  const run = new CampusRun();
  run.takeTag(0);
  assert.equal(run.hp, 2);
  run.takeTag(1);
  assert.equal(run.hp, 1.25);
  run.pay('errand', 8);
  run.buy('jacket');
  run.takeTag(2);
  assert.equal(run.hp, 1);
  run.takeTag(0);
  run.takeTag(0);
  assert.equal(run.hp, 0);
});

test('deadline bells sound once per threshold and rearm on the next loop', () => {
  const run = new CampusRun();
  const warnings = [];
  for (let i = 0; i < 720; i++) {
    const warning = run.advanceClock(0.25);
    if (warning) warnings.push(warning);
  }
  assert.deepEqual(warnings, [60, 30, 10]);
  assert.equal(run.timer, 0);
  run.reset();
  assert.equal(run.advanceClock(150), 30);
  assert.equal(run.advanceClock(45), null);
  assert.equal(run.timer, 0);
});

test('the Return Key is collected once and the clock stops on escape', () => {
  const run = new CampusRun();
  for (const key of ['archive', 'glade', 'club']) {
    run.keys.add(key);
    run.chest(key);
  }
  assert.ok(run.takeReturn('club'));
  assert.equal(run.takeReturn('club'), false);
  run.unlock();
  run.ride();
  run.ring();
  const time = run.timer;
  assert.equal(run.advanceClock(130), null);
  assert.equal(run.timer, time);
});
