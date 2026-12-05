import * as THREE from 'three';

export function createPlayer() {
  const group = new THREE.Group();
  group.name = 'Campus player';
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const material = (color) => new THREE.MeshLambertMaterial({ color });
  const jacket = material(0xd28e27);
  const navy = material(0x163251);
  const pants = material(0x3b4e57);
  const skin = material(0x9e6347);
  const sole = material(0xebddbd);
  const buckle = material(0x4b7394);
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.56, 20),
    new THREE.MeshBasicMaterial({ color: 0x383326, transparent: true, opacity: 0.23, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.13;
  group.add(shadow);

  function box(parent, color, width, height, depth, x, y, z) {
    const part = new THREE.Mesh(unit, color);
    part.scale.set(width, height, depth);
    part.position.set(x, y, z);
    parent.add(part);
  }
  box(group, jacket, 0.64, 0.63, 0.4, 0, 1.19, 0);
  box(group, skin, 0.39, 0.41, 0.38, 0, 1.71, -0.015);
  box(group, navy, 0.43, 0.12, 0.41, 0, 1.93, -0.02);
  box(group, navy, 0.37, 0.065, 0.19, 0, 1.89, -0.28);
  box(group, navy, 0.48, 0.51, 0.23, 0, 1.24, 0.28);
  box(group, buckle, 0.34, 0.16, 0.055, 0, 1.13, 0.41);
  for (const x of [-0.205, 0.205]) {
    box(group, navy, 0.053, 0.55, 0.035, x, 1.22, -0.21);
  }

  const arms = [];
  const legs = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.4, 1.44, 0);
    box(arm, jacket, 0.17, 0.48, 0.21, 0, -0.23, 0);
    box(arm, skin, 0.15, 0.14, 0.18, 0, -0.51, 0);
    group.add(arm);
    arms.push(arm);

    const leg = new THREE.Group();
    leg.position.set(side * 0.165, 0.9, 0);
    box(leg, pants, 0.25, 0.73, 0.29, 0, -0.36, 0);
    box(leg, navy, 0.28, 0.16, 0.4, 0, -0.78, -0.055);
    box(leg, sole, 0.28, 0.04, 0.4, 0, -0.88, -0.055);
    group.add(leg);
    legs.push(leg);
  }

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let phase = 0;
  return {
    group,
    update(dx, dz, dt) {
      const distance = Math.hypot(dx, dz);
      if (distance > 0.0001) {
        const target = Math.atan2(-dx, -dz);
        const turn = Math.atan2(Math.sin(target - group.rotation.y), Math.cos(target - group.rotation.y));
        group.rotation.y += turn * (reducedMotion ? 1 : Math.min(1, dt * 16));
      }
      phase = (phase + distance * 5) % (2 * Math.PI);
      const stride = distance > 0.0001 && !reducedMotion ? 0.49 * Math.sin(phase) : 0;
      for (let i = 0; i < 2; i++) {
        const swing = i === 0 ? stride : -stride;
        arms[i].rotation.x = -swing * 0.8;
        legs[i].rotation.x = swing;
      }
    },
  };
}
