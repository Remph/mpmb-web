// Type-checked with the app's settings (tsconfig.test.json): it runs in the page, not in Node.
// Slow mode's part in the page (`pnpm e2e:slow`, see playwright.slow.config.ts). It runs before the app's own script
// and makes the browser as slow as the deploy's runner, where the flaky tests showed up and the local runs passed:
//
// - Storage: every IndexedDB database the page opens tells the app it is open late (the characters, the DM's).
//   The app shows its start page until then, and loads run on while the user already taps.
// - Engine: every answer of the engine worker reaches the app late, in order. MPMB's numbers (to hit, AC, counts)
//   come after the app's own quick write of a pick, and a tap in between reads stale data or misses a moving row.
//
// Each delay is drawn anew between none and its maximum, so repeated runs try different orders: a race shows as a
// test that fails in some runs. The maxima come from `window.__MPMB_SLOW__`, which the build's plugin
// (e2e/slow-mode/plugin.ts) writes in front of this script.

interface SlowSettings {
  /** Most milliseconds an IndexedDB database waits before it says it is open. */
  storageMs: number;
  /** Most milliseconds an answer of the engine worker waits before the app gets it. */
  engineMs: number;
}

const settings = (window as unknown as { __MPMB_SLOW__: SlowSettings }).__MPMB_SLOW__;

/** A delay between 0 and `most` milliseconds. */
const someOf = (most: number): number => Math.random() * most;

// Storage. The app listens for 'success' with addEventListener (src/store/characters.ts, src/dm/store.ts); onsuccess
// is covered too, so a change there doesn't quietly turn slow mode off. The database is open at once underneath; only
// the news comes late, as when a slow disk opens it.
const realOpen = IDBFactory.prototype.open;
IDBFactory.prototype.open = function (this: IDBFactory, name: string, version?: number): IDBOpenDBRequest {
  const request = realOpen.call(this, name, version);
  const wait = someOf(settings.storageMs);
  const later =
    (fn: (event: Event) => void) =>
    (event: Event): void => {
      setTimeout(() => fn.call(request, event), wait);
    };
  const add = request.addEventListener.bind(request);
  request.addEventListener = ((
    type: string,
    fn: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ) => {
    if (!fn) return;
    if (type !== 'success') return add(type, fn, options);
    const call = typeof fn === 'function' ? fn : (event: Event) => fn.handleEvent(event);
    return add(type, later(call), options);
  }) as typeof request.addEventListener;
  Object.defineProperty(request, 'onsuccess', {
    set(fn: ((event: Event) => void) | null) {
      if (fn) add('success', later(fn));
    },
    get: () => null,
  });
  return request;
};

// Engine. The app's worker (src/worker/start.ts) is a plain Worker made from a blob, and the app hears it through
// onmessage. Each answer gets its own delay, but never overtakes the one before: the app counts on their order.
const slowWorker = (RealWorker: typeof Worker): typeof Worker =>
  class SlowWorker extends RealWorker {
    /** When the last answer is let through, in performance.now() time. */
    private last = 0;
    /** Set by terminate(): a real worker's answers still on their way are dropped then, so these are too. */
    private ended = false;

    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options);
    }

    /** Answers on their way, oldest first, each with the time it may reach the app. */
    private queue: { at: number; deliver: () => void }[] = [];

    private delayed(fn: (event: MessageEvent) => void): (event: MessageEvent) => void {
      return (event) => {
        const now = performance.now();
        this.last = Math.max(this.last, now + someOf(settings.engineMs));
        this.queue.push({ at: this.last, deliver: () => fn.call(this, event) });
        if (this.queue.length === 1) this.drain();
      };
    }

    /**
     * Lets the oldest answer through once its time has come, then the next. One timer at a time, not one per answer:
     * the browser may run two timers that are due within a millisecond of each other the wrong way round (setTimeout
     * rounds its delay), and then an answer overtook the one before it (a dialog's "closed" after the next dialog).
     */
    private drain(): void {
      const first = this.queue[0];
      if (!first) return;
      setTimeout(
        () => {
          this.queue.shift();
          if (!this.ended) first.deliver();
          this.drain();
        },
        Math.max(0, first.at - performance.now()),
      );
    }

    set onmessage(fn: ((event: MessageEvent) => void) | null) {
      this.current = fn ? this.delayed(fn) : null;
      // Through the browser's own onmessage as it is now, not addEventListener: a test that holds the answers back
      // (e2e/hold-answers.ts) has put itself in there, and would hold nothing in slow mode otherwise.
      Object.getOwnPropertyDescriptor(RealWorker.prototype, 'onmessage')?.set?.call(this, this.current);
    }

    get onmessage(): ((event: MessageEvent) => void) | null {
      return this.current;
    }

    private current: ((event: MessageEvent) => void) | null = null;

    terminate(): void {
      this.ended = true;
      super.terminate();
    }
  };
window.Worker = slowWorker(window.Worker);
// The app starts it from a hidden frame, which has a Worker of its own. Capturing, so this comes before the app's onload.
document.addEventListener(
  'load',
  (event) => {
    const inside = event.target instanceof HTMLIFrameElement ? event.target.contentWindow : null;
    if (inside) Object.assign(inside, { Worker: slowWorker((inside as Window & typeof globalThis).Worker) });
  },
  true,
);

// For the check that slow mode is on (e2e/slow-mode/active.slow.ts).
document.documentElement.dataset.slowMode = `${settings.storageMs}/${settings.engineMs}`;
