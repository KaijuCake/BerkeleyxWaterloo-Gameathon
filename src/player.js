import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const BOX = new THREE.BoxGeometry(1, 1, 1);
const ROUND = new THREE.SphereGeometry(0.5, 10, 7);
const MANE = new THREE.DodecahedronGeometry(0.5);
const SOFT_ROUND = new THREE.SphereGeometry(0.5, 24, 16);
const SOFT_BOX = new RoundedBoxGeometry(1, 1, 1, 2, 0.29);
const BEAR = { main: 0xeeb94b, trim: 0x153450, legs: 0x315574, hands: 0xfff1d8, shoes: 0x9a6439 };
const LION = { main: 0x262731, trim: 0xffc630, legs: 0x563221, hands: 0xd7a162, shoes: 0xc8894a };

const SWEATER = new THREE.LatheGeometry([
  [0, -0.5], [0.38, -0.5], [0.44, -0.45], [0.48, -0.31], [0.495, -0.08],
  [0.5, 0.20], [0.49, 0.33], [0.472, 0.41], [0.34, 0.48], [0.27, 0.5], [0, 0.5],
].map(([radius, height]) => new THREE.Vector2(radius, height)), 24);

const RIBBING = new THREE.LatheGeometry([
  [0, -0.5], [0.45, -0.5], [0.48, -0.4], [0.5, -0.22],
  [0.5, 0.25], [0.48, 0.4], [0.45, 0.5], [0, 0.5],
].map(([radius, height]) => new THREE.Vector2(radius, height)), 24);

const SMILE = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
  [-0.126, 1.654, -0.346], [-0.094, 1.626, -0.355], [0, 1.611, -0.365],
  [0.094, 1.626, -0.355], [0.126, 1.654, -0.346],
].map(([x, y, z]) => new THREE.Vector3(x, y, z))), 20, 0.009, 7, false);

const BLOCK_C = (() => {
  const outline = new THREE.Shape([
    [-0.22, -0.5], [-0.43, -0.29], [-0.43, 0.29], [-0.22, 0.5], [0.24, 0.5],
    [0.43, 0.31], [0.43, 0.18], [0.21, 0.18], [0.21, 0.26], [0.13, 0.32],
    [-0.13, 0.32], [-0.21, 0.24], [-0.21, -0.24], [-0.13, -0.32], [0.13, -0.32],
    [0.21, -0.26], [0.21, -0.18], [0.43, -0.18], [0.43, -0.31], [0.24, -0.5],
  ].map(([x, y]) => new THREE.Vector2(x, y)));
  const geometry = new THREE.ShapeGeometry(outline);
  const points = geometry.getAttribute('position');
  for (let i = 0; i < points.count; i++) points.setZ(i, -(points.getX(i) ** 2));
  geometry.computeVertexNormals();
  return geometry;
})();

const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const IDLE_GRIP = new THREE.Vector3(0.30, 0.91, -0.28).normalize();

// Each pose specifies shoulder direction, blade direction, torso yaw, and torso pitch.
const SWINGS = [
  [[0.86, 0.12, 0.48, 0.57, 0.79, 0.23, -0.32, -0.06],
    [0.27, -0.12, -0.94, -0.72, 0.48, -0.54, 0.24, -0.13],
    [-0.70, -0.29, -0.65, -0.87, -0.35, -0.22, 0.48, -0.22]],
  [[-0.65, -0.08, -0.76, -0.82, 0.39, -0.27, 0.31, -0.06],
    [0.25, 0.10, -0.96, 0.88, 0.28, -0.49, -0.20, -0.11],
    [0.87, -0.14, -0.44, 0.93, 0.17, -0.25, -0.44, -0.15]],
  [[0.64, -0.75, 0.14, 0.71, -0.40, 0.56, -0.27, -0.24],
    [0.34, 0.28, -0.90, -0.12, 0.88, -0.47, 0.15, 0.09],
    [-0.38, 0.72, -0.53, -0.59, 0.73, -0.27, 0.38, 0.15]],
  [[0.47, 0.85, 0.22, 0.25, 0.72, 0.67, -0.18, 0.19],
    [0.17, 0.07, -0.98, 0.03, 0.18, -0.98, 0.04, -0.26],
    [0.29, -0.67, -0.69, 0.24, -0.14, -0.96, 0.23, -0.33]],
];
const READY = [0, -1, 0, ...IDLE_GRIP, 0, 0];

