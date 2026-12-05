import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { makeCampus } from './campus.js';
import { assetUrl, loadCampusArt } from './campus-materials.js';
import { addArchitecturalFacades, addLandmarks, addPlazaLandmarks, loadDaySky, loadLandmarkModel, makeLighting } from './campus-scene.js';
import { loadCampusTerrain, loadSproul } from './sproul.js';
import { configureInteriors } from './interiors.js';
import './style.css';

const get = (id) => document.getElementById(id);
const viewport = get('viewport');
const status = get('status');
const eyeHeight = 1.72;
const playerRadius = 0.28;
const directions = new Map([
  ['KeyW', [0, 1]], ['ArrowUp', [0, 1]], ['KeyS', [0, -1]], ['ArrowDown', [0, -1]],
  ['KeyA', [-1, 0]], ['ArrowLeft', [-1, 0]], ['KeyD', [1, 0]], ['ArrowRight', [1, 0]],
]);

async function start() {
  const dataPromise = fetch(assetUrl('campus.json')).then((response) => {
    if (!response.ok) throw new Error('The campus data could not load.');
    return response.json();
  });
  const sproulPromise = loadSproul();
  const terrainPromise = loadCampusTerrain();
  const roofsPromise = fetch(assetUrl('building-roofs.json')).then((response) => {
    if (!response.ok) throw new Error('Building elevations returned ' + response.status);
    return response.json();
  }).catch((error) => {
    console.warn('Building elevations unavailable:', error);
    return {};
  });
  const skyPromise = loadDaySky();
  const modelPromise = loadLandmarkModel();
  const plazaModelPromise = loadLandmarkModel('sproul.glb');
  const interiorModelPromise = loadLandmarkModel('interiors.glb');
  const facadeModelPromise = loadLandmarkModel('facades.glb');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
  const [data, sproulDetail, campusTerrain] = await Promise.all([dataPromise, sproulPromise, terrainPromise]);
  const [art, landmarkModel, sky, measuredRoofs, plazaModel, interiorModel, facadeModel] = await Promise.all([
    loadCampusArt(renderer, data, sproulDetail), modelPromise, skyPromise, roofsPromise, plazaModelPromise, interiorModelPromise, facadeModelPromise,
  ]);
  const map = makeCampus(data, art, Boolean(landmarkModel), sproulDetail, measuredRoofs, campusTerrain);
  addLandmarks(map, landmarkModel, art);
  addPlazaLandmarks(map, plazaModel, art, sproulDetail);
  addArchitecturalFacades(map, facadeModel, art);
  const scene = new THREE.Scene();
  scene.add(map.group);
  const lighting = makeLighting(scene, sky, renderer);
  const interiors = configureInteriors(map, scene, interiorModel, art);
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
  let mouse = null;
  let feetY = 0;
  let verticalSpeed = 0;
  let grounded = true;
  let jumpRequested = false;
  let room = null;
  const prompt = get('interaction');
  const roomTitle = get('interior-location');
  let frame = 0;
  let previousTime = 0;
  const shadowFocus = new THREE.Vector3();
  const hudLocation = get('hud-location');
  const hudTimer = get('hud-timer');
  const hudObjective = get('hud-objective');
  const hudMessage = get('hud-message');
  const gameStart = get('game-start');
  const jumpButton = get('jump');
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
  const lowerSproul = map.landmarks.find(({ name }) => name === 'Lower Sproul Plaza') ?? sproul;
  const telegraph = map.landmarks.find(({ name }) => name === 'Telegraph at Bancroft') ?? sproul;
  const chestSpots = [
    [sproul.x + 44, sproul.z - 28], [sproul.x - 105, sproul.z - 74],
    [sproul.x + 165, sproul.z - 120], [campanile.x - 100, campanile.z + 96],
    [campanile.x + 122, campanile.z + 55], [campanile.x - 180, campanile.z - 66],
  ].filter(([x, z]) => Number.isFinite(x) && Number.isFinite(z))
    .map(([x, z]) => {
      if (isOpen(x, z, 1.6)) return [x, z];
      for (let radius = 4; radius <= 28; radius += 4) {
        for (let i = 0; i < 12; i++) {
          const nx = x + Math.cos(i * Math.PI / 6) * radius;
          const nz = z + Math.sin(i * Math.PI / 6) * radius;
          if (isOpen(nx, nz, 1.6)) return [nx, nz];
        }
      }
      return [x, z];
    });
  const propGroup = new THREE.Group();
  propGroup.visible = false;
  const chestMeshes = [];
  const sealMeshes = [];
  const monster = new THREE.Group();
  const chestMaterial = new THREE.MeshStandardMaterial({ color: 0x7d4a24, roughness: 0.48, metalness: 0.12 });
  const sealMaterial = new THREE.MeshBasicMaterial({ color: 0xc26cff, transparent: true, opacity: 0.8, side: THREE.DoubleSide });
  let formaScene = null;
  try {
    formaScene = (await new GLTFLoader().loadAsync(assetUrl('models/flip-side.glb'))).scene;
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
    chest.traverse((object) => {
      if (object.isMesh) object.castShadow = object.receiveShadow = true;
    });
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
    let x = point.x;
    let z = point.z + 10;
    if (!isOpen(x, z)) {
      for (let i = 0; i < 16; i++) {
        const angle = i * Math.PI / 8;
        const nx = point.x + Math.sin(angle) * 14;
        const nz = point.z + Math.cos(angle) * 14;
        if (isOpen(nx, nz)) { x = nx; z = nz; break; }
      }
    }
    placeWalker(x, z);
    game.hasKey = false;
    for (const chest of chestMeshes) chest.opened = false;
    hudObjective.textContent = 'Find the key in a chest';
    say(message);
    game.monsterAlert = false;
    monster.visible = false;
  }
  function enterFlipSide() {
    if (room) leaveInterior();
    game.active = true;
    game.flipped = true;
    document.body.classList.add('flip-side');
    art.night.value = 1;
    lighting.enterNight();
    propGroup.visible = true;
    gameStart.hidden = true;
    focus(telegraph);
    setMode('walk');
    placeWalker(telegraph.x, telegraph.z);
    say('The map remembers every footstep. Move.');
    const gate = map.landmarks.find(({ name }) => name === 'Sather Gate');
    if (gate) yaw = Math.atan2(camera.position.x - gate.x, camera.position.z - gate.z);
    pitch = 0.03;
    captureMouse();
  }
  get('start-game').addEventListener('click', enterFlipSide);
  function interact() {
    const action = nearbyAction();
    if (action) { action.run(); return; }
    if (!game.active || room) return;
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

  function isOpen(x, z, radius = playerRadius) {
    if (room) return room.open(x - room.origin.x, z - room.origin.z);
    const [west, northEdge, east, south] = map.bounds;
    return x > west + 6 && x < east - 6 && z > northEdge + 6 && z < south - 6 &&
      [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]].every(([dx, dz]) => !map.blocked(x + dx, z + dz));
  }

  function groundAt(x, z) {
    if (room) return room.origin.y + room.at(x - room.origin.x, z - room.origin.z);
    return map.heightAt(x, z);
  }

  function enterInterior(entry, level = entry.level, throughDoor = true) {
    room = interiors.enter(entry, level);
    propGroup.visible = false;
    monster.visible = false;
    roomTitle.textContent = entry.plan.name + ' / ' + room.spec.label;
    roomTitle.hidden = false;
    const { x, z } = room.origin;
    placeWalker(x, z + (throughDoor ? room.spec.depth / 2 - 2.10 : room.spec.depth / 2 * 0.52));
    yaw = 0;
    pitch = 0;
    camera.rotation.set(0, 0, 0, 'YXZ');
  }

  function leaveInterior(destination = null) {
    if (!room) return;
    const entry = destination ?? room.entry;
    room = null;
    interiors.leave();
    roomTitle.hidden = true;
    propGroup.visible = game.active;
    monster.visible = game.monsterAlert;
    placeWalker(entry.outside.x, entry.outside.z);
    yaw = entry.facing + Math.PI;
    pitch = 0;
  }

  function nearbyAction() {
    if (mode !== 'walk') return null;
    const { x, z } = camera.position;
    if (!room) {
      const entrance = interiors.nearest(x, z);
      return entrance ? { label: 'Enter ' + entrance.plan.name, run: () => enterInterior(entrance) } : null;
    }

    const localX = x - room.origin.x;
    const localZ = z - room.origin.z;
    if (room.hasExit && Math.hypot(localX, localZ - room.spec.depth / 2 + 0.65) < 2.10) {
      const exit = interiors.entries.find((entry) => entry.plan === room.entry.plan && entry.level === room.level);
      if (exit) return { label: 'Exit to campus', run: () => leaveInterior(exit) };
    }
    const link = room.links.find((candidate) => Math.hypot(candidate.x - localX, candidate.z - localZ) < 1.30 &&
      (!candidate.stair || Math.abs(feetY - room.origin.y - candidate.rise) < 0.52));
    if (!link) return null;
    const entry = link.building ? interiors.entries.find(({ plan }) => plan.id === link.building) : room.entry;
    return entry ? { label: link.label, run: () => enterInterior(entry, link.target, false) } : null;
  }

  function placeWalker(x, z) {
    feetY = groundAt(x, z);
    verticalSpeed = 0;
    grounded = true;
    jumpRequested = false;
    camera.position.set(x, feetY + eyeHeight, z);
  }

  function captureMouse() {
    if (!canvas.requestPointerLock || document.pointerLockElement === canvas) return;
    try {
      canvas.requestPointerLock()?.catch(() => {});
    } catch {
      // Embedded previews may disable pointer lock. Mouse motion still works over the view.
    }
  }

  function walkTo(landmark) {
    const target = landmark ?? map.landmarks[0] ?? { x: 0, z: 0 };
    if (target.name === 'MLK stairs and ramp') {
      placeWalker(target.x + 2.1, target.z + 0.35);
      const next = sproulDetail?.mlkRamp?.[2] ?? [target.x - 3, target.z];
      yaw = Math.atan2(camera.position.x - next[0], camera.position.z - next[1]);
      pitch = -0.15;
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      return;
    }
    if (target === telegraph || target === sproul || target === lowerSproul) {
      const gate = map.landmarks.find(({ name }) => name === 'Sather Gate') ?? campanile;
      const sight = target === lowerSproul ? { x: -185, z: 201.6 } : gate;
      placeWalker(target.x, target.z);
      yaw = Math.atan2(target.x - sight.x, target.z - sight.z);
      pitch = target === lowerSproul ? 0.08 : 0.015;
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      return;
    }
    const entrance = target.name === 'Campanile' ? null : interiors.forBuilding(target.name);
    if (entrance) {
      placeWalker(entrance.outside.x, entrance.outside.z);
      yaw = entrance.facing;
      pitch = 0;
      camera.rotation.set(0, yaw, 0, 'YXZ');
      return;
    }
    const tower = target.name === 'Campanile';
    const minimum = Math.max(tower ? 100 : 22, (target.footprint ?? 0) / 2 + 12);
    let fallback = null;
    function place(x, z) {
      placeWalker(x, z);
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
    if (room) leaveInterior();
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
    mouse = null;
    const walking = mode === 'walk';
    orbit.enabled = !walking;
    camera.fov = walking ? 70 : 48;
    camera.updateProjectionMatrix();
    viewport.dataset.mode = mode;
    mapMode.setAttribute('aria-pressed', String(!walking));
    walkMode.setAttribute('aria-pressed', String(walking));
    zoomIn.disabled = walking;
    zoomOut.disabled = walking;
    walkPad.hidden = !walking;
    if (!walking) {
      if (room) leaveInterior();
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    }
    if (!game.active) gameStart.hidden = walking;
    get('instructions').innerHTML = walking ? 'WASD or arrows to move · Shift to run<br>Move mouse to look · Space to jump<br>Esc releases mouse · F recaptures it' : 'Drag to rotate · Scroll to zoom<br>Right-drag to pan';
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
  walkMode.addEventListener('click', () => {
    setMode('walk');
    captureMouse();
  });
  zoomIn.addEventListener('click', () => zoom(0.79));
  zoomOut.addEventListener('click', () => zoom(1.26));
  get('reset').addEventListener('click', () => {
    focus(null);
    if (mode === 'map') resetMap();
  });

  window.addEventListener('keydown', (event) => {
    if (mode !== 'walk' || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'KeyE') { event.preventDefault(); if (!event.repeat) interact(); return; }
    if (event.code === 'KeyF') { event.preventDefault(); if (!event.repeat) captureMouse(); return; }
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) jumpRequested = true;
      return;
    }
    if (!directions.has(event.code) && !event.code.startsWith('Shift')) return;
    event.preventDefault();
    keys.add(event.code);
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => { keys.clear(); mouse = null; jumpRequested = false; });
  document.addEventListener('pointerlockchange', () => { mouse = null; });
  prompt.addEventListener('click', () => { interact(); canvas.focus({ preventScroll: true }); });
  jumpButton.addEventListener('click', () => { jumpRequested = true; canvas.focus({ preventScroll: true }); });
  for (const button of walkPad.querySelectorAll('[data-key]')) {
    const { key } = button.dataset;
    button.addEventListener('pointerdown', (event) => {
      button.setPointerCapture(event.pointerId);
      keys.add(key);
    });
    button.addEventListener('lostpointercapture', () => keys.delete(key));
    button.addEventListener('keydown', (event) => {
      if (event.code === 'Enter') keys.add(key);
    });
    button.addEventListener('keyup', () => keys.delete(key));
    button.addEventListener('blur', () => keys.delete(key));
  }

  function look(dx, dy) {
    yaw -= dx * 0.00275;
    pitch = THREE.MathUtils.clamp(pitch - dy * 0.00275, -1.35, 1.35);
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (mode !== 'walk' || event.pointerType !== 'touch') return;
    canvas.setPointerCapture(event.pointerId);
    mouse = { x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener('pointerleave', () => { mouse = null; });
  canvas.addEventListener('lostpointercapture', () => { mouse = null; });
  canvas.addEventListener('pointermove', (event) => {
    if (mode !== 'walk' || document.pointerLockElement === canvas) return;
    if (event.pointerType === 'touch' && !canvas.hasPointerCapture(event.pointerId)) return;
    if (mouse) look(event.clientX - mouse.x, event.clientY - mouse.y);
    mouse = { x: event.clientX, y: event.clientY };
  });
  document.addEventListener('mousemove', (event) => {
    if (mode === 'walk' && document.pointerLockElement === canvas) look(event.movementX, event.movementY);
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
    const elapsed = (time - (previousTime || time)) / 1000;
    const dt = Math.min(0.05, elapsed);
    previousTime = time;
    if (mode === 'walk') {
      let right = 0;
      let forward = 0;
      for (const key of keys) {
        const [dx, dz] = directions.get(key) ?? [0, 0];
        right += dx;
        forward += dz;
      }
      const position = camera.position;
      const motion = Math.hypot(right, forward);
      if (jumpRequested && grounded) {
        verticalSpeed = 4.7;
        grounded = false;
      }
      jumpRequested = false;
      if (motion) {
        const running = keys.has('ShiftLeft') || keys.has('ShiftRight');
        const dx = (Math.cos(yaw) * right - Math.sin(yaw) * forward) / motion;
        const dz = (-Math.sin(yaw) * right - Math.cos(yaw) * forward) / motion;
        const rise = groundAt(position.x + dx * 0.53, position.z + dz * 0.53) - groundAt(position.x, position.z);
        const pace = (room ? running ? 5.0 : 3.8 : running ? 8.2 : 5.4) * dt *
          (1 - THREE.MathUtils.smoothstep(rise, 0.06, 0.42) * 0.48);
        const x = dx * pace;
        const z = dz * pace;
        const canTraverse = (nx, nz) => isOpen(nx, nz) && groundAt(nx, nz) <= feetY + (grounded ? 0.42 : 0.27);
        if (canTraverse(position.x + x, position.z)) position.x += x;
        if (canTraverse(position.x, position.z + z)) position.z += z;
        if (game.active && !room) {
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
      const floor = groundAt(position.x, position.z);
      if (grounded && floor >= feetY - 0.33) {
        feetY = floor;
      } else {
        grounded = false;
        verticalSpeed -= 13.2 * dt;
        feetY += verticalSpeed * dt;
        if (feetY <= floor) {
          feetY = floor;
          grounded = true;
          verticalSpeed = 0;
        }
      }
      position.y = feetY + eyeHeight;
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
    } else {
      orbit.update(dt);
    }
    if (game.active) {
      game.timer -= elapsed;
      hudTimer.textContent = formatTime(game.timer);
      if (game.timer <= 0) {
        game.timer = 1200;
        game.monsterAlert = true;
        monster.visible = !room;
        say('THE HOUR IS OVER. It has your position.');
      }
      if (game.route.length && time - game.lastMemory > 4500) {
        game.lastMemory = time;
        game.routeMemory.push(game.route.at(-1));
        if (game.routeMemory.length > 5) game.routeMemory.shift();
        if (game.monsterAlert) say('It learned your last route. The next trap will be waiting.');
      }
      if (game.monsterAlert && !room && game.routeMemory.length) {
        const target = game.routeMemory[game.routeMemory.length - 1];
        monster.position.lerp(new THREE.Vector3(target.x, map.heightAt(target.x, target.z) + 5, target.z), dt * 0.12);
        monster.rotation.y += dt * 1.8;
        if (monster.position.distanceTo(camera.position) < 7) respawnPlayer('The monster found the route you taught it.');
      }
    }
    const action = nearbyAction();
    prompt.hidden = !action;
    if (action) {
      const text = 'E  ' + action.label;
      if (prompt.textContent !== text) prompt.textContent = text;
    }
    shadowFocus.copy(mode === 'walk' ? camera.position : orbit.target);
    lighting.update(camera, shadowFocus, mode === 'walk', game.active);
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
    renderer.shadowMap.needsUpdate = true;
    status.hidden = true;
    frame = requestAnimationFrame(draw);
  });
  lighting.update(camera, orbit.target, false, false);
  renderer.render(scene, camera);
  status.hidden = true;
  for (const button of [mapMode, walkMode, zoomIn, zoomOut, get('reset')]) button.disabled = false;
  frame = requestAnimationFrame(draw);
}

start().catch((error) => {
  console.error(error);
  status.textContent = 'The 3D campus could not start. Try refreshing in a WebGL-capable browser.';
});
