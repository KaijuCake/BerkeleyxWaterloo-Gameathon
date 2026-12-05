export const chestWeapons = [
  { id: 'stop-sign-axe', name: 'Stop Sign Axe', quip: 'Right of way is no longer up for debate.' },
  { id: 'office-hours', name: 'Office Hours', quip: 'The queue ends here.' },
  { id: 'rubber-duck', name: 'Rubber Ducked', quip: 'Have you tried explaining the bug out loud?' },
  { id: 'late-fee', name: 'The Late Fee', quip: 'You checked it out in freshman year.' },
  { id: 'wet-floor', name: 'Wet Floor Warning', quip: 'The sign was your warning.' },
  { id: 'tuition-fork', name: 'Tuition Pitchfork', quip: 'Service charge included.' },
  { id: 'dining-tray', name: 'Tray of Consequences', quip: 'Today’s special is regret.' },
  { id: 'plunger', name: 'The Plunginator', quip: 'For stubborn blockages in reality.' },
  { id: 'terminal-velocity', name: 'Terminal Velocity', quip: 'CTRL + ALT + DEFEAT.' },
  { id: 'foam-finger', name: 'Number One Instigator', quip: 'Officially your biggest problem.' },
  { id: 'boba', name: 'Boba Wrecking Cup', quip: 'Extra pearls. Extra percussion.' },
  { id: 'road-cone', name: 'Cone of Shame', quip: 'The detour is permanent.' },
  { id: 'final-baguette', name: 'Final Baguette', quip: 'Left out since midterms.' },
  { id: 'umbrella', name: 'Chance of Bonk', quip: 'A scattered beating by late afternoon.' },
  { id: 'campanile-clapper', name: 'Campanile Clapper', quip: 'Quiet hours have been canceled.' },
  { id: 'shopping-basket', name: 'Checkout Counter', quip: 'Ten opponents or fewer.' },
  { id: 'spork', name: 'The Spork Thesis', quip: 'Interdisciplinary. Underfunded.' },
  { id: 'noodle', name: 'Peer-Reviewed Noodle', quip: 'Its methodology remains floppy.' },
  { id: 'binder-clip', name: 'Academic Probation', quip: 'One final reminder from the registrar.' },
  { id: 'calculator', name: 'Degree of Error', quip: 'Please show your work.' },
].map((weapon) => ({ ...weapon, slot: 'weapon' }));

export function rollChestWeapon(random = Math.random) {
  return chestWeapons[Math.floor(random() * chestWeapons.length)];
}
