import test from 'node:test';
import assert from 'node:assert/strict';
import { CampusRun } from '../src/run.js';
import { updateCacheDisplay } from '../src/cache-display.js';

test('cache lids open, rewards pay once and only the last chest displays the Return Key', () => {
  const run = new CampusRun();
  const viewer = { x: 0, z: 4 };
  for (const id of ['club', 'archive', 'glade']) {
    const station = {
      id: 'box-' + id, area: id === 'archive' ? 'Doe Library' : '', group: { position: { x: 0, z: 0 } },
      sign: {}, chest: { lid: { rotation: { x: 0 } }, marker: { position: {}, rotation: {} }, key: {} },
    };
    run.keys.add(id);
    updateCacheDisplay(station, run, viewer, 0.1, false);
    assert.equal(station.chest.marker.visible, true);
    assert.equal(station.chest.key.visible, false);
    assert.ok(run.chest(id));
    updateCacheDisplay(station, run, viewer, 0.1, false);
    assert.ok(station.chest.lid.rotation.x < 0 && station.chest.lid.rotation.x > -1.25);
    assert.equal(station.chest.key.visible, id === 'glade');
    assert.equal(station.chest.marker.visible, false);
    assert.equal(run.chest(id), false);
    run.reset();
    updateCacheDisplay(station, run, viewer, 0.01, true);
    assert.equal(station.chest.lid.rotation.x, -1.25);
    if (id === 'glade') {
      assert.equal(run.takeReturn(id), true);
      assert.equal(run.takeReturn(id), false);
      updateCacheDisplay(station, run, viewer, 0.1, false);
      assert.equal(station.chest.key.visible, false);
    }
    assert.equal(station.sign.visible, false);
  }
  assert.equal(run.wallet, 45);
});