export function createOski(addPart, model) {
  const fur = 0x805131;
  const ear = 0xbc8657;
  const muzzle = 0xd5a272;
  const nose = 0x35221c;
  const round = (color, w, h, d, x, y, z) => addPart(model, SOFT_ROUND, color, w, h, d, x, y, z);

  round(fur, 0.39, 0.24, 0.35, 0, 1.48, 0);
  round(fur, 0.685, 0.58, 0.545, 0, 1.764, -0.008);
  // Oski's blue-and-gold rally cap has a soft crown, a low visor and a top button.
  addPart(model, ROUND, BEAR.trim, 0.51, 0.22, 0.45, 0, 1.971, -0.025);
  addPart(model, ROUND, 0x2d537b, 0.40, 0.045, 0.33, 0, 1.952, -0.193);
  addPart(model, ROUND, BEAR.main, 0.053, 0.034, 0.053, 0, 2.082, -0.025);
  addPart(model, ROUND, BEAR.main, 0.076, 0.077, 0.02, 0, 2.005, -0.239);
  for (const side of [-1, 1]) {
    round(fur, 0.217, 0.225, 0.164, side * 0.265, 1.999, 0.026).rotation.z = side * -0.22;
    round(ear, 0.129, 0.139, 0.053, side * 0.269, 2.013, -0.045).rotation.z = side * -0.22;
    round(0xffedcf, 0.108, 0.105, 0.053, side * 0.122, 1.847, -0.25).rotation.z = side * -0.16;
    round(nose, 0.043, 0.065, 0.022, side * 0.117, 1.846, -0.276);
    round(0x563623, 0.137, 0.036, 0.052, side * 0.132, 1.921, -0.219).rotation.z = side * -0.18;
  }
  round(muzzle, 0.373, 0.218, 0.199, 0, 1.665, -0.274);
  round(nose, 0.132, 0.087, 0.074, 0, 1.735, -0.35);
  addPart(model, SMILE, nose, 1, 1, 1, 0, 0, 0);
}

function createOskiSweater(addPart, upper) {
  addPart(upper, SWEATER, BEAR.main, 0.68, 0.59, 0.475, 0, 1.17, 0);
  addPart(upper, RIBBING, BEAR.trim, 0.646, 0.088, 0.45, 0, 0.914, 0);
  addPart(upper, RIBBING, BEAR.trim, 0.409, 0.074, 0.341, 0, 1.463, 0);
  addPart(upper, BLOCK_C, BEAR.trim, 0.25, 0.25, 0.049, 0, 1.224, -0.245).rotation.y = Math.PI;
  addPart(upper, BLOCK_C, BEAR.trim, 0.32, 0.32, 0.057, 0, 1.21, 0.245);
  for (const side of [-1, 1]) {
    addPart(upper, SOFT_ROUND, BEAR.main, 0.219, 0.211, 0.248, side * 0.303, 1.347, 0);
  }
}

function dressOskiLimbs(addPart, arm, leg) {
  addPart(arm, SOFT_BOX, BEAR.main, 0.224, 0.447, 0.258, 0, -0.199, 0);
  addPart(arm, SOFT_BOX, BEAR.trim, 0.224, 0.09, 0.265, 0, -0.386, 0);
  addPart(arm, SOFT_BOX, BEAR.hands, 0.192, 0.147, 0.219, 0, -0.481, 0);
  addPart(leg, SOFT_BOX, BEAR.legs, 0.28, 0.73, 0.31, 0, -0.339, 0);
  addPart(leg, SOFT_BOX, BEAR.shoes, 0.31, 0.178, 0.45, 0, -0.766, -0.063);
  addPart(leg, SOFT_BOX, BEAR.trim, 0.31, 0.052, 0.45, 0, -0.864, -0.063);
}

