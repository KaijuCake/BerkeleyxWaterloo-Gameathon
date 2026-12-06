import { ENEMIES, WEAPONS } from './combat.js';

const deadlineWarnings = [10, 30, 60];
const validSlot = (index) => Number.isInteger(index) && index >= 0 && index < 3;

export function collectBonus(run, station, sound, say) {
  const isChest = station.kind === 'field-case';
  const earned = run.pay(station.id, isChest ? 6 : 2);
  if (earned) {
    if (isChest) sound?.chest();
    else sound?.cue('key-gain');
    say?.(station.label + ' · +' + earned + ' tokens');
  }
  return earned;
}

export const equipment = {
  jacket: { label: 'Padded jacket', cost: 8, detail: 'Take half damage when tagged.' },
  paw: { label: 'Foam rally paw', cost: 12, detail: 'Reach farther with V and stun a pursuer for 4 seconds.' },
  pennant: { label: 'Echo pennant', cost: 16, needs: 'paw',
    detail: 'Upgrade the rally paw. V stuns every nearby pursuer for 5 seconds.' },
};

const swipes = {
  basic: { label: 'Paw swipe', pose: 1, rivalReach: 2.4, monitorReach: 7, rivalStun: 2.6, monitorStun: 3, cooldown: 0.55 },
  paw: { label: 'Foam rally paw', pose: 2, rivalReach: 4.5, monitorReach: 11, rivalStun: 4, monitorStun: 4, cooldown: 0.55 },
  pennant: { label: 'Echo pennant', pose: 4, rivalReach: 6, monitorReach: 12, rivalStun: 5, monitorStun: 5, cooldown: 0.86, sweep: true },
};

// A run spans multiple three-minute loops. Only temporary hazards and movement reset.
export class CampusRun {
  constructor(maxHealth = 3) {
    this.maxHealth = maxHealth;
    this.keys = new Set();
    this.open = new Set();
    this.paid = new Set();
    this.gear = new Set();
    this.slots = ['ruler', 'textbook', 'bottle'];
    this.activeSlot = 0;
    this.wallet = 0;
    this.spent = 0;
    this.loop = 0;
    this.trail = [];
    this.portals = new Set();
    this.finalKey = false;
    this.won = false;
    this.reset();
  }
  reset() {
    if (this.won) return;
    this.prediction = this.trail.at(-1);
    this.trail = [];
    this.loop++;
    this.timer = 180;
    this.hp = this.maxHealth;
    this.cursed = false;
    this.tower = 'locked';
    this.cups = null;
    this.earbud = false;
  }
  advanceClock(elapsed) {
    if (this.won) return null;
    const before = this.timer;
    this.timer = Math.max(0, before - elapsed);
    if (this.timer === 0) return null;
    return deadlineWarnings.find(seconds => before > seconds && this.timer <= seconds) ?? null;
  }
  takeHit(enemyId) {
    if (this.won || this.hp === 0 || typeof enemyId !== 'string' || !Object.hasOwn(ENEMIES, enemyId)) return 0;
    const base = ENEMIES[enemyId].damage;
    const damage = Math.min(this.hp, this.gear.has('jacket') ? Math.ceil(base / 2) : base);
    this.hp -= damage;
    return damage;
  }
  equip(index, weapon) {
    if (this.won || !validSlot(index)) return false;
    if (weapon !== null) {
      if (typeof weapon !== 'string' || !Object.hasOwn(WEAPONS, weapon)) return false;
      const previous = this.slots.indexOf(weapon);
      if (previous !== -1 && previous !== index) return false;
    }
    this.slots[index] = weapon;
    if (!this.slots[this.activeSlot]) this.activeSlot = this.slots.findIndex((item) => item !== null);
    return true;
  }
  selectSlot(index) {
    if (this.won || !validSlot(index) || !this.slots[index]) return false;
    this.activeSlot = index;
    return true;
  }
  pay(id, amount) {
    if (this.won || this.paid.has(id)) return 0;
    this.paid.add(id);
    this.wallet += amount;
    return amount;
  }
  chest(id) {
    if (this.won || this.open.has(id) || !this.keys.delete(id)) return false;
    this.open.add(id);
    this.pay('chest-' + id, 15);
    if (this.open.size === 3) this.lastChest = id;
    return true;
  }
  takeReturn(id) {
    if (this.lastChest !== id || !id || this.finalKey || this.won) return false;
    this.finalKey = true;
    return true;
  }
  unlock() {
    if (!this.finalKey || this.won) return false;
    if (this.tower === 'locked') this.tower = 'lobby';
    return true;
  }
  ride() {
    if (this.tower !== 'lobby' || this.won) return false;
    this.tower = 'summit';
    return true;
  }
  ring() {
    if (this.tower !== 'summit' || this.won) return false;
    this.won = true;
    return true;
  }
  buy(item) {
    if (!Object.hasOwn(equipment, item)) return false;
    const { cost, needs } = equipment[item];
    if (this.won || this.gear.has(item) || this.wallet < cost || (needs && !this.gear.has(needs))) return false;
    this.wallet -= cost;
    this.spent += cost;
    this.gear.add(item);
    return true;
  }
  get swipe() {
    return swipes[this.gear.has('pennant') ? 'pennant' : this.gear.has('paw') ? 'paw' : 'basic'];
  }
  takeTag(armor) {
    const damage = (this.gear.has('jacket') ? 0.5 : 1) - armor * 0.25;
    this.hp = Math.max(0, this.hp - Math.max(0.25, damage));
  }
}
