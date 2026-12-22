// The SRD monsters that come with the game master's area: src/dm/data/srd-creatures.json, made from Open5e's SRD 5.2
// files and the SRD 5.2.1 PDF's stat block headers by tools/make-srd-monsters.ts (tools/open5e.ts, tools/srd-pdf.ts).
// The file is checked for what Open5e got wrong before; the converter and the header reader on a few rows.
/* eslint-disable ts-patterns/no-magic-numbers -- numbers from the SRD stat blocks */
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { averageOf, crValue, GROUP_KINDS } from '../src/dm/monster.ts';
import type { Monster } from '../src/dm/monster.ts';
import { convertOpen5e } from '../tools/open5e.ts';
import type { Open5eAction, Open5eCreature, Row } from '../tools/open5e.ts';
import { headersOf } from '../tools/srd-pdf.ts';
import type { SrdHeader } from '../tools/srd-pdf.ts';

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

  // Open5e lacks all of these; the SRD 5.2.1 PDF's headers put them back.
  it('have the SRD 5.2.1 header: tags, vulnerabilities, physical resistances, form speeds, legendary uses', () => {
    const byId = (id: string): Monster | undefined => shipped.find((m) => m.id === id);
    expect(byId('srd:imp')?.kind).toBe('Tiny Fiend (Devil)');
    expect(byId('srd:mage')?.kind).toBe('Medium or Small Humanoid (Wizard)');
    expect(byId('srd:swarm-of-rats')?.kind).toBe('Medium Swarm of Tiny Beasts');
    expect(byId('srd:skeleton')?.defences).toEqual({
      vulnerable: 'Bludgeoning',
      immune: 'Poison',
      never: 'Exhaustion, Poisoned',
    });
    expect(byId('srd:ghost')?.defences.resist).toBe(
      'Acid, Bludgeoning, Cold, Fire, Lightning, Piercing, Slashing, Thunder',
    );
    expect(byId('srd:werewolf')?.speed).toBe('30 ft, 40 ft (wolf form only)');
    expect(byId('srd:bone-devil')?.notes).toContain(
      'Senses Darkvision 120 ft (unimpeded by magical Darkness); Passive Perception 12',
    );
    expect(byId('srd:adult-red-dragon')?.groups.find((g) => g.kind === 'legendary')?.uses).toBe(3);
    const withLegendary = shipped.filter((m) => m.groups.some((g) => g.kind === 'legendary'));
    expect(withLegendary.filter((m) => !m.groups.some((g) => g.uses)).map((m) => m.name)).toEqual([]);
    const vulnerable = shipped.filter((m) => m.defences.vulnerable).length;
    expect(vulnerable).toBe(15);
  });

  it('have the SRD 5.2.1 texts where Open5e has the SRD 5.2 or lost one', () => {
    const entries = (id: string): { name: string; text: string }[] =>
      shipped.find((m) => m.id === id)?.groups.flatMap((g) => g.entries) ?? [];
    expect(entries('srd:awakened-tree').find((e) => e.name === 'Slam')?.text).toContain('14 (3d6 + 4)');
    expect(entries('srd:black-pudding').map((e) => e.name)).toContain('Split');
    expect(entries('srd:night-hag').find((e) => e.name === 'Coven Magic')?.text).toContain('spell save DC 14');
    // Italics the stat block draws: no underscores left, and traits' outcomes too.
    const all = shipped.flatMap((m) => m.groups.flatMap((g) => g.entries.map((e) => e.text)));
    expect(all.filter((t) => /(?<!\w)_\S/.test(t))).toEqual([]);
    expect(entries('srd:dust-mephit').find((e) => e.name === 'Death Burst')?.text).toContain('*Failure:*');
  });

  it('show a linked rule by its name only, without the code of the link', () => {
    const text = (id: string, name: string): string | undefined =>
      shipped
        .find((m) => m.id === id)
        ?.groups.flatMap((g) => g.entries)
        .find((e) => e.name === name)?.text;
    expect(text('srd:adult-bronze-dragon', 'Thunderclap')).toContain('in a 20-foot-radius Sphere centered on a point');
    expect(text('srd:gelatinous-cube', 'Engulf')).toContain('(see the Ooze Cube trait)');
    expect(text('srd:behir', 'Swallow')).toContain('has Total Cover against attacks');
    expect(text('srd:rakshasa', 'Cursed Touch')).toMatch(/no benefit from finishing a Short or Long Rest\.$/);
    // Every text of a monster, its header lines too. A "[" alone is fine: "20 ft. [hover]" is the SRD's own.
    const texts = (m: Monster): string[] => [
      m.name,
      m.kind,
      m.speed,
      ...m.notes,
      ...Object.values(m.defences),
      ...m.groups.flatMap((g) => g.entries.flatMap((e) => [e.name, e.text])),
    ];
    expect(shipped.filter((m) => texts(m).some((t) => /[|{}]|\[[A-Z]/.test(t))).map((m) => m.name)).toEqual([]);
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

const testImpHeader: SrdHeader = {
  name: 'Test Imp',
  kind: 'Tiny Fiend (Devil)',
  speed: '20 ft, Fly 40 ft',
  resist: 'Cold',
  vulnerable: '',
  immune: '',
  never: 'Poisoned',
  senses: 'Darkvision 120 ft (unimpeded by magical Darkness); Passive Perception 11',
  legendaryUses: null,
};

describe('the converter', () => {
  const headers = new Map([['Test Imp', testImpHeader]]);
  const [imp] = convertOpen5e(
    {
      creatures: [creature({})],
      traits: [{ pk: 'x', fields: { parent: 'srd-2024_test-imp', name: 'Devil Sight', desc: 'Magical Darkness.' } }],
      actions: [
        action({ name: 'Shape-Shift', desc: 'It shape-shifts.', action_type: 'BONUS_ACTION', order_in_statblock: 3 }),
        action({ name: 'Sting', order_in_statblock: 1 }),
        action({ name: 'Scare', desc: 'DC 11.', uses_type: 'PER_DAY', uses_param: 1, order_in_statblock: 2 }),
        action({ name: 'Puff', desc: 'Puff.', uses_type: 'RECHARGE_ON_ROLL', uses_param: 6 }),
      ],
    },
    headers,
  );

  it('writes the header the way the app does', () => {
    expect(imp).toMatchObject({
      id: 'srd:test-imp',
      name: 'Test Imp',
      kind: 'Tiny Fiend (Devil)',
      cr: '1',
      hp: 21,
      hpDice: '6d4+6',
      speed: '20 ft, Fly 40 ft',
      initiative: 3,
      defences: { resist: 'Cold', never: 'Poisoned' },
      notes: [
        'Skills Sleight of Hand +5',
        'Senses Darkvision 120 ft (unimpeded by magical Darkness); Passive Perception 11',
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

  it("stops on a creature the PDF doesn't have, rather than show Open5e's header", () => {
    expect(() =>
      convertOpen5e({ creatures: [creature({ name: 'Nobody' })], traits: [], actions: [] }, headers),
    ).toThrow('Nobody');
  });
});

describe("the SRD PDF's stat block headers", () => {
  // As pdftotext gives one column: a name, sometimes a blank line, the kind line, AC, then the header lines.
  const text = [
    'Werebear',
    'Werebear',
    'Medium or Small Monstrosity (Lycanthrope), Neutral Good',
    'AC 15\t',
    'Initiative +3 (13)',
    'HP 135 (18d8 + 54)',
    'Speed 30 ft., 40 ft. (bear form only), Climb 30 ft. (bear',
    'form only)',
    'MOD SAVE',
    'Str 19 +4 +4',
    'Senses Darkvision 60 ft.; Passive Perception 17',
    'Languages Common (can’t speak in bear form)',
    'CR 5 (XP 1,800; PB +3)',
    '',
    'Will-o’-Wisp',
    '',
    'Tiny Undead, Chaotic Evil',
    'AC 19',
    'Speed 5 ft., Fly 50 ft. (hover)',
    'Resistances Acid, Bludgeoning, Cold, Fire, Necrotic,',
    'Piercing, Slashing',
    'Immunities Lightning, Poison; Exhaustion, Grappled',
    'Senses Darkvision 120 ft.; Passive Perception 12',
    'CR 2 (XP 450; PB +2)',
    'Ephemeral. The wisp can’t wear or carry anything.',
    '',
    'Skeleton',
    'Medium Undead, Lawful Evil',
    'AC 13',
    'Speed 30 ft.',
    'Vulnerabilities Bludgeoning',
    'Immunities Exhaustion, Poisoned',
    'CR 1/4 (XP 50; PB +2)',
    'Immunities Fire',
    'Legendary Action Uses: 3 (4 in Lair). Immediately after',
  ].join('\n');
  const headers = headersOf(text);

  it('reads the kind without the alignment, the speed in "ft", lines that run on', () => {
    expect(headers.get('Werebear')).toMatchObject({
      kind: 'Medium or Small Monstrosity (Lycanthrope)',
      speed: '30 ft, 40 ft (bear form only), Climb 30 ft (bear form only)',
      senses: 'Darkvision 60 ft; Passive Perception 17',
      legendaryUses: null,
    });
  });

  it('splits immunities into damage and conditions, with the plain apostrophe in the name', () => {
    expect(headers.get("Will-o'-Wisp")).toMatchObject({
      kind: 'Tiny Undead',
      resist: 'Acid, Bludgeoning, Cold, Fire, Necrotic, Piercing, Slashing',
      immune: 'Lightning, Poison',
      never: 'Exhaustion, Grappled',
    });
  });

  it('reads condition immunities alone as conditions, nothing below the CR line, and the legendary uses', () => {
    expect(headers.get('Skeleton')).toMatchObject({
      vulnerable: 'Bludgeoning',
      immune: '',
      never: 'Exhaustion, Poisoned',
      legendaryUses: 3,
    });
  });
});
