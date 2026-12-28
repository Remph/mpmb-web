// Encounters and the fight: who is in it, the order, turns and rounds, hit points and conditions with timers.
/* eslint-disable ts-patterns/no-magic-numbers -- initiative, rounds and hit points of test fights */
import { describe, expect, it } from 'vitest';
import {
  canStart,
  combatantsFor,
  isDown,
  combatantIn,
  encounterOf,
  fightOf,
  monsterCount,
  newEncounter,
  nextMonster,
  nextTurn,
  nextUp,
  partyFrom,
  previousTurn,
  rollD20,
  rollMonsters,
  rollsHp,
  roundsLeft,
  sortOrder,
  startFight,
  startHp,
  usesOf,
  withCondition,
  withCount,
  withFallen,
  withHarm,
  withNormalMax,
  withTemp,
  withInitiative,
  withoutCondition,
  withoutOffers,
  withLeft,
  goldFrom,
  withoutReminder,
  withOffer,
  withSent,
  withStartHp,
  withUsed,
  type Combatant,
  type Encounter,
  type Fight,
  type Treasure,
} from './encounter.ts';
import srdCreatures from './data/srd-creatures.json';
import type { Monster } from './monster.ts';
import { newTerrain } from './terrain.ts';
import { LEGENDARY } from './uses.ts';

const monster = (id: string, name: string, hp: number, dex: number): Monster => ({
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
  scores: [10, dex, 10, 10, 10, 10],
  saves: [null, null, null, null, null, null],
  defences: {},
  notes: [],
  groups: [],
});

const CAMPAIGN = { id: 'camp:1', start: 'all' } as const;

/** Invented monsters (never the group's own). */
const sprite = monster('own:sprite', 'Mill Sprite', 22, 14); // initiative +2
const grist = monster('own:grist', 'Mother Grist', 220, 16); // +3
const find = (id: string) => [sprite, grist].find((m) => m.id === id);

const encounter: Encounter = withCount(
  withCount(
    newEncounter('enc:1', 'Ambush at the old mill', new Date('2026-12-09T20:00:00Z'), CAMPAIGN),
    'own:sprite',
    3,
  ),
  'own:grist',
  1,
);

/** A die that rolls the numbers given, one after another. */
const dice = (...rolls: number[]) => {
  const queue = [...rolls];
  return () => queue.shift() ?? 1;
};

describe('an encounter', () => {
  it('starts a fight with a monster that still exists, or with an NPC who fights', () => {
    const gone = withCount({ ...encounter, monsters: [] }, 'own:deleted', 3);
    const npc = { id: 'pim', monsterId: 'own:sprite', name: 'Old Pim' };
    expect(canStart(encounter, find)).toBe(true);
    expect(monsterCount(gone, find)).toBe(0);
    expect(canStart(gone, find)).toBe(false);
    expect(canStart({ ...gone, npcs: [{ ...npc, role: 'escorted' }] }, find)).toBe(false);
    expect(canStart({ ...gone, npcs: [{ ...npc, role: 'fights' }] }, find)).toBe(true);
    expect(canStart({ ...gone, npcs: [{ ...npc, monsterId: 'own:deleted', role: 'fights' }] }, find)).toBe(false);
  });

  it('counts its monsters; a count of 0 takes a kind out', () => {
    expect(monsterCount(encounter, find)).toBe(4);
    expect(withCount(encounter, 'own:sprite', 1).monsters).toEqual([
      { monsterId: 'own:sprite', count: 1 },
      { monsterId: 'own:grist', count: 1 },
    ]);
    expect(withCount(encounter, 'own:sprite', 0).monsters).toEqual([{ monsterId: 'own:grist', count: 1 }]);
  });

  it('reads the party from one line', () => {
    expect(partyFrom(' Ana , Bo,,Ana, Cy ')).toEqual(['Ana', 'Bo', 'Cy']);
  });

  it('numbers the creatures of a kind and gives monsters their average hit points', () => {
    const all = combatantsFor(encounter, find, ['Ana', 'Bo']);
    expect(all.map((c) => c.name)).toEqual([
      'Ana',
      'Bo',
      'Mill Sprite 1',
      'Mill Sprite 2',
      'Mill Sprite 3',
      'Mother Grist',
    ]);
    expect(all.map((c) => c.hp)).toEqual([null, null, 22, 22, 22, 220]);
    expect(new Set(all.map((c) => c.key)).size).toBe(6);
  });

  it('leaves out a monster that is gone (an own one deleted since)', () => {
    expect(combatantsFor(withCount(encounter, 'own:gone', 2), find, []).length).toBe(4);
  });
});

