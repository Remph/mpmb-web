// Changing a fight's order once it runs: someone joins late, or a number was wrong. The turn stays with whoever has it,
// and everything that remembers a place in the order (the steps "Back" undoes, the terrain) follows along. No screen
// code here, so every rule has a test (joining.test.ts).
import {
  actsBefore,
  monsterCombatant,
  npcCombatant,
  playerCombatant,
  rollD20,
  startHp,
  type Combatant,
  type Fight,
} from './encounter.ts';
import { initiativeOf, type Monster } from './monster.ts';
import { linesPassed } from './terrain.ts';

/** Who is about to join: a player, an NPC, or some monsters of a kind that share a number. */
export type Newcomer = { id: string; name: string; initiative: number | null } & (
  { kind: 'player' } | { kind: 'monster'; monster: Monster; count: number } | { kind: 'npc'; monster: Monster }
);

const ofKind = (fight: Fight, monsterId: string): Combatant[] =>
  fight.order.filter((c) => c.kind === 'monster' && c.monsterId === monsterId);

/**
 * The number monsters come in with. The creatures of a kind act one after another: with one roll per kind, they take the
 * one their kind has in the fight, as long as it has only one.
 */
export function initiativeFor(
  fight: Fight,
  monster: Monster,
  each: boolean,
  roll: () => number = rollD20,
): number | null {
  const there = new Set(ofKind(fight, monster.id).map((c) => c.initiative));
  if (!each && there.size === 1) return [...there][0] ?? null;
  return roll() + (initiativeOf(monster) ?? 0);
}

/** The fight's order with one more in it, everyone else where they are. */
function placed(order: readonly Combatant[], c: Combatant): Combatant[] {
  const at = order.findIndex((other) => actsBefore(c, other) < 0);
  return at === -1 ? [...order, c] : order.toSpliced(at, 0, c);
}

/**
 * The fight in another order. Terrain that only now lies behind the turn comes up; one that came this round already and
 * lies ahead again doesn't come twice (`early`).
 */
function inOrder(fight: Fight, order: Combatant[]): Fight {
  const now = (index: number): number => {
    const key = fight.order[index]?.key;
    return Math.max(
      0,
      order.findIndex((c) => c.key === key),
    );
  };
  const turn = now(fight.turn);
  const before = linesPassed(fight.terrain, fight.order, fight).map((terrain) => terrain.id);
  const passed = linesPassed(fight.terrain, order, { round: fight.round, turn }).map((terrain) => terrain.id);
  const already = [...before, ...(fight.early?.round === fight.round ? fight.early.ids : [])];
  const came = passed.filter((id) => !already.includes(id) && !fight.reminders.includes(id));
  const ahead = already.filter((id) => !passed.includes(id));
  const { early: _early, ...rest } = fight;
  return {
    ...rest,
    order,
    turn,
    reminders: [...fight.reminders, ...came],
    history: fight.history.map((step) => ({ ...step, turn: now(step.turn) })),
    ...(ahead.length ? { early: { round: fight.round, ids: ahead } } : {}),
  };
}

/** Someone's number changed while the fight runs; only they move. */
export function withNumber(fight: Fight, key: string, initiative: number | null): Fight {
  const c = fight.order.find((one) => one.key === key);
  if (!c || c.initiative === initiative) return fight;
  return inOrder(
    fight,
    placed(
      fight.order.filter((one) => one !== c),
      { ...c, initiative },
    ),
  );
}

/** Rolls a die with this many sides, for hit points. */
type HpRoll = (sides: number) => number;

/** A newcomer as the fight has them. Monsters are numbered on from those of their kind that are there. */
function combatantsOf(fight: Fight, newcomer: Newcomer, rollHp: boolean, roll?: HpRoll): Combatant[] {
  const { id, name, initiative } = newcomer;
  if (newcomer.kind === 'player') return [{ ...playerCombatant(name), initiative }];
  const { monster } = newcomer;
  if (newcomer.kind === 'npc') return [{ ...npcCombatant({ id, name }, monster), initiative }];
  const last = Math.max(0, ...ofKind(fight, monster.id).map((c) => Number(c.key.split(':').at(-1))));
  return Array.from({ length: newcomer.count }, (_, i) => {
    const hp = startHp(monster, rollHp, roll);
    return {
      ...monsterCombatant(monster, last + i + 1, last > 0 || newcomer.count > 1),
      initiative,
      hp,
      maxHp: hp,
    };
  });
}

/**
 * The fight once they joined. Someone who is in it already doesn't join again. `rollHp`: monsters come with hit points
 * rolled for each, as those have that were there from the start.
 */
export const joined = (fight: Fight, newcomers: readonly Newcomer[], rollHp = false, roll?: HpRoll): Fight =>
  newcomers
    .reduce<Combatant[]>((all, newcomer) => {
      const there = { ...fight, order: [...fight.order, ...all] };
      return [
        ...all,
        ...combatantsOf(there, newcomer, rollHp, roll).filter((c) => !there.order.some((one) => one.key === c.key)),
      ];
    }, [])
    .reduce((now, c) => inOrder(now, placed(now.order, c)), fight);
