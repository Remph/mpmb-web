import { describe, expect, test } from 'vitest';
import { languages } from '../i18n.ts';
import { ui } from '../texts/both.ts';
import { ruleTexts } from './house-rule.ts';
import type { HouseRule } from './house-rule.ts';
import { copyRuleValues, HOUSE_RULES } from './rules.ts';
import type { RuleValues } from './rules.ts';
import type { CharacterHomebrew } from '../store/characters.ts';
import { DEFAULT_ULT } from './ult-charges/ult.ts';
import { parseSwitches } from './per-campaign.ts';

/** The {names} a text has filled in. */
const placeholders = (text: string): string[] => (text.match(/\{\w+\}/g) ?? []).sort();

describe('house rules', () => {
  test('each has a name of its own in the storage', () => {
    const keys = HOUSE_RULES.map((rule) => rule.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  test('each remembers under a name of its own, and copies only what belongs to a rule', () => {
    const names = HOUSE_RULES.flatMap(({ value }: HouseRule) => (value ? [value.name] : []));
    // A character's entry has the names below from the rules, so one renamed would lose what everybody has. The others
    // are the play view's own there: a rule with such a name would write over them.
    const taken = Object.keys({
      effects: 1,
      acEdge: 1,
      attackChoices: 1,
      wildShape: 1,
      doubleEdges: 1,
      weaponEdges: 1,
      hiddenActions: 1,
      face: 1,
      // A type error when the entry gets a value that isn't here.
    } satisfies Record<Exclude<keyof CharacterHomebrew, keyof RuleValues>, 1>);
    expect(names).toContain('ult');
    expect(new Set([...names, ...taken]).size).toBe(names.length + taken.length);
    const kept = { ult: DEFAULT_ULT, effects: [], other: 1 };
    expect(copyRuleValues(kept)).toEqual({ ult: DEFAULT_ULT });
    expect(copyRuleValues(kept).ult).not.toBe(DEFAULT_ULT);
    expect(copyRuleValues({})).toEqual({});
  });

  test('each says everything in both languages, with the same places to fill in', () => {
    for (const { key, texts } of HOUSE_RULES) {
      const [de, en] = languages.map((lang) => Object.entries<string>(texts[lang]));
      expect(
        de?.map(([name, text]) => [name, placeholders(text)]),
        key,
      ).toEqual(en?.map(([name, text]) => [name, placeholders(text)]));
      for (const [name, text] of [...(de ?? []), ...(en ?? [])]) expect(text.trim(), `${key}: ${name}`).not.toBe('');
    }
  });

  test('each speaks the language on screen', () => {
    for (const rule of HOUSE_RULES) {
      for (const lang of languages) expect(ruleTexts(rule, ui[lang]), rule.key).toBe(rule.texts[lang]);
    }
  });
});

describe('homebrew switches', () => {
  const off = Object.fromEntries(HOUSE_RULES.map((rule) => [rule.key, false]));

  test('everything is off until turned on; unknown or broken storage is ignored', () => {
    expect(parseSwitches(null)).toEqual(off);
    expect(parseSwitches('not json')).toEqual(off);
    expect(parseSwitches('null')).toEqual(off);
    expect(parseSwitches('{"ultCharges":"yes","other":true}')).toEqual(off);
  });

  // The names browsers have stored. One renamed in the code would switch its rule off for everybody. A browser that
  // stored a switch before the other rules came keeps it.
  test.each(['ultCharges', 'noAmmo', 'shortRestHalfHp', 'bgAnywhere', 'doubleEdge'])('a stored %s stays on', (key) => {
    expect(off).toHaveProperty(key);
    expect(parseSwitches(`{"${key}":true}`)).toEqual({ ...off, [key]: true });
  });
});
