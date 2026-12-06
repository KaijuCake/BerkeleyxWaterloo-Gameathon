import { RouteMemory, requestAmbush } from './route-memory.js';
import { indoorDirections } from './indoor-directions.js';
import { makeTagScare } from './tag-scare.js';
import { makeRivalTrap } from './rival-trap.js';
import { applyCombatDamage } from './combat-damage.js';
import { makeWalkingDirections } from './walking-directions.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Rival, canSee } from './rival.js';
import { makeRivalAvatar } from './rival-avatar.js';
import { CampusRun } from './run.js';
import { errands } from './errands.js';
import { buildPlazaModels, makeStations } from './stations.js';
import { makePaperMonitors } from './paper-monitors.js';
import { createVisionCone, monitorSees, monitorVision } from './vision-cone.js';
import { ageMonitorClues, heardImpact, hearMonitorStep, monitorTagReport, witnessMonitorFall } from './monitor-alerts.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clearOffsets = [[0, 0], [0.32, 0], [-0.32, 0], [0, 0.32], [0, -0.32]];
const colors = { purple: 0x9a65ff, blue: 0x65bbff };


function clock(seconds) {
  const remaining = Math.max(0, Math.ceil(seconds));
  return String(Math.floor(remaining / 60)).padStart(2, '0') + ':' + String(remaining % 60).padStart(2, '0');
}

function makePaw(scene, camera, fur) {
  const group = new THREE.Group();
  for (const [x, y, size] of [[0, 0, 0.16], [-0.10, 0.12, 0.065], [0, 0.16, 0.073], [0.10, 0.12, 0.065]]) {
    const part = new THREE.Mesh(new THREE.SphereGeometry(size, 12, 8), fur);
    part.position.set(x, y, 0);
    group.add(part);
  }
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.14, 0.18, 14), new THREE.MeshStandardMaterial({ color: 0x124980 }));
  cuff.position.y = -0.15;
  group.add(cuff);
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc949, roughness: 0.74 });
  const glove = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.024, 8, 22), gold);
  glove.position.set(0, -0.095, 0.019);
  glove.rotation.x = Math.PI / 2;
  group.add(glove);
  const pennant = new THREE.Group();
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.48, 7), gold);
  const triangle = new THREE.Shape();
  triangle.moveTo(0, 0);
  triangle.lineTo(-0.34, 0.065);
  triangle.lineTo(0, 0.16);
  triangle.closePath();
  const flag = new THREE.Mesh(new THREE.ShapeGeometry(triangle),
    new THREE.MeshStandardMaterial({ color: 0x8a70e8, side: THREE.DoubleSide }));
  flag.position.y = 0.08;
  pennant.add(rod, flag);
  pennant.position.set(-0.1, 0.17, -0.08);
  pennant.rotation.z = 0.18;
  group.add(pennant);
  glove.visible = pennant.visible = false;
  group.scale.setScalar(0.57);
  group.position.set(0.29, -0.23, -0.60);
  group.visible = false;
  camera.add(group);
  if (!camera.parent) scene.add(camera);
  return { group, cuff, glove, pennant };
}

async function makeScenarioProps(scene, map, gate, towerDoor, assetUrl) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  const seal = new THREE.Group();
  group.add(seal);
  seal.position.set(gate.x, map.heightAt(gate.x, gate.z) + 0.12, gate.z);
  const fallback = new THREE.Mesh(new THREE.RingGeometry(4, 5.1, 44),
    new THREE.MeshBasicMaterial({ color: colors.purple, transparent: true, opacity: 0.74, side: THREE.DoubleSide }));
  fallback.rotation.x = -Math.PI / 2;
  seal.add(fallback);
  const chestParts = [];
  let plazaModels;
  try {
    const library = (await new GLTFLoader().loadAsync(assetUrl('models/flip-side.glb'))).scene;
    plazaModels = buildPlazaModels(library);
    let hasSeal = false;
    const beacon = new THREE.Group();
    library.traverse((part) => {
      if (part.isMesh && part.name.startsWith('chest_')) chestParts.push(part);
      if (part.name === 'seal') {
        const model = part.clone(true);
        model.scale.setScalar(0.85);
        seal.add(model);
        hasSeal = true;
      }
      if (['beacon_base', 'beacon_core'].includes(part.name)) beacon.add(part.clone(true));
    });
    if (hasSeal) seal.remove(fallback);
    if (beacon.children.length) {
      beacon.position.set(towerDoor.x, map.heightAt(towerDoor.x, towerDoor.z), towerDoor.z);
      beacon.scale.setScalar(1.15);
      group.add(beacon);
    }
  } catch (error) {
    console.warn('Optional Flip Side props unavailable.', error);
  }
  return { group, seal, chestParts, plazaModels };
}

function walkableStation(room, x, z, chest = false) {
  const fits = (px, pz) => room.open(px, pz) && (!chest ||
    [-1.05, 0, 1.05].every(dx => [-0.62, 0, 0.62].every(dz => room.open(px + dx, pz + dz))));
  if (fits(x, z)) return { x, z };
  for (let ring = 1; ring <= 8; ring++) {
    for (let direction = 0; direction < 12; direction++) {
      const angle = Math.PI * direction / 6;
      const tx = x + Math.cos(angle) * ring * 0.40;
      const tz = z + Math.sin(angle) * ring * 0.40;
      if (fits(tx, tz)) return { x: tx, z: tz };
    }
  }
  return { x, z };
}

