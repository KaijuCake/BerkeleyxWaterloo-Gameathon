export const PLAYER_RADIUS = 0.56;

function touchesRing(ring, x, z, radiusSquared) {
  let inside = false;
  let nearEdge = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j];
    const [bx, bz] = ring[i];
    const dx = bx - ax;
    const dz = bz - az;
    if ((az > z) !== (bz > z) && x < ax + dx * (z - az) / dz) inside = !inside;
    const lengthSquared = dx * dx + dz * dz;
    if (radiusSquared === 0 || lengthSquared === 0) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSquared));
    const offsetX = x - (ax + dx * t);
    const offsetZ = z - (az + dz * t);
    if (offsetX * offsetX + offsetZ * offsetZ < radiusSquared) nearEdge = true;
  }
  return { inside, nearEdge };
}

export function footprintBlocks(building, x, z, radius = 0, y = null) {
  const [west, north, east, south] = building.bounds;
  if (x < west - radius || x > east + radius || z < north - radius || z > south + radius) return false;
  if (y !== null && (y < building.floor - radius || y > building.roof + radius)) return false;

  const radiusSquared = radius * radius;
  const exterior = touchesRing(building.rings[0], x, z, radiusSquared);
  if (exterior.nearEdge) return true;
  if (!exterior.inside) return false;
  for (let i = 1; i < building.rings.length; i++) {
    const hole = touchesRing(building.rings[i], x, z, radiusSquared);
    if (hole.inside) return hole.nearEdge;
  }
  return true;
}

export function moveOnGround(position, dx, dz, map, radius = PLAYER_RADIUS) {
  const [west, north, east, south] = map.bounds;
  const isOpen = (x, z) =>
    x >= west + radius && x <= east - radius && z >= north + radius && z <= south - radius &&
    !map.blocked(x, z, radius);

  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (radius / 2)));
  const stepX = dx / steps;
  const stepZ = dz / steps;
  for (let i = 0; i < steps; i++) {
    if (isOpen(position.x + stepX, position.z + stepZ)) {
      position.x += stepX;
      position.z += stepZ;
      continue;
    }
    if (stepX && isOpen(position.x + stepX, position.z)) position.x += stepX;
    if (stepZ && isOpen(position.x, position.z + stepZ)) position.z += stepZ;
  }
  position.y = map.heightAt(position.x, position.z);
}
