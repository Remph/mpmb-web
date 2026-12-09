// The SRD monsters that come with the game master's area are made from MPMB's creature list by
// tools/make-creatures.ts. After an update of vendor/mpmb this fails until the file is made again.
/* eslint-disable ts-patterns/no-magic-numbers -- expected values from the SRD stat blocks */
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
    const outOfBox = made.filter((m) => !m.groups.every((g) => GROUP_KINDS.includes(g.kind) && g.entries.length > 0));
    expect(outOfBox.map((m) => m.name)).toEqual([]);
    expect(made.filter((m) => JSON.stringify(m).includes('[THIS]')).map((m) => m.name)).toEqual([]);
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
    // The save attack opens with range, DC and outcome.
    // Matches: "20 ft, DC 10 Wis save. Failure: Frightened." Rejects: "20 ft, +4 to hit."
    // Try it: https://regex101.com/?regex=%5E20%20ft%2C%20DC%2010%20Wis%20save%5C.%20Failure%3A%20Frightened%5C.&testString=20%20ft%2C%20DC%2010%20Wis%20save.%20Failure%3A%20Frightened.
    expect(scare?.text).toMatch(/^20 ft, DC 10 Wis save\. Failure: Frightened\./);
    const ape = made.find((m) => m.id === 'srd:giant-ape');
    expect(ape?.groups.find((g) => g.kind === 'bonus')?.entries.map((e) => e.name)).toEqual(['Leap']);
    // A full text with its own outcome is not doubled by the attack's numbers: one "Failure:", not two.
    // Matches: "Failure:" in "*Failure:* 7d6". Rejects: "Failure to".
    // Try it: https://regex101.com/?regex=Failure%3A&testString=*Failure%3A*%207d6
    const toss = ape?.groups.flatMap((g) => g.entries).find((e) => e.name.startsWith('Boulder Toss'));
    expect(toss?.text.match(/Failure:/g)).toHaveLength(1);
    // "*Failure*:" (the colon outside the emphasis) counts too, and the DC stays in front when the text lacks it.
    const golem = made.find((m) => m.id === 'srd:iron-golem');
    const breath = golem?.groups.flatMap((g) => g.entries).find((e) => e.name.startsWith('Poison Breath'));
    expect(breath?.text.match(/Failure/g)).toHaveLength(1);
    expect(breath?.text).toMatch(/^60-ft Cone, DC 18\. /);
    const guardian = made.find((m) => m.id === 'srd:shield-guardian');
    expect(guardian?.groups.find((g) => g.kind === 'reactions')?.entries.map((e) => e.name)).toEqual(['Protection']);
  });

  it('show an attack whose full text MPMB keeps among the traits once, as an action', () => {
    for (const [id, name] of [
      ['srd:giant-spider', 'Web (Recharge 5-6)'],
      ['srd:giant-crab', 'Claw'],
    ]) {
      const monster = made.find((m) => m.id === id);
      const places = monster?.groups.filter((g) => g.entries.some((e) => e.name === name)).map((g) => g.kind);
      expect(places).toEqual(['actions']);
    }
    const web = made
      .find((m) => m.id === 'srd:giant-spider')
      ?.groups.flatMap((g) => g.entries)
      .find((e) => e.name === 'Web (Recharge 5-6)');
    expect(web?.text).toMatch(/^60 ft, DC 13 Dex save\. .*Restrained condition/);
  });

  it('keep a better initiative and the saves a monster is good at', () => {
    expect(made.find((m) => m.id === 'srd:wight')?.initiative).toBe(4);
    expect(made.find((m) => m.id === 'srd:iron-golem')?.initiative).toBe(9);
    expect(made.filter((m) => m.saves.some((s) => s !== null)).length).toBeGreaterThan(10);
  });
});