describe('where a monster is used', () => {
  it('names the running fight and the encounters, also for an NPC with its block', () => {
    const road: Encounter = {
      ...newEncounter('enc:2', 'The road', new Date('2026-12-10T20:00:00Z'), CAMPAIGN),
      npcs: [{ id: 'pim', monsterId: 'own:sprite', name: 'Old Pim', role: 'escorted' }],
    };
    const all = [encounter, road];
    expect(usesOf('own:sprite', null, all)).toEqual({ fight: null, encounters: [encounter.name, 'The road'] });
    // On the road only Old Pim has a sprite's block, and he is escorted: beside the order.
    const onTheRoad = startFight('fight:1', road, combatantsFor(road, find, ['Ana']), find);
    expect(usesOf('own:sprite', onTheRoad, all).fight).toBe('The road');
    expect(usesOf('own:grist', onTheRoad, all)).toEqual({ fight: null, encounters: [encounter.name] });
    expect(usesOf('own:other', onTheRoad, all)).toEqual({ fight: null, encounters: [] });
  });
});

describe('initiative', () => {
  const all = combatantsFor(encounter, find, ['Ana']);

  it('rolls once per kind, plus the initiative bonus; players keep theirs', () => {
    const rolled = rollMonsters(all, find, false, dice(10, 5));
    expect(rolled.map((c) => c.initiative)).toEqual([null, 12, 12, 12, 8]);
  });

  it('rolls one each when asked', () => {
    const rolled = rollMonsters(all, find, true, dice(1, 2, 3, 4, 5, 6, 7));
    // Two shared rolls are made first and not used.
    expect(rolled.map((c) => c.initiative)).toEqual([null, 5, 6, 7, 9]);
  });

  it('a d20 is 1 to 20', () => {
    expect(rollD20(() => 0)).toBe(1);
    expect(rollD20(() => 0.9999)).toBe(20);
  });

  it('sorts highest first, players before monsters on a tie, numbers counted, not typed in last', () => {
    const typed = withInitiative(rollMonsters(all, find, false, dice(10, 9)), 'p:Ana', 12);
    expect(sortOrder(typed).map((c) => c.name)).toEqual([
      'Ana',
      'Mill Sprite 1',
      'Mill Sprite 2',
      'Mill Sprite 3',
      'Mother Grist',
    ]);
    const missing = withInitiative(typed, 'p:Ana', null);
    expect(sortOrder(missing).at(-1)?.name).toBe('Ana');
    const ten: Combatant[] = ['Goblin 10', 'Goblin 2'].map((name) => ({ ...all[1]!, key: name, name, initiative: 5 }));
    expect(sortOrder(ten).map((c) => c.name)).toEqual(['Goblin 2', 'Goblin 10']);
  });
});

describe('the hit points monsters start with', () => {
  const rolling: Monster = { ...sprite, hpDice: '4d6+8' };
  const known = (id: string) => (id === sprite.id ? rolling : find(id));
  const npc = { id: 'pim', monsterId: sprite.id, name: 'Old Pim', role: 'fights' as const };
  const all = combatantsFor({ ...encounter, npcs: [npc] }, known, ['Ana']);
  const hp = (list: readonly Combatant[]) => list.map((c) => [c.name, c.hp, c.maxHp]);

  it('are a roll each; players, NPCs and a block without dice keep theirs', () => {
    const rolled = withStartHp(all, known, true, dice(1, 1, 1, 1, 6, 6, 6, 6, 3, 3, 3, 3));
    expect(hp(rolled)).toEqual([
      ['Ana', null, null],
      ['Old Pim', 22, 22],
      ['Mill Sprite 1', 12, 12],
      ['Mill Sprite 2', 32, 32],
      ['Mill Sprite 3', 20, 20],
      ['Mother Grist', 220, 220],
    ]);
    // Switched off again: the average.
    expect(withStartHp(rolled, known, false)).toEqual(all);
  });

  it('are the number typed over the average of the dice, and a roll where the block has only dice', () => {
    const start = (hp: number | null) => startHp({ hp, hpDice: '7d10+21' }, true, () => 1);
    // 7d10+21 averages 59.
    expect([start(150), start(12), start(59), start(null)]).toEqual([150, 12, 28, 28]);
    expect(startHp({ hp: 150, hpDice: '7d10+21' }, false)).toBe(150);
  });

  it('can be rolled for every monster that comes with the app', () => {
    expect(srdCreatures.filter((one) => !rollsHp(one)).map((one) => one.name)).toEqual([]);
  });
});

