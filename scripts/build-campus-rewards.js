import { writeFile } from 'node:fs/promises';
import { loadForma } from 'forma-3d';

const navy = '0.065,0.19,0.26', brass = '0.93,0.58,0.15', leather = '0.37,0.16,0.075';
const lining = '0.095,0.12,0.15', ivory = '0.98,0.84,0.48';
function slab(name, size, pos, color, bevel = 0.015) {
  return `${name} = box(${size},at=(${pos})) | bevel(all,${bevel}) | color(${color})`;
}
function disc(name, radius, depth, pos, color, sides = 12) {
  return `${name} = cyl(${radius},${depth},segs=${sides},axis=y,at=(${pos})) | color(${color})`;
}
const chest = [
  slab('case_floor', [1.66, 0.96, 0.14], [0,0,0.11], lining),
  slab('case_front', [1.66, 0.08, 0.59], [0,-0.45,0.41], navy),
  slab('case_back', [1.66, 0.08, 0.59], [0,0.45,0.41], navy),
  slab('lid_crown', [1.71,1.00,0.22], [0,0,0.81], navy, 0.065),
  slab('lid_edge', [1.71,1.00,0.05], [0,0,0.735], brass),
  slab('case_nameplate', [0.40,0.035,0.20], [0,-0.498,0.44], brass),
  slab('case_nameplate_inset', [0.33,0.025,0.14], [0,-0.526,0.44], lining, 0.008),
  slab('case_reflector', [0.23,0.028,0.042], [0,-0.54,0.44], ivory, 0.005),
];
for (const [side, x] of [['left', -1], ['right', 1]]) {
  chest.push(
    slab(side + '_wall', [0.08,0.85,0.59], [x*0.79,0,0.41], navy),
    slab(side + '_runner', [0.14,1.0,0.11], [x*0.53,0,0.10], leather),
    slab(side + '_strap', [0.13,0.045,0.53], [x*0.53,-0.50,0.42], leather),
    slab(side + '_buckle', [0.19,0.065,0.16], [x*0.53,-0.52,0.65], brass),
    slab('lid_' + side + '_strap', [0.14,0.99,0.07], [x*0.53,0,0.91], leather),
    slab('lid_' + side + '_clasp', [0.10,0.07,0.21], [x*0.53,-0.53,0.74], brass),
    slab(side + '_handle', [0.10,0.37,0.045], [x*0.89,0,0.43], leather),
  );
  for (const end of [-1,1]) chest.push(
    slab(side + '_guard_' + (end+1), [0.15,0.15,0.15], [x*0.78,end*0.43,0.17], brass),
    slab(side + '_lug_' + (end+1), [0.11,0.06,0.11], [x*0.847,end*0.15,0.45], brass),
  );
}
const token = [
  disc('mill_edge', 0.44, 0.105, [0,0,0], brass, 16),
  disc('gilt_rim', 0.402, 0.125, [0,0,0], ivory, 16),
  disc('enamel', 0.353, 0.138, [0,0,0], navy, 16),
];
for (const [side, y] of [['front',-0.078],['reverse',0.078]]) {
  token.push(
    slab(side+'_tower', [0.106,0.025,0.31], [0,y,-0.020], ivory, 0.006),
    slab(side+'_belfry', [0.145,0.029,0.072], [0,y,0.155], brass, 0.005),
    slab(side+'_plinth', [0.205,0.026,0.038], [0,y,-0.19], brass, 0.005),
    `${side}_spire = extrude2d([(-0.077,0.175),(0.077,0.175),(0,0.276)],-0.016,0.016) | rot(90,0,0) | move(0,${y},0) | color(${ivory})`,
  );
  for (const x of [-1,1]) {
    token.push(disc(side+'_star_'+(x+1), 0.032, 0.028, [x*0.224,y,0.012], brass, 4));
  }
}
const engine = await loadForma();
for (const [name, parts] of [['bonus-field-case',chest],['tower-token',token]]) {
  const session = engine.createSession();
  try {
    const result = session.eval(parts.join('\n'), { strict: true });
    if (Object.keys(result.parts).length !== parts.length) throw new Error('Incomplete ' + name);
    await writeFile(new URL('../public/models/'+name+'.glb', import.meta.url), session.exportSceneBytes('glb'));
  } finally { session.free(); }
}
