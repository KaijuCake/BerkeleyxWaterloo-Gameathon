import { mkdir, writeFile } from 'node:fs/promises';
import { loadForma } from 'forma-3d';
import { chestWeapons } from '../src/weapons.js';
import { getWeaponModel } from './weapon-models.js';

const output = new URL('../public/weapons/', import.meta.url);
const previews = process.argv[2] ? new URL('../' + process.argv[2] + '/', import.meta.url) : null;
await mkdir(output, { recursive: true });
if (previews) await mkdir(previews, { recursive: true });
const engine = await loadForma();
for (const { id } of chestWeapons) {
  const session = engine.createSession();
  try {
    const observation = session.eval(getWeaponModel(id), { strict: true });
    const grip = observation.parts.grip;
    const centered = grip?.bbox_min.every((min, axis) => Math.abs(min + grip.bbox_max[axis]) < 0.00001);
    if (!centered) throw new Error('The grip must be centered at the origin on all three axes.');
    const { contacts } = session.lint();
    const attached = new Set(['grip']);
    for (const part of attached) {
      for (const contact of contacts) {
        if (contact.a === part) attached.add(contact.b);
        if (contact.b === part) attached.add(contact.a);
      }
    }
    const floating = Object.keys(observation.parts).filter((part) => !attached.has(part));
    if (floating.length) throw new Error(`Disconnected parts: ${floating.join(', ')}`);
    const result = session.exportSceneBytes('glb');
    if (new TextDecoder().decode(result.slice(0, 4)) !== 'glTF') {
      throw new Error(`Invalid GLB for ${id}: ${JSON.stringify(observation)}`);
    }
    await writeFile(new URL(`${id}.glb`, output), result);
    if (previews) await writeFile(new URL(`${id}.png`, previews), session.exportScenePngBytes(360, 'front'));
  } catch (error) {
    throw new Error(`Forma export failed for ${id}`, { cause: error });
  } finally {
    session.free();
  }
}
console.log(`Built ${chestWeapons.length} Forma weapon GLBs with centered grips and connected parts.`);
