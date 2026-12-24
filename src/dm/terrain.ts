// Terrain: what the place itself does on an initiative count ("Rising water, on 20, every round"). It is a reminder, not
// a turn: a thin line in the order, and its text above the stat block once the turn has passed its count, until the
// game master is done with it. Everyone with the same count acts first, as with lair actions.

export const TERRAIN_WHEN = ['every', 'from', 'once'] as const;
export type TerrainWhen = (typeof TERRAIN_WHEN)[number];

export interface Terrain {
  id: string;
  name: string;
  /** The initiative count it comes on. */
  at: number;
  /** Every round, from `round` on, or once in `round`. */
  when: TerrainWhen;
  round: number;
  /** What happens. */
  text: string;
}

/** What the fight's order needs to have for this; null is a number not typed in: last, below any count. */
type Order = readonly { initiative: number | null }[];
interface Moment {
  round: number;
  /** The index in the order of whoever has the turn. */
  turn: number;
}

/** The count of lair actions, where most of them come. */
const LAIR_COUNT = 20;
/** The counts and rounds the editor and a file take. */
export const TERRAIN_LIMITS = { count: 99, round: 99 } as const;

export const newTerrain = (id: string, name: string): Terrain => ({
  id,
  name,
  at: LAIR_COUNT,
  when: 'every',
  round: 1,
  text: '',
});

const happensIn = (terrain: Terrain, round: number): boolean =>
  terrain.when === 'every' || (terrain.when === 'from' ? round >= terrain.round : round === terrain.round);

/** Whether it comes in this round or a later one: only what happens once is over at some point. */
export const stillComes = (terrain: Terrain, round: number): boolean =>
  terrain.when !== 'once' || terrain.round >= round;

/** How many of the order act before it: everyone with its count or a higher one. */
const placeOf = (terrain: Terrain, order: Order): number =>
  order.filter((c) => c.initiative !== null && c.initiative >= terrain.at).length;

const highestFirst = (list: readonly Terrain[]): Terrain[] => [...list].sort((a, b) => b.at - a.at);

/** The effects whose line stands right before the order's row `index`; after the last row for the order's length. */
export const linesAt = (list: readonly Terrain[], order: Order, index: number): Terrain[] =>
  highestFirst(list).filter((terrain) => placeOf(terrain, order) === index);

/**
 * What a turn brings up: every count between the one who had the turn and the one who has it now. A new round first
 * finishes the old one (a count below everyone ends the round it was in), then starts from the top. `early`: what came in
 * a round already though its count lies ahead again, because the order changed.
 */
export function comesUp(
  list: readonly Terrain[],
  order: Order,
  from: Moment,
  to: Moment,
  early?: { round: number; ids: readonly string[] },
): Terrain[] {
  const passed = (round: number, after: number, upTo: number): Terrain[] =>
    highestFirst(list).filter((terrain) => {
      const place = placeOf(terrain, order);
      const came = early?.round === round && early.ids.includes(terrain.id);
      return !came && happensIn(terrain, round) && place > after && place <= upTo;
    });
  if (from.round === to.round) return passed(to.round, from.turn, to.turn);
  return [...passed(from.round, from.turn, order.length), ...passed(to.round, -1, to.turn)];
}

/** The counts of this round that lie behind whoever has the turn. */
export const linesPassed = (list: readonly Terrain[], order: Order, { round, turn }: Moment): Terrain[] =>
  highestFirst(list).filter((terrain) => happensIn(terrain, round) && placeOf(terrain, order) <= turn);

/** What is up when a fight begins: the counts above the first to act. */
export const startsWith = (list: readonly Terrain[], order: Order): Terrain[] =>
  comesUp(list, order, { round: 0, turn: order.length }, { round: 1, turn: 0 });
