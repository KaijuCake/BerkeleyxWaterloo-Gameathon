import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const GREEN = { field: 0xa6b581, woods: 0x8e9f72, water: 0x6d9ca0 };
const ROAD = {
  walk: { color: 0xded7c0, width: 2.2, lift: 0.48 },
  street: { color: 0x9a9586, width: 7.4, lift: 0.58 },
  service: { color: 0xb5ac97, width: 3.4, lift: 0.52 },
  creek: { color: 0x659298, width: 2, lift: 0.48 },
};
const lowerBound = (a, b) => Math.min(a, b);
const upperBound = (a, b) => Math.max(a, b);

function asMesh(geometries, color, side = THREE.FrontSide) {
  if (!geometries.length) return null;
  const combined = mergeGeometries(geometries);
  for (const geometry of geometries) geometry.dispose();
  return new THREE.Mesh(combined, new THREE.MeshStandardMaterial({
    color,
    side,
    vertexColors: combined.hasAttribute('color'),
    roughness: 0.86,
    metalness: 0.04,
  }));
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

function buildTerrain(data, heightAt) {
  const [west, north, east, south] = data.bounds;
  const [columns, rows] = data.grid;
  const geometry = new THREE.PlaneGeometry(east - west, south - north, columns - 1, rows - 1);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  const colors = [];
  const lowland = new THREE.Color(0xc4bca3);
  const upland = new THREE.Color(0xa6aa81);
  for (let i = 0; i < position.count; i++) {
    const y = heightAt(position.getX(i), position.getZ(i));
    position.setY(i, y);
    const tint = lowland.clone().lerp(upland, THREE.MathUtils.clamp((y - 20) / 100, 0, 1));
    colors.push(tint.r, tint.g, tint.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  mesh.receiveShadow = true;
  return mesh;
}

function createReliefGeometry(rings, heightAt, lift) {
  const shape = shapeFor(rings).extractPoints(4);
  const points = [shape.shape, ...shape.holes].flat();
  const triangles = THREE.ShapeUtils.triangulateShape(shape.shape, shape.holes);
  const positions = [];
  const addTriangle = (a, b, c) => {
    const edges = [a.distanceToSquared(b), b.distanceToSquared(c), c.distanceToSquared(a)];
    const longest = Math.max(...edges);
    if (longest > 625) {
      if (longest === edges[1]) [a, b, c] = [b, c, a];
      if (longest === edges[2] && longest !== edges[1]) [a, b, c] = [c, a, b];
      const mid = a.clone().lerp(b, 0.5);
      addTriangle(a, mid, c);
      addTriangle(mid, b, c);
      return;
    }
    for (const point of [a, b, c]) positions.push(point.x, heightAt(point.x, -point.y) + lift, -point.y);
  };
  for (const triangle of triangles) addTriangle(...triangle.map((index) => points[index]));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function addRoads(group, paths, heightAt, bounds) {
  const [west, north, east, south] = bounds;
  const positions = Object.fromEntries(Object.keys(ROAD).map((kind) => [kind, []]));
  for (const [kind, points] of paths) {
    const { width, lift } = ROAD[kind];
    const vertices = positions[kind];
    for (let i = 1; i < points.length; i++) {
      const [x0, z0] = points[i - 1];
      const [x1, z1] = points[i];
      const length = Math.hypot(x1 - x0, z1 - z0);
      if (length < 0.05 || x0 < west && x1 < west || z0 < north && z1 < north ||
          x0 > east && x1 > east || z0 > south && z1 > south) continue;
      const nx = (z1 - z0) / length * width / 2;
      const nz = (x0 - x1) / length * width / 2;
      const steps = Math.ceil(length / 6);
      const pair = (t) => {
        const x = THREE.MathUtils.lerp(x0, x1, t);
        const z = THREE.MathUtils.lerp(z0, z1, t);
        return [-1, 1].map((side) => {
          const px = THREE.MathUtils.clamp(x + nx * side, west, east);
          const pz = THREE.MathUtils.clamp(z + nz * side, north, south);
          return [px, heightAt(px, pz) + lift, pz];
        });
      };
      let previous = pair(0);
      for (let step = 1; step <= steps; step++) {
        const next = pair(step / steps);
        vertices.push(...previous[0], ...next[0], ...previous[1], ...previous[1], ...next[0], ...next[1]);
        previous = next;
      }
    }
  }
  for (const [kind, vertices] of Object.entries(positions)) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: ROAD[kind].color, side: THREE.DoubleSide }));
    group.add(mesh);
  }
}

