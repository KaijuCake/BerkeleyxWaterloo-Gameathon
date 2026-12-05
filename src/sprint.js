const DRAIN_PER_SECOND = 20;
const RECOVERY_DELAY = 1.25;
const RECOVER_PER_SECOND = 9;
const SNEAK_RECOVER_PER_SECOND = 12;
const RESTART_STAMINA = 35;

export class SprintMeter {
  value = 100;
  exhausted = false;
  recoveryDelay = 0;

  reset() {
    this.value = 100;
    this.exhausted = false;
    this.recoveryDelay = 0;
  }

  update(dt, sprinting, sneaking = false) {
    if (sprinting && !this.exhausted) {
      this.value = Math.max(0, this.value - DRAIN_PER_SECOND * dt);
      this.recoveryDelay = RECOVERY_DELAY;
      this.exhausted = this.value === 0;
      return;
    }

    const rest = Math.max(0, dt - this.recoveryDelay);
    this.recoveryDelay = Math.max(0, this.recoveryDelay - dt);
    const rate = sneaking ? SNEAK_RECOVER_PER_SECOND : RECOVER_PER_SECOND;
    this.value = Math.min(100, this.value + rest * rate);
    if (this.value >= RESTART_STAMINA) this.exhausted = false;
  }
}
