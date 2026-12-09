// The SRD monsters that come with the game master's area are made from MPMB's creature list by
// tools/make-creatures.ts. After an update of vendor/mpmb this fails until the file is made again.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { averageOf, GROUP_KINDS } from '../src/dm/monster.ts';
import type { Monster } from '../src/dm/monster.ts';
import { convertCreatures } from '../tools/creatures.ts';

const made = convertCreatures(fs.readFileSync('vendor/mpmb/_variables/ListsCreatures.js', 'utf8'));
const shipped = JSON.parse(fs.readFileSync('src/dm/data/srd-creatures.json', 'utf8')) as Monster[];

describe('the SRD monsters', () => {
  it('are up to date with MPMB\'s list (run "node tools/make-creatures.ts")', () => {
    expect(shipped).toEqual(made);
  });

  it("are MPMB's SRD creatures, each once", () => {
    expect(made.length).toBeGreaterThanOrEqual(120);
    expect(new Set(made.map((m) => m.id)).size).toBe(made.length);
  });

  it('have hit points that match their hit dice', () => {
    expect(made.filter((m) => averageOf(m.hpDice) !== m.hp).map((m) => m.name)).toEqual([]);
  });

  it('put every text into a box, with no stand-in for the name left', () => {
    for (const monster of made) {
      expect(monster.groups.every((g) => GROUP_KINDS.includes(g.kind) && g.entries.length > 0)).toBe(true);
      expect(JSON.stringify(monster)).not.toContain('[THIS]');
    }
  });

  it('write an attack with its numbers (the wolf)', () => {
    const wolf = made.find((m) => m.id === 'srd:wolf');
    expect(wolf).toMatchObject({ name: 'Wolf', kind: 'Medium Beast', cr: '1/4', ac: 12, hp: 11, hpDice: '2d8+2' });
    expect(wolf?.groups.find((g) => g.kind === 'actions')?.entries[0]).toEqual({
      name: 'Bite',
      text: 'Melee (5 ft), +4 to hit. Hit: 5 (1d6+2) piercing damage. Medium or smaller creature is knocked Prone.',
    });
  });

  it('give a save attack its DC, and sort bonus actions and reactions into their boxes', () => {
    const quasit = made.find((m) => m.id === 'srd:quasit');
    const scare = quasit?.groups.flatMap((g) => g.entries).find((e) => e.name.startsWith('Scare'));
    expect(scare?.text).toMatch(/^20 ft, DC 10 Wis save\. Failure: Frightened\./);
    const ape = made.find((m) => m.id === 'srd:giant-ape');
    expect(ape?.groups.find((g) => g.kind === 'bonus')?.entries.map((e) => e.name)).toEqual(['Leap']);
    const guardian = made.find((m) => m.id === 'srd:shield-guardian');
    expect(guardian?.groups.find((g) => g.kind === 'reactions')?.entries.map((e) => e.name)).toEqual(['Protection']);
  });

  it('keep a better initiative and the saves a monster is good at', () => {
    expect(made.find((m) => m.id === 'srd:wight')?.initiative).toBe(4);
    expect(made.find((m) => m.id === 'srd:iron-golem')?.initiative).toBe(9);
    expect(made.filter((m) => m.saves.some((s) => s !== null)).length).toBeGreaterThan(10);
  });
});
