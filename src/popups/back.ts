/** The way back from a window to the menu it was opened from and took the place of (the Sheet menu, Settings, Look). */
import { tick } from 'svelte';
import { fill, type Texts } from '../i18n.ts';

export interface Back {
  /** Where the arrow leads, for its tooltip and for who has it read aloud. */
  label: string;
  go: () => void;
}

export function backTo(to: string, go: () => void, t: Texts): Back {
  return { label: fill(t.backTo, { place: to }), go };
}

/** The arrow on one of MPMB's windows, whose script waits for an answer: it cancels the window and leads back. */
export function cancelAndBack(back: Back | undefined, cancel: () => void): Back | undefined {
  if (!back) return undefined;
  const go = (): void => {
    back.go();
    cancel();
  };
  return { label: back.label, go };
}

/** What a menu keeps for the way back: which of its entries the player comes from. */
export interface Return {
  /** The way back is taken, from the window this entry opened. */
  from: (id: string) => void;
  /** Goes on each entry, as an attachment. */
  entry: (id: string) => (el: HTMLButtonElement) => void;
}

/**
 * Back in the menu, the entry the player came from has the focus and is on screen; on a phone the menu is longer
 * than that. `autofocus` is what a window looks for when it opens. An entry that is off just then (the sheet still
 * takes the new colour) can't have the focus, but is scrolled to all the same.
 */
export function returnTo(first: string | null = null): Return {
  let cameFrom = first;
  return {
    from: (id) => (cameFrom = id),
    entry: (id) => (el) => {
      if (cameFrom !== id) return;
      // Once: this runs again with every new value in the menu, and would pull a player who scrolled on back here.
      cameFrom = null;
      el.autofocus = true;
      void tick().then(() => el.scrollIntoView({ block: 'nearest' }));
    },
  };
}
