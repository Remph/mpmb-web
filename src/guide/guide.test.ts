import { describe, expect, test } from 'vitest';
import { BUILD_STEPS } from '../views/build/steps.ts';
import {
  abilityOrder,
  guideSteps,
  mainAbilities,
  parseGuide,
  placeIn,
  suggestScores,
  switched,
  takenFor,
  updated,
} from './guide.ts';

const NO_CLASS = { classChosen: false, spells: false, choices: false, feats: false };
const FIGHTER_1 = { classChosen: true, spells: false, choices: true, feats: false };
const WIZARD_1 = { classChosen: true, spells: true, choices: true, feats: false };

describe('the guide’s steps', () => {
  test('a level 1 Fighter has nine: no spells, no feats', () => {
    expect(guideSteps(FIGHTER_1)).toEqual([
      'scripts',
      'class',
      'species',
      'background',
      'abilities',
      'skills',
      'gear',
      'choices',
      'ready',
    ]);
  });

  test('a level 1 Wizard has ten: the spells come after armour, weapons and choices', () => {
    const steps = guideSteps(WIZARD_1);
    expect(steps).toHaveLength(10);
    expect(steps.slice(-4)).toEqual(['gear', 'choices', 'spells', 'ready']);
  });

  test('the guide keeps the Build screen’s order (one order for both, Nick 2026-12-11)', () => {
    const all = guideSteps({ classChosen: true, spells: true, choices: true, feats: true });
    const build: readonly string[] = BUILD_STEPS;
    const shared: string[] = all.filter((step) => build.includes(step));
    // Every Build step but Modifiers, in the Build screen's order.
    expect(shared).toEqual(build.filter((step) => step !== 'modifiers'));
  });

  test('before a class is chosen there are nine, with Choices (most classes bring one)', () => {
    expect(guideSteps(NO_CLASS)).toHaveLength(9);
    expect(guideSteps(NO_CLASS)).toContain('choices');
  });

  test('Choices only when something is to choose; Feats only when a level brought one', () => {
    expect(guideSteps({ ...FIGHTER_1, choices: false })).not.toContain('choices');
    expect(guideSteps({ ...FIGHTER_1, feats: true })).toEqual(expect.arrayContaining(['skills', 'feats', 'choices']));
    expect(guideSteps(FIGHTER_1)).not.toContain('feats');
  });

  test('never Modifiers', () => {
    expect(guideSteps({ classChosen: true, spells: true, choices: true, feats: true })).not.toContain('modifiers');
  });

  test('a remembered step the character no longer has falls back to the one before it', () => {
    const steps = guideSteps(FIGHTER_1);
    expect(placeIn(steps, 'skills')).toBe('skills');
    expect(placeIn(steps, 'spells')).toBe('choices');
    expect(placeIn(steps, 'feats')).toBe('skills');
    expect(placeIn(steps, undefined)).toBe('scripts');
  });
});

describe('the ability score suggestion', () => {
  test('reads the class’s main abilities from MPMB’s text: the first of a choice, both of a pair', () => {
    expect(mainAbilities('Strength or Dexterity')).toEqual([0]);
    expect(mainAbilities('Dexterity and Wisdom')).toEqual([1, 4]);
    expect(mainAbilities('Intelligence')).toEqual([3]);
    expect(mainAbilities('')).toEqual([]);
  });

  test('ranks the class’s abilities first, then Constitution, then the rest', () => {
    expect(abilityOrder('Strength or Dexterity')).toEqual([0, 2, 1, 4, 5, 3]);
    expect(abilityOrder('Strength and Charisma')).toEqual([0, 5, 2, 1, 4, 3]);
  });

  test('a Fighter with Soldier gets the mock’s 17 13 15 8 12 10 once the background adds +2 and +1', () => {
    // Soldier names Strength, Dexterity and Constitution.
    const { base, background } = suggestScores('Strength or Dexterity', [0, 1, 2]);
    expect(base).toEqual([15, 13, 14, 8, 12, 10]);
    expect(background).toEqual([2, 0, 1, 0, 0, 0]);
    expect(base.map((n, i) => n + (background[i] ?? 0))).toEqual([17, 13, 15, 8, 12, 10]);
  });

  test('a Wizard: Intelligence 15, Constitution 14', () => {
    const { base } = suggestScores('Intelligence', [3, 4, 5]);
    expect(base[3]).toBe(15);
    expect(base[2]).toBe(14);
    expect([...base].sort((a, b) => b - a)).toEqual([15, 14, 13, 12, 10, 8]);
  });

  test('the background’s bonus goes to the most important abilities it names', () => {
    // A Wizard with a background naming Intelligence, Wisdom and Charisma: +2 Intelligence, +1 Wisdom.
    expect(suggestScores('Intelligence', [3, 4, 5]).background).toEqual([0, 0, 0, 2, 1, 0]);
    // With the house rule (any ability): +2 Intelligence, +1 Constitution.
    expect(suggestScores('Intelligence', [0, 1, 2, 3, 4, 5]).background).toEqual([0, 0, 1, 2, 0, 0]);
  });

  test('a class without a main ability (an add-on) still gets the whole array', () => {
    expect([...suggestScores('', [0, 1, 2]).base].sort((a, b) => b - a)).toEqual([15, 14, 13, 12, 10, 8]);
  });
});

