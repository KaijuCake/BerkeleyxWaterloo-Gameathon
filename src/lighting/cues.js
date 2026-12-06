// The rift advances on the tutorial's existing cinematic clock.
export const smooth = (lo, hi, n) => {
  const t = Math.max(0, Math.min(1, (n - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
export function crossing(fraction) {
  return {
    sky: smooth(0, 0.68, fraction),
    ground: smooth(0.24, 0.94, fraction),
    gate: 1 - 0.64 * smooth(0.28, 0.7, fraction) * (1 - smooth(0.77, 1, fraction)),
  };
}

export function createLampCue() {
  let elapsed = null,
    used = false;
  const cut = 0.72,
    relay = 2.25,
    end = 3.7;
  return {
    reset() {
      used = false;
      elapsed = null;
    },
    start() {
      if (used) return;
      used = true;
      elapsed = 0;
    },
    update(dt, reducedMotion = false) {
      if (elapsed === null) return { power: 1, hum: 1, active: false };
      const previous = elapsed;
      elapsed = Math.min(end, elapsed + dt);
      const off = smooth(cut, cut + (reducedMotion ? 0.65 : 0.09), elapsed);
      const power = 1 - off * (1 - smooth(relay, end, elapsed));
      const result = {
        power,
        hum: Math.min(power, 1 - smooth(0, cut, elapsed) + smooth(relay, end, elapsed)),
        short: previous < cut && elapsed >= cut,
        relay: previous < relay && elapsed >= relay,
        active: elapsed < end,
      };
      if (elapsed >= end) elapsed = null;
      return result;
    },
  };
}
