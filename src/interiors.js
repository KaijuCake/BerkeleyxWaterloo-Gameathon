import * as THREE from 'three';
import { makeTrees } from './campus-trees.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { batchParts } from './campus-scene.js';
import { INTERIOR_PLANS } from './interior-plans.js';

const finish = {
  union: [0xd7d2c9, 0xc0b8aa, 0x404956],
  library: [0xe3d5b9, 0xc0a789, 0x563a2a],
  hall: [0xd4c7b4, 0xc4aa88, 0x454953],
  theater: [0x736760, 0x564136, 0x40313a],
  campus: [0xd9d4c7, 0xb8aca0, 0x5c5348],
};
const sizes = {
  whiteboard: [1.84, 0.53], clubchair: [0.92, 0.84], musicstand: [0.5, 0.38], speaker: [0.42, 0.42],
  roundtop: [1.18, 1.18], plyseat: [0.45, 0.46], timberseat: [3.85, 0.72], brochures: [0.52, 0.44],
  table: [1.93, 0.94], shelf: [1.85, 0.4], counter: [2.97, 0.9],
  chair: [0.45, 0.45], column: [0.86, 0.86], audseat: [0.51, 0.55],
  couch: [2.32, 0.86], coffee: [1.18, 0.60], display: [1.78, 0.64],
  lectern: [0.7, 0.57], case: [1.61, 0.45], bench: [1.82, 0.52],
  retail: [1.89, 0.91], lamp: [0.38, 0.22], terminal: [0.46, 0.39],
};
const box = new THREE.BoxGeometry(1, 1, 1);
const footprint = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
let contactMaterial;

function contactShadowMaterial() {
  if (!contactMaterial) {
    const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
    const context = canvas.getContext('2d');
    const falloff = context.createRadialGradient(32, 32, 0, 32, 32, 31);
    falloff.addColorStop(0, 'rgba(31,22,15,0.46)');
    falloff.addColorStop(0.63, 'rgba(31,22,15,0.28)');
    falloff.addColorStop(1, 'rgba(31,22,15,0)');
    context.fillStyle = falloff;
    context.fillRect(0, 0, 64, 64);
    contactMaterial = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false, toneMapped: false,
    });
  }
  return contactMaterial;
}
const directions = [
  [0, 0], [-0.2, 0], [0.2, 0], [0, -0.2], [0, 0.2],
];

function label(text, background = '#203041') {
  const canvas = Object.assign(document.createElement('canvas'), { width: 768, height: 112 });
  const context = canvas.getContext('2d');
  context.fillStyle = background;
  context.fillRect(0, 0, 768, 112);
  context.fillStyle = '#f5eee2';
  context.font = '600 47px system-ui';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, 384, 56, 716);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(Math.max(1.1, Math.min(4.2, text.length * 0.095)), 0.38),
    new THREE.MeshBasicMaterial({ map: texture }));
}

function solid(color, roughness = 0.9, map = null) {
  return new THREE.MeshStandardMaterial({ color, roughness, map });
}

function block(parent, material, width, height, depth, x, y, z) {
  const mesh = new THREE.Mesh(box, material);
  mesh.receiveShadow = !material.transparent;
  mesh.castShadow = Boolean(parent.userData.atrium) && !material.transparent;
  mesh.scale.set(width, height, depth);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function fixture(parent, text, x, y, z, rotation = 0) {
  const sign = label(text);
  sign.position.set(x, y, z);
  sign.rotation.y = rotation;
  parent.add(sign);
}

function floorLinks(plan, index, spec) {
  const links = [];
  for (const [target, side] of [[index - 1, 1], [index + 1, -1]]) {
    if (!plan.levels[target]) continue;
    const elevator = plan.name === 'Campanile' && Math.min(index, target) === 0;
    const climb = Math.sign(target - index);
    const lower = plan.levels[Math.min(index, target)];
    if (spec.atrium && climb < 0) continue;
    const x = spec.atrium ? spec.width / 2 - 2.0 : side * (spec.width / 2 - 1.76);
    const start = spec.atrium ? -14.4 : 1.5;
    const end = start - Math.min(spec.depth * 0.44, lower.flight ? 8.6 : 7.1);
    links.push({ target, x, z: elevator ? -1.7 : end - 0.6, start, end, width: 2.55,
      rise: climb * (lower.rise ?? 3.2), count: lower.flight ?? 20, stair: !elevator,
      label: (elevator ? 'Elevator to ' : 'Continue to ') + plan.levels[target].label });
  }
  if (spec.atrium) links.push({
    target: 0, x: -12.0, upperX: -8.7, start: spec.atrium.start, end: 2.4, z: 6.0,
    width: 2.65, rise: -3.2, count: 20, stair: true, atrium: true,
    label: 'Continue to Floor 1 · Lower Sproul',
  });
  if (plan.id === 'w24025428' && index === 1) links.push({
    x: -spec.width / 2 + 2.0, z: spec.depth / 2 - 6.5, building: 'w417682513', target: 1,
    label: 'Skybridge to Eshleman Hall',
  });
  if (plan.id === 'w417682513' && index === 1) links.push({
    x: spec.width / 2 - 2.0, z: spec.depth / 2 - 6.1, building: 'w24025428', target: 1,
    label: 'Skybridge to MLK Student Union',
  });
  return links;
}

function surfaceGeometry(width, depth, holes, elevation) {
  const ring = (x0, z0, x1, z1) => [
    new THREE.Vector2(x0, -z0), new THREE.Vector2(x1, -z0),
    new THREE.Vector2(x1, -z1), new THREE.Vector2(x0, -z1),
  ];
  const shape = new THREE.Shape(ring(-width / 2, -depth / 2, width / 2, depth / 2));
  for (const { x, width: w, start, end, padding = 1.1 } of holes) {
    shape.holes.push(new THREE.Path(ring(x - w / 2, end - padding, x + w / 2, start)));
  }
  const geometry = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < position.count; i++) {
    position.setY(i, elevation(position.getZ(i)));
    uv.setXY(i, position.getX(i) / 3.5, -position.getZ(i) / 3.5);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function atriumRail(group, glass, metal, oak, ax, az, bx, bz, y = 0) {
  const distance = Math.hypot(bx - ax, bz - az);
  const steps = Math.ceil(distance / 1.52);
  const x = (ax + bx) / 2;
  const z = (az + bz) / 2;
  const rotation = -Math.atan2(bz - az, bx - ax);
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    block(group, glass, distance / steps - 0.016, 0.98, 0.025, ax + (bx - ax) * t,
      y + 0.54, az + (bz - az) * t).rotation.y = rotation;
  }
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, distance, 12), oak);
  cap.position.set(x, y + 1.065, z);
  cap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(bx - ax, 0, bz - az).normalize());
  group.add(cap);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    block(group, metal, 0.048, 1.05, 0.048, ax + (bx - ax) * t, y + 0.525, az + (bz - az) * t);
  }
}

