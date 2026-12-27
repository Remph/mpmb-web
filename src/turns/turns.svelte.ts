// "Your turn" as this page keeps it. A player's device reads its news every few seconds while a sync code is set (a
// fight can start at any moment); the game master's device sends whose turn it is after each turn, one request at a
// time and only the newest, so quick taps on Next can't land in the wrong order.
import { NewsFeed } from '../news/feed.ts';
import { safeReload } from '../reload.svelte.ts';
import { SyncOffline, type SyncApi } from '../sync/api.ts';
import type { TurnNews, TurnSend } from './protocol.ts';

/** How the last send went: on its way, there, no answer, or refused (no longer the campaign's game master). */
export type TurnSent = 'sending' | 'sent' | 'offline' | 'refused';

interface Wanted {
  campaign: number;
  /**
   * The turn's fight, by id; never sent. Two fights of the same party can begin with the same turn, and the end between
   * them may have gone out from another tab: the second one's would count as there already.
   */
  fight: string | null;
  /** null: the fight ended. */
  turn: TurnSend | null;
}

const keyOf = (wanted: Wanted): string => JSON.stringify(wanted);

export class TurnStore {
  /** This player's news, one per campaign; empty while nobody's fight names them. */
  news: TurnNews[] = $state([]);
  /** The game master's last send, or null before any. */
  sent: TurnSent | null = $state(null);

  private of: string | null = null;
  /** By campaign: the newest turn to send, and the last one the service has. */
  private readonly wanted = new Map<number, Wanted>();
  private readonly done = new Map<number, string>();
  private sending = false;
  /** Reads on their way. */
  private reading = 0;

  constructor(
    private readonly api: SyncApi,
    /** The player's name, or null without a sync code. */
    readonly player: () => string | null,
    private readonly feed = new NewsFeed(api),
  ) {}

  async refresh(): Promise<void> {
    const player = this.player();
    if (player !== this.of) this.news = [];
    this.of = player;
    if (player === null) return;
    this.reading += 1;
    try {
      const { turns } = await this.feed.read();
      if (this.player() !== player) return;
      this.news = turns;
    } catch {
      // Offline for a moment: the bar keeps what it showed, and the next read tries again.
      return;
    } finally {
      this.reading -= 1;
    }
    // The service answers again: a turn, or a fight's end, that didn't get through goes out now. Without this the
    // players' bars show the old turn until the next one, or for hours once the fight is over.
    if (this.sent === 'offline') await this.flush();
  }

  /** The clock's read: not behind one still waiting for its answer, or they pile up on a bad line. */
  look(): void {
    if (!this.reading) void this.refresh();
  }

  /** Keeps the news fresh while the caller is shown; returns the function that stops that. */
  watch(): () => void {
    return this.feed.watch(this);
  }

  /** The game master's fight (its id) after a turn; a turn of it the service already has isn't sent again. */
  send(campaign: number, fight: string, turn: TurnSend): Promise<void> {
    return this.push({ campaign, fight, turn });
  }

  /** The fight ended: the players' bars go away. */
  end(campaign: number): Promise<void> {
    return this.push({ campaign, fight: null, turn: null });
  }

  /**
   * Another tab changed the fight, and sends its turns itself: which one the service has is unknown here from now on,
   * and one still waiting here is older than the other tab's. Without this, "Back" to the turn sent last from here, or
   * the end of a second fight, would count as there already and never go out.
   * `at`: where that tab's turns go (Fight.turnsAt). A fight's end that still waits for another campaign stays: that tab
   * sends nothing there, and the players' bars would never go.
   */
  forget(at: number | 'unknown' | null = 'unknown'): void {
    // Only one that still waits: an end the service has already would count as new without its mark, and go out again.
    const staying = [...this.wanted.values()].filter(
      (wanted) => !wanted.turn && at !== 'unknown' && wanted.campaign !== at && !this.isDone(wanted),
    );
    this.done.clear();
    this.wanted.clear();
    staying.forEach((wanted) => this.wanted.set(wanted.campaign, wanted));
    if (!this.sending && !staying.length) this.sent = null;
  }

  private push(wanted: Wanted): Promise<void> {
    this.wanted.set(wanted.campaign, wanted);
    // Back to the turn the service still has, after it refused the one between: nothing to send, all is well again.
    if (!this.sending && this.isDone(wanted)) this.sent = 'sent';
    return this.flush();
  }

  /** A reload waits for it: nothing sends a fight's end again after one. */
  private flush(): Promise<void> {
    return safeReload.during(this.sendAll());
  }

  private async sendAll(): Promise<void> {
    if (this.sending) return;
    this.sending = true;
    try {
      for (let next = this.waiting(); next; next = this.waiting()) {
        const key = keyOf(next);
        this.sent = 'sending';
        try {
          if (next.turn) await this.api.sendTurn(next.campaign, next.turn);
          else await this.api.endTurns(next.campaign);
          // Forgotten meanwhile (forget): another tab's turn may have arrived after this one.
          if (this.wanted.has(next.campaign)) this.done.set(next.campaign, key);
          this.sent = 'sent';
        } catch (error) {
          const newest = keyOf(this.wanted.get(next.campaign) ?? next) === key;
          if (error instanceof SyncOffline) {
            this.sent = 'offline';
            // It may have arrived all the same (only its answer got lost), so what the service has is unknown now:
            // going back to the turn before must send that one again.
            this.done.delete(next.campaign);
            // Tried again by the next read that gets through, or with the next turn.
            if (newest) break;
          } else {
            this.sent = 'refused';
            // The same turn would be refused again: forgotten, or a campaign this player no longer leads would hold
            // up every turn of the next one.
            if (newest) this.wanted.delete(next.campaign);
          }
        }
      }
    } finally {
      this.sending = false;
    }
  }

  /** A campaign whose newest turn the service doesn't have yet. */
  private waiting(): Wanted | undefined {
    return [...this.wanted.values()].find((wanted) => !this.isDone(wanted));
  }

  /** Whether the service has it already, as far as this tab knows. */
  private isDone(wanted: Wanted): boolean {
    return this.done.get(wanted.campaign) === keyOf(wanted);
  }
}
