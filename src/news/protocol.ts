// What an open page asks the sync service every few seconds, in one request: the player's hand-outs, their "Your
// turn", and whether the Lager on screen changed. Shared by the service (server/news.ts), its stand-in
// (test/fake-sync.ts) and the app.
import type { Offer } from '../offers/protocol.ts';
import type { TurnNews } from '../turns/protocol.ts';

/** GET /news?lager=…: this value asks about the Lager of the player's first campaign, a number about that campaign's. */
export const FIRST_CAMPAIGN = 'first';

/** GET /news. */
export interface News {
  offers: Offer[];
  turns: TurnNews[];
  /**
   * Only when asked for: the version the campaign's Lager is at, or null when the player isn't in that campaign. Only
   * the version, so the answer stays small: a page that has an older one then reads the Lager itself.
   */
  lager?: number | null;
}
