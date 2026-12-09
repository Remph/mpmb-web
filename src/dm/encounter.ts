// Encounters and the fight (M19 PR 1.3): plain data and the rules that move a fight on. No screen code here, so every
// rule has a test (encounter.test.ts).
//
// The game master prepares an encounter (which monsters, how many), types the players' initiative in when the fight
// starts (nothing comes from the players' sheets: Nick, 2026-11-29), and runs it: rounds, turns, hit points and
// conditions with timers. Monsters of one kind share one initiative roll unless the game master asks for one each,
// and they take their turns one after another (DM view plan, "Claude's calls").
import { initiativeOf, type Monster } from './monster.ts';

export interface EncounterMonster {
  monsterId: string;
  count: number;
}

export interface Encounter {
  id: string;
  name: string;
  notes: string;
  monsters: EncounterMonster[];
  /** When it was last changed (ISO), so the list shows the newest first. */
  changed: string;
}

/** The conditions of the 2024 rules, and concentration, which a game master tracks the same way. */
export const CONDITIONS = [
  'blinded',
  'charmed',
  'deafened',
  'exhaustion',
  'frightened',
  'grappled',
  'incapacitated',
  'invisible',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'stunned',
  'unconscious',
  'concentrating',
] as const;
export type ConditionKey = (typeof CONDITIONS)[number];

export interface Condition {
  key: ConditionKey;
  /** The last round it lasts ("to the end of round 4"); null lasts until the game master takes it off. */
  untilRound: number | null;
}

export interface Combatant {
  /** Unique in the fight: "p:<name>" for a player, "m:<monster id>:<n>" for a monster. */
  key: string;
  kind: 'player' | 'monster';
  name: string;
  monsterId: string | null;
  /** Null while a player's number isn't typed in yet. */
  initiative: number | null;
  /** A monster's hit points now and at full; null for players (their sheets stay theirs). */
  hp: number | null;
  maxHp: number | null;
  conditions: Condition[];
}

/**
 * What a turn changed, so "Back" can undo it: where the turn was and the conditions that ran out with it. Only those:
 * a condition put on or taken off after the turn moved on stays as the game master left it.
 */
export interface FightStep {
  round: number;
  turn: number;
  /** By combatant key; only combatants who lost a condition. */
  expired: Record<string, Condition[]>;
}

export interface Fight {
  id: string;
  encounterId: string | null;
  name: string;
  round: number;
  /** The index in `order` of whoever has the turn. */
  turn: number;
  /** Sorted by initiative when the fight starts. */
  order: Combatant[];
  /** Earlier steps, newest last; "Back" takes the newest off. */
  history: FightStep[];
}

/** A d20. */
const D20 = 20;
/** "Back" goes this many turns back at most; more would only grow the stored fight. */
const HISTORY_LIMIT = 50;

/** A whole number from 1 to 20; `random` is a stand-in in tests. */
export const rollD20 = (random: () => number = Math.random): number => Math.floor(random() * D20) + 1;

export const newEncounter = (id: string, name: string, now: Date): Encounter => ({
  id,
  name,
  notes: '',
  monsters: [],
  changed: now.toISOString(),
});

/** The encounter with `count` of a monster: added, changed, or taken out at 0. */
export function withCount(encounter: Encounter, monsterId: string, count: number): Encounter {
  const rest = encounter.monsters.filter((m) => m.monsterId !== monsterId);
  const known = encounter.monsters.some((m) => m.monsterId === monsterId);
  if (count <= 0) return { ...encounter, monsters: rest };
  const monsters = known
    ? encounter.monsters.map((m) => (m.monsterId === monsterId ? { monsterId, count } : m))
    : [...encounter.monsters, { monsterId, count }];
  return { ...encounter, monsters };
}

export const monsterCount = (encounter: Encounter): number => encounter.monsters.reduce((sum, m) => sum + m.count, 0);

/** Players first in the order they were typed, then each monster kind's creatures, numbered when there are several. */
export function combatantsFor(
  encounter: Encounter,
  find: (id: string) => Monster | undefined,
  party: readonly string[],
): Combatant[] {
  const players = party.map((name): Combatant => ({
    key: `p:${name}`,
    kind: 'player',
    name,
    monsterId: null,
    initiative: null,
    hp: null,
    maxHp: null,
    conditions: [],
  }));
  const monsters = encounter.monsters.flatMap(({ monsterId, count }) => {
    const monster = find(monsterId);
    if (!monster) return [];
    return Array.from({ length: count }, (_, i): Combatant => ({
      key: `m:${monsterId}:${i + 1}`,
      kind: 'monster',
      name: count > 1 ? `${monster.name} ${i + 1}` : monster.name,
      monsterId,
      initiative: null,
      hp: monster.hp,
      maxHp: monster.hp,
      conditions: [],
    }));
  });
  return [...players, ...monsters];
}

/**
 * Initiative rolled for every monster: one roll per kind (the creatures of a kind act one after another), or one each
 * when `each` is on. Players keep what was typed.
 */
export function rollMonsters(
  combatants: readonly Combatant[],
  find: (id: string) => Monster | undefined,
  each: boolean,
  roll: () => number = rollD20,
): Combatant[] {
  const kinds = new Set(combatants.flatMap((c) => (c.monsterId ? [c.monsterId] : [])));
  const shared = new Map([...kinds].map((id) => [id, roll()]));
  return combatants.map((c) => {
    if (!c.monsterId) return c;
    const monster = find(c.monsterId);
    const bonus = (monster && initiativeOf(monster)) ?? 0;
    const die = each ? roll() : (shared.get(c.monsterId) ?? roll());
    return { ...c, initiative: die + bonus };
  });
}

