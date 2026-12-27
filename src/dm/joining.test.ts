// A running fight's order changed: numbers corrected, players, monsters and NPCs who join late.
/* eslint-disable ts-patterns/no-magic-numbers -- initiative, rounds and hit points of test fights */
import { describe, expect, it } from 'vitest';
import {
  combatantsFor,
  newEncounter,
  nextTurn,
  previousTurn,
  startFight,
  withFallen,
  withHarm,
  withoutReminder,
  type Encounter,
  type Fight,
} from './encounter.ts';
import { initiativeFor, joined, withNumber, type Newcomer } from './joining.ts';
import type { Monster } from './monster.ts';
import { newTerrain, type Terrain } from './terrain.ts';

const monster = (id: string, name: string, hp: number | null): Monster => ({
  id,
  source: 'own',
  name,
  kind: 'Small Fey',
  cr: '1/4',
  ac: 13,
  hp,
  hpDice: '',
  speed: '9 m',
  initiative: null,
  scores: [10, 14, 10, 10, 10, 10],
  saves: [null, null, null, null, null, null],
  defences: {},
  notes: [],
  groups: [],
});

/** Invented monsters, +2 on initiative. */
const sprite = monster('own:sprite', 'Mill Sprite', 22);
const grist = monster('own:grist', 'Mother Grist', 220);
const find = (id: string) => [sprite, grist].find((m) => m.id === id);

const NUMBERS: Record<string, number> = { Mira: 18, 'Mill Sprite 1': 12, 'Mill Sprite 2': 12, Besk: 7 };
/** Mira 18, two sprites on 12, Besk 7. */
function fight(change: Partial<Encounter> = {}, numbers = NUMBERS): Fight {
  const encounter = {
    ...newEncounter('enc:1', 'The mill', new Date(), { id: 'camp:1', start: 'all' }),
    monsters: [{ monsterId: sprite.id, count: 2 }],
    ...change,
  };
  const all = combatantsFor(encounter, find, ['Mira', 'Besk']);
  return startFight(
    'fight:1',
    encounter,
    all.map((c) => ({ ...c, initiative: numbers[c.name] ?? null })),
    find,
  );
}
const turns = (count: number, from: Fight): Fight => Array.from({ length: count }).reduce<Fight>(nextTurn, from);
const names = (f: Fight) => f.order.map((c) => c.name);
const now = (f: Fight) => f.order[f.turn]?.name;
const player = (name: string, initiative: number | null = null): Newcomer => ({
  id: `p:${name}`,
  kind: 'player',
  name,
  initiative,
});
const some = (of: Monster, count: number, initiative: number): Newcomer => ({
  id: `some:${of.id}`,
  kind: 'monster',
  name: of.name,
  monster: of,
  count,
  initiative,
});
const water: Terrain = { ...newTerrain('water', 'Rising water'), at: 10 };

describe('a number corrected in a running fight', () => {
  it('moves only its row, and the turn stays with whoever has it', () => {
    const f = withNumber(turns(1, fight()), 'p:Besk', 20);
    expect(names(f)).toEqual(['Besk', 'Mira', 'Mill Sprite 1', 'Mill Sprite 2']);
    expect(now(f)).toBe('Mill Sprite 1');
    expect(f.round).toBe(1);
  });

  it('keeps the turn with the one whose own number changes', () => {
    const f = withNumber(turns(1, fight()), 'm:own:sprite:1', 3);
    expect(names(f)).toEqual(['Mira', 'Mill Sprite 2', 'Besk', 'Mill Sprite 1']);
    expect(now(f)).toBe('Mill Sprite 1');
    expect(nextTurn(f)).toMatchObject({ round: 2, turn: 0 });
  });

  it('gives a forgotten one a place, and takes a number away again', () => {
    const forgotten = fight({}, { ...NUMBERS, Mira: null as never });
    expect(names(forgotten).at(-1)).toBe('Mira');
    expect(names(withNumber(forgotten, 'p:Mira', 9))).toEqual(['Mill Sprite 1', 'Mill Sprite 2', 'Mira', 'Besk']);
    expect(names(withNumber(fight(), 'p:Mira', null)).at(-1)).toBe('Mira');
  });

  it('changes nothing for the same number or someone who is gone', () => {
    const f = fight();
    expect(withNumber(f, 'p:Besk', 7)).toBe(f);
    expect(withNumber(f, 'p:Nobody', 7)).toBe(f);
  });

  it('leaves two of one number as they stand, whatever they are called by now', () => {
    const f = fight();
    const renamed = { ...f, order: f.order.map((c) => (c.key === 'm:own:sprite:1' ? { ...c, name: 'Wraith' } : c)) };
    expect(names(withNumber(renamed, 'p:Besk', 20))).toEqual(['Besk', 'Mira', 'Wraith', 'Mill Sprite 2']);
  });

  it('lets "Back" go to the same creatures as before', () => {
    const f = withNumber(turns(2, fight()), 'p:Besk', 20);
    const back = previousTurn(f);
    expect(now(back)).toBe('Mill Sprite 1');
    expect(now(previousTurn(back))).toBe('Mira');
    expect(previousTurn(back).round).toBe(1);
  });
});

