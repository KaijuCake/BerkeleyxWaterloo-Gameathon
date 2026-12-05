import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeCampus } from './campus-run-map.js';
import { assetUrl, loadCampusArt } from './campus-materials.js';
import { addArchitecturalFacades, addLandmarks, addPlazaLandmarks, loadDaySky, loadLandmarkModel, makeLighting } from './campus-scene.js';
import { loadCampusTerrain, loadSproul } from './sproul.js';
import { configureInteriors } from './interiors.js';
import { createRyanGame } from './ryan-game.js';
import { createTokenWallet } from './token-wallet.js';
import { createPlayer } from './player.js';
import { createCampusAudio } from './campus-audio.js';
import './campus-run.css';

const get = (id) => document.getElementById(id);
const viewport = get('viewport');
const status = get('status');
const query = new URLSearchParams(window.location.search);
const campaignMode = query.get('mode') === 'campaign';
const initialMascot = query.get('mascot') === 'king-warrior' ? 'king-warrior' : 'oski';
get('entry-title-main').textContent = campaignMode ? 'BERKELEY AFTER THE BELL' : 'CAMPUS SIMULATOR';
get('entry-title-mode').textContent = campaignMode ? 'Campaign' : 'Berkeley';
document.title = campaignMode ? 'Berkeley After the Bell — Campaign' : 'Campus Simulator — Berkeley';
document.querySelector('meta[name="description"]').content = campaignMode
  ? 'A third-person campus campaign through Berkeley after the bell.'
  : 'Explore UC Berkeley in third person, including detailed campus buildings and interiors.';