/** One combatant's initiative changed (typed in, or a monster's roll changed by hand). */
export const withInitiative = (combatants: readonly Combatant[], key: string, initiative: number | null): Combatant[] =>
  combatants.map((c) => (c.key === key ? { ...c, initiative } : c));

/**
 * The order: highest initiative first; on a tie players before monsters (the players decide among themselves at the
 * table), then by name, numbers counted ("Goblin 2" before "Goblin 10"). Not typed in yet: at the end.
 */
export function sortOrder(combatants: readonly Combatant[]): Combatant[] {
  const byName = new Intl.Collator('en', { numeric: true });
  const value = (c: Combatant) => c.initiative ?? -Infinity;
  return [...combatants].sort(
    (a, b) =>
      value(b) - value(a) ||
      Number(a.kind === 'monster') - Number(b.kind === 'monster') ||
      byName.compare(a.name, b.name),
  );
}

/** A monster at 0 hit points: shown struck through, its turns skipped until it is healed. */
export const isDown = (c: Combatant): boolean => c.kind === 'monster' && c.hp === 0;

export function startFight(id: string, encounter: Encounter, combatants: readonly Combatant[]): Fight {
  return {
    id,
    encounterId: encounter.id,
    name: encounter.name,
    round: 1,
    turn: 0,
    order: sortOrder(combatants),
    history: [],
  };
}

/** The index of the next one to act after `from`, skipping the fallen; `from` itself when nobody else can act. */
export function nextIndex(order: readonly Combatant[], from: number): number {
  const after = Array.from({ length: order.length }, (_, i) => (from + 1 + i) % order.length);
  return after.find((i) => !isDown(order[i]!)) ?? from;
}

/** Whoever acts after the one whose turn it is. */
export const nextUp = (fight: Fight): Combatant | undefined => fight.order[nextIndex(fight.order, fight.turn)];

/** On a player's turn, the next monster to act: the stat block the game master needs next. */
export function nextMonster(fight: Fight): Combatant | undefined {
  const count = fight.order.length;
  const after = Array.from({ length: count }, (_, i) => fight.order[(fight.turn + 1 + i) % count]!);
  return after.find((c) => c.kind === 'monster' && !isDown(c));
}

/**
 * The next turn. Passing the end of the order starts a new round, and conditions whose last round is over come off.
 * The step before is kept for "Back".
 */
export function nextTurn(fight: Fight): Fight {
  const turn = nextIndex(fight.order, fight.turn);
  const round = turn <= fight.turn ? fight.round + 1 : fight.round;
  const lasts = (x: Condition) => x.untilRound === null || x.untilRound >= round;
  const expired = Object.fromEntries(
    fight.order.flatMap((c) => {
      const out = c.conditions.filter((x) => !lasts(x));
      return out.length ? [[c.key, out]] : [];
    }),
  );
  const step: FightStep = { round: fight.round, turn: fight.turn, expired };
  const order = fight.order.map((c) => ({ ...c, conditions: c.conditions.filter(lasts) }));
  return { ...fight, round, turn, order, history: [...fight.history, step].slice(-HISTORY_LIMIT) };
}

/**
 * Undoes the last "Next turn": the turn, the round and any conditions that ran out with it, unless the same condition
 * was put on again since. Hit points and conditions changed since stay.
 */
export function previousTurn(fight: Fight): Fight {
  const step = fight.history.at(-1);
  if (!step) return fight;
  const order = fight.order.map((c) => {
    const back = (step.expired[c.key] ?? []).filter((x) => !c.conditions.some((now) => now.key === x.key));
    return back.length ? { ...c, conditions: [...c.conditions, ...back] } : c;
  });
  return { ...fight, round: step.round, turn: step.turn, order, history: fight.history.slice(0, -1) };
}

const changed = (fight: Fight, key: string, change: (c: Combatant) => Combatant): Fight => ({
  ...fight,
  order: fight.order.map((c) => (c.key === key ? change(c) : c)),
});

/** Damage (a positive amount) or healing (negative), kept between 0 and full. */
export const withHarm = (fight: Fight, key: string, amount: number): Fight =>
  changed(fight, key, (c) => {
    if (c.hp === null || c.maxHp === null) return c;
    return { ...c, hp: Math.min(c.maxHp, Math.max(0, c.hp - amount)) };
  });

/**
 * A condition put on: for `rounds` rounds counting this one ("2 rounds" in round 3 lasts to the end of round 4), or
 * until taken off (null). The same condition again replaces the old timer.
 */
export const withCondition = (fight: Fight, key: string, condition: ConditionKey, rounds: number | null): Fight =>
  changed(fight, key, (c) => ({
    ...c,
    conditions: [
      ...c.conditions.filter((x) => x.key !== condition),
      { key: condition, untilRound: rounds === null ? null : fight.round + Math.max(1, rounds) - 1 },
    ],
  }));

export const withoutCondition = (fight: Fight, key: string, condition: ConditionKey): Fight =>
  changed(fight, key, (c) => ({ ...c, conditions: c.conditions.filter((x) => x.key !== condition) }));

/** Rounds left, counting this one: 1 in its last round. */
export const roundsLeft = (condition: Condition, round: number): number | null =>
  condition.untilRound === null ? null : condition.untilRound - round + 1;

/** The monster kinds in a fight, in the order they first act: one stat block each in "All". */
export const kindsIn = (fight: Fight): string[] => [
  ...new Set(fight.order.flatMap((c) => (c.monsterId ? [c.monsterId] : []))),
];

/** "Mira, Besk, Tolan" typed in one line: the names, trimmed, empty ones and repeats left out. */
export const partyFrom = (text: string): string[] => [
  ...new Set(
    text
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean),
  ),
];
