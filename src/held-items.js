import * as THREE from 'three';
import { SWING_CONTACT } from './combat.js';

// Wrist offsets from rest: camera-local (x, y, z) in meters, then (pitch, yaw, roll) in radians.
const swings = {
  ruler:    { windup: [0.04, 0.02, 0, 0.08, -0.12, -0.62], finish: [-0.29, -0.06, -0.15, -0.52, 0.15, 1.42] },
  textbook: { windup: [0.02, 0.13, 0, 0.23, -0.15, -0.46], finish: [-0.35, -0.05, -0.20, -1.20, 0.42, 0.84] },
  bottle:   { windup: [0.03, -0.04, 0.03, 0.16, -0.08, -0.18], finish: [-0.28, 0.16, -0.36, -1.36, 0.28, 0.20] },
  backpack: { windup: [0.06, -0.05, 0, -0.05, -0.20, -0.82], finish: [-0.48, 0.16, -0.15, -0.55, 0.42, 1.38] },
  paw:      { windup: [0.03, -0.03, 0.02, 0.14, -0.14, -0.20], finish: [-0.43, 0.23, -0.17, -0.35, 0.40, 0.80] },
};

export function makeHeldItems(paw) {
  const restPosition = paw.position.clone();
  const restRotation = paw.rotation.clone();
  const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const material = color => new THREE.MeshStandardMaterial({ color, roughness: 0.78 });
  const gold = material(0xe8bd69), ink = material(0x23324b), cream = material(0xffebbd);
  const teal = material(0x4fc2ba), plum = material(0x80538e), brick = material(0xbc5e54);

  function part(group, geometry, surface, x, y, z) {
    const mesh = new THREE.Mesh(geometry, surface);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  }
  function box(group, surface, x, y, z, width, height, depth) {
    return part(group, new THREE.BoxGeometry(width, height, depth), surface, x, y, z);
  }

  const ruler = new THREE.Group();
  box(ruler, gold, 0, 0.29, 0, 0.10, 0.69, 0.035);
  for (let i = 0; i < 12; i++) {
    box(ruler, ink, -0.029, 0.02 + i * 0.05, 0.019, i % 2 ? 0.026 : 0.041, 0.008, 0.004);
  }

  const textbook = new THREE.Group();
  box(textbook, cream, 0, 0.16, 0, 0.35, 0.44, 0.08);
  for (const z of [-0.051, 0.051]) box(textbook, brick, 0, 0.16, z, 0.38, 0.47, 0.02);
  box(textbook, ink, -0.178, 0.16, 0, 0.03, 0.47, 0.10);
  box(textbook, gold, 0, 0.24, 0.063, 0.23, 0.035, 0.006);

  const bottle = new THREE.Group();
  part(bottle, new THREE.CylinderGeometry(0.09, 0.09, 0.37, 14), teal, 0, 0.13, 0);
  part(bottle, new THREE.CylinderGeometry(0.047, 0.09, 0.07, 14), teal, 0, 0.35, 0);
  part(bottle, new THREE.CylinderGeometry(0.057, 0.057, 0.055, 14), ink, 0, 0.41, 0);
  part(bottle, new THREE.CylinderGeometry(0.092, 0.092, 0.07, 14), cream, 0, 0.11, 0);

  const backpack = new THREE.Group();
  box(backpack, plum, 0, 0.12, 0, 0.32, 0.38, 0.15);
  box(backpack, ink, 0, 0.035, 0.09, 0.25, 0.14, 0.055);
  box(backpack, gold, 0, 0.09, 0.12, 0.21, 0.012, 0.008);
  part(backpack, new THREE.TorusGeometry(0.055, 0.014, 8, 14), ink, 0, 0.32, 0);

  const models = { ruler, textbook, bottle, backpack };
  const grip = new THREE.Group();
  paw.add(grip);
  for (const model of Object.values(models)) {
    model.position.set(0.075, 0.105, -0.09);
    model.rotation.set(-0.25, -0.35, 0.34);
    model.visible = false;
    grip.add(model);
  }
  let equipped;
  return {
    mount(hand) {
      const parent = hand ?? paw;
      if (grip.parent === parent) return;
      parent.add(grip);
      // The mascot's arm pivots at the shoulder. The overlay pivots at the paw.
      grip.position.set(0, hand ? -0.481 : 0, 0);
    },
    show(id) {
      if (equipped === id) return;
      if (models[equipped]) models[equipped].visible = false;
      if (models[id]) models[id].visible = true;
      equipped = id;
    },
    pose(progress, weaponId) {
      if (!(progress > 0 && progress < 1) || reducedMotion?.matches) {
        paw.position.copy(restPosition);
        paw.rotation.copy(restRotation);
        grip.rotation.set(0, 0, 0);
        return;
      }

      // The swing reaches its target halfway between windup and follow-through.
      const start = SWING_CONTACT - 0.14;
      const end = SWING_CONTACT + 0.14;
      const { windup, finish } = swings[weaponId] ?? swings.paw;
      const stroke = THREE.MathUtils.smoothstep(progress, start, end);
      const windupWeight = THREE.MathUtils.smoothstep(progress, 0, start) * (1 - stroke);
      const finishWeight = stroke * (1 - THREE.MathUtils.smoothstep(progress, end, 1));
      const offset = axis => windup[axis] * windupWeight + finish[axis] * finishWeight;
      paw.position.set(restPosition.x + offset(0), restPosition.y + offset(1), restPosition.z + offset(2));
      paw.rotation.set(restRotation.x + offset(3), restRotation.y + offset(4), restRotation.z + offset(5));
      // In chase view the mascot animates the arm, and the item turns at the wrist.
      if (grip.parent !== paw) grip.rotation.set(offset(3), offset(4), offset(5));
      else grip.rotation.set(0, 0, 0);
    },
  };
}
