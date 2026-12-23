// Terrain reminders: in which rounds they come, where their line stands in the order, and when a turn brings them up.
/* eslint-disable ts-patterns/no-magic-numbers -- initiative counts and rounds of test terrain */
import { describe, expect, it } from 'vitest';
import { comesUp, linesAt, newTerrain, startsWith, stillComes, type Terrain } from './terrain.ts';

const terrain = (id: string, at: number, change: Partial<Terrain> = {}): Terrain => ({
  ...newTerrain(id, id),
  at,
  ...change,
});
/** Initiative 21, 20, 20, 12, and one not typed in. */
const order = [21, 20, 20, 12, null].map((initiative) => ({ initiative }));
const ids = (list: Terrain[]) => list.map((t) => t.id);
const at = (round: number, turn: number) => ({ round, turn });

describe('a terrain effect', () => {
  it('starts as one on 20, every round', () => {
    expect(newTerrain('t', 'Water')).toEqual({ id: 't', name: 'Water', at: 20, when: 'every', round: 1, text: '' });
  });

  it('stands after everyone with its count, above everyone or below everyone', () => {
    const list = [terrain('low', -3), terrain('same', 20), terrain('top', 25), terrain('mid', 13)];
    const places = Array.from({ length: order.length + 1 }, (_, i) => ids(linesAt(list, order, i)));
    // Someone without a number acts last, after any count.
    expect(places).toEqual([['top'], [], [], ['same', 'mid'], ['low'], []]);
  });

  it('ends the round when everyone has its count or more', () => {
    expect(ids(linesAt([terrain('end', 5)], order.slice(0, 4), 4))).toEqual(['end']);
  });

  it('comes up when the turn passes its count, not again on the way on', () => {
    const list = [terrain('same', 20), terrain('mid', 15)];
    expect(ids(comesUp(list, order, at(1, 1), at(1, 2)))).toEqual([]);
    expect(ids(comesUp(list, order, at(1, 2), at(1, 3)))).toEqual(['same', 'mid']);
    expect(ids(comesUp(list, order, at(1, 3), at(1, 4)))).toEqual([]);
  });

  it('comes up when the ones in between are skipped', () => {
    expect(ids(comesUp([terrain('same', 20)], order, at(1, 0), at(1, 4)))).toEqual(['same']);
  });

  it('comes at the start of the round above everyone, and at its end below everyone', () => {
    const four = order.slice(0, 4);
    const list = [terrain('top', 30), terrain('end', 5)];
    expect(ids(startsWith(list, four))).toEqual(['top']);
    expect(ids(comesUp(list, four, at(1, 3), at(2, 0)))).toEqual(['end', 'top']);
  });

  it('at the end of a round belongs to that round, not to the next', () => {
    const four = order.slice(0, 4);
    const once = [terrain('end', 5, { when: 'once', round: 2 })];
    expect(ids(comesUp(once, four, at(1, 3), at(2, 0)))).toEqual([]);
    expect(ids(comesUp(once, four, at(2, 3), at(3, 0)))).toEqual(['end']);
  });

  it('comes round once when only one is left to act', () => {
    const list = [terrain('same', 20), terrain('low', -3)];
    expect(ids(comesUp(list, order, at(1, 3), at(2, 3)))).toEqual(['low', 'same']);
  });

  it('comes every round, from a round on, or once', () => {
    const list = [
      terrain('every', 20),
      terrain('from', 20, { when: 'from', round: 3 }),
      terrain('once', 20, { when: 'once', round: 2 }),
    ];
    const rounds = [1, 2, 3, 4].map((round) => ids(comesUp(list, order, at(round, 2), at(round, 3))));
    expect(rounds).toEqual([['every'], ['every', 'once'], ['every', 'from'], ['every', 'from']]);
    expect(ids(list.filter((t) => stillComes(t, 2)))).toEqual(['every', 'from', 'once']);
    expect(ids(list.filter((t) => stillComes(t, 3)))).toEqual(['every', 'from']);
  });
});