export function createKingWarrior(addPart, model) {
  const mane = 0x733c27;
  const fur = 0xddab70;
  const gold = LION.trim;
  const lens = 0x1d2731;
  addPart(model, MANE, mane, 0.91, 0.82, 0.66, 0, 1.75, 0.057);
  addPart(model, MANE, 0x8a4d2c, 0.28, 0.27, 0.45, -0.06, 2.067, 0.064).rotation.z = -0.23;
  addPart(model, ROUND, fur, 0.64, 0.52, 0.48, 0, 1.774, -0.129);
  for (const side of [-1, 1]) {
    addPart(model, ROUND, fur, 0.18, 0.2, 0.17, side * 0.32, 1.943, -0.077);
    addPart(model, ROUND, 0xf0c38b, 0.25, 0.17, 0.2, side * 0.102, 1.696, -0.327);
    addPart(model, BOX, gold, 0.066, 0.09, 0.38, side * 0.325, 1.857, -0.154);
    addPart(model, BOX, lens, 0.212, 0.095, 0.02, side * 0.125, 1.845, -0.405);
    addPart(model, BOX, 0x647681, 0.07, 0.022, 0.012, side * 0.125 - 0.025, 1.87, -0.418);
  }
  addPart(model, ROUND, 0xf0c38b, 0.29, 0.15, 0.19, 0, 1.601, -0.294);
  addPart(model, BOX, 0x552c21, 0.15, 0.038, 0.02, 0, 1.627, -0.385);
  addPart(model, ROUND, 0xb46a62, 0.12, 0.071, 0.08, 0, 1.733, -0.407);
  addPart(model, BOX, gold, 0.61, 0.151, 0.065, 0, 1.846, -0.362);
  addPart(model, BOX, gold, 0.08, 0.07, 0.055, 0, 1.913, -0.37);
}

