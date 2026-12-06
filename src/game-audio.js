import { combatCues } from './team-cues.js';

export function createGameAudio(volume) {
  let context;
  let output;
  const ToneContext = globalThis.AudioContext ?? globalThis.webkitAudioContext;

  function enable() {
    if (!ToneContext) return;
    if (!context) {
      context = new ToneContext();
      output = context.createGain();
      output.connect(context.destination);
    }
    output.gain.value = volume();
    if (context.state === 'suspended') void context.resume().catch(() => {});
  }

  function setVolume() {
    if (output) output.gain.setTargetAtTime(volume(), context.currentTime, 0.04);
  }

  function tone(frequency, endFrequency, level, duration, type = 'sine') {
    if (!context || !output || volume() === 0) return;
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(endFrequency, now + duration);
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(level, now + 0.018);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(envelope);
    envelope.connect(output);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.015);
  }

  return {
    enable,
    setVolume,
    bell(frequency) {
      for (const [ratio, level, decay] of [[0.5, 0.085, 4.8], [1, 0.23, 5.6], [1.198, 0.13, 4.4], [1.498, 0.12, 3.2], [2, 0.09, 2.5], [2.412, 0.065, 1.55], [3.018, 0.055, 0.85]]) {
        tone(frequency * ratio, frequency * ratio, level, decay);
      }
    },
    rift() {
      tone(65, 29, 0.28, 1.8, 'triangle');
      tone(288, 47, 0.07, 1.25, 'sawtooth');
      tone(121, 238, 0.07, 1.4);
    },
    chest() { tone(260, 520, 0.12, 0.32, 'triangle'); },
    ...combatCues(tone),
    hurt() { tone(98, 45, 0.21, 0.36, 'sawtooth'); },
    checkpoint() {
      for (const frequency of [220, 330, 440]) tone(frequency, frequency, 0.13, 1.55, 'triangle');
    },
  };
}
