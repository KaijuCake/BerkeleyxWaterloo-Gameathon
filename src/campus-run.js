import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeCampus } from './campus.js';
import { assetUrl, loadCampusArt } from './campus-materials.js';
import { addArchitecturalFacades, addLandmarks, addPlazaLandmarks, loadDaySky, loadLandmarkModel, makeLighting } from './campus-scene.js';
import { loadCampusTerrain, loadSproul } from './sproul.js';
import { configureInteriors } from './interiors.js';
import { createRyanGame } from './loadout-game.js';
import { createPlayer } from './player.js';
import { createCombatEffects } from './combat-effects.js';
import { WEAPONS } from './combat.js';
import { createMouseLook } from './mouse-look.js';
import { initLookSensitivity } from './look-sensitivity.js';
import { SprintMeter } from './sprint.js';
import { createCampusAudio } from './campus-audio.js';
import { createCampusLighting } from './lighting/director.js';
import { createFlashlight } from './lighting/flashlight.js';
import './campus-run.css';

const get = (id) => document.getElementById(id);
const viewport = get('viewport');
const status = get('status');
const query = new URLSearchParams(window.location.search);
const campaignMode = query.get('mode') === 'campaign';
const initialMascot = query.get('mascot') === 'king-warrior' ? 'king-warrior' : 'oski';
get('entry-title-main').textContent = campaignMode ? 'BERKELEY AFTER THE BELL' : 'BERKELEY CAMPUS';
get('entry-title-mode').textContent = campaignMode ? 'Campaign' : '3D Explorer';
document.title = campaignMode ? 'Berkeley After the Bell — Campaign' : 'Berkeley Campus 3D Explorer';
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
  const interiors = configureInteriors(map, scene, interiorModel, art, playerRadius);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const player = createPlayer(reducedMotion);
  player.group.name = 'Campus mascot';
  player.select(initialMascot);
  scene.add(player.group, player.shadow);
  // The campaign measures distance and aim from the mascot's eyes in both views.
  const playerAnchor = new THREE.Camera();
  playerAnchor.name = 'Campus mascot eye and aim';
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
  const campusLighting = createCampusLighting({ scene, map, renderer, ...lighting, sound, art, reducedMotion });
  const flashlight = createFlashlight(scene, renderer, document.querySelectorAll('[data-flashlight]'),
    walkInputActive, () => canvas.focus({ preventScroll: true }));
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
  const stamina = new SprintMeter();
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
  let firstPerson = false;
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
  const gameStart = get('game-start');
  const gameHud = get('game-hud');
  const jumpButton = get('jump');
  let ryan = null;
  let switchWeapon;
  const chaseTarget = new THREE.Vector3();
  const chaseForward = new THREE.Vector3();
  const chaseDesired = new THREE.Vector3();
  let snapChaseCamera = true;
  let resumeCaptured = false;
  const viewToggle = get('view-toggle');
  const sensitivity = initLookSensitivity();
  const look = createMouseLook(canvas, {
    canLook: () => walkInputActive() && document.hasFocus(),
    turn(dx, dy) {
      const scale = 0.0032 * sensitivity();
      yaw -= dx * scale;
      pitch = clampPitch(pitch - dy * scale);
    },
    updateHint(hint) {
      const line = get('look-hint');
      if (line) line.textContent = ryan?.active && document.pointerLockElement === canvas
        ? hint + ' · Click to attack' : hint;
    },
  });

  function walkInputActive() {
    return mode === 'walk' && gameStart.hidden && !document.hidden && !ryan?.paused && !ryan?.activityOpen;
  }

  function toggleView() {
    if (!walkInputActive()) return;
    firstPerson = !firstPerson;
    pitch = clampPitch(pitch);
    viewToggle.setAttribute('aria-pressed', String(firstPerson));
    player.group.visible = !firstPerson;
    player.shadow.visible = !firstPerson;
    snapChaseCamera = true;
    syncPlayerAnchor();
    updateWalkCamera(0);
  }
  viewToggle.addEventListener('click', () => {
    toggleView();
    canvas.focus({ preventScroll: true });
  });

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

  function clampPitch(value) {
    return firstPerson ? THREE.MathUtils.clamp(value, -Math.PI * 0.49, Math.PI * 0.49)
      : THREE.MathUtils.clamp(value, -0.9, 0.15);
  }

  function setWalkerLook(heading, elevation = 0) {
    yaw = heading;
    pitch = clampPitch(firstPerson ? elevation : elevation - 0.16);
    player.group.rotation.y = yaw;
    syncPlayerAnchor();
    snapChaseCamera = true;
  }

  function syncPlayerAnchor() {
    const { x, z } = player.group.position;
    playerAnchor.position.set(x, feetY + currentEyeHeight, z);
    playerAnchor.rotation.set(pitch, yaw, 0, 'YXZ');
    player.shadow.position.set(x, feetY + 0.035, z);
  }

  function updateWalkCamera(dt) {
    camera.quaternion.copy(playerAnchor.quaternion);
    if (firstPerson) {
      camera.position.copy(playerAnchor.position);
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
    isFirstPerson: () => firstPerson && mode === 'walk',
    getWeaponHand: () => player.weaponHand(),
    playAttack: (index, duration, contact) => {
      player.group.rotation.y = yaw;
      player.playAttack(index, duration, contact);
    },
    get swinging() { return player.swinging; },
    cancelAttack: () => player.clearCombatPose(),
    setLook: setWalkerLook,
    placeWalker, enterRoom: enterInterior, leaveRoom: leaveInterior, beginWalk: () => setMode('walk'),
    clearKeys: () => { keys.clear(); look.endDrag(); jumpRequested = false; },
    captureMouse, focusView: () => canvas.focus({ preventScroll: true }),
    enterNight: () => { lockExploration(true); art.night.value = 1; lighting.enterNight(); },
    enterDay: () => { lockExploration(false); art.night.value = 0; lighting.enterDay(); },
  };
  if (campaignMode) {
    ryan = await createRyanGame({
      scene, map, data, camera: playerAnchor, interiors, assetUrl, sound, reducedMotion,
      combatEffects: createCombatEffects({ viewport, camera, reducedMotion }),
      hud: {
        timer: get('hud-timer'), bellPhase: get('bell-phase'), caches: get('hud-caches'),
        portalGuide: get('portal-guide'), location: get('hud-location'), objective: get('hud-objective'),
        message: get('hud-message'), wallet: get('wallet'), activity: get('activity'),
        health: get('health'), healthValue: get('health-value'), threat: get('threat'),
        start: gameStart, avatar: get('avatar'), reticle: get('aim-reticle'),
      },
      controls: storyControls,
    });
    const loadout = get('loadout');
    const selects = [...loadout.querySelectorAll('select')];
    const slots = get('weapon-slots');
    function showLoadout() {
      const { slots: equipped, activeSlot } = ryan.run;
      selects.forEach((select, index) => {
        const id = equipped[index];
        select.value = id ?? '';
        select.nextElementSibling.textContent = id ? WEAPONS[id].stun + ' s stun' : '';
        for (const option of select.options) {
          option.disabled = Boolean(option.value && option.value !== id && equipped.includes(option.value));
        }
        const button = slots.children[index];
        const name = id ? WEAPONS[id].name : 'Empty';
        button.lastElementChild.textContent = name;
        button.setAttribute('aria-label', 'Slot ' + (index + 1) + ', ' + name);
        button.setAttribute('aria-pressed', String(Boolean(id) && index === activeSlot));
        button.disabled = !id;
      });
      get('swipe').textContent = equipped.some(Boolean) ? 'Attack (Q)' : 'Paw swipe (Q)';
    }
    switchWeapon = index => {
      if (walkInputActive() && ryan.active && ryan.run.selectSlot(index)) showLoadout();
    };
    selects.forEach((select, index) => {
      select.add(new Option('Empty', ''));
      for (const [id, weapon] of Object.entries(WEAPONS)) select.add(new Option(weapon.name, id));
      select.addEventListener('change', () => {
        ryan.run.equip(index, select.value || null);
        showLoadout();
      });
      const button = document.createElement('button');
      button.type = 'button';
      const key = document.createElement('kbd');
      key.textContent = String(index + 1);
      button.append(key, document.createElement('span'));
      button.addEventListener('click', () => switchWeapon(index));
      slots.append(button);
    });
    showLoadout();
    loadout.disabled = false;
    get('start-game').disabled = false;
    get('start-game').addEventListener('click', () => { sound.unlock(); ryan.start(); });
  } else {
    ryan = {
      active: false, introOpen: false, paused: false, activityOpen: false, pursuing: false,
      blocked: () => false, action: () => null, towerLink: () => null, tick: () => {}, hear: () => {},
      start: () => {}, swipe: () => {}, requestRestart: () => {}, togglePause: () => {}, closeActivity: () => {},
      witnessPassage: () => {},
    };
    gameStart.hidden = true;
    gameHud.hidden = true;
  }
  function swipe() {
    if (ryan.active && walkInputActive()) ryan.swipe();
  }
  // An unlocked click captures the mouse. Only a subsequent locked click attacks.
  canvas.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button === 0 && look.locked()) swipe();
  }, { capture: true });
  canvas.addEventListener('contextmenu', event => { if (mode === 'walk') event.preventDefault(); });
  get('swipe').addEventListener('click', swipe);
  get('restart-loop').addEventListener('click', () => {
    if (ryan.active && walkInputActive()) ryan.requestRestart();
  });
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
      !map.blocked(x, z, radius);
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
    setWalkerLook(sproulLobby ? 0.35 : 0, sproulLobby ? -0.055 : 0);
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
    setWalkerLook(entry.facing + Math.PI);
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
    if (look.locked()) { look.refreshHint(); return; }
    if (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) return;
    void look.capture();
  }

  function walkTo(landmark) {
    const target = landmark ?? map.landmarks[0] ?? { x: 0, z: 0 };
    if (target.name === 'MLK stairs and ramp') {
      const landing = sproulDetail?.mlkRamp?.[1] ?? [target.x, target.z];
      const [startX, startZ] = isOpen(target.x, target.z) ? [target.x, target.z] : landing;
      placeWalker(startX, startZ);
      const next = sproulDetail?.mlkRamp?.[2] ?? [target.x - 3, target.z];
      setWalkerLook(Math.atan2(player.group.position.x - next[0], player.group.position.z - next[1]), -0.15);
      return;
    }
    if (target === telegraph || target === sproul || target === lowerSproul) {
      const gate = map.landmarks.find(({ name }) => name === 'Sather Gate') ?? campanile;
      const sight = target === lowerSproul ? { x: -185, z: 201.6 } : gate;
      placeWalker(target.x, target.z);
      setWalkerLook(Math.atan2(target.x - sight.x, target.z - sight.z), target === lowerSproul ? 0.08 : 0.015);
      return;
    }
    const entrance = target.name === 'Campanile' ? null : interiors.forBuilding(target.name);
    if (entrance) {
      placeWalker(entrance.outside.x, entrance.outside.z);
      setWalkerLook(entrance.facing);
      return;
    }
    const tower = target.name === 'Campanile';
    const minimum = Math.max(tower ? 100 : 22, (target.footprint ?? 0) / 2 + 12);
    let fallback = null;
    function place(x, z) {
      placeWalker(x, z);
      setWalkerLook(Math.atan2(x - target.x, z - target.z), tower ? 0.25 : 0);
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
    look.endDrag();
    const walking = mode === 'walk';
    player.group.visible = !walking || !firstPerson;
    player.shadow.visible = player.group.visible;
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
      look.release();
      staminaMeter.hidden = true;
      if (room) leaveInterior();
    }
    if (campaignMode && !ryan?.active) gameStart.hidden = walking || Boolean(ryan?.introOpen);
    get('instructions').innerHTML = walking
      ? 'WASD move · Shift sneak · X sprint<br>Space jump · E interact · C change view<br><span id="look-hint"></span>' +
        (campaignMode ? '<br>Q attack · 1–3 equip · P pause · R reset loop' : '')
      : 'Drag to rotate · Scroll to zoom<br>Right-drag to pan';
    if (walking) {
      look.refreshHint();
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
    if (event.code === 'Escape' && ryan.activityOpen) { ryan.closeActivity(); return; }
    if (event.code === 'Escape') { look.release(); return; }
    if (event.target.matches?.('input, select, textarea, [contenteditable=true]') &&
        !(event.target.id === 'look-sensitivity' && event.code === 'KeyF')) return;
    sound.unlock();
    if (event.code === 'KeyP' && ryan.active && !ryan.activityOpen) {
      event.preventDefault();
      if (!event.repeat) {
        if (!ryan.paused) resumeCaptured = look.locked();
        ryan.togglePause();
        if (ryan.paused) look.release();
        else if (resumeCaptured) captureMouse();
      }
      return;
    }
    if (!walkInputActive()) return;
    if (event.code === 'KeyC') { event.preventDefault(); if (!event.repeat) toggleView(); return; }
    if (event.code === 'KeyT') { event.preventDefault(); if (!event.repeat) flashlight.toggle(); return; }
    if (event.code === 'KeyF') { event.preventDefault(); if (!event.repeat) captureMouse(); return; }
    if (ryan.active && /^Digit[1-3]$/.test(event.code)) {
      event.preventDefault();
      if (!event.repeat) switchWeapon(Number(event.code.slice(-1)) - 1);
      return;
    }
    if (event.code === 'KeyQ') { event.preventDefault(); if (!event.repeat) swipe(); return; }
    if (event.code === 'KeyR') { event.preventDefault(); if (!event.repeat) ryan.requestRestart(); return; }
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
  window.addEventListener('blur', () => { keys.clear(); look.release(); jumpRequested = false; });
  document.addEventListener('visibilitychange', () => {
    previousTime = 0;
    keys.clear();
    if (document.hidden) look.release();
    jumpRequested = false;
  });
  prompt.addEventListener('click', () => {
    sound.unlock();
    interact();
    if (!ryan.activityOpen && !ryan.won) canvas.focus({ preventScroll: true });
  });
  jumpButton.addEventListener('click', () => {
    if (!walkInputActive()) return;
    jumpRequested = true;
    canvas.focus({ preventScroll: true });
  });
  for (const button of walkPad.querySelectorAll('[data-key], [data-modifier]')) {
    const key = button.dataset.key ?? button.dataset.modifier;
    button.addEventListener('pointerdown', (event) => {
      if (!walkInputActive()) return;
      button.setPointerCapture(event.pointerId);
      sound.unlock();
      keys.add(key);
    });
    button.addEventListener('lostpointercapture', () => keys.delete(key));
    button.addEventListener('keydown', (event) => {
      if (event.code === 'Enter' && walkInputActive()) keys.add(key);
    });
    button.addEventListener('keyup', () => keys.delete(key));
    button.addEventListener('blur', () => keys.delete(key));
  }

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
  placeWalker(sproul.x, sproul.z);
  setWalkerLook(Math.atan2(sproul.x - satherGate.x, sproul.z - satherGate.z));
  if (!campaignMode) setMode('walk');

  function draw(time) {
    const elapsed = (time - (previousTime || time)) / 1000;
    const dt = Math.min(0.05, elapsed);
    const sneaking = keys.has('ShiftLeft') || keys.has('ShiftRight');
    const wantsSprint = keys.has('KeyX') && !sneaking;
    let running = false;
    previousTime = time;
    if (walkInputActive()) {
      look.tick(Math.min(elapsed, 0.1));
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
      running = motion > 0 && wantsSprint && !stamina.exhausted;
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
          const pace = speed * stepTime * (1 - THREE.MathUtils.smoothstep(rise, 0.06, 0.42) * 0.48);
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
      stamina.update(frameTime, running && moved > 0.001, sneaking);
      currentEyeHeight = THREE.MathUtils.damp(currentEyeHeight, sneaking ? 1.29 : eyeHeight, 13, frameTime);
      staminaMeter.value = Math.round(stamina.value);
      staminaMeter.hidden = !wantsSprint && stamina.value >= 99;
      position.y = feetY;
      const deltaX = position.x - oldX;
      const deltaZ = position.z - oldZ;
      player.update(deltaX, deltaZ, frameTime);
      if (ryan.active) player.group.rotation.y = yaw;
      syncPlayerAnchor();
    } else if (mode === 'map') {
      orbit.update(dt);
      player.update(0, 0, dt);
      syncPlayerAnchor();
    } else {
      syncPlayerAnchor();
    }
    if (mode === 'walk') updateWalkCamera(dt);
    ryan.tick(elapsed, dt, { running, sneaking, walking: mode === 'walk' });
    sound.update(time, mode === 'walk', ryan.active, ryan.pursuing, room, playerAnchor.position, map.landmarks);
    const action = nearbyAction();
    prompt.hidden = !action;
    if (action) {
      const text = 'E  ' + action.label;
      if (prompt.textContent !== text) prompt.textContent = text;
    }
    shadowFocus.copy(mode === 'walk' ? player.group.position : orbit.target);
    lighting.update(shadowFocus, mode === 'walk', ryan.active, room);
    campusLighting.update({ focus: shadowFocus, room, night: ryan.active, dt,
      paused: ryan.paused || document.hidden || ryan.activityOpen, loop: ryan.run?.loop, autoFault: ryan.active });
    flashlight.update(camera, playerAnchor.position, mode === 'walk' && !ryan.won, ryan.active, room, elapsed);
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
    lighting.sun.shadow.needsUpdate = renderer.shadowMap.needsUpdate = true;
    status.hidden = true;
    frame = requestAnimationFrame(draw);
  });
  if (mode === 'walk') updateWalkCamera(0);
  shadowFocus.copy(mode === 'walk' ? player.group.position : orbit.target);
  lighting.update(shadowFocus, mode === 'walk', ryan.active, room);
  campusLighting.update({ focus: shadowFocus, room, night: ryan.active });
  renderer.render(scene, camera);
  status.hidden = true;
  for (const button of [mapMode, walkMode, zoomIn, zoomOut, get('reset')]) button.disabled = false;
  frame = requestAnimationFrame(draw);
}

start().catch((error) => {
  console.error(error);
  status.textContent = 'The 3D campus could not start. Try refreshing in a WebGL-capable browser.';
});
