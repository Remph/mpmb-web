import { afterEach, describe, expect, it, vi } from 'vitest';
import { openSheet, referenceSheet } from '../../test/characters.ts';
import { withValues } from '../../test/fields.ts';
import { formulaText } from '../dice/dice.ts';
import { viewsOf } from '../worker/views.ts';
import { readDamage, readDamageReduction } from './attack-damage.ts';
import { newEffect } from './effects.ts';
import { damageByType, damageText, dice, totalOf } from './dice.svelte.ts';
import type { DamageAsk, DamageShown } from './dice.svelte.ts';
import type { Effect } from './effects.ts';
import { readAttacks } from './read.ts';

const attack = (description: string, more: Partial<{ name: string; damage: string; damageType: string }> = {}) => ({
  name: 'Greatsword',
  damage: '2d6+7',
  damageType: 'Slashing',
  description,
  ...more,
});

/** The attack's only damage roll. */
function askOf(description: string, more = {}): DamageAsk {
  const ask = readDamage(attack(description, more))[0]?.ask;
  if (!ask) throw new Error('nothing to roll');
  return ask;
}

/** The first extra of a description, as "2d6 | Fire | Fire while ablaze | off"; "" without one. */
function extraOf(description: string): string {
  const extra = askOf(description).extras?.list[0];
  return extra ? [formulaText(extra.formula), extra.type, extra.label, extra.on ? 'on' : 'off'].join(' | ') : '';
}

/** Every die shows this number: rollFormula's source draws from crypto, a die is the drawn number's remainder plus one. */
const everyDie = (shows: number) =>
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
    if (array instanceof Uint32Array) array.fill(shows - 1);
    return array;
  });

function rolled(): DamageShown {
  const { shown } = dice;
  if (shown?.kind !== 'damage') throw new Error('no damage on the card');
  return shown;
}

afterEach(() => {
  dice.close();
  dice.forgetSwitches();
  vi.restoreAllMocks();
});

describe('extra damage in the words under an attack', () => {
  // The words MPMB writes for SRD magic weapons, class features and creatures.
  it.each([
    ['Heavy, Two-Handed; +2d6 damage', '2d6 |  |  | on'],
    ['+1d6 Cold damage', '1d6 | Cold | Cold | on'],
    ['+2d6 Necrotic dmg; DC 15 Con save or 1 hour no HP regain', '2d6 | Necrotic | Necrotic | on'],
    ['+1d8 Thunder damage (or +3d8 vs Objects)', '1d8 | Thunder | Thunder | on'],
    ['+1d6 fire damage', '1d6 | Fire | Fire | on'],
    ['On hit: +1d6 Force damage', '1d6 | Force | Force | on'],
    ['Reach, +1d6 Fire damage', '1d6 | Fire | Fire | on'],
    ['Versatile (1d10); +2d6 Fire damage while ablaze', '2d6 | Fire | Fire while ablaze | off'],
    ['+3d6 damage vs Dragons', '3d6 |  | vs Dragons | off'],
    ['Finesse; +1d8 damage to Undead', '1d8 |  | to Undead | off'],
    ['On hit: +1d6 Force damage per charge used (max 3)', '1d6 | Force | Force per charge used | off'],
    ['On hit: 1 charge for +2d10 Necrotic dmg and DC 15 Con save', '2d10 | Necrotic | 1 charge: Necrotic | off'],
    ['Giants: +2d6 damage, DC 15 Str save or Prone', '2d6 |  | Giants | off'],
    ['If coated: DC 15 Con save or +2d10 Poison damage & Poisoned 1 min', '2d10 | Poison | If coated: Poison | off'],
    ['When thrown: +1d8 damage (2d8 vs Giants), returns immediately', '1d8 |  | When thrown | off'],
    ['If moved 20 ft and hit ≤Large: +2d8 damage & knocked Prone', '2d8 |  | If moved 20 ft and hit ≤Large | off'],
    [
      '1/turn +1d8 Cold/Fire/Lightn./Thunder damage',
      '1d8 | Cold/Fire/Lightn./Thunder | 1/turn: Cold/Fire/Lightn./Thunder | off',
    ],
    ['Finesse, Light; Sneak Attack 3d6', '3d6 |  | Sneak Attack | off'],
    ['+1d8 Radiant damage in melee', '1d8 | Radiant | Radiant in melee | off'],
    ['Lightning: +2d6 Lightning damage', '2d6 | Lightning | Lightning | off'],
    ['On hit: DC 15 Con save or +2d6 Poison damage', '2d6 | Poison | DC 15 Con save: Poison | off'],
    // Words right before the dice, with no comma between, say who or what they are for.
    ['Fiends/Undead +2d6 Radiant damage, Frightened', '2d6 | Radiant | Fiends/Undead: Radiant | off'],
    ['Reach, Giants take an extra +2d6 damage', '2d6 |  | Giants | off'],
    ['+1 magic & +1d4 Fire damage', '1d4 | Fire | Fire | on'],
    // As players type it.
    ['Finesse; target takes +2d6 piercing', '2d6 | Piercing | Piercing | on'],
    ['Heavy, Two-Handed +2d6 damage', '2d6 |  |  | on'],
    ['+1d8 at SL 3, 5 and 7', ''],
    ['1d8 Piercing damage + 2d6 Fire damage', ''],
    ['Heavy, Reach, Two-Handed', ''],
    ['Melee spell attack for 1d10 Necrotic dmg; +1d10 at CL 5, 11, and 17', ''],
  ])('%s', (description, expected) => {
    expect(extraOf(description)).toBe(expected);
  });

  it('comes from the real weapons as MPMB writes them', () => {
    const engine = openSheet(referenceSheet('paladin8-warlock2'));
    // MPMB writes the words for a magic weapon only while the item is on the sheet.
    ['Vicious Weapon Greatsword', 'Flame Tongue Longsword', 'Dragon Slayer Greatsword'].forEach((item, i) =>
      engine.edit(`Extra.Magic Item ${i + 7}`, item),
    );
    const texts = ['Vicious Greatsword', 'Flame Tongue Longsword', 'Dragon Slayer Greatsword'].map((weapon) => {
      engine.edit('Attack.1.Weapon Selection', weapon);
      const fields = viewsOf(engine.doc);
      const [first] = readAttacks(fields);
      const ask = first && readDamage(first, { fields, row: 1 })[0]?.ask;
      return ask?.extras?.list.map((e) => `${formulaText(e.formula)} ${e.label} ${e.on ? 'on' : 'off'}`);
    });
    expect(texts).toEqual([['2d6  on'], ['2d6 Fire while ablaze off'], ['3d6 vs Dragons off']]);
    expect(engine.stats.errors).toEqual([]);
  });
});

