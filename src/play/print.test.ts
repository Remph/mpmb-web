// The print layout's parts and pencil marks, on the reference characters and a blank sheet.
import { describe, expect, it } from 'vitest';
import { openSheet, referenceSheet } from '../../test/characters.ts';
import type { ReferenceCharacter } from '../../test/characters.ts';
import { viewsOf } from '../worker/views.ts';
import {
  PRINT_PARTS,
  choosesSpells,
  filledNotes,
  firstPiece,
  itemPiece,
  listedNames,
  marks,
  paperSpells,
  poolLeft,
  printableParts,
  spellMarks,
} from './print.ts';
import { readSpells } from './spells.ts';
import type { SpellSource } from './spells.ts';

describe('print parts', () => {
  it('offers every part for the paladin, who has spells and a notes page with the oath', () => {
    expect(printableParts(viewsOf(openSheet(referenceSheet('paladin8-warlock2')).doc))).toEqual([...PRINT_PARTS]);
  });

  it('leaves spells and notes out of a blank sheet', () => {
    expect(printableParts(viewsOf(openSheet().doc))).toEqual(['main', 'features', 'inventory', 'profile']);
  });
});

describe('notes on paper', () => {
  const MAIN = 'Extra.Notes';
  const withMain = (sheet: ReturnType<typeof openSheet>, value: string) => {
    sheet.edit(MAIN, value);
    return viewsOf(sheet.doc);
  };

  it("prints the sheet's own notes, where MPMB writes metamagic and invocations, also without a notes page", () => {
    const fields = withMain(openSheet(), '#◆ Quickened Spell# (Sorcerer 2)\rA Bonus Action instead.');
    expect(printableParts(fields)).toContain('notes');
    expect(filledNotes(fields)).toEqual([
      {
        prefix: '',
        title: '',
        page: null,
        left: '#◆ Quickened Spell# (Sorcerer 2)\rA Bonus Action instead.',
        right: '',
      },
    ]);
  });

  it('puts them before the notes pages, which keep the number they have in the app', () => {
    const fields = withMain(openSheet(referenceSheet('paladin8-warlock2')), 'Ask the smith');
    const [main, page] = filledNotes(fields);
    expect(main?.left).toBe('Ask the smith');
    expect(page?.page).toBe(1);
    expect(page?.prefix).toMatch(/ASnotes/);
  });

  it('leaves out notes with nothing but empty lines', () => {
    expect(filledNotes(withMain(openSheet(), ' \r\r'))).toEqual([]);
  });
});

describe('pencil marks', () => {
  it('fills the used ones, or none when printed blank', () => {
    expect(marks(3, 2, false)).toEqual([true, true, false]);
    expect(marks(3, 2, true)).toEqual([false, false, false]);
  });

  it('draws nothing for a broken count', () => {
    expect(marks(-1, 0, false)).toEqual([]);
    expect(marks(Number.NaN, 0, false)).toEqual([]);
  });

  it('shows what is left of a pool unless blank', () => {
    expect(poolLeft(40, 15, false)).toBe('25');
    expect(poolLeft(40, 15, true)).toBe('');
    expect(poolLeft(null, 0, false)).toBe('');
    expect(poolLeft(5, 9, false)).toBe('0');
  });
});

describe('spell marks on paper', () => {
  const spellsOf = (name: ReferenceCharacter) =>
    readSpells(viewsOf(openSheet(referenceSheet(name)).doc)).flatMap((source) =>
      source.levels.flatMap((level) => level.spells),
    );
  const find = (name: ReferenceCharacter, spell: string) => {
    const found = spellsOf(name).find((s) => s.name === spell);
    if (!found) throw new Error(`${spell} is not on the sheet`);
    return found;
  };

  it('gives an always prepared spell its star, not a ticked box', () => {
    const always = spellsOf('paladin8-warlock2').find((s) => s.mark.always && s.mark.free === null);
    expect(always).toBeDefined();
    expect(spellMarks(always!.mark, true)).toEqual([{ kind: 'star', on: false }]);
  });

  it("gives a species' once-a-day spell its star and a circle, left empty for a pencil", () => {
    const spell = find('wizard10-evoker', 'False Life');
    expect(spellMarks(spell.mark, true)).toEqual([
      { kind: 'star', on: false },
      { kind: 'circle', on: false },
    ]);
    expect(spellMarks({ ...spell.mark, freeUsed: true }, false)[1]).toEqual({ kind: 'circle', on: true });
  });

  it('keeps the box the player ticks, blank or not', () => {
    const chosen = spellsOf('wizard10-evoker').find((s) => s.mark.prepared !== null && !s.mark.always);
    expect(chosen).toBeDefined();
    expect(spellMarks(chosen!.mark, true)).toEqual([{ kind: 'box', on: chosen!.mark.prepared }]);
  });
});

