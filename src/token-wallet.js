import * as THREE from 'three';
import tokenFace from './assets/campus-token.png';

export function createTokenMarker() {
  const face = new THREE.TextureLoader().load(tokenFace);
  face.colorSpace = THREE.SRGBColorSpace;
  const stamp = new THREE.MeshBasicMaterial({ map: face, toneMapped: false });
  const edge = new THREE.MeshStandardMaterial({ color: 0xc38739, roughness: 0.36, metalness: 0.48 });
  const geometry = new THREE.CylinderGeometry(0.31, 0.31, 0.075, 48);
  geometry.rotateX(Math.PI / 2);
  geometry.rotateZ(Math.PI / 2);
  return new THREE.Mesh(geometry, [edge, stamp, stamp]);
}

export function createTokenWallet({ amount, gain, layer, camera }) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const projected = new THREE.Vector3();
  let lastBalance = 0;
  let lastEarned = 0;
  let receipt;
  function collect(value, origin) {
    receipt?.cancel();
    gain.textContent = '+' + value;
    receipt = gain.animate([{ opacity: 1 }, { opacity: 1, offset: 0.78 }, { opacity: 0 }],
      { duration: 1700, fill: 'both' });
    layer.replaceChildren();
    if (motion.matches) return;
    const bounds = layer.getBoundingClientRect();
    const badge = amount.parentElement.getBoundingClientRect();
    const endX = badge.left - bounds.left + 16, endY = badge.top - bounds.top + badge.height / 2;
    let x = bounds.width * 0.52, y = bounds.height * 0.54;
    if (origin) {
      projected.copy(origin).project(camera);
      if (Math.abs(projected.x) <= 1 && Math.abs(projected.y) <= 1 && Math.abs(projected.z) <= 1) {
        x = (1 + projected.x) * bounds.width / 2;
        y = (1 - projected.y) * bounds.height / 2;
      }
    }
    const count = Math.min(5, Math.ceil(value / 3));
    for (let i = 0; i < count; i++) {
      const coin = document.createElement('i');
      layer.append(coin);
      const fan = i - (count - 1) / 2;
      const pose = (px, py, size, angle) =>
        `translate(${px - 16}px, ${py - 16}px) rotate(${angle}deg) scale(${size})`;
      const flight = coin.animate([
        { transform: pose(x, y, 0.45, fan * 12), opacity: 0 },
        { transform: pose(x + fan * 20, y - 34, 1, fan * 16), opacity: 1, offset: 0.2 },
        { transform: pose(x + fan * 25, y - 49, 1.08, fan * 9), opacity: 1, offset: 0.38 },
        { transform: pose(endX, endY, 0.55, 0), opacity: 0.9 },
      ], { duration: 660, delay: i * 44, easing: 'ease-in-out', fill: 'both' });
      flight.onfinish = () => coin.remove();
    }
  }
  return (run, origin) => {
    if (lastBalance !== run.wallet) {
      amount.textContent = String(run.wallet);
      lastBalance = run.wallet;
    }
    const earned = run.wallet + run.spent;
    if (earned > lastEarned) collect(earned - lastEarned, origin);
    lastEarned = earned;
  };
}