describe('the damage roll', () => {
  it('has the extras that count, and a switch takes only its own dice away', () => {
    const ask = askOf('Heavy; +2d6 damage; +1d8 Fire damage while ablaze');
    expect(damageText(ask, false)).toBe('4d6+7');
    expect(damageText(ask, true)).toBe('8d6+7');
    everyDie(4);
    dice.damage(ask);
    expect(totalOf(rolled())).toBe(4 * 4 + 7);
    const [always, ablaze] = ask.extras?.list ?? [];
    if (!always || !ablaze) throw new Error('two extras expected');
    dice.flipExtra(ask, ablaze);
    expect(damageText(ask, false)).toBe('4d6+1d8+7');
    expect(damageByType(rolled())).toEqual([
      { type: 'Slashing', sum: 23 },
      { type: 'Fire', sum: 4 },
    ]);
    dice.flipExtra(ask, always);
    expect(totalOf(rolled())).toBe(2 * 4 + 7 + 4);
    // The next roll with this weapon keeps the switches; another character's weapon of the same name doesn't.
    expect(damageText(askOf('Heavy; +2d6 damage; +1d8 Fire damage while ablaze'), false)).toBe('2d6+1d8+7');
    dice.forgetSwitches();
    expect(damageText(ask, false)).toBe('4d6+7');
  });

  it('counts a 1 or a 2 as 3 with Great Weapon Fighting, the extra dice too', () => {
    everyDie(1);
    dice.damage(askOf('Heavy, Two-Handed; +2d6 damage; 1 or 2 on damage die are 3'));
    expect(totalOf(rolled())).toBe(4 * 3 + 7);
    dice.damage(askOf('Heavy, Two-Handed; +2d6 damage'));
    expect(totalOf(rolled())).toBe(4 + 7);
  });

  it('takes the bigger die in two hands, and only then counts a 1 as 3 for a versatile weapon', () => {
    const ask = askOf('Versatile (1d10); 1 or 2 on damage die are 3 when two-handed', { damage: '1d8+7' });
    expect(damageText(ask, false)).toBe('1d8+7');
    everyDie(1);
    dice.damage(ask);
    expect(totalOf(rolled())).toBe(8);
    dice.flipHands(ask);
    // The roll on the card was thrown with one hand and stays so.
    expect(totalOf(rolled())).toBe(8);
    expect(damageText(ask, false)).toBe('1d10+7');
    dice.damage(ask);
    expect(rolled().roll.rolls[0]?.group.sides).toBe(10);
    expect(totalOf(rolled())).toBe(10);
  });

  it('counts a 1 as 3 when the box holds the two-handed die already', () => {
    const ask = askOf('Versatile (1d10); 1 or 2 on damage die are 3 when two-handed', { damage: '1d10+7' });
    everyDie(1);
    dice.damage(ask);
    expect(totalOf(rolled())).toBe(10);
  });

  it('has no two hands to switch when the die is as big already, or the weapon is not versatile', () => {
    expect(askOf('Versatile (1d10)', { damage: '1d10+3' }).extras).toBeUndefined();
    expect(askOf('Reach').extras).toBeUndefined();
  });
});

