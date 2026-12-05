import test from 'node:test';
import assert from 'node:assert/strict';
import { SprintMeter } from '../src/sprint.js';

test('a full sprint lasts five seconds and cannot restart before 35 percent', () => {
  const sprint = new SprintMeter();
  sprint.update(4, true);
  assert.equal(sprint.value, 20);
  sprint.update(1, true);
  assert.equal(sprint.value, 0);
  assert.equal(sprint.exhausted, true);

  sprint.update(1.25, false);
  assert.equal(sprint.value, 0);
  sprint.update(3, false);
  assert.equal(sprint.value, 27);
  assert.equal(sprint.exhausted, true);
  sprint.update(1, false);
  assert.equal(sprint.value, 36);
  assert.equal(sprint.exhausted, false);
});

test('sneaking refills quicker and reset clears the recovery delay', () => {
  const sprint = new SprintMeter();
  sprint.update(2, true);
  sprint.update(2.25, false, true);
  assert.equal(sprint.value, 72);
  sprint.reset();
  assert.equal(sprint.value, 100);
  assert.equal(sprint.recoveryDelay, 0);
});
