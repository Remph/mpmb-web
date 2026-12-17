/* eslint-disable ts-patterns/no-magic-numbers -- rows and to-hit numbers are the test data */
// The Attacks card's Edit mode on the wizard reference character: typed numbers go into MPMB's blue boxes and
// MPMB works the row out to them; MPMB's own Move up/down changes the order.
import { describe, expect, it } from 'vitest';
import { openSheet, referenceSheet } from '../../test/characters.ts';
import { ScriptedHost } from '../../test/hosts.ts';
import type { Engine } from '../engine/engine.ts';
import { keepChoices, readSetup, setupSteps, withChoice } from './attack-setup.ts';
import type { Step } from '../session.svelte.ts';
import { viewsOf } from '../worker/views.ts';
import {
  addTo,
  damageSteps,
  damageTypable,
  firstEmptyRow,
  hitSteps,
  movedChoices,
  movePresses,
  nameSteps,
  splitDamage,
} from './attack-edit.ts';

/** The steps as the worker makes them. */
function run(engine: Engine, steps: Step[]): void {
  steps.forEach((step) => ('edit' in step ? engine.edit(step.edit, step.text) : engine.click(step.click)));
}
const value = (engine: Engine, name: string): unknown => viewsOf(engine.doc)[name]?.value;

describe('addTo', () => {
  it('adds to a number, keeps an ability, and leaves nothing for zero', () => {
    expect(addTo('', 1)).toBe('1');
    expect(addTo('2', 1)).toBe('3');
    expect(addTo('2', -2)).toBe('');
    expect(addTo('Int', 1)).toBe('Int+1');
    expect(addTo('Cha+1', -1)).toBe('Cha');
    expect(addTo('Cha+1', -3)).toBe('Cha-2');
    expect(addTo('-1', 3)).toBe('2');
  });
});

describe('splitDamage', () => {
  it('splits dice and the number after them', () => {
    expect(splitDamage('1d10+4')).toEqual({ dice: '1d10', flat: 4 });
    expect(splitDamage('2d6')).toEqual({ dice: '2d6', flat: 0 });
    expect(splitDamage('1d8/1d8+5')).toEqual({ dice: '1d8/1d8', flat: 5 });
    expect(splitDamage('1 d6 − 1')).toEqual({ dice: '1d6', flat: -1 });
    expect(splitDamage('Special')).toBeNull();
    expect(splitDamage('')).toBeNull();
  });
});

describe('typed to hit and damage', () => {
  it('puts the difference into the blue boxes, and MPMB shows the typed numbers', () => {
    const engine = openSheet(referenceSheet('wizard10-evoker'));
    // The staff: +5 with its own +2 in the blue box, 1d6+1.
    expect(value(engine, 'Attack.1.To Hit')).toBe('+5');
    const hit = hitSteps(viewsOf(engine.doc), 1, '+7');
    expect(hit.problem).toBeNull();
    run(engine, hit.steps);
    expect(value(engine, 'BlueText.Attack.1.To Hit Bonus')).toBe('4');
    expect(value(engine, 'Attack.1.To Hit')).toBe('+7');

    const damage = damageSteps(viewsOf(engine.doc), 1, '2d6 + 3');
    expect(damage.problem).toBeNull();
    run(engine, damage.steps);
    expect(value(engine, 'BlueText.Attack.1.Damage Die')).toBe('2d6');
    expect(value(engine, 'Attack.1.Damage')).toBe('2d6+3');
  });

  it('changes nothing for the same numbers, and names what it cannot use', () => {
    const fields = viewsOf(openSheet(referenceSheet('wizard10-evoker')).doc);
    expect(hitSteps(fields, 1, '5')).toEqual({ steps: [], problem: null });
    expect(hitSteps(fields, 1, 'lots')).toEqual({ steps: [], problem: 'number' });
    expect(damageSteps(fields, 1, '1d6+1')).toEqual({ steps: [], problem: null });
    expect(damageSteps(fields, 1, 'a lot')).toEqual({ steps: [], problem: 'damage' });
    expect(damageTypable(fields, 1)).toBe(true);
  });
});

