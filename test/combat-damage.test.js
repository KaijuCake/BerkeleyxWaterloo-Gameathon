import assert from 'node:assert/strict';
import test from 'node:test';
import { applyCombatDamage, COMBO_DAMAGE } from '../src/combat-damage.js';

test('the four-hit combo applies and reports 4, 5, 6, and 9 actual damage', () => {
  const enemy = { hp: 24 };
  const hits = COMBO_DAMAGE.map((damage) => {
    const dealt = applyCombatDamage(enemy, damage);
    return { dealt, remaining: enemy.hp };
  });

  assert.deepEqual(hits, [
    { dealt: 4, remaining: 20 },
    { dealt: 5, remaining: 15 },
    { dealt: 6, remaining: 9 },
    { dealt: 9, remaining: 0 },
  ]);
});

test('a finishing hit reports only the health actually removed', () => {
  const enemy = { hp: 2 };

  assert.equal(applyCombatDamage(enemy, COMBO_DAMAGE[3]), 2);
  assert.equal(enemy.hp, 0);
  assert.equal(applyCombatDamage(enemy, COMBO_DAMAGE[3]), 0);
});
