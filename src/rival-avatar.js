import * as THREE from 'three';
import { vision } from './rival.js';

export function makeRivalAvatar(scene, fur) {
  const group = new THREE.Group();
  group.name = 'Campus rival';
  const body = new THREE.Group();
  group.add(body);
  const cloth = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.82 });
  const hoodie = cloth(0x566ba8), denim = cloth(0x263750), bag = cloth(0xc28c49), dark = cloth(0x302825);
  const ball = new THREE.SphereGeometry(1, 12, 10);
  function piece(parent, material, x, y, z, w, h, d) {
    const mesh = new THREE.Mesh(ball, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }
  piece(body, hoodie, 0, 1.06, 0, 0.27, 0.37, 0.18);
  piece(body, fur, 0, 1.61, 0.02, 0.235, 0.23, 0.21);
  piece(body, bag, 0, 1.07, -0.18, 0.23, 0.30, 0.13);
  piece(body, bag, 0, 1.55, 0.19, 0.13, 0.09, 0.10);
  piece(body, dark, 0, 1.59, 0.267, 0.058, 0.035, 0.03);
  const limbs = [];
  for (const side of [-1, 1]) {
    piece(body, fur, side * 0.19, 1.79, 0.005, 0.083, 0.084, 0.05);
    piece(body, dark, side * 0.09, 1.65, 0.202, 0.029, 0.036, 0.022);
    const leg = new THREE.Group();
    leg.position.set(side * 0.123, 0.8, 0);
    body.add(leg);
    piece(leg, denim, 0, -0.32, 0, 0.103, 0.36, 0.112);
    piece(leg, dark, 0, -0.70, 0.05, 0.118, 0.082, 0.176);
    const arm = new THREE.Group();
    arm.position.set(side * 0.25, 1.25, 0);
    body.add(arm);
    piece(arm, hoodie, side * 0.017, -0.16, 0, 0.09, 0.225, 0.1);
    piece(arm, fur, side * 0.02, -0.397, 0.016, 0.08, 0.095, 0.08);
    limbs.push({ leg, arm, side });
  }

  const rays = 24, rings = 8;
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array((rays + 1) * (rings + 1) * 3), 3);
  positions.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', positions);
  const indices = [];
  for (let ray = 0; ray < rays; ray++) {
    for (let i = 0; i < rings; i++) {
      const a = ray * (rings + 1) + i, b = a + rings + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  geometry.setIndex(indices);
  const cone = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    color: 0xf2bf73, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  cone.name = 'Rival field of view';
  cone.frustumCulled = false;
  group.visible = cone.visible = false;
  scene.add(group, cone);
  let phase = 0, sinceCone = 1;
  return {
    group, cone,
    update(rival, world, moved, elapsed, visible, showCone) {
      group.visible = visible;
      cone.visible = visible && showCone;
      if (!visible) { sinceCone = 1; return; }
      group.position.set(rival.x, world.height(rival.x, rival.z), rival.z);
      group.rotation.y = rival.yaw;
      phase += moved * 4.8;
      const stride = moved ? Math.sin(phase) : 0;
      for (const { leg, arm, side } of limbs) {
        leg.rotation.x = side * stride * 0.53;
        arm.rotation.x = -side * stride * 0.42;
      }
      body.position.y = Math.abs(stride) * 0.031;
      sinceCone += elapsed;
      if (!cone.visible || sinceCone < 0.13) return;
      sinceCone = 0;
      cone.material.color.setHex(rival.spotted ? 0xf06e61 : rival.clue ? 0xffb149 : 0xf2ce83);
      const eye = group.position.y + 1.58;
      const range = vision.range;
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
