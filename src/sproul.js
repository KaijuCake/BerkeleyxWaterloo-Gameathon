import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { assetUrl } from './campus-materials.js';

async function loadElevation(jsonFile, binFile) {
  try {
    const [layout, elevation] = await Promise.all([jsonFile, binFile].map(async (file) => {
      const response = await fetch(assetUrl(file));
      if (!response.ok) throw new Error(file + ' returned ' + response.status);
      return file.endsWith('.json') ? response.json() : response.arrayBuffer();
    }));
    if (elevation.byteLength !== 2 * layout.grid[0] * layout.grid[1]) throw new Error('Invalid elevation grid in ' + jsonFile);
    return { ...layout, elevation: new Int16Array(elevation) };
  } catch (error) {
    console.warn('Detailed terrain unavailable:', jsonFile, error);
    return null;
  }
}

export const loadSproul = () => loadElevation('sproul.json', 'sproul-elevation.bin');
export const loadCampusTerrain = () => loadElevation('campus-terrain.json', 'campus-elevation.bin');

function alignedRun(path, width) {
  const [x, z] = path[0];
  const [endX, endZ] = path.at(-1);
  const length = Math.hypot(endX - x, endZ - z);
  const dx = (endX - x) / length;
  const dz = (endZ - z) / length;
  return { x, z, endX, endZ, dx, dz, length, width, yaw: Math.atan2(dx, dz) };
}

function elevationSampler(layout, baseHeight, datum, borderBlend) {
  if (!layout) return baseHeight;
  const [west, north, east, south] = layout.bounds;
  const [columns, rows] = layout.grid;
  return (x, z) => {
    const inset = Math.min(x - west, east - x, z - north, south - z);
    const base = baseHeight(x, z);
    if (inset <= 0) return base;
    const gx = (x - west) / (east - west) * (columns - 1);
    const gz = (z - north) / (south - north) * (rows - 1);
    const ix = Math.min(Math.floor(gx), columns - 2);
    const iz = Math.min(Math.floor(gz), rows - 2);
    const offset = iz * columns + ix;
    const dem = layout.elevation;
    const northHeight = THREE.MathUtils.lerp(dem[offset], dem[offset + 1], gx - ix);
    const southHeight = THREE.MathUtils.lerp(dem[offset + columns], dem[offset + columns + 1], gx - ix);
    const height = THREE.MathUtils.lerp(northHeight, southHeight, gz - iz) / 100 + datum;
    return THREE.MathUtils.lerp(base, height, THREE.MathUtils.smoothstep(inset, 0, borderBlend));
  };
}

export function makeSproulSurface(layout, baseHeight, datum, campus = null) {
  const outside = elevationSampler(campus, baseHeight, datum, 8);
  const surveyed = elevationSampler(layout, outside, datum, 21);
  const flights = [...(layout?.stairs ?? []), ...(campus?.stairs ?? [])];
  const stairs = flights.flatMap(({ path, width, direction, steps, rail }) => {
    const run = alignedRun(path, width);
    if (run.length < 0.5) return [];
    const start = surveyed(run.x, run.z);
    const end = surveyed(run.endX, run.endZ);
    const measuredRise = end - start;
    if (Math.abs(measuredRise) < 0.13 && !steps) return [];
    const sign = direction === 'down' ? -1 : direction === 'up' ? 1 : Math.sign(measuredRise) || 1;
    const rise = Math.abs(measuredRise) > 0.13 ? measuredRise : sign * steps * 0.13;
    const count = steps || THREE.MathUtils.clamp(Math.round(Math.abs(rise) / 0.155), 2, 90);
    return [{ ...run, start, end: start + rise, count, rail }];
  });
  const bridge = layout?.bridge ? alignedRun(layout.bridge, 10.4) : null;
  if (bridge) {
    bridge.start = surveyed(bridge.x, bridge.z) + 0.055;
    bridge.end = surveyed(bridge.endX, bridge.endZ) + 0.055;
  }

  function within(run, x, z) {
    const ex = x - run.x;
    const ez = z - run.z;
    const distance = ex * run.dx + ez * run.dz;
    if (distance < 0 || distance > run.length || Math.abs(ex * run.dz - ez * run.dx) > run.width / 2) return -1;
    return distance / run.length;
  }

  function stepHeight(stair, t) {
    const index = Math.min(stair.count - 1, Math.floor(t * stair.count));
    const rise = stair.end - stair.start;
    return stair.start + rise * (index + (rise > 0 ? 1 : 0)) / stair.count;
  }

  const bins = new Map();
  const binSize = 21;
  for (const stair of stairs) {
    const pad = stair.width / 2;
    const minX = Math.floor((Math.min(stair.x, stair.endX) - pad) / binSize);
    const maxX = Math.floor((Math.max(stair.x, stair.endX) + pad) / binSize);
    const minZ = Math.floor((Math.min(stair.z, stair.endZ) - pad) / binSize);
    const maxZ = Math.floor((Math.max(stair.z, stair.endZ) + pad) / binSize);
    for (let i = minX; i <= maxX; i++) {
      for (let j = minZ; j <= maxZ; j++) {
        const key = i + ',' + j;
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push(stair);
      }
    }
  }
  const nearby = (x, z) => bins.get(Math.floor(x / binSize) + ',' + Math.floor(z / binSize)) ?? [];
  function terrainAt(x, z) {
    let height = surveyed(x, z);
    for (const stair of nearby(x, z)) {
      const t = within(stair, x, z);
      if (t >= 0) height = Math.min(height, stepHeight(stair, t) - 0.12);
    }
    return height;
  }

  function heightAt(x, z) {
    const height = terrainAt(x, z);
    if (bridge) {
      const t = within(bridge, x, z);
      if (t >= 0) return THREE.MathUtils.lerp(bridge.start, bridge.end, t);
    }
    for (const stair of nearby(x, z)) {
      const t = within(stair, x, z);
      if (t >= 0) return stepHeight(stair, t);
    }
    return height;
  }

  return { terrainAt, heightAt, stairs, bridge, stepHeight };
}

