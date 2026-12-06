import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { makeTagScare } from '../src/tag-scare.js';

for (const reducedMotion of [false, true]) {
  test(`a rival tag returns control of the view after 760 ms (reduced motion: ${reducedMotion})`, () => {
    const material = new THREE.MeshStandardMaterial();
    const head = new THREE.Group();
    head.add(new THREE.Mesh(new THREE.SphereGeometry(), material));
    const effect = makeTagScare(head, { matches: reducedMotion });
    const frames = [];
    const renderer = {
      autoClear: true,
      shadowMap: { needsUpdate: true },
      clearDepth() { assert.equal(this.autoClear, false); },
      render(scene, camera) {
        this.shadowMap.needsUpdate = false;
        const portrait = scene.children[0];
        frames.push({ distance: camera.position.z, opacity: portrait.children[0].material.opacity });
      },
    };
    assert.equal(effect.render(renderer, 99, 1.5), false);
    effect.trigger(100);
    for (const time of [100, 310, 830]) {
      assert.equal(effect.render(renderer, time, 1.5), true);
      assert.equal(renderer.autoClear, true);
      assert.equal(renderer.shadowMap.needsUpdate, true);
    }
    const [first, close, last] = frames;
    if (reducedMotion) {
      assert.equal(close.distance, first.distance);
      assert.equal(last.distance, first.distance);
    } else {
      assert.ok(close.distance < first.distance);
      assert.ok(last.distance > close.distance);
    }
    assert.ok(last.opacity < 0.1);
    assert.equal(material.opacity, 1);
    assert.equal(effect.render(renderer, 860, 1.5), false);
    assert.equal(frames.length, 3);
  });
}
