// The homebrew switches: which house rules (rules.ts) are on. They count for this browser, like the language, so they sit
// in localStorage and not with a character. All are off until a player turns them on.
import { HOUSE_RULES } from './rules.ts';
import type { HomebrewKey } from './rules.ts';

export type HomebrewSwitches = Record<HomebrewKey, boolean>;

const STORAGE_KEY = 'mpmb-web.homebrew';

/** Reads the stored switches; unknown keys are dropped and missing ones are off. */
export function parseSwitches(text: string | null): HomebrewSwitches {
  let stored: unknown = null;
  try {
    stored = text ? JSON.parse(text) : null;
  } catch {
    stored = null;
  }
  const kept = typeof stored === 'object' && stored !== null ? (stored as Record<string, unknown>) : {};
  return Object.fromEntries(HOUSE_RULES.map(({ key }) => [key, kept[key] === true])) as HomebrewSwitches;
}

class Homebrew {
  switches = $state<HomebrewSwitches>(parseSwitches(readStored()));

  set(key: HomebrewKey, on: boolean): void {
    this.switches = { ...this.switches, [key]: on };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.switches));
    } catch {
      // Storage blocked (private mode): the switch still works until the page is closed.
    }
  }
}

function readStored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/** One for the whole page: the start page and the play view read the same switches. */
export const homebrew = new Homebrew();
