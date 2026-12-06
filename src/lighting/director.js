import { applyPalette, afternoonSun } from './palette.js';
import { createFixtures, lampSite } from './fixtures.js';
import { createLampCue, crossing, smooth } from './cues.js';

export function createCampusLighting({
  scene,
  map,
  renderer,
  ambient,
  sun,
  beam,
  setSunDirection,
  sound,
  art,
  detailed = true,
  reducedMotion = false,
}) {
  const fixtures = createFixtures(scene, map, detailed);
  const rig = { scene, renderer, ambient, sun, beam };
  const fault = createLampCue();
  setSunDirection(afternoonSun);
  let cycle;
  function update({
    focus,
    room = null,
    night = false,
    fraction,
    dt = 0,
    paused = false,
    loop,
    autoFault = false,
  }) {
    if (loop !== cycle) {
      fault.reset();
      cycle = loop;
    }
    const mix =
      fraction == null ? { sky: Number(night), ground: Number(night), gate: 1 } : crossing(fraction);
    applyPalette(rig, mix.sky, mix.ground, Boolean(room));
    art.night.value = mix.sky;
    const distance = Math.hypot(focus.x - lampSite.x, focus.z - lampSite.z);
    const outsideAtNight = !room && night && detailed;
    if (!paused && outsideAtNight && autoFault && distance <= 9) fault.start();
    const frame = fault.update(paused ? 0 : dt, reducedMotion);
    const audible = outsideAtNight && !paused && distance < 21;
    const volume = audible ? frame.hum * (1 - smooth(2, 21, distance)) * 0.32 : 0;
    sound?.setLampHum(volume);
    if (audible && frame.short) sound.cue('lighting/lamp-short', 0.88);
    if (audible && frame.relay) sound.cue('lighting/lamp-relay', 0.68);
    fixtures.update({
      enabled: true,
      room,
      focus,
      night: mix.ground,
      skyMix: mix.sky,
      gateLevel: fraction == null ? mix.ground : smooth(0.03, 0.31, fraction) * mix.gate,
      streetPower: frame.power,
    });
    return frame.active;
  }
  return { update };
}