function archCeiling(group, width, height, start, end, material) {
  const coords = [];
  const indices = [];
  for (let i = 0; i <= 28; i++) {
    const t = i / 28;
    const x = (t - 0.5) * width;
    const y = height - 1.54 * (1 - Math.sin(t * Math.PI));
    coords.push(x, y, start, x, y, end);
    if (i) {
      const p = i * 2;
      indices.push(p - 2, p, p - 1, p - 1, p, p + 1);
    }
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  material.side = THREE.DoubleSide;
  group.add(new THREE.Mesh(mesh, material));
}

function roomGroup(plan, level, templates, art) {
  const spec = plan.levels[level];
  const { width, depth, ceiling, auditorium, atrium } = spec;
  const unionMain = plan.name === 'MLK Student Union';
  const wheeler = plan.name === 'Wheeler Hall';
  const pauley = unionMain && level === 2;
  const [walls, ground, molding] = finish[spec.finish];
  const group = new THREE.Group();
  group.userData.atrium = Boolean(atrium);
  const wood = ['library', 'hall', 'theater'].includes(spec.finish);
  const polishedConcrete = unionMain && !pauley;
  const floorMaterial = solid(polishedConcrete ? 0x898680 : wheeler ? 0x554f4a : ground,
    polishedConcrete ? 0.32 : wheeler ? 0.97 : wood ? 0.72 : 0.95,
    polishedConcrete || wheeler ? null : wood ? art.indoor.wood : art.indoor.tile);
  if (polishedConcrete) {
    // Low-contrast aggregate and cloudy mineral variation, sampled in meters.
    let seed = 1087;
    const noise = () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
    const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
    const ctx = canvas.getContext('2d');
    const pixels = ctx.createImageData(256, 256);
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const index = 4 * (y * 256 + x);
        const fleck = noise();
        const shade = 211 + 7 * Math.sin((x + y) * Math.PI / 128) + 4 * Math.cos(y * Math.PI / 32)
          + (fleck - 0.5) * 21 - (fleck > 0.974 ? 30 : 0);
        pixels.data.set([shade + 2, shade + 1, shade, 255], index);
      }
    }
    ctx.putImageData(pixels, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    floorMaterial.map = texture;
  }
  floorMaterial.normalMap = wheeler ? null : wood ? art.indoor.woodNormal : art.indoor.tileNormal;
  floorMaterial.normalScale.setScalar(polishedConcrete ? 0.069 : 0.29);
  floorMaterial.roughnessMap = wood && !wheeler ? art.indoor.woodRoughness : null;
  floorMaterial.side = THREE.DoubleSide;
  const wall = solid(walls, 0.91);
  const trim = solid(molding);
  const concrete = solid(0x9d998d, 0.94);
  const aluminum = solid(0x606568, 0.44);
  const rail = solid(0x353a3a, 0.54);
  const lit = new THREE.MeshStandardMaterial({ color: 0xfff2cf, emissive: 0xffe7b5, emissiveIntensity: 1.1 });
  const lining = solid(spec.finish === 'theater' ? 0x685547 : spec.finish === 'library' ? 0x825c3d : 0xc2b7a4, 0.81);
  const ceilingTrim = solid(spec.finish === 'theater' ? 0x48362e : 0xc2b5a3, 0.82);
  const millwork = solid(spec.finish === 'union' ? 0x906947 : 0x80593b, 0.74);
  const rugBorder = solid(0x453c37, 0.98);
  const rugField = solid(spec.finish === 'union' ? 0x57676a : 0x736a57, 0.98);
  const links = floorLinks(plan, level, spec);
  const stairs = links.filter((link) => link.stair);
  const glassRail = new THREE.MeshPhysicalMaterial({
    color: 0x287f75, transparent: true, opacity: 0.22, depthWrite: false,
    roughness: 0.32, clearcoat: 0.56, side: THREE.DoubleSide,
  });
  const daylight = new THREE.MeshPhysicalMaterial({
    color: 0xaac8c9, transparent: true, opacity: 0.34, depthWrite: false,
    roughness: 0.27, clearcoat: 0.55, side: THREE.DoubleSide,
    emissive: 0x728d9e, emissiveIntensity: 0.11,
  });
  const slope = (z) => auditorium ? 1.4 * (z + depth / 2) / depth : 0;
  const deckOpenings = stairs.filter((stair) => stair.rise < 0 && !stair.atrium);
  if (atrium) deckOpenings.push(atrium);
  const floor = new THREE.Mesh(surfaceGeometry(width, depth, deckOpenings, slope), floorMaterial);
  const roof = new THREE.Mesh(surfaceGeometry(width, depth, stairs.filter((stair) => stair.rise > 0), () => ceiling),
    solid(spec.finish === 'theater' ? 0x5e534f : 0xddd6c6));
  roof.material.side = THREE.BackSide;
  floor.receiveShadow = true;
  group.add(floor, roof);
  if (wheeler) {
    const entranceDepth = depth / 2 - 9;
    const center = 9 + entranceDepth / 2;
    const vestibule = new THREE.Mesh(surfaceGeometry(width - 0.2, entranceDepth, [],
      (z) => slope(z + center) + 0.012), solid(0xa29a87, 0.75, art.indoor.tile));
    vestibule.position.z = center;
    group.add(vestibule);
  }
  if (plan.name === 'Doe Library' && level === 1) {
    archCeiling(group, width - 0.20, ceiling - 0.035, -depth / 2 + 0.14, -4.09, solid(0xe6dac5));
  }
  const colliders = [];
  const wallDetails = !auditorium && plan.name !== 'Campanile';
  const paneled = ['library', 'hall'].includes(spec.finish);
  const wallLining = wallDetails ? paneled ? 1.03 : 0.88 : 0;
  const partitionScreens = [];
  const putWall = (axis, fixed, min, max) => {
    const length = max - min;
    if (length <= 0.08) return;
    const cross = axis === 'z';
    const center = (min + max) / 2;
    const x = cross ? center : fixed;
    const z = cross ? fixed : center;
    const wx = cross ? length : 0.22;
    const wz = cross ? 0.22 : length;
    const exteriorGlass = (atrium && cross && [-11, 13].includes(fixed)) || unionMain && (level < 2 && !cross && fixed === -width / 2 ||
      pauley && cross && fixed === -depth / 2);
    if (plan.name === 'Campanile' && level === 3 && !cross) {
      const stone = solid(0xc6bcaa);
      const grille = solid(0x41494a);
      block(group, stone, 0.31, 0.85, length, x, 0.425, z);
      block(group, stone, 0.44, 0.13, length, x, 0.90, z);
      const barCount = Math.ceil(length / 0.24);
      for (let i = 0; i <= barCount; i++) {
        block(group, grille, 0.027, 2.62, 0.027, x, 2.25, min + i * length / barCount);
      }
      for (const y of [1.49, 2.39, 3.54]) block(group, grille, 0.043, 0.032, length, x, y, z);
      for (const u of [min, z, max]) block(group, stone, 0.66, ceiling, 0.55, x, ceiling / 2, u);
      block(group, stone, 0.43, ceiling - 3.54, length, x, (ceiling + 3.54) / 2, z);
      colliders.push([x, z, wx / 2, wz / 2]);
      return;
    }
    if (exteriorGlass) {
      const ribbon = atrium && cross;
      const sill = ribbon ? 0.82 : atrium ? -3.3 : 0.15;
      if (ribbon) {
        block(group, wall, length, 0.82, 0.23, x, 0.41, z);
        block(group, aluminum, length, 0.072, 0.26, x, 0.855, z);
      }
      const spacing = length / Math.ceil(length / 2.45);
      const glassHeight = ceiling - sill - 0.21;
      block(group, daylight, cross ? length : 0.05, glassHeight, cross ? 0.05 : length, x, sill + glassHeight / 2, z);
      for (let u = min; u < max + 0.01; u += spacing) {
        block(group, aluminum, 0.084, glassHeight, 0.084, cross ? u : x, sill + glassHeight / 2, cross ? z : u);
      }
      for (let height = atrium ? -1.55 : 0.35; height < ceiling - 0.3; height += 2.85) {
        block(group, aluminum, cross ? length : 0.12, 0.072, cross ? 0.12 : length, x, height, z);
      }
      colliders.push([x, z, wx / 2, wz / 2]);
      return;
    }
    block(group, wall, wx, ceiling + 0.28, wz, x, (ceiling - 0.28) / 2, z).castShadow = true;
    block(group, trim, wx + 0.031, 0.12, wz + 0.031, x, 0.065 + slope(z), z);
    if (wallLining && length > 0.7) {
      block(group, lining, wx + 0.038, wallLining - 0.14, wz + 0.038, x, (wallLining + 0.13) / 2, z);
      block(group, trim, wx + 0.068, 0.056, wz + 0.068, x, wallLining, z);
    }
    if (paneled && length > 1.5) {
      block(group, ceilingTrim, wx + 0.14, 0.19, wz + 0.14, x, ceiling - 0.15, z);
    }
    if (pauley && (cross ? fixed === 2 : z < 2)) {
      block(group, millwork, wx + 0.03, Math.min(2.65, ceiling - 0.2), wz + 0.03, x, 1.325, z);
    }
    if (spec.finish === 'union' && cross && fixed === 13 && length > 7) {
      partitionScreens.push([min < 0 ? max - 2.54 : min + 2.54, z + 0.14]);
    }
    colliders.push([x, z, wx / 2, wz / 2]);
  };
  function partition(axis, fixed, start, end, doorway, gap) {
    const cuts = doorway === undefined ? [] : [[doorway - gap / 2, doorway + gap / 2]];
    for (const stair of stairs) {
      if (axis === 'z' && fixed >= stair.end - 1.1 && fixed <= stair.start + 0.4) {
        cuts.push([stair.x - 1.44, stair.x + 1.44]);
      } else if (axis === 'x' && Math.abs(fixed - stair.x) < 1.44) {
        cuts.push([stair.end - 1.1, stair.start + 0.4]);
      }
    }
    let left = start;
    for (const [a, b] of cuts.sort((x, y) => x[0] - y[0])) {
      putWall(axis, fixed, left, Math.min(a, end));
      left = Math.max(left, b);
    }
    putWall(axis, fixed, left, end);
  }
  for (const panel of [
    ['x', -width / 2, -depth / 2, depth / 2], ['x', width / 2, -depth / 2, depth / 2],
    ['z', -depth / 2, -width / 2, width / 2], ['z', depth / 2, -width / 2, width / 2],
    ...spec.panels,
  ]) partition(...panel);
  if (partitionScreens.length) {
    const slats = new THREE.InstancedMesh(box, millwork, partitionScreens.length * 21);
    const slat = new THREE.Object3D();
    slat.scale.set(0.087, ceiling - 1.69, 0.06);
    for (const [i, [x, z]] of partitionScreens.entries()) {
      for (let index = 0; index < 21; index++) {
        slat.position.set(x + (index - 10) * 0.19, (ceiling + 0.57) / 2, z);
        slat.updateMatrix();
        slats.setMatrixAt(i * 21 + index, slat.matrix);
      }
    }
    group.add(slats);
  }

  if (atrium) {
    const east = atrium.x + atrium.width / 2;
    const west = atrium.x - atrium.width / 2;
    const drop = links.find((link) => link.atrium);
    const lowerFloor = (atrium.start - atrium.end);
    const fascia = solid(0xd5d0c3, 0.88);
    for (const edge of [east, west]) {
      block(group, fascia, 0.18, 0.48, lowerFloor, edge, -0.24, (atrium.start + atrium.end) / 2);
    }
    block(group, fascia, atrium.width, 0.48, 0.17, atrium.x, -0.24, atrium.end);
    for (const [a, b] of [[west, drop.upperX - drop.width / 2], [drop.upperX + drop.width / 2, east]]) {
      block(group, fascia, b - a, 0.48, 0.17, (a + b) / 2, -0.24, atrium.start);
      colliders.push([(a + b) / 2, atrium.start + 0.02, (b - a) / 2, 0.035]);
    }
    block(group, wall, 0.18, 2.77, lowerFloor, east + 0.16, -1.82, (atrium.start + atrium.end) / 2);
    block(group, wall, atrium.width, 2.77, 0.18, atrium.x, -1.82, atrium.start + 0.16);
    const lowerDeck = new THREE.Mesh(surfaceGeometry(atrium.width + 1.1, lowerFloor + 0.9, [], () => 0), floorMaterial);
    lowerDeck.position.set(atrium.x, -3.2, (atrium.start + atrium.end) / 2);
    lowerDeck.receiveShadow = true;
    group.add(lowerDeck);
    block(group, millwork, atrium.width + 0.42, 3.2, 0.17, atrium.x, -1.59, atrium.end - 0.08);
    for (let step = 1; step < 9; step++) {
      block(group, trim, atrium.width + 0.35, 0.012, 0.025, atrium.x, -3.2 + step * 0.355, atrium.end + 0.015);
    }
    atriumRail(group, glassRail, rail, millwork, west, atrium.start, west, atrium.end);
    atriumRail(group, glassRail, rail, millwork, west, atrium.end, east, atrium.end);
    atriumRail(group, glassRail, rail, millwork, east, atrium.end, east, atrium.start);
    atriumRail(group, glassRail, rail, millwork, west, atrium.start, drop.upperX - drop.width / 2, atrium.start);
    atriumRail(group, glassRail, rail, millwork, drop.upperX + drop.width / 2, atrium.start, east, atrium.start);
    // The glazed west elevation overlooks the stepped Lower Sproul court and facing student-center bays.
    const paving = solid(0xaaa598, 0.85, art.indoor.tile);
    const exteriorPier = solid(0xb4b0a6, 0.83);
    const exteriorPane = solid(0x49606a, 0.39);
    const spandrel = solid(0x857360, 0.74);
    group.add(makeTrees([[west - 10.7, -7.8, 0.71, true], [west - 12.8, 8.3, 0.84, true],
      [west - 12.1, 21.6, 0.76, true]], () => -2.35, art));
    block(group, paving, 20.4, 0.24, 66, west - 10.6, -3.34, 0);
    for (let i = 0; i < 6; i++) {
      block(group, exteriorPier, 0.69, (i + 1) * 0.155, 29, west - 6.1 - i * 0.66, -3.2 + (i + 1) * 0.0775, -1.7);
    }
    block(group, exteriorPane, 0.35, 10.4, 61, west - 16.7, 1.95, 0);
    for (let z = -30; z < 30; z += 2.9) {
      block(group, exteriorPier, 0.49, 10.7, 0.18, west - 16.44, 2.1, z);
      block(group, spandrel, 0.24, 1.55, 2.4, west - 16.43, 4.7, z + 1.43);
    }
    for (const y of [0.85, 4.25, 7.3]) block(group, exteriorPier, 1.6, 0.21, 61, west - 16.02, y, 0);
    for (let z = -13.8; z < 20; z += 7.3) {
      block(group, concrete, 0.5, ceiling + 3.2, 0.52, west - 0.27, (ceiling - 3.2) / 2, z);
    }
    // Subtle live reflections tie the lower-floor furniture and glazing to the polished slab.
    const shader = Reflector.ReflectorShader;
    const reflection = new Reflector(new THREE.PlaneGeometry(atrium.width, lowerFloor), {
      color: 0xa8a8a8, textureWidth: 320, textureHeight: 240, multisample: 0, clipBias: 0.004,
      shader: { ...shader, fragmentShader: shader.fragmentShader.replace('base.rgb, color ), 1.0', 'base.rgb, color ), 0.32') },
    });
    reflection.material.transparent = true;
    reflection.material.depthWrite = false;
    reflection.rotation.x = -Math.PI / 2;
    reflection.position.set(atrium.x, -3.197, (atrium.start + atrium.end) / 2);
    group.add(reflection);
    const sun = new THREE.PointLight(0xfff2da, 210, 32, 2);
    sun.position.set(west - 0.9, 1.3, -1);
    group.add(sun);
    for (const [x, angle] of [[-14.2, -0.12], [-7.8, 0.09], [2.5, -0.09]]) {
      const coffer = block(group, wall, 6.23, 0.13, 16, x, ceiling - 0.48, -0.1);
      coffer.rotation.z = angle;
      block(group, aluminum, 0.034, 0.025, 15.8, x + 2.3, ceiling - 0.63, -0.1);
    }
  }

  const hasExit = plan.entries.some((entry) => entry.level === level);
  if (hasExit) {
    const z = depth / 2 - 0.14;
    block(group, trim, 2.9, 2.65, 0.07, 0, 1.325 + slope(z), z);
    const glass = new THREE.MeshPhysicalMaterial({ color: 0x6993a1, metalness: 0.22, roughness: 0.29, clearcoat: 0.65 });
    for (const x of [-0.66, 0.66]) {
      block(group, glass, 1.25, 2.21, 0.08, x, 1.2 + slope(z), z - 0.04);
      block(group, rail, 0.045, 0.28, 0.11, x * 0.14, 1.05 + slope(z), z - 0.14);
    }
    fixture(group, 'Outside', 0, 2.89 + slope(z), z - 0.09, Math.PI);
  }
  for (const [text, x, z] of spec.signs) {
    const signY = 2.57 + slope(z);
    fixture(group, text, x, signY, z);
    const length = Math.max(0, ceiling - signY - 0.15);
    if (length > 0.15) {
      const halfSpacing = Math.min(1.48, 0.032 * text.length);
      for (const offset of [-halfSpacing, halfSpacing]) {
        block(group, rail, 0.025, length, 0.025, x + offset, signY + 0.15 + length / 2, z - 0.03);
      }
    }
  }

  function stairHeight(stair, z) {
    const ratio = THREE.MathUtils.clamp((stair.start - z) / (stair.start - stair.end), 0, 1);
    const step = Math.min(stair.count - 1, Math.floor(ratio * stair.count));
    return stair.rise * (step + (stair.rise > 0 ? 1 : 0)) / stair.count;
  }
  for (const link of links) {
    if (!link.stair) {
      block(group, trim, 1.88, 2.5, 0.12, link.x, 1.25, link.z - 0.65);
      fixture(group, link.building ? 'Skybridge' : 'Elevator', link.x, 2.66, link.z - 0.58);
      continue;
    }
    if (link.atrium) {
      const mid = link.rise / 2;
      const run = link.start - link.end;
      const tread = run / (link.count / 2);
      const stringer = solid(0x386158, 0.58);
      const landingWidth = link.upperX - link.x + link.width;
      const centerX = (link.upperX + link.x) / 2;
      const landingZ = link.end - 1.18;
      block(group, stringer, landingWidth, 0.28, 2.36, centerX, mid - 0.14, landingZ);
      block(group, floorMaterial, landingWidth, 0.04, 2.36, centerX, mid - 0.012, landingZ);
      atriumRail(group, glassRail, rail, millwork, link.x - link.width / 2, link.end - 2.36,
        link.upperX + link.width / 2, link.end - 2.36, mid);
      for (const [x, upper] of [[link.upperX, true], [link.x, false]]) {
        const outside = x + (upper ? 1 : -1) * link.width / 2;
        atriumRail(group, glassRail, rail, millwork, outside, link.end - 2.36, outside, link.end, mid);
        for (let i = 0; i < link.count / 2; i++) {
          const z = link.start - (i + 0.5) * tread;
          const y = upper ? mid * (i + 1) / (link.count / 2) : link.rise - mid * i / (link.count / 2);
          block(group, concrete, link.width, 0.195, tread + 0.003, x, y - 0.0975, z);
          block(group, rail, link.width, 0.012, 0.026, x, y + 0.005, z + (upper ? -1 : 1) * (tread / 2 - 0.015));
        }
        const centerY = upper ? mid / 2 : mid * 1.5;
        const pitch = Math.atan2(upper ? mid : -mid, run);
        for (const edgeX of [x - link.width / 2, x + link.width / 2]) {
          for (const [mat, w, h, offset] of [[stringer, 0.10, 0.27, -0.22], [glassRail, 0.035, 0.98, 0.42],
            [millwork, 0.072, 0.067, 0.97]]) {
            block(group, mat, w, h, Math.hypot(run, mid), edgeX, centerY + offset,
              (link.start + link.end) / 2).rotation.x = pitch;
          }
        }
      }

      continue;
    }
    const length = (link.start - link.end) / link.count;
    const bottom = Math.min(0, link.rise) - 0.20;
    for (let i = 0; i < link.count; i++) {
      const z = link.start - (i + 0.5) * length;
      const top = stairHeight(link, z);
      block(group, concrete, link.width, top - bottom, length + 0.004, link.x, (top + bottom) / 2, z);
      block(group, trim, link.width, 0.021, 0.041, link.x, top + 0.01, z + length / 2 - 0.02);
    }
    block(group, concrete, link.width, 0.18, 1.2, link.x, link.rise - 0.09, link.end - 0.60);
    for (const x of [link.x - link.width / 2 + 0.08, link.x + link.width / 2 - 0.08]) {
      for (let i = 0; i <= 4; i++) {
        const t = i / 4;
        block(group, rail, 0.043, 0.84, 0.047, x, link.rise * t + 0.42, THREE.MathUtils.lerp(link.start, link.end, t));
      }
      const pitch = Math.atan2(link.rise, link.start - link.end);
      const span = Math.hypot(link.start - link.end, link.rise);
      const center = (link.start + link.end) / 2;
      block(group, link.atrium ? millwork : rail, 0.063, 0.063, span, x,
        link.rise / 2 + 0.89, center).rotation.x = pitch;
      if (link.atrium) {
        block(group, glassRail, 0.038, 0.75, span, x, link.rise / 2 + 0.44, center).rotation.x = pitch;
      }
    }
    fixture(group, plan.name === 'Campanile' ? 'Observation stairs' : link.rise < 0 ? 'Stairs down' : 'Stairs up',
      link.x, Math.max(2.25, link.rise + 2.12), link.z - 0.72);
  }

  const furniture = new Map();
  const contacts = [];
  function furnish(kind, x, z, rotation = 0, elevation = 0) {
    if (kind === 'dining' || kind === 'study' || kind === 'lounge') {
      const lounge = kind === 'lounge';
      const offsets = kind === 'study' ? [-0.58, 0.58] : [0];
      const distance = lounge ? 1.42 : 0.87;
      const sine = Math.sin(rotation);
      const cosine = Math.cos(rotation);
      const cafe = kind === 'dining' && ['union', 'campus'].includes(spec.finish);
      furnish(lounge ? 'coffee' : cafe ? 'roundtop' : 'table', x, z, rotation);
      if (lounge) {
        block(group, rugBorder, 3.18, 0.018, 3.98, x, 0.009, z).rotation.y = rotation;
        block(group, rugField, 3.0, 0.02, 3.80, x, 0.011, z).rotation.y = rotation;
      } else if (kind === 'study' && spec.finish === 'library') {
        furnish('lamp', x - 0.50 * cosine, z + 0.50 * sine, rotation, 0.82);
        furnish('lamp', x + 0.50 * cosine, z - 0.50 * sine, rotation, 0.82);
      }
      for (const offset of offsets) {
        for (const side of [-1, 1]) {
          const dz = side * distance;
          furnish(lounge ? 'couch' : cafe ? 'plyseat' : 'chair', x + offset * cosine + dz * sine,
            z - offset * sine + dz * cosine, rotation + (side === 1 ? Math.PI : 0));
        }
      }
      return;
    }
    if (!furniture.has(kind)) furniture.set(kind, []);
    furniture.get(kind).push([x, z, rotation, elevation]);
    const [w, d] = sizes[kind];
    const cosine = Math.abs(Math.cos(rotation));
    const sine = Math.abs(Math.sin(rotation));
    if (elevation < 0 && w > 0.70) contacts.push([x, z, rotation, w, d, elevation]);
    if (!elevation) {
      colliders.push([x, z, (w * cosine + d * sine) / 2, (d * cosine + w * sine) / 2]);
      if (w > 0.70) contacts.push([x, z, rotation, w, d]);
    }
  }
  for (const prop of spec.props) furnish(...prop);
  if (atrium) {
    for (const [x, z] of [[-18.1, -5.4], [-17.5, -0.6], [-17.8, 3.4], [-5.05, -3.5], [-5.9, 0.44], [-17.3, 5.0]]) {
      furnish('roundtop', x, z, Math.PI / 2, -3.2);
      furnish('plyseat', x - 0.78, z, Math.PI / 2, -3.2);
      furnish('plyseat', x + 0.78, z, -Math.PI / 2, -3.2);
    }
  }
  if (atrium) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 1.5, 20), concrete);
    pillar.position.set(-10.38, -2.48, 1.30);
    group.add(pillar);
    furnish('timberseat', -10.4, -4.6, 0.18, -3.2);
    furnish('timberseat', -13.0, -3.55, Math.PI / 2 + 0.18, -3.2);
    furnish('couch', -19.65, -1.7, Math.PI / 2, -3.2);
  }
  if (auditorium) {
    const stageZ = auditorium.front - 2.9;
    const stageTop = slope(auditorium.front) + 0.32;
    for (const side of [-1, 1]) {
      furnish('speaker', side * (auditorium.width / 2 - 1.7), stageZ + 1.3, Math.PI - side * 0.14,
        stageTop - slope(stageZ + 1.3));
    }
    if (!wheeler) {
      for (const [x, z, yaw] of [[-3.4, 0.3, 0.25], [0.2, -0.25, 0.02], [3.7, 0.3, -0.25]]) {
        furnish('musicstand', x, stageZ + z, yaw, stageTop - slope(stageZ + z));
      }
    }
    block(group, wheeler ? solid(0xa88556, 0.71, art.indoor.wood) : trim,
      auditorium.width + 1, 0.42, 4.2, 0, stageTop - 0.21, stageZ);
    furnish('lectern', -auditorium.width * 0.24, stageZ + 0.45, Math.PI,
      stageTop - slope(stageZ + 0.45));
    const proscenium = solid(0x2b2520);
    const drape = solid(0x522d30, 0.98);
    const archHeight = Math.min(ceiling - 0.4, 6.1);
    for (const side of [-1, 1]) {
      const x = side * (auditorium.width / 2 - 0.55);
      block(group, proscenium, 0.42, archHeight, 0.40, x, stageTop + archHeight / 2, stageZ - 1.86);
      for (let i = 1; i <= 7; i++) {
        block(group, drape, 0.31, archHeight, 0.16 + i % 2 * 0.12, x - side * i * 0.24,
          stageTop + archHeight / 2, stageZ - 1.96);
      }
    }
    block(group, proscenium, auditorium.width - 0.72, 0.32, 0.42, 0, stageTop + archHeight, stageZ - 1.86);
    if (wheeler) {
      block(group, proscenium, 10.4, 4.0, 0.18, 0, stageTop + 2.88, stageZ - 1.65);
      block(group, solid(0xe2e0d8), 10.13, 3.76, 0.035, 0, stageTop + 2.88, stageZ - 1.545);
      for (let x = -10; x <= 10; x += 4.0) {
        for (const z of [-13.4, -6.4, 0.6]) {
          block(group, millwork, 3.66, 0.23, 2.15, x, ceiling - 0.16, z);
          block(group, lit, 3.39, 0.057, 1.88, x, ceiling - 0.263, z);
        }
      }
    }
    for (let row = 0; row < auditorium.rows; row++) {
      const z = THREE.MathUtils.lerp(auditorium.front, auditorium.back, row / (auditorium.rows - 1));
      for (let x = -auditorium.width / 2 + 0.45; x < auditorium.width / 2; x += 0.70) {
        if (Math.abs(x) > 0.95 && Math.abs(Math.abs(x) - auditorium.width * 0.278) > 0.72) {
          furnish('audseat', x, z, Math.PI);
        }
      }
    }
  }

  const transform = new THREE.Object3D();
  for (const [kind, placements] of furniture) {
    const parts = templates[kind]?.children;
    if (!parts?.length) {
      for (const [x, z, yaw, elevation] of placements) {
        const [w, d] = sizes[kind];
        block(group, trim, w, 0.52, d, x, slope(z) + elevation + 0.26, z).rotation.y = yaw;
      }
      continue;
    }
    for (const part of parts) {
      let material = part.material;
      if (wheeler && kind === 'audseat' && material.name === 'wine_fabric') {
        material = material.clone();
        material.color.set(0x38434e);
      }
      const instances = new THREE.InstancedMesh(part.geometry, material, placements.length);
      instances.castShadow = Boolean(atrium);
      instances.receiveShadow = true;
      for (const [i, [x, z, yaw, elevation]] of placements.entries()) {
        transform.position.set(x, slope(z) + elevation, z);
        transform.rotation.y = yaw;
        transform.scale.set(1, kind === 'column' ? Math.min(1.3, (ceiling - 0.05) / 4.93) : 1, 1);
        transform.updateMatrix();
        instances.setMatrixAt(i, transform.matrix);
      }
      group.add(instances);
    }
  }
  if (contacts.length) {
    const shadows = new THREE.InstancedMesh(footprint, contactShadowMaterial(), contacts.length);
    for (const [i, [x, z, rotation, w, d, base = 0]] of contacts.entries()) {
      transform.position.set(x, slope(z) + base + 0.018, z);
      transform.rotation.set(auditorium ? -Math.atan2(1.4, depth) : 0, rotation, 0);
      transform.scale.set(w + 0.46, 1, d + 0.40);
      transform.updateMatrix();
      shadows.setMatrixAt(i, transform.matrix);
    }
    group.add(shadows);
  }

  if (!atrium && !auditorium && plan.name !== 'Campanile' && width > 26) {
    for (const x of [-width * 0.18, width * 0.18]) {
      for (const z of [-depth * 0.31, -depth * 0.06, depth * 0.19, depth * 0.37]) {
        block(group, ceilingTrim, 0.32, 0.075, 3.1, x, ceiling - 0.06, z);
        block(group, lit, 0.24, 0.035, 2.97, x, ceiling - 0.108, z);
      }
    }
  }
  if (plan.name === 'MLK Student Union' && level === 1) {
    for (const z of [15.9, 20.3, 24.7]) {
      block(group, ceilingTrim, 0.43, 0.18, 3.23, 0.5, ceiling - 0.14, z);
      block(group, lit, 0.24, 0.035, 2.98, 0.5, ceiling - 0.228, z);
    }
  }
  if (plan.name === 'Doe Library' || plan.name === 'Wheeler Hall') {
    const z = depth * 0.34;
    for (const x of [-width * 0.25, width * 0.25]) {
      block(group, ceilingTrim, width * 0.36, 0.22, 0.34, x, ceiling - 0.13, z - 3.2);
      block(group, ceilingTrim, width * 0.36, 0.22, 0.34, x, ceiling - 0.13, z + 3.2);
      block(group, ceilingTrim, 0.34, 0.22, 6.4, x - width * 0.18, ceiling - 0.13, z);
      block(group, ceilingTrim, 0.34, 0.22, 6.4, x + width * 0.18, ceiling - 0.13, z);
      block(group, lit, 1.9, 0.04, 0.22, x, ceiling - 0.27, z);
    }
  }
  const overhead = new THREE.AmbientLight(atrium ? 0xd5e2ed : 0xffe7d4, atrium ? 0.49 : 1.16);
  group.add(overhead);
  for (const x of [-width * 0.24, width * 0.24]) {
    for (const z of [-depth * 0.30, 0, depth * 0.30]) {
      if (!atrium || Math.abs(z) > 10) block(group, lit, 2.25, 0.06, 0.24, x, ceiling - 0.10, z);
      const light = new THREE.PointLight(0xffe9d0, 19, 19, 2);
      light.position.set(x, ceiling - 0.32, z);
      group.add(light);
    }
  }

  // Only the two flights and their shared landing are walkable within the atrium opening.
  function atriumHeight(stair, x, z) {
    if (z >= stair.end - 2.36 && z < stair.end &&
        x >= stair.x - stair.width / 2 && x <= stair.upperX + stair.width / 2) return stair.rise / 2;
    if (z >= stair.end && z <= stair.start) {
      const half = stair.count / 2;
      const i = Math.min(half - 1, Math.floor(half * (stair.start - z) / (stair.start - stair.end)));
      if (Math.abs(x - stair.upperX) <= stair.width / 2) return stair.rise * (i + 1) / stair.count;
      if (Math.abs(x - stair.x) <= stair.width / 2) return stair.rise * (1 - i / stair.count);
    }

    return null;
  }
  const at = (x, z) => {
    for (const stair of stairs) {
      if (stair.atrium) {
        const height = atriumHeight(stair, x, z);
        if (height !== null) return height;
        continue;
      }
      if (Math.abs(x - stair.x) > stair.width / 2 || z > stair.start || z < stair.end - 1.2) continue;
      return z < stair.end ? stair.rise : stairHeight(stair, z);
    }
    return slope(z);
  };
  const atriumStair = links.find((link) => link.atrium);
  const voidAt = (x, z) => atrium && Math.abs(x - atrium.x) < atrium.width / 2 + 0.035 &&
    z <= atrium.start && z > atrium.end &&
    atriumHeight(atriumStair, x, z) === null;
  const open = (x, z) => Math.abs(x) < width / 2 - 0.25 && Math.abs(z) < depth / 2 - 0.24 &&
    directions.every(([dx, dz]) => !voidAt(x + dx, z + dz) && !colliders.some(([px, pz, rx, rz]) =>
      Math.abs(x + dx - px) < rx + 0.04 && Math.abs(z + dz - pz) < rz + 0.04));
  return { group, spec, links, at, open };
}

