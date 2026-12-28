// Phases of a boss in a fight: which stat block a creature has, what starting one does to its name, hit points and
// loot, taking one back, and what is marked as new or changed.
/* eslint-disable ts-patterns/no-magic-numbers -- rounds and hit points of test fights */
import { describe, expect, it } from 'vitest';
import {
  combatantIn,
  combatantsFor,
  fightOf,
  newEncounter,
  nextTurn,
  startFight,
  withCount,
  withFallen,
  withHarm,
  withNormalMax,
  withTemp,
  withOffer,
  withSent,
  withUsed,
  type Combatant,
  type Encounter,
  type Fight,
} from './encounter.ts';
import type { Monster, MonsterData, Phase } from './monster.ts';
import { iconPicture } from './pictures.ts';
import { blockAt, blockOf, blocksIn, changeOf, phaseAt, withoutPhase, withPhase } from './phases.ts';

/** Invented monsters (never the group's own). */
const block = (name: string, hp: number | null): MonsterData => ({
  name,
  kind: 'Large Undead',
  cr: '6',
  ac: 15,
  hp,
  hpDice: '',
  speed: '9 m',
  initiative: 1,
  scores: [19, 12, 17, 10, 14, 15],
  saves: [null, null, null, null, null, null],
  defences: { resist: 'cold' },
  notes: [],
  groups: [
    {
      kind: 'actions',
      entries: [
        { name: 'Anchor Chain', text: '+7 to hit. Hit: 13 (2d8+4) bludgeoning damage.' },
        { name: 'Undertow (Recharge 5–6)', text: 'DC 15 Strength save.' },
      ],
    },
  ],
});
const phase = (id: string, change: Partial<Phase> = {}): Phase => ({
  id,
  name: `The ${id}`,
  hp: 'stay',
  block: { ...block('Bellkeeper', 136), ac: 13 },
  ...change,
});
const cracks = phase('cracks');
const drowns = phase('drowns', { block: { ...block('Bellkeeper', 60), ac: 10 } });
const keeper: Monster = { ...block('Bellkeeper', 136), id: 'own:keeper', source: 'own', phases: [cracks, drowns] };
const crab: Monster = { ...block('Giant Crab', 13), id: 'own:crab', source: 'own' };
const find = (id: string) => [keeper, crab].find((m) => m.id === id);

const KEEPER = 'm:own:keeper:1';
const encounter = (count = 1): Encounter => ({
  ...withCount(
    withCount(
      newEncounter('enc:1', 'Chapel', new Date('2026-12-09'), { id: 'camp:1', start: 'all' }),
      keeper.id,
      count,
    ),
    crab.id,
    1,
  ),
  npcs: [{ id: 'odo', monsterId: keeper.id, name: 'Bellkeeper Odo', role: 'escorted' }],
  treasure: [{ id: 'bell', name: 'Cracked Bell', kind: 'magic', count: 1, from: keeper.id }],
});
const fight = (count = 1): Fight => {
  const e = encounter(count);
  return startFight('fight:1', e, combatantsFor(e, find, ['Ana']), find);
};
const boss = (f: Fight, key = KEEPER): Combatant => combatantIn(f, key)!;
const hp = (f: Fight) => [boss(f).hp, boss(f).maxHp];
const start = (f: Fight, next: Phase = cracks, key = KEEPER) => withPhase(f, key, keeper, next);
const back = (f: Fight, key = KEEPER) => withoutPhase(f, key, keeper);

describe('the stat block of a creature', () => {
  it('is the first one until a phase starts, then that phase’s, each creature its own', () => {
    const f = start(fight(2));
    expect(blockOf(keeper, boss(fight()))).toBe(keeper);
    expect(phaseAt(keeper, boss(f))).toBe(0);
    expect(blockOf(keeper, boss(f))).toMatchObject({ id: keeper.id, source: 'own', ac: 13 });
    expect(blockOf(keeper, boss(f, 'm:own:keeper:2')).ac).toBe(15);
    expect(blockOf(keeper, boss(start(f, drowns))).ac).toBe(10);
  });

  it('is an escorted NPC’s as well', () => {
    const f = start(fight(), cracks, 'n:odo');
    expect(phaseAt(keeper, boss(f, 'n:odo'))).toBe(0);
    expect(boss(f, 'n:odo').name).toBe('Bellkeeper Odo');
  });

  it('is the one before when the phase was deleted during the fight', () => {
    const f = start(start(fight()), drowns);
    expect(phaseAt({ phases: [cracks] }, boss(f))).toBe(0);
    expect(phaseAt({ phases: [] }, boss(f))).toBe(-1);
    expect(phaseAt({}, boss(f))).toBe(-1);
  });

  it('keeps the monster’s name when the phase’s block has none', () => {
    const nameless = { ...keeper, phases: [phase('x', { block: block('', 10) })] };
    expect(blockAt(nameless, 0).name).toBe('Bellkeeper');
  });
});

