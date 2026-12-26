// The movement of a big hit points number, the character's and a companion's: it counts to its new value and its card
// turns its colour once (HpFlash.svelte), red for damage and green for healing, so everyone at the table sees that the
// hit points changed and by how much. Only the number on screen counts; every rule still reads the real one.
import { untrack } from 'svelte';
import { cubicOut } from 'svelte/easing';
import { Tween } from 'svelte/motion';
import { motionOn } from '../../motion.ts';

const COUNT_MS = 450;

/** Made while a component starts: it lives as long as the component does. */
export class HpMotion {
  readonly #shown = new Tween(0, { duration: COUNT_MS, easing: cubicOut });
  #before: number | null = null;
  flash: 'hurt' | 'healed' | null = $state(null);
  /** Counts the changes, so that two hits in a row glow twice. */
  flashKey = $state(0);

  /**
   * `current` gives the hit points, or null while they aren't known yet. The first value and a device set to reduce
   * motion jump at once.
   */
  constructor(current: () => number | null) {
    $effect(() => {
      const now = current();
      if (now === null) return;
      // Only `current` is tracked: the flash counter and the tween's own state would re-run this and stop the count.
      untrack(() => this.#show(now));
    });
  }

  #show(now: number): void {
    const animate = this.#before !== null && now !== this.#before && motionOn();
    if (animate) {
      this.flash = now < (this.#before ?? now) ? 'hurt' : 'healed';
      this.flashKey++;
    }
    void this.#shown.set(now, { duration: animate ? COUNT_MS : 0 });
    this.#before = now;
  }

  /** The number on screen, on its way to the real one. */
  get shown(): number {
    return Math.round(this.#shown.current);
  }
}
