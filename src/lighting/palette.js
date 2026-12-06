import * as THREE from 'three';

const color = (value) => new THREE.Color(value);
const day = {
  sky: color(0xc5d7e0),
  fill: color(0xd2e2f4),
  ground: color(0x8d8172),
  key: color(0xffdda9),
};
const night = {
  sky: color(0x34465c),
  fill: color(0xb5c7df),
  ground: color(0x706868),
  key: color(0xb2c8de),
};
const mix = THREE.MathUtils.lerp;
export const afternoonSun = new THREE.Vector3(-183, 113, 91);

export function applyPalette({ scene, ambient, sun, renderer, beam }, skyMix, groundMix, indoors) {
  const s = skyMix,
    t = groundMix;
  scene.fog.color.copy(day.sky).lerp(night.sky, s);
  if (scene.background?.isColor) scene.background.copy(scene.fog.color);
  scene.backgroundIntensity = mix(0.82, 0.043, s);
  scene.environmentIntensity = mix(0.33, 0.075, s);
  if (scene.fog.isFogExp2) scene.fog.density = indoors ? 0.0003 : mix(0.00083, 0.0033, s);
  else {
    scene.fog.near = mix(410, 62, s);
    scene.fog.far = mix(1600, 410, s);
  }
  ambient.color.copy(day.fill).lerp(night.fill, t);
  ambient.groundColor.copy(day.ground).lerp(night.ground, t);
  ambient.intensity = indoors ? mix(0.65, 0.32, t) : mix(1.04, 0.56, t);
  sun.color.copy(day.key).lerp(night.key, t);
  sun.intensity = indoors ? mix(1.1, 0.15, t) : mix(2.9, 0.62, t);
  renderer.toneMappingExposure = mix(1.02, 0.94, t);
  if (beam) beam.intensity = indoors ? t * 1.3 : t * 2.3;
}