export function configureInteriors(map, scene, model, art, playerRadius) {
  const kinds = Object.keys(sizes);
  const templates = model ? batchParts(model, art, kinds) : {};
  const entries = [];
  const doors = new THREE.Group();
  const frame = solid(0x5d5144);
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x536d71, roughness: 0.30, clearcoat: 0.47, metalness: 0.20,
  });
  for (const plan of INTERIOR_PLANS) {
    if (!map.buildings.some(({ id }) => id === plan.id)) continue;
    for (const data of plan.entries) {
      const { x, z, facing } = data;
      const nx = Math.sin(facing);
      const nz = Math.cos(facing);
      let outside = null;
      for (const distance of [2.0, 3.0, 4.2, 5.4, 7.0, 10]) {
        const dx = x + nx * distance;
        const dz = z + nz * distance;
        if (!map.blocked(dx, dz, playerRadius) && !map.borderBlocked(dx, dz, playerRadius)) {
          outside = { x: dx, z: dz };
          break;
        }
      }
      if (!outside) continue;
      entries.push({ ...data, plan, outside });
      if (map.hasMlkArcade && plan.id === 'w24025428' && data.level === 1) continue;
      const entryMesh = new THREE.Group();
      entryMesh.position.set(x + nx * 0.16, map.heightAt(outside.x, outside.z), z + nz * 0.16);
      entryMesh.rotation.y = facing;
      block(entryMesh, frame, 2.75, 2.68, 0.20, 0, 1.34, 0);
      for (const tx of [-0.62, 0.62]) block(entryMesh, glass, 1.16, 2.17, 0.13, tx, 1.14, 0.12);
      fixture(entryMesh, plan.name, 0, 2.95, 0.18);
      doors.add(entryMesh);
    }
  }
  map.group.add(doors);
  const cache = new Map();
  let current = null;
  function leave() {
    if (current) current.group.visible = false;
    current = null;
    map.group.visible = true;
  }
  function enter(entry, level = entry.level, throughDoor = true) {
    const previous = current;
    if (previous) previous.group.visible = false;
    if (entry.level !== level) {
      entry = entries.find(candidate => candidate.plan === entry.plan && candidate.level === level) ?? entry;
    }
    const id = entry.plan.id + ':' + level;
    let room = cache.get(id);
    if (!room) {
      room = roomGroup(entry.plan, level, templates, art);
      const { x, z } = entry;
      const base = map.heightAt(entry.outside.x, entry.outside.z) + (level - entry.level) * 3.2;
      room.origin = { x, z, y: base };
      room.group.position.set(x, base, z);
      scene.add(room.group);
      cache.set(id, room);
    }
    let x = 0;
    let z = room.spec.depth / 2 - 2.10;
    let yaw = 0;
    if (!throughDoor) {
      const back = previous && room.links.find(link => link.target === previous.level &&
        (link.building ?? entry.plan.id) === previous.entry.plan.id);
      if (back) {
        // Step onto this floor beside its return flight, or just outside the lift/skybridge.
        x = back.upperX ?? back.x;
        z = back.stair ? back.start + 0.9 : back.z + 1.65;
        yaw = Math.atan2(x, z);
      } else {
        // The campaign's express elevator goes directly from the lobby to the summit.
        z = room.spec.depth * 0.26;
      }
    }
    current = { ...room, entry, level, hasExit: entry.level === level, arrival: { x, z, yaw } };
    current.group.visible = true;
    map.group.visible = false;
    return current;
  }
  function nearest(x, z, name) {
    return entries.find((entry) => (!name || entry.plan.name === name) &&
      Math.hypot(x - entry.outside.x, z - entry.outside.z) <= 3.25);
  }
  const forBuilding = (name) => entries.find((entry) => entry.plan.name === name);
  return { entries, enter, leave, nearest, forBuilding };
}
