// "Reload" for a new version of the app: only once everything is stored. A plain location.reload() ends the page at
// once, and with it what the engine is still working out, a number still in its box, or an item halfway between the
// sheet and the Lager.
import { leave } from './leave.svelte.ts';
import { typing } from './typed.svelte.ts';

/** Waits until a part of the app has stored all it holds; false when something couldn't be. */
type Stored = () => Promise<boolean>;

export class SafeReload {
  /** `unsaved`: something couldn't be stored, and a reload would lose it. The player decides. */
  state: 'idle' | 'saving' | 'unsaved' = $state('idle');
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

  /** Stores everything, then reloads. After `unsaved` it tries once more and reloads either way. */
  async reload(): Promise<void> {
    if (this.state === 'saving') return;
    // The monster editor keeps nothing by itself: its own question comes first, and its answer leads back here.
    if (leave.asks(() => void this.reload())) return;
    const anyway = this.state === 'unsaved';
    const mine = ++this.turn;
    this.state = 'saving';
    const stored = await this.store();
    if (mine !== this.turn) return;
    this.state = stored ? 'idle' : 'unsaved';
    if (stored || anyway) this.go();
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