describe('the fight', () => {
  /** Ana 15, Grist 13, Sprite 1 and 2 at 7, Bo 3. */
  const fight = (): Fight => {
    const small = withCount(encounter, 'own:sprite', 2);
    const rolled = rollMonsters(combatantsFor(small, find, ['Ana', 'Bo']), find, false, dice(5, 10));
    return startFight('fight:1', small, withInitiative(withInitiative(rolled, 'p:Ana', 15), 'p:Bo', 3));
  };

  it('starts in round 1 with the highest initiative', () => {
    const f = fight();
    expect(f.order.map((c) => c.name)).toEqual(['Ana', 'Mother Grist', 'Mill Sprite 1', 'Mill Sprite 2', 'Bo']);
    expect([f.round, f.turn]).toEqual([1, 0]);
    expect(nextUp(f)?.name).toBe('Mother Grist');
  });

  it('goes round the order, and a new round starts after the last', () => {
    const steps = Array.from({ length: 5 }).reduce<Fight>((f) => nextTurn(f), fight());
    expect([steps.round, steps.turn]).toEqual([2, 0]);
  });

  it('skips a monster at 0 hit points, and brings it back when healed', () => {
    const down = withHarm(fight(), 'm:own:sprite:1', 99);
    expect(isDown(down.order[2]!)).toBe(true);
    expect(down.order[2]!.hp).toBe(0);
    const third = nextTurn(nextTurn(down));
    expect(third.order[third.turn]!.name).toBe('Mill Sprite 2');
    const healed = withHarm(down, 'm:own:sprite:1', -5);
    expect(healed.order[2]!.hp).toBe(5);
    expect(withHarm(healed, 'm:own:sprite:1', -99).order[2]!.hp).toBe(22);
  });

  it('lets the game master say when a monster without hit points falls, with its drops, and stands up again', () => {
    const shade = { ...monster('own:shade', 'Shade', 0, 10), hp: null };
    const ring: Treasure = { id: 't1', name: 'Ring', kind: 'magic', count: 1, from: 'own:shade' };
    const encounter = {
      ...newEncounter('enc:1', 'Crypt', new Date(), CAMPAIGN),
      monsters: [{ monsterId: 'own:shade', count: 1 }],
      treasure: [ring],
    };
    const order = combatantsFor(encounter, () => shade, ['Ana']).map((c, i) => ({ ...c, initiative: 20 - i }));
    const start = startFight('fight:1', encounter, order);
    const key = 'm:own:shade:1';
    // Damage has nothing to come off.
    expect(isDown(combatantIn(withHarm(start, key, 99), key)!)).toBe(false);
    const down = withFallen(start, key, true);
    expect(isDown(combatantIn(down, key)!)).toBe(true);
    expect(down.carried).toEqual([]);
    expect(down.loot).toMatchObject([{ name: 'Ring', source: 'Shade' }]);
    // The turn skips it.
    expect(nextTurn(down)).toMatchObject({ round: 2, turn: 0 });
    const up = withFallen(down, key, false);
    expect(combatantIn(up, key)).toMatchObject({ hp: null, maxHp: null });
    expect(up.loot).toHaveLength(1);
    // Never a player, nor a monster that has hit points to count.
    expect(withFallen(start, 'p:Ana', true)).toEqual(start);
    expect(withFallen(fight(), 'm:own:sprite:1', true)).toEqual(fight());
  });

  describe('temporary hit points and another maximum', () => {
    const SPRITE = 'm:own:sprite:1'; // 22 hit points
    const points = (f: Fight) => {
      const { hp, maxHp, normalMax, temp } = combatantIn(f, SPRITE)!;
      return { hp, maxHp, normalMax, temp };
    };
    const start = fight();

    it('takes damage off the temporary ones first, and healing leaves them alone', () => {
      const shielded = withTemp(start, SPRITE, 8);
      expect(points(shielded)).toEqual({ hp: 22, maxHp: 22, temp: 8 });
      expect(points(withHarm(shielded, SPRITE, 5))).toEqual({ hp: 22, maxHp: 22, temp: 3 });
      const through = withHarm(shielded, SPRITE, 10);
      expect(points(through)).toEqual({ hp: 20, maxHp: 22 });
      expect(combatantIn(through, SPRITE)).not.toHaveProperty('temp');
      expect(points(withHarm(withHarm(shielded, SPRITE, 10), SPRITE, -99))).toEqual({ hp: 22, maxHp: 22 });
      expect(points(withHarm(shielded, SPRITE, -5))).toEqual({ hp: 22, maxHp: 22, temp: 8 });
    });

    it('replaces temporary ones by the new number, also a smaller one, and 0 takes them off', () => {
      const shielded = withTemp(withTemp(start, SPRITE, 8), SPRITE, 5);
      expect(points(shielded)).toEqual({ hp: 22, maxHp: 22, temp: 5 });
      expect(withTemp(shielded, SPRITE, 0)).toEqual(start);
    });

    it('raises the maximum with the hit points, until that ends', () => {
      const hurt = withHarm(start, SPRITE, 10);
      const raised = withHarm(hurt, SPRITE, -5, true);
      expect(points(raised)).toEqual({ hp: 17, maxHp: 27, normalMax: 22 });
      const twice = withHarm(raised, SPRITE, -5, true);
      expect(points(twice)).toEqual({ hp: 22, maxHp: 32, normalMax: 22 });
      const full = withHarm(raised, SPRITE, -99);
      expect(points(full)).toEqual({ hp: 27, maxHp: 27, normalMax: 22 });
      expect(withNormalMax(full, SPRITE)).toEqual(start);
      expect(points(withNormalMax(raised, SPRITE))).toEqual({ hp: 17, maxHp: 22 });
    });

    it('lowers the maximum with the damage, and healing stops there until it is restored', () => {
      const lowered = withHarm(start, SPRITE, 6, true);
      expect(points(lowered)).toEqual({ hp: 16, maxHp: 16, normalMax: 22 });
      expect(points(withHarm(lowered, SPRITE, -99))).toEqual({ hp: 16, maxHp: 16, normalMax: 22 });
      const normal = withNormalMax(lowered, SPRITE);
      expect(points(normal)).toEqual({ hp: 16, maxHp: 22 });
      expect(withHarm(normal, SPRITE, -99)).toEqual(start);
      // As much raised as lowered is the normal maximum again.
      expect(withHarm(lowered, SPRITE, -6, true)).toEqual(start);
    });

    it('slays one whose maximum goes to 0, and keeps the turn off it', () => {
      const slain = withHarm(start, SPRITE, 99, true);
      expect(points(slain)).toEqual({ hp: 0, maxHp: 0, normalMax: 22 });
      expect(isDown(combatantIn(slain, SPRITE)!)).toBe(true);
      expect(nextTurn(nextTurn(slain))).toMatchObject({ turn: 3 });
    });

    it('is nothing for a player or a monster without hit points', () => {
      expect(withTemp(start, 'p:Ana', 5)).toEqual(start);
      expect(withNormalMax(start, 'p:Ana')).toEqual(start);
    });
  });

  it('never changes a player', () => {
    expect(withHarm(fight(), 'p:Ana', 5).order[0]).toEqual(fight().order[0]);
  });

  it("on a player's turn, names the next monster to act", () => {
    const f = fight();
    expect(nextMonster(f)?.name).toBe('Mother Grist');
    const bo = { ...f, turn: 4 };
    expect(nextMonster(bo)?.name).toBe('Mother Grist');
  });

  it('runs a condition out at the end of its last round', () => {
    // Frightened for 2 rounds, put on in round 1: lasts to the end of round 2.
    const f = withCondition(fight(), 'p:Bo', 'frightened', 2);
    expect(roundsLeft(f.order[4]!.conditions[0]!, 1)).toBe(2);
    const round2 = Array.from({ length: 5 }).reduce<Fight>((x) => nextTurn(x), f);
    expect(round2.round).toBe(2);
    expect(round2.order[4]!.conditions.map((c) => c.key)).toEqual(['frightened']);
    const round3 = Array.from({ length: 5 }).reduce<Fight>((x) => nextTurn(x), round2);
    expect(round3.round).toBe(3);
    expect(round3.order[4]!.conditions).toEqual([]);
  });

  it('keeps a condition without a timer until it is taken off; the same one again replaces the timer', () => {
    const f = withCondition(withCondition(fight(), 'p:Ana', 'prone', 1), 'p:Ana', 'prone', null);
    expect(f.order[0]!.conditions).toEqual([{ key: 'prone', untilRound: null }]);
    expect(withoutCondition(f, 'p:Ana', 'prone').order[0]!.conditions).toEqual([]);
  });

  it('"Back" undoes a turn and brings back a condition that ran out with it, but not hit points', () => {
    const f = Array.from({ length: 4 }).reduce<Fight>(
      (x) => nextTurn(x),
      withCondition(fight(), 'p:Ana', 'poisoned', 1),
    );
    const next = withHarm(nextTurn(f), 'm:own:grist:1', 10);
    expect([next.round, next.turn, next.order[0]!.conditions.length]).toEqual([2, 0, 0]);
    const back = previousTurn(next);
    expect([back.round, back.turn, back.order[0]!.conditions.length]).toEqual([1, 4, 1]);
    expect(back.order[1]!.hp).toBe(210);
    expect(previousTurn(fight())).toEqual(fight());
  });

  it('"Back" keeps conditions put on or taken off after the turn moved on', () => {
    const f = withCondition(withCondition(fight(), 'p:Ana', 'prone', null), 'p:Bo', 'poisoned', 1);
    const round2 = Array.from({ length: 5 }).reduce<Fight>((x) => nextTurn(x), f);
    expect(round2.order[4]!.conditions).toEqual([]);
    // In round 2: Grist is stunned, Ana stands up, and Bo is poisoned again for longer.
    const changed = withCondition(
      withoutCondition(withCondition(round2, 'm:own:grist:1', 'stunned', 1), 'p:Ana', 'prone'),
      'p:Bo',
      'poisoned',
      3,
    );
    const back = previousTurn(changed);
    expect([back.round, back.turn]).toEqual([1, 4]);
    expect(back.order[1]!.conditions.map((c) => c.key)).toEqual(['stunned']);
    expect(back.order[0]!.conditions).toEqual([]);
    // Bo's new poison stays; the one that ran out doesn't come back beside it.
    expect(back.order[4]!.conditions).toEqual([{ key: 'poisoned', untilRound: 4 }]);
  });
});

