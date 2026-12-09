// Writes the SRD monsters that come with the game master's area (src/dm/data/srd-creatures.json) from MPMB's
// creature list. Run after every update of vendor/mpmb (vendor/README.md); test/creatures.test.ts fails until then.
// Usage: node tools/make-creatures.ts
import fs from 'node:fs';
import { convertCreatures } from './creatures.ts';

export const CREATURES_IN = 'vendor/mpmb/_variables/ListsCreatures.js';
export const CREATURES_OUT = 'src/dm/data/srd-creatures.json';

const monsters = convertCreatures(fs.readFileSync(CREATURES_IN, 'utf8'));
fs.mkdirSync('src/dm/data', { recursive: true });
fs.writeFileSync(CREATURES_OUT, `${JSON.stringify(monsters, null, 1)}\n`);
console.log(`${monsters.length} monsters -> ${CREATURES_OUT}`);
