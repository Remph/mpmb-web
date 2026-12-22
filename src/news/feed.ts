// The page's one question to the sync service, "anything new?": every few seconds while the page is shown, for the
// hand-outs, "Your turn" and the open Lager together. Each of them keeps its own list and its own rules for what an
// answer means (OfferStore, TurnStore, LagerStore); this only keeps the time and makes one request out of theirs.
import type { SyncApi } from '../sync/api.ts';
import type { News } from './protocol.ts';

const DEFAULT_POLL_MS = 5_000;

/** The wait between two reads: `setting` in milliseconds, or the normal pace when it is missing or no positive number. */
export function pollMs(setting: string | undefined): number {
  const ms = Number(setting);
  return ms > 0 && Number.isFinite(ms) ? ms : DEFAULT_POLL_MS;
}

/**
 * How often an open page asks: a change shows on the other devices within about this long. The browser tests' build
 * sets `VITE_POLL_MS` (playwright.config.ts), so they don't sit out the wait. Never set for the site.
 */
export const POLL_MS = pollMs(import.meta.env.VITE_POLL_MS as string | undefined);

/** A store the feed keeps fresh. */
export interface Watched {
  /** Reads now, when it starts to be watched. */
  refresh(): Promise<unknown>;
  /** The clock's read: not behind one still waiting for its answer, or they pile up on a bad line. */
  look(): void;
}

export class NewsFeed {
  /** The stores being watched, and by how many places each. */
  private readonly watched = new Map<Watched, number>();
  private timer: ReturnType<typeof setInterval> | null = null;
  /** The request about to go out: whoever asks before it does shares it. */
  private next: { lager: number | null | undefined; answer: Promise<News> } | null = null;

  constructor(private readonly api: Pick<SyncApi, 'news'>) {}

  /**
   * One read. Everyone who asks in the same moment (the clock's tick, a page that opens) gets the same one. `lager`
   * also asks for the version of that campaign's Lager (null: the player's first campaign); the page shows one
   * Lager, so only one of those who share a read names it.
   */
  read(lager?: number | null): Promise<News> {
    if (this.next) {
      if (lager !== undefined) this.next.lager = lager;
      return this.next.answer;
    }
    const send = async (): Promise<News> => {
      await Promise.resolve();
      this.next = null;
      return this.api.news(next.lager);
    };
    const next = { lager, answer: send() };
    this.next = next;
    return next.answer;
  }

  /** Keeps a store fresh while the caller is shown; returns the function that stops that. */
  watch(store: Watched): () => void {
    const places = this.watched.get(store) ?? 0;
    this.watched.set(store, places + 1);
    if (!places) void store.refresh();
    this.timer ??= setInterval(() => {
      // A tab in the background doesn't need fresh news; it reads again when it is shown.
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      [...this.watched.keys()].forEach((each) => each.look());
    }, POLL_MS);
    let stopped = false;
    return () => {
      if (stopped) return;
      stopped = true;
      const left = (this.watched.get(store) ?? 1) - 1;
      if (left) this.watched.set(store, left);
      else this.watched.delete(store);
      if (this.watched.size || !this.timer) return;
      clearInterval(this.timer);
      this.timer = null;
    };
  }
}
