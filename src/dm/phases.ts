// Phases: a boss that changes in the middle of a fight. One of the game master's own monsters can hold further stat
// blocks (Monster.phases); in a fight, each creature remembers which of them it went into (Combatant.phases). No screen
// code here, so every rule has a test (phases.test.ts).
import {
  changed,
  combatantIn,
  isDown,
  withDrops,
  withMax,
  type Combatant,
  type Fight,
  type StartedPhase,
} from './encounter.ts';
import type { Entry, Group, Monster, MonsterData, Phase } from './monster.ts';

/** More phases than this say nothing (and a broken file could hold any number). */
export const MAX_PHASES = 8;

/** The most hit points a phase can start with, as many digits as its field takes. */
export const MAX_PHASE_HP = 99_999;

type Phased = Pick<Monster, 'phases'>;

/**
 * The place in `monster.phases` of the one a creature is in; -1 in its first. A phase that the game master deleted during
 * the fight counts as never started.
 */
export function phaseAt(monster: Phased, c: Pick<Combatant, 'phases'>): number {
  const phases = monster.phases ?? [];
  return c.phases.reduce((at, started) => {
    const index = phases.findIndex((phase) => phase.id === started.id);
    return index === -1 ? at : index;
  }, -1);
}

/** The stat block at a place in `monster.phases` (-1: its first), under the monster's own id. */
export function blockAt(monster: Monster, index: number): Monster {
  const phase = monster.phases?.[index];
  if (!phase) return monster;
  // A block without a name keeps the monster's.
  return { ...monster, ...phase.block, name: phase.block.name || monster.name };
}

/** The stat block a creature has right now. */
export const blockOf = (monster: Monster, c: Pick<Combatant, 'phases'>): Monster =>
  blockAt(monster, phaseAt(monster, c));

/**
 * A creature with the hit points a phase starts with. Ones of the phase's own come with a normal maximum: what raised or
 * lowered the one before was about that one. Temporary hit points stay.
 */
function withStartHp(c: Combatant, { hp, block }: Phase): Combatant {
  if (hp === 'stay') return c;
  if (hp === 'full') return withMax(c, block.hp, block.hp, block.hp);
  const max = Math.max(hp, block.hp ?? 0);
  return withMax(c, hp, max, max);
}

/** "Bellkeeper 2" as "Bell Wraith 2", when the phase's block has a name of its own. An NPC keeps the name it was given. */
function renamed(c: Combatant, monster: Monster, { block }: Phase): string {
  const now = blockOf(monster, c).name;
  if (c.kind !== 'monster' || !c.name.startsWith(now)) return c.name;
  // A block without a name has the monster's again, also after a phase that had another.
  return (block.name || monster.name) + c.name.slice(now.length);
}

/**
 * What a creature dropped as it fell goes back to being carried when it rises in its next phase, unless it is with
 * someone already, on its way there (`underway`), or another of its kind lies there, who may have dropped it as well.
 */
function pickedUp(fight: Fight, c: Combatant, underway: readonly string[]): Fight {
  // An NPC with the same stat block never drops anything.
  const fallen = fight.order.filter(
    (other) => other.kind === 'monster' && other.monsterId === c.monsterId && isDown(other),
  );
  if (c.kind !== 'monster' || !isDown(c) || fallen.length > 1) return fight;
  const back = fight.loot.filter(
    (row) => row.source === c.name && !row.sent && row.offer === undefined && !underway.includes(row.id),
  );
  return {
    ...fight,
    loot: fight.loot.filter((row) => !back.includes(row)),
    carried: [
      ...fight.carried,
      ...back.map(({ id, name, kind, count, picture }) => ({
        id,
        name,
        kind,
        count,
        from: c.monsterId,
        ...(picture ? { picture } : {}),
      })),
    ],
  };
}

/**
 * A creature goes into a phase: another stat block, the hit points the phase says, and what it had used stays used.
 * `underway`: loot rows on their way to the Lager or a player, by id. They stay in the pile, or their answer would find
 * no row to mark, and the same loot could drop and be sent again.
 */
