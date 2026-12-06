import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeCampus } from './campus.js';
import { assetUrl, loadCampusArt } from './campus-materials.js';
import { addArchitecturalFacades, addLandmarks, addPlazaLandmarks, loadDaySky, loadLandmarkModel, makeLighting } from './campus-scene.js';
import { loadCampusTerrain, loadSproul } from './sproul.js';
import { configureInteriors } from './interiors.js';
import { createRyanGame } from './ryan-game.js';
import { createCampusAudio } from './campus-audio.js';
import { createCampusLighting } from './lighting/director.js';
import { createFlashlight } from './lighting/flashlight.js';
import { createPlayer } from './player.js';
import { createTutorial } from './tutorial.js';
import { createTokenWallet } from './token-wallet.js';
import './style.css';
import './story.css';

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
  const lighting = makeLighting(scene, sky, renderer, map);
  const interiors = configureInteriors(map, scene, interiorModel, art, playerRadius);
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', '3D campus view');
  viewport.prepend(canvas);

  const camera = new THREE.PerspectiveCamera(48, 1, 0.25, 5400);
  camera.rotation.order = 'YXZ';
  // Campus AI and doors measure distance from the walker. Only the rendered view is offset.
  const followCamera = new THREE.PerspectiveCamera(62, 1, 0.08, 5400);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const player = createPlayer(reducedMotion);
  scene.add(player.group, player.shadow);
  player.group.visible = player.shadow.visible = false;
  let mascot = 'oski';
  const mascotName = () => mascot === 'oski' ? 'Oski' : 'King Warrior';
  let story;

  const orbit = new OrbitControls(camera, canvas);
  orbit.maxPolarAngle = Math.PI * 0.47;
  orbit.minDistance = 45;
  orbit.maxDistance = Math.max(2100, (map.bounds[2] - map.bounds[0]) * 0.99);
  orbit.enableDamping = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  orbit.dampingFactor = 0.13;
  orbit.listenToKeyEvents(canvas);

  const keys = new Set();
  const sound = createCampusAudio(assetUrl);
  const campusLighting = createCampusLighting({ scene, map, renderer, ...lighting, sound, art, reducedMotion });
  const mute = get('mute-sound');
  mute.setAttribute('aria-pressed', String(sound.muted));
  mute.addEventListener('click', () => {
    sound.setMuted(!sound.muted);
    story?.syncMute();
    mute.setAttribute('aria-pressed', String(sound.muted));
    sound.unlock();
  });
  let strideDistance = 0;
  let stamina = 1;
  let exhausted = false;
  let currentEyeHeight = eyeHeight;
  const staminaMeter = get('stamina');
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
  let renderSeconds = 0;
  let renderedFrames = 0;
  let firstPerson = false;
  const shadowFocus = new THREE.Vector3();
  const gameStart = get('game-start');
  const jumpButton = get('jump');
  let ryan = null;

  function resetMap() {
    const [west, northEdge, east, south] = map.bounds;
    const span = east - west;
    const x = (west + east) / 2;
    const z = (northEdge + south) / 2;
    orbit.target.set(x, map.heightAt(x, z), z);
    const wide = camera.aspect >= 1;
    camera.position.copy(orbit.target).add(new THREE.Vector3(span * 0.18,
      span * (wide ? 0.43 : 0.55), span * (wide ? 0.33 : 0.41)));
    orbit.update();
  }

  function lockExploration(locked) {
    for (const [, button] of [...landmarkButtons, ...pins]) button.disabled = locked;
    for (const button of [mapMode, get('reset')]) button.disabled = locked;
  }

  const sproul = map.landmarks.find(({ name }) => name === 'Sproul Plaza') ?? map.landmarks[0];
  const campanile = map.landmarks.find(({ name }) => name === 'Campanile') ?? map.landmarks[0];
  const lowerSproul = map.landmarks.find(({ name }) => name === 'Lower Sproul Plaza') ?? sproul;
  const telegraph = map.landmarks.find(({ name }) => name === 'Telegraph at Bancroft') ?? sproul;
  ryan = await createRyanGame({
    scene, map, data, camera, interiors, assetUrl, sound,
    hud: {
      timer: get('hud-timer'), bellPhase: get('bell-phase'), caches: get('hud-caches'),
      portalGuide: get('portal-guide'), location: get('hud-location'), objective: get('hud-objective'),
      message: get('hud-message'), condition: get('hud-condition'), activity: get('activity'),
      updateWallet: createTokenWallet({ amount: get('wallet'), gain: get('token-gain'), layer: get('token-flight'), camera: followCamera }),
      start: gameStart,
    },
    controls: {
      getRoom: () => room, getYaw: () => yaw,
      viewPosition: followCamera.position,
      armor: () => story?.defense ?? 0,
      setLook: (y, p) => { yaw = y; pitch = p; camera.rotation.set(p, y, 0, 'YXZ'); },
      placeWalker, enterRoom: enterInterior, leaveRoom: leaveInterior, beginWalk: () => setMode('walk'),
      clearKeys: () => { keys.clear(); jumpRequested = false; },
      focusView: () => canvas.focus({ preventScroll: true }),
      evading: () => story?.invulnerable,
      resetCombat: () => story?.resetCombatState(),
      mascotName,
      utilityHand: () => player.utilityHand(),
      playSwipe: (pose, duration, contact) => {
        player.group.rotation.y = yaw;
        player.playAttack(pose, duration, contact);
      },
      showStun: (position, height) => story.showStun(position, height),
      enterNight: () => { lockExploration(true); art.night.value = 1; lighting.enterNight(); },
      enterDay: () => { lockExploration(false); art.night.value = 0; lighting.enterDay(); },
    },
  });
  const atlas = document.querySelector('.atlas');
  function stopInput() {
    keys.clear();
    jumpRequested = false;
    mouse = null;
    story?.releaseAttack();
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  }
  story = createTutorial({
    atlas, viewport, camera: followCamera, scene, map, paths: data.paths, isOpen, player, reducedMotion, campus: ryan, campusSound: sound,
    setNight(value) {
      art.night.value = Number(value);
      if (value) lighting.enterNight(); else lighting.enterDay();
    },
    walk: () => { if (room) leaveInterior(); setMode('walk'); },
    explore: () => setMode('map'),
    focus: () => canvas.focus({ preventScroll: true }), stop: stopInput,
    teleport(point, target) {
      placeWalker(point.x, point.z);
      yaw = Math.atan2(point.x - target.x, point.z - target.z);
      pitch = 0;
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      player.group.rotation.y = yaw;
      follow();
    },
    getDodgeDirection() {
      let x = 0, z = 0;
      for (const key of keys) {
        const step = directions.get(key);
        if (step) { x += step[0]; z += step[1]; }
      }
      if (!x && !z) z = 1;
      return new THREE.Vector3(Math.cos(yaw) * x - Math.sin(yaw) * z, 0, -Math.sin(yaw) * x - Math.cos(yaw) * z);
    },
  });
  const mascotButtons = [...document.querySelectorAll('[data-mascot]')];
  for (const button of mascotButtons) {
    button.disabled = false;
    button.addEventListener('click', () => {
      mascot = button.dataset.mascot;
      player.select(mascot);
      ryan.selectOpponent(mascotName());
      for (const choice of mascotButtons) choice.setAttribute('aria-pressed', String(choice === button));
    });
  }
  get('start-game').addEventListener('click', () => { if (ryan.won) ryan.start(); else story.enterCampus(); });
  get('swipe').addEventListener('click', () => { if (!story.blocksMovement()) ryan.swipe(); });
  get('restart-loop').addEventListener('click', () => { if (!story.blocksMovement()) ryan.requestRestart(); });

  const changeCamera = get('first-person');
  const flashlight = createFlashlight(scene, renderer, document.querySelectorAll('[data-flashlight]'),
    () => mode === 'walk' && !story.blocksMovement() && !ryan.won && !ryan.activityOpen,
    () => canvas.focus({ preventScroll: true }));
  function toggleCamera() {
    firstPerson = !firstPerson;
    changeCamera.setAttribute('aria-pressed', String(firstPerson));
    canvas.focus({ preventScroll: true });
  }
  changeCamera.addEventListener('click', toggleCamera);
  function follow() {
    if (firstPerson) {
      followCamera.position.copy(camera.position);
      followCamera.rotation.copy(camera.rotation);
      player.group.visible = player.shadow.visible = false;
      return;
    }
    const { x, y, z } = camera.position;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const arm = room ? 3.4 : 5;
    const slope = Math.tan(0.22 - pitch);
    let length = 0;
    for (let step = 0.24; step <= arm; step += 0.24) {
      const cx = x + step * sin, cz = z + step * cos;
      if (!isOpen(cx, cz, 0.15) || groundAt(cx, cz) + 0.15 >= y + step * slope) break;
      length = step;
    }
    const ceiling = room ? room.origin.y + room.spec.ceiling - 0.25 : Infinity;
    followCamera.position.set(x + length * sin, Math.min(ceiling, y + length * slope), z + length * cos);
    followCamera.lookAt(x - sin * 1.8, y + 1.8 * Math.tan(pitch), z - cos * 1.8);
    player.group.visible = length > 0.8;
    player.shadow.visible = player.group.visible;
    player.shadow.position.set(x, groundAt(x, z) + 0.035, z);
  }

  function interact() {
    const action = nearbyAction();
    action?.run();
  }

  function isOpen(x, z, radius = playerRadius) {
    if (ryan?.blocked(x, z, radius)) return false;
    if (room) return room.open(x - room.origin.x, z - room.origin.z);
    if (map.borderBlocked(x, z, radius)) return false;
    const [west, northEdge, east, south] = map.bounds;
    return x > west + 6 && x < east - 6 && z > northEdge + 6 && z < south - 6 &&
      !map.blocked(x, z, radius);
  }

  function groundAt(x, z) {
    if (room) return room.origin.y + room.at(x - room.origin.x, z - room.origin.z);
    return map.heightAt(x, z);
  }

  function enterInterior(entry, level = entry.level, throughDoor = true) {
    const previousRoom = room;
    const from = { x: camera.position.x, y: camera.position.y, z: camera.position.z };
    room = interiors.enter(entry, level, throughDoor);
    roomTitle.textContent = entry.plan.name + ' / ' + room.spec.label;
    roomTitle.hidden = false;
    const { x, z } = room.origin;
    placeWalker(x + room.arrival.x, z + room.arrival.z);
    ryan?.witnessPassage(previousRoom, from, room, { x: camera.position.x, z: camera.position.z });
    const sproulLobby = throughDoor && entry.plan.id === 'w24025428' && level === 1;
    yaw = sproulLobby ? 0.35 : room.arrival.yaw;
    pitch = sproulLobby ? -0.055 : 0;
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
  }

  function leaveInterior() {
    if (!room) return;
    const previousRoom = room;
    const from = { x: camera.position.x, y: camera.position.y, z: camera.position.z };
    const entry = room.entry;
    room = null;
    interiors.leave();
    roomTitle.hidden = true;
    placeWalker(entry.outside.x, entry.outside.z);
    ryan?.witnessPassage(previousRoom, from, null, entry.outside);
    yaw = entry.facing + Math.PI;
    pitch = 0;
  }

  function nearbyAction() {
    if (story?.inTutorial || story?.blocksMovement() || mode !== 'walk' || ryan?.activityOpen) return null;
    const storyAction = ryan?.action();
    if (storyAction || (ryan?.introOpen && !ryan.active)) return storyAction;
    const { x, z } = camera.position;
    if (!room) {
      const entrance = interiors.nearest(x, z);
      return entrance ? { label: 'Enter ' + entrance.plan.name, run: () => { enterInterior(entrance); sound.cue('door-open'); } } : null;
    }

    const localX = x - room.origin.x;
    const localZ = z - room.origin.z;
    if (room.hasExit && Math.hypot(localX, localZ - room.spec.depth / 2 + 0.65) < 2.10) {
      return { label: 'Exit to campus', run: () => { leaveInterior(); sound.cue('door-exit'); } };
    }
    const link = room.links.find((candidate) => Math.hypot(candidate.x - localX, candidate.z - localZ) < 1.30 &&
      (!candidate.stair || Math.abs(feetY - room.origin.y - candidate.rise) < 0.52));
    if (!link) return null;
    const storyLink = ryan?.towerLink(room, link);
    if (storyLink) return storyLink;
    const entry = link.building ? interiors.entries.find(({ plan }) => plan.id === link.building) : room.entry;
    return entry ? { label: link.label, run: () => {
      enterInterior(entry, link.target, false);
      sound.cue(link.building ? 'skybridge-link' : link.stair ? 'stairs-link' : 'tower-elevator');
    } } : null;
  }

  function placeWalker(x, z) {
    feetY = groundAt(x, z);
    verticalSpeed = 0;
    grounded = true;
    jumpRequested = false;
    strideDistance = 0;
    currentEyeHeight = eyeHeight;
    camera.position.set(x, feetY + eyeHeight, z);
    player.group.position.set(x, feetY, z);
  }

  function captureMouse() {
    if (matchMedia('(pointer: coarse)').matches || !canvas.requestPointerLock || document.pointerLockElement === canvas) return;
    try {
      canvas.requestPointerLock()?.catch(() => {});
    } catch {
      // Embedded previews may disable pointer lock. Mouse motion still works over the view.
    }
  }

  function walkTo(landmark) {
    const target = landmark ?? map.landmarks[0] ?? { x: 0, z: 0 };
    if (target.name === 'MLK stairs and ramp') {
      const landing = sproulDetail?.mlkRamp?.[1] ?? [target.x, target.z];
      const [startX, startZ] = isOpen(target.x, target.z) ? [target.x, target.z] : landing;
      placeWalker(startX, startZ);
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
      player.group.visible = player.shadow.visible = false;
      staminaMeter.hidden = true;
      if (room) leaveInterior();
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    }
    if (!ryan?.active) gameStart.hidden = walking || Boolean(ryan?.introOpen);
    get('instructions').innerHTML = walking ? 'WASD or arrows to move · X to sprint<br>Hold Shift to sneak<br>Right-drag to look · Space to jump<br>Esc for menu · L for mouse look' : 'Drag to rotate · Scroll to zoom<br>Right-drag to pan';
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
    if (!['Campanile', 'Sather Gate', 'Doe Library', 'Memorial Stadium', 'Downtown Berkeley BART',
      'Telegraph Southside', 'Strawberry Canyon', 'Big C'].includes(landmark.name)) continue;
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
    sound.unlock();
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
    if (event.altKey || event.ctrlKey || event.metaKey || ryan.won) return;
    if (ryan.activityOpen) {
      if (event.code === 'Escape') { event.preventDefault(); ryan.closeActivity(); }
      return;
    }
    if (event.code === 'Escape' || (event.code === 'KeyP' && mode === 'walk')) {
      if (!event.repeat) story.handleKey({ code: 'Escape' });
      event.preventDefault();
      return;
    }
    if (story.handleKey(event)) { event.preventDefault(); return; }
    if (mode !== 'walk' || story.blocksMovement() || ryan.won) return;
    sound.unlock();
    if (event.code === 'KeyC') { event.preventDefault(); if (!event.repeat) toggleCamera(); return; }
    if (event.code === 'KeyT') { event.preventDefault(); if (!event.repeat) flashlight.toggle(); return; }
    if (event.code === 'KeyV') { event.preventDefault(); if (!event.repeat) ryan.swipe(); return; }
    if (event.code === 'KeyR') { event.preventDefault(); if (!event.repeat) ryan.requestRestart(); return; }
    if (event.code === 'KeyE') { event.preventDefault(); if (!event.repeat) interact(); return; }
    if (event.code === 'KeyL') { event.preventDefault(); if (!event.repeat) captureMouse(); return; }
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) jumpRequested = true;
      return;
    }
    if (!directions.has(event.code) && !['ShiftLeft', 'ShiftRight', 'KeyX'].includes(event.code)) return;
    event.preventDefault();
    keys.add(event.code);
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
    if (event.code === 'KeyF') story.releaseAttack();
  });
  window.addEventListener('pointerup', () => story.releaseAttack());
  window.addEventListener('pointercancel', () => story.releaseAttack());
  window.addEventListener('blur', stopInput);
  document.addEventListener('visibilitychange', () => {
    previousTime = 0;
    story.releaseAttack();
    keys.clear();
    mouse = null;
    jumpRequested = false;
  });
  document.addEventListener('pointerlockchange', () => { mouse = null; });
  prompt.addEventListener('click', () => {
    interact();
    if (!ryan.activityOpen && !ryan.won) canvas.focus({ preventScroll: true });
  });
  jumpButton.addEventListener('click', () => { jumpRequested = true; canvas.focus({ preventScroll: true }); });
  for (const button of walkPad.querySelectorAll('[data-key], [data-modifier]')) {
    const key = button.dataset.key ?? button.dataset.modifier;
    button.addEventListener('pointerdown', (event) => {
      button.setPointerCapture(event.pointerId);
      sound.unlock();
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
    pitch = THREE.MathUtils.clamp(pitch - dy * 0.00275, -0.65, 0.83);
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (mode !== 'walk' || story.blocksMovement() || ryan.activityOpen || ryan.won) return;
    sound.unlock();
    if (event.pointerType !== 'touch' && event.button === 0) { story.attack(); return; }
    canvas.setPointerCapture(event.pointerId);
    mouse = { x: event.clientX, y: event.clientY };
  });
  canvas.addEventListener('pointerleave', () => { mouse = null; });
  canvas.addEventListener('lostpointercapture', () => { mouse = null; });
  canvas.addEventListener('pointermove', (event) => {
    if (mode !== 'walk' || story.blocksMovement() || ryan.activityOpen || document.pointerLockElement === canvas) return;
    if (firstPerson && event.pointerType === 'mouse' && !canvas.hasPointerCapture(event.pointerId)) {
      look(event.movementX, event.movementY);
      return;
    }
    if (!canvas.hasPointerCapture(event.pointerId)) return;
    if (mouse) look(event.clientX - mouse.x, event.clientY - mouse.y);
    mouse = { x: event.clientX, y: event.clientY };
  });
  document.addEventListener('mousemove', (event) => {
    if (mode === 'walk' && document.pointerLockElement === canvas) look(event.movementX, event.movementY);
  });

  canvas.addEventListener('contextmenu', event => { if (mode === 'walk') event.preventDefault(); });
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = viewport;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    followCamera.aspect = width / height;
    followCamera.updateProjectionMatrix();
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(viewport);
  resize();
  resetMap();

  function draw(time) {
    const elapsed = (time - (previousTime || time)) / 1000;
    const dt = Math.min(0.05, elapsed);
    if (elapsed > 0 && !document.hidden) {
      renderSeconds += elapsed;
      renderedFrames++;
      if (renderSeconds >= 2.5) {
        const fps = renderedFrames / renderSeconds;
        const ratio = renderer.getPixelRatio();
        const next = fps < 25 ? Math.max(0.65, ratio - 0.2) :
          fps > 55 ? Math.min(devicePixelRatio, 1.6, ratio + 0.1) : ratio;
        if (next !== ratio) renderer.setPixelRatio(next);
        renderSeconds = renderedFrames = 0;
      }
    }
    const sneaking = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const wantsSprint = (story.inTutorial ? story.canSprint(keys.has('KeyX')) : keys.has('KeyX')) && !sneaking;
    let running = false;
    previousTime = time;
    if (mode === 'walk' && !ryan.activityOpen && !ryan.won && !story.blocksMovement()) {
      let right = 0;
      let forward = 0;
      for (const key of keys) {
        const [dx, dz] = directions.get(key) ?? [0, 0];
        right += dx;
        forward += dz;
      }
      const position = camera.position;
      const oldX = position.x;
      const oldZ = position.z;
      const wasGrounded = grounded;
      const motion = Math.hypot(right, forward);
      if (!wantsSprint || stamina > 0.34) exhausted = false;
      running = Boolean(motion && wantsSprint && !exhausted && stamina > 0.02);
      if (story.inTutorial) {
        running = Boolean(motion && wantsSprint);
        story.trackSprint(dt, running);
      } else if (running) {
        stamina = Math.max(0, stamina - Math.min(elapsed, 0.27) * 0.25);
        if (stamina <= 0.02) exhausted = true;
      } else {
        stamina = Math.min(1, stamina + Math.min(elapsed, 0.27) * (sneaking ? 0.29 : 0.18));
      }
      if (jumpRequested && grounded) {
        verticalSpeed = 4.7;
        grounded = false;
      }
      jumpRequested = false;
      const dx = motion ? (Math.cos(yaw) * right - Math.sin(yaw) * forward) / motion : 0;
      const dz = motion ? (-Math.sin(yaw) * right - Math.cos(yaw) * forward) / motion : 0;
      const speed = room ? (sneaking ? 1.95 : running ? 5.8 : 3.8) :
        (sneaking ? 2.25 : running ? 8.2 : 5.1);
      const canTraverse = (x, z) => isOpen(x, z) && groundAt(x, z) <= feetY + (grounded ? 0.42 : 0.27);
      const advance = Math.min(elapsed, 0.27);
      const ticks = Math.max(1, Math.ceil(advance / 0.035));
      const stepTime = advance / ticks;
      const dash = story.dodgeMovement(dt);
      for (let tick = 0; tick < ticks; tick++) {
        if (motion) {
          const rise = groundAt(position.x + dx * 0.53, position.z + dz * 0.53) - groundAt(position.x, position.z);
          const pace = speed * ryan.paceMultiplier * stepTime * (1 - THREE.MathUtils.smoothstep(rise, 0.06, 0.42) * 0.48);
          if (canTraverse(position.x + dx * pace, position.z)) position.x += dx * pace;
          if (canTraverse(position.x, position.z + dz * pace)) position.z += dz * pace;
        }
        if (dash.x && canTraverse(position.x + dash.x / ticks, position.z)) position.x += dash.x / ticks;
        if (dash.z && canTraverse(position.x, position.z + dash.z / ticks)) position.z += dash.z / ticks;
        const floor = groundAt(position.x, position.z);
        if (grounded && floor >= feetY - 0.33) {
          feetY = floor;
        } else {
          grounded = false;
          verticalSpeed -= 13.2 * stepTime;
          feetY += verticalSpeed * stepTime;
          if (feetY <= floor) {
            feetY = floor;
            grounded = true;
            verticalSpeed = 0;
          }
        }
      }
      const moved = Math.hypot(position.x - oldX, position.z - oldZ);
      const stepMode = sneaking ? 'sneak' : running ? 'sprint' : 'walk';
      const stepSize = sneaking ? 0.56 : running ? 1.04 : 0.81;
      const landed = !wasGrounded && grounded;
      strideDistance = grounded && !landed ? strideDistance + moved : 0;
      if (landed || strideDistance >= stepSize) {
        strideDistance %= stepSize;
        const surface = room ? (['library', 'theater', 'hall'].includes(room.spec.finish) ? 'wood' : 'tile') :
          (map.footingAt?.(position.x, position.z) ?? 'pavement');
        const intensity = landed ? 0.72 : sneaking ? 0.18 : running ? 0.92 : 0.48;
        sound.footstep({ surface, mode: stepMode, intensity, landing: landed });
        ryan.hear?.({ mode: stepMode, intensity, x: position.x, z: position.z });
      }
      const frameTime = Math.min(elapsed, 0.27);
      currentEyeHeight = THREE.MathUtils.damp(currentEyeHeight, sneaking ? 1.29 : eyeHeight, 13, frameTime);
      staminaMeter.value = Math.round(stamina * 100);
      staminaMeter.hidden = !wantsSprint && stamina >= 0.99;
      player.group.position.set(position.x, feetY, position.z);
      player.update(position.x - oldX, position.z - oldZ, dt);
      position.y = feetY + currentEyeHeight;
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
    } else if (mode === 'map') {
      orbit.update(dt);
    }
    if (mode === 'walk' && !story.cinematic && !story.selectingInMenu()) follow();
    if (!ryan.activityOpen && !ryan.won && !document.hidden) {
      // The scripted camera and bell cues run on screen time, even when rendering is slow.
      story.update(story.cinematic ? elapsed : dt, sneaking);
    }
    const frozen = story.blocksMovement();
    atlas.dataset.modal = String(frozen || ryan.activityOpen || ryan.won);
    if (!frozen) ryan.tick(Math.min(elapsed, 0.27), dt, { running, sneaking, walking: mode === 'walk', clearance: grounded ? 0 : feetY - groundAt(camera.position.x, camera.position.z) });
    sound.setPaused(frozen && !story.cinematic);
    sound.update(time, mode === 'walk' && !story.selectingInMenu(), ryan.active || story.night, ryan.pursuing, room, camera.position, map.landmarks);
    mute.setAttribute('aria-pressed', String(sound.muted));
    const action = nearbyAction();
    prompt.hidden = !action;
    if (action) {
      const text = 'E  ' + action.label;
      if (prompt.textContent !== text) prompt.textContent = text;
    }
    shadowFocus.copy(mode === 'walk' ? camera.position : orbit.target);
    const night = ryan.active || story.night;
    lighting.update(shadowFocus, mode === 'walk', night, room);
    campusLighting.update({
      focus: shadowFocus, room, night, fraction: story.riftProgress,
      dt: Math.min(elapsed, 0.2), paused: frozen || document.hidden || ryan.activityOpen,
      loop: ryan.active ? ryan.run.loop : null, autoFault: ryan.active,
    });
    flashlight.update(followCamera, camera.position, mode === 'walk' && !story.cinematic && !story.selectingInMenu() && !ryan.won, night, room, elapsed);
    renderer.render(scene, mode === 'walk' ? followCamera : camera);
    viewport.classList.toggle('rival-tag', ryan.drawTagScare(renderer, time, followCamera.aspect));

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
    lighting.sun.shadow.needsUpdate = renderer.shadowMap.needsUpdate = true;
    status.hidden = true;
    frame = requestAnimationFrame(draw);
  });
  lighting.update(orbit.target, false, false);
  campusLighting.update({ focus: orbit.target });
  renderer.render(scene, camera);
  status.hidden = true;
  for (const button of [mapMode, walkMode, zoomIn, zoomOut, get('reset')]) button.disabled = false;
  const entry = new URLSearchParams(location.search);
  if (entry.get('mascot') === 'king-warrior') mascotButtons.find(button => button.dataset.mascot === 'king-warrior')?.click();
  if (entry.get('mode') === 'campaign') story.enterCampus();
  else if (entry.get('mode') === 'explore') { story.goExplore(); setMode('walk'); }
  frame = requestAnimationFrame(draw);
}

start().catch((error) => {
  console.error(error);
  get('game-loading').textContent = 'The campus could not start. Refresh in a WebGL-capable browser.';
  status.textContent = 'The 3D campus could not start. Try refreshing in a WebGL-capable browser.';
});