export function makeGround(world, heightAt, detail, campus) {
  const [west, north, east, south] = world.bounds;
  const [cols, rows] = world.grid;
  const dx = (east - west) / cols;
  const dz = (south - north) / rows;
  const positions = [];
  const indices = [];
  const vertices = new Map();
  const splitX = 4;
  const splitZ = 5;
  const fineZones = [
    ...(detail ? [detail.bounds] : []),
    ...(campus ? [
      [-350, -160, 155, 125], // Central lawn, library and Campanile approach
      [-350, -447, 135, -170], // North Gate above Memorial Glade
      [160, -447, 708, -48], // Mining Circle through Foothill
      [287, -48, 757, 243], // Stadium approaches
    ] : []),
  ];
  const subdivide = (col, row) => {
    if (row < 0 || row >= rows || col < 0 || col >= cols) return false;
    const x = west + (col + 0.5) * dx;
    const z = north + (row + 0.5) * dz;
    return fineZones.some(([x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
  };

  function vertex(gx, gz) {
    const key = Math.round(gx * 20) + ',' + Math.round(gz * 20);
    let index = vertices.get(key);
    if (index === undefined) {
      const x = west + gx * dx;
      const z = north + gz * dz;
      index = positions.length / 3;
      positions.push(x, heightAt(x, z), z);
      vertices.set(key, index);
    }
    return index;
  }

  function quad(x, z, w, h) {
    const a = vertex(x, z);
    const b = vertex(x, z + h);
    const c = vertex(x + w, z);
    const d = vertex(x + w, z + h);
    indices.push(a, b, c, b, d, c);
  }

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      if (subdivide(col, row)) {
        for (let j = 0; j < splitZ; j++) {
          for (let i = 0; i < splitX; i++) quad(col + i / splitX, row + j / splitZ, 1 / splitX, 1 / splitZ);
        }
        continue;
      }
      const sides = [
        [col, row, 0, 1, subdivide(col - 1, row) ? splitZ : 1],
        [col, row + 1, 1, 0, subdivide(col, row + 1) ? splitX : 1],
        [col + 1, row + 1, 0, -1, subdivide(col + 1, row) ? splitZ : 1],
        [col + 1, row, -1, 0, subdivide(col, row - 1) ? splitX : 1],
      ];
      if (sides.every((side) => side[4] === 1)) {
        quad(col, row, 1, 1);
        continue;
      }
      const center = vertex(col + 0.5, row + 0.5);
      for (const [x, z, vx, vz, count] of sides) {
        for (let i = 0; i < count; i++) {
          indices.push(center, vertex(x + vx * i / count, z + vz * i / count),
            vertex(x + vx * (i + 1) / count, z + vz * (i + 1) / count));
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function addSproulStructures(group, surface, art, layout) {
  if (!surface.stairs.length && !surface.bridge) return;
  const concrete = [];
  const railings = [];
  const metal = new THREE.MeshStandardMaterial({ color: 0x3e403d, metalness: 0.63, roughness: 0.51 });

  function transform(box, run, side, along, y) {
    return box.rotateY(run.yaw).translate(
      run.x + run.dx * along + run.dz * side,
      y,
      run.z + run.dz * along - run.dx * side,
    );
  }

  for (const stair of surface.stairs) {
    const tread = stair.length / stair.count;
    const base = Math.min(stair.start, stair.end) - 0.36;
    for (let i = 0; i < stair.count; i++) {
      const top = surface.stepHeight(stair, (i + 0.5) / stair.count);
      const height = top - base;
      concrete.push(transform(new THREE.BoxGeometry(stair.width, height, tread + 0.002),
        stair, 0, (i + 0.5) * tread, base + height / 2));
    }
    if (!stair.rail) continue;
    for (const side of [-stair.width / 2 + 0.13, stair.width / 2 - 0.13]) {
      const spans = Math.ceil(stair.length / 1.6);
      for (let i = 0; i <= spans; i++) {
        const t = i / spans;
        const y = THREE.MathUtils.lerp(stair.start, stair.end, t);
        railings.push(transform(new THREE.CylinderGeometry(0.024, 0.024, 0.9, 7),
          stair, side, t * stair.length, y + 0.45));
      }
      const slope = Math.atan2(stair.end - stair.start, stair.length);
      const rail = new THREE.BoxGeometry(0.048, 0.048, Math.hypot(stair.length, stair.end - stair.start)).rotateX(-slope);
      railings.push(transform(rail, stair, side, stair.length / 2, (stair.start + stair.end) / 2 + 0.90));
    }
  }

  const bridge = surface.bridge;
  if (bridge) {
    const y = (bridge.start + bridge.end) / 2;
    const rise = bridge.end - bridge.start;
    const grade = Math.atan2(rise, bridge.length);
    const length = Math.hypot(bridge.length, rise);
    const deck = new THREE.BoxGeometry(bridge.width, 0.36, length).rotateX(-grade);
    concrete.push(transform(deck, bridge, 0, bridge.length / 2, y - 0.18));
    for (const side of [-bridge.width / 2 + 0.23, bridge.width / 2 - 0.23]) {
      const wall = new THREE.BoxGeometry(0.46, 0.49, length).rotateX(-grade);
      concrete.push(transform(wall, bridge, side, bridge.length / 2, y + 0.25));
      const rail = new THREE.BoxGeometry(0.065, 0.055, length).rotateX(-grade);
      railings.push(transform(rail, bridge, side, bridge.length / 2, y + 0.91));
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        railings.push(transform(new THREE.CylinderGeometry(0.022, 0.022, 0.45, 7),
          bridge, side, t * bridge.length, THREE.MathUtils.lerp(bridge.start, bridge.end, t) + 0.69));
      }
    }
  }

  if (layout?.telegraph) {
    const road = layout.telegraph;
    for (let i = 1; i < road.length; i++) {
      const curb = alignedRun([road[i - 1], road[i]], 0.21);
      const count = Math.max(1, Math.ceil(curb.length / 4));
      const curbLength = curb.length / count;
      for (const side of [-3.68, 3.68]) {
        for (let segment = 0; segment < count; segment++) {
          const distance = (segment + 0.5) * curbLength;
          const x = curb.x + curb.dx * distance + curb.dz * side;
          const z = curb.z + curb.dz * distance - curb.dx * side;
          if (z < 296 || Math.abs(z - 387.4) < 3.3) continue;
          const a = surface.terrainAt(x - curb.dx * curbLength / 2, z - curb.dz * curbLength / 2);
          const b = surface.terrainAt(x + curb.dx * curbLength / 2, z + curb.dz * curbLength / 2);
          const grade = Math.atan2(b - a, curbLength);
          const box = new THREE.BoxGeometry(curb.width, 0.16, Math.hypot(b - a, curbLength) + 0.012);
          concrete.push(transform(box.rotateX(-grade), curb, side, distance, (a + b) / 2 + 0.031));
        }
      }
    }
  }

  for (const [geometries, material] of [[concrete, art.masonry.granite], [railings, metal]]) {
    if (!geometries.length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    for (const geometry of geometries) geometry.dispose();
  }
}
