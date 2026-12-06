import { createVisionCone } from './vision-cone.js';
import * as THREE from 'three';
import { vision } from './rival.js';
import { attackMotion } from './enemy-animation.js';
import { createKingWarrior, createOski } from './player.js';

const modes = {
  patrol: { label: 'Patrolling', color: '#a7d6fa' },
  sound: { label: 'Heard footsteps', color: '#ffd280' },
  pursuit: { label: 'Sees you', color: '#ff796f' },
  track: { label: 'Tracking', color: '#f6af73' },
  search: { label: 'Searching', color: '#edbaef' },
  stun: { label: 'Stunned', color: '#8fe4dd' },
  windup: { label: 'Winding up', color: '#ffcb71' },
  strike: { label: 'Tagging', color: '#ff796f' },
  recovery: { label: 'Recovering', color: '#eebda4' },
};

function activity(rival, stunned, pose) {
  if (stunned) return modes.stun;
  if (pose && pose.phase !== 'idle' && modes[pose.phase]) return modes[pose.phase];
  if (rival.spotted) return modes.pursuit;
  if (rival.state === 'search') return modes.search;
  if (rival.clue?.source === 'sound') return modes.sound;
  return rival.clue ? modes.track : modes.patrol;
}

function makeNameplate() {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 120;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, toneMapped: false, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.name = 'Rival nameplate';
  sprite.center.set(0.5, 0);
  sprite.position.y = 2.01;
  let previous = null;
  let previousName;
  function draw(mode, name) {
    if (previous === mode && previousName === name) return;
    previous = mode;
    previousName = name;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(17,23,36,.94)';
    ctx.beginPath();
    ctx.roundRect(2, 2, 380, 104, 19);
    ctx.fill();
    ctx.strokeStyle = mode.color;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(183, 105);
    ctx.lineTo(201, 105);
    ctx.lineTo(192, 118);
    ctx.fillStyle = mode.color;
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = mode.color;
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.fillText(name.toUpperCase() + ' · RIVAL', 192, 40);
    ctx.fillStyle = 'white';
    ctx.font = 'bold 42px system-ui, sans-serif';
    ctx.fillText(mode.label, 192, 87);
    texture.needsUpdate = true;
  }
  return { sprite, draw };
}

function makeMascot(body, fur) {
  const cloth = (color, emissive = 0x000000) => new THREE.MeshStandardMaterial({ color, emissive, roughness: 0.8 });
  const jacket = cloth(0x4f4991, 0x16132c);
  const sleeve = cloth(0xebd9b8, 0x1f1b13);
  const denim = cloth(0x34384f, 0x0d0e19);
  const backpack = cloth(0xac5f35, 0x231307);
  const stripe = cloth(0xffbd61, 0x583314);
  const ball = new THREE.SphereGeometry(1, 16, 12);
  const box = new THREE.BoxGeometry();
  function part(parent, material, x, y, z, sx, sy, sz, geometry = ball) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const head = new THREE.Group();
  head.position.set(0, 1.63, 0.02);
  body.add(head);
  const finishes = new Map();
  function headPart(parent, geometry, color, w, h, d, x, y, z) {
    if (!finishes.has(color)) finishes.set(color, cloth(color));
    return part(parent, finishes.get(color), x, y - 1.76, z, w, h, d, geometry);
  }
  for (const [name, build] of [['King Warrior', createKingWarrior], ['Oski', createOski]]) {
    const face = new THREE.Group();
    face.name = name;
    face.rotation.y = Math.PI;
    face.scale.setScalar(0.82);
    build(headPart, face);
    head.add(face);
  }
  function selectOpponent(playerName) {
    const lion = playerName === 'Oski';
    head.getObjectByName('King Warrior').visible = lion;
    head.getObjectByName('Oski').visible = !lion;
    jacket.color.setHex(lion ? 0x262731 : 0x173a65);
    stripe.color.setHex(lion ? 0xffc630 : 0xf2b337);
    fur.color.setHex(lion ? 0xddab70 : 0x754629);
    return lion ? 'King Warrior' : 'Oski';
  }
  part(body, jacket, 0, 1.11, 0, 0.292, 0.341, 0.199);
  part(body, stripe, 0, 0.854, 0, 0.245, 0.065, 0.169);
  part(body, jacket, 0, 1.37, -0.06, 0.239, 0.117, 0.19);
  part(body, stripe, 0, 1.104, 0.193, 0.017, 0.384, 0.023, box);
  part(body, backpack, 0, 1.12, -0.195, 0.242, 0.306, 0.159);
  part(body, backpack, 0, 1.029, -0.29, 0.18, 0.131, 0.078);
  part(body, stripe, 0, 1.049, -0.359, 0.22, 0.035, 0.017, box);
  const limbs = [];
  for (const side of [-1, 1]) {
    part(body, backpack, side * 0.173, 1.23, 0.11, 0.037, 0.183, 0.041).rotation.z = side * 0.10;
    const leg = new THREE.Group();
    leg.position.set(side * 0.128, 0.82, 0);
    body.add(leg);
    part(leg, denim, 0, -0.342, 0, 0.112, 0.37, 0.122);
    part(leg, sleeve, 0, -0.74, 0.068, 0.125, 0.071, 0.185);
    part(leg, jacket, 0, -0.696, 0.052, 0.119, 0.087, 0.171);
    const arm = new THREE.Group();
    arm.name = side > 0 ? 'Right shoulder' : 'Left shoulder';
    arm.position.set(side * 0.248, 1.295, 0);
    body.add(arm);
    part(arm, sleeve, side * 0.045, -0.19, 0, 0.099, 0.235, 0.105);
    part(arm, jacket, side * 0.05, -0.365, 0, 0.09, 0.081, 0.095);
    part(arm, fur, side * 0.05, -0.44, 0.016, 0.081, 0.097, 0.082);
    limbs.push({ leg, arm, side });
  }
  const upper = new THREE.Group();
  upper.name = 'Rival upper body';
  upper.position.y = 0.83;
  const upperParts = body.children.filter(part => !limbs.some(({ leg }) => part === leg));
  body.add(upper);
  for (const part of upperParts) upper.attach(part);
  return { limbs, head, upper, selectOpponent };
}

