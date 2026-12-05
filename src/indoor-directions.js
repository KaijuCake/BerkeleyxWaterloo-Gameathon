const spacing = 0.8;
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function indoorDirections(room) {
  const { width, depth } = room.spec;
  const cols = Math.ceil(width / spacing), rows = Math.ceil(depth / spacing);
  const points = new Array(cols * rows);
  function clear(a, b) {
    const count = Math.ceil(gap(a, b) / 0.1);
    let height = room.at(a.x - room.origin.x, a.z - room.origin.z);
    for (let i = 1; i <= count; i++) {
      const x = a.x + (b.x - a.x) * i / count - room.origin.x;
      const z = a.z + (b.z - a.z) * i / count - room.origin.z;
      const nextHeight = room.at(x, z);
      if (!room.open(x, z) || Math.abs(nextHeight - height) > 0.42) return false;
      height = nextHeight;
    }
    return true;
  }
  let built = false, goal, next, cost, last, waypoint;
  function build() {
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
      const x = (col + 0.5) * spacing - width / 2, z = (row + 0.5) * spacing - depth / 2;
      if (room.open(x, z)) points[row * cols + col] = { x: x + room.origin.x, z: z + room.origin.z };
    }
    built = true;
  }
  function flood(target) {
    if (!built) build();
    next = new Int32Array(points.length).fill(-1);
    cost = new Float32Array(points.length).fill(Infinity);
    const queue = [];
    points.forEach((p, i) => {
      if (gap(p, target) <= 1.45 && clear(p, target)) {
        queue.push(i); cost[i] = gap(p, target);
      }
    });
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head];
      for (const j of [i + 1, i - 1, i + cols, i - cols]) {
        if (!points[j] || Number.isFinite(cost[j]) || gap(points[i], points[j]) > spacing + 0.01 || !clear(points[i], points[j])) continue;
        next[j] = i; cost[j] = cost[i] + spacing; queue.push(j);
      }
    }
  }
  return (position, target) => {
    if (!goal || gap(target, goal) > 0.05) {
      goal = { x: target.x, z: target.z }; last = null; next = null;
    }
    if (last && gap(last, position) < 0.4 && gap(position, waypoint) > 0.2) return waypoint;
    last = { x: position.x, z: position.z };
    waypoint = target;
    if (clear(position, target)) return target;
    if (!next) flood(target);
    let closest = -1, best = Infinity;
    points.forEach((p, i) => {
      const g = gap(position, p);
      if (g < best && g < 2.5 && Number.isFinite(cost[i]) && clear(position, p)) { best = g; closest = i; }
    });
    if (closest >= 0) {
      let n = closest;
      while (next[n] >= 0 && clear(position, points[next[n]])) n = next[n];
      waypoint = { ...points[n], cost: cost[n] };
    }
    return waypoint;
  };
}
