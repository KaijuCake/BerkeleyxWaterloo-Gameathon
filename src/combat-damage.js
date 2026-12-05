export const COMBO_DAMAGE = Object.freeze([4, 5, 6, 9]);

export function applyCombatDamage(target, damage) {
  if (!target || !Number.isFinite(target.hp) || target.hp <= 0 || !Number.isFinite(damage) || damage <= 0) return 0;
  const damageDealt = Math.min(target.hp, damage);
  target.hp = Math.max(0, target.hp - damageDealt);
  return damageDealt;
}