describe('starting a phase', () => {
  const hurt = withHarm(fight(), KEEPER, 75); // 61 of 136

  it('leaves the hit points, fills them up, or takes the number', () => {
    expect(hp(start(hurt))).toEqual([61, 136]);
    expect(hp(start(hurt, phase('a', { hp: 'full', block: block('Bellkeeper', 90) })))).toEqual([90, 90]);
    expect(hp(start(hurt, phase('a', { hp: 80 })))).toEqual([80, 136]);
    expect(hp(start(hurt, phase('a', { hp: 200 })))).toEqual([200, 200]);
    expect(hp(start(hurt, phase('a', { hp: 'full', block: block('Bellkeeper', null) })))).toEqual([null, null]);
  });

  it('keeps what was used, and says since which round', () => {
    const used = withUsed({ ...hurt, round: 3 }, KEEPER, 'actions:undertow', 1);
    const c = boss(start(used));
    expect(c.used).toEqual({ 'actions:undertow': 1 });
    const before = { name: 'Bellkeeper', hp: 61, maxHp: 136 };
    expect(c.phases).toEqual([{ id: 'cracks', round: 3, before, hp: 61, max: 136 }]);
  });

  it('takes the name of the phase’s block, with the creature’s number', () => {
    const wraith = phase('cracks', { block: block('Bell Wraith', 50) });
    const f = start(fight(2), wraith, 'm:own:keeper:2');
    expect(boss(f, 'm:own:keeper:2').name).toBe('Bell Wraith 2');
    expect(boss(f).name).toBe('Bellkeeper 1');
    expect(boss(back(f, 'm:own:keeper:2'), 'm:own:keeper:2').name).toBe('Bellkeeper 2');
  });

  it('has the monster’s name again in a later phase without one of its own', () => {
    const wraith = phase('cracks', { block: block('Bell Wraith', 50) });
    const last = phase('drowns', { block: block('', 50) });
    const boss2 = 'm:own:keeper:2';
    const monster = { ...keeper, phases: [wraith, last] };
    const f = withPhase(withPhase(fight(2), boss2, monster, wraith), boss2, monster, last);
    expect(boss(f, boss2).name).toBe('Bellkeeper 2');
    expect(boss(withoutPhase(f, boss2, monster), boss2).name).toBe('Bell Wraith 2');
  });

  it('gives a slain one that rises its turns and what it dropped back', () => {
    const slain = withHarm(fight(), KEEPER, 200);
    expect(slain.loot.map((row) => row.id)).toEqual(['bell']);
    const risen = start(slain, phase('a', { hp: 'full' }));
    expect(risen.loot).toEqual([]);
    expect(risen.carried).toEqual(fight().carried);
    expect(withHarm(risen, KEEPER, 200).loot.map((row) => row.id)).toEqual(['bell']);
    // Still slain: nothing to pick up.
    expect(start(slain).loot).toHaveLength(1);
  });

  it('leaves dropped loot alone that went on, or that another of its kind may have dropped', () => {
    const risen = phase('a', { hp: 'full' });
    const slain = withHarm(fight(), KEEPER, 200);
    expect(start({ ...slain, loot: withOffer('bell', 7)(slain.loot) }, risen).loot).toHaveLength(1);
    const both = withHarm(withHarm(fight(2), KEEPER, 200), 'm:own:keeper:2', 200);
    expect(start(both, risen).loot).toHaveLength(1);
    // A slain NPC with the same stat block dropped nothing.
    const npc: Combatant = { ...boss(slain), key: 'n:ida', kind: 'npc', name: 'Ida' };
    expect(start({ ...slain, order: [...slain.order, npc] }, risen).loot).toEqual([]);
  });

  it('gives what it dropped back with its picture', () => {
    const picture = iconPicture('bell');
    const pile = fight();
    const carried = pile.carried.map((treasure) => ({ ...treasure, picture }));
    const slain = withHarm({ ...pile, carried }, KEEPER, 200);
    expect(start(slain, phase('a', { hp: 'full' })).carried).toEqual(carried);
  });

  it('leaves loot in the pile that is on its way to the Lager or a player, so it can’t drop and be sent again', () => {
    const slain = withHarm(fight(), KEEPER, 200);
    const risen = withPhase(slain, KEEPER, keeper, phase('a', { hp: 'full' }), ['bell']);
    const answered = { ...risen, loot: withSent(['bell'])(risen.loot) };
    expect(withHarm(answered, KEEPER, 200).loot).toMatchObject([{ id: 'bell', sent: true }]);
  });

  it('works for one without a hit point number', () => {
    const plain: Monster = { ...keeper, hp: null };
    const f = startFight(
      'f',
      encounter(),
      combatantsFor(encounter(), () => plain, []),
      () => plain,
    );
    const fallen = withFallen(f, KEEPER, true);
    expect(
      boss(withPhase(fallen, KEEPER, plain, phase('a', { hp: 40, block: block('Bellkeeper', null) }))),
    ).toMatchObject({
      hp: 40,
      maxHp: 40,
    });
  });
});

