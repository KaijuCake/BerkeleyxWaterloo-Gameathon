import { Box3, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export function createWeaponView(holder, player) {
  const fallback = [...holder.children];
  const loader = new GLTFLoader();
  const models = new Map();
  let equipped;
  let activeModel;
  const tips = new WeakMap();
  const tip = new Vector3();

  function show(id, model) {
    if (equipped !== id) return;
    activeModel?.removeFromParent();
    holder.add(model);
    activeModel = model;
    for (const part of fallback) part.visible = false;
  }

  return {
    attach() {
      const hand = player.weaponHand();
      if (holder.parent !== hand) {
        hand.add(holder);
        holder.position.set(0, 0, 0);
      }
    },
    tip() {
      return holder.localToWorld(tip.set(0, activeModel ? tips.get(activeModel) : 1.13, 0));
    },
    select(id) {
      if (equipped === id) return;
      equipped = id;
      activeModel?.removeFromParent();
      activeModel = null;
      for (const part of fallback) part.visible = true;
      if (!id || id === 'blade') return;
      if (!models.has(id)) {
        const url = new URL(`./weapons/${id}.glb`, document.baseURI).href;
        models.set(id, loader.loadAsync(url).then(({ scene }) => {
          scene.traverse((part) => {
            if (part.material?.isMeshStandardMaterial) {
              part.material.emissive.copy(part.material.color);
              part.material.emissiveIntensity = 0.22;
            }
          });
          tips.set(scene, new Box3().setFromObject(scene).max.y);
          return scene;
        }).catch((error) => {
          console.warn(`Could not load weapon model ${id}`, error);
          return null;
        }));
      }
      models.get(id).then((model) => {
        if (model) show(id, model);
      });
    },
  };
}
