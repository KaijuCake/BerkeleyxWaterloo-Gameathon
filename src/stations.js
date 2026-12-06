import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createTokenMarker } from './token-wallet.js';
import { makeGladeProp } from './glade-props.js';
import { createBonusChest, createCampusTokenPickup } from './reward-models.js';

const plazaProps = {
  boba: { width: 1.8, color: 0x549e86, canopy: 2.08 },
  flyer: { width: 1.82, color: 0xb75138 },
  post: { width: 1.7, color: 0xad8153 },
  shop: { width: 2.18, color: 0x344968, canopy: 2.37 },
};

const gladeProps = { bench: 'key-glade', notes: 'notes', photo: 'photo', finder: 'finder', bud: 'bud' };

// Bake Forma instances into one draw per material per stationary prop.
export function buildPlazaModels(library) {
  const models = new Map(), parts = new Map();
  library.updateMatrixWorld(true);
  library.traverse(mesh => {
    const prefix = mesh.name.split('_', 1)[0];
    if (!mesh.isMesh || !(Object.hasOwn(plazaProps, prefix) || Object.hasOwn(gladeProps, prefix))) return;
    const id = gladeProps[prefix] ?? prefix;
    if (!parts.has(id)) parts.set(id, new Map());
    const materials = parts.get(id);
    if (!materials.has(mesh.material)) materials.set(mesh.material, []);
    materials.get(mesh.material).push(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld));
  });
  for (const [id, materials] of parts) {
    const group = new THREE.Group();
    group.name = id + '_model';
    for (const [material, geometries] of materials) {
      const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      for (const geometry of geometries) geometry.dispose();
    }
    models.set(id, group);
  }
  return models;
}

function fallbackPlazaProp(id) {
  const { width, color, canopy } = plazaProps[id];
  const group = new THREE.Group();
  const finish = new THREE.MeshStandardMaterial({ color, roughness: 0.84 });
  const frame = new THREE.MeshStandardMaterial({ color: 0x54483d, roughness: 0.79 });
  const plank = (x, y, z, w, h, d, material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  };
  if (id === 'post') {
    plank(0, 1.27, 0, width, 0.98, 0.13, finish);
    for (const x of [-0.76, 0.76]) plank(x, 0.91, -0.045, 0.09, 1.82, 0.10, frame);
  } else {
    const top = id === 'flyer' ? 0.76 : 0.93;
    plank(0, top, 0, width, 0.07, 0.84, finish);
    for (const x of [-width * 0.43, width * 0.43]) {
      for (const z of [-0.32, 0.32]) plank(x, top / 2, z, 0.052, top, 0.052, frame);
      if (canopy) plank(x, (canopy + top) / 2, -0.31, 0.06, canopy - top, 0.06, frame);
    }
    if (canopy) plank(0, canopy, 0, width + 0.12, 0.10, 1.04, finish);
  }
  return group;
}

function makeChest(group, parts, indoors, token) {
  const lid = new THREE.Group();
  lid.position.set(0, 0.9, -0.57);
  group.add(lid);
  for (const part of parts) {
    const mesh = part.clone();
    mesh.castShadow = mesh.receiveShadow = true;
    if (part.name.startsWith('chest_lid_')) {
      mesh.position.sub(lid.position);
      lid.add(mesh);
    } else group.add(mesh);
  }
  if (!parts.length) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.88, 1.16),
      new THREE.MeshStandardMaterial({ color: 0x23717b }));
    base.position.y = 0.44;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.10, 0.35, 1.21),
      new THREE.MeshStandardMaterial({ color: 0xd7a645, emissive: 0x704200, emissiveIntensity: 0.4 }));
    cap.position.set(0, 0.17, 0.57);
    lid.add(cap);
    group.add(base);
  }
  const gold = new THREE.MeshBasicMaterial({ color: 0xffcf5b, toneMapped: false });
  const marker = token.clone();
  marker.position.y = indoors ? 2.10 : 2.46;
  const key = new THREE.Group();
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.043, 8, 16), gold);
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.30, 0.068), gold);
  shaft.position.y = -0.24;
  const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.068), gold);
  tooth.position.set(0.055, -0.35, 0);
  key.add(bow, shaft, tooth);
  key.position.set(0, 1.3, 0.15);
  key.rotation.z = 0.52;
  group.add(key, marker);
  return { lid, key, marker };
}

