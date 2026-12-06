import * as THREE from 'three';
import { readingWindows, nightSky } from './glazing.js';
import { smooth } from './cues.js';

export const lampSite = { x: -148, z: 184 };
const amber = 0xffcc8c;
const warm = 0xffdeb0;

// Fixture centres come from the Forma meshes. Only the nearest two contribute real light.
export function createFixtures(scene, map, detailed = true) {
  const outside = new THREE.Group();
  outside.name = 'Campus light fixtures';
  scene.add(outside);
  const sky = detailed ? nightSky(scene) : null;
  const amberColor = new THREE.Color(amber);
  const candidates = [];
  const pools = [0, 1].map(() => {
    const light = new THREE.PointLight(amber, 0, 18, 2);
    light.name = 'Local practical light';
    scene.add(light);
    return light;
  });
  const locator = (name) => map.landmarks.find((p) => p.name === name);
  const gate = locator('Sather Gate');
  const tower = locator('Campanile');
  const point = (x, h, z) => new THREE.Vector3(x, map.heightAt(x, z) + h, z);
  const gateAngle = detailed ? 0.168 : 0;
  for (const side of [-1, 1]) {
    const offset = side * (detailed ? 5.55 : 3.8);
    const p = new THREE.Vector3(
      gate.x + offset * Math.cos(gateAngle),
      map.heightAt(gate.x, gate.z) + (detailed ? 6.77 : 5.94),
      gate.z - offset * Math.sin(gateAngle),
    );
    candidates.push({ position: p, kind: 'gate', strength: 195, reach: 19 });
  }
  function mesh(parent, geo, material, x, y, z) {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  const glow = new THREE.MeshBasicMaterial({ color: warm, transparent: true, opacity: 0, depthWrite: false });
  for (const f of candidates) {
    const p = f.position;
    mesh(outside, new THREE.SphereGeometry(detailed ? 0.3 : 0.25, 14, 10), glow, p.x, p.y, p.z);
  }
  // Illuminate the existing glass on the detailed gate without recoloring its bronze.
  const gateGlass =
    map.group.getObjectByName('Sather Gate')?.children.filter((m) => m.material?.name === 'lamp_glass') ?? [];
  const originalGlass = gateGlass.map((m) => m.material);
  for (const m of gateGlass) m.material = m.material.clone();

  let lampGlass, dial;
  if (detailed) {
    const post = new THREE.Group();
    post.position.copy(point(lampSite.x, 0, lampSite.z));
    outside.add(post);
    const metal = new THREE.MeshStandardMaterial({ color: 0x3a413e, metalness: 0.62, roughness: 0.49 });
    const cylinder = (r1, r2, h, y) => mesh(post, new THREE.CylinderGeometry(r1, r2, h, 16), metal, 0, y, 0);
    cylinder(0.26, 0.33, 0.38, 0.19);
    cylinder(0.13, 0.21, 0.85, 0.8);
    cylinder(0.074, 0.12, 3.6, 2.98);
    cylinder(0.27, 0.13, 0.2, 4.83);
    lampGlass = new THREE.MeshStandardMaterial({
      color: 0xe3d9c4,
      emissive: amber,
      emissiveIntensity: 0,
      roughness: 0.36,
    });
    mesh(post, new THREE.SphereGeometry(0.31, 20, 16), lampGlass, 0, 5.14, 0).scale.y = 1.32;
    cylinder(0.18, 0.31, 0.15, 5.51);
    candidates.push({
      position: post.position.clone().add(new THREE.Vector3(0, 5.05, 0)),
      kind: 'street',
      strength: 215,
      reach: 20,
    });
    // The dial sits just behind the original hands and hour marks.
    dial = new THREE.MeshBasicMaterial({ color: 0xffe8bc, transparent: true, depthWrite: false });
    const base = point(tower.x, 64.91, tower.z);
    for (let i = 0; i < 4; i++) {
      const angle = 0.268 + (i * Math.PI) / 2;
      mesh(
        outside,
        new THREE.CircleGeometry(1.97, 48),
        dial,
        base.x + 4.543 * Math.sin(angle),
        base.y,
        base.z + 4.543 * Math.cos(angle),
      ).rotation.y = angle;
    }
    const entry = new THREE.Vector3(-19.1, map.heightAt(-19.1, -79.05) + 2.8, -79.05);
    candidates.push({ position: entry, kind: 'door', strength: 42, reach: 10 });
  }
  const rooms = new WeakMap();
  let lastRoom;
  function roomDetails(room) {
    if (rooms.has(room.group)) return rooms.get(room.group);
    const sources = [],
      originals = [];
    let windows;
    for (const obj of room.group.children) {
      if (obj.isAmbientLight || obj.isPointLight) originals.push([obj, obj.intensity]);
    }
    if (room.entry.plan.name === 'Doe Library') {
      windows = readingWindows(room);
      scene.add(windows);
      const add = (x, y, z, kind, strength, reach) =>
        sources.push({
          position: new THREE.Vector3(x + room.origin.x, y + room.origin.y, z + room.origin.z),
          kind,
          strength,
          reach,
        });
      for (const [kind, x, z, , y = 0] of room.spec.props) {
        if (kind === 'lamp') add(x, y + 0.27, z, 'desk', 5, 4.3);
        if (kind === 'study') {
          add(x, 1.28, z, 'desk', 7.6, 6.5);
        }
      }
      for (const x of [-0.24, 0, 0.24])
        add(x * room.spec.width, 4.5, -room.spec.depth / 2 + 3.4, 'window', 58, 19);
    }
    const details = { sources, originals, windows };
    rooms.set(room.group, details);
    return details;
  }
  function restoreRoom() {
    if (lastRoom) for (const [light, intensity] of lastRoom.originals) light.intensity = intensity;
    if (lastRoom?.windows) lastRoom.windows.visible = false;
    lastRoom = null;
  }
  function update({ enabled, room, focus, night, skyMix = night, gateLevel = night, streetPower = 1 }) {
    outside.visible = enabled && !room;
    if (sky) {
      sky.visible = enabled && !room && skyMix > 0;
      sky.material.uniforms.amount.value = skyMix;
    }
    const indoor = enabled && room ? roomDetails(room) : null;
    if (lastRoom !== indoor) {
      restoreRoom();
      lastRoom = indoor;
    }
    if (indoor?.windows) {
      indoor.windows.visible = true;
      indoor.windows.material.uniforms.evening.value = night;
    }
    if (indoor)
      for (const [light, original] of indoor.originals) {
        light.intensity = original * (light.isAmbientLight ? 0.68 - 0.34 * night : 0.78 - 0.46 * night);
      }
    for (let i = 0; i < gateGlass.length; i++) {
      const mat = gateGlass[i].material;
      mat.emissive.copy(originalGlass[i].emissive);
      if (enabled) mat.emissive.lerp(amberColor, gateLevel);
      mat.emissiveIntensity = enabled
        ? originalGlass[i].emissiveIntensity + night * 0.8
        : originalGlass[i].emissiveIntensity;
    }
    glow.opacity = gateLevel;
    if (dial) dial.opacity = 0.82 * night;
    if (lampGlass) lampGlass.emissiveIntensity = 2.5 * night * streetPower;
    // Compare squared distances in place to avoid sorting the floor's furniture each frame.
    let first = null,
      second = null,
      min = Infinity,
      next = Infinity;
    if (enabled)
      for (const source of indoor?.sources ?? candidates) {
        if (source.kind === 'window' ? night >= 0.999 : (source.kind === 'gate' ? gateLevel : night) <= 0.001)
          continue;
        const d = source.position.distanceToSquared(focus);
        if (d > (source.reach + 12) ** 2) continue;
        if (d < min) {
          second = first;
          next = min;
          first = source;
          min = d;
        } else if (d < next) {
          second = source;
          next = d;
        }
      }
    for (let i = 0; i < pools.length; i++) {
      const light = pools[i],
        f = i ? second : first;
      light.visible = Boolean(f);
      if (!f) {
        light.intensity = 0;
        continue;
      }
      const level =
        f.kind === 'window'
          ? 1 - night
          : f.kind === 'gate'
            ? gateLevel
            : night * (f.kind === 'street' ? streetPower : 1);
      const fade = 1 - smooth(f.reach + 5, f.reach + 12, Math.sqrt(i ? next : min));
      light.position.copy(f.position);
      light.color.set(f.kind === 'window' ? 0xffe4be : amber);
      light.distance = f.reach;
      light.intensity = f.strength * level * fade;
    }
  }
  return { update };
}
