// Encounters and the fight: plain data and the rules that move a fight on. No screen code here, so every
// rule has a test (encounter.test.ts).
//
// The game master prepares an encounter (which monsters, how many), types the players' initiative in when the fight
// starts (nothing comes from the players' sheets), and runs it: rounds, turns, hit points and
// conditions with timers. Monsters of one kind share one initiative roll unless the game master asks for one each,
// and they take their turns one after another (DM view plan, "Claude's calls").
import { applyDamage, applyHealing, boxChange, endRaise, type HpChange } from '../play/rules.ts';
import { partyOf, type DmCampaign, type EncounterParty } from './campaign.ts';
import { averageOf, initiativeOf, rolledHp, type Monster } from './monster.ts';
import type { Picture } from './pictures.ts';
import { comesUp, startsWith, type Terrain } from './terrain.ts';
import { LEGENDARY } from './uses.ts';

export interface EncounterMonster {
  monsterId: string;
  count: number;
}

/** Someone the party brings along: a monster's stat block under a name of its own. */
export interface Npc {
  id: string;
  monsterId: string;
  name: string;
  /** Fights with the party (in the order, takes turns) or is escorted (beside the fight, hit points only). */
  role: 'fights' | 'escorted';
  /** Its own picture; without one it has its monster's. */
  picture?: Picture;
}

export const TREASURE_KINDS = ['magic', 'material', 'coins'] as const;
export type TreasureKind = (typeof TREASURE_KINDS)[number];

/** Something to win: dropped by one of the encounter's monsters when it falls, or found afterwards (from: null). */
export interface Treasure {
  id: string;
  name: string;
  kind: TreasureKind;
  /** How many; for coins the gold pieces. */
  count: number;
  from: string | null;
  /** Without one it has an icon. */
  picture?: Picture;
}

export interface Encounter {
  id: string;
  /** The game master's campaign it belongs to (campaign.ts). */
  campaignId: string;
  /** Who of that campaign's party is in it. */
  party: EncounterParty;
  name: string;
  notes: string;
  monsters: EncounterMonster[];
  npcs: Npc[];
  treasure: Treasure[];
  /** What the place does on an initiative count (terrain.ts). */
  terrain: Terrain[];
  /** Loot of its fights that nobody had when they ended (withLeft). On this device only: a campaign file leaves it out. */
  left: LeftLoot[];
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
  /** Unique in the fight: "p:<name>" for a player, "m:<monster id>:<n>" for a monster, "n:<npc id>" for an NPC. */
  key: string;
  kind: 'player' | 'monster' | 'npc';
  name: string;
  monsterId: string | null;
  /** Null while a player's number isn't typed in yet. */
  initiative: number | null;
  /** A monster's hit points now and at most right now; null for players (their sheets stay theirs). */
  hp: number | null;
  maxHp: number | null;
  /** The maximum it normally has, while something raises or lowers `maxHp`; missing otherwise. */
  normalMax?: number;
  /** Temporary hit points; missing: none. */
  temp?: number;
  conditions: Condition[];
  /** Limited uses that are used, by their key in the stat block (uses.ts); one that isn't here wasn't touched yet. */
  used: Record<string, number>;
  /** The phases it went into, the newest last (phases.ts); empty in its first. */
  phases: StartedPhase[];
  /** An NPC's own picture. A monster's is looked up by its id (monster-pictures.svelte.ts). */
  picture?: Picture;
}

/** A phase started in a fight, and what it changed, so that it can be taken back. */
export interface StartedPhase {
  id: string;
  /** The round it started in. */
  round: number;
  /** The creature's name and hit points before. */
  before: Pick<Combatant, 'name' | 'hp' | 'maxHp' | 'normalMax'>;
  /** The hit points and the maximum it started with. */
  hp: number | null;
  max: number | null;
}

/**
 * What a turn changed, so "Back" can undo it: where the turn was, the conditions that ran out with it, the legendary
 * actions it gave back and the terrain it brought up. Only those: a condition, a use or a reminder changed by hand
 * after the turn moved on stays as the game master left it.
 */
interface FightStep {
  round: number;
  turn: number;
  /** By combatant key; only combatants who lost a condition. */
  expired: Record<string, Condition[]>;
  /** By combatant key; how many legendary actions came back. */
  refilled: Record<string, number>;
  /** Ids of the terrain that wasn't up before. */
  came: string[];
}

