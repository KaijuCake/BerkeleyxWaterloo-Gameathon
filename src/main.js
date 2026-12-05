import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { makeCampus } from './campus.js';
import './style.css';

const get = (id) => document.getElementById(id);
const viewport = get('viewport');
const status = get('status');
const directions = new Map([
  ['KeyW', [0, 1]], ['ArrowUp', [0, 1]], ['KeyS', [0, -1]], ['ArrowDown', [0, -1]],
  ['KeyA', [-1, 0]], ['ArrowLeft', [-1, 0]], ['KeyD', [1, 0]], ['ArrowRight', [1, 0]],
]);

async function start() {
  const response = await fetch(new URL('./campus.json', document.baseURI));
  if (!response.ok) throw new Error('The campus data could not load.');
  const map = makeCampus(await response.json());
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe8e7dc);
  scene.fog = new THREE.Fog(0xe8e7dc, 520, 1800);
  scene.add(map.group, new THREE.HemisphereLight(0xfffcf2, 0x797e68, 2));
  const sunlight = new THREE.DirectionalLight(0xfff1d7, 2.1);
  sunlight.position.set(-530, 720, -260);
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(2048, 2048);
  sunlight.shadow.camera.left = -1000;
  sunlight.shadow.camera.right = 1000;
  sunlight.shadow.camera.top = 1000;
  sunlight.shadow.camera.bottom = -1000;
  scene.add(sunlight);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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
  orbit.enableDamping = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  orbit.dampingFactor = 0.13;
  orbit.listenToKeyEvents(canvas);

  const keys = new Set();
  const mapMode = get('orbit-mode');
  const walkMode = get('walk-mode');
  const walkPad = get('walk-pad');
  const zoomIn = get('zoom-in');
  const zoomOut = get('zoom-out');
  const north = get('north-needle');
  const pins = [];
  const landmarkButtons = [];
  const projected = new THREE.Vector3();
  const heading = new THREE.Vector3();
  let mode = 'map';
  let selected = null;
  let yaw = 0;
  let pitch = 0;
  let drag = null;
  let frame = 0;
  let previousTime = 0;
  const hudLocation = get('hud-location');
  const hudTimer = get('hud-timer');
  const hudObjective = get('hud-objective');
  const hudMessage = get('hud-message');
  const gameStart = get('game-start');
  const game = {
    active: false,
    flipped: false,
    hasKey: false,
    saved: false,
    timer: 1200,
    route: [],
    routeMemory: [],
    lastMemory: 0,
    monsterAlert: false,
    respawn: null,
  };

  function resetMap() {
    const target = map.landmarks[0] ?? { x: 0, z: 0 };
    orbit.target.set(target.x - 40, map.heightAt(target.x, target.z), target.z + 35);
    const wide = camera.aspect >= 1;
    camera.position.copy(orbit.target).add(new THREE.Vector3(wide ? 275 : 202, wide ? 530 : 560, wide ? 415 : 495));
    orbit.update();
  }

  const sproul = map.landmarks.find(({ name }) => name === 'Sproul Plaza') ?? map.landmarks[0];
  const campanile = map.landmarks.find(({ name }) => name === 'Campanile') ?? map.landmarks[0];
  const chestSpots = [
    [sproul.x + 44, sproul.z - 28], [sproul.x - 105, sproul.z - 74],
    [sproul.x + 165, sproul.z - 120], [campanile.x - 100, campanile.z + 96],
    [campanile.x + 122, campanile.z + 55], [campanile.x - 180, campanile.z - 66],
  ].filter(([x, z]) => isFinite(x) && isFinite(z));
  const propGroup = new THREE.Group();
  const chestMeshes = [];
  const sealMeshes = [];
  const monster = new THREE.Group();
  const chestMaterial = new THREE.MeshStandardMaterial({ color: 0x7d4a24, roughness: 0.48, metalness: 0.12 });
  const keyMaterial = new THREE.MeshStandardMaterial({ color: 0xffd978, emissive: 0xd87b18, emissiveIntensity: 2 });
  const sealMaterial = new THREE.MeshBasicMaterial({ color: 0xc26cff, transparent: true, opacity: 0.8, side: THREE.DoubleSide });
  let formaScene = null;
  try {
    formaScene = (await new GLTFLoader().loadAsync('/models/flip-side.glb')).scene;
  } catch (error) {
    console.warn('Forma assets unavailable; using runtime fallback props.', error);
  }
  const formaParts = (names) => {
    const group = new THREE.Group();
    if (!formaScene) return group;
    formaScene.traverse((object) => {
      if (names.includes(object.name)) group.add(object.clone(true));
    });
    return group;
  };
  for (const [x, z] of chestSpots) {
    const chest = new THREE.Group();
    const formaChest = formaParts(['chest_body', 'chest_band']);
    if (formaChest.children.length) {
      chest.add(formaChest);
    } else {
      const body = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 4), chestMaterial);
      body.position.y = 1.5;
      const lid = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.8, 4.2), chestMaterial);
      lid.position.y = 3.4;
      chest.add(body, lid);
    }
    chest.position.set(x, map.heightAt(x, z), z);
    propGroup.add(chest);
    chestMeshes.push({ group: chest, opened: false, key: chestMeshes.length === 2 });
  }
  const sealSpots = [[sproul.x + 92, sproul.z - 12], [sproul.x - 40, sproul.z - 125], [campanile.x - 50, campanile.z + 42]];
  for (const [x, z] of sealSpots) {
    const formaSeal = formaParts(['seal']);
    const seal = formaSeal.children.length ? formaSeal : new THREE.Mesh(new THREE.RingGeometry(5, 6.2, 32), sealMaterial);
    if (!formaSeal.children.length) seal.rotation.x = -Math.PI / 2;
    seal.scale.setScalar(0.85);
    seal.position.set(x, map.heightAt(x, z) + 0.12, z);
    propGroup.add(seal);
    sealMeshes.push(seal);
  }
  const beacon = formaParts(['beacon_base', 'beacon_core']);
  if (beacon.children.length) {
    beacon.position.set(campanile.x, map.heightAt(campanile.x, campanile.z), campanile.z);
    beacon.scale.setScalar(1.4);
    propGroup.add(beacon);
  }
  const campanileTower = formaParts(['campanile_shaft', 'campanile_cap', 'campanile_spire']);
  if (campanileTower.children.length) {
    campanileTower.position.set(campanile.x, map.heightAt(campanile.x, campanile.z), campanile.z);
    campanileTower.scale.setScalar(1.05);
    propGroup.add(campanileTower);
  }
  const monsterCore = new THREE.Mesh(new THREE.IcosahedronGeometry(5, 2), new THREE.MeshBasicMaterial({ color: 0x45166e, wireframe: true }));
  const monsterLight = new THREE.PointLight(0xb248ff, 9, 80);
  monster.add(monsterCore, monsterLight);
  monster.visible = false;
  scene.add(propGroup, monster);
  function say(message) { hudMessage.textContent = message; }
  function formatTime(seconds) {
    const whole = Math.max(0, Math.ceil(seconds));
    return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
  }
  function distanceTo(x, z, point) { return Math.hypot(x - point.x, z - point.z); }
  function respawnPlayer(message) {
    const point = game.respawn ?? sproul;
    camera.position.set(point.x, map.heightAt(point.x, point.z) + 1.72, point.z + 10);
    game.hasKey = false;
    for (const chest of chestMeshes) chest.opened = false;
    hudObjective.textContent = 'Find the key in a chest';
    say(message);
    game.monsterAlert = false;
    monster.visible = false;
  }
  function enterFlipSide() {
    game.active = true;
    game.flipped = true;
    document.body.classList.add('flip-side');
    scene.background = new THREE.Color(0x05050d);
    scene.fog = new THREE.Fog(0x05050d, 280, 1100);
    map.group.traverse((object) => {
      if (!object.isMesh || !object.material?.color) return;
      object.material.color.set(object.material.vertexColors ? 0x625678 : 0x403951);
      object.material.roughness = 0.92;
    });
    propGroup.visible = true;
    gameStart.hidden = true;
    setMode('walk');
    selected = sproul;
    respawnPlayer('The map remembers every footstep. Move.');
  }
  get('start-game').addEventListener('click', enterFlipSide);
  function interact() {
    if (!game.active) return;
    const { x, z } = camera.position;
    const chest = chestMeshes.find((candidate) => !candidate.opened && distanceTo(x, z, candidate.group.position) < 10);
    if (chest) {
      chest.opened = true;
      chest.group.rotation.y = 0.12;
      if (chest.key) {
        game.hasKey = true;
        hudObjective.textContent = 'Return to the Campanile and ring the bell';
        say('The key is warm. Something heard the chest open.');
      } else say('Empty. The thing below is learning your search pattern.');
      return;
    }
    if (distanceTo(x, z, campanile) < 22) {
      if (!game.hasKey) { say('The Campanile is quiet. Find the key first.'); return; }
      game.saved = true;
      game.respawn = campanile;
      game.timer = 1200;
      game.hasKey = false;
      hudObjective.textContent = 'Find the key in a chest';
      say('The bell answers. Your position is hidden for another hour.');
    }
  }

  function isOpen(x, z, radius = 0.4) {
    const [west, northEdge, east, south] = map.bounds;
    return x > west + 6 && x < east - 6 && z > northEdge + 6 && z < south - 6 &&
      [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]].every(([dx, dz]) => !map.blocked(x + dx, z + dz));
  }

  function walkTo(landmark) {
    const target = landmark ?? map.landmarks[0] ?? { x: 0, z: 0 };
    const tower = target.name === 'Campanile';
    const minimum = Math.max(tower ? 100 : 22, (target.footprint ?? 0) / 2 + 12);
    let fallback = null;
    function place(x, z) {
      camera.position.set(x, map.heightAt(x, z) + 1.72, z);
      yaw = Math.atan2(x - target.x, z - target.z);
      pitch = tower ? 0.25 : 0;
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
    }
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
        if (clear) return place(x, z);
      }
    }
    if (fallback) place(...fallback);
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
    get('instructions').innerHTML = walking ? 'WASD or arrow keys to move<br>Drag to look' : 'Drag to rotate · Scroll to zoom<br>Right-drag to pan';
    if (walking) {
      walkTo(selected);
      canvas.focus({ preventScroll: true });
    } else if (selected) focus(selected);
    else resetMap();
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
  zoomIn.addEventListener('click', () => zoom(0.79));
  zoomOut.addEventListener('click', () => zoom(1.26));
  get('reset').addEventListener('click', () => {
    focus(null);
    if (mode === 'map') resetMap();
  });

  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyE') { event.preventDefault(); interact(); return; }
    if (mode !== 'walk' || !directions.has(event.code) || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    keys.add(event.code);
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => { keys.clear(); drag = null; });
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
    if (mode !== 'walk' || event.button !== 0 || drag) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    yaw -= (event.clientX - drag.x) * 0.004;
    pitch = THREE.MathUtils.clamp(pitch - (event.clientY - drag.y) * 0.004, -1.3, 1.3);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  canvas.addEventListener('lostpointercapture', (event) => {
    if (drag?.id === event.pointerId) drag = null;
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

  function draw(time) {
    const dt = Math.min(0.05, (time - (previousTime || time)) / 1000);
    previousTime = time;
    if (mode === 'walk') {
      let right = 0;
      let forward = 0;
      for (const key of keys) {
        const [dx, dz] = directions.get(key);
        right += dx;
        forward += dz;
      }
      const motion = Math.hypot(right, forward);
      if (motion) {
        const pace = 15 * dt / motion;
        const x = (Math.cos(yaw) * right - Math.sin(yaw) * forward) * pace;
        const z = (-Math.sin(yaw) * right - Math.cos(yaw) * forward) * pace;
        const position = camera.position;
        if (isOpen(position.x + x, position.z)) position.x += x;
        if (isOpen(position.x, position.z + z)) position.z += z;
        position.y = map.heightAt(position.x, position.z) + 1.72;
        if (game.active) {
          game.route.push({ x: position.x, z: position.z });
          if (game.route.length > 240) game.route.shift();
          hudLocation.textContent = distanceTo(position.x, position.z, campanile) < 45 ? 'CAMPANILE' : 'FLIP SIDE';
          for (const seal of sealMeshes) {
            if (distanceTo(position.x, position.z, seal.position) < 6) {
              game.monsterAlert = true;
              monster.visible = true;
              game.timer = Math.max(0, game.timer - 35);
              say('SEAL BROKEN. The monster knows your location.');
              seal.position.y += 0.01;
            }
          }
        }
      }
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
    } else {
      orbit.update(dt);
    }
    if (game.active) {
      game.timer -= dt;
      hudTimer.textContent = formatTime(game.timer);
      if (game.timer <= 0) {
        game.timer = 1200;
        game.monsterAlert = true;
        monster.visible = true;
        say('THE HOUR IS OVER. It has your position.');
      }
      if (game.route.length && time - game.lastMemory > 4500) {
        game.lastMemory = time;
        game.routeMemory.push(game.route.at(-1));
        if (game.routeMemory.length > 5) game.routeMemory.shift();
        if (game.monsterAlert) say('It learned your last route. The next trap will be waiting.');
      }
      if (game.monsterAlert && game.routeMemory.length) {
        const target = game.routeMemory[game.routeMemory.length - 1];
        monster.position.lerp(new THREE.Vector3(target.x, map.heightAt(target.x, target.z) + 5, target.z), dt * 0.12);
        monster.rotation.y += dt * 1.8;
        if (monster.position.distanceTo(camera.position) < 7) respawnPlayer('The monster found the route you taught it.');
      }
    }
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
  for (const button of [mapMode, walkMode, zoomIn, zoomOut, get('reset')]) button.disabled = false;
  frame = requestAnimationFrame(draw);
}

start().catch((error) => {
  console.error(error);
  status.textContent = 'The 3D campus could not start. Try refreshing in a WebGL-capable browser.';
});
