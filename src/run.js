// A run spans multiple three-minute loops. Only temporary hazards and movement reset.
export class CampusRun {
  constructor() {
    this.keys = new Set();
    this.open = new Set();
    this.paid = new Set();
    this.gear = new Set();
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
    this.hp = 3;
    this.cursed = false;
    this.tower = 'locked';
    this.cups = null;
    this.earbud = false;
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
    if (this.lastChest !== id || !id || this.won) return false;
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
    const cost = { jacket: 8, paw: 12 }[item];
    if (!cost || this.won || this.gear.has(item) || this.wallet < cost) return false;
    this.wallet -= cost;
    this.spent += cost;
    this.gear.add(item);
    return true;
  }
}
