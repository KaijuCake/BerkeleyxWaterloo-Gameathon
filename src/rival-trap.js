import * as THREE from 'three';

export function makeRivalTrap(scene, map) {
  const pad = new THREE.Group();
  pad.name = 'Rival slowing trap';
  const amber = new THREE.MeshBasicMaterial({ color: 0xffb852, side: THREE.DoubleSide });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.14, 1.18, 0.055, 36),
    new THREE.MeshStandardMaterial({ color: 0x362e45, roughness: 0.88 }));
  pad.add(base);
  for (const radius of [0.43, 1.04]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.04, radius + 0.04, 36), amber);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.035;
    pad.add(ring);
  }
  for (let i = 0; i < 8; i++) {
    const tile = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.23), amber);
    const angle = i * Math.PI / 4;
    tile.position.set(Math.sin(angle) * 0.79, 0.039, Math.cos(angle) * 0.79);
    tile.rotation.y = angle;
    pad.add(tile);
  }
  pad.visible = false;
  scene.add(pad);
  let armed = false, slow = 0, age = 0;
  return {
    arm(point) {
      const y = map.heightAt(point.x, point.z);
      pad.position.set(point.x, y + 0.065, point.z);
      pad.rotation.set(Math.atan2(map.heightAt(point.x, point.z - 0.5) - map.heightAt(point.x, point.z + 0.5), 1),
        0, Math.atan2(map.heightAt(point.x + 0.5, point.z) - map.heightAt(point.x - 0.5, point.z), 1));
      armed = true; age = 0;
    },
    clear() { armed = false; slow = 0; pad.visible = false; },
    tick(dt, room, player, clearance) {
      slow = Math.max(0, slow - dt);
      age += dt;
      pad.visible = armed && !room;
      if (!pad.visible) return false;
      amber.color.setRGB(1, 0.53 + 0.18 * Math.sin(age * 4), 0.18);
      if (age < 1.2 || clearance > 0.23 || Math.hypot(player.x - pad.position.x, player.z - pad.position.z) > 1.05) return false;
      armed = pad.visible = false;
      slow = 2.8;
      return true;
    },
    get slow() { return slow; },
    get armed() { return armed; },
  };
}
