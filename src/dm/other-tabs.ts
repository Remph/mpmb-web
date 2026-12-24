// The game master's area can be open in two tabs, the notes in one and the fight in the other. Each keeps what it shows
// in memory and stores an encounter or the fight whole, so a tab that didn't hear of the other's change would write its
// old copy over it. After every write a tab says so here, and the others read the database again.

/** The parts of the area that are read on their own, a channel for each. */
type Part = 'monsters' | 'encounters';

export class OtherTabs {
  private channel: BroadcastChannel | null = null;
  private reading = false;
  private again = false;

  constructor(
    private readonly part: Part,
    /** Reads the database again. */
    private readonly read: () => Promise<void>,
  ) {}

  /** From here on this tab hears of the others' changes. Called when the area opens; more than once is fine. */
  listen(): void {
    if (this.channel || typeof BroadcastChannel === 'undefined') return;
    this.channel = new BroadcastChannel(`mpmb-web.dm.${this.part}`);
    this.channel.onmessage = () => void this.follow();
  }

  /** Something was stored here. */
  tell(): void {
    this.channel?.postMessage('changed');
  }

  /** One read at a time; what comes in during one is read once more after it, however often it was said. */
  private async follow(): Promise<void> {
    this.again = true;
    if (this.reading) return;
    this.reading = true;
    try {
      while (this.again) {
        this.again = false;
        await this.read();
      }
    } finally {
      this.reading = false;
    }
  }
}