describe('what the browser keeps', () => {
  test('nothing kept: never asked, no guide next time, no characters', () => {
    expect(parseGuide(null)).toEqual({ asked: false, next: false, characters: {}, books: {} });
    expect(parseGuide('not json')).toEqual({ asked: false, next: false, characters: {}, books: {} });
  });

  test('reads the answer and the characters, with their step and books', () => {
    const stored = JSON.stringify({
      asked: true,
      next: true,
      characters: { abc: { step: 'abilities', books: 'free' } },
    });
    expect(parseGuide(stored)).toEqual({
      asked: true,
      next: true,
      characters: { abc: { step: 'abilities', books: 'free' } },
      // Kept before the answers had their own place: the guide entry's answer counts.
      books: { abc: 'free' },
    });
  });

  test('an unknown step or answer starts the character at the beginning', () => {
    const stored = JSON.stringify({ asked: true, characters: { abc: { step: 'modifiers', books: 'all' } } });
    expect(parseGuide(stored)).toEqual({
      asked: true,
      next: false,
      characters: { abc: { step: 'scripts', books: null } },
      books: {},
    });
  });

  test('the switch off and on again keeps the first step’s answer (it showed "Not chosen yet")', () => {
    let store = parseGuide(null);
    store = switched(store, 'abc', true, 'scripts');
    store = updated(store, 'abc', { books: 'free' });
    store = updated(store, 'abc', { step: 'species' });
    store = switched(store, 'abc', false, 'scripts');
    expect(store.characters).toEqual({});
    store = switched(store, 'abc', true, 'class');
    expect(store.characters['abc']).toEqual({ step: 'class', books: 'free' });
    // Through the browser's storage too.
    expect(parseGuide(JSON.stringify(switched(store, 'abc', false, 'class'))).books).toEqual({ abc: 'free' });
  });

  test('the starting equipment taken is kept with what it was taken for; anything else is dropped', () => {
    const stored = JSON.stringify({
      characters: {
        a: {
          step: 'gear',
          books: 'free',
          kits: { classOption: 1, className: 'Rogue', background: 'gold', backgroundName: 'Criminal' },
        },
        b: { step: 'gear', books: 'free', kits: { classOption: -1, className: 'Rogue', background: 'all' } },
        // Without the class's or background's name a pick can't be matched to the character any more.
        c: { step: 'gear', books: 'free', kits: { classOption: 0, background: 'kit' } },
      },
    });
    const store = parseGuide(stored);
    expect(store.characters['a']?.kits).toEqual({
      classOption: 1,
      className: 'Rogue',
      background: 'gold',
      backgroundName: 'Criminal',
    });
    expect(store.characters['b']).toEqual({ step: 'gear', books: 'free' });
    expect(store.characters['c']).toEqual({ step: 'gear', books: 'free' });
  });

  test('kept answers: only "free" and "scripts"', () => {
    expect(parseGuide(JSON.stringify({ books: { a: 'free', b: 'all', c: 'scripts' } })).books).toEqual({
      a: 'free',
      c: 'scripts',
    });
  });
});

describe('the starting equipment taken', () => {
  const taken = { classOption: 0, className: 'Rogue', background: 'kit' as const, backgroundName: 'Criminal' };

  test('shows for the class and background it was taken for', () => {
    expect(takenFor(taken, 'Rogue', 'Criminal')).toEqual({ classOption: 0, background: 'kit' });
  });

  test('a class or background changed afterwards offers its own kits again (review of #132)', () => {
    expect(takenFor(taken, 'Fighter', 'Criminal')).toEqual({ background: 'kit' });
    expect(takenFor(taken, 'Rogue', 'Sage')).toEqual({ classOption: 0 });
    expect(takenFor(taken, null, null)).toEqual({});
    expect(takenFor(undefined, 'Rogue', 'Criminal')).toEqual({});
  });
});
