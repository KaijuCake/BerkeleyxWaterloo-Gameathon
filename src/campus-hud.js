const turns = ['ahead', 'ahead-left', 'left', 'back-left', 'behind', 'back-right', 'right', 'ahead-right'];

export function directionTo(position, target, yaw) {
  const angle = Math.atan2(position.x - target.x, position.z - target.z) - yaw;
  const sector = Math.round(angle / (Math.PI / 4));
  return turns[(sector % 8 + 8) % 8];
}

export function showPortalGuide(hint, position, door, yaw, walking) {
  const distance = Math.hypot(position.x - door.x, position.z - door.z);
  hint.hidden = !walking || distance < 4.2;
  if (!hint.hidden) {
    const text = 'Blue portal at Sproul Hall · ' + Math.round(distance) + ' m ' + directionTo(position, door, yaw);
    if (hint.textContent !== text) hint.textContent = text;
  }
}

export function updateLoopHud(hud, run) {
  const seconds = Math.max(0, Math.ceil(run.timer));
  const time = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
  if (hud.timer.textContent !== time) hud.timer.textContent = time;
  const phase = seconds <= 10 ? 'Final bell' : seconds <= 30 ? 'Last 30 seconds' : seconds <= 60 ? 'Last minute' : 'Bell cycle';
  if (hud.bellPhase.textContent !== phase) hud.bellPhase.textContent = phase;
  hud.timer.classList.toggle('time-low', seconds <= 30);
  const caches = run.open.size + ' / 3' + (run.finalKey ? ' · Return Key held' : run.lastChest ? ' · Collect Return Key' : '');
  if (hud.caches.textContent !== caches) hud.caches.textContent = caches;
}

export function towerObjective(room, run) {
  if (room?.entry.plan.name !== 'Campanile') return run.tower === 'locked' ? 'Unlock the Campanile door' : 'Return to the Campanile entrance';
  if (room.level === 0) return 'Ride the tower elevator';
  return room.level === 3 ? 'Ring the summit bell' : 'Climb to the observation level';
}

export function showEscapeResult(panel, run, mascot, mode) {
  let best = '';
  try {
    const key = 'berkeley-best-escape-' + mode;
    const saved = localStorage.getItem(key);
    const previous = Number(saved);
    if (saved === null || !Number.isSafeInteger(previous) || run.wallet > previous) {
      localStorage.setItem(key, String(run.wallet));
      best = ' New personal best!';
    } else {
      best = ' Personal best: ' + previous + ' tokens.';
    }
  } catch { /* The escape summary is still available without browser storage. */ }
  panel.querySelector('h2').textContent = 'One bell. Back at Sproul.';
  panel.querySelector('.eyebrow').textContent = 'REAL WORLD / ESCAPED';
  panel.querySelector('#intro-copy').textContent = mascot + ' escaped with ' + run.wallet + ' tokens in ' +
    run.loop + (run.loop === 1 ? ' loop.' : ' loops.') + best + ' Earned ' + (run.wallet + run.spent) + ' · Spent ' + run.spent;
  const choose = panel.querySelector('#choose');
  if (choose) choose.hidden = true;
  const button = panel.querySelector('#start-game');
  button.textContent = 'New run';
  panel.hidden = false;
  button.focus({ preventScroll: true });
}
