/* eslint-disable ts-patterns/no-magic-numbers -- bonuses, speeds and rows are the test data */
// The "More changes" of an effect and the quick change, on the SRD reference characters: switching on writes
// into MPMB's own fields (the blue bonus boxes, both speeds, the advantage boxes) and the app's "attacks against you"
// mark; switching off puts back exactly what was there, also after quick taps and a bonus the player typed before.
import { describe, expect, it } from 'vitest';
import { openSheet, referenceSheet } from '../../test/characters.ts';
import { ScriptedHost } from '../../test/hosts.ts';
import { movePresses } from './attack-edit.ts';
import type { Engine } from '../engine/engine.ts';
import type { Step } from '../session.svelte.ts';
import { viewsOf } from '../worker/views.ts';
import type { Edge } from './edge.ts';
import {
  addedSpeed,
  bonusRows,
  effectOn,
  moreChanges,
  newEffect,
  readEffects,
  speedChange,
  toggle,
} from './effects.ts';
import type { Effect } from './effects.ts';

const paladin = (): Engine => openSheet(referenceSheet('paladin8-warlock2'));
const wizard = (): Engine => openSheet(referenceSheet('wizard10-evoker'));
function run(engine: Engine, steps: Step[]): void {
  steps.forEach((step) => ('edit' in step ? engine.edit(step.edit, step.text) : engine.click(step.click)));
}
const effect = (values: Partial<Effect>): Effect => ({ ...newEffect('e1', 'Made-up Song'), ...values });
const value = (engine: Engine, name: string): unknown => viewsOf(engine.doc)[name]?.value;

/** Taps as the play view makes them: each sees the sheet, the list and the mark as the one before left them. */
function tapper(engine: Engine, list: Effect[], acEdge: Edge = '') {
  const state = { list, acEdge };
  return {
    state,
    tap(id = 'e1') {
      const result = toggle(viewsOf(engine.doc), state.list, id, state.acEdge);
      run(engine, result.steps);
      state.list = result.effects;
      state.acEdge = result.acEdge;
    },
  };
}

describe('to hit and damage for weapon attacks', () => {
  it("adds to the halberd's blue boxes and takes it out again", () => {
    const engine = paladin();
    expect([value(engine, 'Attack.1.To Hit'), value(engine, 'Attack.1.Damage')]).toEqual(['+8', '1d10+4']);
    const { state, tap } = tapper(engine, [effect({ hit: 2, damage: 1 })]);
    tap();
    expect([value(engine, 'Attack.1.To Hit'), value(engine, 'Attack.1.Damage')]).toEqual(['+10', '1d10+5']);
    expect(value(engine, 'BlueText.Attack.1.To Hit Bonus')).toBe('2');
    // The breath weapon (no ability of its own) is no weapon attack.
    expect(value(engine, 'BlueText.Attack.2.To Hit Bonus')).toBe('0');
    tap();
    expect([value(engine, 'Attack.1.To Hit'), value(engine, 'Attack.1.Damage')]).toEqual(['+8', '1d10+4']);
    expect(value(engine, 'BlueText.Attack.1.To Hit Bonus')).toBe('0');
    expect(value(engine, 'BlueText.Attack.1.Damage Bonus')).toBe('0');
    expect(state.list.some(effectOn)).toBe(false);
    expect(engine.stats.errors).toEqual([]);
  });

  it('keeps a bonus the player typed before, and one typed while the effect is on', () => {
    const engine = wizard();
    // The staff's own +2 in the blue boxes.
    expect(value(engine, 'BlueText.Attack.1.To Hit Bonus')).toBe('2');
    const { tap } = tapper(engine, [effect({ hit: 1, damage: -1 })]);
    tap();
    expect(value(engine, 'BlueText.Attack.1.To Hit Bonus')).toBe('2+1');
    expect(value(engine, 'BlueText.Attack.1.Damage Bonus')).toBe('2+-1');
    expect(value(engine, 'Attack.1.Damage')).toBe('1d6');
    // The player types more into the box while the effect is on: only the effect's 1 goes.
    run(engine, [{ edit: 'BlueText.Attack.1.To Hit Bonus', text: '2+1+3' }]);
    tap();
    expect(value(engine, 'BlueText.Attack.1.To Hit Bonus')).toBe('2+3');
    expect(value(engine, 'BlueText.Attack.1.Damage Bonus')).toBe('2');
  });

  it('counts every Strength or Dexterity row, proficient or not, and leaves another weapon in the row alone', () => {
    const engine = paladin();
    run(engine, [{ click: 'Attack.1.Proficiency' }]);
    expect(bonusRows(viewsOf(engine.doc)).map((r) => r.name)).toEqual(['+2 Halberd']);
    const { tap } = tapper(engine, [effect({ hit: 2 })]);
    tap();
    run(engine, [{ edit: 'Attack.1.Weapon Selection', text: 'Dagger' }]);
    const dagger = value(engine, 'BlueText.Attack.1.To Hit Bonus');
    tap();
    expect(value(engine, 'BlueText.Attack.1.To Hit Bonus')).toBe(dagger);
  });

  it('takes its bonus back out of a row that was moved while the effect was on', () => {
    const host = new ScriptedHost({ menus: [['Move down']] });
    const engine = openSheet(referenceSheet('wizard10-evoker'), host);
    run(engine, [{ edit: 'Attack.2.Weapon Selection', text: 'Dagger' }]);
    // The staff's own +2 is in its blue box already.
    expect(value(engine, 'BlueText.Attack.1.To Hit Bonus')).toBe('2');
    const { tap } = tapper(engine, [effect({ hit: 1 })]);
    tap();
    expect(value(engine, 'BlueText.Attack.1.To Hit Bonus')).toBe('2+1');
    expect(value(engine, 'BlueText.Attack.2.To Hit Bonus')).toBe('1');
    movePresses(1, 2).forEach((p) => engine.click(p.field));
    expect(value(engine, 'Attack.1.Weapon Selection')).toBe('Dagger');
    expect(value(engine, 'BlueText.Attack.2.To Hit Bonus')).toBe('2+1');
    tap();
    expect(value(engine, 'BlueText.Attack.1.To Hit Bonus')).toBe('0');
    expect(value(engine, 'BlueText.Attack.2.To Hit Bonus')).toBe('2');
    expect(engine.stats.errors).toEqual([]);
  });
});

