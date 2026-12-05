const surfaces = {
  pavement: { thump: 72, grit: 0.30, drag: 0.22, cutoff: 1650 },
  tile: { thump: 109, grit: 0.42, drag: 0.08, cutoff: 2780 },
  wood: { thump: 87, grit: 0.19, drag: 0.12, cutoff: 1060 },
  grass: { thump: 57, grit: 0.18, drag: 0.49, cutoff: 1230 },
};

export function makeFootsteps() {
  let context;
  let output;
  const clips = new Map();

  function unlock() {
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Audio) return;
    if (!context) {
      try {
        context = new Audio();
      } catch {
        return;
      }
      output = context.createGain();
      output.gain.value = 0.45;
      output.connect(context.destination);
    }
    if (context.state === 'suspended') context.resume().catch(() => {});
  }

  function makeClip(surface) {
    const profile = surfaces[surface] ?? surfaces.pavement;
    const rate = context.sampleRate;
    const buffer = context.createBuffer(1, Math.round(rate * 0.19), rate);
    const samples = buffer.getChannelData(0);
    const variation = 0.91 + Math.random() * 0.25;
    let grit = 0;
    for (let i = 0; i < samples.length; i++) {
      const time = i / rate;
      const noise = Math.random() * 2 - 1;
      grit = grit * 0.64 + noise * 0.36;
      const heel = Math.sin(time * Math.PI * 2 * profile.thump * variation) * Math.exp(-time * 47);
      const impact = grit * profile.grit * Math.exp(-time * 45);
      const toeTime = Math.max(0, time - 0.045 * variation);
      const toe = noise * profile.drag * Math.min(1, toeTime * 105) * Math.exp(-toeTime * 42);
      const envelope = Math.min(1, time * 275) * Math.min(1, (0.19 - time) * 52);
      samples[i] = (heel * 0.41 + impact + toe * 0.74) * envelope;
    }
    return buffer;
  }

  function play({ surface, intensity, landing = false }) {
    if (context?.state !== 'running') return;
    if (!clips.has(surface)) clips.set(surface, Array.from({ length: 4 }, () => makeClip(surface)));
    const pool = clips.get(surface);
    const source = context.createBufferSource();
    source.buffer = pool[Math.floor(Math.random() * pool.length)];
    source.playbackRate.value = (landing ? 0.84 : 1) * (0.92 + Math.random() * 0.19);
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = (surfaces[surface] ?? surfaces.pavement).cutoff * (0.76 + intensity * 0.5);
    filter.Q.value = 0.39;
    const level = context.createGain();
    level.gain.value = (0.16 + intensity * 0.54) * (landing ? 1.16 : 1);
    source.connect(filter).connect(level).connect(output);
    source.onended = () => { source.disconnect(); filter.disconnect(); level.disconnect(); };
    source.start();
  }

  return { unlock, play };
}
