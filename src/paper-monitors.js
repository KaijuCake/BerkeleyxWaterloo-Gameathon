import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assetUrl } from './campus-materials.js';
import { attackMotion } from './enemy-animation.js';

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
    const prefix = side < 0 ? 'left_' : 'right_';
    const leaf = new THREE.Mesh(geometry, paper);
    leaf.name = prefix + (owl ? 'wing' : 'board');
    leaf.scale.set(owl ? 0.99 : 0.88, owl ? 0.49 : 1.23, 0.35);
    leaf.position.set(side * 0.40,0.06,0);
    leaf.rotation.z = side * (owl ? 0.48 : 0.17);
    group.add(leaf);
    const eyeSlit = new THREE.Mesh(gleam, eye);
    eyeSlit.name = prefix + 'eye';
    eyeSlit.position.set(side * 0.22,0.17,0.32);
    eyeSlit.rotation.z = side * 0.28;
    group.add(eyeSlit);
  }
  return { group, dispose() { geometry.dispose(); gleam.dispose(); paper.dispose(); eye.dispose(); } };
}

// Forma exports each feather, page and piece of trim as an independent mesh.
// Attach decorative pieces to the same joint as their wing or cover.
export function rigPaperMonitor(model, owl) {
  const hinges = [-1, 1].map(side => {
    const prefix = side < 0 ? 'left_' : 'right_';
    const parts = [];
    model.traverse(part => {
      if (part.isMesh && part.name.startsWith(prefix) && (!owl || /wing|feather/.test(part.name))) parts.push(part);
    });
    const joint = new THREE.Group();
    joint.name = prefix + (owl ? 'shoulder' : 'binding');
    joint.position.set(side * (owl ? 0.26 : 0.045), owl ? 0.21 : 0, owl ? 0 : -0.17);
    model.add(joint);
    for (const part of parts) joint.attach(part);
    return { joint, side };
  });
  return (pose) => {
    const { coil, reach } = attackMotion(pose);
    if (owl) {
      // Lift the wings to wind up, then beat them downward into a short diving peck.
      for (const { joint, side } of hinges) {
        joint.rotation.set(-0.17 * coil + 0.27 * reach, -side * reach * 0.31, side * (0.66 * coil - 0.85 * reach));
      }
      model.position.set(0, 0.16 * coil - 0.30 * reach, -0.12 * coil + 0.64 * reach);
      model.rotation.x = -0.24 * coil + 0.58 * reach;
    } else {
      // The covers open wide, then close around the spine in a forward book clap.
      for (const { joint, side } of hinges) joint.rotation.y = side * (0.41 * coil - 1.18 * reach);
      model.position.set(0, -0.07 * reach, -0.16 * coil + 0.44 * reach);
      model.rotation.x = -0.10 * coil + 0.23 * reach;
    }
  };
}

export function makePaperMonitors(scene) {
  const loader = new GLTFLoader();
  return monitors.map(({ id, name, tint }) => {
    const troop = new THREE.Group();
    troop.name = name;
    troop.visible = false;
    const owl = id === 'quill-owl';
    const fallback = foldedSilhouette(owl, tint);
    let animate = rigPaperMonitor(fallback.group, owl);
    troop.updateAttackPose = () => animate(troop.userData.stun ? null : troop.userData.attackPose);
    troop.add(fallback.group);
    scene.add(troop);
    loader.load(assetUrl('models/' + id + '.glb'), ({scene: model}) => {
      model.traverse(part => {
        if (!part.isMesh) return;
        part.castShadow = true;
        const material = part.material;
        material.emissive.copy(material.color);
        material.emissiveIntensity = part.name.endsWith('_eye') ? 1.65 : 0.26;
      });
      animate = rigPaperMonitor(model, owl);
      troop.add(model);
      troop.updateAttackPose();
      troop.remove(fallback.group);
      fallback.dispose();
    }, undefined, error => console.warn('Using folded silhouette for ' + name, error));
    return troop;
  });
}
