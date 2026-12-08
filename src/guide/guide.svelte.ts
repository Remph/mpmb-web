// The guide's state for this browser (like the look and the homebrew switches: localStorage, not synced): whether
// the first-time question was answered, whether the next New character gets the guide, and the characters the
// guide is on for, with the step each one is at.
import { GUIDE_KEY, parseGuide } from './guide.ts';
import type { Books, GuideStep, GuideStore, Guided } from './guide.ts';

function readStored(): string | null {
  try {
    return localStorage.getItem(GUIDE_KEY);
  } catch {
    return null;
  }
}

class GuideState {
  store: GuideStore = $state(parseGuide(readStored()));

  private keep(next: GuideStore): void {
    this.store = next;
    try {
      localStorage.setItem(GUIDE_KEY, JSON.stringify(next));
    } catch {
      // Storage blocked (private mode): the guide still works until the page is closed.
    }
  }

  /** The answer to "Want a guide?" on the first New character: asked once, and the next character follows it. */
  answer(guideMe: boolean): void {
    this.keep({ ...this.store, asked: true, next: guideMe });
  }

  /** The guide for this character, or null when it is off for it. */
  of(id: string): Guided | null {
    return this.store.characters[id] ?? null;
  }

  /**
   * The Build screen's switch: on starts the guide for this character at `step` (where the player is), off ends
   * it. Either way the next New character follows it: a player who switches it off doesn't want it next time.
   */
  set(id: string, on: boolean, step: GuideStep = 'scripts'): void {
    const { [id]: _old, ...others } = this.store.characters;
    const characters = on ? { ...others, [id]: { step, books: _old?.books ?? null } } : others;
    this.keep({ ...this.store, asked: true, next: on, characters });
  }

  /** A new character made with the guide on. */
  start(id: string): void {
    this.keep({ ...this.store, characters: { ...this.store.characters, [id]: { step: 'scripts', books: null } } });
  }

  /** Where the player is in the guide, or what they answered on its first step. */
  update(id: string, change: Partial<Guided>): void {
    const now = this.store.characters[id];
    if (!now) return;
    this.keep({ ...this.store, characters: { ...this.store.characters, [id]: { ...now, ...change } } });
  }

  /**
   * The guide ends for this character ("Start playing", "Leave the guide"). `next`: the Ready page's "Guide me
   * again for my next character"; left out, the next character follows the earlier answer.
   */
  finish(id: string, next?: boolean): void {
    const { [id]: _done, ...characters } = this.store.characters;
    this.keep({ ...this.store, characters, ...(next === undefined ? {} : { next }) });
  }

  /** A character deleted from this browser takes its guide along. */
  forget(id: string): void {
    if (this.store.characters[id]) this.finish(id);
  }
}

export const guide = new GuideState();
export type { Books };
