// Which numbers of a roll-off are new on screen, so that only their dice tumble. The last roll ends the roll-off: its
// number arrives together with another window (won, or who got it), and the dice there must know which of them was
// still waiting a moment ago. A number that was there when the page first saw its die (after a reload) stands still.

/** Asked again within this time, a number is still new: a component may ask more than once while it draws. */
const SAME_MOMENT_MS = 100;

export class FreshRolls {
  /** Each die seen waiting, and when its number came; null until then. */
  private readonly seen = new Map<string, number | null>();

  waiting(die: string): void {
    this.seen.set(die, null);
  }

  /** Whether the number on this die has just come in. */
  isNew(die: string, now: number): boolean {
    const at = this.seen.get(die);
    if (at === undefined) return false;
    if (at !== null) return now - at < SAME_MOMENT_MS;
    this.seen.set(die, now);
    return true;
  }
}
