// Sound design by Kenneth Zheng for Berkeley: Forsaken Hour.
export function teamCues(mixer) {
  function tone(frequency, endFrequency, level, duration, type = 'sine') {
    const { context, output } = mixer;
    if (!context || !output || context.state !== 'running' || mixer.silent) return;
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
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
    oscillator.start(now);
    oscillator.stop(now + duration + 0.015);
  }

  return {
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

export function combatCues(tone) {
  return {
    swing(heavy = false) {
      tone(heavy ? 185 : 290, 60, heavy ? 0.085 : 0.05, heavy ? 0.22 : 0.13, 'triangle');
    },
    hit(heavy = false) {
      tone(heavy ? 155 : 215, 53, heavy ? 0.22 : 0.14, heavy ? 0.25 : 0.16, 'triangle');
      tone(heavy ? 760 : 410, 120, 0.07, 0.095, 'square');
    },
  };
}
