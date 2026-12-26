import { describe, expect, it } from 'vitest';
import { averageOf, crValue, initiativeOf, modifier, rolledHp, saveOf, signed, typeOf } from './monster.ts';
import type { Monster } from './monster.ts';

const blank: Monster = {
  id: 'own:x',
  source: 'own',
  name: 'Mother Grist',
  kind: 'Large Fey',
  cr: '9',
  ac: 16,
  hp: 220,
  hpDice: '21d10+84',
  speed: '9 m',
  initiative: null,
  scores: [18, 14, 18, 13, 16, 16],
  saves: [null, null, 8, null, 7, null],
  defences: {},
  notes: [],
  groups: [],
};

describe('monster numbers', () => {
  it('writes modifiers with a real minus', () => {
    expect([signed(3), signed(0), signed(-1)]).toEqual(['+3', '+0', '−1']);
    expect([modifier(15), modifier(10), modifier(8), modifier(1)]).toEqual([2, 0, -1, -5]);
  });

  it('averages dice, rounding down', () => {
    expect(averageOf('2d8+4')).toBe(13);
    expect(averageOf('1d6 + 2')).toBe(5);
    expect(averageOf('d4')).toBe(2);
    expect(averageOf('2d10−1')).toBe(10);
    expect(averageOf('21d10+84')).toBe(199);
    expect(averageOf('fifteen')).toBeNull();
  });

  it('rolls hit points from their dice, at least 1', () => {
    const sides: number[] = [];
    const highest = (die: number) => (sides.push(die), die);
    expect(rolledHp('3d6+4', highest)).toBe(22);
    expect(sides).toEqual([6, 6, 6]);
    expect(rolledHp('d4', () => 3)).toBe(3);
    expect(rolledHp('2d6−4', () => 1)).toBe(1);
    // A typing mistake doesn't roll for seconds.
    expect(['', '22', '99999999d8'].map((dice) => rolledHp(dice))).toEqual([null, null, null]);
  });

  it('takes a save the monster is good at, else the modifier', () => {
    expect(saveOf(blank, 2)).toBe(8);
    expect(saveOf(blank, 0)).toBe(4);
    expect(saveOf({ ...blank, scores: [null, null, null, null, null, null] }, 0)).toBeNull();
  });

  it('takes initiative from Dexterity unless it is written', () => {
    expect(initiativeOf(blank)).toBe(2);
    expect(initiativeOf({ ...blank, initiative: 5 })).toBe(5);
  });

  it('sorts challenge ratings by value, unknown last', () => {
    const sorted = ['1', '', '1/4', '10', '1/8', '2'].sort((a, b) => crValue(a) - crValue(b));
    expect(sorted).toEqual(['1/8', '1/4', '1', '2', '10', '']);
  });

  it('finds the creature type after the size', () => {
    expect(typeOf('Small Fey (Goblinoid)')).toBe('Fey');
    expect(typeOf('Small or Medium Humanoid')).toBe('Humanoid');
    expect(typeOf('Medium Swarm of Tiny Beasts')).toBe('Swarm');
  });
});
