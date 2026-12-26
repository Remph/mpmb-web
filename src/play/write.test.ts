/* eslint-disable ts-patterns/no-magic-numbers -- hit points are the test data */
import { describe, expect, it } from 'vitest';
import { withValues } from '../../test/fields.ts';
import { openSheet, referenceSheet } from '../../test/characters.ts';
import { viewsOf } from '../worker/views.ts';
import { longRest } from './rules.ts';
import {
  characterDeathSaveSteps,
  companionDeathSaveSteps,
  characterHp,
  companionHp,
  damageSteps,
  endRaiseSteps,
  exhaustionSteps,
  healSteps,
  hitDieSteps,
  restoreMaxSteps,
  restSteps,
  tempSteps,
} from './write.ts';

// The reference paladin has 92 hit points.
const paladin = viewsOf(openSheet(referenceSheet('paladin8-warlock2')).doc);
const hpWith = (values: Record<string, string>) => characterHp(withValues(paladin, values));
const hp = (text: string) => ({ edit: 'HP Current', text });
const maxBox = (text: string) => ({ edit: 'HP Max Current', text });
const temp = (text: string) => ({ edit: 'HP Temp', text });

describe('damage', () => {
  it('counts from the maximum when the field is empty', () => {
    expect(damageSteps(hpWith({ 'HP Current': '' }), 10)).toEqual([hp('82')]);
  });

  it('takes temporary hit points first, and empties their field at 0', () => {
    expect(damageSteps(hpWith({ 'HP Current': '50', 'HP Temp': '8' }), 5)).toEqual([temp('3')]);
    expect(damageSteps(hpWith({ 'HP Current': '50', 'HP Temp': '8' }), 10)).toEqual([hp('48'), temp('')]);
  });

  it('stops at 0, which is written as a number, and leaves the death saves', () => {
    expect(damageSteps(hpWith({ 'HP Current': '4' }), 30)).toEqual([hp('0')]);
    expect(damageSteps(hpWith({ 'HP Current': '0', 'Death Save Fail1': 'Yes' }), 3)).toEqual([]);
  });

  it('lowers the maximum too when the hit does', () => {
    expect(damageSteps(hpWith({ 'HP Current': '' }), 12, true)).toEqual([maxBox('80'), hp('80')]);
    // Hit points already below the new maximum lose the damage only.
    expect(damageSteps(hpWith({ 'HP Current': '40' }), 12, true)).toEqual([maxBox('80'), hp('28')]);
  });

  it('counts from a lowered maximum when the field is empty', () => {
    expect(damageSteps(hpWith({ 'HP Current': '', 'HP Max Current': '80' }), 5)).toEqual([hp('75')]);
  });

  it('takes a raise away first when it lowers the maximum', () => {
    expect(damageSteps(hpWith({ 'HP Current': '102', 'HP Max Current': '102' }), 4, true)).toEqual([
      maxBox('98'),
      hp('98'),
    ]);
    // Exactly the raise: the box holds the normal maximum, so it empties, and so does the field at full health.
    expect(damageSteps(hpWith({ 'HP Current': '102', 'HP Max Current': '102' }), 10, true)).toEqual([
      maxBox(''),
      hp(''),
    ]);
  });
});

describe('healing', () => {
  it('stops at the maximum, which the sheet writes as an empty field', () => {
    expect(healSteps(hpWith({ 'HP Current': '88' }), 10)).toEqual([hp('')]);
    expect(healSteps(hpWith({ 'HP Current': '' }), 10)).toEqual([]);
  });

  it('leaves temporary hit points alone', () => {
    expect(healSteps(hpWith({ 'HP Current': '40', 'HP Temp': '8' }), 5)).toEqual([hp('45')]);
  });

  it('stops at a lowered maximum, written as a number', () => {
    expect(healSteps(hpWith({ 'HP Current': '70', 'HP Max Current': '80' }), 30)).toEqual([hp('80')]);
  });

  it('writes the normal maximum as a number under a raised one', () => {
    expect(healSteps(hpWith({ 'HP Current': '88', 'HP Max Current': '97' }), 4)).toEqual([hp('92')]);
    expect(healSteps(hpWith({ 'HP Current': '88', 'HP Max Current': '97' }), 20)).toEqual([hp('97')]);
  });

  it('raises the maximum and the hit points together when the spell does', () => {
    expect(healSteps(hpWith({ 'HP Current': '' }), 5, true)).toEqual([maxBox('97'), hp('97')]);
    expect(healSteps(hpWith({ 'HP Current': '40' }), 5, true)).toEqual([maxBox('97'), hp('45')]);
    // A lowered maximum rises from where it is; back at the normal one the box empties.
    expect(healSteps(hpWith({ 'HP Current': '80', 'HP Max Current': '80' }), 12, true)).toEqual([maxBox(''), hp('')]);
  });

  it('starts the death saves over above 0 hit points', () => {
    const dying = { 'HP Current': '0', 'Death Save Fail1': 'Yes', 'Death Save Success2': 'Yes' };
    expect(healSteps(hpWith(dying), 1)).toEqual([
      hp('1'),
      { click: 'Death Save Success2' },
      { click: 'Death Save Fail1' },
    ]);
    expect(healSteps(hpWith(dying), 0)).toEqual([]);
  });
});

