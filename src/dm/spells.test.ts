/* eslint-disable ts-patterns/no-magic-numbers -- levels, save DCs and bonuses of the test spells */
import { describe, expect, it, test } from 'vitest';
import type { ListedSpell } from '../engine/spell-text.ts';
import type { Entry, Group } from './monster.ts';
import {
  castingOf,
  castsSpells,
  hasSpells,
  isSpellAttack,
  readSpells,
  spellBlocks,
  spellFinder,
  type SpellPiece,
} from './spells.ts';

const spell = (name: string, more: Partial<ListedSpell> = {}): ListedSpell => ({
  name,
  alt: '',
  level: 1,
  school: 'Evocation',
  time: 'Act',
  range: '60 ft',
  components: 'V,S',
  duration: 'Instantaneous',
  concentration: false,
  save: '',
  text: 'It works.',
  added: false,
  ...more,
});

const LIST = [
  spell('Light'),
  spell('Fly'),
  spell('Shield'),
  spell('Fear'),
  spell('Cure Wounds'),
  spell('Mass Cure Wounds'),
  spell("Hunter's Mark"),
  spell('Enlarge/Reduce'),
  spell("Melf's Acid Arrow", { alt: 'Acid Arrow' }),
];
const spellsIn = spellFinder(LIST);
const named = (text: string) => spellsIn(text).flatMap((piece) => (piece.spell ? [piece.spell.name] : []));

describe('the spells in a text', () => {
  test.each([
    ['- **At Will:** Light, Fly', ['Light', 'Fly']],
    ['at will: light, fly', ['Light', 'Fly']],
    ['The mage casts Shield in response to the trigger.', ['Shield']],
    ['It casts Fear, using the same ability.', ['Fear']],
    ['Mass Cure Wounds, Cure Wounds', ['Mass Cure Wounds', 'Cure Wounds']],
    ['Hunter’s Mark, Enlarge/Reduce, Acid Arrow', ["Hunter's Mark", 'Enlarge/Reduce', "Melf's Acid Arrow"]],
  ])('%s', (text, names) => {
    expect(named(text)).toEqual(names);
  });

  test.each([
    'It casts a bright light on the wall.',
    'In Bright Light it has a Fly Speed of 30 feet.',
    'Lightning, Flying, Dimlight',
  ])('words of their own are none: %s', (text) => {
    expect(named(text)).toEqual([]);
  });

  it('say the level they are cast at, and nothing of the text is lost', () => {
    const text = '2/Day Each: Fly (level 5 version), Fear (5th-level version), Shield (self only) and more';
    const pieces = spellsIn(text);
    expect(pieces.filter((piece) => piece.spell).map(({ level }) => level)).toEqual([5, 5, undefined]);
    expect(pieces.map((piece) => piece.text).join('')).toBe(text);
  });

  test.each([
    ['Cantrips (at will): *light, fly*', 'Cantrips (at will): [Light], [Fly]'],
    ['It casts **Fear** or *shield*, *slowly*.', 'It casts [Fear] or [Shield], *slowly*.'],
    ['**At Will:** *Light*, fly*', '**At Will:** [Light], [Fly]*'],
    ['***Shield.*** It casts *Fear* (5th-level version).', '[Shield]. It casts [Fear 5] (5th-level version).'],
  ])('leave no half of the marks round them: %s', (text, shown) => {
    const name = ({ spell: one, level }: SpellPiece) => (level ? `${one?.name} ${level}` : one?.name);
    expect(
      spellsIn(text)
        .map((piece) => (piece.spell ? `[${name(piece)}]` : piece.text))
        .join(''),
    ).toBe(shown);
  });

  it('come from the add-on script when both know one', () => {
    const own = spell('Fly', { added: true, text: 'Higher.' });
    expect(spellFinder([...LIST, own])('Fly')[0]?.spell).toBe(own);
  });

  it('are none without a list, and a name with odd signs breaks nothing', () => {
    expect(spellFinder([])('Fly')).toEqual([{ text: 'Fly' }]);
    expect(spellFinder([spell('Boom! (big) [x]*'), spell('  ')])('Boom! (big) [x]*, Fly')[0]?.spell).toBeDefined();
    expect(spellsIn('')).toEqual([{ text: '' }]);
  });

  it('are none when the list is more than the browser can search for: the text stays as it is', () => {
    const list = [...LIST, spell('Ab '.repeat(15_000).trim())];
    expect(spellFinder(list)('casts Fly')).toEqual([{ text: 'casts Fly' }]);
  });

  it('are found among as many names as one search takes, and quickly; names past that stay plain text', () => {
    const many = Array.from({ length: 50_000 }, (_, i) => spell(`Spell ${i}`.padEnd(100, 'x')));
    const find = spellFinder([...LIST, ...many]);
    expect(find('casts Fly')[1]?.spell?.name).toBe('Fly');
    expect(find(many[0]?.name ?? '')[0]?.spell).toBe(many[0]);
    expect(find(many.at(-1)?.name ?? '')).toEqual([{ text: many.at(-1)?.name }]);
  });
});