describe('speed', () => {
  it('adds steps of 1.5 m on a metric sheet and gives the old text back exactly, a fly speed too', () => {
    const engine = paladin();
    run(engine, [{ edit: 'Speed', text: '9 m\nfly 9 m' }]);
    const before = value(engine, 'Speed');
    const { tap } = tapper(engine, [effect({ speed: 2 })]);
    tap();
    expect(value(engine, 'Speed')).toBe('12 m\rfly 9 m');
    tap();
    expect(value(engine, 'Speed')).toBe(before);
    expect(engine.stats.errors).toEqual([]);
  });

  it('keeps a speed change made while the effect is on, taking out only its own part', () => {
    const engine = paladin();
    const { tap } = tapper(engine, [effect({ speed: -1 })]);
    tap();
    expect(value(engine, 'Speed')).toBe('7.5 m');
    run(engine, [{ edit: 'Speed', text: '10.5 m' }]);
    tap();
    expect(value(engine, 'Speed')).toBe('12 m');
  });

  it('changes the encumbered speed along with it, and puts both back', () => {
    const engine = paladin();
    const speeds = () => [value(engine, 'Speed'), value(engine, 'Speed encumbered')];
    expect(speeds()).toEqual(['9 m', '6 m']);
    const { tap } = tapper(engine, [effect({ speed: 2 })]);
    tap();
    expect(speeds()).toEqual(['12 m', '9 m']);
    // MPMB works both speeds out anew for another species and keeps the effect's part on top.
    run(engine, [{ edit: 'Race', text: 'Goliath' }]);
    expect(speeds()).toEqual(['13.5 m', '10.5 m']);
    tap();
    expect(speeds()).toEqual(['10.5 m', '7.5 m']);
    expect(engine.stats.errors).toEqual([]);
  });

  it('gives back only what a speed at 0 had lost, with another effect on top', () => {
    const engine = paladin();
    const { tap } = tapper(engine, [effect({ speed: -6 }), effect({ id: 'e2', name: 'Made-up Haste', speed: 2 })]);
    const speeds = () => [value(engine, 'Speed'), value(engine, 'Speed encumbered')];
    tap('e1');
    expect(speeds()).toEqual(['0 m', '0 m']);
    tap('e2');
    expect(speeds()).toEqual(['3 m', '3 m']);
    tap('e1');
    expect(speeds()).toEqual(['12 m', '9 m']);
    tap('e2');
    expect(speeds()).toEqual(['9 m', '6 m']);
  });

  it('takes a bonus out of a speed that a later effect took to 0, in either order', () => {
    const engine = paladin();
    const { tap } = tapper(engine, [effect({ speed: 2 }), effect({ id: 'e2', name: 'Made-up Net', speed: -6 })]);
    const speeds = () => [value(engine, 'Speed'), value(engine, 'Speed encumbered')];
    const on = () => {
      tap('e1');
      tap('e2');
      expect(speeds()).toEqual(['3 m', '0 m']);
    };
    on();
    tap('e1');
    expect(speeds()).toEqual(['0 m', '0 m']);
    tap('e2');
    expect(speeds()).toEqual(['9 m', '6 m']);
    on();
    tap('e2');
    expect(speeds()).toEqual(['12 m', '9 m']);
    tap('e1');
    expect(speeds()).toEqual(['9 m', '6 m']);
    expect(engine.stats.errors).toEqual([]);
  });

  it('counts a second effect that found the speed at 0 once the first one is off', () => {
    const engine = paladin();
    const { tap } = tapper(engine, [effect({ speed: -6 }), effect({ id: 'e2', name: 'Made-up Mud', speed: -2 })]);
    const speeds = () => [value(engine, 'Speed'), value(engine, 'Speed encumbered')];
    tap('e1');
    tap('e2');
    expect(speeds()).toEqual(['0 m', '0 m']);
    tap('e1');
    expect(speeds()).toEqual(['6 m', '3 m']);
    tap('e2');
    expect(speeds()).toEqual(['9 m', '6 m']);
  });

  it('brings back a speed at 0 that MPMB has emptied since', () => {
    const engine = paladin();
    const { tap } = tapper(engine, [effect({ speed: -6 })]);
    const speeds = () => [value(engine, 'Speed'), value(engine, 'Speed encumbered')];
    tap();
    expect(speeds()).toEqual(['0 m', '0 m']);
    // Any other bonus to speed makes MPMB work both out anew.
    engine.evaluate('SetProf("speed", true, { climb: { spd: "walk", enc: "walk" } }, "Made-up Boots")');
    expect(speeds()).toEqual(['', '']);
    tap();
    expect(speeds()).toEqual(['9 m', '6 m']);
  });

  it('takes a bonus out of a speed at 0 that MPMB has emptied since', () => {
    const engine = paladin();
    const { tap } = tapper(engine, [effect({ speed: 2 }), effect({ id: 'e2', name: 'Made-up Net', speed: -12 })]);
    const speeds = () => [value(engine, 'Speed'), value(engine, 'Speed encumbered')];
    tap('e1');
    tap('e2');
    engine.evaluate('SetProf("speed", true, { climb: { spd: "walk", enc: "walk" } }, "Made-up Boots")');
    expect(speeds()).toEqual(['', '']);
    tap('e1');
    tap('e2');
    expect(speeds()).toEqual(['9 m', '6 m']);
  });

  it('leaves the encumbered speed alone when an older version of the app switched the effect on', () => {
    const engine = paladin();
    run(engine, [{ edit: 'Speed', text: '12 m' }]);
    const stored = { ...effect({ speed: 2 }), applied: { attacks: [], speed: { before: '9 m', value: '12 m' } } };
    const { tap } = tapper(engine, readEffects([stored]));
    tap();
    expect([value(engine, 'Speed'), value(engine, 'Speed encumbered')]).toEqual(['9 m', '6 m']);
  });

  it('skips an empty encumbered speed', () => {
    const engine = paladin();
    run(engine, [{ edit: 'Speed encumbered', text: '' }]);
    const { tap } = tapper(engine, [effect({ speed: 2 })]);
    tap();
    expect([value(engine, 'Speed'), value(engine, 'Speed encumbered')]).toEqual(['12 m', '']);
    tap();
    expect([value(engine, 'Speed'), value(engine, 'Speed encumbered')]).toEqual(['9 m', '']);
  });

  it('reads the steps in the sheet unit', () => {
    expect([speedChange(2, 'ft'), speedChange(2, 'm'), speedChange(-3, 'm')]).toEqual([10, 3, -4.5]);
    expect(addedSpeed('30 ft', 10)).toBe('40 ft');
    expect(addedSpeed('10,5 m', 1.5)).toBe('12 m');
    expect(addedSpeed('5 ft', -10)).toBe('0 ft');
    expect(addedSpeed('', 10)).toBeNull();
  });
});

