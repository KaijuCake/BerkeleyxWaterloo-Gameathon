const ACTORS = ['oski', 'king-warrior'];
const BELL_NOTES = { 196: 'tower-strike-196', 247: 'tower-strike-247', 294: 'tower-bell' };
const LOOPS = new Set(['sather-exterior', 'sather-resonance', 'shadow-campus-bed', 'shadow-chest-bed']);
const SHADOW_ACTIONS = ['approach', 'windup', 'strike', 'hit', 'disperse'];
const EXTRA_CUES = ['sather-open', 'sather-pull', 'sather-arrival', 'chest-open', 'pickup-blade', 'pickup-hood',
  'pickup-boots', 'pickup-charm', 'pickup-generic', 'item-equip', 'item-unequip', 'music-end'];

export function createGameAudio(volume) {
  const AudioEngine = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  const requested = new Map();
  const decoded = new Map();
  const playing = new Set();
  const groups = new Map();
  const beds = new Map();
  const listener = { x: 0, z: 0, rightX: 1, rightZ: 0 };
  let context;
  let output;
  let enabled = false;

  function request(id) {
    if (!requested.has(id)) {
      const ext = LOOPS.has(id) ? 'flac' : 'm4a';
      const asset = new URL(`./sound-review/clips/${id}.${ext}`, document.baseURI);
      requested.set(id, fetch(asset).then((response) => {
        if (!response.ok) throw new Error('Audio asset missing');
        return response.arrayBuffer();
      }).catch(() => null));
    }
    return requested.get(id);
  }

  function decode(id) {
    if (!decoded.has(id)) {
      decoded.set(id, request(id).then((bytes) => bytes && context.decodeAudioData(bytes)).catch(() => null));
    }
    return decoded.get(id);
  }

  function setVolume() {
    if (!context) return;
    output.gain.setTargetAtTime(document.hidden ? 0 : volume() * .83, context.currentTime, .024);
  }

  function enable() {
    if (!AudioEngine) return;
    if (!context) {
      context = new AudioEngine();
      output = context.createGain();
      output.gain.value = document.hidden ? 0 : volume() * .83;
      output.connect(context.destination);
      const cues = [...Object.values(BELL_NOTES), ...LOOPS, ...EXTRA_CUES];
      for (const actor of ACTORS) {
        for (const cue of ['breath', 'effort', 'hurt', 'step-01', 'step-02', 'step-03', 'step-04']) {
          cues.push(`${actor}-${cue}`);
        }
      }
      for (let index = 1; index <= 3; index++) {
        for (const cue of SHADOW_ACTIONS) cues.push(`shadow-${index}-${cue}`);
      }
      for (const id of cues) void decode(id);
    }
    enabled = true;
    setVolume();
    void context.resume().catch(() => {});
  }

  function applySpatial(clip, immediate = false) {
    if (!clip.point) return;
    const dx = clip.point.x - listener.x;
    const dz = clip.point.z - listener.z;
    const distance = Math.hypot(dx, dz);
    const pan = distance ? (dx * listener.rightX + dz * listener.rightZ) / distance : 0;
    const gain = 1 / (1 + (distance / clip.radius) ** 1.6);
    if (immediate) {
      clip.pan.pan.value = pan * .83;
      clip.location.gain.value = gain;
    } else {
      clip.pan.pan.setTargetAtTime(pan * .83, context.currentTime, .06);
      clip.location.gain.setTargetAtTime(gain, context.currentTime, .06);
    }
  }

  function updateListener(position, forward) {
    listener.x = position.x;
    listener.z = position.z;
    const length = Math.hypot(forward.x, forward.z) || 1;
    listener.rightX = -forward.z / length;
    listener.rightZ = forward.x / length;
    for (const clip of playing) applySpatial(clip);
  }

  function createClip(buffer, id, options) {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = LOOPS.has(id);
    const gain = context.createGain();
    gain.gain.value = options.gain;
    source.connect(gain);
    const clip = { source, gain, point: options.point, radius: options.radius, group: options.group, stopping: false };
    if (options.point && context.createStereoPanner) {
      clip.pan = context.createStereoPanner();
      clip.location = context.createGain();
      gain.connect(clip.pan).connect(clip.location).connect(output);
      applySpatial(clip, true);
    } else {
      clip.point = null;
      gain.connect(output);
    }
    playing.add(clip);
    source.onended = () => {
      playing.delete(clip);
      source.disconnect();
      gain.disconnect();
      clip.pan?.disconnect();
      clip.location?.disconnect();
    };
    return clip;
  }

  function play(id, { gain = .58, group = 'action', point = null, radius = 6, offset = 0, delay = 0 } = {}) {
    if (!enabled || volume() === 0) return;
    const begin = context.currentTime + delay;
    const revision = groups.get(group);
    void decode(id).then((buffer) => {
      if (!buffer || groups.get(group) !== revision || volume() === 0) return;
      const skipped = Math.max(0, context.currentTime - begin);
      if (skipped > .42 || offset + skipped >= buffer.duration) return;
      const clip = createClip(buffer, id, { gain, point, radius, group });
      clip.source.start(Math.max(begin, context.currentTime), offset + skipped);
    });
  }

  function stopClip(clip, seconds) {
    if (clip.stopping) return;
    clip.stopping = true;
    const now = context.currentTime;
    clip.gain.gain.setTargetAtTime(0, now, seconds / 4);
    clip.source.stop(now + seconds);
  }

  function stopGroup(group, seconds = .12) {
    groups.set(group, (groups.get(group) ?? 0) + 1);
    for (const clip of playing) if (clip.group === group) stopClip(clip, seconds);
  }

  function bed(id, target, point = null) {
    if (!enabled) return;
    let track = beds.get(id);
    if (!track && target === 0) return;
    if (!track) {
      track = { target, clip: null };
      beds.set(id, track);
      void decode(id).then((buffer) => {
        if (!buffer || beds.get(id) !== track) return;
        const clip = createClip(buffer, id, { gain: 0, point, radius: 13, group: 'ambience' });
        track.clip = clip;
        clip.source.start();
        clip.gain.gain.setTargetAtTime(track.target, context.currentTime, .26);
      });
    }
    if (Math.abs(track.target - target) < .006) return;
    track.target = target;
    track.clip?.gain.gain.setTargetAtTime(target, context.currentTime, .24);
  }

  function environment(phase, gateDistance, gatePosition) {
    const approach = phase === 'gate';
    const shadow = ['chest', 'fight', 'checkpoint', 'safe'].includes(phase);
    const charge = Math.max(0, Math.min(1, (22 - gateDistance) / 13.2));
    bed('sather-exterior', approach ? .55 - charge * .24 : 0);
    bed('sather-resonance', approach ? charge * .68 : 0, gatePosition);
    bed('shadow-campus-bed', shadow ? (phase === 'fight' ? .27 : .45) : 0);
    bed('shadow-chest-bed', shadow && ['chest', 'fight'].includes(phase) ? .23 : 0);
  }

  function suspend() {
    environment('idle', Infinity, null);
    for (const group of ['intro', 'crossing', 'enemy', 'action', 'shadow-1-windup', 'shadow-2-windup', 'shadow-3-windup']) stopGroup(group);
  }

  document.addEventListener('visibilitychange', setVolume);
  return {
    enable, setVolume, updateListener, play, environment, suspend, stopGroup,
    bell: (frequency) => play(BELL_NOTES[Math.round(frequency)], { gain: .69, group: 'intro' }),
    checkpoint: () => play('music-end', { gain: .36 }),
  };
}
