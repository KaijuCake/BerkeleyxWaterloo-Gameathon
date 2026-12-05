import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CampusRun } from './run.js';
import { errands } from './errands.js';
import { makeStations } from './stations.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clearOffsets = [[0, 0], [0.32, 0], [-0.32, 0], [0, 0.32], [0, -0.32]];
const colors = { purple: 0x9a65ff, blue: 0x65bbff };
const hearingRanges = { sneak: 3.8, walk: 13, sprint: 30 };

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

function makeRival(scene, fur) {
  const group = new THREE.Group();
  const coat = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 0.65, 4, 10), new THREE.MeshStandardMaterial({ color: 0x6273af }));
  coat.position.y = 1;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 12, 8), fur);
  head.position.y = 1.85;
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.70, 0.32), new THREE.MeshStandardMaterial({ color: 0xd5933e }));
  bag.position.set(0, 1.1, 0.42);
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.35, 0.32), new THREE.MeshStandardMaterial({ color: 0x92769b }));
  board.position.set(1, 0.77, 0);
  group.add(coat, head, bag, board);
  group.visible = false;
  scene.add(group);
  return group;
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
  group.scale.setScalar(0.57);
  group.position.set(0.29, -0.23, -0.60);
  group.visible = false;
  camera.add(group);
  if (!camera.parent) scene.add(camera);
  return { group, cuff };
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
  try {
    const library = (await new GLTFLoader().loadAsync(assetUrl('models/flip-side.glb'))).scene;
    let hasSeal = false;
    const beacon = new THREE.Group();
    library.traverse((part) => {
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
  return { group, seal };
}

function playBell() {
  try {
    const audio = new AudioContext();
    for (const frequency of [330, 660, 990]) {
      const oscillator = audio.createOscillator();
      const envelope = audio.createGain();
      oscillator.frequency.value = frequency;
      envelope.gain.setValueAtTime(0.09, audio.currentTime);
      envelope.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 1.6);
      oscillator.connect(envelope).connect(audio.destination);
      oscillator.start();
      oscillator.stop(audio.currentTime + 1.7);
    }
    setTimeout(() => audio.close(), 2000);
  } catch {
    // The result screen remains available without Web Audio.
  }
}

function walkableStation(room, x, z) {
  if (room.open(x, z)) return { x, z };
  for (let ring = 1; ring <= 8; ring++) {
    for (let direction = 0; direction < 12; direction++) {
      const angle = Math.PI * direction / 6;
      const tx = x + Math.cos(angle) * ring * 0.40;
      const tz = z + Math.sin(angle) * ring * 0.40;
      if (room.open(tx, tz)) return { x: tx, z: tz };
    }
  }
  return { x, z };
}

export async function createRyanGame({ scene, map, data, camera, interiors, assetUrl, hud, controls }) {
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
  const stations = makeStations(scene, stationMap, sproul, glade, towerDoor);
  for (const station of stations) station.group.name = station.id;
  const stationAnchors = new WeakMap();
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
  const rival = makeRival(scene, fur);
  const troops = makeTroops(scene);
  const scenery = await makeScenarioProps(scene, map, gate, towerDoor, assetUrl);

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

  function reset(message = 'Notebook closed. A new loop begins.') {
    if (!active || paused) return;
    if (controls.getRoom()) controls.leaveRoom();
    run.reset();
    roadblock = routes.find((mark) => !mark.name.startsWith('Doe')) ?? routes[0] ?? null;
    routes.length = 0;
    rival.visible = Boolean(roadblock);
    if (roadblock) {
      const x = roadblock.x + 2.7;
      rival.position.set(x, map.heightAt(x, roadblock.z), roadblock.z);
    }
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
      paw.group.visible = true;
      paw.cuff.visible = hud.avatar?.value === 'Blue Hoodie Bear';
      controls.captureMouse();
      return;
    }
    introRing.visible = false;
    active = true;
    controls.enterNight();
    document.body.classList.add('flip-side');
    hud.start.hidden = true;
    controls.beginWalk();
    controls.placeWalker(startDoor.x, startDoor.z);
    controls.setLook(Math.atan2(startDoor.x - sproul.x, startDoor.z - sproul.z), 0);
    seedPatrols();
    say('Find the club notice on Sproul, the archive shelf in Doe, and the lost-and-found bench on the Glade.');
    controls.captureMouse();
  }

  function win() {
    if (!run.ring()) return;
    active = false;
    clearTemporaryState();
    if (controls.getRoom()) controls.leaveRoom();
    rival.visible = false;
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
    if (copy) copy.textContent = (hud.avatar?.value ?? 'Golden Bear') + ' escaped with ' + run.wallet + ' tokens in ' + run.loop + ' loop(s). Earned ' + (run.wallet + run.spent) + ' · Spent ' + run.spent;
    const choose = hud.start.querySelector('#choose');
    if (choose) choose.hidden = true;
    const button = hud.start.querySelector('#start-game');
    if (button) button.textContent = 'New run';
    hud.start.hidden = false;
    playBell();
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
      anchor = { ...walkableStation(room, station.x, station.z), roomGroup: room.group };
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
      say('Picked up the ' + key + ' key. Find its matching chest.');
      return;
    }
    if (kind === 'chest') {
      const key = id.slice(4);
      if (run.open.has(key) && run.takeReturn(key)) {
        say('Return Key recovered. Unlock the Campanile entrance.');
      } else if (!run.chest(key)) {
        say('Locked. Find the ' + key + ' key.');
      } else {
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
    for (const station of stations) {
      if (station.area !== (room?.entry.plan.name ?? '') || (room && station.level !== room.level) || !visibleStation(station)) continue;
      const gap = distance(position, stationPosition(station, room));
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
        run: () => run.unlock() ? controls.enterRoom(towerEntry) : say('Open all three chests and take the Return Key.'),
      };
    }
    return null;
  }

  function towerLink(room, link) {
    if (!active || room.entry.plan.name !== 'Campanile' || room.level !== 0 || link.target !== 1) return null;
    return {
      label: 'Ride elevator to the bell',
      run: () => {
        if (run.tower === 'summit' || run.ride()) controls.enterRoom(room.entry, 3, false);
      },
    };
  }

  function hear({ mode = 'walk', intensity = 0.8, x = camera.position.x, z = camera.position.z } = {}) {
    if (!active || paused || tasks.open || controls.getRoom() || run.cursed || intensity <= 0) return false;
    const step = { x, z };
    const loudness = THREE.MathUtils.clamp(intensity, 0, 1);
    const range = (hearingRanges[mode] ?? hearingRanges.walk) * (0.4 + loudness * 0.6);
    const listeners = troops.filter((troop) => troop.userData.deployed && !troop.userData.stun).map((troop) => troop.position);
    if (roadblock) listeners.push(rival.position);
    const heard = listeners.some((listener) => {
      const gap = distance(step, listener);
      if (gap > range) return false;
      const occluded = [0.25, 0.5, 0.75].some((t) =>
        map.blocked(THREE.MathUtils.lerp(step.x, listener.x, t), THREE.MathUtils.lerp(step.z, listener.z, t)));
      return !occluded || gap <= range * 0.52;
    });
    if (!heard) return false;
    if (target?.source !== 'noise') say('A monitor heard your footsteps. Sneak away to break pursuit.');
    dispatch(step, 'noise');
    hearingTime = 6.0;
    return true;
  }

  function swipe() {
    if (!active || controls.getRoom() || attackDelay > 0 || paused || tasks.open) return;
    attackDelay = 0.55;
    const reach = run.gear.has('paw') ? 11 : 7;
    const troop = troops.find((rival) => rival.visible && distance(rival.position, camera.position) < reach);
    if (troop) {
      troop.userData.stun = 3;
      say('Paper monitor stunned. Move!');
    } else say('Swipe missed.');
  }

  function updateObjective(room) {
    const position = camera.position;
    hud.timer.textContent = clock(run.timer);
    hud.location.textContent = room?.entry.plan.name ?? 'Campus · loop ' + run.loop;
    if (hud.wallet) hud.wallet.textContent = run.wallet + ' tokens · ' + run.hp + ' ♥' + (run.cursed ? ' · TRACKED' : target?.source === 'noise' ? ' · HEARD' : '');
    let objective;
    let destination;
    if (run.finalKey) {
      destination = towerDoor;
      objective = run.tower === 'summit' ? 'Ring the summit bell' : run.tower === 'lobby' ? 'Ride the tower elevator' : 'Unlock the Campanile door';
    } else if (run.lastChest) {
      objective = 'Take the Return Key from the open chest';
      const last = stations.find((station) => station.id === 'box-' + run.lastChest);
      destination = last?.area ? interiors.forBuilding(last.area)?.outside : last;
    } else {
      const next = stations.find((station) => station.kind === 'key' && !run.open.has(station.id.slice(4)));
      const station = next && run.keys.has(next.id.slice(4))
        ? stations.find((entry) => entry.id === 'box-' + next.id.slice(4)) : next;
      if (station) {
        objective = station.label + ' · ' + (station.area || (station.id.includes('glade') ? 'Memorial Glade' : 'Sproul Plaza'));
        destination = station.area ? interiors.forBuilding(station.area)?.outside : station;
      }
    }
    if (searching && !room && !run.earbud) {
      const earbud = stations.find(({ id }) => id === 'bud');
      objective += ' · Earbud signal ' + Math.round(distance(earbud, position)) + ' m';
    }
    if (destination && !room) {
      const bearing = Math.atan2(position.x - destination.x, position.z - destination.z) - controls.getYaw();
      const turn = ['ahead', 'left', 'behind', 'right'][(Math.round(bearing / (Math.PI / 2)) % 4 + 4) % 4];
      objective += ' · ' + Math.round(distance(destination, position)) + ' m ' + turn;
    }
    hud.objective.textContent = objective ?? 'Find the three keys';
  }

  function tick(elapsed, dt, { running = false } = {}) {
    if (!active) return;
    let room = controls.getRoom();
    if (!paused && !document.hidden) {
      run.timer -= elapsed;
      if (run.timer <= 0) {
        reset('The bells reset campus. Keys, tokens and gear carried over.');
        room = controls.getRoom();
      }
      attackDelay = Math.max(0, attackDelay - dt);
      hitDelay = Math.max(0, hitDelay - dt);
      nextPing -= elapsed;
      hearingTime = Math.max(0, hearingTime - elapsed);
      if (hearingTime === 0 && target?.source === 'noise') {
        target = null;
        say('The monitors lost your trail.');
      }
      paw.group.position.z = -0.60 - attackDelay * 0.25;
      const yaw = controls.getYaw();
      if (!room && run.cups?.length && running) {
        spill += Math.abs(Math.atan2(Math.sin(yaw - previousYaw), Math.cos(yaw - previousYaw)));
        if (spill > 1.6) { run.cups.pop(); spill = 0; say('A cup spilled! Slow down before turning.'); }
      }
      previousYaw = yaw;

      if (room && run.cursed && nextPing <= 0) {
        dispatch(room.entry.outside);
        nextPing = 5;
      }
      if (!room) {
        const position = camera.position;
        const marker = routeMarkers.find((mark) => distance(mark, position) < 7);
        if (marker && routes.at(-1) !== marker) routes.push(marker);
        if (!run.cursed && distance(scenery.seal.position, position) < 5) {
          run.cursed = true;
          nextPing = 0;
          say('4.0 curse! Troops dispatched. Use the bell pull outside the tower.');
        }
        if (run.cursed && nextPing <= 0) { dispatch(position); nextPing = 5; }
        for (const [index, troop] of troops.entries()) {
          if (!troop.userData.deployed) continue;
          troop.userData.stun = Math.max(0, (troop.userData.stun ?? 0) - dt);
          if (troop.userData.stun) continue;
          const point = troop.position;
          const destination = target ?? troop.userData.patrol;
          if (!destination) continue;
          if (!target && distance(point, position) < 3.1) {
            dispatch(position, 'noise');
            hearingTime = 6;
            say('A monitor spotted you. Press Q to stun it.');
          }
          const dx = destination.x - point.x + (target ? index * 2 : 0);
          const dz = destination.z - point.z;
          const speed = target ? 6 : 2.6;
          const proportion = Math.min(1, dt * speed / Math.max(Math.hypot(dx, dz), 0.01));
          if (!map.blocked(point.x + dx * proportion, point.z)) point.x += dx * proportion;
          if (!map.blocked(point.x, point.z + dz * proportion)) point.z += dz * proportion;
          point.y = map.heightAt(point.x, point.z) + 2;
          troop.rotation.y += dt;
          if (target && hitDelay <= 0 && distance(point, position) < 4) {
            run.hp -= run.gear.has('jacket') ? 0.5 : 1;
            hitDelay = 2;
            if (run.hp <= 0) { reset('Tagged out. A new loop begins.'); break; }
            say('Tagged LATE! Press Q to stun a nearby monitor.');
          }
        }
      }
    }
    scenery.group.visible = !room;
    rival.visible = !room && Boolean(roadblock);
    for (const troop of troops) troop.visible = !room && Boolean(troop.userData.deployed);
    for (const station of stations) {
      station.group.visible = station.area === (room?.entry.plan.name ?? '') &&
        (!room || station.level === room.level) && visibleStation(station);
      if (!station.group.visible) continue;
      const { x, z } = stationPosition(station, room);
      const y = room ? room.origin.y + room.at(x - room.origin.x, z - room.origin.z) : map.heightAt(x, z);
      station.group.position.set(x, y, z);
    }
    updateObjective(room);
  }

  return {
    run, start, action, towerLink, tick, reset, swipe, hear,
    closeActivity: tasks.close,
    togglePause() {
      if (!active || tasks.open) return;
      paused = !paused;
      controls.clearKeys();
      say(paused ? 'Paused · P to resume' : 'Resumed');
    },
    blocked(x, z, radius) {
      return active && Boolean(roadblock) &&
        Math.abs(x - rival.position.x - 1) < 1.25 + radius && Math.abs(z - rival.position.z) < 0.25 + radius;
    },
    get active() { return active; },
    get introOpen() { return introOpen; },
    get won() { return run.won; },
    get paused() { return paused; },
    get activityOpen() { return tasks.open; },
  };
}