describe('temporary hit points and the maximum', () => {
  it('replaces the temporary hit points; 0 empties the field', () => {
    expect(tempSteps(hpWith({ 'HP Temp': '8' }), 5)).toEqual([temp('5')]);
    expect(tempSteps(hpWith({ 'HP Temp': '8' }), 0)).toEqual([temp('')]);
  });

  it('ends a raise: hit points go down to the normal maximum, lower ones stay', () => {
    const raised = (current: string) => withValues(paladin, { 'HP Max Current': '97', 'HP Current': current });
    expect(endRaiseSteps(raised('95'))).toEqual([maxBox(''), hp('')]);
    expect(endRaiseSteps(raised(''))).toEqual([maxBox(''), hp('')]);
    expect(endRaiseSteps(raised('60'))).toEqual([maxBox('')]);
  });

  it('makes a lowered maximum whole again without healing', () => {
    const lowered = (current: string) => withValues(paladin, { 'HP Max Current': '80', 'HP Current': current });
    expect(restoreMaxSteps(lowered('60'))).toEqual([maxBox('')]);
    // The empty field meant 80: empty would mean 92 now.
    expect(restoreMaxSteps(lowered(''))).toEqual([maxBox(''), hp('80')]);
  });
});

describe('a companion', () => {
  const place = (current: number | null, tempHp: number | null = null, tickedDeathSaves: string[] = []) =>
    companionHp({
      prefix: 'P1.',
      hp: { current, max: 20, temp: tempHp, deathSaves: { successes: 0, failures: 0 } },
      tickedDeathSaves,
    });
  const field = (name: string, text: string) => ({ edit: `P1.Comp.Use.HP.${name}`, text });

  it('takes damage and healing in its own fields', () => {
    expect(damageSteps(place(null, 3), 5)).toEqual([field('Current', '18'), field('Temp', '')]);
    expect(healSteps(place(15), 9)).toEqual([field('Current', '')]);
    expect(healSteps(place(0), 4)).toEqual([field('Current', '4')]);
    expect(tempSteps(place(15), 6)).toEqual([field('Temp', '6')]);
  });

  it('starts its death saves over once it is back above 0 hit points', () => {
    const box = 'P1.Comp.Use.DeathSave.Fail.2';
    expect(healSteps(place(0, null, [box]), 4)).toEqual([field('Current', '4'), { click: box }]);
    expect(damageSteps(place(0, null, [box]), 4)).toEqual([]);
  });

  it('keeps its maximum: its page has no box for another one', () => {
    expect(damageSteps(place(null), 5, true)).toEqual([field('Current', '15')]);
    expect(healSteps(place(20), 5, true)).toEqual([]);
  });
});

describe('hit dice, exhaustion, death saves and rests', () => {
  it('counts hit dice used, an empty field for none', () => {
    expect(hitDieSteps({ row: 1, used: 0 }, 1)).toEqual([{ edit: 'HD1 Used', text: '1' }]);
    expect(hitDieSteps({ row: 2, used: 3 }, -1)).toEqual([{ edit: 'HD2 Used', text: '2' }]);
    expect(hitDieSteps({ row: 2, used: 1 }, -1)).toEqual([{ edit: 'HD2 Used', text: '' }]);
  });

  it('writes exhaustion, an empty field for none', () => {
    expect(exhaustionSteps(2)).toEqual([{ edit: 'Condition.Exhaustion', text: '2' }]);
    expect(exhaustionSteps(0)).toEqual([{ edit: 'Condition.Exhaustion', text: '' }]);
  });

  it('clicks a death save box: the first free one, or the last one ticked', () => {
    const none = withValues(paladin, {});
    expect(characterDeathSaveSteps(none, 'Success', 1)).toEqual([{ click: 'Death Save Success1' }]);
    // Shown as one lit box, the first, whichever box the PDF has ticked.
    const third = withValues(paladin, { 'Death Save Fail3': 'Yes' });
    expect(characterDeathSaveSteps(third, 'Fail', 1)).toEqual([{ click: 'Death Save Fail3' }]);
    expect(characterDeathSaveSteps(third, 'Fail', 2)).toEqual([{ click: 'Death Save Fail1' }]);
    expect(characterDeathSaveSteps(third, 'Success', 1)).toEqual([{ click: 'Death Save Success1' }]);
  });

  it("clicks a companion's death save box on its own page", () => {
    const box = (n: number) => `P1.Comp.Use.DeathSave.Fail.${n}`;
    const steps = (ticked: string[], n: number) =>
      companionDeathSaveSteps({ prefix: 'P1.', tickedDeathSaves: ticked }, 'Fail', n);
    expect(steps([], 1)).toEqual([{ click: box(1) }]);
    expect(steps([box(1), box(2)], 3)).toEqual([{ click: box(3) }]);
    expect(steps([box(1), box(2)], 1)).toEqual([{ click: box(2) }]);
  });

  it('writes a rest: values first, then the boxes', () => {
    expect(restSteps({ values: { 'HP Current': '', 'HP Temp': '' }, untick: ['Death Save Fail1'] })).toEqual([
      hp(''),
      temp(''),
      { click: 'Death Save Fail1' },
    ]);
    const steps = restSteps(longRest(withValues(paladin, { 'HP Current': '3', 'HP Max Current': '80' })));
    expect(steps).toContainEqual(maxBox(''));
  });
});
