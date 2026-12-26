import { describe, expect, test } from 'vitest';
import { openSheet, referenceSheet } from '../../test/characters.ts';
import { withValues } from '../../test/fields.ts';
import { ui } from '../texts/both.ts';
import { viewsOf } from '../worker/views.ts';
import { RULE_PARTS, rulePrintRows, rulesInPlay, ruleTiles, shortRestEdits, shortRestLines } from './parts.ts';
import { parseSwitches } from './per-campaign.ts';
import { HOUSE_RULES } from './rules.ts';
import { DEFAULT_ULT } from './ult-charges/ult.ts';

const OFF = parseSwitches(null);
const ULT = {
  ...DEFAULT_ULT,
  name: 'Battle Roar',
  charges: 12,
  kind: 'bonus' as const,
  text: 'You roar.\n\nThey run.',
};
const ultOnly = (ult = ULT) => rulesInPlay({ ...OFF, ultCharges: true }, { ult });

describe('the rules in play', () => {
  test('only those that are on, each with what the character remembers', () => {
    expect(rulesInPlay(OFF, { ult: ULT })).toEqual([]);
    expect(ultOnly()).toMatchObject([{ key: 'ultCharges', name: 'ult', value: ULT }]);
    expect(rulesInPlay({ ...OFF, shortRestHalfHp: true }, { ult: ULT })).toMatchObject([
      { key: 'shortRestHalfHp', name: undefined, value: undefined },
    ]);
  });

  test('a value never set, or broken in an edited backup, is made a valid one', () => {
    const on = { ...OFF, ultCharges: true };
    expect(rulesInPlay(on, undefined)[0]?.value).toEqual(DEFAULT_ULT);
    expect(rulesInPlay(on, { ult: 'much' as never })[0]?.value).toEqual(DEFAULT_ULT);
  });

  test('a rule fills its parts once, and is on the list of rules', () => {
    const rules = RULE_PARTS.map(({ rule }) => rule);
    expect(new Set(rules).size).toBe(rules.length);
    for (const rule of rules) expect(HOUSE_RULES).toContain(rule);
  });
});

describe('the ult', () => {
  test('has a tile where the player put it', () => {
    expect(ruleTiles(ultOnly({ ...ULT, kind: 'none' as never }), ui.en)).toEqual([]);
    expect(ruleTiles(ultOnly(), ui.en)).toEqual([
      {
        key: 'ultCharges',
        kind: 'bonus',
        name: 'Battle Roar',
        note: '12/30',
        noteOnCard: true,
        ready: false,
        lines: ['You roar.', 'They run.'],
      },
    ]);
  });

  test('a full one is ready, and one without a name says what it is, in the language on screen', () => {
    const full = ultOnly({ ...ULT, name: '', charges: 30 });
    expect(ruleTiles(full, ui.en)).toMatchObject([{ name: 'Ultimate ability', note: 'Ready', ready: true }]);
    expect(ruleTiles(full, ui.de)).toMatchObject([{ name: 'Ultimative Fähigkeit', note: 'Bereit', ready: true }]);
  });

  test('prints as a count to write on', () => {
    expect(rulePrintRows(ultOnly(), ui.en)).toEqual([
      { key: 'ultCharges', name: 'Battle Roar', note: 'Ult charges', left: 12, max: 30 },
    ]);
    expect(rulePrintRows(ultOnly({ ...ULT, name: '' }), ui.de)).toMatchObject([{ name: 'Ult-Ladungen', note: '' }]);
  });
});

test('only a rule about short rests speaks up before one and changes it', () => {
  const hurt = withValues(viewsOf(openSheet(referenceSheet('paladin8-warlock2')).doc), { 'HP Current': '10' });
  const half = rulesInPlay({ ...OFF, ultCharges: true, shortRestHalfHp: true }, undefined);
  expect(shortRestLines(half, ui.de)).toEqual(['Hausregel: die Hälfte deiner maximalen Trefferpunkte kommt zurück.']);
  expect(shortRestEdits(half, hurt)).toEqual([{ values: { 'HP Current': '56' }, untick: [] }]);
  expect(shortRestLines(ultOnly(), ui.en)).toEqual([]);
  expect(shortRestEdits(ultOnly(), hurt)).toEqual([]);
});