describe('terrain when the order changes', () => {
  it('comes up when the one who has the turn now stands behind its count', () => {
    const f = turns(1, fight({ terrain: [water] }));
    expect(f.reminders).toEqual([]);
    expect(withNumber(f, 'm:own:sprite:1', 5).reminders).toEqual(['water']);
  });

  it('doesn’t come twice in a round when its count lies ahead again', () => {
    const passed = withoutReminder(turns(3, fight({ terrain: [water] })), 'water');
    expect(now(passed)).toBe('Besk');
    const f = withNumber(passed, 'p:Besk', 15);
    expect(names(f)).toEqual(['Mira', 'Besk', 'Mill Sprite 1', 'Mill Sprite 2']);
    // Besk, the sprites, the end of the round: it was there already.
    expect(turns(3, f)).toMatchObject({ round: 2, turn: 0, reminders: [] });
    // The next round has it again.
    expect(turns(7, f)).toMatchObject({ round: 3, turn: 0, reminders: ['water'] });
  });

  it('isn’t forgotten when the number is put right a second time', () => {
    const passed = withoutReminder(turns(3, fight({ terrain: [water] })), 'water');
    const there = withNumber(withNumber(passed, 'p:Besk', 15), 'p:Besk', 7);
    expect(there.reminders).toEqual([]);
    expect(there.early).toBeUndefined();
  });

  it('comes again after "Back" over the turn that brought it, though the order changed since', () => {
    const f = withNumber(turns(3, fight({ terrain: [water] })), 'p:Besk', 15);
    expect(f.early).toEqual({ round: 1, ids: ['water'] });
    const back = previousTurn(f);
    expect(back).toMatchObject({ round: 1, reminders: [] });
    expect(back.early).toBeUndefined();
    expect(names(back)).toEqual(['Mira', 'Besk', 'Mill Sprite 1', 'Mill Sprite 2']);
    // Now the end of the round brings it.
    expect(nextTurn(back)).toMatchObject({ round: 2, turn: 0, reminders: ['water'] });
  });

  it('is still over for the round after "Back" over a later turn', () => {
    const passed = withoutReminder(turns(3, fight({ terrain: [water] })), 'water');
    const later = nextTurn(withNumber(passed, 'p:Besk', 15));
    expect(previousTurn(later).early).toEqual({ round: 1, ids: ['water'] });
  });

  it('stays as it is when others join or move', () => {
    const passed = withoutReminder(turns(3, fight({ terrain: [water] })), 'water');
    const f = joined(withNumber(passed, 'p:Mira', 2), [player('Tolan', 20), player('Pip', 1)]);
    expect(f.reminders).toEqual([]);
    expect(f.early).toBeUndefined();
  });
});

