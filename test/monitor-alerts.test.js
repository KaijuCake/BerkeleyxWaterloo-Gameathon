import assert from 'node:assert/strict';
import test from 'node:test';
import { ageMonitorClues, hearMonitorStep, monitorTagReport, witnessMonitorFall } from '../src/monitor-alerts.js';

const plaza = { clearSight: () => true, opaque: () => false, height: () => 0 };
const wall = { ...plaza, clearSight: () => false };
const guard = (x, z, yaw = 0) => ({
  name: 'Quill Owl', position: { x, z, y: 2 }, rotation: { y: yaw }, userData: { deployed: true },
});

test('a walk reaches the nearest monitor, a sprint carries farther, and sneaking alerts nobody', () => {
  const near = guard(6, 0), mid = guard(18, 0), far = guard(31, 0), stunned = guard(0, 0);
  stunned.userData.stun = 2;
  const monitors = [near, mid, far, stunned];
  const step = { x: 0, z: 0, mode: 'sneak', intensity: 1 };
  assert.equal(hearMonitorStep(monitors, step, plaza), false);
  step.mode = 'walk';
  assert.equal(hearMonitorStep(monitors, step, plaza), true);
  assert.deepEqual(monitors.map(m => Boolean(m.userData.investigation)), [true, false, false, false]);
  step.mode = 'sprint';
  hearMonitorStep(monitors, step, wall);
  assert.equal(mid.userData.investigation, undefined);
  hearMonitorStep(monitors, step, plaza);
  assert.deepEqual(monitors.map(m => Boolean(m.userData.investigation)), [true, true, false, false]);
  step.x = 50;
  assert.equal(mid.userData.investigation.x, 0);
  ageMonitorClues(mid.userData, 6.1);
  assert.equal(mid.userData.investigation, null);
});

test('a fall alerts witnesses in the cone and nearby listeners, using the downed guard as the clue', () => {
  const fallen = guard(0, 10), sees = guard(0, 0), hears = guard(0, 5, Math.PI);
  const facingAway = guard(0, 0, Math.PI), distant = guard(0, -20), inactive = guard(0, 8);
  inactive.userData.deployed = false;
  const monitors = [fallen, sees, hears, facingAway, distant, inactive];
  assert.equal(witnessMonitorFall(monitors, fallen, plaza), 2);
  assert.deepEqual(monitors.map(m => m.userData.investigation?.source), [undefined, 'fall', 'fall', undefined, undefined, undefined]);
  const muffled = guard(0, 8), blocked = guard(0, 5);
  assert.equal(witnessMonitorFall([muffled, blocked], fallen, wall), 1);
  fallen.position.z = 40;
  assert.equal(muffled.userData.investigation.z, 10);
  assert.equal(blocked.userData.investigation, undefined);
});

test('direct player evidence takes priority over a falling guard and a tag radios a frozen sighting', () => {
  const fallen = guard(0, 4), witness = guard(0, 0);
  assert.equal(monitorTagReport(witness), null);
  hearMonitorStep([witness], { x: 2, z: 0, mode: 'walk', intensity: 1 }, plaza);
  assert.equal(witnessMonitorFall([witness], fallen, plaza), 0);
  assert.equal(witness.userData.investigation.source, 'step');
  witness.userData.sighting = { x: 2, z: 1, remaining: 3.5 };
  witness.userData.sawPlayer = true;
  const radio = monitorTagReport(witness);
  witness.userData.sighting.x = 23;
  assert.deepEqual(radio, { x: 2, z: 1 });
  witness.userData.sawPlayer = false;
  assert.equal(monitorTagReport(witness), null);
  ageMonitorClues(witness.userData, 8);
  assert.equal(witness.userData.sighting, null);
  assert.equal(witnessMonitorFall([witness], fallen, plaza), 1);
});
