// Limited uses read from a stat block's own words, and how many of them are left.
/* eslint-disable ts-patterns/no-magic-numbers -- uses of test abilities */
import { describe, expect, it } from 'vitest';
import type { Monster } from './monster.ts';
import { legendaryUses, listUses, rechargeText, rollD6, usedOf, usesOf } from './uses.ts';
import file from './data/srd-creatures.json';

const srd = file as unknown as Monster[];
const named = (name: string) => usesOf({ kind: 'actions' }, { name, text: '' });

describe('uses in an ability’s name', () => {
  it.each([
    ['Dominate Mind (2/Day)', { name: 'Dominate Mind', total: 2, start: 0, recharge: null }],
    ['Acid Breath (Recharge 5–6)', { name: 'Acid Breath', total: 1, start: 0, recharge: 5 }],
    ['Teleport (Recharge 4-6)', { name: 'Teleport', total: 1, start: 0, recharge: 4 }],
    ['Rock (Recharge 6)', { name: 'Rock', total: 1, start: 0, recharge: 6 }],
    ['Feuerodem (Aufladung 5–6)', { name: 'Feuerodem', total: 1, start: 0, recharge: 5 }],
    ['Legendäre Resistenz (3/Tag)', { name: 'Legendäre Resistenz', total: 3, start: 0, recharge: null }],
    ['Bite (Bat Form Only; Recharge 5–6)', { name: 'Bite', total: 1, start: 0, recharge: 5 }],
    ['Charm (Human Form Only, 2/Day)', { name: 'Charm', total: 2, start: 0, recharge: null }],
    ['Nebel (Aufladung nach einer langen Rast)', { name: 'Nebel', total: 1, start: 0, recharge: null }],
    ['Phantasms (Recharge after a Short or Long Rest)', { name: 'Phantasms', total: 1, start: 0, recharge: null }],
  ])('%s', (name, uses) => {
    expect(named(name)).toMatchObject(uses);
  });

  it('counts the one more in its lair, which starts as used', () => {
    expect(named('Legendary Resistance (3/Day, or 4/Day in Lair)')).toMatchObject({ total: 4, start: 1 });
    expect(named('Legendary Resistance (3/Day, 4/Day in Lair)')).toMatchObject({ total: 4, start: 1 });
    expect(named('Legendäre Resistenz (3/Tag oder 4/Tag im Hort)')).toMatchObject({ total: 4, start: 1 });
  });

  it.each(['Rend', 'Wing Attack (Costs 2 Actions)', 'Adhesive (Object Form Only)', 'Nap (0/Day)', 'Swarm (5000/Day)'])(
    'finds none in %s',
    (name) => {
      expect(named(name)).toBeNull();
    },
  );

  it('keeps abilities of one name in two boxes apart', () => {
    const entry = { name: 'Howl (1/Day)', text: '' };
    expect(usesOf({ kind: 'actions' }, entry)?.key).not.toBe(usesOf({ kind: 'bonus' }, entry)?.key);
  });
});

describe('uses in boxes of the monster’s own', () => {
  it('are told by the box’s title', () => {
    const nova = { name: 'Nova (1/Day)', text: '' };
    const keyIn = (title: string) => usesOf({ kind: 'other', title }, nova)?.key;
    expect(keyIn('Phase One')).not.toBe(keyIn('Phase Two'));
  });
});