/** A row of the fight's loot pile, and whether it went to the Lager yet. */
export interface Loot {
  id: string;
  name: string;
  kind: TreasureKind;
  count: number;
  /** Who dropped it ("Goblin Warrior 1"), or '' when it was found afterwards. */
  source: string;
  sent: boolean;
  /** Handed out to the players: the offer's id at the sync service (the row follows how it goes). */
  offer?: number;
  /** The campaign whose Lager it went to, by its name then; missing for a row sent before that was kept. */
  lager?: string;
  picture?: Picture;
}

/** A loot row with the fight it comes from, which its hand-out is named after also once the fight is over. */
export interface LeftLoot extends Loot {
  fight: string;
}

/** Terrain, by its ids, that came in a round before its count's turn. */
interface Early {
  round: number;
  ids: string[];
}

export interface Fight {
  id: string;
  encounterId: string | null;
  /** The game master's campaign it is fought in; '' when it isn't known. Its loot goes to that campaign's Lager. */
  campaignId: string;
  /**
   * The campaign on Sync whose players see its turns ("Your turn"), by the service's id; null: none does. Kept so that
   * whatever ends the fight can tell them. 'unknown': stored before this was kept.
   */
  turnsAt: number | 'unknown' | null;
  name: string;
  round: number;
  /** The index in `order` of whoever has the turn. */
  turn: number;
  /** Sorted by initiative when the fight starts. */
  order: Combatant[];
  /** Escorted NPCs: beside the fight, not in the order. */
  escorted: Combatant[];
  /** Treasure still carried by a monster kind: it drops when the first of them falls. */
  carried: Treasure[];
  loot: Loot[];
  /** The encounter's terrain as the fight began. */
  terrain: Terrain[];
  /** Ids of the terrain that is up: its text shows until the game master is done with it, the first to come first. */
  reminders: string[];
  /**
   * Terrain that came in this round already though its count lies ahead again, since the order changed (joining.ts).
   * Missing while there is none.
   */
  early?: Early;
  /** Earlier steps, newest last; "Back" takes the newest off. */
  history: FightStep[];
}

/** A d20. */
const D20 = 20;
/** "Back" goes this many turns back at most; more would only grow the stored fight. */
const HISTORY_LIMIT = 50;

/** A whole number from 1 to 20; `random` is a stand-in in tests. */
export const rollD20 = (random: () => number = Math.random): number => Math.floor(random() * D20) + 1;

export const newEncounter = (
  id: string,
  name: string,
  now: Date,
  campaign: Pick<DmCampaign, 'id' | 'start'>,
): Encounter => ({
  id,
  campaignId: campaign.id,
  party: partyOf(campaign),
  name,
  notes: '',
  monsters: [],
  npcs: [],
  treasure: [],
  terrain: [],
  left: [],
  changed: now.toISOString(),
});

/**
 * An encounter as stored: one kept before NPCs, treasure, terrain and left loot existed gets empty lists, one from before
 * campaigns had a party of their own has everyone in it, as it did then.
 */
export const encounterOf = (stored: Encounter): Encounter => ({
  ...stored,
  party: stored.party ?? partyOf({ start: 'all' }),
  npcs: stored.npcs ?? [],
  treasure: stored.treasure ?? [],
  terrain: stored.terrain ?? [],
  left: stored.left ?? [],
});

/**
 * A phase kept before a maximum could be raised or lowered doesn't say which one it started with: only phases changed it
 * then, so it is the one before the next phase, or the creature's own.
 */
const phasesFilledIn = ({ phases, maxHp }: Combatant): StartedPhase[] =>
  (phases ?? []).map((started, i) => {
    const next = phases[i + 1];
    return { ...started, max: started.max === undefined ? (next ? next.before.maxHp : maxHp) : started.max };
  });

const filledIn = (c: Combatant): Combatant => ({ ...c, used: c.used ?? {}, phases: phasesFilledIn(c) });

/**
 * A fight as stored: one started before NPCs, loot, limited uses, terrain and phases existed gets empty lists, and one from
 * before it was kept where its turns go says so.
 */
