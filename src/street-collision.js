import * as THREE from 'three';

const cellSize = 12;
const key = (x, z) => Math.floor(x / cellSize) + ',' + Math.floor(z / cellSize);

function buildIndex(segments, padding) {
  const cells = new Map();
  for (const segment of segments) {
    const left = Math.floor((Math.min(segment.x, segment.endX) - padding) / cellSize);
    const right = Math.floor((Math.max(segment.x, segment.endX) + padding) / cellSize);
    const north = Math.floor((Math.min(segment.z, segment.endZ) - padding) / cellSize);
    const south = Math.floor((Math.max(segment.z, segment.endZ) + padding) / cellSize);
    for (let x = left; x <= right; x++) {
      for (let z = north; z <= south; z++) {
        const cell = x + ',' + z;
        if (!cells.has(cell)) cells.set(cell, []);
        cells.get(cell).push(segment);
      }
    }
  }
  return (x, z) => cells.get(key(x, z)) ?? [];
}

function line(a, b) {
  const [x, z] = a;
  const [endX, endZ] = b;
  const length = Math.hypot(endX - x, endZ - z);
  if (length < 0.035) return null;
  return { x, z, endX, endZ, length, dx: (endX - x) / length, dz: (endZ - z) / length };
}

function distance(from, x, z) {
  const rx = x - from.x;
  const rz = z - from.z;
  const along = THREE.MathUtils.clamp(rx * from.dx + rz * from.dz, 0, from.length);
  return Math.hypot(rx - along * from.dx, rz - along * from.dz);
}

export function makeBoundaryCollision(segments) {
  const index = buildIndex(segments, 2.5);
  return (x, z, radius = 0) => index(x, z).some((segment) => distance(segment, x, z) < radius + segment.halfWidth);
}

export function boundaryLine(ax, az, bx, bz, halfWidth) {
  const segment = line([ax, az], [bx, bz]);
  return segment && { ...segment, halfWidth };
}

const streetCenter = (z) => -139.41 + (z - 288.35) * 0.165;
const nearTelegraph = ([x, z], distance) =>
  z >= 274 && z <= 695 && Math.abs(x - streetCenter(z)) <= distance;

export function makeTelegraphSidewalks(paths, surveyed) {
  const crossings = [];
  const sidewalks = [];
  for (const [kind, path, width] of paths) {
    if (kind !== 'sidewalk' && kind !== 'crossing' && kind !== 'crossing_unmarked') continue;
    for (let i = 1; i < path.length; i++) {
      const [previous, next] = [path[i - 1], path[i]];
      if (kind === 'sidewalk' && (!nearTelegraph(previous, 11) || !nearTelegraph(next, 11))) continue;
      if (kind !== 'sidewalk' && !nearTelegraph(previous, 25) && !nearTelegraph(next, 25)) continue;
      const segment = line(previous, next);
      if (!segment) continue;
      if (kind === 'sidewalk') {
        // Telegraph's cross streets retain their atlas paving. The raised strips
        // follow the mapped sidewalk alignments on either side of the avenue.
        if (Math.abs(segment.dx) > 0.64) continue;
        sidewalks.push({ ...segment, halfWidth: THREE.MathUtils.clamp((width || 1.9) / 2, 0.85, 1.9) });
      } else {
        crossings.push({ ...segment, halfWidth: (width || 2.8) / 2 });
      }
    }
  }
  const nearCrossing = buildIndex(crossings, 5);
  const panels = [];
  for (const sidewalk of sidewalks) {
    const count = Math.ceil(sidewalk.length / 1.35);
    const { halfWidth, dx, dz } = sidewalk;
    const section = (along) => {
      const x = sidewalk.x + dx * along;
      const z = sidewalk.z + dz * along;
      let curb = 1;
      for (const crossing of nearCrossing(x, z)) {
        curb = Math.min(curb, THREE.MathUtils.smoothstep(distance(crossing, x, z) - crossing.halfWidth, -0.10, 1.70));
      }
      const center = surveyed(x, z);
      const raised = 0.022 + curb * 0.135;
      return [-halfWidth, halfWidth].map((side) => {
        const px = x + dz * side;
        const pz = z - dx * side;
        const ground = surveyed(px, pz);
        const top = Math.max(ground + 0.015, center + THREE.MathUtils.clamp(ground - center, -0.035, 0.035) + raised);
        return [px, top, pz, Math.min(ground - 0.08, top - 0.12)];
      });
    };
    let near = section(0);
    for (let i = 0; i < count; i++) {
      const length = sidewalk.length / count;
      const along = i * length;
      const x = sidewalk.x + dx * along;
      const z = sidewalk.z + dz * along;
      const endX = x + dx * length;
      const endZ = z + dz * length;
      const far = section(along + length);
      panels.push({ x, z, endX, endZ, length, dx, dz, halfWidth, near, far });
      near = far;
    }
  }
  const nearPanel = buildIndex(panels, 2);
  function heightAt(x, z) {
    let top = null;
    for (const { x: px, z: pz, dx, dz, length, halfWidth, near, far } of nearPanel(x, z)) {
      const along = ((x - px) * dx + (z - pz) * dz) / length;
      const side = ((x - px) * dz - (z - pz) * dx + halfWidth) / (2 * halfWidth);
      if (along < 0 || along > 1 || side < 0 || side > 1) continue;
      const [a, b, c, d] = [near[0][1], near[1][1], far[0][1], far[1][1]];
      // Use the two triangles from the rendered surface rather than a second DEM lookup.
      const y = along + side <= 1 ? a + (c - a) * along + (b - a) * side :
        d + (b - d) * (1 - along) + (c - d) * (1 - side);
      top = top === null ? y : Math.max(y, top);
    }
    return top;
  }
  return { panels, heightAt };
}

export function addTelegraphSidewalks(group, panels, art) {
  if (!panels.length) return;
  const positions = [];
  const uvs = [];
  const indices = [];
  const vertex = ([x, y, z]) => {
    positions.push(x, y, z);
    uvs.push(x * 0.31, z * 0.31);
  };
  const quad = (a, b, c, d) => {
    const start = positions.length / 3;
    [a, b, c, d].forEach(vertex);
    indices.push(start, start + 2, start + 1, start + 1, start + 2, start + 3);
  };
  const foot = ([x, , z, base]) => [x, base, z];
  for (const { near: [a, b], far: [c, d] } of panels) {
    quad(a, b, c, d);
    quad(c, a, foot(c), foot(a));
    quad(b, d, foot(b), foot(d));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const sidewalk = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    color: 0xc5c2b6, map: art.indoor?.tile ?? null, normalMap: art.indoor?.tileNormal ?? null,
    normalScale: new THREE.Vector2(0.26, 0.26),
    roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1,
  }));
  sidewalk.name = 'Telegraph Avenue raised sidewalks';
  sidewalk.castShadow = sidewalk.receiveShadow = true;
  group.add(sidewalk);
}