describe('own attacks and the order', () => {
  it('gives an own attack its damage, dice and number', () => {
    const engine = openSheet(referenceSheet('wizard10-evoker'));
    run(engine, nameSteps(viewsOf(engine.doc), 2, 'Tail Slap'));
    const damage = damageSteps(viewsOf(engine.doc), 2, '1d8+2');
    expect(damage.problem).toBeNull();
    run(engine, damage.steps);
    expect(value(engine, 'Attack.2.Damage')).toBe('1d8+2');
  });

  it('names an empty row, and moves it to the top with MPMB’s Move up', () => {
    const host = new ScriptedHost({ menus: [['Move up'], ['Move up'], ['Move up']] });
    const engine = openSheet(referenceSheet('wizard10-evoker'), host);
    const fields = viewsOf(engine.doc);
    expect(firstEmptyRow(fields)).toBe(2);
    expect(nameSteps(fields, 1, ' Staff of the Magi ')).toEqual([]);
    // A row past an empty one: the list shows it right under the staff.
    run(engine, nameSteps(fields, 4, 'Tail Slap'));
    expect(value(engine, 'Attack.4.Weapon Selection')).toBe('Tail Slap');

    // To the top: past rows 3 and 2 (empty) and the staff, one press each.
    const presses = movePresses(4, 1);
    expect(presses.map((p) => p.field)).toEqual(['Attack.Button.4', 'Attack.Button.3', 'Attack.Button.2']);
    presses.forEach((p) => engine.click(p.field));
    expect(value(engine, 'Attack.1.Weapon Selection')).toBe('Tail Slap');
    expect(value(engine, 'Attack.2.Weapon Selection')).toBe('Staff of the Magi');
    // The staff's numbers and its blue box went along.
    expect(value(engine, 'Attack.2.To Hit')).toBe('+5');
    expect(value(engine, 'BlueText.Attack.2.To Hit Bonus')).toBe('2');
  });

  it("takes the player's choices along", () => {
    const choices = [
      { row: 1, weapon: 'Staff', ability: 'Int' as const },
      { row: 4, weapon: 'Tail Slap', proficient: true },
    ];
    expect(movedChoices(choices, 4, 1)).toEqual([
      { row: 1, weapon: 'Tail Slap', proficient: true },
      { row: 2, weapon: 'Staff', ability: 'Int' },
    ]);
    expect(movedChoices(choices, 1, 4).map((c) => [c.row, c.weapon])).toEqual([
      [3, 'Tail Slap'],
      [4, 'Staff'],
    ]);
  });

  it("keeps a moved row's proficiency choice through MPMB's next recalculation", () => {
    const host = new ScriptedHost({ menus: [['Move down']] });
    const engine = openSheet(referenceSheet('wizard10-evoker'), host);
    run(engine, nameSteps(viewsOf(engine.doc), 2, 'Tail Slap'));
    // The staff without proficiency, a choice the app keeps for row 1.
    const start = viewsOf(engine.doc);
    run(engine, setupSteps(start, 1, { proficient: false }));
    const choices = movedChoices(withChoice(start, [], 1, { proficient: false }), 1, 2);
    movePresses(1, 2).forEach((p) => engine.click(p.field));
    expect(value(engine, 'Attack.2.Weapon Selection')).toBe('Staff of the Magi');
    expect(readSetup(viewsOf(engine.doc), 2).proficient).toBe(false);
    // New weapon training: MPMB ticks the staff's box again, and the kept choice takes it back off in its new row.
    const before = viewsOf(engine.doc);
    engine.click('Proficiency Weapon Martial');
    const after = viewsOf(engine.doc);
    expect(readSetup(after, 2).proficient).toBe(true);
    run(engine, keepChoices(before, after, choices, new Set()));
    expect(readSetup(viewsOf(engine.doc), 2).proficient).toBe(false);
  });
});