export const fightOf = (stored: Fight, campaignId: string): Fight => ({
  ...stored,
  campaignId: stored.campaignId ?? campaignId,
  turnsAt: stored.turnsAt === undefined ? 'unknown' : stored.turnsAt,
  order: stored.order.map(filledIn),
  escorted: (stored.escorted ?? []).map(filledIn),
  carried: stored.carried ?? [],
  loot: stored.loot ?? [],
  terrain: stored.terrain ?? [],
  reminders: stored.reminders ?? [],
  history: stored.history.map((step) => ({ ...step, refilled: step.refilled ?? {}, came: step.came ?? [] })),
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

export const monsterCount = (encounter: Encounter, find: (id: string) => Monster | undefined): number =>
  encounter.monsters.reduce((sum, m) => sum + (find(m.monsterId) ? m.count : 0), 0);

/** Where a monster is used, also as an NPC's: the running fight's name (null: not in it), and the encounters' names. */
export function usesOf(
  monsterId: string,
  fight: Fight | null,
  encounters: readonly Encounter[],
): { fight: string | null; encounters: string[] } {
  const uses = (list: readonly { monsterId: string | null }[]) => list.some((one) => one.monsterId === monsterId);
  return {
    fight: fight && uses([...fight.order, ...fight.escorted]) ? fight.name : null,
    encounters: encounters.filter((e) => uses([...e.monsters, ...e.npcs])).map((e) => e.name),
  };
}

/** Whether a fight would have anyone to fight: a monster that still exists, or an NPC who fights. */
export const canStart = (encounter: Encounter, find: (id: string) => Monster | undefined): boolean =>
  monsterCount(encounter, find) > 0 ||
  encounter.npcs.some((npc) => npc.role === 'fights' && find(npc.monsterId) !== undefined);

/** Players first in the order they were typed, then each monster kind's creatures, numbered when there are several. */
export function combatantsFor(
  encounter: Encounter,
  find: (id: string) => Monster | undefined,
  party: readonly string[],
): Combatant[] {
  const players = party.map(playerCombatant);
  const monsters = encounter.monsters.flatMap(({ monsterId, count }) => {
    const monster = find(monsterId);
    if (!monster) return [];
    return Array.from({ length: count }, (_, i) => monsterCombatant(monster, i + 1, count > 1));
  });
  const npcs = encounter.npcs
    .filter((npc) => npc.role === 'fights')
    .flatMap((npc) => {
      const monster = find(npc.monsterId);
      return monster ? [npcCombatant(npc, monster)] : [];
    });
  return [...players, ...npcs, ...monsters];
}

const untouched = { initiative: null, conditions: [], used: {}, phases: [] };

export const playerCombatant = (name: string): Combatant => ({
  ...untouched,
  key: `p:${name}`,
  kind: 'player',
  name,
  monsterId: null,
  hp: null,
  maxHp: null,
});

/** The `number`th of its kind in the fight, which its name says only when there are several. */
export const monsterCombatant = (monster: Monster, number: number, several: boolean): Combatant => ({
  ...untouched,
  key: `m:${monster.id}:${number}`,
  kind: 'monster',
  name: several ? `${monster.name} ${number}` : monster.name,
  monsterId: monster.id,
  hp: monster.hp,
  maxHp: monster.hp,
});

export const npcCombatant = (npc: Pick<Npc, 'id' | 'name' | 'picture'>, monster: Monster): Combatant => ({
  ...untouched,
  key: `n:${npc.id}`,
  kind: 'npc',
  name: npc.name,
  monsterId: monster.id,
  hp: monster.hp,
  maxHp: monster.hp,
  ...(npc.picture ? { picture: npc.picture } : {}),
});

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
  const kinds = new Set(combatants.flatMap((c) => (c.kind === 'monster' && c.monsterId ? [c.monsterId] : [])));
  const shared = new Map([...kinds].map((id) => [id, roll()]));
  return combatants.map((c) => {
    if (!c.monsterId) return c;
    const monster = find(c.monsterId);
    const bonus = (monster && initiativeOf(monster)) ?? 0;
    // An NPC is one of a kind: its own roll, like a monster rolled on its own.
    const own = each || c.kind === 'npc';
    const die = own ? roll() : (shared.get(c.monsterId) ?? roll());
    return { ...c, initiative: die + bonus };
  });
}

/**
 * Whether a monster's hit points can be rolled: from its dice, unless the block prints another number than their average.
 * That one was typed over the old to make the monster tougher or weaker, and the dice know nothing of it.
 */
export const rollsHp = ({ hp, hpDice }: Pick<Monster, 'hp' | 'hpDice'>): boolean => {
  const average = averageOf(hpDice);
  return average !== null && (hp === null || hp === average);
};

/** What a monster starts a fight with: its own roll of the stat block's dice, or the number the block prints. */
export const startHp = (
  monster: Pick<Monster, 'hp' | 'hpDice'>,
  rolled: boolean,
  roll?: (sides: number) => number,
): number | null => (rolled && rollsHp(monster) ? rolledHp(monster.hpDice, roll) : null) ?? monster.hp;

/** The monsters with the hit points they start with. NPCs keep the average: the party knows them, and they come back. */
export const withStartHp = (
  combatants: readonly Combatant[],
  find: (id: string) => Monster | undefined,
  rolled: boolean,
  roll?: (sides: number) => number,
): Combatant[] =>
  combatants.map((c) => {
    const monster = c.kind === 'monster' && c.monsterId ? find(c.monsterId) : undefined;
    if (!monster) return c;
    const hp = startHp(monster, rolled, roll);
    return { ...c, hp, maxHp: hp };
  });

/** One combatant's initiative changed (typed in, or a monster's roll changed by hand). */
export const withInitiative = (combatants: readonly Combatant[], key: string, initiative: number | null): Combatant[] =>
  combatants.map((c) => (c.key === key ? { ...c, initiative } : c));

/**
 * The order: highest initiative first; on a tie players before monsters (the players decide among themselves at the
 * table), then by name, numbers counted ("Goblin 2" before "Goblin 10"). Not typed in yet: at the end.
 */
export const sortOrder = (combatants: readonly Combatant[]): Combatant[] => [...combatants].sort(actsBefore);

const byName = new Intl.Collator('en', { numeric: true });
const placeValue = (c: Combatant) => c.initiative ?? Number.NEGATIVE_INFINITY;
/** Negative when `a` acts before `b`. */
export const actsBefore = (a: Combatant, b: Combatant): number =>
  // Two without a number are level; taken from each other, two infinities are no number at all.
  (placeValue(a) === placeValue(b) ? 0 : placeValue(b) - placeValue(a)) ||
  Number(a.kind === 'monster') - Number(b.kind === 'monster') ||
  byName.compare(a.name, b.name);

/** A monster or NPC at 0 hit points: shown struck through, its turns skipped until it is healed. */
export const isDown = (c: Combatant): boolean => c.kind !== 'player' && c.hp === 0;

const lootOf = (treasure: Treasure, source: string): Loot => ({
  id: treasure.id,
  name: treasure.name,
  kind: treasure.kind,
  count: treasure.count,
  source,
  sent: false,
  ...(treasure.picture ? { picture: treasure.picture } : {}),
});

/**
 * A fight from an encounter and the combatants with their initiative. Escorted NPCs stand beside it; treasure found
 * afterwards is in the loot pile from the start, the rest is carried until its monster falls.
 */
export function startFight(
  id: string,
  encounter: Encounter,
  combatants: readonly Combatant[],
  find: (id: string) => Monster | undefined = () => undefined,
): Fight {
  // Treasure whose monster kind isn't in the fight would never drop: it counts as found. That is a kind taken out of
  // the encounter after the treasure was set, and also one whose block is gone (an own monster deleted since).
  const kinds = new Set(combatants.flatMap((c) => (c.kind === 'monster' && c.monsterId ? [c.monsterId] : [])));
  const carriedHere = (t: Treasure): boolean => t.from !== null && kinds.has(t.from);
  const escorted = encounter.npcs
    .filter((npc) => npc.role === 'escorted')
    .flatMap((npc) => {
      const monster = find(npc.monsterId);
      return monster ? [npcCombatant(npc, monster)] : [];
    });
  const order = sortOrder(combatants);
  return {
    id,
    encounterId: encounter.id,
    campaignId: encounter.campaignId,
    turnsAt: null,
    name: encounter.name,
    round: 1,
    turn: 0,
    order,
    escorted,
    carried: encounter.treasure.filter(carriedHere),
    loot: encounter.treasure.filter((t) => !carriedHere(t)).map((t) => lootOf(t, '')),
    terrain: encounter.terrain,
    reminders: startsWith(encounter.terrain, order).map((t) => t.id),
    history: [],
  };
}

/** The index of the next one to act after `from`, skipping the fallen; `from` itself when nobody else can act. */
function nextIndex(order: readonly Combatant[], from: number): number {
  const after = Array.from({ length: order.length }, (_, i) => (from + 1 + i) % order.length);
  return after.find((i) => !isDown(order[i]!)) ?? from;
}

/** Whoever acts after the one whose turn it is. */
export const nextUp = (fight: Fight): Combatant | undefined => fight.order[nextIndex(fight.order, fight.turn)];

/** On a player's turn, the next monster or NPC to act: the stat block the game master needs next. */
export function nextMonster(fight: Fight): Combatant | undefined {
  const count = fight.order.length;
  const after = Array.from({ length: count }, (_, i) => fight.order[(fight.turn + 1 + i) % count]!);
  return after.find((c) => c.kind !== 'player' && !isDown(c));
}

const legendaryUsed = (c: Combatant): number => c.used[LEGENDARY] ?? 0;

/**
 * The next turn. Passing the end of the order starts a new round, and conditions whose last round is over come off.
 * Whoever's turn it is now has all legendary actions back, and terrain whose count was passed comes up.
 * The step before is kept for "Back".
 */
export function nextTurn(fight: Fight): Fight {
  const turn = nextIndex(fight.order, fight.turn);
  const round = turn <= fight.turn ? fight.round + 1 : fight.round;
  const lasts = (x: Condition) => x.untilRound === null || x.untilRound >= round;
  // Escorted NPCs have no turn, but their conditions run out with the rounds like everyone's.
  const everyone = [...fight.order, ...fight.escorted];
  const expired = Object.fromEntries(
    everyone.flatMap((c) => {
      const out = c.conditions.filter((x) => !lasts(x));
      return out.length ? [[c.key, out]] : [];
    }),
  );
  // Without a turn, an escorted NPC gets its legendary actions back with the round.
  const refreshed = [...fight.order.slice(turn, turn + 1), ...(round > fight.round ? fight.escorted : [])];
  const refilled = Object.fromEntries(
    refreshed.flatMap((c) => (legendaryUsed(c) > 0 ? [[c.key, legendaryUsed(c)]] : [])),
  );
  const came = comesUp(fight.terrain, fight.order, fight, { round, turn }, fight.early)
    .map((terrain) => terrain.id)
    .filter((id) => !fight.reminders.includes(id));
  const step: FightStep = { round: fight.round, turn: fight.turn, expired, refilled, came };
  const keep = (c: Combatant): Combatant => {
    const { [LEGENDARY]: _spent, ...used } = c.used;
    return { ...c, conditions: c.conditions.filter(lasts), used: Object.hasOwn(refilled, c.key) ? used : c.used };
  };
  return {
    ...fight,
    round,
    turn,
    order: fight.order.map(keep),
    escorted: fight.escorted.map(keep),
    reminders: [...fight.reminders, ...came],
    history: [...fight.history, step].slice(-HISTORY_LIMIT),
  };
}

/**
 * What had come early before a step that is undone: without what the step itself brought up, which is to come again, and
 * nothing any more once its round hasn't begun.
 */
function earlyBefore(early: Early, { round }: Fight, step: FightStep): Early | undefined {
  if (early.round !== round) return early;
  const ids = step.round === round ? early.ids.filter((id) => !step.came.includes(id)) : [];
  return ids.length ? { ...early, ids } : undefined;
}

/**
 * Undoes the last "Next turn": the turn, the round, any conditions that ran out with it (unless the same condition
 * was put on again since), the legendary actions it gave back and the terrain it brought up. Hit points, conditions and
 * uses changed since stay.
 */
export function previousTurn(fight: Fight): Fight {
  const step = fight.history.at(-1);
  if (!step) return fight;
  const restore = (c: Combatant): Combatant => {
    const back = (step.expired[c.key] ?? []).filter((x) => !c.conditions.some((now) => now.key === x.key));
    const spent = step.refilled[c.key];
    return {
      ...c,
      conditions: back.length ? [...c.conditions, ...back] : c.conditions,
      used: spent === undefined ? c.used : { ...c.used, [LEGENDARY]: legendaryUsed(c) + spent },
    };
  };
  const { early, ...rest } = fight;
  const stillEarly = early && earlyBefore(early, fight, step);
  return {
    ...rest,
    ...(stillEarly ? { early: stillEarly } : {}),
    round: step.round,
    turn: step.turn,
    order: fight.order.map(restore),
    escorted: fight.escorted.map(restore),
    reminders: fight.reminders.filter((id) => !step.came.includes(id)),
    history: fight.history.slice(0, -1),
  };
}

/** Anyone in the fight: in the order, or an escorted NPC beside it. */
export const combatantIn = (fight: Fight, key: string): Combatant | undefined =>
  fight.order.find((c) => c.key === key) ?? fight.escorted.find((c) => c.key === key);

/** The fight with one creature changed, wherever it stands. */
export const changed = (fight: Fight, key: string, change: (c: Combatant) => Combatant): Fight => ({
  ...fight,
  order: fight.order.map((c) => (c.key === key ? change(c) : c)),
  escorted: fight.escorted.map((c) => (c.key === key ? change(c) : c)),
});

/** A creature with these hit points, the maximum it has now and the one it normally has. */
export function withMax(c: Combatant, hp: number | null, max: number | null, normal: number | null): Combatant {
  const { normalMax: _before, ...rest } = c;
  return { ...rest, hp, maxHp: max, ...(normal !== null && normal !== max ? { normalMax: normal } : {}) };
}

/** Temporary hit points don't add up (SRD 5.2.1): the new number replaces the old one, and 0 takes them off. */
function tempSet(c: Combatant, temp: number): Combatant {
  const { temp: _before, ...rest } = c;
  return temp > 0 ? { ...rest, temp } : rest;
}

/** Changes a creature's hit points by the rules that the characters' sheets follow; one without a number stays. */
function byRules(c: Combatant, rule: (now: Parameters<typeof applyDamage>[0]) => HpChange): Combatant {
  if (c.hp === null || c.maxHp === null) return c;
  const max = c.normalMax ?? c.maxHp;
  const now = { current: c.hp, max, temp: c.temp ?? null, ...boxChange(max, c.maxHp) };
  const next = rule(now);
  // `raised` is left out when the raise stays as it was.
  const raised = next.raised === undefined ? now.raised : next.raised;
  return tempSet(withMax(c, next.current, raised ?? next.lowered ?? max, max), next.temp);
}

/**
 * Damage (a positive amount) or healing (negative), kept between 0 and the maximum; damage takes temporary hit points
 * first. With `max` the maximum goes down or up by the amount too. A monster that falls drops what its kind carries into
 * the loot pile, named after it ("from Goblin Warrior 1"); healing it doesn't take that back.
 */
export function withHarm(fight: Fight, key: string, amount: number, max = false): Fight {
  const after = changed(fight, key, (c) =>
    byRules(c, (now) => (amount < 0 ? applyHealing(now, -amount, max) : applyDamage(now, amount, max))),
  );
  return withDrops(after, key);
}

/** Temporary hit points for a creature that has hit points to count; 0 takes them off. */
export const withTemp = (fight: Fight, key: string, temp: number): Fight =>
  changed(fight, key, (c) => (c.maxHp === null ? c : tempSet(c, temp)));

/** The maximum is the normal one again. Hit points above it go with a raise; a lowered one gives none back. */
export const withNormalMax = (fight: Fight, key: string): Fight => changed(fight, key, (c) => byRules(c, endRaise));

/**
 * A monster or NPC without a hit point number (one of the game master's own can have none): damage never brings it to
 * 0, so the game master says when it falls, and takes that back. 0 stands for fallen, as for the others.
 */
export function withFallen(fight: Fight, key: string, down: boolean): Fight {
  const after = changed(fight, key, (c) =>
    c.kind === 'player' || c.maxHp !== null ? c : { ...c, hp: down ? 0 : null },
  );
  return withDrops(after, key);
}

/** The fight once a monster's hit points changed: at 0, what its kind still carries is in the loot pile. */
export function withDrops(after: Fight, key: string): Fight {
  const fallen = after.order.find((c) => c.key === key);
  if (!fallen || fallen.kind !== 'monster' || fallen.hp !== 0) return after;
  const drops = after.carried.filter((t) => t.from === fallen.monsterId);
  if (!drops.length) return after;
  return {
    ...after,
    carried: after.carried.filter((t) => t.from !== fallen.monsterId),
    loot: [...after.loot, ...drops.map((t) => lootOf(t, fallen.name))],
  };
}

/** A change to the rows of a loot pile, in the fight or left at its encounter. */
export type LootChange = <T extends Loot>(rows: readonly T[]) => T[];

/** A loot row marked as handed out, by its offer's id. */
export const withOffer =
  (id: string, offer: number): LootChange =>
  (rows) =>
    rows.map((row) => (row.id === id ? { ...row, offer } : row));

/** Loot rows whose hand-out was taken back: free to go anywhere again. */
export const withoutOffers =
  (ids: readonly string[]): LootChange =>
  (rows) =>
    rows.map((row) => {
      if (!ids.includes(row.id)) return row;
      const free = { ...row };
      delete free.offer;
      return free;
    });

/** Loot rows marked as gone to the Lager. */
export const withSent =
  (ids: readonly string[], lager?: string): LootChange =>
  (rows) =>
    rows.map((row) => (ids.includes(row.id) ? { ...row, sent: true, ...(lager && { lager }) } : row));

/**
 * The encounter once its fight is over: loot that nobody has yet (`open`) stays with it. An earlier fight here may have
 * left the same treasure: the newer fight's row takes its place, also when that one found its owner.
 */
export function withLeft(encounter: Encounter, fight: Fight, open: (row: Loot) => boolean): Encounter {
  const again = new Set(fight.loot.map((row) => row.id));
  const left = fight.loot.filter(open).map((row): LeftLoot => ({ ...row, fight: fight.id }));
  return { ...encounter, left: [...encounter.left.filter((row) => !again.has(row.id)), ...left] };
}

/**
 * Gold pieces as people type them; null when it isn't an amount.
 * Matches "250", "250 gp", "1,250", "1.250 GM", "1 250 Goldstücke", "250 gold pieces"; doesn't match "a purse",
 * "3 rubies", "2.5", "12,50".
 * Try it: https://regex101.com/?flags=iu&regex=%5E%28%5Cd%7B1%2C3%7D%28%3F%3A%5B.%2C%27%E2%80%99%5Cs%5D%5Cd%7B3%7D%29%2B%7C%5Cd%2B%29%5Cs%2A%28%3F%3Ag%7Cgp%7Cgm%7Cgold%5Cp%7BL%7D%2A%28%3F%3A%5Cs%2B%28%3F%3Apieces%3F%7Ccoins%3F%29%29%3F%29%3F%24&testString=1%2C250+gp
 */
const GOLD = /^(\d{1,3}(?:[.,'’\s]\d{3})+|\d+)\s*(?:g|gp|gm|gold\p{L}*(?:\s+(?:pieces?|coins?))?)?$/iu;
export function goldFrom(typed: string): number | null {
  const amount = GOLD.exec(typed.trim())?.[1];
  // Without what separates the thousands: read as it stands, "1,250" would be 1.
  const value = amount ? Number(amount.replace(/\D/g, '')) : 0;
  return value > 0 ? value : null;
}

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

/** How many uses of an ability a creature has used, by the ability's key (uses.ts): a dot tapped, or given back. */
export const withUsed = (fight: Fight, key: string, ability: string, used: number): Fight =>
  changed(fight, key, (c) => ({ ...c, used: { ...c.used, [ability]: used } }));

/** The game master is done with a terrain reminder, until its count comes again. */
export const withoutReminder = (fight: Fight, id: string): Fight => ({
  ...fight,
  reminders: fight.reminders.filter((open) => open !== id),
});

/** Rounds left, counting this one: 1 in its last round. */
export const roundsLeft = (condition: Condition, round: number): number | null =>
  condition.untilRound === null ? null : condition.untilRound - round + 1;

/** "Mira, Besk, Tolan" typed in one line: the names, trimmed, empty ones and repeats left out. */
export const partyFrom = (text: string): string[] => [
  ...new Set(
    text
      .split(',')
      .map((name) => name.trim())
      .filter(Boolean),
  ),
];