describe('spells ready today', () => {
  const fieldsOf = (name?: ReferenceCharacter) => viewsOf(openSheet(name && referenceSheet(name)).doc);
  const names = (levels: ReturnType<typeof paperSpells>[number]['ready']) =>
    levels.flatMap((level) => level.spells.map((spell) => spell.name));

  it('is offered only to a character who prepares spells', () => {
    expect(choosesSpells(fieldsOf('wizard10-evoker'))).toBe(true);
    expect(choosesSpells(fieldsOf())).toBe(false);
  });

  it('puts the class that prepares first, then the feat, the species and the staff', () => {
    const [first, ...others] = paperSpells(readSpells(fieldsOf('wizard10-evoker')));
    expect(first?.source.title).toBe('Evoker Spells');
    expect(first?.chosen).toBe(true);
    expect(others.length).toBeGreaterThan(1);
    expect(others.every((other) => !other.chosen && other.rest.length === 0)).toBe(true);
  });

  it('splits a list without losing a spell: cantrips are always ready, an unticked one waits', () => {
    for (const { source, ready, rest } of paperSpells(readSpells(fieldsOf('wizard10-evoker')))) {
      expect([...names(ready), ...names(rest)].toSorted()).toEqual(names(source.levels).toSorted());
      expect(rest.every((level) => level.level > 0)).toBe(true);
    }
    const [evoker] = paperSpells(readSpells(fieldsOf('wizard10-evoker')));
    expect(names(evoker!.ready)).toContain('Light');
    expect(names(evoker!.rest)).toContain('Fireball');
  });
});

describe('levels as headings in the spell lists', () => {
  const sources = readSpells(viewsOf(openSheet(referenceSheet('wizard10-evoker')).doc));
  /** The wizard's lists as a caster has them who knows every spell: nothing to tick. */
  const known: SpellSource[] = sources.map((source) => ({
    ...source,
    levels: source.levels.map((level) => ({
      ...level,
      spells: level.spells.map((spell) => ({ ...spell, mark: { ...spell.mark, prepared: null, always: false } })),
    })),
  }));
  const withLevels = (of: SpellSource[]) =>
    paperSpells(of).flatMap((paper) => (paper.byLevel ? [paper.source.title] : []));

  it('are for the class that prepares, not for its staff', () => {
    expect(withLevels(sources)).toEqual(['Evoker Spells']);
  });

  it('are for every long list where nothing is prepared, not for a feat', () => {
    const titles = withLevels(known);
    expect(titles).toContain('Evoker Spells');
    expect(titles).not.toContain('Magic Initiate');
  });
});

describe('the room a title keeps below it', () => {
  const sentence = 'The lamp went out and three ships ran aground. ';

  it('grows with the first paragraph under a name, not with the text after it', () => {
    const short = firstPiece('**◆ Lay on Hands** (Paladin 1)\nI heal.');
    expect(firstPiece(`**◆ Lay on Hands** (Paladin 1)\nI heal.\n${sentence.repeat(20)}`)).toBe(short);
    expect(firstPiece(`**◆ Lay on Hands** (Paladin 1)\n${sentence.repeat(20)}`)).toBeGreaterThan(short + 40);
  });

  it('holds a table that stays with its name', () => {
    const rows = Array.from({ length: 20 }, (_, i) => `${i}\tLight`).join('\n');
    expect(firstPiece(`**Charges**\n${rows}`)).toBeGreaterThan(80);
  });

  it('is nothing for a paragraph without a name, which breaks between its lines', () => {
    expect(firstPiece(sentence.repeat(50))).toBe(0);
    expect(firstPiece(`Session 12\n**◆ Lay on Hands** (Paladin 1)\n${sentence.repeat(20)}`)).toBe(0);
  });

  it('is nothing without a text and never more than a sheet', () => {
    expect(firstPiece('')).toBe(0);
    expect(firstPiece(`**◆ Lay on Hands** (Paladin 1)\n${sentence.repeat(500)}`)).toBe(200);
    expect(itemPiece(sentence.repeat(500))).toBeLessThanOrEqual(200);
    expect(itemPiece('')).toBeLessThan(itemPiece(sentence.repeat(5)));
  });
});

describe('allies and enemies on paper', () => {
  it('reads one name per line, with the note in brackets', () => {
    expect(listedNames('Mira\r\rOld Tam (ferryman)\nThe Lantern Guild')).toEqual([
      { name: 'Mira', note: '' },
      { name: 'Old Tam', note: '(ferryman)' },
      { name: 'The Lantern Guild', note: '' },
    ]);
  });

  it('leaves a text a text', () => {
    expect(listedNames('I owe the ferryman my life.')).toBeNull();
    expect(listedNames(`Mira\n${'a long story '.repeat(9)}`)).toBeNull();
    expect(listedNames('')).toBeNull();
  });
});
