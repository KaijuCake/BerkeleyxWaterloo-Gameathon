const fields = ['loops', 'passes', 'walk', 'sprint', 'sneak', 'order'];
const requestsPerHour = 60;
let budget = { until: 0, used: 0 };
const cache = new Map();

export function validCandidates(candidates) {
  if (!Array.isArray(candidates) || candidates.length < 1 || candidates.length > 6) return null;
  if (!candidates.every(row => row && fields.every(key => Number.isInteger(row[key]) && row[key] >= 0 && row[key] <= 255))) return null;
  return candidates.map(row => Object.fromEntries(fields.map(k => [k, row[k]])));
}

export async function selectPlan(candidates, key, request = fetch) {
  const schema = { type: 'object', additionalProperties: false, properties: {
    zone: { type: 'integer', enum: candidates.map((_, i) => i) },
  }, required: ['zone'] };
  const response = await request('https://api.openai.com/v1/responses', {
    method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(7500),
    body: JSON.stringify({
      model: process.env.RIVAL_OPENAI_MODEL || 'gpt-4.1-mini', store: false, max_output_tokens: 48,
      instructions: 'Plan one fair ambush for a cartoon campus tag game after a failed run. Choose the zero-based zone most likely to be revisited. Prefer repeated loops and passes, then consistent sprint routes. Order is the arrival sequence during play. Return only the matching zone index.',
      input: JSON.stringify(candidates),
      text: { format: { type: 'json_schema', name: 'rival_plan', strict: true, schema } },
    }),
  });
  if (!response.ok) return null;
  const data = await response.json();
  const raw = data.output?.flatMap(item => item.content ?? []).find(item => item.type === 'output_text')?.text;
  if (!raw) return null;
  const zone = JSON.parse(raw).zone;
  return Number.isInteger(zone) && zone >= 0 && zone < candidates.length ? zone : null;
}

export async function rivalPlan(req, res, next) {
  if (req.url?.split('?')[0] !== '/api/rival-plan') return next();
  function send(code, payload) {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(payload));
  }
  if (req.method !== 'POST') return send(405, { error: 'Use POST' });
  if (req.headers.origin) {
    try { if (new URL(req.headers.origin).host !== req.headers.host) return send(403, {}); }
    catch { return send(403, {}); }
  }
  if (!req.headers['content-type']?.startsWith('application/json')) return send(415, {});
  let row;
  try {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (Buffer.byteLength(body) > 2048) return send(413, {});
    }
    row = validCandidates(JSON.parse(body)?.candidates);
  } catch { return send(400, {}); }
  if (!row) return send(400, {});
  if (!process.env.OPENAI_API_KEY) return send(503, { available: false });
  const id = JSON.stringify(row);
  if (cache.has(id)) return send(200, { zone: cache.get(id) });
  const now = Date.now();
  if (budget.until <= now) budget = { until: now + 3600000, used: 0 };
  if (budget.used >= requestsPerHour) return send(429, { available: false });
  budget.used++;
  try {
    const zone = await selectPlan(row, process.env.OPENAI_API_KEY);
    if (zone === null) return send(503, { available: false });
    if (cache.size >= 128) cache.delete(cache.keys().next().value);
    cache.set(id, zone);
    return send(200, { zone });
  } catch { return send(503, { available: false }); }
}