export function createPlayer(reducedMotion) {
  const group = new THREE.Group();
  group.name = 'Campus player';
  const materials = new Map();
  function addPart(parent, geometry, color, width, height, depth, x, y, z) {
    if (!materials.has(color)) materials.set(color, new THREE.MeshLambertMaterial({ color }));
    const part = new THREE.Mesh(geometry, materials.get(color));
    part.scale.set(width, height, depth);
    part.position.set(x, y, z);
    parent.add(part);
    return part;
  }

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.56, 20),
    new THREE.MeshBasicMaterial({ color: 0x383326, transparent: true, opacity: 0.23, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;

  function createMascot(name, outfit, buildHead) {
    const model = new THREE.Group();
    model.name = name;
    group.add(model);
    const box = (parent, color, w, h, d, x, y, z) => addPart(parent, BOX, color, w, h, d, x, y, z);
    const torso = new THREE.Group();
    const upper = new THREE.Group();
    torso.position.y = 0.89;
    upper.position.y = -0.89;
    torso.add(upper);
    model.add(torso);
    if (outfit === BEAR) {
      createOskiSweater(addPart, upper);
    } else {
      box(upper, outfit.main, 0.68, 0.59, 0.47, 0, 1.17, 0);
      box(upper, outfit.trim, 0.69, 0.076, 0.48, 0, 0.915, 0);
      box(upper, outfit.trim, 0.45, 0.07, 0.42, 0, 1.47, 0);
      box(upper, outfit.trim, 0.69, 0.063, 0.48, 0, 1.032, 0);
      box(upper, 0xe7d9b7, 0.68, 0.04, 0.474, 0, 1.095, 0);
    }
    buildHead(addPart, upper);

    const limbs = [];
    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(side * 0.403, 1.41, 0);
      const leg = new THREE.Group();
      leg.position.set(side * 0.178, 0.89, 0);
      if (outfit === BEAR) {
        dressOskiLimbs(addPart, arm, leg);
      } else {
        box(arm, outfit.main, 0.22, 0.44, 0.26, 0, -0.203, 0);
        box(arm, outfit.trim, 0.224, 0.08, 0.265, 0, -0.377, 0);
        box(arm, outfit.hands, 0.192, 0.147, 0.219, 0, -0.481, 0);
        box(leg, outfit.legs, 0.28, 0.71, 0.31, 0, -0.34, 0);
        box(leg, outfit.shoes, 0.31, 0.19, 0.45, 0, -0.765, -0.063);
        box(leg, outfit.trim, 0.31, 0.035, 0.45, 0, -0.873, -0.063);
      }
      const hand = new THREE.Group();
      hand.position.y = -0.481;
      hand.name = side > 0 ? 'Right weapon grip' : 'Left hand';
      arm.add(hand);
      upper.add(arm);
      model.add(leg);
      limbs.push({ arm, leg, hand, side });
    }
    return { model, torso, limbs, right: limbs[1] };
  }

  const mascots = {
    oski: createMascot('Oski', BEAR, createOski),
    'king-warrior': createMascot('King Warrior', LION, createKingWarrior),
  };
  let active = mascots.oski;
  mascots['king-warrior'].model.visible = false;
  let phase = 0;
  let attackPose = null;
  let dodgePose = null;
  const armDirection = new THREE.Vector3();
  const bladeDirection = new THREE.Vector3();
  const bladeRotation = new THREE.Quaternion();
  const sample = new Float32Array(READY.length);
  return {
    group,
    shadow,
    select(id) {
      active.model.visible = false;
      active = mascots[id];
      active.model.visible = true;
      attackPose = null;
      dodgePose = null;
    },
    utilityHand() { return active.limbs[0].arm; },
    weaponHand() {
      return active.right.hand;
    },
    get attackIndex() { return attackPose?.index; },
    get swinging() {
      if (!attackPose) return false;
      const { elapsed, impact } = attackPose;
      return elapsed >= impact * 0.64 && elapsed <= impact + 0.14;
    },
    playAttack(index, duration, impact) {
      attackPose = { index, elapsed: 0, duration, impact };
      dodgePose = null;
    },
    playDodge(side, duration) {
      attackPose = null;
      dodgePose = { side, elapsed: 0, duration: Math.max(0.16, duration) };
    },
    clearCombatPose() {
      attackPose = null;
      dodgePose = null;
    },
    update(dx, dz, dt) {
      const distance = Math.hypot(dx, dz);
      if (distance > 0.0001 && !dodgePose && !attackPose) {
        const target = Math.atan2(-dx, -dz);
        const turn = Math.atan2(Math.sin(target - group.rotation.y), Math.cos(target - group.rotation.y));
        group.rotation.y += turn * (reducedMotion ? 1 : Math.min(1, dt * 16));
      }
      if (attackPose) {
        attackPose.elapsed += dt;
        if (attackPose.elapsed >= attackPose.duration) attackPose = null;
      }
      if (dodgePose) {
        dodgePose.elapsed += dt;
        if (dodgePose.elapsed >= dodgePose.duration) dodgePose = null;
      }
      phase = (phase + distance * 5) % (2 * Math.PI);
      const stride = distance > 0.0001 && !reducedMotion ? 0.49 * Math.sin(phase) : 0;
      for (const { arm, leg, side } of active.limbs) {
        let armSwing = stride * side * 0.8;
        let armSplay = 0;
        let legSwing = -stride * side;
        if (dodgePose) {
          const pulse = Math.sin(dodgePose.elapsed / dodgePose.duration * Math.PI);
          armSwing -= 0.58 * pulse;
          armSplay = side * (0.42 + Math.abs(dodgePose.side) * 0.28) * pulse;
          legSwing -= (side === (dodgePose.side < 0 ? -1 : 1) ? 1 : -1) * 0.34 * pulse;
        }
        arm.rotation.set(armSwing, 0, armSplay);
        leg.rotation.x = legSwing;
      }
      active.torso.rotation.set(0, 0, 0);
      const { arm, hand } = active.right;
      bladeRotation.setFromUnitVectors(UP, IDLE_GRIP);
      if (attackPose) {
        const { index, elapsed, duration, impact } = attackPose;
        const [windup, contact, follow] = SWINGS[index - 1];
        const windupEnd = impact * 0.62;
        const followEnd = impact + (duration - impact) * 0.3;
        const [from, to, start, end] = elapsed < windupEnd ? [READY, windup, 0, windupEnd]
          : elapsed < impact ? [windup, contact, windupEnd, impact]
          : elapsed < followEnd ? [contact, follow, impact, followEnd]
          : [follow, READY, followEnd, duration];
        const progress = (elapsed - start) / (end - start);
        const eased = progress * progress * (3 - 2 * progress);
        for (let i = 0; i < sample.length; i++) sample[i] = THREE.MathUtils.lerp(from[i], to[i], eased);
        armDirection.set(sample[0], sample[1], sample[2]).normalize();
        bladeDirection.set(sample[3], sample[4], sample[5]).normalize();
        arm.quaternion.setFromUnitVectors(DOWN, armDirection);
        bladeRotation.setFromUnitVectors(UP, bladeDirection);
        const bodyMotion = reducedMotion ? 0.55 : 1;
        active.torso.rotation.set(sample[7] * bodyMotion, sample[6] * bodyMotion, 0);
        active.limbs[0].arm.rotation.z = sample[6] * 0.8;
      }
      hand.quaternion.copy(arm.quaternion).invert().multiply(bladeRotation);
    },
  };
}
