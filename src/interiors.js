import * as THREE from 'three';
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
  table: [1.93, 0.94], shelf: [1.85, 0.4], counter: [2.97, 0.9],
  chair: [0.45, 0.45], column: [0.86, 0.86], audseat: [0.51, 0.55],
};
const box = new THREE.BoxGeometry(1, 1, 1);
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
    const x = side * (spec.width / 2 - 1.76);
    const start = 1.5;
    const end = start - Math.min(spec.depth * 0.44, lower.flight ? 8.6 : 7.1);
    links.push({ target, x, z: elevator ? -1.7 : end - 0.6, start, end, width: 2.55,
      rise: climb * (lower.rise ?? 3.2), count: lower.flight ?? 20, stair: !elevator,
      label: (elevator ? 'Elevator to ' : 'Continue to ') + plan.levels[target].label });
  }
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
  for (const { x, width: w, start, end } of holes) {
    shape.holes.push(new THREE.Path(ring(x - w / 2, end - 1.1, x + w / 2, start)));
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

function roomGroup(plan, level, templates, art) {
  const spec = plan.levels[level];
  const { width, depth, ceiling, auditorium } = spec;
  const [walls, ground, molding] = finish[spec.finish];
  const group = new THREE.Group();
  const wood = ['library', 'hall', 'theater'].includes(spec.finish);
  const floorMaterial = solid(ground, wood ? 0.72 : 0.95, wood ? art.indoor.wood : art.indoor.tile);
  floorMaterial.normalMap = wood ? art.indoor.woodNormal : art.indoor.tileNormal;
  floorMaterial.normalScale.setScalar(0.29);
  const wall = solid(walls, 0.91);
  const trim = solid(molding);
  const concrete = solid(0x9d998d, 0.94);
  const rail = solid(0x353a3a, 0.54);
  const lit = new THREE.MeshStandardMaterial({ color: 0xfff2cf, emissive: 0xffe7b5, emissiveIntensity: 0.80 });
  const links = floorLinks(plan, level, spec);
  const stairs = links.filter((link) => link.stair);
  const slope = (z) => auditorium ? 1.4 * (z + depth / 2) / depth : 0;
  const floor = new THREE.Mesh(surfaceGeometry(width, depth, stairs.filter((stair) => stair.rise < 0), slope), floorMaterial);
  const roof = new THREE.Mesh(surfaceGeometry(width, depth, stairs.filter((stair) => stair.rise > 0), () => ceiling),
    solid(spec.finish === 'theater' ? 0x5e534f : 0xddd6c6));
  roof.material.side = THREE.BackSide;
  group.add(floor, roof);
  const colliders = [];
  const putWall = (axis, fixed, min, max) => {
    const length = max - min;
    if (length <= 0.08) return;
    const cross = axis === 'z';
    const center = (min + max) / 2;
    const x = cross ? center : fixed;
    const z = cross ? fixed : center;
    const wx = cross ? length : 0.22;
    const wz = cross ? 0.22 : length;
    block(group, wall, wx, ceiling + 0.28, wz, x, (ceiling - 0.28) / 2, z);
    block(group, trim, wx + 0.031, 0.12, wz + 0.031, x, 0.065 + slope(z), z);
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
  for (const [text, x, z] of spec.signs) fixture(group, text, x, 2.5 + slope(z), z);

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
      block(group, rail, 0.052, 0.052, Math.hypot(link.start - link.end, link.rise), x,
        link.rise / 2 + 0.84, (link.start + link.end) / 2).rotation.x =
          Math.atan2(link.rise, link.start - link.end);
    }
    fixture(group, plan.name === 'Campanile' ? 'Observation stairs' : link.rise < 0 ? 'Stairs down' : 'Stairs up',
      link.x, Math.max(2.25, link.rise + 2.12), link.z - 0.72);
  }

  const furniture = new Map();
  function furnish(kind, x, z, rotation = 0) {
    if (kind === 'dining') {
      furnish('table', x, z, rotation);
      furnish('chair', x, z - 0.83, Math.PI);
      furnish('chair', x, z + 0.83);
      return;
    }
    if (!furniture.has(kind)) furniture.set(kind, []);
    furniture.get(kind).push([x, z, rotation]);
    const [w, d] = sizes[kind];
    const angle = Math.abs(Math.sin(rotation));
    const depth = d + (w - d) * angle;
    const width = w + (d - w) * angle;
    colliders.push([x, z, width / 2, depth / 2]);
  }
  for (const prop of spec.props) furnish(...prop);
  if (auditorium) {
    block(group, trim, auditorium.width + 1, 0.42, 4.2, 0, slope(auditorium.front) + 0.11, auditorium.front - 2.9);
    for (let row = 0; row < auditorium.rows; row++) {
      const z = THREE.MathUtils.lerp(auditorium.front, auditorium.back, row / (auditorium.rows - 1));
      for (let x = -auditorium.width / 2 + 0.45; x < auditorium.width / 2; x += 0.70) {
        if (Math.abs(x) > 0.95 && Math.abs(Math.abs(x) - auditorium.width * 0.278) > 0.72) furnish('audseat', x, z);
      }
    }
  }

  const transform = new THREE.Object3D();
  for (const [kind, placements] of furniture) {
    const parts = templates[kind]?.children;
    if (!parts?.length) {
      for (const [x, z] of placements) {
        const [w, d] = sizes[kind];
        block(group, trim, w, 0.52, d, x, slope(z) + 0.26, z);
      }
      continue;
    }
    for (const part of parts) {
      const instances = new THREE.InstancedMesh(part.geometry, part.material, placements.length);
      for (const [i, [x, z, yaw]] of placements.entries()) {
        transform.position.set(x, slope(z), z);
        transform.rotation.y = yaw;
        transform.scale.set(1, kind === 'column' ? Math.min(1.3, (ceiling - 0.05) / 4.93) : 1, 1);
        transform.updateMatrix();
        instances.setMatrixAt(i, transform.matrix);
      }
      group.add(instances);
    }
  }

  const overhead = new THREE.AmbientLight(0xffe7d4, 1.16);
  group.add(overhead);
  for (const x of [-width * 0.24, width * 0.24]) {
    for (const z of [-depth * 0.30, 0, depth * 0.30]) {
      block(group, lit, 2.25, 0.06, 0.24, x, ceiling - 0.10, z);
      const light = new THREE.PointLight(0xffe9d0, 19, 19, 2);
      light.position.set(x, ceiling - 0.32, z);
      group.add(light);
    }
  }

  const classrooms = [];
  if (plan.name === 'Wheeler Hall' && !spec.classroom) {
    for (const [i, number] of [10, 20, 30].entries()) {
      const x = -10 + 10 * i, z = 9.4;
      block(group, trim, 1.6, 2.5, 0.09, x, slope(z) + 1.25, z);
      fixture(group, 'Room ' + number, x, slope(z) + 2.7, z + 0.1);
      classrooms.push({number, x, z:z + 1.1});
    }
  }
  const at = (x, z) => {
    for (const stair of stairs) {
      if (Math.abs(x - stair.x) > stair.width / 2 || z > stair.start || z < stair.end - 1.2) continue;
      return z < stair.end ? stair.rise : stairHeight(stair, z);
    }
    return slope(z);
  };
  const open = (x, z) => Math.abs(x) < width / 2 - 0.25 && Math.abs(z) < depth / 2 - 0.24 &&
    directions.every(([dx, dz]) => !colliders.some(([px, pz, rx, rz]) =>
      Math.abs(x + dx - px) < rx + 0.04 && Math.abs(z + dz - pz) < rz + 0.04));
  return { group, spec, links, at, open, hasExit, classrooms };
}

