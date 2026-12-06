// Distances are in campus metres, phase lengths in seconds.
export const enemyAttacks = {
  'Campus rival': { reach: 1.4, windup: 0.55, strike: 0.16, recovery: 1.4 },
  'Quill Owl': { reach: 2.6, windup: 0.70, strike: 0.16, recovery: 1.0 },
  'Folio Warden': { reach: 2.15, windup: 0.9, strike: 0.22, recovery: 1.2 },
};

export class EnemyAttack {
  constructor(profile) {
    this.profile = profile;
    this.pose = { phase: 'idle', progress: 0 };
    this.elapsed = 0;
  }

  enter(phase) {
    this.pose.phase = phase;
    this.pose.progress = 0;
    delete this.pose.cancelledWindup;
    this.elapsed = 0;
  }

  interrupt() { this.enter('idle'); }

  tick(dt, { present, seesPlayer, distance, evading, protectedFromHits }) {
    if (!present) { this.interrupt(); return false; }
    if (dt <= 0) return false;
    const inReach = seesPlayer && distance <= this.profile.reach;
    if (this.pose.phase === 'idle') {
      if (inReach && !evading && !protectedFromHits) this.enter('windup');
      return false;
    }
    if (this.pose.phase === 'windup' && evading) {
      const cancelledWindup = this.pose.progress;
      this.enter('recovery');
      this.pose.cancelledWindup = cancelledWindup;
      return false;
    }

    this.elapsed += dt;
    let hit = false;
    while (this.elapsed >= this.profile[this.pose.phase]) {
      this.elapsed -= this.profile[this.pose.phase];
      if (this.pose.phase === 'windup') {
        // Contact is sampled once, precisely when the visible strike starts.
        hit = inReach && !evading && !protectedFromHits;
        this.pose.phase = 'strike';
      } else if (this.pose.phase === 'strike') {
        this.pose.phase = 'recovery';
      } else {
        this.interrupt();
        return hit;
      }
    }
    this.pose.progress = this.elapsed / this.profile[this.pose.phase];
    return hit;
  }
}
