import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boundaryLine, makeBoundaryCollision } from './street-collision.js';

// Surveyed east door. Local x runs along the arcade and local z points into Upper Sproul.
export const mlkEastDoor = { x: -156.25, z: 244.56, facing: 1.7253, level: 1 };
const cos = Math.cos(mlkEastDoor.facing);
const sin = Math.sin(mlkEastDoor.facing);
const left = -21.94, right = 36.35;
const deckFront = 3.25, rampFront = 4.96, stairEnd = 5.50;
const stairHalf = 1.48, rampTop = 3.24, rampToe = 14.0, steps = 6;

function world(u, v) {
  return [mlkEastDoor.x + cos * u + sin * v, mlkEastDoor.z - sin * u + cos * v];
}

export function clearMlkLanding(x, z) {
  const dx = x - mlkEastDoor.x, dz = z - mlkEastDoor.z;
  const u = dx * cos - dz * sin, v = dx * sin + dz * cos;
  // Keep the tree row in its plaza-side planting strip, beyond the ramp and guard.
  if (u >= left && u <= right && v >= 1.6 && v < 6.12) return world(u, 6.12);
  return [x, z];
}

export function buildMlkApproach(parent, ground, art) {
  const scene = new THREE.Group();
  scene.name = 'Upper Sproul east entrance approach';
  const terrain = (u, v) => ground(...world(u, v));
  const lowStair = terrain(0, stairEnd) + 0.065;
  const lowRamp = terrain(rampToe, (deckFront + rampFront) / 2) + 0.065;
  const floor = lowStair + 0.86;
  scene.position.set(mlkEastDoor.x, floor, mlkEastDoor.z);
  scene.rotation.y = mlkEastDoor.facing;
  parent.add(scene);
  const finish = (color, roughness, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const concrete = art.masonry?.arcade_concrete ?? finish(0xb8b6ad, 0.86);
  const lip = finish(0x878885, 0.71);
  const steel = finish(0xb2b4af, 0.32, 0.58);
  const pickets = finish(0xbdb6a4, 0.52, 0.32);
  const batches = new Map();
  const borders = [];
  const geometryFor = (material, geom) => {
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(geom);
  };
  function slab(x0, x1, v0, v1, y0, y1, material = concrete) {
    geometryFor(material, new THREE.BoxGeometry(x1 - x0, y1 - y0, v1 - v0)
      .translate((x0 + x1) / 2, (y0 + y1) / 2 - floor, (v0 + v1) / 2));
  }
  function rod(ax, av, ay, bx, bv, by, r, material) {
    const dir = new THREE.Vector3(bx - ax, by - ay, bv - av);
    const geom = new THREE.CylinderGeometry(r, r, dir.length(), 8, 1);
    geom.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    geometryFor(material, geom.translate((ax + bx) / 2, (ay + by) / 2 - floor, (av + bv) / 2));
  }
  function barrier(u, v, x, z, radius = 0.045) {
    borders.push(boundaryLine(...world(u, v), ...world(x, z), radius));
  }
  function rail(ax, av, ay, bx, bv, by, balustrade = false) {
    const length = Math.hypot(bx - ax, bv - av);
    const material = balustrade ? pickets : steel;
    const height = balustrade ? 1.04 : 0.90;
    rod(ax, av, ay + height, bx, bv, by + height, 0.030, material);
    rod(ax, av, ay + (balustrade ? 0.14 : 0.64), bx, bv, by + (balustrade ? 0.14 : 0.64), 0.021, material);
    const count = Math.ceil(length / (balustrade ? 0.18 : 1.5));
    for (let i = 0; i <= count; i++) {
      const t = i / count, u = ax + (bx - ax) * t, v = av + (bv - av) * t, y = ay + (by - ay) * t;
      rod(u, v, y + (balustrade && i % 6 ? 0.14 : 0), u, v, y + height, balustrade ? 0.012 : 0.025, material);
    }
    barrier(ax, av, bx, bv);
  }

  const stairY = (index) => floor - (floor - lowStair) * index / steps;
  const run = (stairEnd - deckFront) / steps;
  const base = Math.min(lowRamp, lowStair, terrain(left, 2), terrain(right, 2)) - 0.38;
  slab(left, right, 0, deckFront, base, floor);
  for (let i = 0; i < steps; i++) {
    const v = deckFront + i * run;
    const y = stairY(i + 1);
    slab(-stairHalf, stairHalf, v, v + run, base, y);
    slab(-stairHalf, stairHalf, v + run - 0.055, v + run - 0.012, y, y + 0.006, lip);
  }
  slab(stairHalf, rampTop, deckFront, rampFront, base, floor);
  // Extrude a single wedge. The contact sampler below uses these same endpoints.
  const wedge = new THREE.Shape();
  wedge.moveTo(rampTop, base - floor);
  wedge.lineTo(rampToe, base - floor);
  wedge.lineTo(rampToe, lowRamp - floor);
  wedge.lineTo(rampTop, 0);
  wedge.closePath();
  const ramp = new THREE.ExtrudeGeometry(wedge, { depth: rampFront - deckFront, bevelEnabled: false });
  geometryFor(concrete, ramp.translate(0, 0, deckFront));

  rail(left, deckFront, floor, -stairHalf, deckFront, floor, true);
  rail(rampTop, deckFront, floor, right, deckFront, floor, true);
  rail(stairHalf, rampFront, floor, rampTop, rampFront, floor);
  rail(rampTop, rampFront, floor, rampToe, rampFront, lowRamp);
  rail(rampTop, deckFront + 0.14, floor, rampToe, deckFront + 0.14, lowRamp);
  rail(-stairHalf, deckFront, floor, -stairHalf, stairEnd, lowStair);
  rail(stairHalf, deckFront, floor, stairHalf, stairEnd, lowStair);
  barrier(left, 0, left, deckFront);
  barrier(right, 0, right, deckFront);
  barrier(left, 1.62, right, 1.62, 0.045);
  for (let i = -4; i < 6; i++) {
    const u = i * 5.72 + 2.86;
    barrier(u - 0.24, 2.90, u + 0.24, 2.90, 0.26);
  }

  // Hairpin bicycle stands flank the foot of the ramp, leaving the door axis clear.
  for (const u of [6.7, 7.57, 8.44, 9.31]) {
    const v = 6.67, y = terrain(u, v) + 0.025, span = 0.56, radius = 0.13;
    const points = [[v - span, y]];
    for (let j = 0; j <= 6; j++) {
      const a = Math.PI - j * Math.PI / 12;
      points.push([v - span + radius + radius * Math.cos(a), y + 0.73 + radius * Math.sin(a)]);
    }
    for (let j = 0; j <= 6; j++) {
      const a = Math.PI / 2 - j * Math.PI / 12;
      points.push([v + span - radius + radius * Math.cos(a), y + 0.73 + radius * Math.sin(a)]);
    }
    points.push([v + span, y]);
    for (let i = 1; i < points.length; i++) rod(u, ...points[i - 1], u, ...points[i], 0.026, steel);
    barrier(u, v - span, u, v + span, 0.035);
  }
  for (const [material, geometries] of batches) {
    // Extruded wedges are non-indexed. Normalize the boxes and tubes before batching.
    const parts = geometries.map((g) => g.index ? g.toNonIndexed() : g);
    const mesh = new THREE.Mesh(mergeGeometries(parts), material);
    mesh.receiveShadow = mesh.castShadow = true;
    scene.add(mesh);
    for (const part of new Set([...geometries, ...parts])) part.dispose();
  }

  // Square pavers at the doors use the project's photographic paving and follow the lidar surface.
  const paving = finish(0xafada6, 0.89);
  paving.map = art.indoor?.tile ?? null;
  paving.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 eastPaverUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\neastPaverUv = uv;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 eastPaverUv;')
      .replace('#include <map_fragment>', `
      #include <map_fragment>
      vec2 p = eastPaverUv * 6.0;
      vec2 d = min(fract(p), 1.0 - fract(p));
      vec2 joint = smoothstep(vec2(0.004), vec2(0.013) + fwidth(p), d);
      float grain = dot(diffuseColor.rgb, vec3(0.2126,0.7152,0.0722));
      diffuseColor.rgb = mix(vec3(0.175,0.173,0.169), vec3(0.32,0.32,0.31) * (0.67 + 1.65 * grain), min(joint.x,joint.y));
    `);
  };
  const apronLift = (u, v) => 0.014 + 0.053 * THREE.MathUtils.smoothstep(
    Math.min(u + 7.6, 17 - u, 8.08 - v), 0, 0.6);
  const positions = [], uv = [], indices = [];
  const columns = 48, rows = 9;
  for (let row = 0; row <= rows; row++) {
    const v = deckFront + (8.08 - deckFront) * row / rows;
    for (let col = 0; col <= columns; col++) {
      const u = -7.6 + 24.6 * col / columns;
      positions.push(u, terrain(u, v) - floor + apronLift(u, v), v);
      uv.push(u / 3.2, v / 3.2);
      if (!row || !col) continue;
      const d = row * (columns + 1) + col;
      indices.push(d - columns - 2, d - 1, d, d - columns - 2, d, d - columns - 1);
    }
  }
  const tiles = new THREE.BufferGeometry();
  tiles.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  tiles.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  tiles.setIndex(indices);
  tiles.computeVertexNormals();
  const apron = new THREE.Mesh(tiles, paving);
  apron.receiveShadow = true;
  scene.add(apron);

  const physicallyBlocked = makeBoundaryCollision(borders);
  return {
    floor, blocked: physicallyBlocked,
    heightAt(x, z) {
      if (Math.abs(x - mlkEastDoor.x) > 19 || Math.abs(z - mlkEastDoor.z) > 38) return null;
      const dx = x - mlkEastDoor.x, dz = z - mlkEastDoor.z;
      const u = dx * cos - dz * sin, v = dx * sin + dz * cos;
      if (u >= left && u <= right && v >= 0 && v <= deckFront) return floor;
      if (v > deckFront && v <= stairEnd && Math.abs(u) <= stairHalf)
        return stairY(Math.min(steps, Math.floor((v - deckFront) / run) + 1));
      if (v > deckFront && v <= rampFront && u >= stairHalf && u <= rampToe)
        return THREE.MathUtils.lerp(floor, lowRamp, THREE.MathUtils.clamp((u - rampTop) / (rampToe - rampTop), 0, 1));
      if (u >= -7.6 && u <= 17 && v >= deckFront && v <= 8.08) return ground(x, z) + apronLift(u, v);
      return null;
    },
  };
}