describe('marks', () => {
  it("ticks a skill's advantage and gives back the disadvantage it replaced", () => {
    const engine = paladin();
    // Heavy armour: Stealth has disadvantage.
    expect([value(engine, 'Ste Adv'), value(engine, 'Ste Dis')]).toEqual(['Off', 'True']);
    const { tap } = tapper(engine, [effect({ skill: 'Ste' })]);
    tap();
    expect([value(engine, 'Ste Adv'), value(engine, 'Ste Dis')]).toEqual(['True', 'Off']);
    tap();
    expect([value(engine, 'Ste Adv'), value(engine, 'Ste Dis')]).toEqual(['Off', 'True']);
  });

  it("leaves a skill's advantage the player had ticked already, and one they took off", () => {
    const engine = paladin();
    run(engine, [{ click: 'Acr Adv' }]);
    const { tap } = tapper(engine, [effect({ skill: 'Acr' })]);
    tap();
    tap();
    expect(value(engine, 'Acr Adv')).toBe('True');
    run(engine, [{ click: 'Acr Adv' }]);
    tap();
    expect(value(engine, 'Acr Adv')).toBe('True');
    run(engine, [{ click: 'Acr Adv' }, { click: 'Acr Dis' }]);
    tap();
    expect([value(engine, 'Acr Adv'), value(engine, 'Acr Dis')]).toEqual(['Off', 'True']);
  });

  it('marks every attack roll and puts the mark from before back', () => {
    const engine = paladin();
    run(engine, [{ click: 'Att Dis' }]);
    const { tap } = tapper(engine, [effect({ attackEdge: 'adv' })]);
    tap();
    expect([value(engine, 'Att Adv'), value(engine, 'Att Dis')]).toEqual(['True', 'Off']);
    tap();
    expect([value(engine, 'Att Adv'), value(engine, 'Att Dis')]).toEqual(['Off', 'True']);
  });

  it('sets the "attacks against you" mark and puts back the one from before, unless it was changed since', () => {
    const engine = paladin();
    const { state, tap } = tapper(engine, [effect({ against: 'dis' })], 'adv');
    tap();
    expect(state.acEdge).toBe('dis');
    tap();
    expect(state.acEdge).toBe('adv');
    tap();
    state.acEdge = '';
    tap();
    expect(state.acEdge).toBe('');
  });
});

