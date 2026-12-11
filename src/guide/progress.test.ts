import { describe, expect, test } from 'vitest';
import type { BuilderInfo } from '../engine/builder.ts';
import { backgroundAbilities, scoresDone, stepDone } from './progress.ts';
import type { Facts } from './progress.ts';

/** Just what the scores need from MPMB: a Soldier (Strength, Dexterity, Constitution) and the score columns. */
function info(base: number[], background: number[], totals: number[], soldier = true): BuilderInfo {
  return {
    origins: {
      backgrounds: [{ key: 'soldier', name: 'Soldier', abilities: [0, 1, 2] }],
      background: { key: soldier ? 'soldier' : '', variant: '' },
    },
    scores: {
      columns: [
        { type: 'base', name: 'Base', scores: base },
        { type: 'background', name: 'Background', scores: background },
      ],
      ongoing: [0, 0, 0, 0, 0, 0],
      totals,
    },
  } as unknown as BuilderInfo;
}

const NONE = [0, 0, 0, 0, 0, 0];
const ARRAY = [15, 13, 14, 8, 12, 10];
const BONUS = [2, 0, 1, 0, 0, 0];
const TOTALS = [17, 13, 15, 8, 12, 10];

describe('the ability scores step is done', () => {
  test('with the base scores, the background’s +2 and +1, and the totals on the sheet', () => {
    expect(scoresDone(info(ARRAY, BONUS, TOTALS), false)).toBe(true);
  });

  test('not while every base score is still 8', () => {
    expect(scoresDone(info([8, 8, 8, 8, 8, 8], BONUS, [10, 8, 9, 8, 8, 8]), false)).toBe(false);
  });

  test('not while the background’s bonus is still open', () => {
    expect(scoresDone(info(ARRAY, NONE, ARRAY), false)).toBe(false);
  });

  test('not while the totals on the sheet wait for MPMB’s dialog', () => {
    expect(scoresDone(info(ARRAY, BONUS, ARRAY), false)).toBe(false);
  });

  test('without a background, the base scores on the sheet are enough', () => {
    expect(scoresDone(info(ARRAY, NONE, ARRAY, false), false)).toBe(true);
  });

  test('the bonus may go anywhere with the house rule', () => {
    expect(backgroundAbilities(info(ARRAY, NONE, ARRAY), false)).toEqual([0, 1, 2]);
    expect(backgroundAbilities(info(ARRAY, NONE, ARRAY), true)).toEqual([0, 1, 2, 3, 4, 5]);
    // +2 Intelligence, +1 Wisdom: not the Soldier's three, fine with the house rule.
    const free = [0, 0, 0, 2, 1, 0];
    expect(scoresDone(info(ARRAY, free, [15, 13, 14, 10, 13, 10]), true)).toBe(true);
  });
});

describe('the other steps', () => {
  const facts: Facts = {
    books: null,
    scripts: 0,
    classChosen: false,
    species: false,
    background: false,
    scores: false,
    skillsOpen: 2,
    choicesOpen: 1,
    gear: false,
    spells: false,
  };

  test('books: answered with the free rules, or with at least one script added', () => {
    expect(stepDone('scripts', facts)).toBe(false);
    expect(stepDone('scripts', { ...facts, books: 'free' })).toBe(true);
    expect(stepDone('scripts', { ...facts, books: 'scripts' })).toBe(false);
    expect(stepDone('scripts', { ...facts, books: 'scripts', scripts: 1 })).toBe(true);
  });

  test('skills and choices: nothing left to pick, once a class brought its picks', () => {
    const chosen = { ...facts, classChosen: true };
    expect(stepDone('skills', chosen)).toBe(false);
    expect(stepDone('skills', { ...chosen, skillsOpen: 0 })).toBe(true);
    expect(stepDone('choices', { ...chosen, choicesOpen: 0 })).toBe(true);
    // A blank sheet has nothing open yet only because nothing was chosen: no tick before the class.
    expect(stepDone('skills', { ...facts, skillsOpen: 0 })).toBe(false);
    expect(stepDone('choices', { ...facts, choicesOpen: 0 })).toBe(false);
  });

  test('class, species, background, armour: something chosen', () => {
    expect(stepDone('class', { ...facts, classChosen: true })).toBe(true);
    expect(stepDone('gear', facts)).toBe(false);
    expect(stepDone('gear', { ...facts, gear: true })).toBe(true);
  });
});
