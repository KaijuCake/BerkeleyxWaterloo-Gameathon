export function updateBonusDisplay(station, paid, time, dt, reducedMotion) {
  if (station.kind === 'token') {
    station.bonus.position.y = 1 + (reducedMotion ? 0 : Math.sin(time * 2.5 + station.x) * 0.12);
    station.bonus.rotation.y = reducedMotion ? 0.4 : time * 1.6;
    return;
  }
  station.sign.visible = !paid;
  const lid = station.bonus.userData.lid;
  const angle = paid ? -1.35 : 0;
  lid.rotation.x += (angle - lid.rotation.x) * (reducedMotion ? 1 : 1 - Math.exp(-9 * dt));
}

export function updateCacheDisplay(station, run, viewer, dt, reducedMotion) {
  const token = station.id.slice(4);
  const opened = run.open.has(token);
  const { lid, marker, key } = station.chest;
  const angle = opened ? -1.25 : 0;
  const remaining = angle - lid.rotation.x;
  lid.rotation.x += reducedMotion ? remaining : Math.sign(remaining) * Math.min(Math.abs(remaining), 3.6 * dt);
  key.visible = opened && run.lastChest === token && !run.finalKey;
  station.sign.visible = !opened || key.visible;
  marker.visible = !opened && run.keys.has(token);
  if (marker.visible) {
    const beat = reducedMotion ? 0 : Math.sin(run.timer * 2.2);
    const { x, z } = station.group.position;
    marker.position.y = (station.area ? 2.1 : 2.46) + beat * 0.065;
    marker.rotation.y = Math.atan2(viewer.x - x, viewer.z - z) + beat * 0.42;
  }
}