describe('NPCs and treasure', () => {
  /** Mother Grist with two sprites; Harrow (a sprite's block) fights with the party, Pim is escorted. */
  const withParty: Encounter = {
    ...withCount(encounter, 'own:sprite', 2),
    npcs: [
      { id: 'harrow', monsterId: 'own:sprite', name: 'Sergeant Harrow', role: 'fights' },
      { id: 'pim', monsterId: 'own:sprite', name: 'Old Pim', role: 'escorted' },
    ],
    treasure: [
      { id: 't1', name: 'Potion of Healing', kind: 'magic', count: 1, from: 'own:sprite' },
      { id: 't2', name: 'Flour', kind: 'material', count: 3, from: 'own:grist' },
      { id: 't3', name: 'Gold', kind: 'coins', count: 7, from: null },
    ],
  };
  const fight = (): Fight => {
    const all = combatantsFor(withParty, find, ['Ana']);
    const rolled = rollMonsters(all, find, false, dice(5, 10, 18));
    return startFight('fight:2', withParty, withInitiative(rolled, 'p:Ana', 15), find);
  };

  it('puts an NPC that fights into the order with its own roll, and an escorted one beside it', () => {
    const f = fight();
    expect(f.order.map((c) => [c.name, c.initiative])).toEqual([
      ['Sergeant Harrow', 20],
      ['Ana', 15],
      ['Mother Grist', 13],
      ['Mill Sprite 1', 7],
      ['Mill Sprite 2', 7],
    ]);
    expect(f.escorted.map((c) => [c.name, c.hp])).toEqual([['Old Pim', 22]]);
  });

  it('takes the pictures of NPCs and treasure into the fight', () => {
    const photo = 'data:image/webp;base64,UklGRg==';
    const drawn: Encounter = {
      ...withParty,
      npcs: withParty.npcs.map((npc) => ({ ...npc, picture: photo })),
      treasure: withParty.treasure.map((t) => ({ ...t, picture: 'icon:bell' })),
    };
    const begun = startFight('fight:3', drawn, combatantsFor(drawn, find, ['Ana']), find);
    expect(begun.order.filter((c) => c.picture).map((c) => c.name)).toEqual(['Sergeant Harrow']);
    expect(begun.escorted.map((c) => c.picture)).toEqual([photo]);
    expect(begun.loot.map((row) => row.picture)).toEqual(['icon:bell']);
    const down = withHarm(begun, 'm:own:sprite:1', 99);
    expect(down.loot.at(-1)).toMatchObject({ name: 'Potion of Healing', picture: 'icon:bell' });
  });

  it('has the coins found afterwards in the loot pile from the start; the rest is carried', () => {
    const f = fight();
    expect(f.loot).toEqual([{ id: 't3', name: 'Gold', kind: 'coins', count: 7, source: '', sent: false }]);
    expect(f.carried.map((t) => t.id)).toEqual(['t1', 't2']);
  });

  it('counts treasure as found afterwards when its monster kind was taken out of the encounter', () => {
    const gone = {
      ...withParty,
      treasure: [{ id: 't4', name: 'Rope', kind: 'material' as const, count: 1, from: 'srd:wolf' }],
    };
    const f = startFight('fight:3', gone, combatantsFor(gone, find, ['Ana']), find);
    expect(f.carried).toEqual([]);
    expect(f.loot.map((row) => row.name)).toEqual(['Rope']);
  });

  it('drops what a kind carries when the first of them falls, named after it, once', () => {
    const hurt = withHarm(fight(), 'm:own:sprite:2', 5);
    expect(hurt.loot.length).toBe(1);
    const down = withHarm(hurt, 'm:own:sprite:2', 99);
    expect(down.loot.at(-1)).toMatchObject({ name: 'Potion of Healing', source: 'Mill Sprite 2' });
    const both = withHarm(down, 'm:own:sprite:1', 99);
    expect(both.loot.length).toBe(2);
    expect(both.carried.map((t) => t.id)).toEqual(['t2']);
  });

  it('never drops loot for a fallen NPC, and hurts an escorted one too', () => {
    const f = withHarm(withHarm(fight(), 'n:harrow', 99), 'n:pim', 5);
    expect(f.loot.length).toBe(1);
    expect(isDown(combatantIn(f, 'n:harrow')!)).toBe(true);
    expect(combatantIn(f, 'n:pim')?.hp).toBe(17);
  });

  it('counts treasure as found afterwards when its monster has no block any more (an own monster deleted)', () => {
    const gone = {
      ...withParty,
      monsters: [...withParty.monsters, { monsterId: 'own:deleted', count: 1 }],
      treasure: [{ id: 't5', name: 'Lantern', kind: 'material' as const, count: 1, from: 'own:deleted' }],
    };
    const f = startFight('fight:4', gone, combatantsFor(gone, find, ['Ana']), find);
    expect(f.carried).toEqual([]);
    expect(f.loot.map((row) => [row.name, row.source])).toEqual([['Lantern', '']]);
  });

  it("runs an escorted NPC's conditions out with the rounds, and Back puts them on again", () => {
    let f = withCondition(fight(), 'n:pim', 'frightened', 1);
    // Round 1 has five turns: four "Next turn" steps stay in it, the fifth starts round 2.
    for (let i = 0; i < 4; i += 1) f = nextTurn(f);
    expect(combatantIn(f, 'n:pim')?.conditions.map((x) => x.key)).toEqual(['frightened']);
    const round2 = nextTurn(f);
    expect(round2.round).toBe(2);
    expect(combatantIn(round2, 'n:pim')?.conditions).toEqual([]);
    expect(combatantIn(previousTurn(round2), 'n:pim')?.conditions.map((x) => x.key)).toEqual(['frightened']);
  });

  it('marks a loot row as sent', () => {
    const { loot } = fight();
    expect(withSent(['t3'])(loot)[0]?.sent).toBe(true);
    expect(withSent(['t3'], 'Ashfall')(loot)[0]).toMatchObject({ sent: true, lager: 'Ashfall' });
    // Handed out, then taken back: as if it never was.
    const handed = withOffer('t3', 7)(loot);
    expect(handed[0]?.offer).toBe(7);
    expect(withoutOffers(['t3'])(handed)).toEqual(loot);
  });

  it('leaves the loot nobody has at the encounter, each row with its fight', () => {
    const f = withHarm(withHarm(fight(), 'm:srd:goblin-warrior:1', 99), 'm:srd:goblin-warrior:2', 99);
    const open = (row: { id: string }) => row.id === 't3';
    const { left } = withLeft(withParty, f, open);
    expect(left).toEqual([{ ...f.loot.find((row) => row.id === 't3'), fight: f.id }]);
    // Fought again: the same treasure doesn't lie there twice, also when it found its owner this time.
    const other = { ...left[0]!, id: 'older' };
    const again = { ...f, id: 'fight:again' };
    expect(withLeft({ ...withParty, left: [other, ...left] }, again, open).left).toEqual([
      other,
      { ...left[0], fight: 'fight:again' },
    ]);
    expect(withLeft({ ...withParty, left: [other, ...left] }, again, () => false).left).toEqual([other]);
  });

  it('keeps its campaign; one kept without it takes the one it is given', () => {
    const f = startFight('fight:1', { ...withParty, campaignId: 'camp:2' }, [], find);
    expect(f.campaignId).toBe('camp:2');
    expect(fightOf(f, 'camp:1').campaignId).toBe('camp:2');
    const { campaignId: _c, ...old } = f;
    expect(fightOf(old as Fight, 'camp:1').campaignId).toBe('camp:1');
  });

  it('reads encounters and fights kept before NPCs and loot existed', () => {
    const { npcs: _n, treasure: _t, ...old } = withParty;
    expect(encounterOf(old as Encounter)).toMatchObject({ npcs: [], treasure: [] });
    const { left: _left, ...before } = withParty;
    expect(encounterOf(before as Encounter)).toEqual(withParty);
    const { escorted: _e, carried: _c, loot: _l, ...oldFight } = fight();
    expect(fightOf(oldFight as Fight, 'camp:1')).toMatchObject({ escorted: [], carried: [], loot: [] });
  });
});

