import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { assetUrl } from './campus-materials.js';

const loaded = new Map();
const loader = new GLTFLoader();
const enamel = new THREE.MeshStandardMaterial({ color: 0x275c73, roughness: 0.58 });
const gold = new THREE.MeshStandardMaterial({ color: 0xf7c462, emissive: 0xb7751e, emissiveIntensity: 0.36 });
const caseShape = new THREE.BoxGeometry(1.66, 0.66, 0.96);
const capShape = new THREE.BoxGeometry(1.71, 0.20, 1.0);
const coinShape = new THREE.CylinderGeometry(0.44, 0.44, 0.11, 16).rotateX(Math.PI / 2);
const pivot = new THREE.Vector3(0, 0.71, -0.48);

// Merge by finish, keeping the hinged lid as a separate assembly.
function loadReward(id) {
  if (loaded.has(id)) return loaded.get(id);
  const promise = loader.loadAsync(assetUrl('models/' + id + '.glb')).then(({ scene }) => {
    const fixed = new THREE.Group(), hinged = new THREE.Group();
    const batches = new Map([[fixed, new Map()], [hinged, new Map()]]);
    scene.updateMatrixWorld(true);
    scene.traverse(part => {
      if (!part.isMesh) return;
      const moving = part.name.startsWith('lid_');
      const batch = batches.get(moving ? hinged : fixed);
      const geometry = part.geometry.clone().applyMatrix4(part.matrixWorld);
      if (moving) geometry.translate(-pivot.x, -pivot.y, -pivot.z);
      const material = part.material;
      material.emissive.copy(material.color);
      material.emissiveIntensity = id === 'tower-token' ? 0.62 : 0.17;
      if (!batch.has(material)) batch.set(material, []);
      batch.get(material).push(geometry);
    });
    for (const [assembly, batch] of batches) {
      for (const [material, pieces] of batch) {
        const mesh = new THREE.Mesh(mergeGeometries(pieces), material);
        mesh.castShadow = mesh.receiveShadow = id !== 'tower-token';
        assembly.add(mesh);
        for (const piece of pieces) piece.dispose();
      }
    }
    return { fixed, hinged };
  }).catch(error => {
    console.warn('Using the fallback model for ' + id, error);
    return null;
  });
  loaded.set(id, promise);
  return promise;
}

export function createBonusChest() {
  const group = new THREE.Group(), lid = new THREE.Group();
  group.name = 'Campus field case';
  lid.position.copy(pivot);
  const base = new THREE.Mesh(caseShape, enamel);
  base.position.y = 0.38;
  const cap = new THREE.Mesh(capShape, gold);
  cap.position.set(0, 0.10, 0.48);
  group.add(base, lid);
  lid.add(cap);
  group.userData.lid = lid;
  loadReward('bonus-field-case').then(model => {
    if (!model) return;
    base.removeFromParent();
    cap.removeFromParent();
    group.add(model.fixed.clone());
    lid.add(model.hinged.clone());
  });
  return group;
}

export function createCampusTokenPickup() {
  const group = new THREE.Group();
  group.name = 'Campanile token';
  const placeholder = new THREE.Mesh(coinShape, gold);
  group.add(placeholder);
  loadReward('tower-token').then(model => {
    if (!model) return;
    placeholder.removeFromParent();
    group.add(model.fixed.clone());
  });
  return group;
}
