// Which hand-out window a device shows, worked out from the service's list. Pure, so the order of the windows can be
// tested without a page: the offers.svelte.ts store reads the list, OfferLayer.svelte draws what this picks.
import type { CharacterMeta } from '../store/characters.ts';
import type { Offer, OfferReply, OfferState } from './protocol.ts';

/** A window the player is asked to look at, and for which offer. */
export type OfferWindow =
  | { kind: 'answer'; offer: Offer }
  | { kind: 'roll'; offer: Offer }
  | { kind: 'won'; offer: Offer }
  | { kind: 'decide'; offer: Offer }
  | { kind: 'result'; offer: Offer };

/**
 * A window closed with Later or ✕ while the player still owes something there (an answer, a roll, a character to
 * put the item in, the game master's call) comes back after this long, so a hand-out isn't forgotten until a reload.
 */
export const REMIND_MS = 2 * 60 * 1000;

/** States in which an offer still waits for someone. */
const RUNNING: readonly OfferState[] = ['open', 'contested', 'rolling', 'won'];

export const running = (offer: Offer): boolean => RUNNING.includes(offer.state);

/** This player's answer to an offer, when they were asked. */
export const replyOf = (offer: Offer, player: string): OfferReply | undefined =>
  offer.replies.find((reply) => reply.player === player);

/**
 * Each step of an offer once: a window closed with Later stays closed for this step (REMIND_MS aside). The winner
 * putting the item into a character is no news to the others: they heard who got it when it was won.
 */
export const stepKey = (offer: Offer): string =>
  `${offer.id}:${offer.state === 'taken' ? 'won' : offer.state}:${offer.round}`;

/** How many of those asked have answered. */
export const answered = (offer: Offer): number => offer.replies.filter((reply) => reply.answer !== null).length;

export const wanting = (offer: Offer): OfferReply[] => offer.replies.filter((reply) => reply.answer === 'want');

interface Seen {
  /** Steps closed with Later or Close (stepKey). */
  closed: ReadonlySet<string>;
  /** Offers this device saw while they still ran: only those show how they ended. */
  followed: ReadonlySet<number>;
}

/**
 * Whether an offer still waits for this player: their answer, their roll, a character to put the item in, or the game
 * master's call. In a roll-off a player who rolled only waits for the others.
 */
export function owes(offer: Offer, player: string, leads: (campaign: number) => boolean): boolean {
  const reply = replyOf(offer, player);
  if (offer.state === 'open') return reply?.answer === null;
  if (offer.state === 'rolling') return Boolean(reply?.rolling) && reply?.roll === null;
  if (offer.state === 'won') return offer.winner === player;
  return offer.state === 'contested' && leads(offer.campaign);
}

/**
 * The one window to show now, most urgent first: a roll-off the player is in, an answer they owe, an item they won, the
 * game master's call when several want it, and how an offer the player wanted ended. Null when nothing waits.
 */
export function nextWindow(
  offers: readonly Offer[],
  player: string,
  leads: (campaign: number) => boolean,
  seen: Seen,
): OfferWindow | null {
  const fresh = offers.filter((offer) => !seen.closed.has(stepKey(offer)));
  const mine = (offer: Offer) => replyOf(offer, player);
  // Still shown once rolled, with everyone's rolls, until the roll-off ends.
  const roll = fresh.find((offer) => offer.state === 'rolling' && mine(offer)?.rolling);
  if (roll) return { kind: 'roll', offer: roll };
  const answer = fresh.find((offer) => offer.state === 'open' && mine(offer)?.answer === null);
  if (answer) return { kind: 'answer', offer: answer };
  const won = fresh.find((offer) => offer.state === 'won' && offer.winner === player);
  if (won) return { kind: 'won', offer: won };
  const decide = fresh.find((offer) => offer.state === 'contested' && leads(offer.campaign));
  if (decide) return { kind: 'decide', offer: decide };
  const result = fresh.find(
    (offer) =>
      seen.followed.has(offer.id) &&
      mine(offer)?.answer === 'want' &&
      offer.winner !== player &&
      // Without a winner (they left the campaign) there is nobody to name.
      (offer.state === 'lager' || (['won', 'taken'].includes(offer.state) && offer.winner !== null)),
  );
  return result ? { kind: 'result', offer: result } : null;
}

/**
 * The characters a won item can go into: those that play in the offer's campaign (a character with no campaign set
 * plays in the player's first one). When none does, every character but those set to play in no campaign.
 */
export function charactersFor(
  offer: Pick<Offer, 'campaign'>,
  characters: readonly CharacterMeta[],
  firstCampaign: number | null,
): { list: CharacterMeta[]; inCampaign: boolean } {
  const campaignOf = (meta: CharacterMeta) => meta.campaign ?? firstCampaign;
  const inCampaign = characters.filter((meta) => campaignOf(meta) === offer.campaign);
  if (inCampaign.length) return { list: inCampaign, inCampaign: true };
  return { list: characters.filter((meta) => meta.campaign !== 'none'), inCampaign: false };
}
