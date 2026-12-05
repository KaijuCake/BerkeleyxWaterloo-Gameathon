import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeCampus } from './campus.js';
import { moveOnGround } from './collision.js';
import { createPlayer } from './player.js';
import { createTutorial } from './tutorial.js';
import './style.css';
import './story.css';

const get = (id) => document.getElementById(id);
const viewport = get('viewport');
const status = get('status');
const JUMP_SPEED = 6.6;
const GRAVITY = 19.6;
const directions = new Map([
  ['KeyW', [0, 1]], ['ArrowUp', [0, 1]], ['KeyS', [0, -1]], ['ArrowDown', [0, -1]],
  ['KeyA', [-1, 0]], ['ArrowLeft', [-1, 0]], ['KeyD', [1, 0]], ['ArrowRight', [1, 0]],
]);

async function start() {
  const response = await fetch(new URL('./campus.json', document.baseURI));
  if (!response.ok) throw new Error('The campus data could not load.');
  const map = makeCampus(await response.json());
  const scene = new THREE.Scene();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const player = createPlayer(reducedMotion);
  const playerPosition = player.group.position;
  player.group.visible = false;
  player.shadow.visible = false;
  scene.background = new THREE.Color(0xe8e7dc);
  scene.fog = new THREE.Fog(0xe8e7dc, 520, 1800);
  const ambient = new THREE.HemisphereLight(0xfffcf2, 0x797e68, 2);
  scene.add(map.group, player.group, player.shadow, ambient);
  const sunlight = new THREE.DirectionalLight(0xfff1d7, 2.1);
  sunlight.position.set(-530, 720, -260);
  scene.add(sunlight);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', '3D campus view');
  viewport.prepend(canvas);

  const camera = new THREE.PerspectiveCamera(48, 1, 0.25, 3600);
  camera.rotation.order = 'YXZ';
  const orbit = new OrbitControls(camera, canvas);
  orbit.maxPolarAngle = Math.PI * 0.47;
  orbit.minDistance = 45;
  orbit.maxDistance = 2100;
  orbit.enableDamping = !reducedMotion;
  orbit.dampingFactor = 0.13;
  orbit.listenToKeyEvents(canvas);

  const keys = new Set();
  const sprintKeys = new Set();
  const mapMode = get('orbit-mode');
  const walkMode = get('walk-mode');
  const walkPad = get('walk-pad');
  const zoomIn = get('zoom-in');
  const zoomOut = get('zoom-out');
  const north = get('north-needle');
  const characterButtons = [...document.querySelectorAll('[data-mascot]')];
  const pins = [];
  const landmarkButtons = [];
  const projected = new THREE.Vector3();
  const heading = new THREE.Vector3();
  const cameraTarget = new THREE.Vector3();
  const cameraArm = new THREE.Vector3();
  let mode = 'map';
  let selected = null;
  let yaw = 0;
  let pitch = 0;
  let drag = null;
  let frame = 0;
  let previousTime = 0;
  let verticalSpeed = 0;
  let grounded = true;
  let jumpRequested = false;

  function teleport(point, target) {
    playerPosition.set(point.x, map.heightAt(point.x, point.z), point.z);
    verticalSpeed = 0;
    grounded = true;
    jumpRequested = false;
    yaw = Math.atan2(point.x - target.x, point.z - target.z);
    pitch = -0.16;
    player.group.rotation.y = yaw;
  }

  function resetMap() {
    const target = map.landmarks[0] ?? { x: 0, z: 0 };
    orbit.target.set(target.x - 40, map.heightAt(target.x, target.z), target.z + 35);
    const wide = camera.aspect >= 1;
    camera.position.copy(orbit.target).add(new THREE.Vector3(wide ? 275 : 202, wide ? 530 : 560, wide ? 415 : 495));
    orbit.update();
  }

  function isOpen(x, z, radius) {
    const [west, northEdge, east, south] = map.bounds;
    return x > west + radius && x < east - radius && z > northEdge + radius && z < south - radius &&
      !map.blocked(x, z, radius);
  }

  function walkTo(landmark) {
    const target = landmark ?? map.landmarks[0] ?? { x: 0, z: 0 };
    const tower = target.name === 'Campanile';
    const minimum = Math.max(tower ? 100 : 22, (target.footprint ?? 0) / 2 + 12);
    let fallback = null;
    for (let radius = minimum; radius <= minimum + 96; radius += 8) {
      for (let i = 0; i < 16; i++) {
        const angle = (tower ? -Math.PI / 2 : 0) + i * Math.PI / 8;
        const x = target.x + Math.sin(angle) * radius;
        const z = target.z + Math.cos(angle) * radius;
        if (!isOpen(x, z, 3)) continue;
        fallback ??= [x, z];
        let clear = true;
        const inspectionLength = Math.max(8, radius - (target.footprint ?? 0) / 2 - 6);
        for (let distance = 5; distance < inspectionLength; distance += 5) {
          if (map.blocked(x - Math.sin(angle) * distance, z - Math.cos(angle) * distance)) {
            clear = false;
            break;
          }
        }
        if (clear) return teleport({ x, z }, target);
      }
    }
    if (fallback) teleport({ x: fallback[0], z: fallback[1] }, target);
  }

  function updateWalkCamera() {
    const distance = 6.8;
    const rise = -Math.sin(pitch) * distance;
    const reach = Math.cos(pitch) * distance;
    cameraTarget.copy(playerPosition);
    cameraTarget.y += Math.max(1.3, 0.85 - rise);
    cameraArm.set(Math.sin(yaw) * reach, rise, Math.cos(yaw) * reach);

    let extension = 0.04;
    for (let step = 1; step <= 24; step++) {
      const fraction = step / 24;
      const x = cameraTarget.x + cameraArm.x * fraction;
      const y = cameraTarget.y + cameraArm.y * fraction;
      const z = cameraTarget.z + cameraArm.z * fraction;
      if (y < map.heightAt(x, z) + 0.34 || map.blocked(x, z, 0.25, y)) break;
      extension = fraction;
    }
    camera.position.copy(cameraTarget).addScaledVector(cameraArm, extension);
    camera.lookAt(cameraTarget);
    player.group.visible = extension * distance > 1.2;
  }

  function focus(landmark) {
    selected = landmark;
    for (const [item, button] of [...landmarkButtons, ...pins]) {
      if (item === landmark) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    }
    if (mode === 'walk') {
      walkTo(landmark);
      canvas.focus({ preventScroll: true });
    } else if (landmark) {
      orbit.target.set(landmark.x, map.heightAt(landmark.x, landmark.z) + 14, landmark.z);
      camera.position.copy(orbit.target).add(new THREE.Vector3(95, 190, 165));
      orbit.update();
    }
  }

  function setMode(nextMode) {
    if (nextMode === mode) return;
    mode = nextMode;
    keys.clear();
    sprintKeys.clear();
    drag = null;
    const walking = mode === 'walk';
    orbit.enabled = !walking;
    camera.fov = walking ? 65 : 48;
    camera.updateProjectionMatrix();
    viewport.dataset.mode = mode;
    mapMode.setAttribute('aria-pressed', String(!walking));
    walkMode.setAttribute('aria-pressed', String(walking));
    zoomIn.disabled = walking;
    zoomOut.disabled = walking;
    walkPad.hidden = !walking;
    get('instructions').innerHTML = walking ? 'WASD or arrows to move<br>Space to jump<br>Right-drag to look' : 'Drag to rotate · Scroll to zoom<br>Right-drag to pan';
    if (walking) {
      walkTo(selected);
      canvas.focus({ preventScroll: true });
    } else {
      player.group.visible = false;
      player.shadow.visible = false;
      if (selected) focus(selected);
      else resetMap();
    }
  }

  for (const landmark of map.landmarks) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = landmark.name;
    button.addEventListener('click', () => focus(landmark));
    get('landmarks').append(button);
    landmarkButtons.push([landmark, button]);
    if (!['Campanile', 'Sather Gate', 'Doe Library', 'Memorial Stadium'].includes(landmark.name)) continue;
    const pin = button.cloneNode(true);
    pin.className = 'pin';
    pin.hidden = true;
    pin.addEventListener('click', () => focus(landmark));
    get('pins').append(pin);
    pins.push([landmark, pin]);
  }

  const zoom = (factor) => {
    const offset = camera.position.clone().sub(orbit.target);
    offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, orbit.minDistance, orbit.maxDistance));
    camera.position.copy(orbit.target).add(offset);
    orbit.update();
  };
  mapMode.addEventListener('click', () => setMode('map'));
  walkMode.addEventListener('click', () => setMode('walk'));
  for (const button of characterButtons) {
    button.addEventListener('click', () => {
      player.select(button.dataset.mascot);
      for (const choice of characterButtons) choice.setAttribute('aria-pressed', String(choice.dataset.mascot === button.dataset.mascot));
      if (!story.selectingInMenu()) {
        setMode('walk');
        canvas.focus({ preventScroll: true });
      }
    });
  }
  zoomIn.addEventListener('click', () => zoom(0.79));
  zoomOut.addEventListener('click', () => zoom(1.26));
  get('reset').addEventListener('click', () => {
    focus(null);
    if (mode === 'map') resetMap();
  });

  window.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.target.matches?.('input')) return;
    if (story.handleKey(event)) {
      event.preventDefault();
      return;
    }
    if (mode !== 'walk' || story.blocksMovement()) return;
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
      sprintKeys.add(event.code);
      return;
    }
    if (event.code === 'Space' && !event.target.closest?.('button, a')) {
      event.preventDefault();
      if (!event.repeat && grounded) jumpRequested = true;
      return;
    }
    if (!directions.has(event.code)) return;
    event.preventDefault();
    keys.add(event.code);
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
    sprintKeys.delete(event.code);
    if (event.code === 'KeyF') story.releaseAttack();
  });
  window.addEventListener('pointerup', (event) => {
    if (event.button === 0) story.releaseAttack();
  });
  window.addEventListener('pointercancel', () => story.releaseAttack());
  window.addEventListener('blur', () => {
    keys.clear();
    sprintKeys.clear();
    drag = null;
    jumpRequested = false;
    story.releaseAttack();
    story.cancelTouchSprint();
  });
  for (const button of walkPad.querySelectorAll('button')) {
    const { key } = button.dataset;
    button.addEventListener('pointerdown', (event) => {
      button.setPointerCapture(event.pointerId);
      keys.add(key);
    });
    button.addEventListener('lostpointercapture', () => keys.delete(key));
    button.addEventListener('keydown', (event) => {
      if (event.code === 'Space' || event.code === 'Enter') keys.add(key);
    });
    button.addEventListener('keyup', () => keys.delete(key));
    button.addEventListener('blur', () => keys.delete(key));
  }
  canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button === 0) story.attack();
    const lookButton = event.pointerType === 'mouse' ? 2 : 0;
    if (mode !== 'walk' || story.blocksMovement() || event.button !== lookButton || drag) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    if (event.pointerType === 'mouse' && (event.buttons & 2) === 0) {
      drag = null;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      return;
    }
    yaw -= (event.clientX - drag.x) * 0.004;
    pitch = THREE.MathUtils.clamp(pitch - (event.clientY - drag.y) * 0.004, -1.15, 0.3);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  canvas.addEventListener('lostpointercapture', (event) => {
    if (drag?.id === event.pointerId) drag = null;
  });
  canvas.addEventListener('contextmenu', (event) => {
    if (mode === 'walk') event.preventDefault();
  });

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = viewport;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(viewport);
  resize();
  resetMap();
  let preview;
  if (new URLSearchParams(location.search).get('lighting') === 'preview') {
    const { createLightingPreview } = await import('./lighting/director.js');
    preview = createLightingPreview({ scene, map, renderer, ambient, sun: sunlight, detailed: false, reducedMotion });
    get('menu-campus-run').href = './campus-run/?lighting=preview';
  }
  const story = createTutorial({
    preview,
    atlas: document.querySelector('.atlas'), viewport, camera, scene, map, player, ambient, sunlight, reducedMotion,
    walk: () => setMode('walk'),
    teleport,
    focus: () => canvas.focus({ preventScroll: true }),
    stop: () => {
      keys.clear();
      sprintKeys.clear();
      jumpRequested = false;
      if (drag && canvas.hasPointerCapture(drag.id)) canvas.releasePointerCapture(drag.id);
      drag = null;
    },
    getDodgeDirection: () => {
      let right = 0;
      let forward = 0;
      for (const key of keys) {
        const axes = directions.get(key);
        if (!axes) continue;
        right += axes[0];
        forward += axes[1];
      }
      const length = Math.hypot(right, forward);
      if (length > 0) {
        return new THREE.Vector3(
          (Math.cos(yaw) * right - Math.sin(yaw) * forward) / length,
          0,
          (-Math.sin(yaw) * right - Math.cos(yaw) * forward) / length,
        );
      }
      const facing = camera.getWorldDirection(new THREE.Vector3());
      facing.y = 0;
      return facing.lengthSq() > 0.001
        ? facing.normalize()
        : new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    },
  });

  function draw(time) {
    const dt = Math.min(0.05, (time - (previousTime || time)) / 1000);
    previousTime = time;
    if (mode === 'walk' && !story.blocksMovement()) {
      const dodgeDelta = story.dodgeMovement(dt);
      let right = 0;
      let forward = 0;
      for (const key of keys) {
        const [dx, dz] = directions.get(key);
        right += dx;
        forward += dz;
      }
      const motion = Math.hypot(right, forward);
      const sprinting = motion > 0 && story.canSprint(sprintKeys.size > 0);
      const previousX = playerPosition.x;
      const previousY = playerPosition.y;
      const previousZ = playerPosition.z;
      let moveX = dodgeDelta.x;
      let moveZ = dodgeDelta.z;
      if (motion) {
        const pace = (sprinting ? 13 : 8) * dt / motion;
        moveX += (Math.cos(yaw) * right - Math.sin(yaw) * forward) * pace;
        moveZ += (-Math.sin(yaw) * right - Math.cos(yaw) * forward) * pace;
      }
      const moved = motion > 0 || Math.hypot(dodgeDelta.x, dodgeDelta.z) > 0;
      if (moved) moveOnGround(playerPosition, moveX, moveZ, map);
      story.trackSprint(dt, sprinting && Math.hypot(playerPosition.x - previousX, playerPosition.z - previousZ) > 0.001);
      const ground = moved ? playerPosition.y : map.heightAt(playerPosition.x, playerPosition.z);
      if (jumpRequested && grounded) {
        verticalSpeed = JUMP_SPEED;
        grounded = false;
      }
      jumpRequested = false;
      if (!grounded) {
        verticalSpeed -= GRAVITY * dt;
        playerPosition.y = Math.max(ground, previousY + verticalSpeed * dt);
        if (playerPosition.y === ground && verticalSpeed <= 0) {
          grounded = true;
          verticalSpeed = 0;
        }
      }
      player.update(playerPosition.x - previousX, playerPosition.z - previousZ, dt);
      updateWalkCamera();
      player.shadow.visible = player.group.visible;
      player.shadow.position.set(playerPosition.x, ground + 0.13, playerPosition.z);
    } else if (mode === 'map') {
      orbit.update(dt);
    }
    story.update(dt);
    renderer.render(scene, camera);

    camera.getWorldDirection(heading);
    north.style.transform = `rotate(${Math.atan2(heading.x, -heading.z)}rad)`;
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    const occupied = [];
    for (const [point, button] of pins) {
      projected.set(point.x, point.y, point.z).project(camera);
      const x = (projected.x + 1) * width / 2;
      const y = (1 - projected.y) * height / 2;
      const overlaps = occupied.some(([px, py]) => Math.abs(px - x) < 92 && Math.abs(py - y) < 40);
      button.hidden = mode === 'walk' || overlaps || projected.z < -1 || projected.z > 1 ||
        x < 68 || x > width - 68 || y < 45 || y > height - 12;
      if (!button.hidden) {
        occupied.push([x, y]);
        button.style.left = `${x}px`;
        button.style.top = `${y}px`;
      }
    }
    frame = requestAnimationFrame(draw);
  }

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    cancelAnimationFrame(frame);
    status.textContent = 'The 3D view paused. Refresh if it does not recover.';
    status.hidden = false;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    status.hidden = true;
    frame = requestAnimationFrame(draw);
  });
  renderer.render(scene, camera);
  status.hidden = true;
  for (const button of [mapMode, walkMode, zoomIn, zoomOut, get('reset'), ...characterButtons]) button.disabled = false;
  frame = requestAnimationFrame(draw);
}

start().catch((error) => {
  console.error(error);
  status.textContent = 'The 3D campus could not start. Try refreshing in a WebGL-capable browser.';
  get('game-loading').textContent = status.textContent;
});