export function configureInteriors(map, scene, model, art) {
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
        if (!map.blocked(dx, dz)) { outside = { x: dx, z: dz }; break; }
      }
      if (!outside) continue;
      entries.push({ ...data, plan, outside });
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
  function enter(entry, level = entry.level) {
    if (current) current.group.visible = false;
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
    current = { ...room, entry, level };
    current.group.visible = true;
    map.group.visible = false;
    return current;
  }
  function classroom(entry, door) {
    const key = entry.plan.id + ':classroom:' + door.number;
    if (current) current.group.visible = false;
    let result = cache.get(key);
    if (!result) {
      const label = 'Room ' + door.number;
      const spec = {label, classroom:true, width:12, depth:10, ceiling:3.5, finish:'campus',
        panels:[], signs:[[label,0,-4]], props:[['table',-3,-2],['table',3,-2],['chair',-3,0],['chair',3,0]]};
      result = roomGroup({name:'Classroom',levels:[spec],entries:[{level:0}]},0,templates,art);
      result.origin = {x:entry.x,z:entry.z,y:map.heightAt(entry.outside.x,entry.outside.z)};
      result.group.position.set(result.origin.x,result.origin.y,result.origin.z);
      scene.add(result.group);
      cache.set(key,result);
    }
    current = {...result,entry,level:0,classDoor:door};
    current.group.visible=true; map.group.visible=false;
    return current;
  }
  function nearest(x, z, name) {
    return entries.find((entry) => (!name || entry.plan.name === name) &&
      Math.hypot(x - entry.outside.x, z - entry.outside.z) <= 3.25);
  }
  const forBuilding = (name) => entries.find((entry) => entry.plan.name === name);
  return { entries, enter, classroom, leave, nearest, forBuilding };
}
