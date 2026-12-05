import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clearMlkLanding } from './mlk-approach.js';
import { assetUrl } from './campus-materials.js';
import { boundaryLine, makeBoundaryCollision } from './street-collision.js';

async function loadElevation(jsonFile, binFile) {
  try {
    const [layout, elevation] = await Promise.all([jsonFile, binFile].map(async (file) => {
      const response = await fetch(assetUrl(file));
      if (!response.ok) throw new Error(file + ' returned ' + response.status);
      return file.endsWith('.json') ? response.json() : response.arrayBuffer();
    }));
    if (elevation.byteLength !== 2 * layout.grid[0] * layout.grid[1]) throw new Error('Invalid elevation grid in ' + jsonFile);
    const Sample = layout.encoding === 'u16cm' ? Uint16Array : Int16Array;
    return { ...layout, elevation: new Sample(elevation) };
  } catch (error) {
    console.warn('Detailed terrain unavailable:', jsonFile, error);
    return null;
  }
}

export async function loadSproul() {
  const layout = await loadElevation('sproul.json', 'sproul-elevation.bin');
  if (!layout) return null;
  const axis = alignedRun(layout.upperAxis, 14.1);
  const planes = layout.planes.map(([x, z]) => {
    const offset = (x - axis.x) * axis.dz - (z - axis.z) * axis.dx;
    // Keep both mapped rows and open the inner pedestrian avenue between them.
    const clearance = Math.max(0, axis.width / 2 - Math.abs(offset));
    const adjustment = Math.min(clearance, 2.45) * (offset < 0 ? -1 : 1);
    return clearMlkLanding(x + adjustment * axis.dz, z - adjustment * axis.dx);
  });
  return { ...layout, planes };
}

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

function makeSwitchback(path, surveyed) {
  if (!path || path.length < 2) return [];
  const width = 1.86;
  const flatLength = 2.22;
  const segments = path.slice(1).map((point, i) => alignedRun([path[i], point], width));
  const slopeLength = segments.reduce((total, run) => total + (run.length > flatLength ? run.length : 0), 0);
  const first = surveyed(...path[0]) + 0.024;
  const last = surveyed(...path.at(-1)) + 0.024;
  const slope = (last - first) / Math.max(1, slopeLength);
  let elevation = first;
  for (const run of segments) {
    run.start = elevation;
    if (run.length > flatLength) elevation += slope * run.length;
    run.end = elevation;
  }
  return segments;
}

