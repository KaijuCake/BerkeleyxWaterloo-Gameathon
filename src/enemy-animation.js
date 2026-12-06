const rest = { coil: 0, reach: 0 };
const contact = { coil: 0, reach: 1 };
const ease = t => t * t * (3 - 2 * t);

function windupMotion(progress) {
  const swing = ease(Math.max(0, (progress - 0.76) / 0.24));
  return { coil: ease(Math.min(1, progress / 0.62)) * (1 - swing), reach: swing };
}

// Damage is sampled on entry to strike. Complete the swing on the last beat of
// the windup, hold contact briefly, then settle back into the locomotion pose.
export function attackMotion(pose) {
  if (!pose || pose.phase === 'idle') return rest;
  const t = Math.max(0, Math.min(1, pose.progress));
  if (pose.phase === 'windup') return windupMotion(t);
  if (pose.phase === 'strike') return contact;
  if (pose.phase === 'recovery') {
    const from = Number.isFinite(pose.cancelledWindup) ? windupMotion(pose.cancelledWindup) : contact;
    const weight = 1 - ease(t);
    return { coil: from.coil * weight, reach: from.reach * weight };
  }
  return rest;
}
