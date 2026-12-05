import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { footprintBlocks } from './collision.js';
import { buildMlkApproach } from './mlk-approach.js';
import { makeTrees } from './campus-trees.js';
import { addTelegraphSidewalks, makeTelegraphSidewalks } from './street-collision.js';
import { addSproulStructures, makeGround, makeSproulSurface } from './sproul.js';

const CAMPANILE_ID = 'w24024507';
const lowerBound = (a, b) => Math.min(a, b);
const upperBound = (a, b) => Math.max(a, b);

function asMesh(geometries, material) {
  if (!geometries.length) return null;
  const combined = mergeGeometries(geometries);
  for (const geometry of geometries) geometry.dispose();
  return new THREE.Mesh(combined, material);
}

function shapeFor(rings) {
  const toVectors = (ring) => ring.map(([x, z]) => new THREE.Vector2(x, -z));
  const shape = new THREE.Shape(toVectors(rings[0]));
  for (const hole of rings.slice(1)) shape.holes.push(new THREE.Path(toVectors(hole)));
  return shape;
}

function contains(ring, x, z) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i];
    const [bx, bz] = ring[j];
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) hit = !hit;
  }
  return hit;
}

function buildTerrain(data, heightAt, material, detail, campus) {
  const geometry = makeGround(data, heightAt, detail, campus);
  const position = geometry.getAttribute('position');
  const colors = [];
  const lowland = new THREE.Color(0xc4bca3);
  const upland = new THREE.Color(0xa6aa81);
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    const tint = lowland.clone().lerp(upland, THREE.MathUtils.clamp((y - 20) / 100, 0, 1));
    colors.push(tint.r, tint.g, tint.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

const landmarkNames = [
  ['Campanile', /sather tower|campanile/i, 37.872058, -122.257822, 94],
  ['Sather Gate', /sather gate/i, 37.870257, -122.259500, 8],
  ['Doe Library', /doe (memorial )?library/i, 37.872275, -122.259570],
  ['Sproul Plaza', /^sproul plaza$/i, 37.869450, -122.259356, 0],
  ['Telegraph at Bancroft', /^telegraph approach$/i, 37.868320, -122.259110, 0],
  ['MLK Student Union', /martin luther king jr\. student union/i, 37.869110, -122.259650],
  ['MLK stairs and ramp', /^mlk stairs and ramp$/i, 37.869426, -122.259568, 0],
  ['Lower Sproul Plaza', /^lower sproul plaza$/i, 37.869410, -122.260090, 0],
  ['Sproul Hall', /^sproul hall$/i, 37.869625, -122.258950],
  ['Eshleman Hall', /^eshleman hall$/i, 37.868760, -122.260419],
  ['Zellerbach Hall', /^zellerbach hall$/i, 37.869175, -122.260666],
  ['Wheeler Hall', /wheeler hall/i, 37.871180, -122.259200],
  ['Memorial Stadium', /memorial stadium/i, 37.870720, -122.250900, 15],
  ['Haas Pavilion', /haas pavilion/i, 37.869380, -122.262420],
  ['Dwinelle Hall', /^dwinelle hall$/i, 37.871032, -122.260876],
  ['Chavez Student Center', /chavez student center/i, 37.869706, -122.260074],
  ['Mining Circle', /hearst mining circle/i, 37.874029, -122.256328, 0],
  ['Foothill', /^foothill$/i, 37.875185, -122.254417, 0],
  ['Faculty Glade', /^faculty glade$/i, 37.871119, -122.255910, 0],
  ['Downtown Berkeley BART', /^shattuck square & center street \(downtown berkeley bart\)$/i, 37.870128, -122.267778, 0],
  ['Telegraph Southside', /^telegraph southside$/i, 37.865386, -122.256049, 0],
  ['Northside', /^northside$/i, 37.876326, -122.261648, 0],
  ['Clark Kerr Campus', /^clark kerr campus$/i, 37.86423, -122.24935, 0],
  ['Strawberry Canyon', /^strawberry canyon recreational area$/i, 37.872591, -122.246373, 0],
  ['Big C', /^the big c$/i, 37.874579, -122.249617, 0],
  ['North Gate', /north gate/i, 37.875015, -122.260333, 0],
];

export function makeCampus(data, art, hasTower, sproul, measuredRoofs, campusTerrain) {
  const group = new THREE.Group();
  const [west, north, east, south] = data.bounds;
  const [cols, rows] = data.grid;
  const lowest = data.elevation.reduce(lowerBound);
  const baseHeightAt = (x, z) => {
    const gx = THREE.MathUtils.clamp((x - west) / (east - west) * cols - 0.5, 0, cols - 1);
    const gz = THREE.MathUtils.clamp((z - north) / (south - north) * rows - 0.5, 0, rows - 1);
    const ix = Math.min(Math.floor(gx), cols - 2);
    const iz = Math.min(Math.floor(gz), rows - 2);
    const a = data.elevation[iz * cols + ix];
    const b = data.elevation[(iz + 1) * cols + ix];
    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(a, data.elevation[iz * cols + ix + 1], gx - ix),
      THREE.MathUtils.lerp(b, data.elevation[(iz + 1) * cols + ix + 1], gx - ix),
      gz - iz,
    ) - lowest + 8;
  };

  const datum = 8 - lowest;
  const terrain = makeSproulSurface(sproul, baseHeightAt, datum, campusTerrain);
  const sidewalk = makeTelegraphSidewalks(data.paths ?? [], terrain.terrainAt);
  const approach = buildMlkApproach(group, terrain.heightAt, art);
  const heightAt = (x, z) => {
    const entry = approach.heightAt(x, z);
    if (entry !== null) return entry;
    const ground = terrain.heightAt(x, z);
    const paving = sidewalk.heightAt(x, z);
    return paving === null ? ground : Math.max(ground, paving);
  };
  const groundMesh = buildTerrain(data, terrain.terrainAt, art.terrain, sproul, campusTerrain);
  const backing = new THREE.Mesh(groundMesh.geometry, art.terrainBacking);
  backing.position.y = -0.065;
  backing.renderOrder = -1;
  backing.receiveShadow = true;
  group.add(backing, groundMesh);
  addTelegraphSidewalks(group, sidewalk.panels, art);
  const sproulBorder = addSproulStructures(group, terrain, art);
  const borderBlocked = (x, z, radius) => approach.blocked(x, z, radius) || sproulBorder(x, z, radius);

  const buildings = data.buildings.map((building) => {
    const [rim] = building.rings;
    const xs = rim.map(([x]) => x);
    const zs = rim.map(([, z]) => z);
    const bounds = [xs.reduce(lowerBound), zs.reduce(lowerBound), xs.reduce(upperBound), zs.reduce(upperBound)];
    const x = (bounds[0] + bounds[2]) / 2;
    const z = (bounds[1] + bounds[3]) / 2;
    const ground = terrain.terrainAt(x, z);
    const rimHeights = rim.map(([px, pz]) => terrain.terrainAt(px, pz));
    const streetLevel = Math.min(ground, rimHeights.slice().sort((a, b) => a - b)[Math.floor(rimHeights.length / 2)]);
    const tower = building.id === CAMPANILE_ID;
    const roofSurvey = measuredRoofs[building.id];
    const nominal = {
      w24025428: 21.6, // MLK has six levels, including levels reached from Lower Sproul.
      w417682513: 19.8,
      w24025028: 15.8,
      w24025430: 18.3,
    }[building.id] ?? building.height;
    const roof = tower ? ground + 93.6 : Math.max(
      streetLevel + 2.5,
      roofSurvey === undefined ? ground + nominal : roofSurvey + datum,
    );
    const floor = Math.min(ground, ...rimHeights) - 0.45;
    return { ...building, height: roof - streetLevel, x, z, bounds, floor, roof };
  });
  const blockBatches = new Map();
  buildings.filter(({ id }) => !hasTower || id !== CAMPANILE_ID).forEach((building) => {
    const { rings, roof, floor, id, x, z, height, name } = building;
    const geometry = new THREE.ExtrudeGeometry(shapeFor(rings), {
      depth: roof - floor,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.16,
      bevelThickness: 0.18,
      curveSegments: 2,
    });
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, floor, 0);
    const count = geometry.getAttribute('position').count;
    const rgb = new Float32Array(count * 3);
    const facade = new Float32Array(count * 4);
    const style = ({
      w24025428: 1, w24025028: 2, w24025430: 3, 'r21101411-0': 4,
      w1410826203: 5, 'r18934-0': 6, w24025426: 7, w417682513: 8,
    })[id] ?? 0;
    const digit = Number(id.match(/\d/g)?.at(-1) ?? 0);
    const roofTone = [0x9c8069, 0xb4aca0, 0x8b8883, 0xaf9c86, 0x936453][digit % 5];
    const wallTone = /doe|wheeler/i.test(name ?? '') ? 0xccbeb0 :
      [0xcbbcad, 0xb3a29a, 0xc6c0b4, 0x9f8373, 0xd6cec1][digit % 5];
    const top = new THREE.Color(roofTone);
    const wall = new THREE.Color([
      wallTone, 0x9a9c96, 0xcfc1ad, 0xb7aea0, 0xd5cabc, 0xc4bdb2, 0xaf9e87, 0xc5b8a5, 0x9faaa9,
    ][style]);
    const normal = geometry.getAttribute('normal');
    const position = geometry.getAttribute('position');
    for (let i = 0; i < count; i++) {
      (Math.abs(normal.getY(i)) > 0.68 ? top : wall).toArray(rgb, i * 3);
      const axisX = -normal.getZ(i);
      const axisZ = normal.getX(i);
      facade[i * 4] = (position.getX(i) - x) * axisX + (position.getZ(i) - z) * axisZ;
      facade[i * 4 + 1] = position.getY(i) - (roof - height);
      facade[i * 4 + 2] = height;
      facade[i * 4 + 3] = style;
    }
    geometry.deleteAttribute('uv');
    geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    geometry.setAttribute('facadeCoords', new THREE.BufferAttribute(facade, 4));
    const key = Math.floor(x / 190) + ',' + Math.floor(z / 190);
    if (!blockBatches.has(key)) blockBatches.set(key, []);
    blockBatches.get(key).push(geometry);
  });
  for (const geometries of blockBatches.values()) {
    const buildingMesh = asMesh(geometries, art.building);
    buildingMesh.castShadow = true;
    buildingMesh.receiveShadow = true;
    group.add(buildingMesh);
  }

  const landmarks = landmarkNames.map(([name, match, lat, lon, fallback = 13]) => {
    const building = buildings.find((candidate) => match.test(candidate.name ?? ''));
    const place = data.places.find(([label]) => label.toLowerCase() === name.toLowerCase()) ??
      data.places.find(([label]) => match.test(label));
    const lower = name === 'Lower Sproul Plaza' ? [-227, 217] : null;
    const ramp = name === 'MLK stairs and ramp' ? sproul?.mlkRamp?.[0] : null;
    const [x, z] = building ? [building.x, building.z] : ramp ?? lower ?? place?.[1] ??
      [(lon - data.origin[1]) * data.scale[0], (data.origin[0] - lat) * data.scale[1]];
    const footprint = building ? Math.hypot(building.bounds[2] - building.bounds[0], building.bounds[3] - building.bounds[1]) : 0;
    return { name, x, z, y: (building?.roof ?? heightAt(x, z) + fallback) + 4, footprint };
  }).filter(({ x, z }) => x >= west && x <= east && z >= north && z <= south);
  const collisionSize = 38;
  const collisionBins = new Map();
  for (const building of buildings) {
    const [x0, z0, x1, z1] = building.bounds.map((value) => Math.floor(value / collisionSize));
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const key = x + ',' + z;
        if (!collisionBins.has(key)) collisionBins.set(key, []);
        collisionBins.get(key).push(building);
      }
    }
  }
  function solidBuilding(x, z, radius) {
    const minX = Math.floor((x - radius) / collisionSize);
    const maxX = Math.floor((x + radius) / collisionSize);
    const minZ = Math.floor((z - radius) / collisionSize);
    const maxZ = Math.floor((z + radius) / collisionSize);
    for (let cx = minX; cx <= maxX; cx++) {
      for (let cz = minZ; cz <= maxZ; cz++) {
        const nearby = collisionBins.get(cx + ',' + cz);
        if (nearby?.some(building => footprintBlocks(building, x, z, radius))) return true;
      }
    }
    return false;
  }
  const blocked = (x, z, radius = 0) => solidBuilding(x, z, radius) || Boolean(sproul &&
    (Math.hypot(x - sproul.fountain[0], z - sproul.fountain[1]) < 3.52 + radius ||
      sproul.planes.some(([px, pz]) => Math.hypot(x - px, z - pz) < 0.36 + radius) ||
      sproul.benches.some(([px, pz]) => Math.hypot(x - px, z - pz) < 0.48 + radius)));
  const treePoints = [];
  const occupied = new Map();
  const cellSize = 9;
  function plant(x, z, size) {
    if (sproul && (contains(sproul.upperPlaza, x, z) ||
      contains(sproul.lowerPlaza, x, z) ||
      sproul.planes.some(([px, pz]) => Math.hypot(px - x, pz - z) < 5))) return;
    if (x < west + 5 || x > east - 5 || z < north + 5 || z > south - 5 || blocked(x, z)) return;
    const cx = Math.floor(x / cellSize);
    const cz = Math.floor(z / cellSize);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const neighbors = occupied.get((cx + dx) + ',' + (cz + dz)) ?? [];
        if (neighbors.some(([px, pz]) => Math.hypot(px - x, pz - z) < cellSize)) return;
      }
    }
    const key = cx + ',' + cz;
    const point = [x, z, size];
    if (!occupied.has(key)) occupied.set(key, []);
    occupied.get(key).push(point);
    treePoints.push(point);
  }

  // Sample dark green canopy from the orthophoto around the playable campus.
  if (art.canopyAt) {
    for (let x = -480; x < 325; x += 11) {
      for (let z = -291; z < 315; z += 11) {
        const px = x + Math.sin(x * 0.31 + z * 0.15) * 3;
        const pz = z + Math.cos(x * 0.23 - z * 0.12) * 3;
        if (art.canopyAt(px, pz)) plant(px, pz, 0.78);
      }
    }
  }

  for (const [kind, rings] of data.greens) {
    if (kind !== 'woods') continue;
    const [rim, ...holes] = rings;
    const xs = rim.map(([x]) => x);
    const zs = rim.map(([, z]) => z);
    const left = Math.max(west, Math.min(...xs));
    const right = Math.min(east, Math.max(...xs));
    const top = Math.max(north, Math.min(...zs));
    const bottom = Math.min(south, Math.max(...zs));
    for (let x = left + 6; x < right; x += 19) {
      for (let z = top + 6; z < bottom; z += 19) {
        const jitter = Math.sin(x * 0.13 + z * 0.07) * 5;
        const px = x + jitter;
        const pz = z - jitter * 0.5;
        if (contains(rim, px, pz) && !holes.some((hole) => contains(hole, px, pz))) {
          plant(px, pz, 0.93);
        }
      }
    }
  }
  const trees = treePoints.sort(([ax, az], [bx, bz]) => Math.hypot(ax + 90, az + 25) - Math.hypot(bx + 90, bz + 25));
  const planes = (sproul?.planes ?? []).map(([x, z]) => [x, z, 0.85, true]);
  group.add(makeTrees([...planes, ...trees.slice(0, 370)], heightAt, art));
  const outskirts = trees.filter(([x, z]) => x > 470 || x < -610 || z < -470 || z > 430);
  group.add(makeTrees(outskirts.filter(([x]) => x > 465).slice(0, 100), heightAt, art));
  group.add(makeTrees(outskirts.filter(([x]) => x <= 465).slice(0, 75), heightAt, art));

  const naturalGround = data.greens.filter(([kind]) => kind === 'field' || kind === 'woods').map(([, rings]) => {
    const [rim] = rings;
    const xs = rim.map(([x]) => x);
    const zs = rim.map(([, z]) => z);
    return { rings, bounds: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] };
  });
  function footingAt(x, z) {
    if (terrain.onStairs?.(x, z)) return 'steps';
    const grass = naturalGround.some(({ rings: [rim, ...holes], bounds: [x0, z0, x1, z1] }) =>
      x > x0 && x < x1 && z > z0 && z < z1 && contains(rim, x, z) &&
      !holes.some((hole) => contains(hole, x, z)));
    return grass ? 'grass' : 'pavement';
  }
  return { group, heightAt, buildings, landmarks, blocked, borderBlocked, footingAt, mlkEntryFloor: approach.floor, bounds: data.bounds };
}