describe('limited uses', () => {
  const GRIST = 'm:own:grist:1';
  const HOWL = 'actions:howl';
  /** Ana 15, Grist 13, Sprite 1 and 2 at 7; Pim is escorted. */
  const fight = (): Fight => {
    const small: Encounter = {
      ...withCount(encounter, 'own:sprite', 2),
      npcs: [{ id: 'pim', monsterId: 'own:sprite', name: 'Old Pim', role: 'escorted' }],
    };
    const rolled = rollMonsters(combatantsFor(small, find, ['Ana']), find, false, dice(5, 10));
    return startFight('fight:1', small, withInitiative(rolled, 'p:Ana', 15), find);
  };
  const turns = (count: number, from: Fight): Fight =>
    Array.from({ length: count }).reduce<Fight>((f) => nextTurn(f), from);
  const used = (f: Fight, key: string) => combatantIn(f, key)?.used;

  it('belong to one creature, not to its kind; an escorted NPC has its own too', () => {
    const f = withUsed(withUsed(fight(), 'm:own:sprite:1', HOWL, 1), 'n:pim', HOWL, 2);
    expect(used(f, 'm:own:sprite:1')).toEqual({ [HOWL]: 1 });
    expect(used(f, 'm:own:sprite:2')).toEqual({});
    expect(used(f, 'n:pim')).toEqual({ [HOWL]: 2 });
  });

  it('give the legendary actions back when the creature’s turn starts, and nothing else', () => {
    const f = withUsed(withUsed(fight(), GRIST, LEGENDARY, 2), GRIST, HOWL, 1);
    expect(used(turns(1, f), GRIST)).toEqual({ [HOWL]: 1 });
    // On the others' turns they stay used.
    const spent = withUsed(turns(1, f), GRIST, LEGENDARY, 1);
    expect(used(turns(3, spent), GRIST)).toEqual({ [HOWL]: 1, [LEGENDARY]: 1 });
    expect(used(turns(4, spent), GRIST)).toEqual({ [HOWL]: 1 });
  });

  it('give an escorted NPC, who has no turn, the legendary actions back with the round', () => {
    const f = withUsed(fight(), 'n:pim', LEGENDARY, 1);
    expect(used(turns(3, f), 'n:pim')).toEqual({ [LEGENDARY]: 1 });
    expect(used(turns(4, f), 'n:pim')).toEqual({});
    expect(used(previousTurn(turns(4, f)), 'n:pim')).toEqual({ [LEGENDARY]: 1 });
  });

  it('"Back" takes only the refill back: what was tapped since stays', () => {
    const f = nextTurn(withUsed(fight(), GRIST, LEGENDARY, 2));
    expect(used(previousTurn(f), GRIST)).toEqual({ [LEGENDARY]: 2 });
    const tapped = withUsed(withUsed(f, GRIST, LEGENDARY, 1), GRIST, HOWL, 1);
    expect(used(previousTurn(tapped), GRIST)).toEqual({ [LEGENDARY]: 3, [HOWL]: 1 });
  });

  it('are none in a fight kept before they existed, and "Back" works in it', () => {
    const now = nextTurn(fight());
    const without = ({ used: _u, phases: _p, ...c }: Combatant) => c;
    const { terrain: _t, reminders: _r, ...rest } = now;
    const old = {
      ...rest,
      order: now.order.map(without),
      escorted: now.escorted.map(without),
      history: now.history.map(({ refilled: _f, came: _c, ...step }) => step),
    } as unknown as Fight;
    expect(fightOf(old, 'camp:1')).toEqual(now);
    expect(previousTurn(fightOf(old, 'camp:1'))).toEqual(fight());
  });
});

