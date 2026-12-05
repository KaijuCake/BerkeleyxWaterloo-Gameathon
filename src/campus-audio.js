import { makeFootsteps } from './footsteps.js';
import { teamCues } from './team-cues.js';

import zones from './audio-zones.json';

export function createCampusAudio(assetUrl) {
  const preference = 'flip-side-audio-muted';
  let muted = false;
  try { muted = localStorage.getItem(preference) === 'true'; } catch { /* Storage is optional. */ }
  let paused = false;
  let won = false;
  const mixer = {
    context: null, output: null,
    get silent() { return muted || paused || document.hidden; },
  };
  const steps = makeFootsteps(mixer);
  const synth = teamCues(mixer);
  const buffers = new Map();
  const loading = new Map();
  const score = { gain: 0.45, wanted: null, active: null, requested: null };
  const ambience = { gain: 0.58, wanted: null, active: null, requested: null };
  let lampLayer;
  let nextAreaCheck = 0;
  let area = null;
  let pursuitUntil = 0;

  function load(file) {
    if (!loading.has(file)) {
      const job = fetch(assetUrl('audio/' + file)).then(response => {
        if (!response.ok) throw Error('Audio HTTP ' + response.status);
        return response.arrayBuffer();
      }).then(bytes => mixer.context.decodeAudioData(bytes)).then(buffer => {
        if (file.endsWith('.flac')) loading.delete(file);
        else buffers.set(file, buffer);
        return buffer;
      }).catch(error => { console.warn('Could not decode ' + file, error); return null; });
      loading.set(file, job);
    }
    return loading.get(file);
  }
  function voice(buffer, level, loop = false) {
    const { context, output } = mixer;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = loop;
    gain.gain.value = level;
    source.connect(gain).connect(output);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start();
    return { source, gain };
  }
  function cue(name, level = 0.74, fallback) {
    if (!mixer.context || mixer.silent) return;
    const issued = performance.now();
    void load(name + '.m4a').then(buffer => {
      if (mixer.silent || performance.now() - issued > 900) return;
      if (buffer) voice(buffer, level);
      else fallback?.();
    });
  }
  function fadeOut(layer) {
    if (!layer.active) return;
    const { source, gain } = layer.active;
    const now = mixer.context.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, 0.14);
    source.stop(now + 0.7);
    layer.active = null;
  }
  function syncLayer(layer) {
    const name = mixer.silent || won ? null : layer.wanted;
    if (!mixer.context || name === layer.requested) return;
    layer.requested = name;
    if (!name) { fadeOut(layer); return; }
    if (layer.active?.name === name) return;
    void load(name + '.flac').then(buffer => {
      if (name !== layer.requested || layer.active?.name === name) return;
      fadeOut(layer);
      if (!buffer || mixer.silent) return;
      layer.active = { ...voice(buffer, 0, true), name };
      layer.active.gain.gain.setTargetAtTime(layer.gain, mixer.context.currentTime, 0.25);
    });
  }
  function syncMusic() { syncLayer(score); syncLayer(ambience); if (lampLayer) syncLayer(lampLayer); }
  function sync() {
    if (mixer.output) mixer.output.gain.setTargetAtTime(mixer.silent ? 0 : 0.45, mixer.context.currentTime, 0.025);
    syncMusic();
  }
  function unlock() {
    if (mixer.silent) return;
    const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (Context && !mixer.context) {
      try {
        mixer.context = new Context();
        mixer.output = mixer.context.createGain();
        mixer.output.gain.value = 0.45;
        mixer.output.connect(mixer.context.destination);
        for (const clip of ['flip-side-entry', 'chest-key', 'key-gain', 'paving-walk-01', 'bell-campanile']) {
          void load(clip + '.m4a');
        }
      } catch { return; }
    }
    if (mixer.context?.state === 'suspended') void mixer.context.resume().catch(() => {});
    syncMusic();
  }
  function update(time, walking, playing, pursuing, room, position, landmarks) {
    if (walking && !room && time >= nextAreaCheck) {
      nextAreaCheck = time + 850;
      const distance = point => Math.hypot(point.x - position.x, point.z - position.z);
      let best = area ? distance(area) : Infinity;
      for (const point of landmarks) {
        const d = distance(point);
        if (d + 4 < best) { best = d; area = point; }
      }
    }
    const zone = zones[room ? room.entry.plan.id + ':' + room.level : area?.name] ?? zones['Sproul Plaza'];
    if (pursuing) pursuitUntil = time + 1800;
    const nextScore = !walking || won ? null : (playing && time < pursuitUntil) ? 'bgm-hunt' :
      playing && !room ? 'bgm-night' : zone[0];
    const nextBed = !walking || won ? null : playing && !room ?
      (zone[1] === 'bed-creek' ? 'bed-creek-night' : 'bed-night') : zone[1];
    if (score.wanted !== nextScore || ambience.wanted !== nextBed) {
      score.wanted = nextScore;
      ambience.wanted = nextBed;
      syncMusic();
    }
  }
  function footstep(event) {
    if (mixer.silent || !mixer.context) return;
    if (event.surface === 'wood') { steps.play(event); return; }
    const type = event.surface === 'tile' ? 'indoor-hard' : event.surface === 'grass' ? 'grass' : event.surface === 'steps' ? 'stone-steps' : 'paving';
    const gait = event.landing ? 'land' : event.mode === 'sprint' ? 'run' : 'walk';
    const variant = 1 + Math.floor(Math.random() * (gait === 'walk' ? 4 : 3));
    const file = type + '-' + gait + '-0' + variant + '.m4a';
    const clip = buffers.get(file);
    if (clip) voice(clip, event.intensity * 0.68);
    else { void load(file); steps.play(event); }
  }
  document.addEventListener('visibilitychange', sync);
  return {
    unlock, update, cue, footstep,
    prepareLamp() {
      unlock();
      if (!mixer.context) return;
      return Promise.all(['lamp-short', 'lamp-relay'].map(id => load('lighting/' + id + '.m4a')));
    },
    setLampHum(level) {
      if (!lampLayer && !level) return;
      lampLayer ??= { gain: 0, wanted: null, active: null, requested: null };
      if (level !== lampLayer.gain && lampLayer.active) {
        lampLayer.active.gain.gain.setTargetAtTime(level, mixer.context.currentTime, 0.06);
      }
      lampLayer.gain = level;
      lampLayer.wanted = level > 0.001 ? 'lighting/lamp-hum' : null;
      syncLayer(lampLayer);
    },
    get muted() { return muted; },
    setMuted(value) {
      muted = value;
      try { localStorage.setItem(preference, String(muted)); } catch { /* Session setting still applies. */ }
      sync();
    },
    setPaused(value) { paused = value; sync(); },
    finish() { won = true; syncMusic(); cue('bell-campanile', 0.95, () => synth.bell(196)); },
    chest() { cue('chest-key', 0.86, synth.chest); },
    rift() { cue('flip-side-entry', 0.78, synth.rift); },
    checkpoint() { cue('key-gain', 0.80, synth.checkpoint); },
    hit: synth.hit, hurt: synth.hurt,
  };
}
