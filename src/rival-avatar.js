import * as THREE from 'three';
import { vision } from './rival.js';

const modes = {
  patrol: { label: 'Patrolling', color: '#a7d6fa' },
  sound: { label: 'Heard footsteps', color: '#ffd280' },
  pursuit: { label: 'Sees you', color: '#ff796f' },
  track: { label: 'Tracking', color: '#f6af73' },
  search: { label: 'Searching', color: '#edbaef' },
  stun: { label: 'Stunned', color: '#8fe4dd' },
};

function activity(rival, stunned) {
  if (stunned) return modes.stun;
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
  function draw(mode) {
    if (previous === mode) return;
    previous = mode;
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
    ctx.fillText('RIVAL', 192, 40);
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
  const eye = cloth(0x211e25);
  const muzzle = cloth(0xe9be87);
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
  part(head, fur, 0, 0, 0, 0.246, 0.224, 0.212);
  part(head, muzzle, 0, -0.055, 0.19, 0.129, 0.088, 0.092);
  part(head, eye, 0, -0.003, 0.268, 0.054, 0.036, 0.03);
  part(body, jacket, 0, 1.11, 0, 0.292, 0.341, 0.199);
  part(body, stripe, 0, 0.854, 0, 0.245, 0.065, 0.169);
  part(body, jacket, 0, 1.37, -0.06, 0.239, 0.117, 0.19);
  part(body, stripe, 0, 1.104, 0.193, 0.017, 0.384, 0.023, box);
  part(body, backpack, 0, 1.12, -0.195, 0.242, 0.306, 0.159);
  part(body, backpack, 0, 1.029, -0.29, 0.18, 0.131, 0.078);
  part(body, stripe, 0, 1.049, -0.359, 0.22, 0.035, 0.017, box);
  const limbs = [];
  for (const side of [-1, 1]) {
    part(head, fur, side * 0.199, 0.173, 0.006, 0.091, 0.092, 0.055);
    part(head, backpack, side * 0.203, 0.176, 0.052, 0.05, 0.05, 0.019);
    part(head, eye, side * 0.093, 0.036, 0.192, 0.030, 0.036, 0.026);
    part(head, sleeve, side * 0.093 - 0.006, 0.047, 0.215, 0.010, 0.011, 0.007);
    part(body, backpack, side * 0.173, 1.23, 0.11, 0.037, 0.183, 0.041).rotation.z = side * 0.10;
    const leg = new THREE.Group();
    leg.position.set(side * 0.128, 0.82, 0);
    body.add(leg);
    part(leg, denim, 0, -0.342, 0, 0.112, 0.37, 0.122);
    part(leg, sleeve, 0, -0.74, 0.068, 0.125, 0.071, 0.185);
    part(leg, jacket, 0, -0.696, 0.052, 0.119, 0.087, 0.171);
    const arm = new THREE.Group();
    arm.position.set(side * 0.248, 1.295, 0);
    body.add(arm);
    part(arm, sleeve, side * 0.045, -0.19, 0, 0.099, 0.235, 0.105);
    part(arm, jacket, side * 0.05, -0.365, 0, 0.09, 0.081, 0.095);
    part(arm, fur, side * 0.05, -0.44, 0.016, 0.081, 0.097, 0.082);
    limbs.push({ leg, arm, side });
  }
  return { limbs, head };
}

export function makeRivalAvatar(scene, fur) {
  const group = new THREE.Group();
  group.name = 'Campus rival';
  const body = new THREE.Group();
  const plate = makeNameplate();
  group.add(body, plate.sprite);
  const { limbs, head } = makeMascot(body, fur);
  const rays = 24, rings = 8;
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array((rays + 1) * (rings + 1) * 3), 3);
  positions.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', positions);
  const indices = [], outlineIndices = [];
  for (let ray = 0; ray < rays; ray++) {
    for (let i = 0; i < rings; i++) {
      const a = ray * (rings + 1) + i, b = a + rings + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
      if (ray === 0) outlineIndices.push(a, a + 1);
      if (ray === rays - 1) outlineIndices.push(b, b + 1);
      if (i === rings - 1) outlineIndices.push(a + 1, b + 1);
    }
  }
  geometry.setIndex(indices);
  const cone = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  const outlineGeometry = new THREE.BufferGeometry();
  outlineGeometry.setAttribute('position', positions);
  outlineGeometry.setIndex(outlineIndices);
  const outline = new THREE.LineSegments(outlineGeometry,
    new THREE.LineBasicMaterial({ transparent: true, opacity: 0.61, depthWrite: false }));
  outline.frustumCulled = false;
  cone.add(outline);
  cone.name = 'Rival field of view';
  cone.frustumCulled = false;
  group.visible = cone.visible = false;
  scene.add(group, cone);
  let phase = 0, sinceCone = 1;
  const furGlow = fur.emissive.clone();
  const stunGlow = new THREE.Color(0x75cebc);
  return {
    group, cone,
    get identifiable() { return group.visible && plate.sprite.visible; },
    update(rival, world, moved, elapsed, { present, viewer, stunned = false, recoil = 0, reducedMotion = false, sneaking = false }) {
      group.visible = present;
      if (!present) { cone.visible = plate.sprite.visible = false; sinceCone = 1; return; }
      group.position.set(rival.x, world.height(rival.x, rival.z), rival.z);
      group.rotation.y = rival.yaw;
      const gap = viewer ? Math.hypot(rival.x - viewer.x, rival.z - viewer.z) : Infinity;
      const inSight = gap < 45 && world.clearSight(rival, viewer);
      plate.sprite.visible = inSight && gap < 33;
      const mode = activity(rival, stunned);
      if (plate.sprite.visible) {
        plate.draw(mode);
        const height = THREE.MathUtils.clamp(gap * 0.079, 0.32, 2.4);
        plate.sprite.scale.set(height * 3.2, height, 1);
        plate.sprite.material.opacity = THREE.MathUtils.clamp((33 - gap) / 4, 0, 1);
      }
      phase += moved * 4.8;
      const stride = moved ? Math.sin(phase) : 0;
      for (const { leg, arm, side } of limbs) {
        leg.rotation.x = side * stride * 0.55;
        arm.rotation.x = stunned ? -0.6 : -side * stride * 0.50;
        arm.rotation.z = stunned ? side * 0.38 : side * 0.08;
      }
      const reaction = Math.min(1, recoil / 0.23);
      body.position.y = stunned ? -0.07 : Math.abs(stride) * 0.035;
      body.rotation.x = reducedMotion ? 0 : -reaction * 0.35;
      fur.emissive.copy(furGlow).lerp(stunGlow, reaction * reaction);
      head.rotation.x = stunned ? 0.48 : rival.spotted ? 0.09 : 0;
      head.rotation.z = stunned ? 0.21 : 0;
      cone.visible = inSight && !stunned;
      sinceCone += elapsed;
      if (!cone.visible) { sinceCone = 1; return; }
      if (sinceCone < 0.13) return;
      sinceCone = 0;
      cone.material.color.set(mode.color);
      outline.material.color.copy(cone.material.color);
      const eye = group.position.y + 1.58;
      const range = sneaking ? vision.sneakRange : vision.range;
      for (let ray = 0; ray <= rays; ray++) {
        const angle = rival.yaw - vision.halfAngle + ray * 2 * vision.halfAngle / rays;
        const dx = Math.sin(angle), dz = Math.cos(angle);
        let reach = range;
        for (let r = 0.55; r < range; r += 0.55) {
          const x = rival.x + dx * r, z = rival.z + dz * r;
          if (world.opaque(x, z) || world.height(x, z) > eye + r * 0.14) { reach = Math.max(0, r - 0.55); break; }
        }
        for (let i = 0; i <= rings; i++) {
          const x = rival.x + dx * reach * i / rings, z = rival.z + dz * reach * i / rings;
          positions.setXYZ(ray * (rings + 1) + i, x, world.height(x, z) + 0.075, z);
        }
      }
      positions.needsUpdate = true;
    },
  };
}
