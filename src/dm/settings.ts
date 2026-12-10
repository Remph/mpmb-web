// The game master's own settings for the area: feet or metres, whether damage shows its dice, the party's names,
// one stat block or all in a fight. Kept in this browser, like the look.
import type { Units } from './units.ts';

export const DM_SETTINGS_KEY = 'mpmb-web.dm';

export interface DmSettings {
  units: Units;
  /** Damage shows its dice beside the average (the "Damage dice" switch; averages always show). */
  dice: boolean;
  /** The players' names, typed in by the game master (nothing comes from their sheets). */
  party: string[];
  /** In a fight: one stat block with a tap to look at another, or all side by side (Nick, 2026-12-09). */
  blocks: 'one' | 'all';
  /** Initiative: one roll for each monster instead of one per kind. */
  rollEach: boolean;
}

/** Metres first: the group writes its stat blocks in metres (the group's game master, 2026-12-09). Dice off, as planned. */
export const DEFAULT_SETTINGS: DmSettings = { units: 'm', dice: false, party: [], blocks: 'one', rollEach: false };

const names = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((name): name is string => typeof name === 'string' && name.trim() !== '') : [];

/** The settings from what was stored; anything missing or unknown keeps its default. */
export function parseSettings(stored: string | null): DmSettings {
  try {
    const value: unknown = JSON.parse(stored ?? 'null');
    if (typeof value !== 'object' || value === null) return { ...DEFAULT_SETTINGS };
    const record = value as Record<string, unknown>;
    return {
      units: record['units'] === 'ft' || record['units'] === 'm' ? record['units'] : DEFAULT_SETTINGS.units,
      dice: typeof record['dice'] === 'boolean' ? record['dice'] : DEFAULT_SETTINGS.dice,
      party: names(record['party']),
      blocks: record['blocks'] === 'all' ? 'all' : 'one',
      rollEach: record['rollEach'] === true,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}
