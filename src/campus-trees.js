import * as THREE from 'three';

function randomFrom(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function makeTrees(points, heightAt, art) {
  const group = new THREE.Group();
  group.name = 'Campus vegetation';
  if (!points.length) return group;

  const branches = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.53, 1, 1, 7),
    new THREE.MeshStandardMaterial({
      color: art.bark ? 0xb7a28c : 0x554436, map: art.bark, roughness: 0.95,
    }), points.length * 7);
  const leafMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: art.leaves, alphaTest: art.leaves ? 0.48 : 0,
    side: THREE.DoubleSide, roughness: 0.89,
  });
  const card = art.leaves ? new THREE.PlaneGeometry(1, 1) : new THREE.IcosahedronGeometry(0.55, 1);
  const cardCount = art.leaves ? 68 : 11;
  const crown = new THREE.InstancedMesh(card, leafMaterial, points.length * cardCount);
  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const direction = new THREE.Vector3();
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const tint = new THREE.Color();
  let branchCount = 0;
  let crownCount = 0;

  function limb(start, end, radius) {
    direction.subVectors(end, start);
    dummy.position.copy(start).lerp(end, 0.5);
    dummy.quaternion.setFromUnitVectors(up, direction.clone().normalize());
    dummy.scale.set(radius, direction.length(), radius);
    dummy.updateMatrix();
    branches.setMatrixAt(branchCount++, dummy.matrix);
  }

  for (const [x, z, woodland, plane] of points) {
    const random = randomFrom(Math.floor(x * 971 + z * 3779));
    const ground = heightAt(x, z) - 0.17;
    const tall = (plane ? 7.7 + random() * 1.9 : 6.8 + random() * 7.6) * woodland;
    const spread = (plane ? 3.1 + random() * 1.7 : 2.7 + random() * 3.2) * woodland;
    const bias = random() * 2 * Math.PI;
    const leanX = (random() - 0.5) * tall * 0.13;
    const leanZ = (random() - 0.5) * tall * 0.13;
    from.set(x, ground, z);
    to.set(x + leanX, ground + tall * 0.82, z + leanZ);
    limb(from, to, tall * (plane ? 0.056 : 0.052));

    for (let side = 0; side < 6; side++) {
      const angle = bias + side * Math.PI / 3 + (random() - 0.5) * 0.45;
      from.set(x + leanX * 0.59, ground + tall * ((plane ? 0.55 : 0.40) + random() * 0.14), z + leanZ * 0.59);
      const reach = spread * (0.58 + random() * 0.37);
      to.set(x + Math.cos(angle) * reach + leanX, ground + tall * ((plane ? 0.75 : 0.65) + random() * 0.18),
        z + Math.sin(angle) * reach + leanZ);
      limb(from, to, tall * ((plane ? 0.028 : 0.015) + random() * 0.012));
    }

    const tone = random();
    for (let i = 0; i < cardCount; i++) {
      const azimuth = bias + random() * 2 * Math.PI;
      const height = 2 * random() - 1;
      const radial = Math.sqrt(1 - height * height) * (0.30 + 0.77 * Math.sqrt(random()));
      dummy.position.set(x + leanX + spread * Math.cos(azimuth) * radial,
        ground + tall * ((plane ? 0.86 : 0.78) + (plane ? 0.14 : 0.26) * height), z + leanZ + spread * Math.sin(azimuth) * radial);
      dummy.rotation.set((random() - 0.5) * 2.9, azimuth, random() * 2 * Math.PI);
      const size = spread * (0.39 + 0.24 * random());
      dummy.scale.set(size, size * (0.75 + random() * 0.55), size);
      dummy.updateMatrix();
      tint.setHSL(0.22 + tone * 0.075, 0.22 + random() * 0.18, 0.23 + 0.13 * random() + 0.09 * (height + 1));
      crown.setColorAt(crownCount, tint);
      crown.setMatrixAt(crownCount++, dummy.matrix);
    }
  }

  branches.castShadow = branches.receiveShadow = true;
  crown.castShadow = crown.receiveShadow = true;
  group.add(branches, crown);
  return group;
}
