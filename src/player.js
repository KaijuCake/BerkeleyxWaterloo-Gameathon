import * as THREE from 'three';

const BOX = new THREE.BoxGeometry(1, 1, 1);
const ROUND = new THREE.SphereGeometry(0.5, 10, 7);
const MANE = new THREE.DodecahedronGeometry(0.5);
const BEAR = { main: 0xf2b337, trim: 0x173a65, legs: 0x234a75, hands: 0xfff1d8, shoes: 0xd99031 };
const LION = { main: 0x262731, trim: 0xffc630, legs: 0x563221, hands: 0xd7a162, shoes: 0xc8894a };

function createOski(addPart, model) {
  const fur = 0x754629;
  const muzzle = 0xbf8d59;
  const nose = 0x30201b;
  addPart(model, ROUND, fur, 0.68, 0.55, 0.57, 0, 1.76, 0);
  for (const side of [-1, 1]) {
    addPart(model, ROUND, fur, 0.21, 0.22, 0.18, side * 0.265, 2.005, 0.015);
    addPart(model, ROUND, muzzle, 0.115, 0.13, 0.06, side * 0.269, 2.012, -0.06);
    addPart(model, ROUND, 0xffe9cb, 0.103, 0.115, 0.059, side * 0.135, 1.815, -0.255);
    addPart(model, BOX, nose, 0.039, 0.063, 0.025, side * 0.124, 1.81, -0.285);
    addPart(model, ROUND, muzzle, 0.24, 0.16, 0.17, side * 0.105, 1.685, -0.269);
  }
  addPart(model, ROUND, muzzle, 0.28, 0.15, 0.18, 0, 1.63, -0.273);
  addPart(model, BOX, nose, 0.11, 0.024, 0.018, 0, 1.64, -0.36);
  addPart(model, ROUND, nose, 0.124, 0.078, 0.076, 0, 1.73, -0.344);
}

function createKingWarrior(addPart, model) {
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
    box(model, outfit.main, 0.68, 0.59, 0.47, 0, 1.17, 0);
    box(model, outfit.trim, 0.69, 0.076, 0.48, 0, 0.915, 0);
    box(model, outfit.trim, 0.45, 0.07, 0.42, 0, 1.47, 0);
    if (outfit === LION) {
      box(model, outfit.trim, 0.69, 0.063, 0.48, 0, 1.032, 0);
      box(model, 0xe7d9b7, 0.68, 0.04, 0.474, 0, 1.095, 0);
    }
    buildHead(addPart, model);

    const limbs = [];
    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(side * 0.403, 1.41, 0);
      box(arm, outfit.main, 0.22, 0.44, 0.26, 0, -0.203, 0);
      box(arm, outfit.trim, 0.224, 0.08, 0.265, 0, -0.377, 0);
      box(arm, outfit.hands, 0.192, 0.147, 0.219, 0, -0.481, 0);
      const leg = new THREE.Group();
      leg.position.set(side * 0.178, 0.89, 0);
      box(leg, outfit.legs, 0.28, 0.71, 0.31, 0, -0.34, 0);
      box(leg, outfit.shoes, 0.31, 0.19, 0.45, 0, -0.765, -0.063);
      box(leg, outfit.trim, 0.31, 0.035, 0.45, 0, -0.873, -0.063);
      model.add(arm, leg);
      limbs.push({ arm, leg, side });
    }
    return { model, limbs };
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
      return active.limbs.find(({ side }) => side > 0).arm;
    },
    playAttack(index, duration) {
      attackPose = { index, elapsed: 0, duration: Math.max(0.2, duration) };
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
      if (distance > 0.0001 && !dodgePose) {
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
        if (attackPose) {
          const progress = attackPose.elapsed / attackPose.duration;
          const attackingSide = attackPose.index === 2 ? -1 : 1;
          let punch = 0;
          if (progress < 0.25) punch = -0.45 * progress / 0.25;
          else if (progress < 0.45) punch = -0.45 + 1.88 * (progress - 0.25) / 0.2;
          else punch = 1.43 * Math.max(0, (1 - progress) / 0.55);
          if (side === attackingSide) armSwing += punch;
          else if (attackPose.index === 4) armSwing -= 0.34 * Math.sin(progress * Math.PI);
        }
        if (dodgePose) {
          const progress = dodgePose.elapsed / dodgePose.duration;
          const pulse = Math.sin(progress * Math.PI);
          armSwing -= 0.58 * pulse;
          armSplay = side * (0.42 + Math.abs(dodgePose.side) * 0.28) * pulse;
          legSwing -= (side === (dodgePose.side < 0 ? -1 : 1) ? 1 : -1) * 0.34 * pulse;
        }
        arm.rotation.set(armSwing, 0, armSplay);
        leg.rotation.x = legSwing;
      }
    },
  };
}
