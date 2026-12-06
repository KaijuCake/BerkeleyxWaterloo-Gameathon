import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const finish = (color, roughness = 0.8, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });
const wood = finish(0x8b5636);
const frame = finish(0x303d42, 0.62, 0.3);
const brass = finish(0xe8b64f, 0.4, 0.42);
const paper = finish(0xffe9bc);
const blue = finish(0x517cac);
const burgundy = finish(0x9d3c44);
const glass = new THREE.MeshStandardMaterial({
  color: 0x52bbcc, emissive: 0x13596f, emissiveIntensity: 0.52, roughness: 0.22, metalness: 0.28,
});
const soil = finish(0x574639);
const leaf = finish(0x627949);

const builders = {
  'key-glade'(p) {
    for (const x of [-0.69, 0.69]) {
      for (const z of [-0.21, 0.23]) p.box(frame, x, 0.22, z, 0.09, 0.56, 0.12);
      p.box(frame, x, 0.70, -0.23, 0.09, 0.51, 0.11);
      p.box(frame, x, 0.55, 0, 0.1, 0.06, 0.58);
    }
    for (const z of [-0.17, 0, 0.17]) p.box(wood, 0, 0.48, z, 1.74, 0.075, 0.15);
    for (const y of [0.73, 0.9]) p.box(wood, 0, y, -0.18, 1.74, 0.135, 0.075);
  },
  notes(p) {
    for (const x of [-0.53, 0.53]) {
      for (const z of [-0.28, 0.28]) p.box(frame, x, 0.29, z, 0.07, 0.68, 0.07);
      p.box(frame, x, 0.24, 0, 0.08, 0.055, 0.56);
    }
    p.box(wood, 0, 0.65, 0, 1.35, 0.12, 0.76);
    p.box(brass, 0, 0.65, 0.386, 0.92, 0.026, 0.016);
    for (const { x, z, angle, cover } of [
      { x: -0.32, z: -0.06, angle: -0.27, cover: blue },
      { x: 0.32, z: 0.035, angle: 0.22, cover: burgundy },
    ]) {
      p.box(cover, x, 0.735, z, 0.5, 0.045, 0.48, angle);
      p.box(paper, x, 0.782, z, 0.48, 0.06, 0.45, angle);
      p.box(cover, x, 0.824, z, 0.5, 0.028, 0.48, angle);
      p.box(paper, x, 0.845, z, 0.24, 0.012, 0.09, angle);
      for (const offset of [-0.15, 0, 0.15]) {
        p.box(brass, x - 0.22 * Math.cos(angle) + offset * Math.sin(angle), 0.847,
          z + 0.22 * Math.sin(angle) + offset * Math.cos(angle), 0.07, 0.018, 0.035, angle);
      }
    }
  },
  photo(p) {
    for (const [x, z] of [[-0.44, 0.33], [0.44, 0.33], [0, -0.51]]) {
      p.rod(frame, [x, -0.01, z], [x * 0.12, 1.05, z * 0.12], 0.046);
      p.box(brass, x, 0.02, z, 0.125, 0.08, 0.13);
    }
    p.box(brass, 0, 1.05, 0, 0.24, 0.09, 0.25);
    p.box(frame, 0, 1.31, 0, 0.72, 0.42, 0.33);
    p.box(brass, 0, 1.50, 0.006, 0.72, 0.065, 0.34);
    p.box(frame, -0.06, 1.553, -0.045, 0.22, 0.09, 0.23);
    p.box(paper, 0.25, 1.43, 0.174, 0.13, 0.07, 0.026);
    p.rod(frame, [-0.045, 1.30, 0.14], [-0.045, 1.30, 0.43], 0.205, 18);
    p.rod(brass, [-0.045, 1.30, 0.41], [-0.045, 1.30, 0.47], 0.207, 18);
    p.rod(glass, [-0.045, 1.30, 0.466], [-0.045, 1.30, 0.482], 0.164, 18);
    p.box(glass, 0, 1.32, -0.17, 0.37, 0.21, 0.018);
  },
  finder(p) {
    p.box(frame, 0, 0.027, 0, 0.65, 0.15, 0.53);
    p.box(frame, 0, 0.46, 0, 0.21, 0.83, 0.19);
    p.box(brass, 0, 0.77, 0, 0.26, 0.065, 0.24);
    p.box(blue, 0, 1.03, 0, 0.61, 0.5, 0.37);
    p.box(frame, 0, 1.075, 0.195, 0.49, 0.33, 0.05);
    for (let index = 0; index < 4; index++) {
      const height = 0.06 + 0.06 * index;
      p.box(glass, -0.152 + 0.097 * index, 0.95 + height / 2, 0.225, 0.054, height, 0.025);
    }
    p.box(brass, -0.13, 0.84, 0.2, 0.13, 0.055, 0.075);
    p.rod(frame, [0.21, 1.24, -0.12], [0.29, 1.53, -0.12], 0.027);
    p.part(new THREE.SphereGeometry(0.048, 8, 5), brass, 0.29, 1.53, -0.12);
  },
  bud(p) {
    p.part(new THREE.CylinderGeometry(0.46, 0.53, 0.1, 10), soil, 0, 0.02, 0);
    for (const [x, z, tilt] of [[-0.30, -0.11, 0.45], [-0.21, 0.16, -0.34], [0.27, -0.13, -0.35], [0.14, 0.26, 0.27], [-0.02, -0.28, 0.42]]) {
      for (const side of [-1, 1]) {
        p.part(new THREE.ConeGeometry(0.045, 0.25, 3), leaf, x + side * 0.035, 0.14, z, 0, tilt + side * 0.34);
      }
    }
    const shell = new THREE.SphereGeometry(1, 10, 6).scale(0.125, 0.105, 0.09);
    p.part(shell, paper, -0.08, 0.18, 0.06);
    p.rod(paper, [-0.052, 0.174, 0.063], [0.14, 0.145, 0.091], 0.054, 10);
    p.part(new THREE.SphereGeometry(1, 8, 5).scale(0.072, 0.054, 0.044), frame, -0.088, 0.19, 0.126);
  },
};

export function makeGladeProp(id) {
  if (!Object.hasOwn(builders, id)) return null;
  const parts = new Map();
  const group = new THREE.Group();
  group.name = `${id}-prop`;
  function part(geometry, material, x, y, z, yaw = 0, roll = 0) {
    geometry.rotateY(yaw).rotateZ(roll).translate(x, y, z);
    if (!parts.has(material)) parts.set(material, []);
    parts.get(material).push(geometry);
  }
  const box = (material, x, y, z, width, height, depth, yaw = 0) =>
    part(new THREE.BoxGeometry(width, height, depth), material, x, y, z, yaw);
  function rod(material, start, end, radius, sides = 6) {
    const from = new THREE.Vector3(...start);
    const to = new THREE.Vector3(...end);
    const axis = to.clone().sub(from);
    const midpoint = from.lerp(to, 0.5);
    const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize());
    const geometry = new THREE.CylinderGeometry(radius, radius, axis.length(), sides);
    geometry.applyQuaternion(rotation);
    part(geometry, material, midpoint.x, midpoint.y, midpoint.z);
  }
  builders[id]({ part, box, rod });
  for (const [material, geometries] of parts) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    for (const geometry of geometries) geometry.dispose();
  }
  return group;
}