describe('a damage box with two parts', () => {
  const parts = (damage: string) => readDamage(attack('', { damage })).map((p) => [p.text, p.ask !== null]);

  it('is two rolls; a box without dice stays one text', () => {
    expect(parts('2d8/2d8+4')).toEqual([
      ['2d8', true],
      ['2d8+4', true],
    ]);
    // A cantrip that adds nothing to the hit before level 5.
    expect(parts('0/1d8')).toEqual([
      ['0', false],
      ['1d8', true],
    ]);
    expect(parts('1d10+4')).toEqual([['1d10+4', true]]);
    expect(parts('2d10/charge')).toEqual([['2d10/charge', true]]);
    expect(parts('Shove/Prone')).toEqual([['Shove/Prone', false]]);
    expect(parts('')).toEqual([]);
  });
});

// Made-up feats with the words MPMB's add-ons use for the two rules.
const HEAVY_HITTER = {
  'Feat Name 2': 'Big Heavy Hitter [Strength]',
  'Feat Description 2': 'I can add my Proficiency Bonus to the damage of weapons with the Heavy property.',
};
const THICK_PLATES = {
  'Feat Name 3': 'Thick Plates [Constitution]',
  'Feat Description 3':
    "While I'm wearing Heavy armor, any Bludgeoning, Piercing, and Slashing damage dealt to me by an attack is reduced by my Proficiency Bonus.",
};

describe('feats on the reference paladin (+2 Halberd 1d10+4, plate, Proficiency Bonus 4)', () => {
  const paladin = viewsOf(openSheet(referenceSheet('paladin8-warlock2')).doc);
  const halberd = (values: Record<string, string>, effects: Effect[] = []) => {
    const fields = withValues(paladin, values);
    const [first] = readAttacks(fields);
    const ask = first && readDamage(first, { fields, row: first.row, effects })[0]?.ask;
    if (!ask) throw new Error('nothing to roll');
    return ask;
  };

  it('adds the Proficiency Bonus to a Heavy weapon, once in a critical hit', () => {
    const ask = halberd(HEAVY_HITTER);
    expect(ask.extras?.list.map((e) => [e.label, e.on])).toEqual([['Big Heavy Hitter', true]]);
    expect(damageText(ask, false)).toBe('1d10+8');
    expect(damageText(ask, true)).toBe('2d10+8');
    expect(halberd({}).extras).toBeUndefined();
    expect(halberd({ ...HEAVY_HITTER, 'Attack.1.Description': 'Reach' }).extras).toBeUndefined();
  });

  it('has no switch where MPMB counts it already, by the weapon’s name', () => {
    expect(halberd({ ...HEAVY_HITTER, 'Attack.1.Weapon Selection': 'Halberd (BHH)' }).extras).toBeUndefined();
    expect(
      halberd({ ...HEAVY_HITTER, 'Attack.1.Weapon Selection': 'Halberd, big heavy hitter' }).extras,
    ).toBeUndefined();
  });

  it.each(['4', '4+1', 'Prof', 'Str+Prof'])('starts off when the player typed %s into the damage bonus', (typed) => {
    const ask = halberd({ ...HEAVY_HITTER, 'BlueText.Attack.1.Damage Bonus': typed });
    expect(ask.extras?.list.map((e) => e.on)).toEqual([false]);
  });

  // An effect adds to the box the player types in, joined by a plus.
  it.each([
    ['4', true],
    ['4+4', false],
    ['Prof+4', false],
    ['1+4', true],
  ])('tells an effect of +4 from what the player typed: %s', (box, on) => {
    // Recorded for the row the weapon was in when the effect went on.
    const bonuses = [{ row: 3, weapon: '+2 Halberd', kind: 'damage' as const, before: '', value: box }];
    const rage: Effect = { ...newEffect('rage', 'Rage'), damage: 4, applied: { attacks: [], bonuses } };
    const ask = halberd({ ...HEAVY_HITTER, 'BlueText.Attack.1.Damage Bonus': box }, [rage]);
    expect(ask.extras?.list.map((e) => e.on)).toEqual([on]);
  });

  it('reads what heavy armour takes off, only while it is worn', () => {
    const fields = withValues(paladin, THICK_PLATES);
    expect(readDamageReduction(fields)).toEqual({ amount: 4, feat: 'Thick Plates' });
    expect(readDamageReduction(paladin)).toBeNull();
    expect(readDamageReduction(withValues(fields, { 'Heavy Armor': 'Off' }))).toBeNull();
  });
});
