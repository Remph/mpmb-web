import { describe, expect, test } from 'vitest';
import { abilityOrder, guideSteps, mainAbilities, parseGuide, placeIn, suggestScores } from './guide.ts';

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
      'choices',
      'gear',
      'ready',
    ]);
  });

  test('a level 1 Wizard has ten: the spells come after armour and weapons', () => {
    const steps = guideSteps(WIZARD_1);
    expect(steps).toHaveLength(10);
    expect(steps.slice(-3)).toEqual(['gear', 'spells', 'ready']);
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
    expect(placeIn(steps, 'spells')).toBe('gear');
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
    expect(parseGuide(null)).toEqual({ asked: false, next: false, characters: {} });
    expect(parseGuide('not json')).toEqual({ asked: false, next: false, characters: {} });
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
    });
  });

  test('an unknown step or answer starts the character at the beginning', () => {
    const stored = JSON.stringify({ asked: true, characters: { abc: { step: 'modifiers', books: 'all' } } });
    expect(parseGuide(stored)).toEqual({
      asked: true,
      next: false,
      characters: { abc: { step: 'scripts', books: null } },
    });
  });
});