const landmarkNames = [
  ['Campanile', /sather tower|campanile/i, 37.872058, -122.257822, 94],
  ['Sather Gate', /sather gate/i, 37.870257, -122.259500, 8],
  ['Doe Library', /doe (memorial )?library/i, 37.872275, -122.259570],
  ['Sproul Plaza', /sproul plaza/i, 37.869650, -122.259540, 0],
  ['Wheeler Hall', /wheeler hall/i, 37.871180, -122.259200],
  ['Memorial Stadium', /memorial stadium/i, 37.870720, -122.250900, 15],
  ['Haas Pavilion', /haas pavilion/i, 37.869380, -122.262420],
  ['North Gate', /north gate/i, 37.875015, -122.260333, 0],
];

export function makeCampus(data) {
  const group = new THREE.Group();
  const [west, north, east, south] = data.bounds;
  const [cols, rows] = data.grid;
  const lowest = data.elevation.reduce(lowerBound);
  const heightAt = (x, z) => {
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

  group.add(buildTerrain(data, heightAt));
  for (const [kind, color] of Object.entries(GREEN)) {
    const geometries = data.greens.filter(([feature]) => kind === feature)
      .map(([, rings]) => createReliefGeometry(rings, heightAt, kind === 'woods' ? 0.25 : 0.32))
      .filter((geometry) => geometry.getAttribute('position').count);
    const mesh = asMesh(geometries, color, THREE.DoubleSide);
    if (mesh) {
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
  addRoads(group, data.paths, heightAt, data.bounds);

  const buildings = data.buildings.map((building) => {
    const [rim] = building.rings;
    const xs = rim.map(([x]) => x);
    const zs = rim.map(([, z]) => z);
    const bounds = [xs.reduce(lowerBound), zs.reduce(lowerBound), xs.reduce(upperBound), zs.reduce(upperBound)];
    const x = (bounds[0] + bounds[2]) / 2;
    const z = (bounds[1] + bounds[3]) / 2;
    const height = /sather tower|campanile/i.test(building.name ?? '') ? 94 : building.height;
    const roof = heightAt(x, z) + height;
    const floor = rim.map(([px, pz]) => heightAt(px, pz)).reduce(lowerBound) - 1;
    return { ...building, height, x, z, bounds, floor, roof };
  });
  const blocks = buildings.map((building) => {
    const { rings, roof, floor, id, name } = building;
    const geometry = new THREE.ExtrudeGeometry(shapeFor(rings), {
      depth: roof - floor,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.65,
      bevelThickness: 0.55,
      curveSegments: 2,
    });
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, floor, 0);
    const count = geometry.getAttribute('position').count;
    const rgb = new Float32Array(count * 3);
    const digit = Number(id.match(/\d/g)?.at(-1) ?? 0);
    const light = new THREE.Color(/sather tower|campanile/i.test(name ?? '') ? 0xe1cf9b : [0xd2c1a4, 0xc9b59a, 0xd6c7ae][digit % 3]);
    const wall = light.clone().multiplyScalar(0.86);
    const normal = geometry.getAttribute('normal');
    for (let i = 0; i < count; i++) (normal.getY(i) > 0.5 ? light : wall).toArray(rgb, i * 3);
    geometry.deleteAttribute('uv');
    geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    return geometry;
  });
  const built = asMesh(blocks, 0xffffff);
  if (built) {
    built.castShadow = true;
    built.receiveShadow = true;
    group.add(built);
  }

  const roofLines = new THREE.Group();
  const roofMaterial = new THREE.LineBasicMaterial({ color: 0x665b68, transparent: true, opacity: 0.5 });
  for (const building of buildings) {
    const points = building.rings[0].map(([x, z]) => new THREE.Vector3(x, building.roof + 0.72, z));
    if (points.length < 3) continue;
    points.push(points[0].clone());
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), roofMaterial);
    roofLines.add(line);
  }
  group.add(roofLines);

  const tiledRoofs = new THREE.Group();
  const roofColors = [0x884a3c, 0x9c6049, 0x704039];
  for (const building of buildings) {
    const digit = Number(building.id.match(/\d/g)?.at(-1) ?? 0);
    if (digit % 4 !== 0 || building.height < 12) continue;
    const geometry = new THREE.ShapeGeometry(shapeFor(building.rings));
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, building.roof + 0.82, 0);
    const roof = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      color: roofColors[digit % roofColors.length],
      roughness: 0.9,
      metalness: 0,
      side: THREE.DoubleSide,
    }));
    tiledRoofs.add(roof);
  }
  group.add(tiledRoofs);

  const trees = new THREE.Group();
  const trunkGeometry = new THREE.CylinderGeometry(0.42, 0.68, 6.5, 8);
  const canopyGeometry = new THREE.SphereGeometry(3.2, 8, 6);
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x4a3324, roughness: 1 });
  const canopyMaterial = new THREE.MeshStandardMaterial({ color: 0x355c3a, roughness: 0.95 });
  const treePoints = [];
  for (const [kind, rings] of data.greens) {
    if (kind !== 'woods' && kind !== 'field') continue;
    const ring = rings[0];
    const xs = ring.map(([x]) => x);
    const zs = ring.map(([, z]) => z);
    const left = Math.min(...xs);
    const right = Math.max(...xs);
    const top = Math.min(...zs);
    const bottom = Math.max(...zs);
    for (let x = left + 8; x < right; x += 26) {
      for (let z = top + 8; z < bottom; z += 26) {
        const jitter = Math.sin(x * 0.13 + z * 0.07) * 8;
        const px = x + jitter;
        const pz = z - jitter * 0.5;
        if (!contains(ring, px, pz)) continue;
        treePoints.push([px, pz, kind === 'woods' ? 1.25 : 0.9]);
      }
    }
  }
  for (const [x, z, scale] of treePoints.slice(0, 180)) {
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
    trunk.position.y = 3.25 * scale;
    const canopy = new THREE.Mesh(canopyGeometry, canopyMaterial);
    canopy.position.y = 7.1 * scale;
    tree.add(trunk, canopy);
    tree.scale.setScalar(scale);
    tree.position.set(x, heightAt(x, z), z);
    tree.castShadow = true;
    trees.add(tree);
  }
  group.add(trees);

  const landmarks = landmarkNames.map(([name, match, lat, lon, fallback = 13]) => {
    const building = buildings.find((candidate) => match.test(candidate.name ?? ''));
    const place = data.places.find(([label]) => match.test(label));
    const [x, z] = building ? [building.x, building.z] : place?.[1] ??
      [(lon - data.origin[1]) * data.scale[0], (data.origin[0] - lat) * data.scale[1]];
    const footprint = building ? Math.hypot(building.bounds[2] - building.bounds[0], building.bounds[3] - building.bounds[1]) : 0;
    return { name, x, z, y: (building?.roof ?? heightAt(x, z) + fallback) + 4, footprint };
  }).filter(({ x, z }) => x >= west && x <= east && z >= north && z <= south);
  const blocked = (x, z) => buildings.some(({ bounds: [left, top, right, bottom], rings }) =>
    x > left && x < right && z > top && z < bottom &&
    contains(rings[0], x, z) && !rings.slice(1).some((hole) => contains(hole, x, z)));
  return { group, heightAt, buildings, landmarks, blocked, bounds: data.bounds };
}
