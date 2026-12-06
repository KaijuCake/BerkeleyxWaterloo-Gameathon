const gap = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
const heading = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const angleDifference = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
export const vision = { range: 23, halfAngle: Math.PI / 3.6, sneakRange: 11 };

export function audibleStep(mode, intensity, distance, clear) {
  if (mode === 'sneak' || intensity <= 0) return false;
  const radius = (mode === 'sprint' ? 30 : 13) * (0.4 + 0.6 * Math.min(1, intensity));
  return distance <= radius * (clear ? 1 : 0.48);
}

export function canSee(observer, player, sneak, world) {
  const distance = gap(observer, player);
  if (distance > (sneak ? vision.sneakRange : vision.range)) return false;
  if (distance > 0.05 && Math.abs(angleDifference(heading(observer, player), observer.yaw)) > vision.halfAngle) return false;
  return world.clearSight(observer, player);
}

function advance(a, b, length) {
  const factor = Math.min(1, length / Math.max(0.001, gap(a, b)));
  return { x: a.x + (b.x - a.x) * factor, z: a.z + (b.z - a.z) * factor };
}

function clearWalk(a, b, world) {
  const count = Math.max(1, Math.ceil(gap(a, b) / 0.35));
  let y = world.height(a.x, a.z);
  for (let i = 1; i <= count; i++) {
    const x = a.x + (b.x - a.x) * i / count;
    const z = a.z + (b.z - a.z) * i / count;
    const nextY = world.height(x, z);
    if (!world.open(x, z) || Math.abs(nextY - y) > 0.42) return false;
    y = nextY;
  }
  return true;
}

// Bounded local A* lets the rival round furniture, trunks, railings and building corners.
function route(start, goal, world) {
  const end = advance(start, goal, 20);
  if (clearWalk(start, end, world)) return [end];
  const stride = world.grid;
  const first = { ...start, ix: 0, iz: 0, cost: 0, rank: gap(start, end), parent: null };
  const frontier = [first];
  const best = new Map([['0,0', 0]]);
  let closest = first;
  const moves = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  for (let n = 0; n < 180 && frontier.length; n++) {
    let index = 0;
    for (let i = 1; i < frontier.length; i++) if (frontier[i].rank < frontier[index].rank) index = i;
    const cell = frontier.splice(index, 1)[0];
    if (cell.cost > best.get(cell.ix + ',' + cell.iz)) continue;
    const remaining = gap(cell, end);
    if (remaining < gap(closest, end)) closest = cell;
    if (remaining < stride * 1.5 && clearWalk(cell, end, world)) {
      closest = { ...end, parent: cell };
      break;
    }
    for (const [dx, dz] of moves) {
      const ix = cell.ix + dx;
      const iz = cell.iz + dz;
      const key = ix + ',' + iz;
      const cost = cell.cost + stride * Math.hypot(dx, dz);
      if (cost >= (best.get(key) ?? Infinity)) continue;
      const next = { x: start.x + ix * stride, z: start.z + iz * stride, ix, iz, cost, parent: cell };
      if (!clearWalk(cell, next, world)) continue;
      best.set(key, cost);
      next.rank = cost + gap(next, end) * 1.12;
      frontier.push(next);
    }
  }
  const path = [];
  for (let node = closest; node.parent; node = node.parent) path.push({ x: node.x, z: node.z });
  return path.reverse();
}

export class Rival {
  reset(spawn, patrol) {
    this.x = spawn.x;
    this.z = spawn.z;
    this.patrol = patrol;
    this.patrolIndex = 0;
    this.yaw = patrol.length && gap(spawn, patrol[0]) > 0.1 ? heading(spawn, patrol[0]) : 0;
    this.state = 'patrol';
    this.clue = null;
    this.memory = 0;
    this.exposure = 0;
    this.spotted = false;
    this.path = [];
    this.planIn = 0;
    this.stalled = 0;
    this.progressFrom = { x: spawn.x, z: spawn.z };
  }

  remember(point, source) {
    if (!this.clue || gap(point, this.clue) > 2 || source !== this.clue.source) {
      this.planIn = 0;
      this.stalled = 0;
    }
    this.clue = { x: point.x, z: point.z, source };
    this.memory = gap(this, point) / 3.7 + (source === 'sight' ? 8 : 6);
    this.state = source === 'sight' ? 'pursue' : 'investigate';
  }

