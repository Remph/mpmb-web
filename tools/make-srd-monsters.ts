// Writes the SRD monsters that come with the game master's area (src/dm/data/srd-creatures.json) from Open5e's SRD 5.2
// data (tools/open5e.ts), downloaded from one pinned commit so the file only changes when this pin does, and the
// stat block headers of the SRD 5.2.1 PDF (tools/srd-pdf.ts), which fill Open5e's gaps.
// Needs poppler's pdftotext and pdfinfo (Linux: poppler-utils; Windows: e.g. the poppler builds on conda-forge).
// Usage: node tools/make-srd-monsters.ts            (downloads the three files and the PDF)
//        node tools/make-srd-monsters.ts <folder>   (reads them from a folder, the PDF as SRD_CC_v5.2.1.pdf)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { convertOpen5e } from './open5e.ts';
import type { Open5eData } from './open5e.ts';
import { columnsText, headersOf } from './srd-pdf.ts';

/** open5e-api's main branch on 2026-12-09. */
export const OPEN5E_COMMIT = '1253adb7e58dde6cae556c6bd3515dcb521b723e';
const BASE = `https://raw.githubusercontent.com/open5e/open5e-api/${OPEN5E_COMMIT}/data/v2/wizards-of-the-coast/srd-2024`;
const FILES = { creatures: 'Creature.json', actions: 'CreatureAction.json', traits: 'CreatureTrait.json' } as const;
/** The SRD 5.2.1 as Wizards of the Coast publishes it (linked from https://www.dndbeyond.com/srd). */
const SRD_PDF = 'SRD_CC_v5.2.1.pdf';
const SRD_URL = `https://media.dndbeyond.com/compendium-images/srd/5.2/${SRD_PDF}`;
export const MONSTERS_OUT = 'src/dm/data/srd-creatures.json';

async function read(folder: string | undefined, file: string): Promise<unknown> {
  if (folder) return JSON.parse(fs.readFileSync(path.join(folder, file), 'utf8')) as unknown;
  const response = await fetch(`${BASE}/${file}`);
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  return (await response.json()) as unknown;
}

/** The PDF's path: in the folder, or downloaded to a temporary one. */
async function srdPdf(folder: string | undefined): Promise<string> {
  if (folder) return path.join(folder, SRD_PDF);
  const response = await fetch(SRD_URL);
  if (!response.ok) throw new Error(`${SRD_PDF}: HTTP ${response.status}`);
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'srd-')), SRD_PDF);
  fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  return file;
}

const folder = process.argv[2];
const [creatures, actions, traits, pdf] = await Promise.all([
  read(folder, FILES.creatures),
  read(folder, FILES.actions),
  read(folder, FILES.traits),
  srdPdf(folder),
]);
const headers = headersOf(columnsText(pdf));
const monsters = convertOpen5e({ creatures, actions, traits } as Open5eData, headers);
fs.mkdirSync(path.dirname(MONSTERS_OUT), { recursive: true });
fs.writeFileSync(MONSTERS_OUT, `${JSON.stringify(monsters, null, 1)}\n`);
console.log(`${monsters.length} monsters -> ${MONSTERS_OUT}`);
