import test from 'node:test';
import assert from 'node:assert/strict';
import { Rival, audibleStep, canSee } from '../src/rival.js';
import { makeWalkingDirections } from '../src/walking-directions.js';

const floor = { grid: 0.8, height: () => 0, open: () => true, clearSight: () => true };
const origin = { x: 0, z: 0 };
function spawn() {
  const rival = new Rival();
  rival.reset(origin, [{ x: 0, z: 15 }, origin]);
  return rival;
}
function simulate(rival, seconds, player = null, sneak = false, world = floor) {
  for (let i = 0; i < Math.round(seconds * 40); i++) rival.tick(0.025, player, sneak, world);
}

test('a crouched player is silent even on landing, and sprinting carries beyond walking range', () => {
  for (const intensity of [0.18, 0.72, 1]) assert.equal(audibleStep('sneak', intensity, 0, true), false);
  assert.equal(audibleStep('walk', 0.48, 17, true), false);
  assert.equal(audibleStep('sprint', 0.92, 17, true), true);
  assert.equal(audibleStep('sprint', 0.92, 17, false), false);
});

test('vision respects facing, cover, sneak range and time to notice', () => {
  const walker = spawn(), sneaker = spawn();
  assert.equal(canSee(walker, { x: 0, z: -4 }, false, floor), false);
  assert.equal(canSee(walker, { x: 0, z: 4 }, false, { ...floor, clearSight: () => false }), false);
  assert.equal(canSee(walker, { x: 0, z: 16 }, false, floor), true);
  assert.equal(canSee(walker, { x: 0, z: 16 }, true, floor), false);
  const front = { x: 0, z: 8 };
  simulate(walker, 0.5, front);
  simulate(sneaker, 0.5, front, true);
  assert.ok(walker.spotted);
  assert.equal(sneaker.spotted, false);
  simulate(sneaker, 1.25, front, true);
  assert.ok(sneaker.spotted);
});

test('the rival investigates a heard point, searches, then resumes patrol without seeing through cover', () => {
  const rival = spawn();
  const point = { x: 4, z: 3, mode: 'walk', intensity: 0.48 };
  assert.ok(rival.hear(point, floor));
  const hidden = { ...floor, clearSight: () => false };
  const player = { x: 0, z: -9 };
  simulate(rival, 3, player, true, hidden);
  assert.equal(rival.state, 'search');
  assert.ok(Math.hypot(rival.x - point.x, rival.z - point.z) < 0.35);
  assert.equal(rival.clue.source, 'sound');
  simulate(rival, 12, player, true, hidden);
  assert.equal(rival.clue, null);
  assert.equal(rival.state, 'patrol');
});

test('navigation rounds a wall to reach the last sighting without crossing the obstacle', () => {
  const rival = spawn();
  const open = (x, z) => !(Math.abs(x) < 2 && z > 2 && z < 3);
  const world = { ...floor, open };
  rival.remember({ x: 0, z: 5 }, 'sight');
  for (let i = 0; i < 185; i++) {
    rival.tick(0.025, null, false, world);
    assert.ok(open(rival.x, rival.z));
  }
  assert.ok(Math.hypot(rival.x, rival.z - 5) < 0.4);
});

test('the rival follows a reported cache around a building and searches the cache after the player leaves', () => {
  const rival = spawn(), chest = { x: 64, z: 0 };
  const blocked = (x, z) => x > 8 && x < 48 && Math.abs(z) < 22;
  const paths = [['footway', [[0, 0], [4, 27], [54, 27], [64, 0]]]];
  const world = { ...floor, open: (x, z) => !blocked(x, z), clearSight: () => false,
    waypoint: makeWalkingDirections(paths, blocked) };
  assert.ok(rival.report(chest, 'cache'));
  let searched = false;
  const hiddenPlayer = { x: -14, z: -12 };
  for (let i = 0; i < 40 * 50; i++) {
    rival.tick(0.025, hiddenPlayer, true, world);
    assert.equal(blocked(rival.x, rival.z), false);
    if (rival.state === 'search') { searched = true; break; }
  }
  assert.ok(searched);
  assert.ok(Math.hypot(rival.x - chest.x, rival.z - chest.z) < 0.35);
  assert.equal(rival.spotted, false);
});

test('a remote report cannot divert direct sight or a locally heard footstep', () => {
  const rival = spawn();
  simulate(rival, 0.5, { x: 0, z: 8 });
  assert.equal(rival.report({ x: 60, z: 42 }, 'radio'), false);
  assert.equal(rival.clue.source, 'sight');
  simulate(rival, 0.1);
  assert.ok(rival.hear({ x: 1, z: 8, intensity: 0.8, mode: 'sprint' }, floor));
  assert.equal(rival.report({ x: 60, z: 42 }, 'cache'), false);
  assert.equal(rival.clue.source, 'sound');
});

test('an unreachable patrol stop does not strand the rival', () => {
  const rival = new Rival();
  rival.reset(origin, [{ x: 0, z: 8 }, { x: 0, z: -20 }]);
  simulate(rival, 8, null, false, { ...floor, open: (x, z) => z < 1 });
  assert.equal(rival.patrolIndex, 1);
  assert.ok(rival.z < -5);
});

test('the rival gains on a walking player indoors and outdoors but loses ground to a fresh sprint', () => {
  for (const [indoors, walk, sprint] of [[false, 5.1, 8.2], [true, 3.8, 5.8]]) {
    const rival = spawn();
    const world = { ...floor, indoors };
    const player = { x: 0, z: 7 };
    simulate(rival, 0.45, player, false, world);
    assert.ok(rival.spotted);
    const distance = () => player.z - rival.z;
    const flee = (speed, seconds) => {
      for (let i = 0; i < seconds * 40; i++) {
        player.z += speed / 40;
        rival.tick(0.025, player, false, world);
      }
    };

    const initialGap = distance();
    flee(sprint, 1);
    assert.ok(distance() > initialGap);
    flee(walk, 7);
    assert.ok(distance() < 1.6);
  }
});
test('contact leaves the player room to back out of an overlapping rival', () => {
  const rival = spawn();
  const player = { x: rival.x + 0.1, z: rival.z };
  assert.equal(rival.blocksPlayerStep(player, player.x + 0.05, player.z, 0.28), false);
  assert.equal(rival.blocksPlayerStep(player, player.x - 0.05, player.z, 0.28), true);
  const outside = { x: rival.x + 0.55, z: rival.z };
  assert.equal(rival.blocksPlayerStep(outside, rival.x + 0.49, rival.z, 0.28), true);
});
