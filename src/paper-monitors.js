import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assetUrl } from './campus-materials.js';

const monitors = [
  { id: 'quill-owl', name: 'Quill Owl', tint: 0xb395d5 },
  { id: 'folio-warden', name: 'Folio Warden', tint: 0xb35a5d },
];

function foldedSilhouette(owl, tint) {
  const group = new THREE.Group();
  const paper = new THREE.MeshStandardMaterial({ color: tint, flatShading: true, emissive: tint, emissiveIntensity: 0.18 });
  const eye = new THREE.MeshBasicMaterial({ color: 0xffc965 });
  const geometry = owl ? new THREE.OctahedronGeometry(1) : new THREE.BoxGeometry();
  const gleam = new THREE.BoxGeometry(0.32, 0.095, 0.10);
  for (const side of [-1,1]) {
    const leaf = new THREE.Mesh(geometry, paper);
    leaf.scale.set(owl ? 0.99 : 0.88, owl ? 0.49 : 1.23, 0.35);
    leaf.position.set(side * 0.40,0.06,0);
    leaf.rotation.z = side * (owl ? 0.48 : 0.17);
    group.add(leaf);
    const eyeSlit = new THREE.Mesh(gleam, eye);
    eyeSlit.position.set(side * 0.22,0.17,0.32);
    eyeSlit.rotation.z = side * 0.28;
    group.add(eyeSlit);
  }
  return { group, dispose() { geometry.dispose(); gleam.dispose(); paper.dispose(); eye.dispose(); } };
}

export function makePaperMonitors(scene) {
  const loader = new GLTFLoader();
  return monitors.map(({ id, name, tint }) => {
    const troop = new THREE.Group();
    troop.name = name;
    troop.visible = false;
    const fallback = foldedSilhouette(id === 'quill-owl', tint);
    troop.add(fallback.group);
    scene.add(troop);
    loader.load(assetUrl('models/' + id + '.glb'), ({scene: model}) => {
      model.traverse(part => {
        if (!part.isMesh) return;
        const material = part.material;
        material.emissive.copy(material.color);
        material.emissiveIntensity = part.name.endsWith('_eye') ? 1.65 : 0.26;
      });
      troop.add(model);
      troop.remove(fallback.group);
      fallback.dispose();
    }, undefined, error => console.warn('Using folded silhouette for ' + name, error));
    return troop;
  });
}