export async function createRyanGame({ scene, map, data, camera, interiors, assetUrl, hud, controls, sound }) {
  const run = new CampusRun();
  const startEntry = interiors.forBuilding('Sproul Hall');
  const towerEntry = interiors.forBuilding('Campanile');
  const sproul = map.landmarks.find(({ name }) => name === 'Sproul Plaza') ?? map.landmarks[0];
  const gate = map.landmarks.find(({ name }) => name === 'Sather Gate') ?? sproul;
  const towerDoor = towerEntry?.outside ?? map.landmarks.find(({ name }) => name === 'Campanile') ?? sproul;
  const startDoor = startEntry?.outside ?? sproul;
  const gladePoint = data.places.find(([name]) => name === 'Memorial Glade')?.[1];
  const glade = gladePoint ? { x: gladePoint[0], z: gladePoint[1] } : { x: -118, z: -155 };
  const say = (text) => { hud.message.textContent = text; };
  const tasks = errands(hud.activity, run, say, () => {
    controls.clearKeys();
    if (document.pointerLockElement) document.exitPointerLock();
  });
  const stationMap = { ...map, blocked: (x, z) => map.blocked(x, z) || Boolean(map.borderBlocked?.(x, z, 0.20)) };
  const scenery = await makeScenarioProps(scene, map, gate, towerDoor, assetUrl);
  const stations = makeStations(scene, stationMap, sproul, glade, towerDoor, scenery.chestParts, scenery.plazaModels);
  for (const station of stations) station.group.name = station.id;
  const stationAnchors = new WeakMap();
  let outdoorDirections;
  const roomDirections = new WeakMap();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let rewardOrigin = null;
  const memory = new RouteMemory();
  const trap = makeRivalTrap(scene, map);
  let plannerRequest = null;
  let learnedAmbush = null;
  let trapCooldown = 18;
  const routes = [];
  const routeMarkers = [
    { name: 'Sather Gate', x: gate.x, z: gate.z },
    { name: 'Glade approach', x: glade.x - 9, z: glade.z + 10 },
    ...['Doe Library', 'Wheeler Hall'].flatMap((name) => {
      const entrance = interiors.forBuilding(name);
      return entrance ? [{ name: name + ' entrance', ...entrance.outside }] : [];
    }),
  ];
  const fur = new THREE.MeshStandardMaterial({ color: 0xc69555 });
  const paw = makePaw(scene, camera, fur);
  const avatar = makeRivalAvatar(scene, fur);
  const impactPosition = new THREE.Vector3();
  let rivalRecoil = 0;
  const tagScare = makeTagScare(avatar.head, matchMedia('(prefers-reduced-motion: reduce)'));
  const rival = new Rival();
  let rivalRoom = null;
  let passage = null;
  let tagReport = null;
  const returnRoute = [];
  let stun = 0;
  let patrolDirections;
  const sameFloor = (a, b) => (a?.group ?? null) === (b?.group ?? null);
  function rivalWorld(room) {
    const height = room ? (x, z) => room.origin.y + room.at(x - room.origin.x, z - room.origin.z) : map.heightAt;
    const opaque = room ? (x, z) => !room.open(x - room.origin.x, z - room.origin.z) : map.blocked;
    const open = room ? (x, z) => !opaque(x, z) : (x, z) => {
      const [west, north, east, south] = map.bounds;
      return x > west + 6 && x < east - 6 && z > north + 6 && z < south - 6 &&
        !map.borderBlocked(x, z, 0.28) && clearOffsets.every(([dx, dz]) => !map.blocked(x + dx, z + dz));
    };
    function clearSight(from, to) {
      const count = Math.ceil(distance(from, to) / 0.38);
      const eye = height(from.x, from.z) + 1.58;
      const targetEye = to.y ?? height(to.x, to.z) + 1.3;
      for (let i = 1; i < count; i++) {
        const t = i / count;
        const x = from.x + (to.x - from.x) * t, z = from.z + (to.z - from.z) * t;
        if (opaque(x, z) || height(x, z) + 0.06 > eye + (targetEye - eye) * t) return false;
      }
      return true;
    }
    const waypoint = room ? null : (position, goal) => {
      patrolDirections ??= makeWalkingDirections(data.paths ?? [], (x, z) => !open(x, z));
      return patrolDirections(position, goal);
    };
    return { height, open, opaque, clearSight, waypoint, indoors: Boolean(room), grid: room ? 0.7 : 1.8 };
  }
  let world = rivalWorld(null);
  function outsidePatrol() {
    return [startDoor, gate, interiors.forBuilding('Doe Library')?.outside,
      stations.find(station => station.id === 'box-glade'), towerDoor, sproul]
      .filter(p => p && world.open(p.x, p.z));
  }
  function seedRival(anchor) {
    for (const foe of fighters) foe.hp = 24;
    rivalRoom = passage = tagReport = null;
    returnRoute.length = 0;
    stun = rivalRecoil = 0;
    world = rivalWorld(null);
    const patrol = outsidePatrol();
    const start = [anchor, stations.find(station => station.id === 'box-club'), gate, ...patrol]
      .find(p => p && world.open(p.x, p.z)) ?? sproul;
    rival.reset(start, patrol);
    avatar.update(rival, world, 0, 0, { present: true, viewer: camera.position });
  }
  function witnessPassage(fromRoom, fromPoint, intoRoom, arrival) {
    if (!active || stun || !rival.spotted || !sameFloor(rivalRoom, fromRoom) ||
        !canSee(rival, fromPoint, false, world)) return;
    passage = { from: { ...fromPoint }, intoRoom, arrival };
    rival.remember(fromPoint, 'sight');
    rival.spotted = false;
  }
  function updateRival(elapsed, room, sneaking, walking) {
    const present = sameFloor(room, rivalRoom);
    const player = present && walking ? camera.position : null;
    const dt = Math.min(elapsed, 0.27);
    let moved = 0;
    stun = Math.max(0, stun - dt);
    rivalRecoil = Math.max(0, rivalRecoil - dt);
    if (!stun) {
      if (fighters[0].hp === 0) fighters[0].hp = 24;
      if (tagReport) {
        if (!rivalRoom) {
          // A confirmed outdoor tag supersedes an older doorway or sound clue.
          passage = null;
          if (!rival.spotted) rival.remember(tagReport, 'tag');
          tagReport = null;
        } else if (returnRoute.length && passage !== returnRoute.at(-1)) {
          passage = returnRoute.at(-1);
          rival.remember(passage.from, 'route');
        }
      }
      const ticks = Math.max(1, Math.ceil(dt / 0.065));
      for (let i = 0; i < ticks; i++) moved += rival.tick(dt / ticks, player, sneaking, world);
      // A player may double back through a door before the rival gets there.
      if (player && rival.spotted) passage = tagReport = null;
      if (passage && distance(rival, passage.from) < 0.9) {
        const back = returnRoute.at(-1);
        if (back && sameFloor(back.intoRoom, passage.intoRoom)) returnRoute.pop();
        else if (passage.intoRoom) {
          returnRoute.push({ from: passage.arrival, intoRoom: rivalRoom, arrival: passage.from });
        } else returnRoute.length = 0;
        rivalRoom = passage.intoRoom;
        world = rivalWorld(rivalRoom);
        const arrival = passage.arrival;
        const next = rivalRoom
          ? [{ x: arrival.x, z: arrival.z - 4 }, arrival].filter(p => world.open(p.x, p.z))
          : outsidePatrol();
        rival.reset(arrival, next);
        rival.remember(arrival, 'sight');
        passage = null;
      } else if (!rival.clue) {
        passage = rivalRoom ? returnRoute.at(-1) : null;
        if (passage) rival.remember(passage.from, 'route');
      }
      if (sameFloor(room, rivalRoom) && player && rival.spotted && distance(rival, player) < 1.0 && hitDelay <= 0 && !controls.evading()) {
        run.takeTag(controls.armor());
        sound?.hurt();
        hitDelay = 2.5;
        tagScare.trigger(performance.now());
        stun = 2.0;
        rival.spotted = false;
        rival.exposure = 0;
        if (run.hp <= 0) { reset('The rival tagged you out. A new loop begins.', 'monster-caught'); return; }
        say('The rival tagged you. Break sight or use V to stun.');
      }
    }
    avatar.update(rival, world, moved, dt, {
      present: sameFloor(room, rivalRoom), viewer: walking ? camera.position : null, stunned: stun > 0, recoil: rivalRecoil, reducedMotion: reducedMotion.matches, sneaking,
    });
  }
  const troops = makePaperMonitors(scene);
  const outside = rivalWorld(null);
  const monitorFields = troops.map(troop => {
    const field = createVisionCone(troop.name + ' field of view', 16, 5);
    scene.add(field.mesh);
    return field;
  });

  const introRing = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.12, 14, 42),
    new THREE.MeshBasicMaterial({ color: colors.blue }));
  introRing.position.set(startDoor.x, map.heightAt(startDoor.x, startDoor.z) + 1.55, startDoor.z);
  introRing.rotation.y = startEntry?.facing ?? 0;
  introRing.visible = false;
  scene.add(introRing);

  let active = false;
  let introOpen = false;
  let target = null;
  let roadblock = null;
  let examPending = false;
  let searching = false;
  let previousYaw = 0;
  let spill = 0;
  let nextPing = 0;
  let attackDelay = 0;
  let pendingSwipe = null;
  let hitDelay = 0;
  let hearingTime = 0;

  function seedPatrols() {
    const patrolAreas = [sproul, glade];
    const directions = [Math.PI * 0.22, Math.PI * 1.18];
    for (const [index, troop] of troops.entries()) {
      const center = patrolAreas[index];
      let anchor = center;
      for (let i = 0; i < 12; i++) {
        const angle = directions[index] + i * Math.PI / 6;
        const point = { x: center.x + Math.cos(angle) * 23, z: center.z + Math.sin(angle) * 23 };
        if (clearOffsets.every(([dx, dz]) => !map.blocked(point.x + dx, point.z + dz))) {
          anchor = point;
          break;
        }
      }
      troop.userData.patrol = anchor;
      troop.userData.sighting = null;
      troop.userData.investigation = null;
      troop.userData.sawPlayer = false;
      troop.userData.scan = 0;
      troop.userData.patrolYaw = Math.atan2(center.x - anchor.x, center.z - anchor.z);
      troop.rotation.y = troop.userData.patrolYaw;
      troop.userData.deployed = true;
      troop.position.set(anchor.x, map.heightAt(anchor.x, anchor.z) + 2, anchor.z);
      troop.visible = !controls.getRoom();
    }
  }

  function dispatch(point) {
    target = { x: point.x, z: point.z };
    if (!rivalRoom && !passage) rival.report(point, 'signal');
    for (const [index, troop] of troops.entries()) {
      if (!troop.userData.deployed) {
        let base = index ? glade : sproul;
        for (let step = 0; step < 16; step++) {
          const angle = (index * 8 + step) * Math.PI / 8;
          const x = point.x + Math.cos(angle) * 20;
          const z = point.z + Math.sin(angle) * 20;
          if (!map.blocked(x, z)) { base = { x, z }; break; }
        }
        troop.position.set(base.x, map.heightAt(base.x, base.z) + 2, base.z);
        troop.userData.deployed = true;
      }
      troop.visible = !controls.getRoom();
    }
  }

  function clearTemporaryState() {
    controls.resetCombat();
    target = null;
    searching = false;
    examPending = false;
    nextPing = 0;
    attackDelay = 0;
    pendingSwipe = null;
    hitDelay = 0;
    spill = 0;
    hearingTime = 0;
    for (const troop of troops) {
      troop.userData.deployed = false;
      troop.userData.stun = 0;
      troop.visible = false;
    }
    for (const field of monitorFields) field.mesh.visible = false;
    controls.clearKeys();
    tasks.close();
  }

  function reset(message = 'Notebook closed. A new loop begins.', reason = 'respawn-anchor') {
    if (!active) return;
    const died = reason === 'monster-caught';
    const candidates = memory.finish(died);
    plannerRequest?.abort();
    trap.clear();
    trapCooldown = 18;
    if (controls.getRoom()) controls.leaveRoom();
    run.reset();
    sound?.cue(reason);
    roadblock = routes.find((mark) => !mark.name.startsWith('Doe')) ?? routes[0] ?? null;
    routes.length = 0;
    if (died && candidates.length) learnedAmbush = candidates[0].point;
    seedRival(roadblock ?? sproul);
    if (learnedAmbush) {
      trap.arm(learnedAmbush);
      rival.remember(learnedAmbush, 'route');
    }
    clearTemporaryState();
    controls.placeWalker(startDoor.x, startDoor.z);
    seedPatrols();
    if (run.prediction) {
      const guard = stations.find((station) => station.label === run.prediction);
      const next = guard?.area ? interiors.forBuilding(guard.area)?.outside : guard;
      if (next) dispatch(next);
    }
    if (died && candidates.length) {
      const request = plannerRequest = new AbortController();
      const loop = run.loop;
      requestAmbush(candidates, request.signal).then(choice => {
        if (!choice || !active || run.loop !== loop || request.signal.aborted) return;
        const previous = learnedAmbush;
        learnedAmbush = choice.point;
        if (trap.armed && distance(camera.position, previous) > 24 && distance(camera.position, choice.point) > 24) {
          trap.arm(choice.point);
          if (!rival.spotted && !rivalRoom) rival.remember(choice.point, 'route');
        }
      }).catch(() => {}); // Local movement memory stays active if the planner is offline.
    }
    say(message + (learnedAmbush ? ' The rival learned your route. Jump or skirt amber traps.' : roadblock ? ' The rival remembers ' + roadblock.name + '.' :
      run.prediction ? ' The rival remembers ' + run.prediction + '.' : ''));
  }

  function start() {
    if (run.won) { location.reload(); return; }
    if (active) return;
    if (controls.getRoom()) controls.leaveRoom();
    if (!introOpen) {
      introOpen = true;
      hud.start.hidden = true;
      controls.beginWalk();
      const angle = startEntry?.facing ?? 0;
      const offsets = [2.0, 1.0, 0];
      let spawn = startDoor;
      for (const offset of offsets) {
        const x = startDoor.x + Math.sin(angle) * offset;
        const z = startDoor.z + Math.cos(angle) * offset;
        if (clearOffsets.every(([dx, dz]) => !map.blocked(x + dx, z + dz))) { spawn = { x, z }; break; }
      }
      controls.placeWalker(spawn.x, spawn.z);
      controls.setLook(Math.atan2(spawn.x - startDoor.x, spawn.z - startDoor.z), 0);
      introRing.visible = true;
      paw.group.visible = false;
      paw.cuff.visible = false;
      controls.focusView();
      return;
    }
    introRing.visible = false;
    active = true;
    sound?.rift();
    controls.enterNight();
    document.body.classList.add('flip-side');
    hud.start.hidden = true;
    controls.beginWalk();
    controls.placeWalker(startDoor.x, startDoor.z);
    controls.setLook(Math.atan2(startDoor.x - sproul.x, startDoor.z - sproul.z), 0);
    seedPatrols();
    seedRival(sproul);
    say('Find the club notice on Sproul, the archive shelf in Doe, and the lost-and-found bench on the Glade.');
    controls.focusView();
  }

  function win() {
    if (!run.ring()) return;
    plannerRequest?.abort();
    trap.clear();
    active = false;
    clearTemporaryState();
    if (controls.getRoom()) controls.leaveRoom();
    avatar.group.visible = avatar.cone.visible = false;
    scenery.group.visible = false;
    paw.group.visible = false;
    for (const station of stations) station.group.visible = false;
    document.body.classList.remove('flip-side');
    controls.enterDay();
    controls.placeWalker(startDoor.x, startDoor.z);
    if (document.pointerLockElement) document.exitPointerLock();
    hud.start.querySelector('h2').textContent = 'One bell. Back at Sproul.';
    const eyebrow = hud.start.querySelector('.eyebrow');
    if (eyebrow) eyebrow.textContent = 'REAL WORLD / ESCAPED';
    const copy = hud.start.querySelector('#intro-copy');
    if (copy) copy.textContent = controls.mascotName() + ' escaped with ' + run.wallet + ' tokens in ' + run.loop + ' loop(s). Earned ' + (run.wallet + run.spent) + ' · Spent ' + run.spent;
    const button = hud.start.querySelector('#start-game');
    if (button) button.textContent = 'New run';
    hud.start.hidden = false;
    sound?.finish();
  }

  function visibleStation(station) {
    if (station.id === 'bud') return searching && !run.earbud;
    if (station.id === 'bell') return run.tower === 'summit';
    if (station.kind === 'key') {
      const token = station.id.slice(4);
      return !run.keys.has(token) && !run.open.has(token);
    }
    if (station.kind === 'chest') {
      const token = station.id.slice(4);
      return !run.open.has(token) || (run.lastChest === token && !run.finalKey);
    }
    return true;
  }

  function stationPosition(station, room) {
    if (!room) return { x: station.x, z: station.z };
    let anchor = stationAnchors.get(station);
    if (!anchor || anchor.roomGroup !== room.group) {
      anchor = { ...walkableStation(room, station.x, station.z, station.kind === 'chest'), roomGroup: room.group };
      stationAnchors.set(station, anchor);
    }
    return { x: room.origin.x + anchor.x, z: room.origin.z + anchor.z };
  }

  function stationAction(station) {
    rewardOrigin = station.group.position.clone();
    rewardOrigin.y += station.chest ? 1.2 : 0.9;
    const { id, kind, label } = station;
    if (run.trail.at(-1) !== label) run.trail.push(label);
    if (kind === 'key') {
      const key = id.slice(4);
      run.keys.add(key);
      sound?.cue('key-gain');
      say('Picked up the ' + key + ' key. Find its matching chest.');
      return;
    }
    if (kind === 'chest') {
      const key = id.slice(4);
      if (run.open.has(key) && run.takeReturn(key)) {
        sound?.checkpoint();
        say('Return Key recovered. Unlock the Campanile entrance.');
      } else if (!run.chest(key)) {
        sound?.cue('checkpoint-denied');
        say('Locked. Find the ' + key + ' key.');
      } else {
        sound?.chest();
        const room = controls.getRoom();
        // The cache broadcasts its own location. Outside, only its public entrance is known.
        const clue = sameFloor(rivalRoom, room) ? stationPosition(station, room) : !rivalRoom ? room?.entry.outside : null;
        const alerted = !passage && rival.report(clue, 'cache');
        const reward = run.lastChest === key ? '+15 tokens. The Return Key is inside. Press E to take it.' : '+15 tokens. Chest opened.';
        say(reward + (alerted ? ' The rival picked up the cache signal.' : ''));
      }
      return;
    }
    if (id === 'bell') return win();
    if (id === 'cleanse') {
      if (run.cursed) {
        dispatch(camera.position);
        run.cursed = false;
        say('4.0 restored. The troops are checking the tower.');
      } else say('The curse is clear. The victory bell is upstairs.');
      return;
    }
    if (kind === 'portal') {
      run.portals.add(id);
      if (run.portals.size < 2) return say('Bookmark linked. Activate the other end at Doe or the Glade.');
      const destination = stations.find((other) => other.kind === 'portal' && other !== station);
      if (!destination) return;
      if (destination.area) {
        const entry = interiors.forBuilding(destination.area);
        if (!entry) return;
        controls.enterRoom(entry);
      } else if (controls.getRoom()) controls.leaveRoom();
      const room = controls.getRoom();
      const point = stationPosition(destination, room);
      const arrival = room ? walkableStation(room, point.x - room.origin.x, point.z - room.origin.z + 1) : point;
      controls.placeWalker(arrival.x + (room?.origin.x ?? 0), arrival.z + (room?.origin.z ?? 0));
      return say('Shortcut crossed.');
    }
    if (id === 'exam') {
      if (run.paid.has(id)) return say('Ari already found the midterm.');
      examPending = true;
      return say('Find Ari Patel’s classroom. A–H: 10 · I–P: 20 · Q–Z: 30.');
    }
    if (id === 'boba') {
      if (!run.cups) run.cups = [1, 2, 3, 4].filter((number) => !run.paid.has('cup' + number));
      return say(run.cups.length ? 'Deliver ' + run.cups.length + ' cups to Doe. Walk through turns to keep them steady.' : 'All cups delivered or spilled. Retry spilled cups next loop.');
    }
    if (id === 'handoff') {
      if (!run.cups) return say('Pick up the order at the Sproul boba stand.');
      const reward = run.cups.reduce((total, number) => total + run.pay('cup' + number, 2), 0);
      run.cups = null;
      return say('Delivery · +' + reward + ' tokens');
    }
    if (id === 'finder') {
      if (run.paid.has(id)) return say('Earbud returned.');
      if (run.earbud) {
        run.earbud = false;
        searching = false;
        run.pay(id, 7);
        return say('Earbud returned · +7 tokens');
      }
      searching = true;
      return say('Find the earbud in the grass. Watch the finder signal.');
    }
    if (id === 'bud') {
      run.earbud = true;
      return say('Found it. Return to the finder.');
    }
    tasks.play(id);
  }

  function action() {
    if (tasks.open || run.won) return null;
    const position = camera.position;
    if (introOpen && !active) {
      return distance(position, startDoor) < 4.2 ? { label: 'Step through the blue portal', run: start } : null;
    }
    if (!active) return null;

    const room = controls.getRoom();
    let closest = null;
    let shortest = room ? 1.75 : 3.0;
    const objective = cacheObjective();
    for (const station of stations) {
      if (station.area !== (room?.entry.plan.name ?? '') || (room && station.level !== room.level) || !visibleStation(station)) continue;
      const gap = distance(position, stationPosition(station, room));
      if (station === objective && gap < (room ? 1.75 : 3.0)) {
        closest = station;
        break;
      }
      if (gap < shortest) { closest = station; shortest = gap; }
    }
    if (closest) {
      const label = closest.kind === 'chest' && run.open.has(closest.id.slice(4))
        ? 'Take Return Key' : closest.label;
      return { label, run: () => stationAction(closest) };
    }
    if (room?.entry.plan.name === 'Wheeler Hall' && examPending) {
      const doors = [10, 20, 30].map((number, index) => ({
        ...walkableStation(room, -10 + 10 * index, 10.5), number,
      }));
      const door = doors.find(({ x, z }) => distance(position, { x: room.origin.x + x, z: room.origin.z + z }) < 1.75);
      if (door) return { label: 'Room ' + door.number, run: () => {
        if (door.number !== 20) return say('Wrong roster. Check Patel’s surname and try another room.');
        rewardOrigin = new THREE.Vector3(room.origin.x + door.x, camera.position.y - 0.4, room.origin.z + door.z);
        run.pay('exam', 5);
        examPending = false;
        say('Ari found the midterm · +5 tokens');
      } };
    }
    if (!room && towerEntry && distance(position, towerDoor) < 3.25) {
      return {
        label: run.finalKey ? 'Unlock and enter Campanile' : 'Campanile · Return Key required',
        run: () => {
          const locked = run.tower === 'locked';
          if (run.unlock()) {
            controls.enterRoom(towerEntry);
            sound?.cue(locked ? 'key-use' : 'door-open');
          } else {
            sound?.cue('checkpoint-denied');
            say('Open all three chests and take the Return Key.');
          }
        },
      };
    }
    return null;
  }

  function towerLink(room, link) {
    if (!active || room.entry.plan.name !== 'Campanile' || room.level !== 0 || link.target !== 1) return null;
    return {
      label: 'Ride elevator to the bell',
      run: () => {
        if (run.tower === 'summit' || run.ride()) {
          controls.enterRoom(room.entry, 3, false);
          sound?.cue('tower-elevator');
        }
      },
    };
  }

  function hear({ mode = 'walk', intensity = 0.8, x = camera.position.x, z = camera.position.z } = {}) {
    if (!active || tasks.open || mode === 'sneak' || intensity <= 0) return false;
    const room = controls.getRoom();
    const step = { mode, intensity, x, z };
    const heard = !stun && sameFloor(rivalRoom, room) && rival.hear(step, world);
    if (heard) passage = null;
    if (room) return heard;
    const monitorHeard = hearMonitorStep(troops, step, outside);
    if (monitorHeard) {
      if (!hearingTime) say('A monitor heard your footsteps. Hold Shift to move silently.');
      hearingTime = 6;
    }
    return heard || monitorHeard;
  }

  function swipe() {
    if (!active || attackDelay > 0 || tasks.open) return;
    const weapon = run.swipe;
    const impact = weapon.cooldown * 0.26;
    attackDelay = weapon.cooldown;
    pendingSwipe = { weapon, room: controls.getRoom(), time: impact };
    controls.playSwipe(weapon.pose, weapon.cooldown, impact);
    sound?.swing(weapon.sweep);
  }

  function resolveSwipe(weapon, room) {
    let hits = 0;
    if (sameFloor(room, rivalRoom) && distance(rival, camera.position) < weapon.rivalReach && world.clearSight(rival, camera.position)) {
      stun = weapon.rivalStun;
      rivalRecoil = 0.32;
      impactPosition.set(rival.x, world.height(rival.x, rival.z), rival.z);
      controls.showStun(impactPosition, 1.38);
      sound?.hit(weapon.sweep);
      rival.spotted = false;
      rival.exposure = 0;
      if (!weapon.sweep) return say('Rival stunned. Move!');
      hits++;
    }
    if (!room) {
      const outside = rivalRoom ? rivalWorld(null) : world;
      for (const troop of troops) {
        if (!troop.visible || distance(troop.position, camera.position) >= weapon.monitorReach ||
            !outside.clearSight(troop.position, camera.position)) continue;
        troop.userData.stun = weapon.monitorStun;
        controls.showStun(troop.position, 0.28);
        if (hits === 0) sound?.hit(weapon.sweep);
        if (!weapon.sweep) return say('Paper monitor stunned. Move!');
        hits++;
      }
    }
    say(hits ? 'Echo pennant stunned ' + hits + (hits === 1 ? ' pursuer.' : ' pursuers.') : 'Swipe missed.');
  }

  // A broken guard buys time to escape. The same pursuers resume their routes.
  const fighters = [avatar.group, ...troops].map(group => ({ group, hp: 24 }));
  function combatTargets() {
    if (!active || tasks.open) return [];
    const room = controls.getRoom();
    const outside = room || !rivalRoom ? world : rivalWorld(null);
    return fighters.filter((foe, index) => {
      if (!foe.group.visible || foe.hp <= 0 || distance(foe.group.position, camera.position) > 5) return false;
      if (index === 0 ? !sameFloor(room, rivalRoom) : Boolean(room)) return false;
      return (index === 0 ? world : outside).clearSight(foe.group.position, camera.position);
    });
  }

  function strike(foe, swing) {
    if (!combatTargets().includes(foe)) return 0;
    const damage = applyCombatDamage(foe, swing.damage);
    const delay = foe.hp === 0 ? 5 : swing.finisher ? 1 : 0.32;
    let witnesses = 0;
    if (foe.group === avatar.group) {
      stun = Math.max(stun, delay);
      rivalRecoil = 0.32;
      rival.exposure = 0;
      rival.spotted = false;
    } else {
      foe.group.userData.stun = Math.max(foe.group.userData.stun || 0, delay);
      if (foe.hp === 0) {
        witnesses = witnessMonitorFall(troops, foe.group, outside);
        if (!rivalRoom && !passage && !stun && (heardImpact(rival, foe.group.position, outside) ||
          canSee(rival, foe.group.position, false, outside)) && rival.report(foe.group.position, 'fall')) witnesses++;
      }
    }
    if (foe.hp === 0) say(witnesses ? 'Guard down. A nearby rival is checking the scene.' : 'Guard broken. You have five seconds to get away.');
    return damage;
  }

  function cacheObjective() {
    if (run.finalKey) return null;
    const chest = run.lastChest ?? run.keys.values().next().value;
    if (chest) return stations.find(station => station.id === 'box-' + chest);
    return stations.find(station => station.kind === 'key' && !run.open.has(station.id.slice(4)));
  }

  function updateObjective(room) {
    const position = camera.position;
    hud.timer.textContent = clock(run.timer);
    hud.timer.classList.toggle('time-low', run.timer <= 30);
    hud.location.textContent = room?.entry.plan.name ?? 'Campus · loop ' + run.loop;
    const tracking = stun && avatar.identifiable ? 'RIVAL STUNNED' : rival.spotted ? 'RIVAL SEES YOU' :
      rival.state === 'search' ? 'RIVAL SEARCHING AREA' : rival.clue?.source === 'sound' ? 'RIVAL HEARD YOU' :
      rival.clue?.source === 'cache' ? 'RIVAL CHECKING CACHE' : rival.clue?.source === 'tag' ? 'RIVAL RESPONDING TO TAG' :
      rival.clue?.source === 'fall' ? 'RIVAL CHECKING DOWNED GUARD' : rival.clue ? 'RIVAL TRACKING A LEAD' : 'RIVAL ON PATROL';
    hud.updateWallet(run, rewardOrigin);
    const condition = run.hp + ' ♥ · ' + tracking + (run.cursed ? ' · TRACKED' : hearingTime ? ' · HEARD' : '') + (trap.slow > 0 ? ' · SLOWED ' + Math.ceil(trap.slow) + 's' : '');
    if (hud.condition.textContent !== condition) hud.condition.textContent = condition;
    let objective;
    let destination;
    let destinationFloor = room?.entry.level;
    let localDirection = false;
    if (run.finalKey) {
      destination = towerDoor;
      objective = run.tower === 'summit' ? 'Ring the summit bell' : run.tower === 'lobby' ? 'Ride the tower elevator' : 'Unlock the Campanile door';
    } else {
      const station = cacheObjective();
      if (station) {
        const place = station.area || (station.id.includes('glade') ? 'Memorial Glade' : 'Sproul Plaza');
        objective = (run.lastChest ? 'Take Return Key · ' + station.label : station.label) + ' · ' + place;
        localDirection = Boolean(room && station.area === room.entry.plan.name && station.level === room.level);
        destination = localDirection ? stationPosition(station, room) :
          station.area ? interiors.forBuilding(station.area)?.outside : station;
        if (room && station.area === room.entry.plan.name) destinationFloor = station.level;
      }
    }
    if (searching && !room && !run.earbud) {
      const earbud = stations.find(({ id }) => id === 'bud');
      objective += ' · Earbud signal ' + Math.round(distance(earbud, position)) + ' m';
    }
    if (room && !localDirection) {
      const tower = room.entry.plan.name === 'Campanile' && run.finalKey;
      if (tower) destinationFloor = 3;
      const nextFloor = room.level + Math.sign(destinationFloor - room.level);
      const link = room.links.find(item => !item.building && item.target === nextFloor);
      if (tower && room.level === 3) {
        destination = stationPosition(stations.find(item => item.id === 'bell'), room);
        localDirection = true;
      } else if (link || room.hasExit) {
        destination = { x: room.origin.x + (link?.x ?? 0),
          z: room.origin.z + (link?.z ?? room.spec.depth / 2 - 0.65) };
        localDirection = true;
        if (link && !(tower && room.level === 0)) objective += ' · ' + link.label;
        if (!link) objective += ' · Exit to campus';
      }
    }
    if (destination && (!room || localDirection)) {
      let steer = destination;
      if (!room) {
        outdoorDirections ??= makeWalkingDirections(data.paths ?? [], stationMap.blocked,
          (x, z) => Math.hypot(x - gate.x, z - gate.z) < 5.4);
        steer = outdoorDirections(position, destination);
      } else if (localDirection) {
        if (!roomDirections.has(room.group)) roomDirections.set(room.group, indoorDirections(room));
        steer = roomDirections.get(room.group)(position, destination);
      }
      const bearing = Math.atan2(position.x - steer.x, position.z - steer.z) - controls.getYaw();
      const turn = ['ahead', 'ahead-left', 'left', 'back-left', 'behind', 'back-right', 'right', 'ahead-right'][
        (Math.round(bearing / (Math.PI / 4)) % 8 + 8) % 8];
      const leg = Math.round(distance(steer, position));
      objective += !Number.isFinite(steer.cost) ? ' · ' + leg + ' m ' + turn :
        ' · Path ' + leg + ' m ' + turn + ' · ' + Math.round(steer.cost + distance(steer, position)) + ' m to goal';
    }
    hud.objective.textContent = objective ?? 'Find the three keys';
  }

  function tick(elapsed, dt, { running = false, sneaking = false, walking = true, clearance = 0 } = {}) {
    if (!active) return;
    let room = controls.getRoom();
    if (!document.hidden) {
      run.timer -= elapsed;
      if (run.timer <= 0) {
        reset('The bells reset campus. Keys, tokens and gear carried over.', 'bell-cycle-expired');
        room = controls.getRoom();
      }
      attackDelay = Math.max(0, attackDelay - dt);
      if (pendingSwipe && walking && !tasks.open) {
        pendingSwipe.time -= dt;
        if (pendingSwipe.time <= 0) {
          const swing = pendingSwipe;
          pendingSwipe = null;
          if (sameFloor(swing.room, room)) resolveSwipe(swing.weapon, room);
        }
      }
      hitDelay = Math.max(0, hitDelay - dt);
      nextPing -= elapsed;
      hearingTime = Math.max(0, hearingTime - elapsed);
      for (const troop of troops) ageMonitorClues(troop.userData, elapsed);
      const hand = controls.utilityHand();
      if (paw.group.parent !== hand) hand.add(paw.group);
      paw.group.visible = run.gear.has('paw') || run.gear.has('pennant');
      paw.group.position.set(0, -0.48, -attackDelay * 0.14);
      paw.glove.visible = run.gear.has('paw');
      paw.pennant.visible = run.gear.has('pennant');
      paw.pennant.rotation.z = 0.18 + attackDelay * 1.45;
      const yaw = controls.getYaw();
      if (!room && run.cups?.length && running) {
        spill += Math.abs(Math.atan2(Math.sin(yaw - previousYaw), Math.cos(yaw - previousYaw)));
        if (spill > 1.6) { run.cups.pop(); spill = 0; say('A cup spilled! Slow down before turning.'); }
      }
      previousYaw = yaw;
      if (!tasks.open) {
        if (!room && walking) memory.sample(camera.position, sneaking ? 'sneak' : running ? 'sprint' : 'walk', startDoor);
        const sawPlayer = rival.spotted;
        updateRival(elapsed, room, sneaking, walking);
        trapCooldown = Math.max(0, trapCooldown - elapsed);
        if (sawPlayer && !rival.spotted && !stun && !trap.armed && !rivalRoom && !room &&
          trapCooldown <= 0 && distance(rival, camera.position) > 3 && distance(rival, startDoor) > 12) {
          trap.arm(rival);
          trapCooldown = 25;
        }
        if (trap.tick(elapsed, room, camera.position, clearance)) {
          say('Caught in a slowing trap! Jump over the amber rings next time.');
          sound?.cue('seal-chime');
        }
      }

      if (room && run.cursed && nextPing <= 0) {
        dispatch(room.entry.outside);
        nextPing = 5;
      }
      if (!room && !tasks.open) {
        const position = camera.position;
        const marker = routeMarkers.find((mark) => distance(mark, position) < 7);
        if (marker && routes.at(-1) !== marker) routes.push(marker);
        if (!run.cursed && distance(scenery.seal.position, position) < 5) {
          run.cursed = true;
          sound?.cue('seal-chime');
          nextPing = 0;
          say('4.0 curse! Troops dispatched. Use the bell pull outside the tower.');
        }
        if (run.cursed && nextPing <= 0) { dispatch(position); nextPing = 5; }
        for (const [index, troop] of troops.entries()) {
          if (!troop.userData.deployed) continue;
          troop.userData.stun = Math.max(0, (troop.userData.stun ?? 0) - dt);
          if (troop.userData.stun) { troop.userData.sawPlayer = false; continue; }
          if (fighters[index + 1].hp === 0) fighters[index + 1].hp = 24;
          const point = troop.position;
          const state = troop.userData;
          const profile = monitorVision[troop.name];
          const spotted = walking && monitorSees(point, troop.rotation.y, position, sneaking, profile, outside);
          if (spotted) {
            if (!state.sawPlayer && !state.sighting) say(troop.name + ' spotted you. Break sight or use V to stun.');
            if (!state.sawPlayer && !rivalRoom && !passage) rival.report(position, 'radio');
            state.sighting = { x: position.x, z: position.z, remaining: 3.5 };
          }
          state.sawPlayer = spotted;
          const clue = state.sighting ?? state.investigation ?? target;
          const destination = clue ?? state.patrol;
          if (!destination) continue;
          const dx = destination.x - point.x + (clue && clue === target ? index * 2 : 0);
          const dz = destination.z - point.z;
          const speed = clue ? 6 : 2.6;
          const proportion = Math.min(1, dt * speed / Math.max(Math.hypot(dx, dz), 0.01));
          if (!map.blocked(point.x + dx * proportion, point.z)) point.x += dx * proportion;
          if (!map.blocked(point.x, point.z + dz * proportion)) point.z += dz * proportion;
          point.y = map.heightAt(point.x, point.z) + 2;
          if (Math.hypot(dx, dz) > 0.2) {
            const turn = Math.atan2(dx, dz) - troop.rotation.y;
            troop.rotation.y += THREE.MathUtils.clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -3 * elapsed, 3 * elapsed);
          } else if (!clue) {
            state.scan += elapsed;
            troop.rotation.y = state.patrolYaw + Math.sin(state.scan * 0.55) * 0.86;
          }
          if (spotted && !controls.evading() && hitDelay <= 0 && distance(point, position) < 4) {
            tagReport = monitorTagReport(troop);
            run.takeTag(controls.armor());
            sound?.hurt();
            hitDelay = 2;
            if (run.hp <= 0) { reset('Tagged out. A new loop begins.', 'monster-caught'); break; }
            say(troop.name + ' tagged you and radioed your position. Press V to stun it.');
          }
        }
      }
    }
    scenery.group.visible = !room;
    for (const [index, troop] of troops.entries()) {
      troop.visible = !room && Boolean(troop.userData.deployed);
      const state = troop.userData, point = troop.position, profile = monitorVision[troop.name];
      const visible = troop.visible && walking && !state.stun && distance(point, camera.position) < 37 &&
        outside.clearSight(point, camera.position);
      monitorFields[index].update(visible, elapsed, point, troop.rotation.y, point.y,
        sneaking ? profile.sneakRange : profile.range, profile.halfAngle, profile.color, outside);
    }
    for (const station of stations) {
      station.group.visible = station.area === (room?.entry.plan.name ?? '') &&
        (!room || station.level === room.level) && visibleStation(station);
      if (!station.group.visible) continue;
      const { x, z } = stationPosition(station, room);
      const y = room ? room.origin.y + room.at(x - room.origin.x, z - room.origin.z) : map.heightAt(x, z);
      station.group.position.set(x, y, z);
      const viewDistance = distance(controls.viewPosition, station.group.position);
      const labelWidth = Math.min(station.labelWidth, Math.max(0.1, viewDistance * 0.29));
      station.sign.scale.set(labelWidth, labelWidth * station.labelAspect, 1);
      if (station.chest) {
        const token = station.id.slice(4);
        const opened = run.open.has(token);
        station.chest.lid.rotation.x = opened ? -1.25 : 0;
        station.chest.key.visible = opened;
        station.chest.marker.visible = !opened && run.keys.has(token);
        if (station.chest.marker.visible) {
          const marker = station.chest.marker;
          const beat = reducedMotion.matches ? 0 : Math.sin(run.timer * 2.2);
          marker.position.y = (room ? 2.1 : 2.46) + beat * 0.065;
          marker.rotation.y = Math.atan2(camera.position.x - x, camera.position.z - z) + beat * 0.42;
        }
      }
    }
    updateObjective(room);
  }

  return {
    run, start, combatTargets, strike, action, towerLink, tick, reset, swipe, hear, witnessPassage,
    closeActivity: tasks.close,
    blocked(x, z, radius) {
      return active && sameFloor(controls.getRoom(), rivalRoom) && Math.hypot(x - rival.x, z - rival.z) < radius + 0.24;
    },
    get paceMultiplier() { return trap.slow > 0 ? 0.48 : 1; },
    drawTagScare(renderer, time, aspect) { return tagScare.render(renderer, time, aspect); },
    get active() { return active; },
    get pursuing() { return active && !stun && rival.spotted && sameFloor(controls.getRoom(), rivalRoom); },
    get introOpen() { return introOpen; },
    get won() { return run.won; },
    get activityOpen() { return tasks.open; },
  };
}
