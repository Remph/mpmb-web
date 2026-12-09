// The SRD monsters that come with the game master's area: src/dm/data/srd-creatures.json, made from Open5e's SRD 5.2
// files by tools/make-srd-monsters.ts (tools/open5e.ts). The file is checked for what Open5e got wrong before; the
// converter on a few rows written like Open5e's.
/* eslint-disable ts-patterns/no-magic-numbers -- numbers from the SRD stat blocks */
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { averageOf, crValue, GROUP_KINDS } from '../src/dm/monster.ts';
import type { Monster } from '../src/dm/monster.ts';
import { convertOpen5e } from '../tools/open5e.ts';
import type { Open5eAction, Open5eCreature, Row } from '../tools/open5e.ts';

const shipped = JSON.parse(fs.readFileSync('src/dm/data/srd-creatures.json', 'utf8')) as Monster[];

describe('the SRD monsters', () => {
  it('are all 331 of the SRD, each once', () => {
    expect(shipped).toHaveLength(331);
    expect(new Set(shipped.map((m) => m.id)).size).toBe(shipped.length);
  });

  it('have hit points that match their dice, scores from 1 to 30 and a challenge rating', () => {
    expect(shipped.filter((m) => averageOf(m.hpDice) !== m.hp).map((m) => m.name)).toEqual([]);
    const badScores = shipped.filter((m) => m.scores.some((s) => s === null || s < 1 || s > 30));
    expect(badScores.map((m) => m.name)).toEqual([]);
    expect(shipped.filter((m) => !Number.isFinite(crValue(m.cr))).map((m) => m.name)).toEqual([]);
  });

  it('put every text into a box', () => {
    const outOfBox = shipped.filter((m) => !m.groups.every((g) => GROUP_KINDS.includes(g.kind) && g.entries.length));
    expect(outOfBox.map((m) => m.name)).toEqual([]);
  });

  it('keep the Tiny ones Tiny, and the Octopus its real scores', () => {
    expect(shipped.find((m) => m.id === 'srd:bat')?.kind).toBe('Tiny Beast');
    expect(shipped.find((m) => m.id === 'srd:octopus')?.scores).toEqual([4, 15, 11, 3, 10, 4]);
  });

  it('give an attack its "Hit:" and a recharge its numbers', () => {
    const dragon = shipped.find((m) => m.id === 'srd:adult-red-dragon');
    const entries = dragon?.groups.flatMap((g) => g.entries) ?? [];
    expect(entries.find((e) => e.name === 'Rend')?.text).toMatch(
      /^Melee Attack Roll: \+14, reach 10 ft\. \*Hit:\* 13 /,
    );
    expect(entries.map((e) => e.name)).toContain('Fire Breath (Recharge 5–6)');
    expect(dragon?.groups.map((g) => g.kind)).toEqual(['traits', 'actions', 'legendary']);
  });

  it('give "Hit:" to flat damage and to an outcome without damage, and keep "ft or range" one sentence', () => {
    const text = (id: string, name: string): string | undefined =>
      shipped
        .find((m) => m.id === id)
        ?.groups.flatMap((g) => g.entries)
        .find((e) => e.name === name)?.text;
    expect(text('srd:bat', 'Bite')).toMatch(/reach 5 ft\. \*Hit:\* 1 Piercing damage/);
    expect(text('srd:roper', 'Tentacle')).toMatch(/reach 60 ft\. \*Hit:\* The target has/);
    expect(text('srd:archmage', 'Arcane Burst')).toMatch(/reach 5 ft or range 150 ft\. \*Hit:\*/);
    const all = shipped.flatMap((m) => m.groups.flatMap((g) => g.entries.map((e) => e.text)));
    expect(all.filter((t) => /Attack Roll:/.test(t) && !/\*Hit:\*/.test(t))).toEqual([]);
  });
});