describe('back to the phase before', () => {
  const hurt = withHarm(fight(), KEEPER, 75);

  it('undoes the start: block, hit points and name as before', () => {
    expect(back(start(hurt))).toEqual(hurt);
    expect(back(start(hurt, phase('cracks', { hp: 'full' })))).toEqual(hurt);
    expect(back(start(start(hurt), drowns))).toEqual(start(hurt));
    expect(back(hurt)).toBe(hurt);
  });

  it('counts the damage since', () => {
    const f = withHarm(start(hurt, phase('cracks', { hp: 'full' })), KEEPER, 20);
    expect(hp(back(f))).toEqual([41, 136]);
    expect(hp(back(withHarm(start(hurt), KEEPER, 20)))).toEqual([41, 136]);
    expect(hp(back(withHarm(start(hurt), KEEPER, -200)))).toEqual([136, 136]);
  });

  it('gives back the maximum of before, with what changed it since', () => {
    const points = (f: Fight) => [...hp(f), boss(f).normalMax, boss(f).temp];
    const raised = withTemp(withHarm(hurt, KEEPER, -10, true), KEEPER, 7);
    expect(points(raised)).toEqual([71, 146, 136, 7]);
    // A phase that keeps the hit points keeps the raise; one with its own has none, but the temporary ones stay.
    const same = start(raised, drowns);
    expect(points(same)).toEqual([71, 146, 136, 7]);
    const own = start(raised, phase('cracks', { hp: 80 }));
    expect(points(own)).toEqual([80, 136, undefined, 7]);
    expect(back(same)).toEqual(raised);
    expect(back(own)).toEqual(raised);

    expect(points(back(withNormalMax(same, KEEPER)))).toEqual([71, 136, undefined, 7]);
    expect(points(back(withHarm(own, KEEPER, 20, true)))).toEqual([58, 126, 136, undefined]);
  });

  it('knows the maximum of a phase kept before one could be changed', () => {
    const f = start(start(hurt), phase('third', { hp: 'full' }));
    const c = boss(f);
    const older = c.phases.map(({ max: _max, ...rest }) => rest) as Combatant['phases'];
    const stored = { ...f, order: f.order.map((one) => (one.key === KEEPER ? { ...c, phases: older } : one)) };
    expect(boss(fightOf(stored, 'camp:1')).phases).toEqual(c.phases);
  });

  it('lets one without a hit point number lie again too, whatever it was healed in the phase', () => {
    const f = fight();
    const order = f.order.map((c) => (c.key === KEEPER ? { ...c, hp: null, maxHp: null } : c));
    const fallen = withFallen({ ...f, order }, KEEPER, true);
    const risen = start(fallen, phase('cracks', { hp: 40, block: block('Bellkeeper', 90) }));
    expect(hp(back(withHarm(risen, KEEPER, -30)))).toEqual([0, null]);
    expect(hp(back(withHarm(risen, KEEPER, -30, true)))).toEqual([0, null]);
  });

  it('lets one that rose too early lie again, with what it dropped', () => {
    const slain = withHarm(fight(), KEEPER, 200);
    expect(back(start(slain, phase('cracks', { hp: 'full' })))).toEqual(slain);
  });

  it('skips a phase that was deleted since', () => {
    const f = start(start(hurt), phase('gone', { hp: 'full' }));
    expect(boss(withoutPhase(f, KEEPER, keeper))).toEqual(boss(hurt));
  });

  it('is not what "Back" in the order does, and an older fight has none', () => {
    const f = start(nextTurn(hurt));
    expect(boss(f).phases).toHaveLength(1);
    const old = { ...f, order: f.order.map(({ phases: _p, ...c }) => c) } as unknown as Fight;
    expect(boss(fightOf(old, '')).phases).toEqual([]);
  });
});

it('the blocks beside each other: one for each kind and phase, with how many stand', () => {
  const order = (f: Fight) => blocksIn(f, find);
  expect(order(fight(2))).toEqual([
    { monsterId: 'own:keeper', phase: -1, standing: 2 },
    { monsterId: 'own:crab', phase: -1, standing: 1 },
  ]);
  const f = withHarm(start(fight(2)), 'm:own:crab:1', 99);
  expect(order(f)).toEqual([
    { monsterId: 'own:keeper', phase: 0, standing: 1 },
    { monsterId: 'own:keeper', phase: -1, standing: 1 },
    { monsterId: 'own:crab', phase: -1, standing: 0 },
  ]);
  expect(blocksIn(f, () => undefined)).toEqual([]);
});

it('marks an ability the block before didn’t have, or had with another text or bracket', () => {
  const [actions] = keeper.groups;
  const entry = (name: string, text: string) => changeOf(keeper, actions!, { name, text });
  expect(entry('Anchor Chain', '+7 to hit. Hit: 13 (2d8+4) bludgeoning damage.')).toBeNull();
  expect(entry('Anchor Chain', '+7 to hit. Hit: 17 (2d12+4) bludgeoning damage.')).toBe('changed');
  expect(entry('Undertow (Recharge 4–6)', 'DC 15 Strength save.')).toBe('changed');
  expect(entry('Shards of Bronze', 'DC 15 Dexterity save.')).toBe('new');
  expect(changeOf(keeper, { ...actions!, kind: 'bonus' }, actions!.entries[0]!)).toBe('new');
});