export function makeSproulSurface(layout, baseHeight, datum, campus = null) {
  const outside = elevationSampler(campus, baseHeight, datum, 8);
  const surveyed = elevationSampler(layout, outside, datum, 21);
  const flights = [...(layout?.stairs ?? []), ...(campus?.stairs ?? [])];
  const stairs = flights.flatMap(({ id, path, width, direction, steps, rail }) => {
    const run = alignedRun(path, width);
    if (run.length < 0.5) return [];
    const start = surveyed(run.x, run.z);
    const end = surveyed(run.endX, run.endZ);
    const measuredRise = end - start;
    if (Math.abs(measuredRise) < 0.13 && !steps) return [];
    const sign = direction === 'down' ? -1 : direction === 'up' ? 1 : Math.sign(measuredRise) || 1;
    const rise = Math.abs(measuredRise) > 0.13 ? measuredRise : sign * steps * 0.13;
    const count = steps || THREE.MathUtils.clamp(Math.round(Math.abs(rise) / 0.155), 2, 90);
    return [{ ...run, id, start, end: start + rise, count, rail }];
  });
  const ramp = makeSwitchback(layout?.mlkRamp, surveyed);
  const rampX = ramp.flatMap(({ x, endX }) => [x, endX]);
  const rampZ = ramp.flatMap(({ z, endZ }) => [z, endZ]);
  const rampBounds = [Math.min(...rampX) - 2.4, Math.max(...rampX) + 2.4,
    Math.min(...rampZ) - 2.4, Math.max(...rampZ) + 2.4];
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
  function rampAt(x, z, pad = 0, ignore = null) {
    if (x < rampBounds[0] || x > rampBounds[1] || z < rampBounds[2] || z > rampBounds[3]) return null;
    let nearest = Infinity;
    let elevation = null;
    for (const run of ramp) {
      if (run === ignore) continue;
      const ex = x - run.x;
      const ez = z - run.z;
      const t = THREE.MathUtils.clamp((ex * run.dx + ez * run.dz) / run.length, 0, 1);
      const dx = ex - run.dx * run.length * t;
      const dz = ez - run.dz * run.length * t;
      const distance = dx * dx + dz * dz;
      if (distance > (run.width / 2 + pad) ** 2 || distance >= nearest) continue;
      nearest = distance;
      elevation = THREE.MathUtils.lerp(run.start, run.end, t);
    }
    return elevation;
  }

  function terrainAt(x, z) {
    let height = surveyed(x, z);
    const pathway = rampAt(x, z);
    if (pathway !== null) height = Math.min(height, pathway - 0.085);
    for (const stair of nearby(x, z)) {
      const t = within(stair, x, z);
      if (t >= 0) height = Math.min(height, stepHeight(stair, t) - 0.12);
    }
    return height;
  }

  function heightAt(x, z) {
    const pathway = rampAt(x, z);
    if (pathway !== null) return pathway;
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

  const onStairs = (x, z) => rampAt(x, z) === null && nearby(x, z).some(stair => within(stair, x, z) >= 0);
  return { terrainAt, heightAt, stairs, bridge, stepHeight, ramp, rampAt, onStairs };
}

export function makeGround(world, heightAt, detail, campus) {
  const [west, north, east, south] = world.bounds;
  const [cols, rows] = world.grid;
  const dx = (east - west) / cols;
  const dz = (south - north) / rows;
  const positions = [];
  const uv = [];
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
      [-1140, -170, -640, 540], // Downtown and Shattuck
      [-375, 318, 313, 755], // Southside and Telegraph
      [270, -715, 770, -455], // Northside approaches
      [700, -365, 1110, 350], // Strawberry Canyon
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
      uv.push((x - west) / (east - west), 1 - (z - north) / (south - north));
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
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function addSproulStructures(group, surface, art) {
  const concrete = [];
  const railings = [];
  const borders = [];
  const metal = new THREE.MeshStandardMaterial({ color: 0x3e403d, metalness: 0.63, roughness: 0.51 });

  function transform(box, run, side, along, y) {
    return box.rotateY(run.yaw).translate(
      run.x + run.dx * along + run.dz * side,
      y,
      run.z + run.dz * along - run.dx * side,
    );
  }

  const addBorder = (run, side, from, to, halfWidth) => {
    const x = run.x + run.dz * side;
    const z = run.z - run.dx * side;
    const segment = boundaryLine(x + run.dx * from, z + run.dz * from,
      x + run.dx * to, z + run.dz * to, halfWidth);
    if (segment) borders.push(segment);
  };

  for (const stair of surface.stairs) {
    const tread = stair.length / stair.count;
    const shoulder = stair.width / 2 + 0.12;
    const sideGrade = [-shoulder, shoulder].flatMap((side) => [0, stair.length / 2, stair.length]
      .map((along) => surface.terrainAt(stair.x + stair.dx * along + stair.dz * side,
        stair.z + stair.dz * along - stair.dx * side)));
    const base = Math.min(stair.start, stair.end, ...sideGrade) - 0.36;
    for (let i = 0; i < stair.count; i++) {
      const top = surface.stepHeight(stair, (i + 0.5) / stair.count);
      const height = top - base;
      const along = (i + 0.5) * tread;
      const sections = stair.id?.startsWith('26379541') ? Math.ceil(stair.width / 0.28) : 1;
      const slice = stair.width / sections;
      let start = -stair.width / 2;
      for (let j = 0; j <= sections; j++) {
        const side = -stair.width / 2 + j * slice;
        const center = side + slice / 2;
        const x = stair.x + stair.dx * along + stair.dz * center;
        const z = stair.z + stair.dz * along - stair.dx * center;
        if (j < sections && surface.rampAt(x, z, 0.10) === null) continue;
        if (side > start + 0.0001) {
          const treadMesh = new THREE.BoxGeometry(side - start, height, tread + 0.002);
          concrete.push(transform(treadMesh, stair, (side + start) / 2, along, base + height / 2));
        }
        start = side + slice;
      }
    }
    if (!stair.rail) continue;
    const rails = [-stair.width / 2 + 0.13, stair.width / 2 - 0.13];
    if (stair.width > 12) rails.push(-stair.width * 0.18, stair.width * 0.18);
    for (const side of rails) {
      const spans = Math.ceil(stair.length / 1.6);
      const step = stair.length / spans;
      const baseHeight = (t) => THREE.MathUtils.lerp(stair.start, stair.end, t);
      const overRamp = (t) => {
        const x = stair.x + stair.dx * stair.length * t + stair.dz * side;
        const z = stair.z + stair.dz * stair.length * t - stair.dx * side;
        return surface.rampAt(x, z, 0.08) !== null;
      };
      for (let i = 0; i <= spans; i++) {
        const t = i / spans;
        if (overRamp(t)) continue;
        const bottom = surface.stepHeight(stair, t) - 0.05;
        const top = baseHeight(t) + 0.9;
        const post = new THREE.CylinderGeometry(0.024, 0.024, top - bottom, 7);
        railings.push(transform(post, stair, side, t * stair.length, (top + bottom) / 2));
      }
      const slope = Math.atan2(stair.end - stair.start, stair.length);
      for (let i = 0; i < spans; i++) {
        const t = (i + 0.5) / spans;
        if (overRamp(i / spans) || overRamp(t) || overRamp((i + 1) / spans)) continue;
        const length = Math.hypot(step, (stair.end - stair.start) / spans);
        const rail = new THREE.BoxGeometry(0.048, 0.048, length + 0.018).rotateX(-slope);
        railings.push(transform(rail, stair, side, t * stair.length, baseHeight(t) + 0.90));
        addBorder(stair, side, i * step, (i + 1) * step, 0.026);
      }
    }
  }

  for (const run of surface.ramp) {
    const grade = Math.atan2(run.end - run.start, run.length);
    const length = Math.hypot(run.length, run.end - run.start);
    const y = (run.end + run.start) / 2;
    const deck = new THREE.BoxGeometry(run.width, 0.22, length + 0.07).rotateX(-grade);
    concrete.push(transform(deck, run, 0, run.length / 2, y - 0.11));

    for (const side of [-run.width / 2 + 0.06, run.width / 2 - 0.06]) {
      const curb = new THREE.BoxGeometry(0.12, 0.12, length + 0.05).rotateX(-grade);
      concrete.push(transform(curb, run, side, run.length / 2, y + 0.047));

      if (run.length <= 2.22) continue;
      const posts = Math.ceil(run.length / 1.1);
      const stride = run.length / posts;
      const openTurn = (along) => {
        const edgeX = run.x + run.dx * along + run.dz * side;
        const edgeZ = run.z + run.dz * along - run.dx * side;
        return surface.rampAt(edgeX, edgeZ, -0.24, run) !== null;
      };
      const elevation = (along) => THREE.MathUtils.lerp(run.start, run.end, along / run.length);
      for (let i = 0; i < posts; i++) {
        const from = i * stride;
        const to = (i + 1) * stride;
        const center = (from + to) / 2;
        if (openTurn(from) || openTurn(center) || openTurn(to)) continue;
        const rail = new THREE.BoxGeometry(0.044, 0.048, length / posts + 0.006).rotateX(-grade);
        railings.push(transform(rail, run, side, center, elevation(center) + 0.9));
        const post = new THREE.CylinderGeometry(0.021, 0.021, 0.92, 7);
        railings.push(transform(post, run, side, from, elevation(from) + 0.44));
        addBorder(run, side, from, to, 0.024);
      }
    }
    if (run.length > 2.22) continue;
    // Give turning landings enough clear deck for the adjoining ramp runs.
    concrete.push(transform(new THREE.BoxGeometry(run.width, 0.22, run.length + run.width * 0.65),
      run, 0, run.length / 2, y - 0.112));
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
      addBorder(bridge, side, 0, bridge.length, 0.23);
      const rail = new THREE.BoxGeometry(0.065, 0.055, length).rotateX(-grade);
      railings.push(transform(rail, bridge, side, bridge.length / 2, y + 0.91));
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        railings.push(transform(new THREE.CylinderGeometry(0.022, 0.022, 0.45, 7),
          bridge, side, t * bridge.length, THREE.MathUtils.lerp(bridge.start, bridge.end, t) + 0.69));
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
  return makeBoundaryCollision(borders);
}