const creature = (fields: Partial<Open5eCreature>): Row<Open5eCreature> => ({
  pk: 'srd-2024_test-imp',
  fields: {
    name: 'Test Imp',
    size: 'small',
    type: 'fiend',
    subcategory: 'devil',
    alignment: 'lawful evil',
    armor_class: 13,
    armor_detail: null,
    hit_points: 21,
    hit_dice: '6d4 + 6',
    challenge_rating: '1.000',
    initiative_bonus: 3,
    walk: 20,
    burrow: null,
    climb: null,
    fly: 40,
    swim: null,
    hover: false,
    passive_perception: 11,
    darkvision_range: 120,
    blindsight_range: null,
    tremorsense_range: null,
    truesight_range: null,
    languages_desc: 'Common, Infernal',
    damage_resistances_display: 'cold',
    damage_immunities_display: '',
    damage_vulnerabilities_display: '',
    condition_immunities_display: 'poisoned',
    ability_score_strength: 6,
    ability_score_dexterity: 17,
    ability_score_constitution: 13,
    ability_score_intelligence: 11,
    ability_score_wisdom: 12,
    ability_score_charisma: 14,
    saving_throw_dexterity: 3,
    saving_throw_wisdom: 3,
    skill_bonus_sleight_of_hand: 5,
    ...fields,
  },
});
const action = (fields: Partial<Open5eAction>): Row<Open5eAction> => ({
  pk: `srd-2024_test-imp_${fields.name ?? ''}`,
  fields: {
    parent: 'srd-2024_test-imp',
    name: 'Sting',
    desc: 'Melee Attack Roll: +5, reach 5 ft. 6 (1d6 + 3) Piercing damage.',
    action_type: 'ACTION',
    order_in_statblock: 1,
    uses_type: null,
    uses_param: null,
    ...fields,
  },
});

describe('the converter', () => {
  const [imp] = convertOpen5e({
    creatures: [creature({})],
    traits: [{ pk: 'x', fields: { parent: 'srd-2024_test-imp', name: 'Devil Sight', desc: 'Magical Darkness.' } }],
    actions: [
      action({ name: 'Shape-Shift', desc: 'It shape-shifts.', action_type: 'BONUS_ACTION', order_in_statblock: 3 }),
      action({ name: 'Sting', order_in_statblock: 1 }),
      action({ name: 'Scare', desc: 'DC 11.', uses_type: 'PER_DAY', uses_param: 1, order_in_statblock: 2 }),
      action({ name: 'Puff', desc: 'Puff.', uses_type: 'RECHARGE_ON_ROLL', uses_param: 6 }),
    ],
  });

  it('writes the header the way the app does', () => {
    expect(imp).toMatchObject({
      id: 'srd:test-imp',
      name: 'Test Imp',
      kind: 'Tiny Fiend (devil)',
      cr: '1',
      hp: 21,
      hpDice: '6d4+6',
      speed: '20 ft, Fly 40 ft',
      initiative: 3,
      defences: { resist: 'Cold', never: 'Poisoned' },
      notes: [
        'Skills Sleight of hand +5',
        'Senses Darkvision 120 ft; Passive Perception 11',
        'Languages Common, Infernal',
      ],
    });
    // Only the save that differs from the modifier is kept: Wisdom +3 against +1.
    expect(imp?.saves).toEqual([null, null, null, null, 3, null]);
  });

  it('sorts the actions into their boxes, in the stat block order, with their uses', () => {
    expect(imp?.groups.map((g) => [g.kind, g.entries.map((e) => e.name)])).toEqual([
      ['traits', ['Devil Sight']],
      ['actions', ['Puff (Recharge 6)', 'Sting', 'Scare (1/Day)']],
      ['bonus', ['Shape-Shift']],
    ]);
    expect(imp?.groups[1]?.entries[1]?.text).toBe(
      'Melee Attack Roll: +5, reach 5 ft. *Hit:* 6 (1d6 + 3) Piercing damage.',
    );
  });
});
