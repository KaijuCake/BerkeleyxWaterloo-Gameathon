import * as THREE from 'three';

export function createFlashlight(scene, renderer, buttons, canToggle, focusCanvas) {
  const beam = new THREE.SpotLight(0xfff0d7, 0, 34, Math.PI / 7, 0.65, 2);
  beam.name = 'Player flashlight';
  beam.castShadow = true;
  beam.shadow.mapSize.set(512, 512);
  beam.shadow.camera.near = 0.12;
  beam.shadow.bias = -0.00018;
  beam.shadow.normalBias = 0.025;
  beam.shadow.autoUpdate = false;
  beam.visible = false;
  scene.add(beam, beam.target);
  const direction = new THREE.Vector3();
  const right = new THREE.Vector3();
  const lastPosition = new THREE.Vector3();
  const lastAim = new THREE.Vector3();
  let lastRoom, choice = null, shadowAge = 0;

  function toggle() {
    if (!canToggle()) return false;
    choice = !beam.visible;
    beam.visible = choice;
    lastRoom = undefined;
    for (const button of buttons) button.setAttribute('aria-pressed', String(choice));
    return true;
  }
  for (const button of buttons) button.addEventListener('click', () => { if (toggle()) focusCanvas(); });

  function update(view, eye, walking, night, room, dt) {
    const visible = walking && (choice ?? night);
    if (beam.visible !== visible) {
      beam.visible = visible;
      for (const button of buttons) button.setAttribute('aria-pressed', String(visible));
      lastRoom = undefined;
    }
    if (!visible) return;
    view.getWorldDirection(direction);
    right.setFromMatrixColumn(view.matrixWorld, 0);
    beam.position.copy(eye).addScaledVector(right, 0.12);
    beam.position.y -= 0.16;
    beam.distance = room ? 19 : 34;
    beam.intensity = room ? 42 : 150;
    // Converge on the rendered view's centre ray from the player's shoulder in both camera modes.
    beam.target.position.copy(view.position).addScaledVector(direction, room ? 9 : 17);
    shadowAge += dt;
    const moved = beam.position.distanceToSquared(lastPosition) > 0.0064 ||
      beam.target.position.distanceToSquared(lastAim) > 0.018;
    if (room !== lastRoom || (shadowAge >= 0.08 && moved) || (night && shadowAge >= 0.3)) {
      beam.shadow.needsUpdate = renderer.shadowMap.needsUpdate = true;
      lastPosition.copy(beam.position);
      lastAim.copy(beam.target.position);
      lastRoom = room;
      shadowAge = 0;
    }
  }
  return { toggle, update };
}
