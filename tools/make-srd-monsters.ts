// Writes the SRD monsters that come with the game master's area (src/dm/data/srd-creatures.json) from Open5e's SRD 5.2
// data (tools/open5e.ts), downloaded from one pinned commit so the file only changes when this pin does.
// Usage: node tools/make-srd-monsters.ts            (downloads the four files)
//        node tools/make-srd-monsters.ts <folder>   (reads them from a folder, e.g. after downloading them by hand)
import fs from 'node:fs';
import path from 'node:path';
import { convertOpen5e } from './open5e.ts';
import type { Open5eData } from './open5e.ts';

/** open5e-api's main branch on 2026-12-09. */
export const OPEN5E_COMMIT = '1253adb7e58dde6cae556c6bd3515dcb521b723e';
const BASE = `https://raw.githubusercontent.com/open5e/open5e-api/${OPEN5E_COMMIT}/data/v2/wizards-of-the-coast/srd-2024`;
const FILES = { creatures: 'Creature.json', actions: 'CreatureAction.json', traits: 'CreatureTrait.json' } as const;
export const MONSTERS_OUT = 'src/dm/data/srd-creatures.json';

async function read(folder: string | undefined, file: string): Promise<unknown> {
  if (folder) return JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8')) as unknown;
  const response = await fetch(`${BASE}/${file}`);
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  return (await response.json()) as unknown;
}

const folder = process.argv[2];
const [creatures, actions, traits] = await Promise.all([
  read(folder, FILES.creatures),
  read(folder, FILES.actions),
  read(folder, FILES.traits),
]);
const monsters = convertOpen5e({ creatures, actions, traits } as Open5eData);
fs.mkdirSync(path.dirname(MONSTERS_OUT), { recursive: true });
fs.writeFileSync(MONSTERS_OUT, `${JSON.stringify(monsters, null, 1)}\n`);
console.log(`${monsters.length} monsters -> ${MONSTERS_OUT}`);
