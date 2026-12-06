import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { addLandmarks, makeLighting } from '../src/campus-scene.js';
import { INTERIOR_PLANS } from '../src/interior-plans.js';
import { createCampusLighting } from '../src/lighting/director.js';
import { createFlashlight } from '../src/lighting/flashlight.js';
import { crossing, createLampCue } from '../src/lighting/cues.js';

test('the rift cools the skyline before the path and recovers its gate lights', () => {
  assert.deepEqual(crossing(0), { sky: 0, ground: 0, gate: 1 });
  assert.deepEqual(crossing(1), { sky: 1, ground: 1, gate: 1 });
  assert(crossing(0.24).sky > 0 && crossing(0.24).ground === 0);
  assert(crossing(0.65).gate < 0.5);
});

test('a lamp cuts and returns once per loop and pauses on its current frame', () => {
  const lamp = createLampCue();
  lamp.start();
  lamp.update(0.5);
  lamp.start();
  assert(lamp.update(0.3).short);
  const dark = lamp.update(0.3);
  assert.equal(dark.power, 0);
  assert.deepEqual(lamp.update(0), dark);
  assert(lamp.update(1.3).relay);
  assert.equal(lamp.update(2).power, 1);
  lamp.start();
  assert.equal(lamp.update(1).active, false);
  lamp.reset();
  lamp.start();
  assert(lamp.update(1).short);
});

test('reduced-motion dimming is gradual and keeps the same sound timing', () => {
  const a = createLampCue(),
    b = createLampCue();
  a.start();
  b.start();
  const sharp = a.update(0.83),
    soft = b.update(0.83, true);
  assert.equal(sharp.short, soft.short);
  assert.equal(sharp.power, 0);
  assert(soft.power > 0.7 && soft.power < 1);
});

test('the flashlight follows the rendered view, lights rooms and respects manual control across camera changes', () => {
  const scene = new THREE.Scene(), renderer = { shadowMap: {} };
  const eye = new THREE.Vector3(3, 1.72, -5);
  const view = new THREE.PerspectiveCamera();
  let click, pressed = 'false', canToggle = true;
  const button = {
    addEventListener(event, fn) { if (event === 'click') click = fn; },
    setAttribute(key, value) { if (key === 'aria-pressed') pressed = value; },
  };
  const lamp = createFlashlight(scene, renderer, [button], () => canToggle, () => {});
  const beam = scene.getObjectByName('Player flashlight');
  view.position.copy(eye);
  lamp.update(view, eye, true, false, null, 0.1);
  assert.equal(beam.visible, false);
  lamp.update(view, eye, true, true, null, 0.1);
  assert.ok(beam.visible && beam.castShadow && beam.shadow.needsUpdate);
  assert.equal(pressed, 'true');
  assert.equal(beam.distance, 34);
  const direction = view.getWorldDirection(new THREE.Vector3());
  assert.ok(beam.target.position.clone().sub(view.position).normalize().distanceTo(direction) < 1e-6);
  click();
  lamp.update(view, eye, true, true, {}, 0.1);
  assert.equal(beam.visible, false);
  assert.equal(pressed, 'false');
  canToggle = false;
  lamp.toggle();
  assert.equal(beam.visible, false);
  canToggle = true;
  lamp.toggle();
  view.position.set(4, 3.1, 0);
  view.lookAt(1, 1.2, -9);
  lamp.update(view, eye, true, false, {}, 0.1);
  assert.equal(beam.distance, 19);
  assert.ok(beam.position.distanceTo(eye) < 0.25);
  assert.ok(beam.target.position.clone().sub(view.position).normalize().distanceTo(view.getWorldDirection(direction)) < 1e-6);
  lamp.update(view, eye, false, true, null, 0.1);
  assert.equal(beam.visible, false);
  lamp.update(view, eye, true, false, null, 0.1);
  assert.equal(beam.visible, true);
});

test('the campaign lights the authored gate and restores Doe lighting when the player exits', async () => {
  const asset = readFileSync(new URL('../public/models/landmarks.glb', import.meta.url));
  const model = await new GLTFLoader().parseAsync(asset.buffer.slice(asset.byteOffset, asset.byteOffset + asset.byteLength), '');
  const map = {
    group: new THREE.Group(), heightAt: () => 0,
    landmarks: [{ name: 'Sather Gate', x: 0, z: 0 }, { name: 'Campanile', x: 100, z: 0 }],
  };
  const scene = new THREE.Scene();
  const renderer = { shadowMap: {}, toneMappingExposure: 1 };
  const art = { masonry: {}, night: { value: 0 } };
  addLandmarks(map, model.scene, art);
  scene.add(map.group);
  const lighting = makeLighting(scene, null, renderer, map);
  const director = createCampusLighting({ scene, map, renderer, ...lighting, art });
  const focus = new THREE.Vector3();
  const glass = map.group.getObjectByName('Sather Gate').children.find(mesh => mesh.material.name === 'lamp_glass');
  director.update({ focus });
  const daytime = glass.material.emissiveIntensity;
  director.update({ focus, fraction: 0.5 });
  assert.equal(art.night.value, crossing(0.5).sky);
  director.update({ focus, night: true });
  assert.ok(glass.material.emissiveIntensity > daytime);
  assert.equal(scene.children.filter(obj => obj.isPointLight && obj.visible).length, 2);

  const plan = INTERIOR_PLANS.find(p => p.name === 'Doe Library');
  const room = { entry: { plan }, spec: plan.levels[0], group: new THREE.Group(), origin: focus };
  const fill = new THREE.AmbientLight(0xffffff, 1);
  room.group.add(fill);
  director.update({ focus, room, night: true });
  assert.ok(fill.intensity < 1);
  assert.equal(scene.getObjectByName('Campus light fixtures').visible, false);
  director.update({ focus });
  assert.equal(fill.intensity, 1);
  assert.equal(glass.material.emissiveIntensity, daytime);
  assert.equal(art.night.value, 0);
});