describe('terrain in the fight', () => {
  const water = { ...newTerrain('water', 'Rising water'), at: 13 };
  const stones = { ...newTerrain('stones', 'Falling stones'), at: 1, when: 'from' as const, round: 2 };
  const wind = { ...newTerrain('wind', 'Wind'), at: 30, when: 'once' as const };
  /** Wind 30, Ana 15, Grist 13, water 13, Sprite 1 and 2 at 7, stones 1. */
  const fight = (): Fight => {
    const small: Encounter = { ...withCount(encounter, 'own:sprite', 2), terrain: [water, stones, wind] };
    const rolled = rollMonsters(combatantsFor(small, find, ['Ana']), find, false, dice(5, 10));
    return startFight('fight:1', small, withInitiative(rolled, 'p:Ana', 15), find);
  };
  const turns = (count: number, from: Fight): Fight =>
    Array.from({ length: count }).reduce<Fight>((f) => nextTurn(f), from);

  it('is up from the start when its count is above everyone', () => {
    expect(fight().reminders).toEqual(['wind']);
    expect(encounterOf({ ...encounter, terrain: undefined } as unknown as Encounter).terrain).toEqual([]);
  });

  it('comes up after everyone with its count and takes no turn', () => {
    const f = withoutReminder(fight(), 'wind');
    expect(turns(1, f).reminders).toEqual([]);
    expect(turns(2, f)).toMatchObject({ turn: 2, round: 1, reminders: ['water'] });
    expect(turns(4, f)).toMatchObject({ turn: 0, round: 2 });
  });

  it('stays until it is done, beside the next one, and never twice', () => {
    const f = turns(8, withoutReminder(fight(), 'wind'));
    // The end of round 1 is before the stones' first round; the end of round 2 brings them.
    expect(f).toMatchObject({ turn: 0, round: 3, reminders: ['water', 'stones'] });
    expect(turns(2, f).reminders).toEqual(['water', 'stones']);
    expect(withoutReminder(f, 'water').reminders).toEqual(['stones']);
  });

  it('"Back" takes down what the turn brought up; it comes again with the turn, also what happens once', () => {
    const once: Fight = { ...fight(), terrain: [{ ...water, when: 'once' }], reminders: [] };
    const up = turns(2, once);
    expect(previousTurn(up).reminders).toEqual([]);
    expect(nextTurn(previousTurn(withoutReminder(up, 'water'))).reminders).toEqual(['water']);
    expect(turns(4, withoutReminder(up, 'water')).reminders).toEqual([]);
  });

  it('"Back" leaves one that was up before its count came again, and one that is done', () => {
    const f = turns(6, withoutReminder(fight(), 'wind'));
    expect(f).toMatchObject({ round: 2, turn: 2, reminders: ['water'] });
    expect(previousTurn(f).reminders).toEqual(['water']);
    const done = withoutReminder(turns(3, withoutReminder(fight(), 'wind')), 'water');
    expect(previousTurn(done).reminders).toEqual([]);
  });
});

describe('gold as people type it', () => {
  it('is the amount, with what they put around and into it', () => {
    const typed = ['250', ' 250 gp', '1,250', '1.250 GM', '1 250 Goldstücke', "1'250'000 gold", '250 gold pieces'];
    expect(typed.map(goldFrom)).toEqual([250, 250, 1250, 1250, 1250, 1_250_000, 250]);
  });

  it('is none when it is something else, or could be read two ways', () => {
    const typed = ['', '0', 'a purse', '3 rubies', '2.5', '12,50', '1,2500', '-4', 'Gold', '3 gold rings'];
    expect(typed.flatMap((text) => goldFrom(text) ?? [])).toEqual([]);
  });
});
