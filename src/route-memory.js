const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class RouteMemory {
  constructor() {
    this.history = new Map();
    this.sequence = new Map();
    this.previous = null;
    this.deaths = 0;
  }

  sample(point, gait, spawn) {
    if (gap(point, spawn) < 12 || (this.previous && gap(point, this.previous) < 2.5)) return;
    const id = Math.floor(point.x / 16) + '/' + Math.floor(point.z / 16);
    let visit = this.sequence.get(id);
    if (!visit) {
      visit = { point: { x: point.x, z: point.z }, loops: 0, passes: 0, walk: 0, sprint: 0, sneak: 0, order: this.sequence.size };
      this.sequence.set(id, visit);
    }
    if (id !== this.previous?.id) visit.passes++;
    visit[gait]++;
    this.previous = { x: point.x, z: point.z, id };
  }

  finish(died) {
    if (died) {
      this.deaths++;
      for (const [id, visit] of this.sequence) {
        const prior = this.history.get(id);
        const combined = { ...visit, loops: (prior?.loops ?? 0) + 1 };
        for (const key of ['passes', 'walk', 'sprint', 'sneak']) combined[key] += prior?.[key] ?? 0;
        this.history.set(id, combined);
      }
    }
    this.previous = null;
    this.sequence.clear();
    const score = r => r.loops * 40 + r.passes * 4 + r.sprint * 0.7 + r.walk * 0.3 + r.sneak * 0.4;
    return [...this.history.values()].sort((a, b) => score(b) - score(a)).slice(0, 6);
  }
}

export async function requestAmbush(candidates, signal) {
  const stats = candidates.map(({ point, ...features }) =>
    Object.fromEntries(Object.entries(features).map(([name, value]) => [name, Math.min(255, value)])));
  const response = await fetch(import.meta.env.BASE_URL + 'api/rival-plan', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
    body: JSON.stringify({ candidates: stats }),
  });
  if (!response.ok) return null;
  const { zone } = await response.json();
  return Number.isInteger(zone) ? candidates[zone] ?? null : null;
}