// Indoor coordinates are local to the authored floor; outdoor coordinates use campus meters.
export function makeStations(scene, map, sproul, glade, towerDoor, chestParts = [], plazaModels = new Map(), startDoor = sproul) {
  const stations = [];
  const token = createTokenMarker();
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
    const chest = kind === 'chest' ? makeChest(group, chestParts, Boolean(area), token) : null;
    const bonus = kind === 'field-case' ? createBonusChest() : kind === 'token' ? createCampusTokenPickup() : null;
    const model = plazaModels.get(id) ?? (Object.hasOwn(plazaProps, id) ? fallbackPlazaProp(id) : null);
    const gladeProp = makeGladeProp(id);
    if (model) {
      const center = Object.hasOwn(plazaProps, id) ? sproul : glade;
      model.rotation.y = Math.atan2(center.x - x, center.z - z);
      group.add(model);
    } else if (gladeProp) {
      gladeProp.rotation.y = Math.atan2(glade.x - x, glade.z - z);
      if (kind === 'key') addStationProp(gladeProp, kind, 0.63);
      group.add(gladeProp);
    } else if (bonus) group.add(bonus);
    else if (!chest) addStationProp(group, kind);
    const c = document.createElement('canvas');
    c.width = chest ? 512 : 640;
    c.height = chest ? 108 : 80;
    const ctx = c.getContext('2d');
    ctx.fillStyle = chest ? '#152e34' : '#122232';
    ctx.fillRect(0, 0, c.width, c.height);
    if (chest) {
      ctx.strokeStyle = '#ffc858';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, c.width - 6, c.height - 6);
    }
    ctx.font = chest ? 'bold 51px system-ui' : 'bold 42px system-ui';
    ctx.fillStyle = '#fff2c8';
    ctx.textAlign = 'center';
    ctx.fillText(label, c.width / 2, chest ? 71 : 53, c.width - 30);
    const texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, toneMapped: false }));
    if (chest) {
      const width = area ? 3.6 : 5.6;
      sign.scale.set(width, width * c.height / c.width, 1);
      sign.position.y = area ? 2.97 : 3.55;
    } else if (model) {
      sign.scale.set(2.8, 2.8 * c.height / c.width, 1);
      sign.position.y = new THREE.Box3().setFromObject(model).max.y + 0.38;
    } else {
      sign.scale.set(area ? 2.6 : 5, area ? 0.35 : 0.7, 1);
      sign.position.y = kind === 'portal' ? 2.8 : 1.9;
      if (gladeProp) sign.position.y = Math.max(sign.position.y, new THREE.Box3().setFromObject(gladeProp).max.y + 0.42);
    }
    group.add(sign);
    if (kind === 'token') sign.visible = false;
    scene.add(group);
    group.visible = false;
    stations.push({ id, label, x, z, area, level, group, kind, chest, bonus, sign,
      labelWidth: sign.scale.x, labelAspect: sign.scale.y / sign.scale.x });
  }
  function addStationProp(group, kind, lift = 0) {
    const colors = { key: 0xf9bd49, portal: 0x9a65ff, bell: 0xffcd5b, task: 0x37958b };
    const mat = new THREE.MeshStandardMaterial({
      color: colors[kind],
      emissive: colors[kind],
      emissiveIntensity: 0.34,
    });
    let geom;
    if (kind === 'key') geom = new THREE.TorusGeometry(0.24, 0.08, 8, 18);
    else if (kind === 'portal') geom = new THREE.TorusGeometry(1.1, 0.12, 12, 36);
    else if (kind === 'bell') geom = new THREE.CylinderGeometry(0.22, 0.6, 0.63, 18);
    else geom = new THREE.BoxGeometry(0.7, 0.8, 0.45);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.y = (kind === 'portal' ? 1.25 : 0.65) + lift;
    group.add(mesh);
    if (kind === 'key') {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.55, 0.1),
        new THREE.MeshBasicMaterial({ color: 0xffcf69 }),
      );
      bar.position.y = 0.28 + lift;
      group.add(bar);
    }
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
  plaza('case-sproul', 'Rally field chest', 9, -10, 'field-case');
  lawn('case-glade', 'Groundskeeper’s chest', -16, -3, 'field-case');
  doe('case-doe', 'Bookrunner’s chest', 5, -7, 'field-case');
  add('case-tower', 'Bell keeper’s chest', towerDoor.x - 7, towerDoor.z + 6, '', 'field-case');
  for (const [index, fraction] of [0.18, 0.42, 0.68].entries()) {
    add('coin-approach-' + index, 'Campanile token', startDoor.x + (sproul.x - startDoor.x) * fraction,
      startDoor.z + (sproul.z - startDoor.z) * fraction, '', 'token');
  }
  plaza('coin-club', 'Campanile token', 7, -6, 'token');
  lawn('coin-lawn-west', 'Campanile token', -11, -6, 'token');
  lawn('coin-lawn-east', 'Campanile token', 8, 4, 'token');
  doe('coin-returns', 'Campanile token', -6, -2, 'token');
  doe('coin-reading', 'Campanile token', 3, -4, 'token');
  add('coin-tower', 'Campanile token', towerDoor.x - 3, towerDoor.z + 5, '', 'token');
  add('exam', 'Midterm rooms', -6, 16, 'Wheeler Hall');
  add('debug', 'CS 61A office hours', -9, -6, 'Dwinelle Hall');
  add('cleanse', 'Tower bell pull', towerDoor.x + 4, towerDoor.z + 3);
  add('bell', 'Ring the summit bell', 0, -2, 'Campanile', 'bell', 3);
  return stations;
}
