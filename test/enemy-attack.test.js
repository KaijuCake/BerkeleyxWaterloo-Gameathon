import assert from 'node:assert/strict';
import test from 'node:test';
import { EnemyAttack, enemyAttacks } from '../src/enemy-attack.js';
import { Rival } from '../src/rival.js';

const target = { present: true, seesPlayer: true, distance: 1, evading: false, protectedFromHits: false };

for (const [name, profile] of Object.entries(enemyAttacks)) {
  test(name + ' holds its windup, hits exactly on strike, then recovers before attacking again', () => {
    const attack = new EnemyAttack(profile);
    const pose = attack.pose;
    assert.equal(attack.tick(0.016, target), false);
    assert.deepEqual(pose, { phase: 'windup', progress: 0 });
    assert.equal(attack.tick(profile.windup / 2, target), false);
    assert.deepEqual(pose, { phase: 'windup', progress: 0.5 });
    assert.equal(attack.tick(profile.windup / 2, target), true);
    assert.deepEqual(pose, { phase: 'strike', progress: 0 });
    assert.equal(attack.tick(profile.strike, target), false);
    assert.deepEqual(pose, { phase: 'recovery', progress: 0 });
    assert.equal(attack.tick(profile.recovery, target), false);
    assert.deepEqual(pose, { phase: 'idle', progress: 0 });
  });
}

test('stepping outside reach or sight before impact prevents a hit for the entire swing', () => {
  const profile = enemyAttacks['Quill Owl'];
  for (const changed of [{ distance: profile.reach + 0.02 }, { seesPlayer: false }, { protectedFromHits: true }]) {
    const attack = new EnemyAttack(profile);
    attack.tick(0.016, { ...target, ...changed });
    assert.equal(attack.pose.phase, 'idle');
    attack.tick(0.016, target);
    assert.equal(attack.tick(profile.windup + 0.01, { ...target, ...changed }), false);
    assert.equal(attack.pose.phase, 'strike');
    assert.equal(attack.tick(0.02, target), false);
  }
});

test('a dodge during windup causes a miss even if invulnerability ends before the strike', () => {
  const profile = enemyAttacks['Folio Warden'];
  const attack = new EnemyAttack(profile);
  attack.tick(0.016, target);
  attack.tick(profile.windup / 2, target);
  assert.equal(attack.tick(0.1, { ...target, evading: true }), false);
  assert.equal(attack.pose.phase, 'recovery');
  assert.equal(attack.pose.cancelledWindup, 0.5);
  assert.equal(attack.tick(profile.windup, target), false);
  assert.equal(attack.pose.phase, 'recovery');
  attack.tick(profile.recovery, target);
  assert.equal(attack.pose.cancelledWindup, undefined);
});

test('stunning the attacker or leaving its floor clears a pending hit and requires a fresh windup', () => {
  const profile = enemyAttacks['Campus rival'];
  for (const exit of [false, true]) {
    const attack = new EnemyAttack(profile);
    attack.tick(0.016, target);
    attack.tick(profile.windup - 0.01, target);
    if (exit) assert.equal(attack.tick(0.03, { ...target, present: false }), false);
    else attack.interrupt();
    assert.equal(attack.pose.phase, 'idle');
    assert.equal(attack.tick(0.03, target), false);
    assert.equal(attack.pose.phase, 'windup');
  }
});

test('a winding-up rival holds its ground and can lose sight when the player moves behind it', () => {
  const rival = new Rival(), world = { height: () => 0, open: () => true, clearSight: () => true, grid: 1 };
  rival.reset({ x: 0, z: 0 }, [{ x: 0, z: 20 }]);
  for (let i = 0; i < 10; i++) rival.tick(0.05, { x: 0, z: 1 }, false, world, true);
  assert.equal(rival.spotted, true);
  assert.deepEqual([rival.x, rival.z, rival.yaw], [0, 0, 0]);
  rival.tick(0.05, { x: 0, z: -1 }, false, world, true);
  assert.equal(rival.spotted, false);
  assert.deepEqual([rival.x, rival.z, rival.yaw], [0, 0, 0]);
});
