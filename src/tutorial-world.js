import * as THREE from 'three';
import { createVisionCone, shadowVision } from './vision-cone.js';
import { attackMotion } from './enemy-animation.js';

export const shadowAttack = { windup: 0.56, cooldown: 1.48, strike: 0.16, recovery: 0.50 };

export function poseShadow(enemy) {
  const sinceStrike = shadowAttack.cooldown - enemy.cooldown;
  let pose;
  if (!enemy.hit) {
    if (enemy.windup > 0) pose = { phase: 'windup', progress: 1 - enemy.windup / shadowAttack.windup };
    else if (sinceStrike < shadowAttack.strike) pose = { phase: 'strike', progress: sinceStrike / shadowAttack.strike };
    else if (sinceStrike < shadowAttack.strike + shadowAttack.recovery) {
      pose = { phase: 'recovery', progress: (sinceStrike - shadowAttack.strike) / shadowAttack.recovery };
    }
  }
  const { coil, reach } = attackMotion(pose);
  enemy.signal.visible = enemy.windup > 0;
  enemy.left.rotation.set(enemy.hit ? 0.42 : -0.58 * coil + 0.33 * reach, 0, -0.22 * coil);
  enemy.right.rotation.set(enemy.hit ? 0.42 : 0.94 * coil - 1.60 * reach, -0.38 * reach, 0.57 * coil);
  enemy.upper.rotation.set(enemy.hit ? -0.15 : -0.10 * coil + 0.24 * reach, -0.35 * coil + 0.36 * reach, 0);
  enemy.upper.position.z = -0.08 * coil + 0.18 * reach;
}

const box = new THREE.BoxGeometry(1, 1, 1);
const material = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.78 });
const glow = (color) => new THREE.MeshBasicMaterial({ color });

