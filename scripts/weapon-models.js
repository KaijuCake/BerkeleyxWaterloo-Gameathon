// Forma is Z-up. Each draft shares a grip centered at the origin.
const rod = 'cyl(0.06, 1.18, segs=12, at=(0,0,0.34)) | color(0.21,0.21,0.24)';
const grip = 'cyl(0.085, 0.43, segs=12) | color(0.16,0.13,0.16)';
const collars = 'cyl(0.096,0.035,segs=12,at=[(0,0,-0.18),(0,0,0.18)]) | color(0.35,0.36,0.4)';
const steel = 'color(0.70,0.74,0.77)';
const gold = 'color(0.97,0.69,0.14)';
const ink = 'color(0.11,0.11,0.15)';
const white = 'color(0.98,0.95,0.85)';
const orange = 'color(0.96,0.39,0.13)';
const purple = 'color(0.56,0.32,0.77)';
const teal = 'color(0.18,0.62,0.59)';

export const weaponModels = {
  'stop-sign-axe': [
    'cyl(0.06,0.92,segs=12,at=(0,0,0.24)) | color(0.21,0.21,0.24)', grip,
    'cyl(0.49,0.11,segs=8,axis=y,at=(0,0,0.90),rot=(0,22.5,0)) | color(0.60,0.65,0.67)',
    'cyl(0.445,0.115,segs=8,axis=y,at=(0,0,0.90),rot=(0,22.5,0)) | color(0.83,0.13,0.16)',
    `text3d("STOP",height=0.213,depth=0.016) | align(x,center,0) | rot(90,0,0) | move(0,-0.054,0.80) | ${white}`,
    `cyl(0.025,0.018,segs=10,axis=y,at=[(0,-0.061,0.57),(0,-0.061,1.23)]) | ${steel}`,
  ],
  'office-hours': [
    rod, grip,
    'box(0.75,0.26,0.47,at=(0,0,0.95)) | color(0.28,0.16,0.11)',
    'box(0.68,0.033,0.36,at=(0,-0.14,0.95)) | color(0.79,0.59,0.34)',
    `text3d("CLOSED",height=0.101,depth=0.013) | align(x,center,0) | rot(90,0,0) | move(0,-0.153,0.902) | ${ink}`,
    `cyl(0.025,0.02,segs=10,axis=y,at=[(-0.29,-0.157,1.084),(0.29,-0.157,1.084),(-0.29,-0.157,0.817),(0.29,-0.157,0.817)]) | ${gold}`,
  ],
  'rubber-duck': [
    grip, 'cyl(0.08,0.86,segs=12,at=(0,0,0.28)) | color(0.26,0.35,0.50)',
    `sphere(0.36) | scale(1.26,0.8,0.72) | move(0.02,0,0.82) | ${gold}`,
    `sphere(0.24) | move(0.24,0,1.07) | ${gold}`,
    `sphere(0.145) | scale(1.38,0.86,0.44) | move(0.44,0,1.023) | ${orange}`,
    `sphere(0.036) | move(0.31,-0.219,1.11) | ${ink}`,
    `sphere(0.036) | move(0.31,0.219,1.11) | ${ink}`,
  ],
  'late-fee': [
    rod, grip,
    'box(0.66,0.22,0.54,at=(0,0,0.96)) | color(0.69,0.26,0.39)',
    `box(0.593,0.181,0.49,at=(0.052,0,0.96)) | ${white}`,
    'box(0.055,0.234,0.55,at=(-0.292,0,0.96)) | color(0.43,0.145,0.23)',
    `box(0.26,0.019,0.16,at=(0.08,-0.118,1.02)) | ${white}`,
    `text3d("DUE",height=0.065,depth=0.012) | align(x,center,0) | rot(90,0,0) | move(0.08,-0.124,0.985) | ${ink}`,
  ],
  'wet-floor': [
    grip, 'cyl(0.054,0.71,segs=12,at=(0,0,0.19)) | color(0.26,0.32,0.36)',
    `extrude2d([(-0.42,0),(0.42,0),(0.26,0.74),(-0.26,0.74)],-0.06,0.06) | rot(90,0,0) | move(0,0,0.44) | ${gold}`,
    `box(0.07,0.025,0.21,at=(0,-0.06,0.90)) | ${ink}`,
    `box(0.07,0.025,0.07,at=(0,-0.06,0.72)) | ${ink}`,
  ],
  'tuition-fork': [
    rod, grip, `box(0.64,0.14,0.15,at=(0,0,0.79)) | ${steel}`,
    ...[-0.25, 0, 0.25].map((x) => `cone(0.065,0.018,0.46) | move(${x},0,1) | ${steel}`),
    `sphere(0.074) | move(0,-0.09,0.77) | ${gold}`,
  ],
  'dining-tray': [
    rod, grip,
    'box(0.78,0.12,0.57,at=(0,0,0.94)) | color(0.58,0.33,0.29)',
    `box(0.70,0.03,0.49,at=(0,-0.068,0.94)) | ${orange}`,
    'box(0.66,0.045,0.029,at=(0,-0.076,0.931)) | color(0.58,0.33,0.29)',
    'box(0.026,0.045,0.25,at=(0.1,-0.076,1.06)) | color(0.58,0.33,0.29)',
  ],
  plunger: [
    'cyl(0.07,1.23,segs=14,at=(0,0,0.31)) | color(0.65,0.41,0.24)', grip,
    'cone(0.12,0.34,0.31) | move(0,0,0.97) | color(0.76,0.16,0.20)',
    'torus(0.307,0.048) | move(0,0,1.12) | color(0.51,0.09,0.13)',
  ],
  'terminal-velocity': [
    rod, grip,
    'box(0.81,0.14,0.39,at=(0,0,0.97)) | color(0.76,0.72,0.68)',
    ...[0,1,2].flatMap((row) => [0,1,2,3,4].map((column) =>
      `box(0.108,0.045,0.075,at=(${-0.268+column*0.134},-0.076,${0.86+row*0.095})) | ${column === 4 ? orange : ink}`)),
  ],
  'foam-finger': [
    grip,
    `extrude2d([(-0.29,0),(-0.34,0.50),(-0.17,0.58),(-0.1,0.48),(-0.1,1.08),(0.05,1.17),(0.18,1.12),(0.2,0.63),(0.34,0.54),(0.35,0.20),(0.24,0)],-0.11,0.11) | rot(90,0,0) | move(0,0,0.12) | ${purple}`,
    `text3d("1",height=0.21,depth=0.018) | align(x,center,0) | rot(90,0,0) | move(0.03,-0.105,0.40) | ${white}`,
  ],
  boba: [
    grip, rod,
    'cone(0.205,0.30,0.56) | move(0,0,0.84) | color(0.82,0.61,0.44)',
    `cyl(0.302,0.062,segs=20,at=(0,0,1.13)) | ${white}`,
    `cyl(0.055,0.39,segs=12,at=(0.12,0,1.23),rot=(0,12,0)) | ${purple}`,
    ...[-0.14, 0, 0.14].map((x) => `sphere(0.053) | move(${x},-0.197,0.67) | ${ink}`),
  ],
  'road-cone': [
    rod, grip,
    `cone(0.31,0.06,0.62) | move(0,0,0.91) | ${orange}`,
    `cone(0.233,0.194,0.09) | move(0,0,0.878) | ${white}`,
    `box(0.68,0.67,0.075,at=(0,0,0.61)) | ${ink}`,
  ],
  'final-baguette': [
    'sphere(0.27) | scale(0.59,0.54,2.83) | move(0,0,0.55) | color(0.75,0.37,0.14)',
    ...[0.52,0.76,0.99].map((z) => `box(0.18,0.025,0.034,at=(0,-0.123,${z}),rot=(0,-32,0)) | ${gold}`),
    'cyl(0.148,0.26,segs=14) | color(0.83,0.75,0.62)',
  ],
  umbrella: [
    rod, grip,
    `cone(0.46,0.047,0.36) | move(0,0,0.94) | ${teal}`,
    `cyl(0.064,0.20,segs=10,at=(0,0,1.13)) | ${steel}`,
    `torus(0.414,0.025) | move(0,0,0.765) | ${gold}`,
  ],
  'campanile-clapper': [
    rod, grip,
    'revolve([(0,0.62),(0.35,0.62),(0.31,0.69),(0.24,0.76),(0.18,1.05),(0.12,1.16),(0,1.16)],segs=24) | color(0.74,0.52,0.26)',
    `torus(0.31,0.027) | move(0,0,0.671) | ${gold}`,
  ],
  'shopping-basket': [
    grip, rod,
    `box(0.56,0.38,0.08,at=(0,0,0.73)) | ${teal}`,
    ...[-0.26,0.26].map((x) => `box(0.06,0.43,0.33,at=(${x},0,0.92)) | ${teal}`),
    ...[-0.19,0.19].flatMap((y) => [0.81,0.93,1.05].map((z) => `box(0.53,0.055,0.05,at=(0,${y},${z})) | ${teal}`)),
    `tube([(-0.26,0,1.09),(-0.16,0,1.26),(0.16,0,1.26),(0.26,0,1.09)],r=0.038) | ${steel}`,
  ],
  spork: [
    rod, grip,
    `sphere(0.31) | scale(1,0.22,0.87) | move(0,0,0.91) | ${steel}`,
    ...[-0.16, 0, 0.16].map((x) => `box(0.067,0.092,0.235,at=(${x},0,1.13)) | ${steel}`),
  ],
  noodle: [
    `tube([(0,0,-0.25),(0,0,0.22),(0.22,0,0.56),(0.03,0,0.9),(-0.27,0,1.02),(-0.36,0,1.33)],r=0.103) | ${purple}`,
    `sphere(0.104) | move(-0.36,0,1.33) | ${gold}`,
    `cyl(0.112,0.28,segs=14) | ${teal}`,
  ],
  'binder-clip': [
    rod, grip,
    `extrude2d([(-0.42,0),(0.42,0),(0.20,0.41),(-0.20,0.41)],-0.17,0.17) | rot(90,0,0) | move(0,0,0.68) | ${ink}`,
    ...[-0.13,0.13].map((y) => `tube([(-0.17,${y},1.01),(-0.23,${y},1.27),(0.23,${y},1.27),(0.17,${y},1.01)],r=0.035) | ${steel}`),
  ],
  calculator: [
    rod, grip,
    `box(0.54,0.15,0.62,at=(0,0,0.94)) | ${purple}`,
    `box(0.41,0.029,0.14,at=(0,-0.078,1.13)) | ${teal}`,
    ...[0.75,0.85,0.95].flatMap((z) => [-0.14,0,0.14].map((x) =>
      `box(0.083,0.031,0.064,at=(${x},-0.081,${z})) | ${z === 0.75 ? gold : white}`)),
  ],
};

export function getWeaponModel(id) {
  const parts = weaponModels[id];
  const gripIndex = parts.indexOf(grip);
  const gripPart = gripIndex === -1 ? parts.length - 1 : gripIndex;
  const named = parts.map((part, index) => `${index === gripPart ? 'grip' : 'part_' + index} = ${part}`);
  if (gripIndex !== -1) named.push(`grip_collars = ${collars}`);
  return named.join('\n');
}