export function withPhase(
  fight: Fight,
  key: string,
  monster: Monster,
  phase: Phase,
  underway: readonly string[] = [],
): Fight {
  const c = combatantIn(fight, key);
  if (!c) return fight;
  const next = withStartHp(c, phase);
  const { name, hp, maxHp, normalMax } = c;
  const before = { name, hp, maxHp, ...(normalMax === undefined ? {} : { normalMax }) };
  const started: StartedPhase = { id: phase.id, round: fight.round, before, hp: next.hp, max: next.maxHp };
  const rises = next.hp !== 0;
  return changed(rises ? pickedUp(fight, c, underway) : fight, key, () => ({
    ...next,
    name: renamed(c, monster, phase),
    phases: [...c.phases, started],
  }));
}

/** A number as it was before a phase, with what changed since its start: 61 before, 80 at the start, 70 now is 51. */
const carried = (now: number | null, atStart: number | null, before: number | null): number | null =>
  now === null || atStart === null || before === null ? before : Math.max(0, before + now - atStart);

/** The creature without what a phase added or took: damage and healing since its start stay, and so does a changed maximum. */
function withoutStart(c: Combatant, { before, hp, max }: StartedPhase): Combatant {
  const top = carried(c.maxHp, max, before.maxHp);
  const now = carried(c.hp, hp, before.hp);
  // Without a maximum there was no number to count on: only fallen (0) or not.
  const kept = now === null || top === null ? before.hp : Math.min(top, now);
  return { ...withMax(c, kept, top, before.normalMax ?? before.maxHp), name: before.name };
}

/**
 * The newest phase taken back, for one started too early: the stat block, name and hit points of before. Damage since
 * then counts.
 */
export function withoutPhase(fight: Fight, key: string, monster: Phased): Fight {
  const c = combatantIn(fight, key);
  if (!c) return fight;
  // Any started after it that the monster no longer has go with it: nothing of them shows.
  const known = (started: StartedPhase) => (monster.phases ?? []).some((phase) => phase.id === started.id);
  const from = c.phases.findLastIndex(known);
  if (from === -1) return fight;
  const earlier = c.phases.slice(from).reduceRight(withoutStart, c);
  const after = changed(fight, key, () => ({ ...earlier, phases: c.phases.slice(0, from) }));
  // Slain again: what it picked up when it rose drops again.
  return withDrops(after, key);
}

/** One block of the fight in "All": a kind of monster in one of its phases. */
export interface FightBlock {
  monsterId: string;
  /** The place in `monster.phases`; -1: its first. */
  phase: number;
  /** How many of them still stand. */
  standing: number;
}

/** The blocks of a fight's monsters, in the order they first act. NPCs have their own. */
export function blocksIn(fight: Fight, find: (id: string) => Monster | undefined): FightBlock[] {
  return fight.order.reduce<FightBlock[]>((blocks, c) => {
    const monster = c.kind === 'monster' && c.monsterId ? find(c.monsterId) : undefined;
    if (!monster) return blocks;
    const phase = phaseAt(monster, c);
    const one = isDown(c) ? 0 : 1;
    const known = blocks.find((block) => block.monsterId === monster.id && block.phase === phase);
    if (!known) return [...blocks, { monsterId: monster.id, phase, standing: one }];
    return blocks.map((block) => (block === known ? { ...block, standing: block.standing + one } : block));
  }, []);
}

/** The words before the bracket, for comparing: "acid breath" of "Acid Breath (Recharge 5–6)". */
const plain = (name: string): string => (name.split('(')[0] ?? '').trim().toLowerCase();

const sameBox = (a: Group, b: Group): boolean => a.kind === b.kind && (a.title ?? '') === (b.title ?? '');

/** What the game master has to look at after a phase began: an ability the block before didn't have, or had otherwise. */
export function changeOf(before: Pick<MonsterData, 'groups'>, group: Group, entry: Entry): 'new' | 'changed' | null {
  const entries = before.groups.filter((other) => sameBox(other, group)).flatMap((other) => other.entries);
  if (entries.some((other) => other.name === entry.name && other.text === entry.text)) return null;
  const named = Boolean(entry.name) && entries.some((other) => plain(other.name) === plain(entry.name));
  return named ? 'changed' : 'new';
}
