// The game master's own settings for the area: feet or metres, and whether damage shows its dice. Kept in this
// browser, like the look.
import type { Units } from './units.ts';

export const DM_SETTINGS_KEY = 'mpmb-web.dm';

export interface DmSettings {
  units: Units;
  /** Damage shows its dice beside the average (the "Damage dice" switch; averages always show). */
  dice: boolean;
}

/** Metres first: the group writes its stat blocks in metres (the group's game master, 2026-12-09). Dice off, as planned. */
export const DEFAULT_SETTINGS: DmSettings = { units: 'm', dice: false };

/** The settings from what was stored; anything missing or unknown keeps its default. */
export function parseSettings(stored: string | null): DmSettings {
  try {
    const value: unknown = JSON.parse(stored ?? 'null');
    if (typeof value !== 'object' || value === null) return { ...DEFAULT_SETTINGS };
    const record = value as Record<string, unknown>;
    return {
      units: record['units'] === 'ft' || record['units'] === 'm' ? record['units'] : DEFAULT_SETTINGS.units,
      dice: typeof record['dice'] === 'boolean' ? record['dice'] : DEFAULT_SETTINGS.dice,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}