describe('someone who joins a running fight', () => {
  it('gets the place of their number; the turn, the round and "Back" stay', () => {
    const f = joined(turns(1, fight()), [player('Tolan', 15), player('Pip')]);
    expect(names(f)).toEqual(['Mira', 'Tolan', 'Mill Sprite 1', 'Mill Sprite 2', 'Besk', 'Pip']);
    expect(now(f)).toBe('Mill Sprite 1');
    expect(now(previousTurn(f))).toBe('Mira');
    expect(names(previousTurn(f))).toContain('Tolan');
  });

  it('isn’t there twice', () => {
    const f = joined(fight(), [player('Mira', 3), player('Pip', 4), player('Pip', 5)]);
    expect(names(f)).toEqual(['Mira', 'Mill Sprite 1', 'Mill Sprite 2', 'Besk', 'Pip']);
    expect(f.order.find((c) => c.name === 'Mira')?.initiative).toBe(18);
  });

  it('is numbered on from its kind, also after one that stood alone', () => {
    const more = joined(fight(), [some(sprite, 2, 12)]);
    expect(names(more).slice(1, 5)).toEqual(['Mill Sprite 1', 'Mill Sprite 2', 'Mill Sprite 3', 'Mill Sprite 4']);
    const alone = fight({ monsters: [{ monsterId: grist.id, count: 1 }] }, { ...NUMBERS, 'Mother Grist': 5 });
    const second = joined(alone, [some(grist, 1, 5)]);
    expect(second.order.filter((c) => c.kind === 'monster').map(({ key, name, hp }) => [key, name, hp])).toEqual([
      ['m:own:grist:1', 'Mother Grist', 220],
      ['m:own:grist:2', 'Mother Grist 2', 220],
    ]);
  });

  it('has no number in its name when it is the only one of its kind', () => {
    expect(names(joined(fight(), [some(grist, 1, 5)]))).toContain('Mother Grist');
  });

  it('counts two rows of a kind on, each with its own number', () => {
    const f = joined(fight(), [some(grist, 1, 5), { ...some(grist, 1, 25), id: 'other' }]);
    expect(names(f)[0]).toBe('Mother Grist 2');
    expect(names(f)).toContain('Mother Grist');
  });

  it('brings hit points of its own when they are rolled', () => {
    const rolls = [1, 1, 6, 6];
    const newcomers = [some({ ...sprite, hpDice: '2d6+15' }, 2, 12)];
    const f = joined(fight(), newcomers, true, () => rolls.shift() ?? 0);
    expect(f.order.filter((c) => c.kind === 'monster').map(({ hp, maxHp }) => [hp, maxHp])).toEqual([
      [22, 22],
      [22, 22],
      [17, 17],
      [27, 27],
    ]);
  });

  it('comes with the number typed over its dice, also when they are rolled', () => {
    const f = joined(fight(), [some({ ...grist, hp: 300, hpDice: '21d10+84' }, 1, 12)], true, () => 1);
    expect(f.order.find((c) => c.name === 'Mother Grist')).toMatchObject({ hp: 300, maxHp: 300 });
  });

  it('comes as an NPC under a name of its own, with the hit points of its block', () => {
    const f = joined(fight(), [{ id: 'n1', kind: 'npc', name: 'Old Hob', monster: sprite, initiative: 30 }]);
    expect(f.order[0]).toMatchObject({ key: 'n:n1', kind: 'npc', name: 'Old Hob', hp: 22, maxHp: 22 });
  });

  it('leaves the loot and what its kind still carries alone', () => {
    const treasure = [{ id: 't1', name: 'Bell', kind: 'magic' as const, count: 1, from: sprite.id }];
    const f = joined(fight({ treasure }), [some(sprite, 1, 12)]);
    expect(f.carried).toHaveLength(1);
    const dropped = withHarm(f, 'm:own:sprite:3', 99);
    expect(dropped.loot).toMatchObject([{ id: 't1', source: 'Mill Sprite 3' }]);
    expect(joined(dropped, [some(sprite, 1, 12)]).loot).toEqual(dropped.loot);
    expect(withFallen(joined(dropped, [some(sprite, 1, 12)]), 'm:own:sprite:4', true).loot).toEqual(dropped.loot);
  });
});

describe('the number monsters come in with', () => {
  const ten = () => 10;

  it('is their kind’s, which acts together', () => {
    expect(initiativeFor(fight(), sprite, false, ten)).toBe(12);
  });

  it('is rolled for a new kind, one on its own, and a kind whose numbers differ', () => {
    expect(initiativeFor(fight(), grist, false, ten)).toBe(12);
    expect(initiativeFor(fight(), sprite, true, () => 20)).toBe(22);
    expect(initiativeFor(withNumber(fight(), 'm:own:sprite:2', 4), sprite, false, () => 20)).toBe(22);
  });
});
