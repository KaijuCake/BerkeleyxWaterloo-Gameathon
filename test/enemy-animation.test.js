import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { rigPaperMonitor } from '../src/paper-monitors.js';
import { makeRivalAvatar } from '../src/rival-avatar.js';
import { makeTagScare } from '../src/tag-scare.js';
import { createTutorialWorld, poseShadow, shadowAttack } from '../src/tutorial-world.js';

const windup = { phase: 'windup', progress: 0.70 };
const strike = { phase: 'strike', progress: 0 };
const recovered = { phase: 'recovery', progress: 1 };

test('the opposing mascot chases and appears in the tag scare after each school selection', t => {
  globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
  t.after(() => { delete globalThis.document; });
  const avatar = makeRivalAvatar(new THREE.Scene(), new THREE.MeshStandardMaterial());
  const scare = makeTagScare(avatar.head, { matches: false });
  const visibleMascots = head => head.children.filter(face => face.visible).map(face => face.name);
  for (const [player, opponent] of [['Oski', 'King Warrior'], ['King Warrior', 'Oski'], ['Oski', 'King Warrior']]) {
    avatar.selectOpponent(player);
    assert.deepEqual(visibleMascots(avatar.head), [opponent]);
    scare.trigger(100);
    assert.equal(scare.render({
      shadowMap: {}, clearDepth() {},
      render(scene) { assert.deepEqual(visibleMascots(scene.children[0]), [opponent]); },
    }, 180, 1.5), true);
  }
});

test('Forma owl wings and folio covers attack on their own hinges while their world anchors stay fixed', async () => {
  for (const [id, owl] of [['quill-owl', true], ['folio-warden', false]]) {
    const bytes = readFileSync(new URL('../public/models/' + id + '.glb', import.meta.url));
    const { scene: model } = await new GLTFLoader().parseAsync(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
    const anchor = new THREE.Group();
    anchor.position.set(5, 2, -4);
    const animate = rigPaperMonitor(model, owl);
    anchor.add(model);
    const left = model.getObjectByName(owl ? 'left_shoulder' : 'left_binding');
    const right = model.getObjectByName(owl ? 'right_shoulder' : 'right_binding');
    const rightTrim = model.getObjectByName(owl ? 'right_wing_crease' : 'right_eye');
    assert.equal(rightTrim.parent, right);
    const axis = owl ? 'z' : 'y';
    animate(windup);
    assert.ok(right.rotation[axis] > 0.3);
    assert.ok(left.rotation[axis] < -0.3);
    animate(strike);
    assert.ok(right.rotation[axis] < -0.8);
    assert.ok(left.rotation[axis] > 0.8);
    assert.ok(model.position.z > 0.4);
    assert.ok(new THREE.Box3().setFromObject(anchor).min.y > 0);
    animate(recovered);
    assert.equal(Math.abs(right.rotation[axis]), 0);
    assert.equal(model.position.length(), 0);
    assert.deepEqual(anchor.position.toArray(), [5, 2, -4]);
  }
});

test('the rival reaches with its tagging paw while its feet stay on the terrain', t => {
  globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
  t.after(() => { delete globalThis.document; });
  const avatar = makeRivalAvatar(new THREE.Scene(), new THREE.MeshStandardMaterial());
  const rival = { x: 5, z: -4, yaw: 0, spotted: true };
  const world = { height: () => 7, clearSight: () => true };
  const update = pose => {
    avatar.group.userData.attackPose = pose;
    avatar.update(rival, world, 0, 0.016, { present: true, viewer: null });
  };
  const right = avatar.group.getObjectByName('Right shoulder');
  const paw = right.children.at(-1);
  const point = () => paw.getWorldPosition(new THREE.Vector3());
  update(windup);
  const raised = point();
  update({ phase: 'recovery', progress: 0, cancelledWindup: windup.progress });
  assert.ok(point().distanceTo(raised) < 0.0001, 'a dodge releases the windup without snapping into a strike');
  update(strike);
  assert.ok(point().z - raised.z > 0.7);
  assert.ok(Math.abs(new THREE.Box3().setFromObject(avatar.group.children[0]).min.y - 7) < 0.02);
  update(recovered);
  assert.ok(right.rotation.x === 0);
  assert.deepEqual(avatar.group.position.toArray(), [5, 7, -4]);
});

test('a tutorial guard visibly swings as its existing damage cooldown begins and settles on recovery', () => {
  const origin = { x: 0, z: 0 };
  const { enemies: [guard] } = createTutorialWorld(new THREE.Scene(),
    { group: new THREE.Group(), heightAt: () => 0 }, { group: new THREE.Group() },
    { gate: origin, chest: origin, safe: origin, enemies: [origin] });
  guard.windup = shadowAttack.windup * 0.30;
  poseShadow(guard);
  assert.ok(guard.right.rotation.x > 0.8);
  assert.ok(guard.signal.visible);
  guard.windup = 0;
  guard.cooldown = shadowAttack.cooldown;
  poseShadow(guard);
  assert.ok(guard.right.rotation.x < -1.5);
  assert.ok(!guard.signal.visible);
  guard.cooldown = 0;
  poseShadow(guard);
  assert.ok(guard.right.rotation.x === 0);
  assert.deepEqual(guard.group.position.toArray(), [0, 0, 0]);
});
