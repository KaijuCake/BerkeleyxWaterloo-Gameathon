import * as THREE from 'three';

// A separate camera keeps the player's aim and movement intact through the lunge.
export function makeTagScare(head, reducedMotion) {
  const scene = new THREE.Scene();
  const lens = new THREE.PerspectiveCamera(43, 1, 0.03, 5);
  const portrait = head.clone(true);
  portrait.position.set(0, -0.025, 0);
  portrait.rotation.set(0, 0, 0);
  const materials = new Map();
  portrait.traverse(mesh => {
    if (!mesh.isMesh) return;
    if (!materials.has(mesh.material)) {
      const finish = mesh.material.clone();
      finish.transparent = true;
      materials.set(mesh.material, finish);
    }
    mesh.material = materials.get(mesh.material);
    mesh.castShadow = false;
  });
  scene.add(portrait, new THREE.HemisphereLight(0xc1daff, 0x321127, 0.66));
  const rim = new THREE.DirectionalLight(0xff7e68, 3.8);
  rim.position.set(-1.6, -0.35, 0.8);
  const fill = new THREE.DirectionalLight(0x92baff, 1.8);
  fill.position.set(1, 1, -0.2);
  scene.add(rim, fill);
  let started = -Infinity;
  return {
    trigger(time) {
      head.children.forEach((variant, index) => { portrait.children[index].visible = variant.visible; });
      started = time;
    },
    render(renderer, time, aspect) {
      const t = (time - started) / 760;
      if (t < 0 || t >= 1) return false;
      const still = reducedMotion.matches;
      const lunge = 1 - (1 - Math.min(1, t / 0.26)) ** 3;
      const retreat = THREE.MathUtils.smoothstep(t, 0.48, 1);
      const distance = still ? 1.0 : 1.8 - 1.19 * lunge + 0.85 * retreat;
      lens.aspect = aspect;
      lens.position.z = distance / Math.min(1, aspect);
      lens.updateProjectionMatrix();
      portrait.rotation.set(still ? 0 : -0.1 * lunge, still ? 0 : 0.15 * (1 - lunge), still ? 0 : -0.095 * lunge);
      for (const material of materials.values()) material.opacity = 1 - retreat;
      const autoClear = renderer.autoClear;
      const updateShadows = renderer.shadowMap.needsUpdate;
      try {
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.render(scene, lens);
      } finally {
        renderer.autoClear = autoClear;
        renderer.shadowMap.needsUpdate = updateShadows;
      }
      return true;
    },
  };
}
