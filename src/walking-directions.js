const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const binSize = 16;

// Route the objective arrow along the same mapped streets, footways and crossings the player sees.
export function makeWalkingDirections(paths, blocked, avoid = () => false) {
  const nodes = new Map(), bins = new Map();
  function nodeAt(x, z) {
    const key = Math.round(x * 10) + ',' + Math.round(z * 10);
    let node = nodes.get(key);
    if (!node) {
      node = { x, z, edges: [], cost: Infinity, next: null };
      nodes.set(key, node);
      const cell = Math.floor(x / binSize) + ',' + Math.floor(z / binSize);
      if (!bins.has(cell)) bins.set(cell, []);
      bins.get(cell).push(node);
    }
    return node;
  }
  const link = (a, b) => {
    const length = distance(a, b);
    if (length > 0 && !avoid(a.x, a.z) && !avoid(b.x, b.z) && !avoid((a.x + b.x) / 2, (a.z + b.z) / 2)) {
      a.edges.push([b, length]); b.edges.push([a, length]);
    }
  };
  for (const [kind, line] of paths) {
    if (kind === 'creek' || line.length < 2) continue;
    let previous = nodeAt(...line[0]);
    for (let i = 1; i < line.length; i++) {
      const [x, z] = line[i], [ax, az] = line[i - 1];
      const steps = Math.max(1, Math.ceil(Math.hypot(x - ax, z - az) / 7));
      for (let j = 1; j <= steps; j++) {
        const next = nodeAt(ax + (x - ax) * j / steps, az + (z - az) * j / steps);
        link(previous, next);
        previous = next;
      }
    }
  }
  function nearby(p, range) {
    const result = [];
    for (let i = Math.floor((p.x - range) / binSize); i <= Math.floor((p.x + range) / binSize); i++) {
      for (let j = Math.floor((p.z - range) / binSize); j <= Math.floor((p.z + range) / binSize); j++) {
        for (const node of bins.get(i + ',' + j) ?? []) if (distance(p, node) <= range) result.push(node);
      }
    }
    return result;
  }
  function clear(a, b) {
    const n = Math.ceil(distance(a, b) / 0.55);
    for (let i = 1; i <= n; i++) {
      const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n;
      if (blocked(x, z) || avoid(x, z)) return false;
    }
    return true;
  }
  let lastGoal, lastPosition, waypoint;
  function calculate(goal) {
    // Two-meter priority buckets retain the original edge lengths for cost comparisons.
    const buckets = new Map();
    let count = 0, lowest = 0;
    function queue(n, cost, next) {
      if (cost >= n.cost) return;
      n.cost = cost; n.next = next;
      const bucket = Math.floor(cost / 2);
      if (!buckets.has(bucket)) buckets.set(bucket, []);
      buckets.get(bucket).push(n);
      count++;
    }
    for (const n of nodes.values()) { n.cost = Infinity; n.next = null; }
    for (const n of nearby(goal, 25)) if (clear(n, goal)) queue(n, distance(n, goal), null);
    while (count) {
      const bucket = buckets.get(lowest);
      if (!bucket?.length) { lowest++; continue; }
      const n = bucket.pop();
      count--;
      if (Math.floor(n.cost / 2) !== lowest) continue;
      for (const [other, length] of n.edges) queue(other, n.cost + length, n);
    }
  }
  return (position, goal) => {
    if (!lastGoal || distance(goal, lastGoal) > 0.1) {
      calculate(goal);
      lastGoal = { x: goal.x, z: goal.z };
      lastPosition = null;
    }
    if (lastPosition && distance(position, lastPosition) < 1.4) return waypoint;
    lastPosition = { x: position.x, z: position.z };
    waypoint = goal;
    if (distance(position, goal) < 35 && clear(position, goal)) return goal;
    const candidates = nearby(position, 24).filter(n => Number.isFinite(n.cost));
    candidates.sort((a, b) => a.cost + distance(position, a) - b.cost - distance(position, b));
    for (const candidate of candidates) {
      if (!clear(position, candidate)) continue;
      let next = candidate;
      while (next.next && distance(position, next.next) < 26 && clear(position, next.next)) next = next.next;
      if (distance(position, next) < 1.8) continue;
      waypoint = next;
      break;
    }
    return waypoint;
  };
}
