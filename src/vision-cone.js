import * as THREE from 'three';

export const monitorVision = {
  'Quill Owl': { range: 13, sneakRange: 7, halfAngle: Math.PI / 7, color: 0xc3a1ff },
  'Folio Warden': { range: 8, sneakRange: 4.5, halfAngle: Math.PI / 4, color: 0xffc56f },
};

export const shadowVision = [
  { range: 14, sneakRange: 7, halfAngle: Math.PI / 5, color: 0xc9a6ed },
  { range: 11, sneakRange: 6, halfAngle: Math.PI / 4, color: 0x8ccdce },
  { range: 16, sneakRange: 8, halfAngle: Math.PI / 7, color: 0xe7abc6 },
];

export function clearGroundSight(from, to, world) {
  const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.38));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = from.x + (to.x - from.x) * t, z = from.z + (to.z - from.z) * t;
    if (world.opaque(x, z) || world.height(x, z) + 0.06 > from.y + (to.y - from.y) * t) return false;
  }
  return true;
}

function coneReach(point, eye, dx, dz, range, world) {
  const steps = Math.max(1, Math.ceil(range / 0.48));
  for (let i = 1; i <= steps; i++) {
    const r = range * i / steps;
    const x = point.x + dx * r, z = point.z + dz * r;
    if (world.opaque(x, z) || world.height(x, z) > eye + r * 0.14) return range * (i - 1) / steps;
  }
  return range;
}

export function monitorSees(point, yaw, player, sneaking, profile, world) {
  const dx = player.x - point.x, dz = player.z - point.z;
  const dist = Math.hypot(dx, dz);
  const range = sneaking ? profile.sneakRange : profile.range;
  if (dist > range || (dist > 0.01 && (dx * Math.sin(yaw) + dz * Math.cos(yaw)) < dist * Math.cos(profile.halfAngle))) return false;
  if (!world.clearSight(point, player)) return false;
  return dist < 0.01 || dist <= coneReach(point, point.y, dx / dist, dz / dist, range, world);
}

export function createVisionCone(name, rays = 24, rings = 8) {
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array((rays + 1) * (rings + 1) * 3), 3);
  positions.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', positions);
  const indices = [], outlineIndices = [];
  for (let ray = 0; ray < rays; ray++) {
    for (let i = 0; i < rings; i++) {
      const a = ray * (rings + 1) + i, b = a + rings + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
      if (ray === 0) outlineIndices.push(a, a + 1);
      if (ray === rays - 1) outlineIndices.push(b, b + 1);
      if (i === rings - 1) outlineIndices.push(a + 1, b + 1);
    }
  }
  geometry.setIndex(indices);
  const cone = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  const outlineGeometry = new THREE.BufferGeometry();
  outlineGeometry.setAttribute('position', positions);
  outlineGeometry.setIndex(outlineIndices);
  const outline = new THREE.LineSegments(outlineGeometry,
    new THREE.LineBasicMaterial({ transparent: true, opacity: 0.61, depthWrite: false }));
  outline.frustumCulled = false;
  cone.add(outline);
  cone.name = name;
  cone.frustumCulled = false;
  cone.visible = false;
  let sinceUpdate = 1;
  let lastRange = 0;
  return {
    mesh: cone,
    update(visible, elapsed, point, yaw, eye, range, halfAngle, color, world) {
      const wasVisible = cone.visible;
      cone.visible = visible;
      if (!visible) return;
      sinceUpdate += elapsed;
      if (wasVisible && sinceUpdate < 0.10 && range === lastRange) return;
      sinceUpdate = 0;
      lastRange = range;
      cone.material.color.set(color);
      outline.material.color.copy(cone.material.color);
      for (let ray = 0; ray <= rays; ray++) {
        const angle = yaw - halfAngle + ray * 2 * halfAngle / rays;
        const dx = Math.sin(angle), dz = Math.cos(angle);
        const reach = coneReach(point, eye, dx, dz, range, world);
        for (let i = 0; i <= rings; i++) {
          const x = point.x + dx * reach * i / rings, z = point.z + dz * reach * i / rings;
          positions.setXYZ(ray * (rings + 1) + i, x, world.height(x, z) + 0.075, z);
        }
      }
      positions.needsUpdate = true;
    },
  };
}