describe('uses of the spells in a list', () => {
  const entry = { name: 'Spellcasting', text: '' };

  it('gives each spell of "Each" its own', () => {
    const list = listUses({ kind: 'actions' }, entry, '- **2/Day Each:** Fly, Animal Shapes (level 9, two targets)');
    expect(list?.lead).toBe('- **2/Day Each:** ');
    expect(list?.shared).toBeNull();
    expect(list?.spells.map((s) => [s.text, s.uses?.total])).toEqual([
      ['Fly', 2],
      ['Animal Shapes (level 9, two targets)', 2],
    ]);
    expect(new Set(list?.spells.map((s) => s.uses?.key)).size).toBe(2);
  });

  it('reads a pasted line too, a German one, and one spell without "Each"', () => {
    expect(
      listUses({ kind: 'traits' }, entry, '3/day each: charm person, dream.')?.spells.map((s) => s.uses?.name),
    ).toEqual(['charm person', 'dream']);
    expect(listUses({ kind: 'traits' }, entry, '1/Tag jeweils: Fliegen, Licht')?.spells).toHaveLength(2);
    expect(listUses({ kind: 'traits' }, entry, '- **1/Day:** Spirit Guardians')?.spells[0]?.uses?.total).toBe(1);
  });

  it('shares the uses when a line of several doesn’t say "Each"', () => {
    const list = listUses({ kind: 'traits' }, entry, '2/Day: Fly, Light');
    expect(list?.shared?.total).toBe(2);
    expect(list?.spells.map((s) => s.uses)).toEqual([null, null]);
  });

  it.each([
    ['1/Day Each: *dream*, scrying', '1/Day Each: '],
    ['**1/Day Each:** *dream, scrying*', '**1/Day Each:** '],
    ['- **1/Day Each**: dream, scrying', '- **1/Day Each**: '],
    ['* *1/Day Each:* dream, scrying', '* *1/Day Each:* '],
  ])('leaves no lone mark of bold or italic words: %s', (line, lead) => {
    const list = listUses({ kind: 'traits' }, entry, line);
    expect(list?.lead).toBe(lead);
    expect(list?.spells.map((s) => [s.text, s.uses?.name])).toEqual([
      ['dream', 'dream'],
      ['scrying', 'scrying'],
    ]);
  });

  it('counts an ability with uses in its own name only once', () => {
    expect(
      listUses({ kind: 'actions' }, { name: 'Fog Cloud (1/Day)', text: '' }, '- **1/Day Each:** Fog Cloud'),
    ).toBeNull();
  });

  it.each(['- **At Will:** Light', 'It regains 2/Day: no.', '1\tCurdle. DC 15', '2/Day Each:', '- **2/Day Each:**'])(
    'is none: %s',
    (line) => {
      expect(listUses({ kind: 'actions' }, entry, line)).toBeNull();
    },
  );

  it('reads a long hostile text quickly', () => {
    const start = performance.now();
    [
      '(1/Day',
      '(Recharge ',
      '(3/Day, or 4/Day in Lair',
      '1/Day Each: (',
      ',(',
      '* ',
      '*',
      '(a,',
      '(1/Day ' + '1'.repeat(20_000),
    ].forEach((part) => {
      const text = part.repeat(Math.ceil(20_000 / part.length));
      usesOf({ kind: 'actions' }, { name: text, text: '' });
      listUses({ kind: 'actions' }, entry, text);
      listUses({ kind: 'actions' }, entry, `1/Day Each: ${text}`);
    });
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe('the dots', () => {
  const breath = named('Acid Breath (Recharge 5–6)')!;
  const resistance = named('Legendary Resistance (3/Day, or 4/Day in Lair)')!;

  it('start full, the one for the lair used', () => {
    expect(usedOf({}, breath)).toBe(0);
    expect(usedOf({}, resistance)).toBe(1);
    expect(usedOf({ [resistance.key]: 0 }, resistance)).toBe(0);
  });

  it('stay within what there is when the block was changed meanwhile', () => {
    expect(usedOf({ [breath.key]: 7 }, breath)).toBe(1);
    expect(usedOf({ [breath.key]: -2 }, breath)).toBe(0);
  });

  it('come back on a d6', () => {
    expect([rollD6(() => 0), rollD6(() => 0.9999)]).toEqual([1, 6]);
    expect([rechargeText(5), rechargeText(6)]).toEqual(['5–6', '6']);
  });

  it('count legendary actions only in their own box, and only a number that fits', () => {
    const entries = [{ name: 'Pounce', text: '' }];
    expect(legendaryUses({ kind: 'legendary', uses: 3, entries }, 'Legendary actions')?.total).toBe(3);
    expect(legendaryUses({ kind: 'legendary', entries }, 'Legendary actions')).toBeNull();
    expect(legendaryUses({ kind: 'legendary', uses: 1e9, entries }, 'Legendary actions')).toBeNull();
    expect(legendaryUses({ kind: 'legendary', uses: 2.5, entries }, 'Legendary actions')).toBeNull();
    expect(legendaryUses({ kind: 'other', uses: 3, entries }, 'Legendary actions')).toBeNull();
  });
});

describe('the SRD’s monsters', () => {
  const LIMITED = /\/Day|Recharge/;
  const entriesOf = (monster: Monster) => monster.groups.flatMap((g) => g.entries.map((e) => ({ g, e })));

  it('have dots for every use their names and lists tell', () => {
    const missed = srd.flatMap((monster) =>
      entriesOf(monster).flatMap(({ g, e }) => {
        const own = usesOf(g, e);
        if (LIMITED.test(e.name)) return own ? [] : [`${monster.name}: ${e.name}`];
        return e.text
          .split('\n')
          .filter((line) => LIMITED.test(line) && !listUses(g, e, line))
          .map((line) => `${monster.name}: ${line}`);
      }),
    );
    expect(missed).toEqual([]);
  });

  it('never share a dot between two abilities of one monster', () => {
    const twice = srd.filter((monster) => {
      const keys = entriesOf(monster).flatMap(({ g, e }) => [
        ...(usesOf(g, e) ? [usesOf(g, e)!.key] : []),
        ...e.text
          .split('\n')
          .flatMap((line) => listUses(g, e, line)?.spells ?? [])
          .flatMap((s) => (s.uses ? [s.uses.key] : [])),
      ]);
      return new Set(keys).size !== keys.length;
    });
    expect(twice.map((m) => m.name)).toEqual([]);
  });
});
