// Hand-outs ("offers"): the game master offers an item to a campaign's players, who answer Want or Pass on their own
// devices. One Want takes it; several go to the game master, who picks one or starts a roll-off; nobody's Want puts it
// in the campaign's Lager. The winner then puts it into one of their characters.
//
// What the service (server/offers.ts), its stand-in (test/fake-sync.ts) and the app (src/offers/) share: the types,
// the limits, and `settle`, the one rule for what an offer's answers lead to, so the three can't disagree. Nothing
// but types, constants and pure functions: esbuild bundles it into the service as it is.
import type { Rarity } from '../lager/protocol.ts';

/**
 * open: waiting for answers. contested: everyone answered and several want it; the game master picks or starts a
 * roll-off. rolling: those who want it roll a d20, the highest takes it. won: one player has it and puts it into a
 * character (then taken); with no winner, they left the campaign and the game master ends it. lager: nobody wanted it,
 * it is in the Lager. cancelled: the game master took it back.
 */
export type OfferState = 'open' | 'contested' | 'rolling' | 'won' | 'taken' | 'lager' | 'cancelled';

export type OfferAnswer = 'want' | 'pass';

/** One asked player's answer, and their roll in a roll-off (null before they rolled, or when not rolling). */
export interface OfferReply {
  player: string;
  answer: OfferAnswer | null;
  roll: number | null;
  /** Still in the roll-off: wanted it and, after a tie, tied for the highest. */
  rolling: boolean;
}

export interface Offer {
  id: number;
  campaign: number;
  name: string;
  rarity: Rarity | '';
  note: string;
  /** The game master who offered it. */
  by: string;
  /** Given to one player (theirs at once, state won), or null when offered to everyone in the campaign. */
  to: string | null;
  state: OfferState;
  winner: string | null;
  /** Which roll-off round: a tie starts the next one for those who tied. */
  round: number;
  created: number;
  updated: number;
  replies: OfferReply[];
}

/** As long as a Lager item's name and note, since an offer nobody wants becomes one. */
const NAME_MAX = 80;
const NOTE_MAX = 4000;
/** Offers a campaign may have waiting at once: a stuck device can't fill the table. */
const OPEN_MAX = 20;
/**
 * Won items of a campaign that nobody has put into a character yet, counted for WON_COUNTS_MS: few enough to read every
 * few seconds. Older ones don't count, or a group that never puts its items away could hand out nothing any more one
 * day: the game master ends a hand-out from its fight's loot pile, and that fight is long gone.
 */
const WON_MAX = 100;
export const WON_COUNTS_MS = 30 * 24 * 60 * 60 * 1000;

export const OFFER_LIMITS = { name: NAME_MAX, note: NOTE_MAX, open: OPEN_MAX, won: WON_MAX } as const;

/** The die of a roll-off. */
export const ROLL_SIDES = 20;

/** How long a finished offer stays in the list, so every device sees how it ended. */
export const OFFER_KEEP_MS = 3_600_000;

/**
 * What the answers lead to: after an answer or a roll, and after someone asked left the campaign (their reply is gone
 * then, so a contested offer can come down to one Want, or a roll-off to one player). Decided offers stay as they are.
 */
export function settle(
  offer: Pick<Offer, 'state'>,
  replies: readonly OfferReply[],
): { state: OfferState; winner: string | null; nextRound: string[] | null } {
  if (offer.state === 'open' || offer.state === 'contested') {
    if (replies.some((reply) => reply.answer === null)) return { state: 'open', winner: null, nextRound: null };
    const wants = replies.filter((reply) => reply.answer === 'want');
    if (!wants.length) return { state: 'lager', winner: null, nextRound: null };
    const [only] = wants;
    if (wants.length === 1 && only) return { state: 'won', winner: only.player, nextRound: null };
    return { state: 'contested', winner: null, nextRound: null };
  }
  if (offer.state !== 'rolling') return { state: offer.state, winner: null, nextRound: null };
  const rolling = replies.filter((reply) => reply.rolling);
  const [last] = rolling;
  if (!last) return { state: 'lager', winner: null, nextRound: null };
  // Nobody left to roll against.
  if (rolling.length === 1) return { state: 'won', winner: last.player, nextRound: null };
  if (rolling.some((reply) => reply.roll === null)) return { state: 'rolling', winner: null, nextRound: null };
  const best = Math.max(...rolling.map((reply) => reply.roll ?? 0));
  const top = rolling.filter((reply) => reply.roll === best);
  const [first] = top;
  if (top.length === 1 && first) return { state: 'won', winner: first.player, nextRound: null };
  // A tie: those who tied roll again, the others are out.
  return { state: 'rolling', winner: null, nextRound: top.map((reply) => reply.player) };
}
