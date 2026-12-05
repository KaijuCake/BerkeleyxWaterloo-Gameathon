import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { makeCampus } from './campus.js';
import { assetUrl, loadCampusArt } from './campus-materials.js';
import { addLandmarks, addPlazaLandmarks, loadDaySky, loadLandmarkModel, makeLighting } from './campus-scene.js';
import { loadCampusTerrain, loadSproul } from './sproul.js';
import { configureInteriors } from './interiors.js';
import { CampusRun } from './run.js';
import { errands } from './errands.js';
import { makeStations } from './stations.js';
import './style.css';

const get = (id) => document.getElementById(id);
const viewport = get('viewport');
const status = get('status');
const eyeHeight = 1.72;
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
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
  const [data, sproulDetail, campusTerrain] = await Promise.all([dataPromise, sproulPromise, terrainPromise]);
  const [art, landmarkModel, sky, measuredRoofs, plazaModel, interiorModel] = await Promise.all([
    loadCampusArt(renderer, data, sproulDetail), modelPromise, skyPromise, roofsPromise, plazaModelPromise, interiorModelPromise,
  ]);
  const map = makeCampus(data, art, Boolean(landmarkModel), sproulDetail, measuredRoofs, campusTerrain);
  addLandmarks(map, landmarkModel, art);
  addPlazaLandmarks(map, plazaModel, art, sproulDetail);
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
  const game = new CampusRun();
  game.active = false;
  const tasks = errands(get('activity'), game, say, () => {
    keys.clear();
    if (document.pointerLockElement) document.exitPointerLock();
  });
  let target = null;
  let nextPing = 0;
  let hitDelay = 0;
  let attackDelay = 0;
  const routes = [];
  let roadblock = null;
  let examPending = false;
  let portalIntro = false;
  let searching = false;
  let previousYaw = 0;
  let spill = 0;
  let paused = false;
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
  const startDoor = interiors.forBuilding('Sproul Hall').outside;
  const towerDoor = interiors.forBuilding('Campanile').outside;
  const [gx,gz] = data.places.find(([name]) => name === 'Memorial Glade')[1];
  const glade = {x:gx,z:gz};
  const stations = makeStations(scene,map,sproul,glade,towerDoor);
  const propGroup = new THREE.Group();
  propGroup.visible = false;
  const sealMeshes = [];
  const monster = new THREE.Group();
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
  const gate = map.landmarks.find(({ name }) => name === 'Sather Gate');
  const sealSpots = [[gate.x, gate.z]];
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
  const monsterCore = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 1), new THREE.MeshBasicMaterial({ color: 0x45166e, wireframe: true }));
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
  const introRing = new THREE.Mesh(new THREE.TorusGeometry(1.7,0.14,16,48),new THREE.MeshBasicMaterial({color:0x65bbff}));
  introRing.position.set(startDoor.x,map.heightAt(startDoor.x,startDoor.z)+1.75,startDoor.z);
  introRing.visible=false;scene.add(introRing);
  const paw = new THREE.Group();
  const fur=new THREE.MeshStandardMaterial({color:0xc69555});
  for (const [x,y,size] of [[0,0,0.16],[-0.1,0.12,0.065],[0,0.16,0.073],[0.1,0.12,0.065]]) {
    const pad=new THREE.Mesh(new THREE.SphereGeometry(size,12,8),fur);
    pad.position.set(x,y,0);paw.add(pad);
  }
  paw.scale.setScalar(0.57);paw.position.set(0.29,-0.23,-0.6);
  const cuff=new THREE.Mesh(new THREE.CylinderGeometry(0.155,0.14,0.18,14),new THREE.MeshStandardMaterial({color:0x124980}));
  cuff.position.y=-0.15;paw.add(cuff);paw.visible=false;camera.add(paw);scene.add(camera);
  const monitor = monster.clone();
  scene.add(monitor);
  const troops = [monster, monitor];
  const rival = new THREE.Group();
  const coat = new THREE.Mesh(new THREE.CapsuleGeometry(0.4,0.65,4,10),new THREE.MeshStandardMaterial({color:0x6273af}));
  coat.position.y=1;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27,12,8),fur);
  head.position.y=1.85;
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.58,0.7,0.32),new THREE.MeshStandardMaterial({color:0xd5933e}));
  bag.position.set(0,1.1,0.42);rival.add(coat,head,bag);
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.4,1.35,0.32),new THREE.MeshStandardMaterial({color:0x92769b}));
  board.position.set(1,0.77,0);rival.add(board);scene.add(rival);rival.visible=false;
  const routeMarkers = [
    {name:'Sather Gate',x:gate.x,z:gate.z},
    {name:'Glade approach',x:glade.x-9,z:glade.z+10},
    {name:'Doe entrance',...interiors.forBuilding('Doe Library').outside},
    {name:'Wheeler approach',...interiors.forBuilding('Wheeler Hall').outside},
  ];
  function resetLoop(message) {
    if (room) leaveInterior();
    game.reset();
    roadblock=routes.find(mark=>mark.name!== 'Doe entrance')??routes[0]??null;
    routes.length=0;
    rival.visible=Boolean(roadblock);
    if (roadblock) {
      // Offset the board from the doorway; players can always walk around its end.
      rival.position.set(roadblock.x+2.7,map.heightAt(roadblock.x+2.7,roadblock.z),roadblock.z);
    }
    tasks.close();
    troops.forEach(t=>{t.userData.deployed=false;t.userData.stun=0;});
    target = null; searching = false; examPending = false; nextPing = hitDelay = attackDelay = spill = 0;
    for (const troop of troops) troop.visible = false;
    placeWalker(startDoor.x,startDoor.z);
    if (game.prediction) {
      const guard = stations.find(s => s.label === game.prediction);
      if (guard) {
        target = guard.area ? interiors.forBuilding(guard.area).outside : {x:guard.x,z:guard.z};
        dispatch(target);
      }
    }
    if (roadblock) return say(message+' Rival: “I remember you at '+roadblock.name+'.”');
    say(message + (game.prediction ? ' Rival: “Back to ' + game.prediction + '?”' : ''));
  }
  function enterFlipSide() {
    if (game.won) { location.reload(); return; }
    if (room) leaveInterior();
    if (!portalIntro) {
      portalIntro=true; gameStart.hidden=true; setMode('walk');
      const entry=interiors.forBuilding('Sproul Hall');
      const x=startDoor.x+Math.sin(entry.facing)*2, z=startDoor.z+Math.cos(entry.facing)*2;
      placeWalker(x,z);yaw=Math.atan2(x-startDoor.x,z-startDoor.z);
      introRing.visible=true;paw.visible=true;cuff.visible=get('avatar').value==='Blue Hoodie Bear';
      captureMouse();return;
    }
    introRing.visible=false;
    game.active = true;
    document.body.classList.add('flip-side');
    art.night.value = 1;
    lighting.enterNight();
    propGroup.visible = true;
    gameStart.hidden = true;
    setMode('walk');
    placeWalker(startDoor.x,startDoor.z);
    yaw = Math.atan2(startDoor.x-sproul.x,startDoor.z-sproul.z);
    pitch = 0;

    say('Find the club meeting notice on Sproul, the archive shelf in Doe, and the lost-and-found bench on the Glade.');
    captureMouse();
  }
  get('start-game').addEventListener('click', enterFlipSide);
  function dispatch(point) {
    target = {x:point.x,z:point.z};
    for (const [i,troop] of troops.entries()) {
      if (!troop.userData.deployed) {
        let base = i ? glade : sproul;
        for (let j=0;j<16;j++) {
          const angle=(i*8+j)*Math.PI/8;
          const x=point.x+Math.cos(angle)*20,z=point.z+Math.sin(angle)*20;
          if (!map.blocked(x,z)) {base={x,z};break;}
        }
        troop.position.set(base.x,map.heightAt(base.x,base.z)+2,base.z);
        troop.userData.deployed = true;
      }
      troop.visible = !room;
    }
  }
  function strike() {
    if (!game.active || room || attackDelay > 0 || paused || tasks.open) return;
    attackDelay = 0.55;
    const reach = game.gear.has('paw') ? 11 : 7;
    const troop = troops.find(t => t.visible && distanceTo(t.position.x,t.position.z,camera.position)<reach);
    if (troop) { troop.userData.stun = 3; say('Paper monitor stunned. Move!'); }
    else say('Swipe missed.');
  }
  function win() {
    if (!game.ring()) return;
    game.active = false; rival.visible=false; tasks.close(); keys.clear();
    leaveInterior();
    propGroup.visible = false;
    rival.visible=false;
    troops.forEach(t => t.visible=false);
    stations.forEach(s => s.group.visible=false);
    document.body.classList.remove('flip-side'); art.night.value=0; lighting.enterDay();
    placeWalker(startDoor.x,startDoor.z);
    if (document.pointerLockElement) document.exitPointerLock();
    gameStart.querySelector('h2').textContent = 'One bell. Back at Sproul.';
    gameStart.querySelector('.eyebrow').textContent = 'REAL WORLD / ESCAPED';
    get('intro-copy').textContent = get('avatar').value + ' escaped with ' + game.wallet + ' tokens in ' + game.loop + ' loop(s). Earned ' + (game.wallet+game.spent) + ' · Spent ' + game.spent;
    get('choose').hidden = true; get('start-game').textContent = 'New run'; gameStart.hidden=false;
    try {
      const audio = new AudioContext();
      for (const freq of [330,660,990]) {
        const tone=audio.createOscillator(), gain=audio.createGain();
        tone.frequency.value=freq; gain.gain.setValueAtTime(0.09,audio.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001,audio.currentTime+1.6);
        tone.connect(gain).connect(audio.destination); tone.start(); tone.stop(audio.currentTime+1.7);
      }
      setTimeout(()=>audio.close(),2000);
    } catch { /* The result card also confirms the bell. */ }
  }
  function visibleStation(s) {
    if (s.id === 'bud') return searching && !game.earbud;
    if (s.id === 'bell') return game.tower === 'summit';
    if (s.id.startsWith('key-')) return !game.keys.has(s.id.slice(4)) && !game.open.has(s.id.slice(4));
    if (s.kind === 'chest') return !game.open.has(s.id.slice(4)) || (game.lastChest===s.id.slice(4) && !game.finalKey);
    return true;
  }
  function stationAction(s) {
    const id=s.id, owner=id.slice(4);
    if (game.trail.at(-1)!==s.label) game.trail.push(s.label);
    if (s.kind==='key') { game.keys.add(owner); say('Picked up the '+owner+' key. Find its matching chest.'); return; }
    if (s.kind==='chest') {
      if (game.open.has(owner) && game.takeReturn(owner)) { say('Return Key recovered. Unlock the Campanile entrance.'); return; }
      if (!game.chest(owner)) { say('Locked. Find the '+owner+' key.'); return; }
      say(game.lastChest ? '+15 tokens. The Return Key is inside. Press E to take it.' : '+15 tokens. Chest opened.'); return;
    }
    if (id==='bell') return win();
    if (id==='cleanse') {
      if (game.cursed) { dispatch(camera.position); game.cursed=false; say('4.0 restored. The troops are checking the tower.'); }
      else say('The curse is clear. The victory bell is upstairs.');
      return;
    }
    if (s.kind==='portal') {
      game.portals.add(id);
      if (game.portals.size<2) return say('Bookmark linked. Activate the other end at Doe or the Glade.');
      const dest=stations.find(other=>other.kind==='portal' && other!==s);
      if (dest.area) enterInterior(interiors.forBuilding(dest.area)); else leaveInterior();
      placeWalker((room?.origin.x??0)+dest.x,(room?.origin.z??0)+dest.z+1);
      say('Shortcut crossed.'); return;
    }
    if (id==='exam') {
      if (game.paid.has(id)) return say('Ari already found the midterm.');
      examPending=true;
      return say('Walk Ari Patel into the right classroom. A–H: 10 · I–P: 20 · Q–Z: 30.');
    }
    if (id==='boba') {
      if (!game.cups) game.cups=[1,2,3,4].filter(n=>!game.paid.has('cup'+n));
      return say(game.cups.length ? 'Deliver '+game.cups.length+' cups to Doe. Walk through turns to keep them steady.' : 'All cups delivered or spilled. Retry spilled cups next loop.');
    }
    if (id==='handoff') {
      if (!game.cups) return say('Pick up the order at the Sproul boba stand.');
      const reward=game.cups.reduce((sum,n)=>sum+game.pay('cup'+n,2),0);
      game.cups=null; return say('Delivery · +'+reward+' tokens');
    }
    if (id==='finder') {
      if (game.paid.has(id)) return say('Earbud returned.');
      if (game.earbud) {game.earbud=false;searching=false;game.pay(id,7);return say('Earbud returned · +7 tokens');}
      searching=true;return say('Find the earbud in the grass. Watch the finder signal.');
    }
    if (id==='bud') {game.earbud=true;return say('Found it. Return to the finder.');}
    tasks.play(id);
  }
  function interact() {
    if (!tasks.open && !paused && !game.won) nearbyAction()?.run();
  }
  function isOpen(x, z, radius = 0.4) {
    if (room) return room.open(x - room.origin.x, z - room.origin.z);
    if (game.active && roadblock && Math.abs(x-rival.position.x-1)<1.25+radius && Math.abs(z-rival.position.z)<0.25+radius) return false;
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
    rival.visible=false;
    troops.forEach(t => t.visible=false);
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
    rival.visible=Boolean(game.active && roadblock);
    troops.forEach(t => t.visible = Boolean(game.active && target));
    placeWalker(entry.outside.x, entry.outside.z);
    yaw = entry.facing + Math.PI;
    pitch = 0;
  }

  function nearbyAction() {
    if (mode !== 'walk' || tasks.open || paused || game.won) return null;
    const { x, z } = camera.position;
    if (portalIntro && !game.active) {
      if (distanceTo(x,z,startDoor)<4.2) return {label:'Step through the blue portal',run:enterFlipSide};
      return null;
    }
    if (game.active) {
      let closest = null, best = room ? 1.7 : 3;
      for (const s of stations) {
        if (!s.group.visible || s.area !== (room?.entry.plan.name??'') || (room && s.level!==room.level)) continue;
        const d=distanceTo(x,z,s.group.position);
        if (d<best) {closest=s;best=d;}
      }
      if (closest) return {label: closest.kind==='chest' && game.open.has(closest.id.slice(4)) ? 'Take Return Key' : closest.label, run:()=>stationAction(closest)};
    }
    if (!room) {
      const entrance = interiors.nearest(x,z);
      if (!entrance) return null;
      if (game.active && entrance.plan.name==='Campanile') return {
        label:game.finalKey ? 'Unlock and enter Campanile' : 'Campanile · Return Key required',
        run:()=>game.unlock() ? enterInterior(entrance) : say('Open all three chests and take the Return Key.')
      };
      return {label:'Enter '+entrance.plan.name,run:()=>enterInterior(entrance)};
    }
    const localX = x - room.origin.x;
    const localZ = z - room.origin.z;
    const door = room.classrooms.find(d=>Math.hypot(d.x-localX,d.z-localZ)<1.65);
    if (door) return {label:'Enter classroom '+door.number,run:()=>{
      room=interiors.classroom(room.entry,door);
      placeWalker(room.origin.x,room.origin.z+2.9);
      roomTitle.textContent='Wheeler Hall / Room '+door.number;
      if (game.active && examPending) {
        if (door.number===20) {game.pay('exam',5);examPending=false;say('Ari found the midterm · +5 tokens');}
        else say('Wrong roster. Check Patel’s surname and try another room.');
      }
    }};
    if (room.classDoor && localZ>room.spec.depth/2-2.4 && Math.abs(localX)<1.5) {
      return {label:'Return to Wheeler hall',run:()=>{
        const {entry,classDoor}=room;
        enterInterior(entry);
        placeWalker(room.origin.x+classDoor.x,room.origin.z+classDoor.z+1.65);
      }};
    }
    if (room.hasExit && Math.hypot(localX, localZ - room.spec.depth / 2 + 0.65) < 2.10) {
      const exit = interiors.entries.find((entry) => entry.plan === room.entry.plan && entry.level === room.level);
      if (exit) return { label: 'Exit to campus', run: () => leaveInterior(exit) };
    }
    const link = room.links.find((candidate) => Math.hypot(candidate.x - localX, candidate.z - localZ) < 1.30 &&
      (!candidate.stair || Math.abs(feetY - room.origin.y - candidate.rise) < 0.52));
    if (!link) return null;
    if (game.active && room.entry.plan.name==='Campanile' && room.level===0 && link.target===1) {
      return {label:'Ride elevator to the bell',run:()=>{
        if (game.tower==='summit' || game.ride()) enterInterior(room.entry,3,false);
      }};
    }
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
    if (game.active || game.won || portalIntro) {
      if (landmark) say(landmark.name+' · '+Math.round(distanceTo(camera.position.x,camera.position.z,landmark))+' m away');
      return;
    }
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
    if (nextMode === mode || ((game.active || game.won || portalIntro) && nextMode === 'map')) return;
    mode = nextMode;
    keys.clear();
    mouse = null;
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
    if (!walking) {
      if (room) leaveInterior();
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    }
    if (!game.active) gameStart.hidden = walking || portalIntro;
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
    if (event.target.closest?.('select') || game.won) return;
    if (event.code==='Escape' && tasks.open) {tasks.close();return;}
    if (game.active && !tasks.open && event.code==='KeyP' && !event.repeat) {paused=!paused;keys.clear();say(paused?'Paused · P to resume':'Resumed');return;}
    if (paused || tasks.open) return;
    if (game.active && event.code==='KeyR' && !event.repeat) { resetLoop('Notebook closed.');return; }
    if (event.code==='KeyQ' && !event.repeat) {strike();return;}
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
  document.addEventListener('visibilitychange',()=>{previousTime=performance.now();keys.clear();});
  document.addEventListener('pointerlockchange', () => { mouse = null; });
  prompt.addEventListener('click', () => { interact(); canvas.focus({ preventScroll: true }); });
  get('swipe').addEventListener('click',strike);
  get('restart-loop').addEventListener('click',()=>{if(game.active && !paused) resetLoop('Notebook closed.');});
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
    if (tasks.open || paused || game.won) return;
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
    const elapsed = Math.max(0,(time - (previousTime || time)) / 1000);
    const dt = Math.min(0.05, elapsed);
    previousTime = time;
    if (mode === 'walk' && !tasks.open && !paused && !game.won) {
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
        if (game.active && !room && game.cups?.length && running) {
          spill += Math.abs(yaw-previousYaw);
          if (spill>1.6) {game.cups.pop();spill=0;say('A cup spilled! Slow down before turning.');}
        }
      }
      previousYaw=yaw;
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
    if (game.active && !paused && !document.hidden) {
      paw.position.z = -0.6 - Math.max(0, attackDelay) * 0.25;
      game.timer -= elapsed;
      if (game.timer<=0) resetLoop('The bells reset campus. Keys, tokens and gear carried over.');
      hudTimer.textContent=formatTime(game.timer);
      attackDelay-=dt; hitDelay-=dt; nextPing-=elapsed;
      for (const s of stations) {
        s.group.visible=!room?.classDoor && s.area===(room?.entry.plan.name??'') && (!room || s.level===room.level) && visibleStation(s);
        if (!s.group.visible) continue;
        const pos=s.group.position;
        pos.set((room?.origin.x??0)+s.x,0,(room?.origin.z??0)+s.z);
        pos.y=groundAt(pos.x,pos.z);
      }
      if (room && game.cursed && nextPing<=0) {dispatch(room.entry.outside);nextPing=5;}
      if (!room) {
        const marker=routeMarkers.find(m=>distanceTo(m.x,m.z,camera.position)<7);
        if (marker && routes.at(-1)!==marker) routes.push(marker);
        if (!game.cursed && sealMeshes.some(s=>distanceTo(s.position.x,s.position.z,camera.position)<5)) {
          game.cursed=true;nextPing=0;say('4.0 curse! Troops dispatched. Use the bell pull outside the tower.');
        }
        if (game.cursed && nextPing<=0) {dispatch(camera.position);nextPing=5;}
        if (target) {
          for (const [i,t] of troops.entries()) {
            t.visible=true;
            t.userData.stun=Math.max(0,(t.userData.stun??0)-dt);
            if (t.userData.stun) continue;
            const p=t.position, dx=target.x-p.x+i*2, dz=target.z-p.z;
            const dist=Math.hypot(dx,dz), step=Math.min(1,dt*6/Math.max(dist,0.01));
            if (!map.blocked(p.x+dx*step,p.z)) p.x+=dx*step;
            if (!map.blocked(p.x,p.z+dz*step)) p.z+=dz*step;
            p.y=map.heightAt(p.x,p.z)+2;t.rotation.y+=dt;
            if (hitDelay<=0 && distanceTo(p.x,p.z,camera.position)<4) {
              game.hp-=game.gear.has('jacket')?0.5:1; hitDelay=2;
              if (game.hp<=0) {resetLoop('Tagged out. A new loop begins.');break;}
              say('Tagged LATE! Press Q to stun a nearby monitor.');
            }
          }
        }
      }
      hudLocation.textContent=room?.entry.plan.name??'Campus · loop '+game.loop;
      get('wallet').textContent=game.wallet+' tokens · '+game.hp+' ♥'+(game.cursed?' · TRACKED':'');
      const next=stations.find(s=>s.kind==='key' && !game.open.has(s.id.slice(4)));
      let goal;
      let destination;
      if (game.finalKey) destination=towerDoor;
      if (game.finalKey) goal=game.tower==='summit'?'Ring the summit bell':game.tower==='lobby'?'Ride the tower elevator':'Unlock the Campanile door';
      else if (game.lastChest) goal='Take the Return Key from the open chest';
      else if (next) {
        const held=game.keys.has(next.id.slice(4));
        const dest=held?stations.find(s=>s.id==='box-'+next.id.slice(4)):next;
        const location=dest.area || (dest.id.includes('glade')?'Memorial Glade':'Sproul Plaza');
        goal=dest.label+' · '+location;
        destination=dest.area ? interiors.forBuilding(dest.area).outside : dest;
      }
      if (searching && !room && !game.earbud) {
        const bud=stations.find(s=>s.id==='bud');
        goal+=' · Earbud signal '+Math.round(distanceTo(bud.x,bud.z,camera.position))+' m';
      }
      if (!room && destination) {
        const dx=destination.x-camera.position.x,dz=destination.z-camera.position.z;
        const bearing=Math.atan2(-dx,-dz)-yaw;
        const turn=['ahead','left','behind','right'][(Math.round(bearing/(Math.PI/2))%4+4)%4];
        goal+=' · '+Math.round(Math.hypot(dx,dz))+' m '+turn;
      }
      hudObjective.textContent=goal;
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
