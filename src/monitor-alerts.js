import { audibleStep } from './rival.js';
import { monitorSees, monitorVision } from './vision-cone.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const awake = monitor => monitor.userData.deployed && !monitor.userData.stun;

export function hearMonitorStep(monitors, step, world) {
  if (step.mode === 'sneak' || step.intensity <= 0) return false;
  let heard = false;
  for (const monitor of monitors) {
    if (!awake(monitor)) continue;
    const gap = distance(monitor.position, step);
    if (gap > 30 || !audibleStep(step.mode, step.intensity, gap, world.clearSight(monitor.position, step))) continue;
    monitor.userData.investigation = { x: step.x, z: step.z, source: 'step', remaining: 6 };
    heard = true;
  }
  return heard;
}

export function heardImpact(observer, point, world) {
  const gap = distance(observer, point);
  return gap <= 3 || (gap <= 7 && world.clearSight(observer, point));
}

export function witnessMonitorFall(monitors, fallen, world) {
  let witnesses = 0;
  for (const monitor of monitors) {
    if (monitor === fallen || !awake(monitor)) continue;
    if (!heardImpact(monitor.position, fallen.position, world) &&
      !monitorSees(monitor.position, monitor.rotation.y, fallen.position, false, monitorVision[monitor.name], world)) continue;
    // A falling guard reveals only the guard's position. Keep a more direct player clue.
    const state = monitor.userData;
    if (state.sawPlayer || state.investigation?.source === 'step') continue;
    state.investigation = { x: fallen.position.x, z: fallen.position.z, source: 'fall', remaining: 8 };
    witnesses++;
  }
  return witnesses;
}

export function monitorTagReport(monitor) {
  const { sawPlayer, sighting } = monitor.userData;
  if (!awake(monitor) || !sawPlayer || !sighting) return null;
  return { x: sighting.x, z: sighting.z };
}

export function ageMonitorClues(state, elapsed) {
  for (const key of ['sighting', 'investigation']) {
    if (state[key] && (state[key].remaining -= elapsed) <= 0) state[key] = null;
  }
}