get('game-start').hidden = !campaignMode;
get('game-hud').hidden = !campaignMode;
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
  const interiors = configureInteriors(map, scene, interiorModel, art);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const player = createPlayer(reducedMotion);
  player.group.name = 'Campus mascot';
  player.select(initialMascot);
  scene.add(player.group, player.shadow);
  const playerAnchor = new THREE.Object3D();
  playerAnchor.name = 'Campus campaign player anchor';
  playerAnchor.visible = false;
  scene.add(playerAnchor);
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', '3D campus view');
  viewport.prepend(canvas);

  const camera = new THREE.PerspectiveCamera(48, 1, 0.25, 5400);
  camera.rotation.order = 'YXZ';
  const orbit = new OrbitControls(camera, canvas);
  orbit.maxPolarAngle = Math.PI * 0.47;
  orbit.minDistance = 45;
  orbit.maxDistance = Math.max(2100, (map.bounds[2] - map.bounds[0]) * 0.99);
  orbit.enableDamping = !reducedMotion;
  orbit.dampingFactor = 0.13;
  orbit.listenToKeyEvents(canvas);

  const keys = new Set();
  const sound = createCampusAudio(assetUrl);
  const mute = get('mute-sound');
  function updateMuteButton() {
    mute.textContent = sound.muted ? 'Unmute' : 'Mute';
    mute.setAttribute('aria-label', sound.muted ? 'Unmute game audio' : 'Mute game audio');
    mute.setAttribute('aria-pressed', String(sound.muted));
  }
  updateMuteButton();
  mute.addEventListener('click', () => {
    sound.setMuted(!sound.muted);
    updateMuteButton();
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
  let pitch = -0.16;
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
  let renderedFrames = 0;
  let renderSeconds = 0;
  let firstPerson = campaignMode;
  const shadowFocus = new THREE.Vector3();
  const gameStart = get('game-start');
  const gameHud = get('game-hud');
  const jumpButton = get('jump');
  let ryan = null;
  const viewButton = get('first-person');
  viewButton.setAttribute('aria-pressed', String(firstPerson));
  viewButton.addEventListener('click', () => {
    firstPerson = !firstPerson;
    viewButton.setAttribute('aria-pressed', String(firstPerson));
    player.group.visible = !firstPerson;
    pitch = THREE.MathUtils.clamp(pitch, -0.9, 0.15);
    snapChaseCamera = true;
    canvas.focus({ preventScroll: true });
  });
  const chaseTarget = new THREE.Vector3();
  const chaseForward = new THREE.Vector3();
  const chaseDesired = new THREE.Vector3();
  let snapChaseCamera = true;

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

  function cameraPitch(value = 0) {
    return THREE.MathUtils.clamp(value - 0.16, -0.9, 0.15);
  }

  function syncPlayerAnchor() {
    const { x, z } = player.group.position;
    playerAnchor.position.set(x, feetY + currentEyeHeight, z);
    player.shadow.position.set(x, feetY + 0.035, z);
  }

  function updateChaseCamera(dt) {
    if (firstPerson) {
      camera.position.copy(playerAnchor.position);
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      return;
    }
    const { x, z } = player.group.position;
    chaseTarget.set(x, feetY + currentEyeHeight * 0.76, z);
    const cosPitch = Math.cos(pitch);
    chaseForward.set(-Math.sin(yaw) * cosPitch, Math.sin(pitch), -Math.cos(yaw) * cosPitch);
    const clearAt = (px, pz) => room
      ? room.open(px - room.origin.x, pz - room.origin.z)
      : !map.blocked(px, pz);
    for (let distance = 8.4; distance >= 1.2; distance -= 0.35) {
      chaseDesired.copy(chaseTarget).addScaledVector(chaseForward, -distance);
      let clear = true;
      const steps = Math.ceil(distance / 0.45);
      for (let index = 1; index <= steps; index++) {
        const t = index / steps;
        const xAt = THREE.MathUtils.lerp(chaseTarget.x, chaseDesired.x, t);
        const zAt = THREE.MathUtils.lerp(chaseTarget.z, chaseDesired.z, t);
        if (!clearAt(xAt, zAt)) { clear = false; break; }
      }
      if (clear) break;
    }
    if (snapChaseCamera || reducedMotion) camera.position.copy(chaseDesired);
    else camera.position.lerp(chaseDesired, 1 - Math.exp(-14 * dt));
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    snapChaseCamera = false;
  }

  function lockExploration(locked) {
    for (const [, button] of [...landmarkButtons, ...pins]) button.disabled = locked;
    for (const button of [mapMode, get('reset')]) button.disabled = locked;
  }

  const sproul = map.landmarks.find(({ name }) => name === 'Sproul Plaza') ?? map.landmarks[0];
  const campanile = map.landmarks.find(({ name }) => name === 'Campanile') ?? map.landmarks[0];
  const satherGate = map.landmarks.find(({ name }) => name === 'Sather Gate') ?? sproul;
  const lowerSproul = map.landmarks.find(({ name }) => name === 'Lower Sproul Plaza') ?? sproul;
  const telegraph = map.landmarks.find(({ name }) => name === 'Telegraph at Bancroft') ?? sproul;
  const storyControls = {
    getRoom: () => room, getYaw: () => yaw,
    setLook: (y, p) => {
      yaw = y;
      pitch = cameraPitch(p);
      player.group.rotation.y = y;
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      snapChaseCamera = true;
    },
    placeWalker, enterRoom: enterInterior, leaveRoom: leaveInterior, beginWalk: () => setMode('walk'),
    clearKeys: () => { keys.clear(); jumpRequested = false; },
    captureMouse,
    enterNight: () => { lockExploration(true); art.night.value = 1; lighting.enterNight(); },
    enterDay: () => { lockExploration(false); art.night.value = 0; lighting.enterDay(); },
  };
  if (campaignMode) {
    ryan = await createRyanGame({
      scene, map, data, camera: playerAnchor, interiors, assetUrl, sound,
      hud: {
        timer: get('hud-timer'), location: get('hud-location'), objective: get('hud-objective'),
        message: get('hud-message'), condition: get('hud-condition'), activity: get('activity'),
        updateWallet: createTokenWallet({ amount: get('wallet'), gain: get('token-gain'), layer: get('token-flight'), camera }),
        start: gameStart, avatar: get('avatar'),
      },
      controls: storyControls,
    });
    get('start-game').addEventListener('click', () => { sound.unlock(); ryan.start(); });
  } else {
    ryan = {
      paceMultiplier: 1, active: false, introOpen: false, paused: false, activityOpen: false, pursuing: false,
      blocked: () => false, action: () => null, towerLink: () => null, tick: () => {}, hear: () => {},
      start: () => {}, swipe: () => {}, reset: () => {}, togglePause: () => {}, closeActivity: () => {},
      witnessPassage: () => {},
    };
    gameStart.hidden = true;
    gameHud.hidden = true;
  }
  function swipe() {
    if (campaignMode && ryan.active && !ryan.paused && !ryan.activityOpen) player.playAttack(1, 0.55);
    ryan.swipe();
  }
  get('swipe').addEventListener('click', swipe);
  get('restart-loop').addEventListener('click', () => ryan.reset());
  const mascotSelect = get('avatar');
  mascotSelect.value = initialMascot === 'king-warrior' ? 'King Warrior' : 'Oski';
  mascotSelect.addEventListener('change', () => {
    player.select(mascotSelect.value === 'King Warrior' ? 'king-warrior' : 'oski');
  });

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
      [[0, 0], [radius, 0], [-radius, 0], [0, radius], [0, -radius]].every(([dx, dz]) => !map.blocked(x + dx, z + dz));
  }

  function groundAt(x, z) {
    if (room) return room.origin.y + room.at(x - room.origin.x, z - room.origin.z);
    return map.heightAt(x, z);
  }

  function enterInterior(entry, level = entry.level, throughDoor = true) {
    const previousRoom = room;
    const from = { x: playerAnchor.position.x, y: playerAnchor.position.y, z: playerAnchor.position.z };
    room = interiors.enter(entry, level);
    roomTitle.textContent = entry.plan.name + ' / ' + room.spec.label;
    roomTitle.hidden = false;
    const { x, z } = room.origin;
    placeWalker(x, z + (throughDoor ? room.spec.depth / 2 - 2.10 : room.spec.depth / 2 * 0.52));
    ryan?.witnessPassage(previousRoom, from, room, { x: playerAnchor.position.x, z: playerAnchor.position.z });
    const sproulLobby = throughDoor && entry.plan.id === 'w24025428' && level === 1;
    yaw = sproulLobby ? 0.35 : 0;
    pitch = cameraPitch(sproulLobby ? -0.055 : 0);
    player.group.rotation.y = yaw;
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    snapChaseCamera = true;
  }

  function leaveInterior(destination = null) {
    if (!room) return;
    const previousRoom = room;
    const from = { x: playerAnchor.position.x, y: playerAnchor.position.y, z: playerAnchor.position.z };
    const entry = destination ?? room.entry;
    room = null;
    interiors.leave();
    roomTitle.hidden = true;
    placeWalker(entry.outside.x, entry.outside.z);
    ryan?.witnessPassage(previousRoom, from, null, entry.outside);
    yaw = entry.facing + Math.PI;
    pitch = cameraPitch();
    player.group.rotation.y = yaw;
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
    snapChaseCamera = true;
  }

  function nearbyAction() {
    if (mode !== 'walk' || ryan?.paused || ryan?.activityOpen) return null;
    const storyAction = ryan?.action();
    if (storyAction || (ryan?.introOpen && !ryan.active)) return storyAction;
    const { x, z } = player.group.position;
    if (!room) {
      const entrance = interiors.nearest(x, z);
      return entrance ? { label: 'Enter ' + entrance.plan.name, run: () => {
        enterInterior(entrance);
        sound.cue('door-open');
      } } : null;
    }

    const localX = x - room.origin.x;
    const localZ = z - room.origin.z;
    if (room.hasExit && Math.hypot(localX, localZ - room.spec.depth / 2 + 0.65) < 2.10) {
      const exit = interiors.entries.find((entry) => entry.plan === room.entry.plan && entry.level === room.level);
      if (exit) return { label: 'Exit to campus', run: () => {
        leaveInterior(exit);
        sound.cue('door-exit');
      } };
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
    player.group.position.set(x, feetY, z);
    player.group.rotation.y = yaw;
    syncPlayerAnchor();
    snapChaseCamera = true;
  }

  function captureMouse() {
    canvas.focus({ preventScroll: true });
  }

  function walkTo(landmark) {
    const target = landmark ?? map.landmarks[0] ?? { x: 0, z: 0 };
    if (target.name === 'MLK stairs and ramp') {
      const landing = sproulDetail?.mlkRamp?.[1] ?? [target.x, target.z];
      const [startX, startZ] = isOpen(target.x, target.z) ? [target.x, target.z] : landing;
      placeWalker(startX, startZ);
      const next = sproulDetail?.mlkRamp?.[2] ?? [target.x - 3, target.z];
      yaw = Math.atan2(player.group.position.x - next[0], player.group.position.z - next[1]);
      pitch = cameraPitch(-0.15);
      player.group.rotation.y = yaw;
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      snapChaseCamera = true;
      return;
    }
    if (target === telegraph || target === sproul || target === lowerSproul) {
      const gate = map.landmarks.find(({ name }) => name === 'Sather Gate') ?? campanile;
      const sight = target === lowerSproul ? { x: -185, z: 201.6 } : gate;
      placeWalker(target.x, target.z);
      yaw = Math.atan2(target.x - sight.x, target.z - sight.z);
      pitch = cameraPitch(target === lowerSproul ? 0.08 : 0.015);
      player.group.rotation.y = yaw;
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      snapChaseCamera = true;
      return;
    }
    const entrance = target.name === 'Campanile' ? null : interiors.forBuilding(target.name);
    if (entrance) {
      placeWalker(entrance.outside.x, entrance.outside.z);
      yaw = entrance.facing;
      pitch = cameraPitch();
      player.group.rotation.y = yaw;
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      snapChaseCamera = true;
      return;
    }
    const tower = target.name === 'Campanile';
    const minimum = Math.max(tower ? 100 : 22, (target.footprint ?? 0) / 2 + 12);
    let fallback = null;
    function place(x, z) {
      placeWalker(x, z);
      yaw = Math.atan2(x - target.x, z - target.z);
      pitch = cameraPitch(tower ? 0.25 : 0);
      player.group.rotation.y = yaw;
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      snapChaseCamera = true;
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
    viewButton.hidden = !walking;
    player.group.visible = !walking || !firstPerson;
    camera.fov = walking ? 70 : 48;
    camera.updateProjectionMatrix();
    viewport.dataset.mode = mode;
    mapMode.setAttribute('aria-pressed', String(!walking));
    walkMode.setAttribute('aria-pressed', String(walking));
    zoomIn.disabled = walking;
    zoomOut.disabled = walking;
    walkPad.hidden = !walking;
    if (!walking) {
      staminaMeter.hidden = true;
      if (room) leaveInterior();
    }
    if (campaignMode && !ryan?.active) gameStart.hidden = walking || Boolean(ryan?.introOpen);
    get('instructions').innerHTML = walking
      ? 'WASD move · Shift sneak · X sprint<br>Space jump · E interact<br>Look with mouse in first person · Drag to look in third person' + (campaignMode ? '<br>Q swipe · P pause · R reset loop' : '')
      : 'Drag to rotate · Scroll to zoom<br>Right-drag to pan';
    if (walking) {
      walkTo(selected);
      snapChaseCamera = true;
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
    if (mode !== 'walk' || event.altKey || event.ctrlKey || event.metaKey) return;
    sound.unlock();
    if (event.code === 'Escape' && ryan.activityOpen) { ryan.closeActivity(); return; }
    if (event.code === 'KeyP') { event.preventDefault(); if (!event.repeat) ryan.togglePause(); return; }
    if (ryan.activityOpen || ryan.paused) return;
    if (event.code === 'KeyQ') { event.preventDefault(); if (!event.repeat) swipe(); return; }
    if (event.code === 'KeyR') { event.preventDefault(); if (!event.repeat) ryan.reset(); return; }
    if (event.code === 'KeyE') { event.preventDefault(); if (!event.repeat) interact(); return; }
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) jumpRequested = true;
      return;
    }
    if (!directions.has(event.code) && !['ShiftLeft', 'ShiftRight', 'KeyX'].includes(event.code)) return;
    event.preventDefault();
    keys.add(event.code);
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => { keys.clear(); mouse = null; jumpRequested = false; });
  document.addEventListener('visibilitychange', () => {
    previousTime = 0;
    keys.clear();
    mouse = null;
    jumpRequested = false;
  });
  prompt.addEventListener('click', () => { sound.unlock(); interact(); canvas.focus({ preventScroll: true }); });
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
    pitch = THREE.MathUtils.clamp(pitch - dy * 0.00275, firstPerson ? -1.35 : -0.9, firstPerson ? 1.35 : 0.15);
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (mode !== 'walk') return;
    if (event.pointerType !== 'touch' && event.button !== 2) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    mouse = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
  });
  canvas.addEventListener('pointerup', (event) => {
    if (mouse?.pointerId === event.pointerId) mouse = null;
  });
  canvas.addEventListener('pointercancel', () => { mouse = null; });
  canvas.addEventListener('lostpointercapture', () => { mouse = null; });
  canvas.addEventListener('contextmenu', (event) => { if (mode === 'walk') event.preventDefault(); });
  canvas.addEventListener('pointermove', (event) => {
    if (mode !== 'walk' || ryan.paused || ryan.activityOpen) return;
    if (firstPerson && event.pointerType === 'mouse' && !mouse) {
      look(event.movementX, event.movementY);
      return;
    }
    if (mouse?.pointerId !== event.pointerId) return;
    if (mouse) look(event.clientX - mouse.x, event.clientY - mouse.y);
    mouse = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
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
  gameStart.hidden = !campaignMode;
  gameHud.hidden = !campaignMode;
  selected = sproul;
  yaw = Math.atan2(sproul.x - satherGate.x, sproul.z - satherGate.z);
  pitch = cameraPitch();
  placeWalker(sproul.x, sproul.z);
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
  if (!campaignMode) setMode('walk');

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
    const wantsSprint = keys.has('KeyX') && !sneaking;
    let running = false;
    previousTime = time;
    if (mode === 'walk' && !ryan.activityOpen && !ryan.paused) {
      let right = 0;
      let forward = 0;
      for (const key of keys) {
        const [dx, dz] = directions.get(key) ?? [0, 0];
        right += dx;
        forward += dz;
      }
      const position = player.group.position;
      const oldX = position.x;
      const oldZ = position.z;
      const wasGrounded = grounded;
      const motion = Math.hypot(right, forward);
      if (!wantsSprint || stamina > 0.34) exhausted = false;
      running = Boolean(motion && wantsSprint && !exhausted && stamina > 0.02);
      if (running) {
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
      for (let tick = 0; tick < ticks; tick++) {
        if (motion) {
          const rise = groundAt(position.x + dx * 0.53, position.z + dz * 0.53) - groundAt(position.x, position.z);
          const pace = speed * ryan.paceMultiplier * stepTime * (1 - THREE.MathUtils.smoothstep(rise, 0.06, 0.42) * 0.48);
          if (canTraverse(position.x + dx * pace, position.z)) position.x += dx * pace;
          if (canTraverse(position.x, position.z + dz * pace)) position.z += dz * pace;
        }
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
      position.y = feetY;
      const deltaX = position.x - oldX;
      const deltaZ = position.z - oldZ;
      player.update(deltaX, deltaZ, frameTime);
      syncPlayerAnchor();
    } else if (mode === 'map') {
      orbit.update(dt);
      player.update(0, 0, dt);
      syncPlayerAnchor();
    } else {
      player.update(0, 0, dt);
      syncPlayerAnchor();
    }
    ryan.tick(Math.min(elapsed, 0.27), dt, {
      running, sneaking, walking: mode === 'walk',
      clearance: grounded ? 0 : feetY - groundAt(playerAnchor.position.x, playerAnchor.position.z),
    });
    sound.update(time, mode === 'walk', ryan.active, ryan.pursuing, room, playerAnchor.position, map.landmarks);
    if (mode === 'walk') updateChaseCamera(dt);
    const action = nearbyAction();
    prompt.hidden = !action;
    if (action) {
      const text = 'E  ' + action.label;
      if (prompt.textContent !== text) prompt.textContent = text;
    }
    shadowFocus.copy(mode === 'walk' ? player.group.position : orbit.target);
    lighting.update(camera, shadowFocus, mode === 'walk', ryan.active);
    renderer.render(scene, camera);
    viewport.classList.toggle('rival-tag', campaignMode && ryan.drawTagScare(renderer, time, camera.aspect));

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
  if (mode === 'walk') updateChaseCamera(0);
  shadowFocus.copy(mode === 'walk' ? player.group.position : orbit.target);
  lighting.update(camera, shadowFocus, mode === 'walk', ryan.active);
  renderer.render(scene, camera);
  status.hidden = true;
  for (const button of [mapMode, walkMode, zoomIn, zoomOut, get('reset')]) button.disabled = false;
  frame = requestAnimationFrame(draw);
}

start().catch((error) => {
  console.error(error);
  status.textContent = 'The 3D campus could not start. Try refreshing in a WebGL-capable browser.';
});