function block(parent, surface, width, height, depth, x, y, z) {
  const mesh = new THREE.Mesh(box, surface);
  mesh.scale.set(width, height, depth);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

export function createTutorialWorld(scene, map, player, points) {
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);
  const place = ({ x, z }) => {
    const group = new THREE.Group();
    group.position.set(x, map.heightAt(x, z), z);
    root.add(group);
    return group;
  };

  const gate = place(points.gate);
  gate.rotation.y = map.group.getObjectByName('Sather Gate')?.rotation.y ?? 0;
  const stone = material(0xc0ad8f);
  const portal = new THREE.Group();
  const portalMaterial = new THREE.MeshBasicMaterial({ color: 0xa096ff, transparent: true, opacity: 0.86 });
  const edge = new THREE.Mesh(new THREE.TorusGeometry(2.24, 0.15, 7, 48), portalMaterial);
  const outer = new THREE.Mesh(new THREE.TorusGeometry(2.56, 0.048, 5, 32, Math.PI * 1.65), glow(0xacecff));
  const core = new THREE.Mesh(new THREE.CircleGeometry(2.23, 40), new THREE.MeshBasicMaterial({
    color: 0x15102b, transparent: true, opacity: 0.94, side: THREE.DoubleSide,
  }));
  core.position.z = -0.08;
  const swirl = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(0.58 + i * 0.47, 0.045, 5, 27, 3.5), glow(i === 1 ? 0xb192f1 : 0x695aff));
    mesh.rotation.z = i * 1.7;
    mesh.position.z = 0.08;
    swirl.add(mesh);
  }
  portal.add(core, edge, outer, swirl);
  portal.position.set(0, 2.95, 0.45);
  portal.scale.x = 0.86;
  portal.visible = false;
  gate.add(portal);

  const chest = place(points.chest);
  chest.rotation.y = -0.24;
  const wood = material(0x695035);
  const iron = material(0xa88950);
  block(chest, wood, 1.6, 0.56, 1.15, 0, 0.56, 0);
  block(chest, iron, 1.65, 0.12, 1.2, 0, 0.34, 0);
  const lid = new THREE.Group();
  lid.position.set(0, 0.86, -0.55);
  block(lid, wood, 1.62, 0.2, 1.13, 0, 0.06, 0.55);
  for (const x of [-0.56, 0.56]) block(lid, iron, 0.11, 0.21, 1.18, x, 0.08, 0.55);
  block(lid, glow(0xffdc8c), 0.22, 0.24, 0.11, 0, -0.06, 1.13);
  chest.add(lid);
  const chestLight = new THREE.PointLight(0xffc27d, 18, 10, 2);
  chestLight.position.set(0, 1.2, 0.3);
  chest.add(chestLight);

  const safe = place(points.safe);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(5.2, 0.085, 6, 52), glow(0xffce7e));
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.58;
  safe.add(halo);
  const safeLight = new THREE.PointLight(0xffc888, 50, 25, 2);
  safeLight.position.y = 4.4;
  safe.add(safeLight);
  for (const rotation of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
    const x = Math.cos(rotation) * 5.2;
    const z = Math.sin(rotation) * 5.2;
    block(safe, stone, 0.35, 1.15, 0.35, x, 0.8, z);
    block(safe, glow(0xffd67c), 0.29, 0.34, 0.29, x, 1.54, z);
  }

  const beacon = new THREE.Group();
  const beaconRing = new THREE.Mesh(new THREE.TorusGeometry(1.24, 0.065, 6, 30), glow(0x91f1df));
  beaconRing.rotation.x = -Math.PI / 2;
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.37), glow(0xa1f6df));
  beacon.add(beaconRing, crystal);
  root.add(beacon);

  const weapon = new THREE.Group();
  block(weapon, material(0x8c7451), 0.105, 0.3, 0.12, 0, 0.06, 0);
  block(weapon, material(0xadced1), 0.105, 0.95, 0.14, 0, 0.66, 0);
  block(weapon, glow(0x95f3dc), 0.09, 0.53, 0.025, 0, 0.74, -0.078);
  weapon.visible = false;
  player.group.add(weapon);

  const dustGeometry = new THREE.BufferGeometry();
  const dustCoordinates = [];
  let random = 31;
  const fraction = () => {
    random = (random * 48271) % 2147483647;
    return random / 2147483647;
  };
  for (let i = 0; i < 370; i++) {
    const x = -300 + fraction() * 450;
    const z = -175 + fraction() * 390;
    dustCoordinates.push(x, map.heightAt(x, z) + fraction() * 21, z);
  }
  dustGeometry.setAttribute('position', new THREE.Float32BufferAttribute(dustCoordinates, 3));
  const dust = new THREE.Points(dustGeometry, new THREE.PointsMaterial({
    color: 0xc0a8de, size: 0.22, transparent: true, opacity: 0.62, depthWrite: false,
  }));
  root.add(dust);

  const enemies = points.enemies.map((point, index) => {
    const group = place(point);
    const model = new THREE.Group();
    group.add(model);
    const body = material(0x2c243e);
    const eyes = glow(0xf4aaff);
    const upper = new THREE.Group();
    upper.position.y = 0.70;
    model.add(upper);
    const torso = block(upper, body, 0.83, 0.94, 0.5, 0, 0.47, 0);
    block(upper, body, 0.58, 0.61, 0.54, 0, 1.25, 0.055);
    block(upper, eyes, 0.39, 0.13, 0.029, 0, 1.322, 0.331);
    const [left, right] = [-1, 1].map(side => {
      const arm = new THREE.Group();
      arm.position.set(side * 0.49, 0.88, 0);
      upper.add(arm);
      block(arm, body, 0.24, 0.78, 0.28, side * 0.05, -0.36, 0);
      return arm;
    });
    for (const x of [-0.23, 0.23]) block(model, body, 0.25, 0.71, 0.34, x, 0.355, 0);
    const signal = new THREE.Mesh(new THREE.TorusGeometry(0.83, 0.05, 5, 22), glow(0xff8d91));
    signal.rotation.x = -Math.PI / 2;
    signal.position.y = 0.48;
    group.add(signal);
    group.visible = false;
    signal.visible = false;
    const profile = shadowVision[index];
    const field = createVisionCone('Shadow ' + (index + 1) + ' field of view', 16, 5);
    root.add(field.mesh);
    return { group, model, body, eyes, upper, torso, left, right, signal, field, profile, clue: null,
      origin: point, hp: 24, cooldown: 0, hit: 0, defeat: 0, heavy: false };
  });

  return { root, portal, outer, swirl, chest, lid, chestLight, safe, beacon, crystal, weapon, dust, enemies };
}