const entry = (name: string, text: string): Entry => ({ name, text });
const group = (...entries: Entry[]): Group => ({ kind: 'actions', entries });

describe('what a monster casts', () => {
  const casting = entry('Spellcasting', 'It casts one of these (spell save DC 17, +9 to hit with spell attacks):');
  const shield = entry('Protective Magic', 'It casts Shield, using the same spellcasting ability as Spellcasting.');
  const claw = entry('Claw', 'Melee Attack Roll: +5, reach 5 ft.');

  it('is asked only of abilities that cast', () => {
    expect([casting, shield, claw].map(castsSpells)).toEqual([true, true, false]);
    expect(castsSpells(entry('Zauberwirken', ''))).toBe(true);
    expect(hasSpells({ groups: [group(claw)] })).toBe(false);
    expect(hasSpells({ groups: [group(claw), group(shield)] })).toBe(true);
  });

  it('goes with the numbers of the ability, else with those of its Spellcasting', () => {
    const monster = { groups: [group(claw, shield), group(casting)] };
    expect(castingOf(monster, shield)).toEqual({ dc: 17, attack: 9 });
    const own = entry('Curse', 'It casts Fear (spell save DC 12).');
    expect(castingOf(monster, own)).toEqual({ dc: 12, attack: null });
    expect(castingOf({ groups: [group(shield)] }, shield)).toEqual({ dc: null, attack: null });
    const german = entry('Zauberwirken', 'Er wirkt einen Zauber (Zauberrettungswurf-SG 15).');
    expect(castingOf({ groups: [group(german)] }, german).dc).toBe(15);
  });

  it('needs an attack roll when its text says so', () => {
    expect(isSpellAttack({ text: 'Make a ranged spell attack against the target.' })).toBe(true);
    expect(isSpellAttack({ text: 'The target makes a Wisdom saving throw.' })).toBe(false);
  });
});

describe("a spell's text", () => {
  it('is paragraphs and tables, its marks as the stat block has them', () => {
    expect(spellBlocks('***Slot.*** More.\n\nRoll:\nd6\t\tColour\n1\tRed\n Done. ')).toEqual([
      { rows: null, text: '**Slot.** More.' },
      { rows: null, text: 'Roll:' },
      {
        rows: [
          ['d6', 'Colour'],
          ['1', 'Red'],
        ],
      },
      { rows: null, text: 'Done.' },
    ]);
  });
});

it("a spell's text with a table of many thousand rows is read at once", () => {
  const rows = 60_000;
  const [table] = spellBlocks('1\tRed\n'.repeat(rows));
  expect(table?.rows).toHaveLength(rows);
});

describe('what the engine answers', () => {
  it('passes when it is a spell; one without a name is left out, and odd fields are empty', () => {
    const fly = spell('Fly');
    const odd = { name: 'Odd', level: '3', text: ['x'], save: null, concentration: 'yes', more: 1 };
    expect(readSpells([fly, null, 'Fly', { ...fly, name: 5 }, { ...fly, name: ' ' }, odd])).toEqual([
      fly,
      spell('Odd', { level: 0, school: '', time: '', range: '', components: '', duration: '', text: '' }),
    ]);
    expect(readSpells(undefined)).toEqual([]);
  });

  it('leaves out a spell with a name far too long, and keeps the others', () => {
    const fly = spell('Fly');
    const long = 'Ab '.repeat(50).trim();
    const read = readSpells([spell(long), fly, spell('Light', { alt: long })]);
    expect(read).toEqual([fly, spell('Light')]);
    expect(spellFinder(read)('casts Fly')[1]?.spell).toEqual(fly);
  });

  it('cuts a text far longer than any spell', () => {
    const [read] = readSpells([spell('Fly', { text: 'x'.repeat(30_000), range: 'y'.repeat(30_000) })]);
    expect([read?.text.length, read?.range.length]).toEqual([20_000, 500]);
  });
});
