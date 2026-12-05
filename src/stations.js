import * as THREE from 'three';

// Indoor coordinates are local to the authored floor; outdoor coordinates use campus meters.
export function makeStations(scene, map, sproul, glade, towerDoor) {
  const stations = [];
  const clearance = (x, z) =>
    [
      [0, 0],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ].every(([dx, dz]) => !map.blocked(x + dx, z + dz));
  function add(id, label, x, z, area = '', kind = 'task', level = 0) {
    if (!area && !clearance(x, z)) {
      let clear;
      for (let r = 1; r < 32 && !clear; r++) {
        for (let a = 0; a < 16; a++) {
          const nx = x + r * Math.cos((a * Math.PI) / 8),
            nz = z + r * Math.sin((a * Math.PI) / 8);
          if (clearance(nx, nz)) {
            clear = [nx, nz];
            break;
          }
        }
      }
      if (clear) [x, z] = clear;
    }
    const group = new THREE.Group();
    const colors = { chest: 0xae7336, key: 0xf9bd49, portal: 0x9a65ff, bell: 0xffcd5b, task: 0x37958b };
    const mat = new THREE.MeshStandardMaterial({
      color: colors[kind],
      emissive: colors[kind],
      emissiveIntensity: 0.34,
    });
    let geom = new THREE.BoxGeometry(0.7, 0.8, 0.45);
    if (kind === 'chest') geom = new THREE.BoxGeometry(1.6, 0.85, 0.95);
    if (kind === 'key') geom = new THREE.TorusGeometry(0.24, 0.08, 8, 18);
    if (kind === 'portal') geom = new THREE.TorusGeometry(1.1, 0.12, 12, 36);
    if (kind === 'bell') geom = new THREE.CylinderGeometry(0.22, 0.6, 0.63, 18);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.y = kind === 'portal' ? 1.25 : 0.65;
    group.add(mesh);
    if (kind === 'key' || kind === 'chest') {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(kind === 'key' ? 0.09 : 0.18, 0.55, kind === 'key' ? 0.1 : 1),
        new THREE.MeshBasicMaterial({ color: 0xffcf69 }),
      );
      bar.position.y = kind === 'key' ? 0.28 : 0.83;
      group.add(bar);
    }
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 80;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#122232';
    ctx.fillRect(0, 0, 640, 80);
    ctx.font = 'bold 42px system-ui';
    ctx.fillStyle = '#fff2c8';
    ctx.textAlign = 'center';
    ctx.fillText(label, 320, 53, 610);
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c) }));
    sign.scale.set(area ? 2.6 : 5, area ? 0.35 : 0.7, 1);
    sign.position.y = kind === 'portal' ? 2.8 : 1.9;
    group.add(sign);
    scene.add(group);
    group.visible = false;
    stations.push({ id, label, x, z, area, level, group, kind });
  }
  const plaza = (id, name, dx, dz, kind) => add(id, name, sproul.x + dx, sproul.z + dz, '', kind);
  const lawn = (id, name, dx, dz, kind) => add(id, name, glade.x + dx, glade.z + dz, '', kind);
  const doe = (id, name, x, z, kind) => add(id, name, x, z, 'Doe Library', kind);
  plaza('key-club', 'Club meeting notice', 3, -4, 'key');
  plaza('box-club', 'Club supply chest', -10, -12, 'chest');
  plaza('shop', 'Student store', -7, 2);
  plaza('flyer', 'Free pizza flyers', 6, 3);
  plaza('post', 'Club noticeboard', -9, -4);
  plaza('boba', 'Boba stand', 1, -12);
  doe('key-archive', 'Archive shelf · QA 214', -13, -10, 'key');
  doe('box-archive', 'Circulation chest', 6, 6, 'chest');
  doe('seat', 'Save a seat', -8, -5);
  doe('shelve', 'Returns cart', -12, -3);
  doe('printer', 'Print station', 12, 10);
  doe('handoff', 'Study group delivery', -4, 12);
  doe('portal-doe', 'Stacks shortcut', 10, -10, 'portal');
  lawn('key-glade', 'Lost-and-found bench', -8, 2, 'key');
  lawn('box-glade', 'Equipment chest', 10, -7, 'chest');
  lawn('notes', 'Lost notebooks', -5, -8);
  lawn('photo', 'Group photo', 5, 7);
  lawn('finder', 'Earbud finder', 0, 2);
  lawn('bud', 'Search the grass', -12, 8);
  lawn('portal-glade', 'Glade shortcut', 10, 1, 'portal');
  add('exam', 'Midterm rooms', -6, 16, 'Wheeler Hall');
  add('debug', 'CS 61A office hours', -9, -6, 'Dwinelle Hall');
  add('cleanse', 'Tower bell pull', towerDoor.x + 4, towerDoor.z + 3);
  add('bell', 'Ring the summit bell', 0, -2, 'Campanile', 'bell', 3);
  return stations;
}
