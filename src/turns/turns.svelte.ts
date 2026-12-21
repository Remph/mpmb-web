// "Your turn" as this page keeps it. A player's device reads its news every few seconds while a sync code is set (a
// fight can start at any moment); the game master's device sends whose turn it is after each turn, one request at a
// time and only the newest, so quick taps on Next can't land in the wrong order.
import { LAGER_POLL_MS } from '../lager/lager.svelte.ts';
import { SyncOffline, type SyncApi } from '../sync/api.ts';
import type { TurnNews, TurnSend } from './protocol.ts';

/** How the last send went: on its way, there, no answer, or refused (no longer the campaign's game master). */
export type TurnSent = 'sending' | 'sent' | 'offline' | 'refused';

interface Wanted {
  campaign: number;
  /** null: the fight ended. */
  turn: TurnSend | null;
}

const keyOf = (wanted: Wanted): string => JSON.stringify(wanted);

export class TurnStore {
  /** This player's news, one per campaign; empty while nobody's fight names them. */
  news: TurnNews[] = $state([]);
  /** The game master's last send, or null before any. */
  sent: TurnSent | null = $state(null);

  private watchers = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private of: string | null = null;
  /** By campaign: the newest turn to send, and the last one the service has. */
  private readonly wanted = new Map<number, Wanted>();
  private readonly done = new Map<number, string>();
  private sending = false;

  constructor(
    private readonly api: SyncApi,
    /** The player's name, or null without a sync code. */
    readonly player: () => string | null,
  ) {}

  async refresh(): Promise<void> {
    const player = this.player();
    if (player !== this.of) this.news = [];
    this.of = player;
    if (player === null) return;
    try {
      const news = await this.api.turns();
      if (this.player() === player) this.news = news;
    } catch {
      // Offline for a moment: the bar keeps what it showed, and the next read tries again.
    }
  }

  /** Keeps the news fresh while the caller is shown; returns the function that stops that. */
  watch(): () => void {
    this.watchers += 1;
    if (this.watchers === 1) {
      void this.refresh();
      this.timer = setInterval(() => {
        if (typeof document === 'undefined' || document.visibilityState === 'visible') void this.refresh();
      }, LAGER_POLL_MS);
    }
    let stopped = false;
    return () => {
      if (stopped) return;
      stopped = true;
      this.watchers -= 1;
      if (this.watchers === 0 && this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    };
  }

  /** The game master's fight after a turn; a turn the service already has isn't sent again. */
  send(campaign: number, turn: TurnSend): Promise<void> {
    return this.push({ campaign, turn });
  }

  /** The fight ended: the players' bars go away. */
  end(campaign: number): Promise<void> {
    return this.push({ campaign, turn: null });
  }

  private async push(wanted: Wanted): Promise<void> {
    this.wanted.set(wanted.campaign, wanted);
    if (this.sending) return;
    this.sending = true;
    try {
      for (let next = this.waiting(); next; next = this.waiting()) {
        const key = keyOf(next);
        this.sent = 'sending';
        try {
          if (next.turn) await this.api.sendTurn(next.campaign, next.turn);
          else await this.api.endTurns(next.campaign);
          this.done.set(next.campaign, key);
          this.sent = 'sent';
        } catch (error) {
          this.sent = error instanceof SyncOffline ? 'offline' : 'refused';
          // Tried again with the next turn; nothing newer for this campaign is waiting, so stop here.
          if (keyOf(this.wanted.get(next.campaign) ?? next) === key) break;
        }
      }
    } finally {
      this.sending = false;
    }
  }

  /** A campaign whose newest turn the service doesn't have yet. */
  private waiting(): Wanted | undefined {
    return [...this.wanted.values()].find((wanted) => this.done.get(wanted.campaign) !== keyOf(wanted));
  }
}
