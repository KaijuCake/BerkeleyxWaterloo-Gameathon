import { makeWalkingDirections } from './walking-directions.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Rival, audibleStep, canSee } from './rival.js';
import { makeRivalAvatar } from './rival-avatar.js';
import { CampusRun } from './run.js';
import { errands } from './errands.js';
import { makeStations } from './stations.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clearOffsets = [[0, 0], [0.32, 0], [-0.32, 0], [0, 0.32], [0, -0.32]];
const colors = { purple: 0x9a65ff, blue: 0x65bbff };


function clock(seconds) {
  const remaining = Math.max(0, Math.ceil(seconds));
  return String(Math.floor(remaining / 60)).padStart(2, '0') + ':' + String(remaining % 60).padStart(2, '0');
}

function makeTroops(scene) {
  return [0, 1].map(() => {
    const troop = new THREE.Group();
    troop.name = 'Paper monitor';
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 1),
      new THREE.MeshBasicMaterial({ color: 0x6a289d, wireframe: true }));
    troop.add(core, new THREE.PointLight(0xb248ff, 9, 40));
    troop.visible = false;
    scene.add(troop);
    return troop;
  });
}

function makeSwipeGear() {
  const group = new THREE.Group();
  group.name = 'Campaign weapon grip';
  const rally = new THREE.Group();
  rally.name = 'Foam rally paw';
  const foam = new THREE.MeshStandardMaterial({ color: 0xffc949, roughness: 0.84 });
  const grip = new THREE.MeshStandardMaterial({ color: 0x124980, roughness: 0.78 });
  for (const [x, y, radius] of [[0, 0.41, 0.23], [-0.17, 0.62, 0.095], [0, 0.68, 0.12], [0.17, 0.62, 0.095]]) {
    const part = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 8), foam);
    part.position.set(x, y, 0);
    part.scale.z = 0.32;
    rally.add(part);
  }
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.43, 10), grip);
  handle.position.y = 0.14;
  rally.add(handle);

  const pennant = new THREE.Group();
  pennant.name = 'Echo pennant';
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.04, 8), foam);
  rod.position.y = 0.44;
  const triangle = new THREE.Shape();
  triangle.moveTo(0, 0.93);
  triangle.lineTo(0.55, 0.74);
  triangle.lineTo(0, 0.55);
  triangle.closePath();
  const flag = new THREE.Mesh(new THREE.ShapeGeometry(triangle),
    new THREE.MeshStandardMaterial({ color: 0x997dff, emissive: 0x322362, side: THREE.DoubleSide }));
  pennant.add(rod, flag);
  group.add(rally, pennant);
  group.visible = false;
  return { group, rally, pennant };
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
  try {
    const library = (await new GLTFLoader().loadAsync(assetUrl('models/flip-side.glb'))).scene;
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
  return { group, seal, chestParts };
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

export async function createRyanGame({ scene, map, data, camera, interiors, assetUrl, hud, controls, sound, player, combatEffects, reducedMotion }) {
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
  const stations = makeStations(scene, stationMap, sproul, glade, towerDoor, scenery.chestParts);
  for (const station of stations) station.group.name = station.id;
  const stationAnchors = new WeakMap();
  let outdoorDirections;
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
  const gearView = makeSwipeGear();
  const swipeTip = new THREE.Vector3();
  const rivalImpact = new THREE.Vector3();
  const avatar = makeRivalAvatar(scene, fur);
  const rival = new Rival();
  let rivalRoom = null;
  let passage = null;
  const returnRoute = [];
  let stun = 0;
  let recoil = 0;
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
    return { height, open, opaque, clearSight, indoors: Boolean(room), grid: room ? 0.7 : 1.8 };
  }
  let world = rivalWorld(null);
  function seedRival(anchor) {
    rivalRoom = passage = null;
    returnRoute.length = 0;
    stun = 0;
    recoil = 0;
    world = rivalWorld(null);
    const start = [anchor, sproul, gate].find(p => world.open(p.x, p.z)) ?? sproul;
    const patrol = [gate, sproul, start].filter(p => world.open(p.x, p.z) && distance(start, p) > 1);
    patrol.push(start);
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
    recoil = Math.max(0, recoil - dt);
    if (!stun) {
      const ticks = Math.max(1, Math.ceil(dt / 0.065));
      for (let i = 0; i < ticks; i++) moved += rival.tick(dt / ticks, player, sneaking, world);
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
          : [sproul, gate].filter(p => world.open(p.x, p.z));
        rival.reset(arrival, next);
        rival.remember(arrival, 'sight');
        passage = null;
      } else if (!rival.clue) {
        passage = rivalRoom ? returnRoute.at(-1) : null;
        if (passage) rival.remember(passage.from, 'route');
      }
      if (sameFloor(room, rivalRoom) && player && rival.spotted && distance(rival, player) < 1.0 && hitDelay <= 0) {
        run.hp -= run.gear.has('jacket') ? 0.5 : 1;
        sound?.hurt();
        hitDelay = 2.5;
        if (run.hp <= 0) { reset('The rival tagged you out. A new loop begins.', 'monster-caught'); return; }
        say('The rival tagged you. Break sight or use Q to stun.');
      }
    }
    avatar.update(rival, world, moved, dt, {
      present: sameFloor(room, rivalRoom), viewer: walking ? camera.position : null, stunned: stun > 0, recoil, reducedMotion, sneaking,
    });
  }
  const troops = makeTroops(scene);

  const introRing = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.12, 14, 42),
    new THREE.MeshBasicMaterial({ color: colors.blue }));
  introRing.position.set(startDoor.x, map.heightAt(startDoor.x, startDoor.z) + 1.55, startDoor.z);
  introRing.rotation.y = startEntry?.facing ?? 0;
  introRing.visible = false;
  scene.add(introRing);

  let active = false;
  let introOpen = false;
  let paused = false;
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
      troop.userData.deployed = true;
      troop.position.set(anchor.x, map.heightAt(anchor.x, anchor.z) + 2, anchor.z);
      troop.visible = !controls.getRoom();
    }
  }

  function dispatch(point, source = 'script') {
    target = { x: point.x, z: point.z, source };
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
    target = null;
    searching = false;
    examPending = false;
    nextPing = 0;
    attackDelay = 0;
    pendingSwipe = null;
    player.clearCombatPose();
    combatEffects.clear();
    hitDelay = 0;
    spill = 0;
    hearingTime = 0;
    for (const troop of troops) {
      troop.userData.deployed = false;
      troop.userData.stun = 0;
      troop.visible = false;
    }
    controls.clearKeys();
    tasks.close();
  }

  function reset(message = 'Notebook closed. A new loop begins.', reason = 'respawn-anchor') {
    if (!active || paused) return;
    if (controls.getRoom()) controls.leaveRoom();
    run.reset();
    sound?.cue(reason);
    roadblock = routes.find((mark) => !mark.name.startsWith('Doe')) ?? routes[0] ?? null;
    routes.length = 0;
    seedRival(roadblock ?? sproul);
    clearTemporaryState();
    controls.placeWalker(startDoor.x, startDoor.z);
    seedPatrols();
    if (run.prediction) {
      const guard = stations.find((station) => station.label === run.prediction);
      const next = guard?.area ? interiors.forBuilding(guard.area)?.outside : guard;
      if (next) dispatch(next);
    }
    say(message + (roadblock ? ' The rival remembers ' + roadblock.name + '.' :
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
      controls.captureMouse();
      return;
    }
    introRing.visible = false;
    active = true;
    combatEffects.setVisible(true);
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
    controls.captureMouse();
  }

  function win() {
    if (!run.ring()) return;
    active = false;
    clearTemporaryState();
    if (controls.getRoom()) controls.leaveRoom();
    avatar.group.visible = avatar.cone.visible = false;
    scenery.group.visible = false;
    gearView.group.visible = false;
    combatEffects.setVisible(false);
    for (const station of stations) station.group.visible = false;
    document.body.classList.remove('flip-side');
    controls.enterDay();
    controls.placeWalker(startDoor.x, startDoor.z);
    if (document.pointerLockElement) document.exitPointerLock();
    hud.start.querySelector('h2').textContent = 'One bell. Back at Sproul.';
    const eyebrow = hud.start.querySelector('.eyebrow');
    if (eyebrow) eyebrow.textContent = 'REAL WORLD / ESCAPED';
    const copy = hud.start.querySelector('#intro-copy');
    if (copy) copy.textContent = (hud.avatar?.value ?? 'Golden Bear') + ' escaped with ' + run.wallet + ' tokens in ' + run.loop + ' loop(s). Earned ' + (run.wallet + run.spent) + ' · Spent ' + run.spent;
    const choose = hud.start.querySelector('#choose');
    if (choose) choose.hidden = true;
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
        say(run.lastChest === key ? '+15 tokens. The Return Key is inside. Press E to take it.' : '+15 tokens. Chest opened.');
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
    if (paused || tasks.open || run.won) return null;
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
    if (!active || paused || tasks.open || mode === 'sneak' || intensity <= 0) return false;
    const room = controls.getRoom();
    const step = { mode, intensity, x, z };
    const heard = !stun && sameFloor(rivalRoom, room) && rival.hear(step, world);
    if (heard) passage = null;
    if (room || run.cursed) return heard;
    const outside = rivalRoom ? rivalWorld(null) : world;
    const monitorHeard = troops.some(troop => {
      if (!troop.userData.deployed || troop.userData.stun) return false;
      const gap = distance(step, troop.position);
      return gap <= 30 && audibleStep(mode, intensity, gap, outside.clearSight(troop.position, step));
    });
    if (monitorHeard) {
      if (target?.source !== 'noise') say('A monitor heard your footsteps. Hold Shift to move silently.');
      dispatch(step, 'noise');
      hearingTime = 6;
    }
    return heard || monitorHeard;
  }

  function swipe() {
    if (!active || attackDelay > 0 || paused || tasks.open) return;
    const weapon = run.swipe;
    const impact = weapon.sweep ? 0.30 : 0.17;
    attackDelay = weapon.cooldown;
    pendingSwipe = { weapon, room: controls.getRoom(), time: impact };
    player.group.rotation.y = controls.getYaw();
    player.playAttack(weapon.pose, weapon.cooldown, impact);
    sound?.swing(weapon.sweep);
  }

  function resolveSwipe(weapon, room) {
    let hits = 0;
    if (sameFloor(room, rivalRoom) && distance(rival, camera.position) < weapon.rivalReach && world.clearSight(rival, camera.position)) {
      stun = weapon.rivalStun;
      recoil = 0.32;
      rivalImpact.set(rival.x, world.height(rival.x, rival.z), rival.z);
      combatEffects.showStun(rivalImpact, 1.38);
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
        combatEffects.showStun(troop.position, 0.28);
        if (hits === 0) sound?.hit(weapon.sweep);
        if (!weapon.sweep) return say('Paper monitor stunned. Move!');
        hits++;
      }
    }
    say(hits ? 'Echo pennant stunned ' + hits + (hits === 1 ? ' pursuer.' : ' pursuers.') : 'Swipe missed.');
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
    hud.location.textContent = room?.entry.plan.name ?? 'Campus · loop ' + run.loop;
    const tracking = avatar.identifiable && (stun ? ' · RIVAL STUNNED' : rival.spotted ? ' · RIVAL SEES YOU' :
      rival.state === 'search' ? ' · RIVAL SEARCHING' : rival.clue?.source === 'sound' ? ' · RIVAL HEARD YOU' : '');
    if (hud.wallet) hud.wallet.textContent = run.wallet + ' tokens · ' + run.hp + ' ♥' + (run.cursed ? ' · TRACKED' : target?.source === 'noise' ? ' · HEARD' : '') + (tracking || '');
    let objective;
    let destination;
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
        if (room && !localDirection) {
          objective += station.area === room.entry.plan.name ? ' · North entrance floor' : ' · Exit to campus';
        }
      }
    }
    if (searching && !room && !run.earbud) {
      const earbud = stations.find(({ id }) => id === 'bud');
      objective += ' · Earbud signal ' + Math.round(distance(earbud, position)) + ' m';
    }
    if (room && !localDirection) {
      const tower = room.entry.plan.name === 'Campanile' && run.finalKey;
      const link = tower && room.level === 0 ? room.links.find(item => item.target === 1) : null;
      if (tower && room.level === 3) {
        destination = stationPosition(stations.find(item => item.id === 'bell'), room);
        localDirection = true;
      } else if (link || room.hasExit) {
        destination = { x: room.origin.x + (link?.x ?? 0),
          z: room.origin.z + (link?.z ?? room.spec.depth / 2 - 0.65) };
        localDirection = true;
        if (!link && !objective.includes('Exit to campus')) objective += ' · Exit to campus';
      }
    }
    if (destination && (!room || localDirection)) {
      let steer = destination;
      if (!room) {
        outdoorDirections ??= makeWalkingDirections(data.paths ?? [], stationMap.blocked);
        steer = outdoorDirections(position, destination);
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

  function tick(elapsed, dt, { running = false, sneaking = false, walking = true } = {}) {
    if (!active) return;
    let room = controls.getRoom();
    if (!paused && !document.hidden) {
      run.timer -= elapsed;
      if (run.timer <= 0) {
        reset('The bells reset campus. Keys, tokens and gear carried over.', 'bell-cycle-expired');
        room = controls.getRoom();
      }
      if (!tasks.open && walking) {
        attackDelay = Math.max(0, attackDelay - dt);
        if (pendingSwipe) {
          pendingSwipe.time -= dt;
          if (pendingSwipe.time <= 0) {
            const swing = pendingSwipe;
            pendingSwipe = null;
            if (sameFloor(swing.room, room)) resolveSwipe(swing.weapon, room);
          }
        }
      }
      hitDelay = Math.max(0, hitDelay - dt);
      nextPing -= elapsed;
      hearingTime = Math.max(0, hearingTime - elapsed);
      if (hearingTime === 0 && target?.source === 'noise') {
        target = null;
        say('The monitors lost your trail.');
      }
      const heavy = run.gear.has('pennant');
      gearView.pennant.visible = heavy;
      gearView.rally.visible = !heavy && run.gear.has('paw');
      gearView.group.visible = gearView.pennant.visible || gearView.rally.visible;
      const hand = player.weaponHand();
      if (gearView.group.parent !== hand) hand.add(gearView.group);
      combatEffects.traceSwing(player.swinging && walking && !tasks.open
        ? hand.localToWorld(swipeTip.set(0, heavy ? 0.95 : gearView.rally.visible ? 0.78 : 0.10, 0))
        : null, heavy);
      combatEffects.update(dt);
      const yaw = controls.getYaw();
      if (!room && run.cups?.length && running) {
        spill += Math.abs(Math.atan2(Math.sin(yaw - previousYaw), Math.cos(yaw - previousYaw)));
        if (spill > 1.6) { run.cups.pop(); spill = 0; say('A cup spilled! Slow down before turning.'); }
      }
      previousYaw = yaw;
      if (!tasks.open) updateRival(elapsed, room, sneaking, walking);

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
        const outside = rivalRoom ? rivalWorld(null) : world;
        for (const [index, troop] of troops.entries()) {
          if (!troop.userData.deployed) continue;
          troop.userData.stun = Math.max(0, (troop.userData.stun ?? 0) - dt);
          const stunned = troop.userData.stun > 0;
          troop.children[0].material.color.setHex(stunned ? 0x8fffee : 0x6a289d);
          troop.children[1].intensity = stunned ? 4 : 9;
          if (stunned) continue;
          const point = troop.position;
          const range = distance(point, position);
          const canTrack = range < (sneaking ? 5 : 15) && outside.clearSight(point, position);
          if (!target && range < 3.1 && canTrack) {
            dispatch(position, 'noise');
            hearingTime = 6;
            say('A monitor spotted you. Press Q to stun it.');
          }
          const chasing = Boolean(target && canTrack);
          const destination = chasing ? position : target ?? troop.userData.patrol;
          if (!destination) continue;
          const dx = destination.x - point.x + (target && !chasing ? index * 2 : 0);
          const dz = destination.z - point.z;
          const speed = target ? 6.9 : 2.6;
          const proportion = Math.min(1, Math.min(elapsed, 0.1) * speed / Math.max(Math.hypot(dx, dz), 0.01));
          if (!map.blocked(point.x + dx * proportion, point.z)) point.x += dx * proportion;
          if (!map.blocked(point.x, point.z + dz * proportion)) point.z += dz * proportion;
          point.y = map.heightAt(point.x, point.z) + 2;
          troop.rotation.y += dt;
          if (chasing && hitDelay <= 0 && distance(point, position) < 4) {
            run.hp -= run.gear.has('jacket') ? 0.5 : 1;
            sound?.hurt();
            hitDelay = 2;
            if (run.hp <= 0) { reset('Tagged out. A new loop begins.', 'monster-caught'); break; }
            say('Tagged LATE! Press Q to stun a nearby monitor.');
          }
        }
      }
    }
    scenery.group.visible = !room;
    for (const troop of troops) troop.visible = !room && Boolean(troop.userData.deployed);
    for (const station of stations) {
      station.group.visible = station.area === (room?.entry.plan.name ?? '') &&
        (!room || station.level === room.level) && visibleStation(station);
      if (!station.group.visible) continue;
      const { x, z } = stationPosition(station, room);
      const y = room ? room.origin.y + room.at(x - room.origin.x, z - room.origin.z) : map.heightAt(x, z);
      station.group.position.set(x, y, z);
      if (station.chest) {
        const token = station.id.slice(4);
        const opened = run.open.has(token);
        station.chest.lid.rotation.x = opened ? -1.25 : 0;
        station.chest.key.visible = opened;
        station.chest.marker.visible = !opened && run.keys.has(token);
      }
    }
    updateObjective(room);
  }

  return {
    run, start, action, towerLink, tick, reset, swipe, hear, witnessPassage,
    closeActivity: tasks.close,
    togglePause() {
      if (!active || tasks.open) return;
      paused = !paused;
      sound?.setPaused(paused);
      controls.clearKeys();
      say(paused ? 'Paused · P to resume' : 'Resumed');
    },
    blocked(x, z, radius) {
      return active && sameFloor(controls.getRoom(), rivalRoom) && Math.hypot(x - rival.x, z - rival.z) < radius + 0.24;
    },
    get active() { return active; },
    get pursuing() { return active && !stun && rival.spotted && sameFloor(controls.getRoom(), rivalRoom); },
    get introOpen() { return introOpen; },
    get won() { return run.won; },
    get paused() { return paused; },
    get activityOpen() { return tasks.open; },
  };
}
