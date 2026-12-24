// "Your turn" from the game master's side: what the fight screen sends after each turn, worked out from the fight and
// who plays whom. Pure, so the tests read it without a service.
import { nextUp, type Combatant, type Fight } from '../dm/encounter.ts';
import { TURN_LIMITS, type TurnSend } from './protocol.ts';

/** Party name (as the fight screen shows it) to player name; a name nobody plays is missing or ''. */
export type Cast = Record<string, string>;

/**
 * "Nobody" picked by hand under "Who plays whom". A stored '' isn't that: it also stood for every name nobody had
 * picked anything for yet. No player's name is a space, so an older version of the app takes it for nobody as well.
 */
export const NOBODY = ' ';

/** The player a combatant stands for: only party members, and only those somebody plays. */
const playerOf = (combatant: Combatant | undefined, cast: Cast): string | null =>
  combatant?.kind === 'player' && Object.hasOwn(cast, combatant.name) && cast[combatant.name]
    ? cast[combatant.name]!
    : null;

/** The service refuses a longer name, and with it the whole turn. */
const nameOf = (combatant: Combatant | undefined): string => (combatant?.name ?? '').slice(0, TURN_LIMITS.name);

/** Whose turn it is and who is next, as the players' devices learn it. */
export function turnToSend(fight: Fight, cast: Cast): TurnSend {
  const current = fight.order[fight.turn];
  const next = nextUp(fight);
  const after = next && next.key !== current?.key ? next : undefined;
  return {
    round: fight.round,
    now: playerOf(current, cast),
    nowName: nameOf(current),
    next: playerOf(after, cast),
    nextName: nameOf(after),
  };
}

/**
 * Who plays whom, filled in where the game master hasn't said: a character from Sync is its player's (`known`), and a
 * party name that is also a player's name (any case) is that player. The rest stay nobody's. `saved` holds only what
 * was picked by hand (NOBODY for nobody); '' in it counts as not picked.
 */
export function castFor(party: readonly string[], players: readonly string[], saved: Cast, known: Cast = {}): Cast {
  return Object.fromEntries(
    party.map((name) => {
      const said = [saved, known].find((cast) => Object.hasOwn(cast, name) && cast[name]);
      if (said) return [name, players.includes(said[name]!) ? said[name]! : ''];
      return [name, players.find((player) => player.toLowerCase() === name.toLowerCase()) ?? ''];
    }),
  );
}
