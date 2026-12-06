import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mlkEastDoor } from './mlk-approach.js';
import { assetUrl } from './campus-materials.js';

export async function loadLandmarkModel(file = 'landmarks.glb') {
  try {
    return (await new GLTFLoader().loadAsync(assetUrl('models/' + file))).scene;
  } catch (error) {
    console.warn('Landmark model unavailable:', file, error);
    return null;
  }
}

export function batchParts(model, art, names) {
  const batches = Object.fromEntries(names.map((name) => [name, new Map()]));
  model.updateMatrixWorld(true);
  model.traverse((object) => {
    if (!object.isMesh) return;
    const meshes = batches[object.name.split('_')[0]];
    if (!meshes) return;
    const material = art.masonry[object.material.name] ?? object.material;
    if (!meshes.has(material)) meshes.set(material, []);
    meshes.get(material).push(object.geometry.clone().applyMatrix4(object.matrixWorld));
  });
  return Object.fromEntries(Object.entries(batches).map(([name, parts]) => {
    const group = new THREE.Group();
    for (const [material, geometries] of parts) {
      const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
      mesh.castShadow = !material.transparent;
      mesh.receiveShadow = true;
      group.add(mesh);
      for (const geometry of geometries) geometry.dispose();
    }
    return [name, group];
  }));
}

function place(map, group, name, x, z, rotation, elevation = map.heightAt(x, z)) {
  group.name = name;
  group.position.set(x, elevation, z);
  group.rotation.y = rotation;
  map.group.add(group);
}

export function addLandmarks(map, model, art) {
  if (!model) return;
  const { tower, gate } = batchParts(model, art, ['tower', 'gate']);
  const campanile = map.landmarks.find(({ name }) => name === 'Campanile');
  const sather = map.landmarks.find(({ name }) => name === 'Sather Gate');
  if (campanile) place(map, tower, campanile.name, campanile.x, campanile.z, 0.268);
  if (sather) place(map, gate, sather.name, sather.x, sather.z, 0.168);
}

