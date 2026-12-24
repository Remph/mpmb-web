// Leaving a page that holds something typed and not saved (the monster editor): the page stays and asks first, whichever
// way the player leaves, by its own links, the top bar's or the browser's Back. The address has changed by the time the
// app hears of it, so it is put back, and gone to again when the player says so.

/** The page's address and history, a stand-in in tests. */
interface Place {
  get: () => string;
  /** Shows an address again without going anywhere. */
  put: (address: string) => void;
  go: (address: string) => void;
}

const browser: Place = {
  get: () => location.hash,
  put: (address) => history.pushState(null, '', address),
  go: (address) => (location.hash = address),
};

export class Leave {
  /** The address the player wanted to go to, while the page asks; null otherwise. */
  asked: string | null = $state(null);
  private guarded: { here: string; unsaved: () => boolean } | null = null;

  constructor(private readonly place: Place = browser) {}

  /** Guards the page at the current address while it is shown; returns the function that ends that. */
  guard(unsaved: () => boolean): () => void {
    const guarded = { here: this.place.get(), unsaved };
    this.guarded = guarded;
    return () => {
      if (this.guarded !== guarded) return;
      this.guarded = null;
      this.asked = null;
    };
  }

  /** Whether the page shown holds something typed and not saved. */
  get unsaved(): boolean {
    return this.guarded?.unsaved() ?? false;
  }

  /** The address changed: true when the page has to stay for now, because it asks. */
  stops(): boolean {
    const { guarded } = this;
    const to = this.place.get();
    if (!guarded || to === guarded.here || !guarded.unsaved()) return false;
    this.place.put(guarded.here);
    this.asked = to;
    return true;
  }

  stay(): void {
    this.asked = null;
  }

  go(): void {
    const to = this.asked;
    this.guarded = null;
    this.asked = null;
    if (to !== null) this.place.go(to);
  }
}

export const leave = new Leave();
