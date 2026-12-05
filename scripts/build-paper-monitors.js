import { mkdir, writeFile } from 'node:fs/promises';
import { loadForma } from 'forma-3d';

// Forma's X/Z plane is the front elevation. Negative Y faces the viewer.
const colors = {
  ivory: '0.95,0.86,0.65', fold: '0.76,0.61,0.93', shadow: '0.34,0.23,0.51',
  ink: '0.08,0.08,0.15', lamp: '0.98,0.72,0.20', gilt: '0.67,0.39,0.10',
  cover: '0.35,0.11,0.18', leather: '0.57,0.19,0.23', ribbon: '0.92,0.29,0.16',
};
function panel(name, outline, depth, y, color) {
  const polygon = outline.map(([x,z]) => `(${x},${z})`).join(',');
  return `${name} = extrude2d([${polygon}],${-depth/2},${depth/2}) | rot(90,0,0) | move(0,${y},0) | color(${colors[color]})`;
}
function block(name, size, position, tilt, color) {
  return `${name} = box(${size.join(',')}) | rot(0,${tilt},0) | move(${position.join(',')}) | color(${colors[color]})`;
}
const quill = [
  panel('body', [[0,-0.86],[0.48,-0.15],[0.36,0.43],[-0.36,0.43],[-0.48,-0.15]], 0.48,0,'shadow'),
  panel('bib', [[0,-0.76],[0.38,-0.09],[0,0.30],[-0.38,-0.09]], 0.06,-0.25,'ivory'),
  panel('head', [[0,-0.06],[0.48,0.23],[0.60,0.90],[0.22,0.66],[-0.22,0.66],[-0.60,0.90],[-0.48,0.23]],0.56,-0.03,'fold'),
  panel('beak', [[0,-0.12],[0.15,0.19],[0,0.31],[-0.15,0.19]],0.16,-0.36,'gilt'),
];
const folio = [
  panel('bookmark', [[-0.21,-0.37],[0.14,-0.39],[0.03,-1.23],[-0.10,-1.04],[-0.22,-1.19]],0.07,0,'ribbon'),
  block('spine',[0.22,0.49,1.35],[0,0,0.04],0,'leather'),
  block('headband',[0.24,0.51,0.09],[0,0,0.65],0,'gilt'),
  block('tailband',[0.24,0.51,0.09],[0,0,-0.55],0,'gilt'),
];
for (const [side, sign] of [['left',-1],['right',1]]) {
  function mirrored(model, name, points, depth, y, color) {
    const outline = points.map(([x,z]) => [x*sign,z]);
    model.push(panel(side + '_' + name, sign < 0 ? outline.reverse() : outline, depth, y, color));
  }
  mirrored(quill,'wing',[[0.18,0.10],[0.55,0.51],[1.48,0.83],[1.22,0.25],[0.83,-0.19],[0.44,-0.42]],0.18,0,'fold');
  mirrored(quill,'wing_crease',[[0.29,0.05],[1.46,0.81],[0.87,0.13]],0.04,-0.10,'ivory');
  mirrored(quill,'flight_feather',[[0.44,-0.38],[0.85,0.04],[1.18,0.21],[0.84,-0.40],[0.48,-0.65]],0.13,0.12,'shadow');
  mirrored(quill,'mask',[[0.055,0.23],[0.51,0.56],[0.39,0.20],[0.16,0.11]],0.055,-0.33,'ink');
  mirrored(quill,'eye',[[0.11,0.24],[0.40,0.43],[0.32,0.24],[0.16,0.17]],0.045,-0.366,'lamp');
  mirrored(quill,'chevron',[[0,-0.39],[0.26,-0.17],[0.21,-0.29],[0,-0.48]],0.025,-0.296,'fold');
  mirrored(folio,'board',[[0,-0.63],[0.77,-0.37],[0.93,0.98],[0,0.68]],0.38,0.04,'cover');
  mirrored(folio,'pages',[[0.07,-0.52],[0.72,-0.29],[0.85,0.85],[0.07,0.61]],0.30,-0.06,'ivory');
  mirrored(folio,'leaf',[[0.08,-0.45],[0.66,-0.24],[0.80,0.75],[0.08,0.56]],0.045,-0.22,'ivory');
  mirrored(folio,'eye_socket',[[0.10,0.25],[0.71,0.54],[0.57,0.20],[0.20,0.10]],0.045,-0.251,'ink');
  mirrored(folio,'eye',[[0.19,0.24],[0.58,0.43],[0.49,0.26],[0.25,0.17]],0.036,-0.282,'lamp');
  for (let i=0;i<3;i++) {
    folio.push(block(side + '_rule_' + i,[0.51-i*0.07,0.03,0.023],[sign*0.38,-0.25,-0.02-i*0.105],-sign*18,'gilt'));
  }
  mirrored(folio,'corner',[[0.73,0.73],[0.93,0.98],[0.91,0.75]],0.44,0.04,'gilt');
  mirrored(folio,'back_inlay',[[0.14,0.50],[0.76,0.70],[0.66,-0.20],[0.14,-0.37]],0.025,0.24,'leather');
}

const engine = await loadForma();
const output = new URL('../public/models/', import.meta.url);
await mkdir(output, { recursive: true });
for (const [id, parts] of [['quill-owl',quill],['folio-warden',folio]]) {
  const session = engine.createSession();
  try {
    const result = session.eval(parts.join('\n'), { strict: true });
    if (Object.keys(result.parts).length !== parts.length) throw new Error('Incomplete monitor: ' + id);
    await writeFile(new URL(id + '.glb',output),session.exportSceneBytes('glb'));
    if (process.argv[2]) {
      await writeFile(new URL(id + '.png',process.argv[2]),session.exportScenePngBytes(440,'iso'));
    }
  } finally { session.free(); }
}