export function makeRivalAvatar(scene, playerFur) {
  const fur = playerFur.clone();
  const group = new THREE.Group();
  group.name = 'Campus rival';
  const body = new THREE.Group();
  const plate = makeNameplate();
  group.add(body, plate.sprite);
  const { limbs, head, upper, selectOpponent } = makeMascot(body, fur);
  let rivalName = selectOpponent('Oski');
  const field = createVisionCone('Rival field of view');
  const cone = field.mesh;
  group.visible = cone.visible = false;
  scene.add(group, cone);
  let phase = 0;
  const furGlow = fur.emissive.clone();
  const stunGlow = new THREE.Color(0x75cebc);
  return {
    group, cone,
    head,
    selectOpponent(playerName) { rivalName = selectOpponent(playerName); },
    get identifiable() { return group.visible && plate.sprite.visible; },
    update(rival, world, moved, elapsed, { present, viewer, stunned = false, recoil = 0, reducedMotion = false, sneaking = false }) {
      group.visible = present;
      if (!present) { cone.visible = plate.sprite.visible = false; return; }
      group.position.set(rival.x, world.height(rival.x, rival.z), rival.z);
      group.rotation.y = rival.yaw;
      const gap = viewer ? Math.hypot(rival.x - viewer.x, rival.z - viewer.z) : Infinity;
      const inSight = gap < 45 && world.clearSight(rival, viewer);
      plate.sprite.visible = inSight && gap < 33;
      const pose = stunned ? null : group.userData.attackPose;
      const { coil, reach } = attackMotion(pose);
      const mode = activity(rival, stunned, pose);
      if (plate.sprite.visible) {
        plate.draw(mode, rivalName);
        const height = Math.min(gap * 0.079, 2.4);
        plate.sprite.scale.set(height * 3.2, height, 1);
        plate.sprite.material.opacity = THREE.MathUtils.clamp((33 - gap) / 4, 0, 1);
      }
      phase += moved * 4.8;
      const stride = moved ? Math.sin(phase) * (1 - Math.max(coil, reach)) : 0;
      for (const { leg, arm, side } of limbs) {
        leg.rotation.x = side * stride * 0.55;
        const tagging = side > 0;
        arm.rotation.x = stunned ? -0.6 : -side * stride * 0.50 +
          (tagging ? 0.77 * coil - 1.71 * reach : -0.83 * coil + 0.40 * reach);
        arm.rotation.z = stunned ? side * 0.38 : side * (0.08 + coil * (tagging ? 0.68 : 0.21));
        arm.rotation.y = tagging ? 0.36 * coil - 0.32 * reach : 0;
      }
      const reaction = Math.min(1, recoil / 0.23);
      fur.emissive.copy(furGlow).lerp(stunGlow, reaction * reaction);
      upper.position.y = 0.83 + (stunned ? -0.07 : Math.abs(stride) * 0.035 - coil * 0.08);
      upper.position.z = -0.08 * coil + 0.17 * reach;
      upper.rotation.set(-0.14 * coil + 0.30 * reach - (reducedMotion ? 0 : reaction * 0.35), -0.47 * coil + 0.40 * reach, coil * 0.085);
      head.rotation.x = stunned ? 0.48 : (rival.spotted ? 0.09 : 0) - upper.rotation.x * 0.6;
      head.rotation.y = -upper.rotation.y * 0.68;
      head.rotation.z = stunned ? 0.21 : 0;
      field.update(inSight && !stunned, elapsed, rival, rival.yaw, group.position.y + 1.58,
        sneaking ? vision.sneakRange : vision.range, vision.halfAngle, mode.color, world);
    },
  };
}
