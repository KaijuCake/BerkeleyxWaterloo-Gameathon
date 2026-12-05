import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createVisionCone, monitorSees, monitorVision, clearGroundSight } from '../src/vision-cone.js';
import { createTutorialWorld } from '../src/tutorial-world.js';

const origin = { x: 0, y: 2, z: 0 };
const plaza = { height: () => 0, opaque: () => false, clearSight: () => true };
const owl = monitorVision['Quill Owl'], warden = monitorVision['Folio Warden'];

test('owl and warden see different sectors, turn with their bodies, and have shorter vision against sneaking', () => {
  const long = { x: 0, z: 10 }, side = { x: 2.5, z: 4 };
  assert.equal(monitorSees(origin, 0, long, false, owl, plaza), true);
  assert.equal(monitorSees(origin, Math.PI, long, false, owl, plaza), false);
  assert.equal(monitorSees(origin, 0, long, true, owl, plaza), false);
  assert.equal(monitorSees(origin, 0, long, false, warden, plaza), false);
  assert.equal(monitorSees(origin, 0, side, false, owl, plaza), false);
  assert.equal(monitorSees(origin, 0, side, false, warden, plaza), true);
});

test('monitor sight and its visible footprint both stop at walls and hill crests', () => {
  const field = createVisionCone('Owl', 16, 5);
  for (const world of [
    { ...plaza, opaque: (x, z) => z > 3 && z < 5 },
    { ...plaza, height: (x, z) => z > 3 && z < 5 ? 3.5 : 0 },
  ]) {
    field.update(true, 0.2, origin, 0, 2, owl.range, owl.halfAngle, owl.color, world);
    const centerTip = 8 * 6 + 5;
    const tip = field.mesh.geometry.attributes.position.getZ(centerTip);
    assert.ok(tip > 2 && tip <= 3);
    assert.equal(monitorSees(origin, 0, { x: 0, z: 2 }, false, owl, world), true);
    assert.equal(monitorSees(origin, 0, { x: 0, z: 6 }, false, owl, world), false);
  }
  field.update(false, 0, origin, 0, 2, owl.range, owl.halfAngle, owl.color, plaza);
  assert.equal(field.mesh.visible, false);
  field.update(true, 0, origin, 0, 2, owl.sneakRange, owl.halfAngle, owl.color, plaza);
  assert.equal(field.mesh.geometry.attributes.position.getZ(8 * 6 + 5), owl.sneakRange);
});

test('three tutorial guards own independent ground cones and separate melee telegraphs', () => {
  const map = { group: new THREE.Group(), heightAt: () => 0 };
  const points = { gate: origin, chest: origin, safe: origin, enemies: [origin, origin, origin] };
  const world = createTutorialWorld(new THREE.Scene(), map, { group: new THREE.Group() }, points);
  assert.equal(new Set(world.enemies.map(enemy => enemy.field.mesh)).size, 3);
  assert.equal(new Set(world.enemies.map(enemy => enemy.profile.halfAngle)).size, 3);
  for (const enemy of world.enemies) {
    assert.equal(enemy.field.mesh.parent, world.root);
    assert.equal(enemy.signal.parent, enemy.group);
    assert.equal(enemy.field.mesh.visible, false);
    const viewer = { x: 0, y: 1.6, z: 8.5 };
    assert.equal(monitorSees(origin, 0, viewer, false, enemy.profile, plaza), true);
    assert.equal(monitorSees(origin, 0, viewer, true, enemy.profile, plaza), false);
    assert.equal(clearGroundSight(origin, viewer, { ...plaza, opaque: (x, z) => z >= 4 && z <= 5 }), false);
  }
});
