import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { createPlayer } from '../src/player.js';

test('both mascots keep the same grip pivot through four distinct attack poses', () => {
  const durations = [0.55, 0.55, 0.58, 1.2];
  const contacts = [0.17, 0.18, 0.20, 0.43];
  const player = createPlayer(false);
  for (const mascot of ['oski', 'king-warrior']) {
    player.select(mascot);
    const grip = player.weaponHand();
    const tip = () => grip.localToWorld(new Vector3(0, 1.4, 0));
    player.update(0, 0, 0);
    const ready = tip();
    const strikes = contacts.map((contact, i) => {
      player.playAttack(i + 1, durations[i], contact);
      player.update(0, 0, contact * 0.62);
      const windup = tip();
      player.update(0, 0, contact * 0.38);
      const impact = tip();
      assert.equal(player.swinging, true);
      assert.equal(grip, player.weaponHand());
      assert(windup.distanceTo(impact) > 1.1);
      player.update(0, 0, durations[i] - contact + 0.01);
      assert.equal(player.swinging, false);
      assert(ready.distanceTo(tip()) < 0.001);
      return impact;
    });
    assert(strikes[0].x < 0 && strikes[1].x > 0);
    assert(strikes[2].y > strikes[0].y && strikes[2].y > strikes[1].y);
    assert(strikes[3].z < strikes[0].z && strikes[3].y < strikes[2].y);
  }
});
