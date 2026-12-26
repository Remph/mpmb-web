// "Reload" for a new version of the app: only once everything is stored. A plain location.reload() ends the page at
// once, and with it what the engine is still working out, a number still in its box, or an item halfway between the
// sheet and the Lager.
import { leave } from './leave.svelte.ts';
import { typing } from './typed.svelte.ts';

/** Waits until a part of the app has stored all it holds; false when something couldn't be. */
type Stored = () => Promise<boolean>;

/**
 * A page still here this long (ms) after the reload began isn't going any more (the browser's Stop): the service worker
 * answers with the stored page after PAGE_WAIT_MS at the latest (offline/sw.ts).
 */
const GOING_MS = 10_000;

export class SafeReload {
  /**
   * `unsaved`: something couldn't be stored, and a reload would lose it. The player decides. `going`: all is stored, and
   * the page waits for the new one, seconds on a slow line. It takes nothing more then (NewVersionBar), because the
   * engine wouldn't get done with it.
   */
  state: 'idle' | 'saving' | 'unsaved' | 'going' = $state('idle');
  private readonly parts: Stored[] = [];
  private readonly moves = new Set<Promise<unknown>>();
  /** Counts the tries: one the player gave up mustn't reload the page later. */
  private turn = 0;

  constructor(private readonly go: () => void = () => location.reload()) {}

  /** A part of the app to ask before each reload. */
  asks(stored: Stored): void {
    this.parts.push(stored);
  }

  /** Work in several steps that a reload in between would leave half done. */
  async during<T>(work: Promise<T>): Promise<T> {
    this.moves.add(work);
    try {
      return await work;
    } finally {
      this.moves.delete(work);
    }
  }

  /** Stores everything, then reloads. `anyway`: also when something can't be stored, which the player has read. */
  async reload(anyway = false): Promise<void> {
    if (this.state === 'saving' || this.state === 'going') return;
    // The monster editor keeps nothing by itself: its own question comes first, and its answer leads back here.
    if (leave.asks(() => void this.reload(anyway))) return;
    const mine = ++this.turn;
    this.state = 'saving';
    const stored = await this.store();
    if (mine !== this.turn) return;
    if (!stored && !anyway) {
      this.state = 'unsaved';
      return;
    }
    this.state = 'going';
    this.go();
    setTimeout(() => {
      if (mine === this.turn) this.state = 'idle';
    }, GOING_MS);
  }

  /** The player goes on without the reload. */
  giveUp(): void {
    this.turn += 1;
    this.state = 'idle';
  }

  private async store(): Promise<boolean> {
    let stored: boolean;
    do {
      typing.flush();
      await Promise.allSettled(this.moves);
      stored = (await Promise.all(this.parts.map((part) => part()))).every(Boolean);
      // The player may have typed on, or moved something, while the rest was stored.
    } while (stored && (typing.waits || this.moves.size > 0));
    return stored;
  }
}

export const safeReload = new SafeReload();