  report(point, source) {
    if (!point || this.spotted || this.clue?.source === 'sound') return false;
    if (source === 'radio' && this.clue?.source === 'radio' && gap(point, this.clue) < 7) return false;
    this.remember(point, source);
    return true;
  }

  hear(step, world) {
    if (step.mode === 'sneak' || this.spotted || gap(this, step) > 30) return false;
    if (!audibleStep(step.mode, step.intensity, gap(this, step), world.clearSight(this, step))) return false;
    this.remember(step, 'sound');
    return true;
  }

  tick(dt, player, sneaking, world, holdPosition = false) {
    if (dt <= 0) return 0;
    const visible = player && canSee(this, player, sneaking, world);
    const noticeTime = sneaking ? 1.45 : 0.38;
    this.exposure = Math.max(0, Math.min(1, this.exposure + dt * (visible ? 1 / noticeTime : -1.7)));
    this.spotted = Boolean(visible && (this.exposure >= 1 || this.spotted));
    if (this.spotted) this.remember(player, 'sight');
    else if (this.clue) {
      this.memory -= dt;
      if (this.memory <= 0) {
        this.clue = null;
        this.path = [];
        this.planIn = 0;
        this.state = 'patrol';
      }
    }

    if (holdPosition) return 0;
    const goal = this.clue ?? this.patrol[this.patrolIndex];
    if (!goal) return 0;
    const remaining = gap(this, goal);
    if (remaining < (this.spotted ? 0.64 : 0.35)) {
      this.stalled = 0;
      this.path = [];
      this.planIn = 0;
      if (this.clue && !this.spotted) {
        this.state = 'search';
        this.yaw += dt * 1.45;
      } else if (!this.clue) {
        this.patrolIndex = (this.patrolIndex + 1) % this.patrol.length;
      }
      return 0;
    }
    // A blocked patrol stop must not pin the rival there for the rest of the loop.
    if (gap(this, this.progressFrom) >= 0.65) {
      this.progressFrom = { x: this.x, z: this.z };
      this.stalled = 0;
    } else if (!this.clue && (this.stalled += dt) >= 3) {
      this.patrolIndex = (this.patrolIndex + 1) % this.patrol.length;
      this.stalled = 0;
      this.path = [];
      this.planIn = 0;
      return 0;
    }
    const directChase = this.spotted && clearWalk(this, goal, world);
    this.planIn -= dt;
    if (directChase) {
      this.path.length = 0;
      this.planIn = 0;
    } else if (this.planIn <= 0 || (!this.path.length && this.planIn < 0.4)) {
      const waypoint = world.waypoint && !this.spotted && this.clue?.source !== 'sound' && remaining > 18
        ? world.waypoint(this, goal) : goal;
      this.path = route(this, waypoint, world);
      // A mapped detour can be considerably longer than the straight-line distance to a cache.
      if (this.clue?.source === 'cache' && Number.isFinite(waypoint.cost) && !this.clue.routed) {
        this.clue.routed = true;
        this.memory = Math.max(this.memory, (gap(this, waypoint) + waypoint.cost) / 3.7 + 6);
      }
      this.planIn = this.path.length ? 1.1 : 1.8;
    }
    const waypoint = directChase ? goal : this.path[0];
    if (!waypoint) {
      this.yaw += dt * 0.8;
      return 0;
    }
    const turn = angleDifference(heading(this, waypoint), this.yaw);
    this.yaw += Math.max(-4.6 * dt, Math.min(4.6 * dt, turn));
    const speed = this.spotted ? (world.indoors ? 5.15 : 7.25) : this.clue ? 3.7 : 2.5;
    const stride = dt * speed * Math.max(0, Math.cos(turn));
    const next = advance(this, waypoint, directChase ? Math.min(stride, remaining - 0.64) : stride);
    if (!clearWalk(this, next, world)) { this.path = []; return 0; }
    const moved = gap(this, next);
    this.x = next.x;
    this.z = next.z;
    if (gap(this, waypoint) < 0.09) this.path.shift();
    return moved;
  }

  blocksPlayerStep(player, x, z, radius) {
    const separation = Math.hypot(x - this.x, z - this.z);
    // If the two bodies already overlap, allow any step that separates them.
    return separation < radius + 0.24 && separation <= gap(this, player);
  }
}