export function addPlazaLandmarks(map, model, art, layout) {
  if (!model || !layout) return;
  const { portico, fountain, mlk, planter, roof, signal, seat, backrest } =
    batchParts(model, art, ['portico', 'fountain', 'mlk', 'planter', 'roof', 'signal', 'seat', 'backrest']);
  place(map, portico, 'Sproul Hall portico', -120.5, 192.19, -1.397);
  place(map, mlk, 'MLK east entrance and arcade', mlkEastDoor.x, mlkEastDoor.z, mlkEastDoor.facing, map.mlkEntryFloor);
  map.hasMlkArcade = true;
  map.entryGlass = art.masonry.entry_glass;
  place(map, fountain, "Ludwig's Fountain", ...layout.fountain, 0);

  const sproulHall = map.buildings.find(({ id }) => id === 'w24025028');
  if (sproulHall) place(map, roof, 'Sproul Hall tiled roof', -105.1, 190.2, -1.397, sproulHall.roof - 0.06);
  place(map, signal, 'Bancroft traffic signal', -146.1, 292.7, 0.165);
  place(map, signal.clone(), 'Bancroft traffic signal', -131.35, 281.4, -2.98);
  for (const [x, z, heading, backed] of layout.benches) {
    const bench = seat.clone();
    if (backed) bench.add(backrest.clone());
    place(map, bench, 'Plaza bench', x, z, Math.PI - THREE.MathUtils.degToRad(heading));
  }

  const water = new THREE.Mesh(new THREE.CircleGeometry(3.02, 48),
    new THREE.MeshPhysicalMaterial({
      color: 0x577e81, roughness: 0.24, metalness: 0.05, clearcoat: 0.75,
      clearcoatRoughness: 0.21, normalMap: art.waterNormal, normalScale: new THREE.Vector2(0.19, 0.19),
    }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.56;
  water.receiveShadow = true;
  fountain.add(water);

  const [grate] = planter.children;
  if (grate) {
    const grates = new THREE.InstancedMesh(grate.geometry, grate.material, layout.planes.length);
    const matrix = new THREE.Matrix4();
    for (const [index, [x, z]] of layout.planes.entries()) {
      grates.setMatrixAt(index, matrix.makeTranslation(x, map.heightAt(x, z) + 0.025, z));
    }
    grates.receiveShadow = true;
    map.group.add(grates);
  }
}

export function addArchitecturalFacades(map, model, art) {
  if (!model) return;
  const features = batchParts(model, art, ['doe', 'wheeler', 'dwinelle', 'zellerbach', 'skybridge']);
  place(map, features.doe, 'Doe Library north colonnade', -164.4, -139.85, Math.PI + 0.275);
  place(map, features.wheeler, 'Wheeler Hall arched facade', -130.85, 26.52, 0.28);
  place(map, features.dwinelle, 'Dwinelle Plaza canopy', -226.8, 46.4, 1.52);
  place(map, features.zellerbach, 'Zellerbach Hall concrete fins', -251.92, 233.62, 1.72);
  place(map, features.skybridge, 'MLK–Eshleman skybridge', -203.63, 266.98, 0.164,
    map.heightAt(-153.8, 242.5) + 0.16);
}

export async function loadDaySky() {
  try {
    const sky = await new HDRLoader().loadAsync(assetUrl('textures/day-sky.hdr'));
    sky.mapping = THREE.EquirectangularReflectionMapping;
    return sky;
  } catch (error) {
    console.warn('Sky photo unavailable:', error);
    return null;
  }
}

export function makeLighting(scene, sky, renderer, map) {
  const day = new THREE.Color(0xc6dceb);
  const night = new THREE.Color(0x374461);
  scene.background = sky ?? day;
  scene.backgroundIntensity = 0.89;
  scene.environment = sky;
  scene.environmentIntensity = 0.36;
  scene.fog = new THREE.FogExp2(day, 0.00075);
  const ambient = new THREE.HemisphereLight(0xe3efff, 0x8d806b, 1.22);
  const sun = new THREE.DirectionalLight(0xffebd1, 2.25);
  const sunOffset = new THREE.Vector3(-140, 220, 95);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 520;
  sun.shadow.bias = -0.00018;
  sun.shadow.normalBias = 0.17;
  const beam = new THREE.SpotLight(0xefecda, 0, 32, Math.PI / 6, 0.65, 1.65);
  const beamTarget = new THREE.Vector3();
  scene.add(ambient, sun, sun.target, beam, beam.target);

  const shadowCenter = new THREE.Vector3(Infinity, Infinity, Infinity);
  let lastExtent = 0;
  const entryReflections = new Map();
  function reflectPlaza(nightView) {
    if (!entryReflections.has(nightView)) {
      const target = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
      const probe = new THREE.CubeCamera(0.15, 170, target);
      const outward = 2.10;
      probe.position.set(mlkEastDoor.x + Math.sin(mlkEastDoor.facing) * outward, map.mlkEntryFloor + 2.0,
        mlkEastDoor.z + Math.cos(mlkEastDoor.facing) * outward);
      map.entryGlass.visible = false;
      try {
        probe.update(renderer, scene);
      } finally {
        map.entryGlass.visible = true;
      }
      entryReflections.set(nightView, target);
    }
    map.entryGlass.envMap = entryReflections.get(nightView).texture;
    map.entryGlass.envMapIntensity = 1.65;
    map.entryGlass.needsUpdate = true;
  }
  function update(camera, focus, walking, playing) {
    scene.fog.density = playing ? (walking ? 0.0021 : 0.00075) : (walking ? 0.00075 : 0.00033);
    const extent = walking ? 117 : 335;
    if (extent !== lastExtent || shadowCenter.distanceToSquared(focus) > (walking ? 22 : 45) ** 2) {
      lastExtent = extent;
      shadowCenter.copy(focus);
      sun.target.position.copy(shadowCenter);
      sun.position.copy(shadowCenter).add(sunOffset);
      Object.assign(sun.shadow.camera, { left: -extent, right: extent, top: extent, bottom: -extent });
      sun.shadow.camera.updateProjectionMatrix();
      renderer.shadowMap.needsUpdate = true;
    }
    if (map?.entryGlass && map.group.visible && walking &&
      Math.hypot(focus.x - mlkEastDoor.x, focus.z - mlkEastDoor.z) < 42 &&
      (!entryReflections.has(playing) || map.entryGlass.envMap !== entryReflections.get(playing).texture)) {
      reflectPlaza(playing);
    }
    if (playing) {
      beam.position.copy(camera.position);
      camera.getWorldDirection(beamTarget);
      beam.target.position.copy(camera.position).addScaledVector(beamTarget, 12);
    }
  }

  function enterNight() {
    scene.background = sky ?? night;
    scene.backgroundIntensity = 0.13;
    scene.environmentIntensity = 0.12;
    scene.fog = new THREE.FogExp2(night, 0.0021);
    ambient.color.set(0x8fa6dc);
    ambient.groundColor.set(0x625073);
    ambient.intensity = 0.74;
    sun.color.set(0xbbccf5);
    sun.intensity = 0.69;
    beam.intensity = 4.0;
    renderer.shadowMap.needsUpdate = true;
  }

  function enterDay() {
    scene.background = sky ?? day;
    scene.backgroundIntensity = 0.89;
    scene.environmentIntensity = 0.36;
    scene.fog = new THREE.FogExp2(day, 0.00075);
    ambient.color.set(0xe3efff);
    ambient.groundColor.set(0x8d806b);
    ambient.intensity = 1.22;
    sun.color.set(0xffebd1);
    sun.intensity = 2.25;
    beam.intensity = 0;
    renderer.shadowMap.needsUpdate = true;
  }

  function setSunDirection(offset) {
    if (offset) sunOffset.copy(offset); else sunOffset.set(-140, 220, 95);
    shadowCenter.set(Infinity, Infinity, Infinity);
  }
  return { update, enterNight, enterDay, ambient, sun, beam, setSunDirection };
}