describe('quick taps, all parts at once', () => {
  it('each tap sees the one before: five taps end on, with each part in once', () => {
    const engine = paladin();
    const all = effect({ hit: 2, damage: 2, speed: 1, skill: 'Ath', attackEdge: 'adv', against: 'dis', acNumber: 1 });
    const { state, tap } = tapper(engine, [all]);
    const before = viewsOf(engine.doc);
    [1, 2, 3, 4].forEach(() => tap());
    const names = ['AC', 'Attack.1.To Hit', 'Attack.1.Damage', 'Speed', 'Ath Adv', 'Att Adv', 'Att Dis'];
    names.forEach((name) => expect([name, value(engine, name)]).toEqual([name, before[name]?.value]));
    expect(state.acEdge).toBe('');
    tap();
    expect([value(engine, 'Attack.1.To Hit'), value(engine, 'Speed'), state.acEdge]).toEqual(['+10', '10.5 m', 'dis']);
  });
});

describe('the quick change', () => {
  it('is gone from the list once it is switched off', () => {
    const engine = paladin();
    const quick = effect({ id: 'q', name: '', quick: true, acNumber: 2 });
    const { state, tap } = tapper(engine, [effect({ hit: 1 }), quick]);
    const ac = Number(value(engine, 'AC'));
    tap('q');
    expect(Number(value(engine, 'AC'))).toBe(ac + 2);
    tap('q');
    expect(Number(value(engine, 'AC'))).toBe(ac);
    expect(state.list.map((e) => e.id)).toEqual(['e1']);
    // A second tap that still saw the chip: nothing left to change.
    tap('q');
    expect(Number(value(engine, 'AC'))).toBe(ac);
  });
});

describe('readEffects, the new parts', () => {
  it('loads an older backup without them as empty', () => {
    const [old] = readEffects([{ id: 'a', name: 'Rage', acNumber: 2, applied: { attacks: [] } }]);
    expect(old).toMatchObject({ hit: 0, damage: 0, speed: 0, skill: '', against: '', attackEdge: '' });
    expect(old && moreChanges(old)).toBe(0);
    expect(old?.quick).toBeUndefined();
  });

  it('keeps the new parts within their limits', () => {
    const [e] = readEffects([
      {
        id: 'a',
        hit: 99,
        damage: -2.6,
        speed: 40,
        skill: 'Nope',
        against: 'dis',
        attackEdge: 'sideways',
        applied: {
          attacks: [],
          bonuses: [{ row: 1, weapon: 'Mace', kind: 'hit', before: '0', value: '2' }, { row: 'x' }],
          skill: { key: 'Ste', before: 'dis' },
          against: { before: 'bad', value: 'dis' },
        },
      },
    ]);
    expect(e).toMatchObject({ hit: 10, damage: -3, speed: 12, skill: '', against: 'dis', attackEdge: '' });
    expect(e?.applied).toEqual({
      attacks: [],
      bonuses: [{ row: 1, weapon: 'Mace', kind: 'hit', before: '0', value: '2' }],
      skill: { key: 'Ste', before: 'dis' },
      against: { before: '', value: 'dis' },
    });
    expect(e && moreChanges(e)).toBe(4);
  });

  it('keeps one quick change, and none that is off', () => {
    const on = { attacks: [] };
    const list = readEffects([
      { id: 'q1', quick: true, applied: on },
      { id: 'q2', quick: true, applied: on },
      { id: 'q3', quick: true, applied: null },
      ...Array.from({ length: 9 }, (_, i) => ({ id: `n${i}` })),
    ]);
    expect(list.filter((e) => e.quick).map((e) => e.id)).toEqual(['q1']);
    expect(list).toHaveLength(9);
  });
});
