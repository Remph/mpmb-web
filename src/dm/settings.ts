// The game master's own settings for the area: feet or metres, whether damage shows its dice, the campaign that is
// open, one stat block or all in a fight. Kept in this browser, like the look.
import type { Units } from './units.ts';

export const DM_SETTINGS_KEY = 'mpmb-web.dm';

export interface DmSettings {
  units: Units;
  /** Damage shows its dice beside the average (the "Damage dice" switch; averages always show). */
  dice: boolean;
  /** The campaign that is open (campaign.ts), by id; null or one that is gone means the oldest. */
  openCampaign: string | null;
  /** The address of the page last open in the Session place: its tab leads back there, from a fight for example. */
  openPage: string | null;
  /** The monster and the encounter last looked at, by id: their places open with it instead of an empty page. */
  openMonster: string | null;
  openEncounter: string | null;
  /**
   * The one party there was before campaigns had their own. Empty once the first campaign has taken it over
   * (encounters.svelte.ts).
   */
  party: string[];
  /** In a fight: one stat block with a tap to look at another, or all side by side. */
  blocks: 'one' | 'all';
  /** Initiative: one roll for each monster instead of one per kind. */
  rollEach: boolean;
  /**
   * "Your turn" on the players' devices: on or off, for which of the sync service's campaigns, and who plays whom (by
   * the service's campaign id). Not the campaigns above.
   */
  turns: TurnSettings;
}

interface TurnSettings {
  on: boolean;
  campaign: number | null;
  /** Campaign id to party name to player name ('' for nobody). */
  cast: Record<string, Record<string, string>>;
}

const NO_TURNS: TurnSettings = { on: false, campaign: null, cast: {} };

const isTextMap = (value: unknown): value is Record<string, string> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every((v) => typeof v === 'string');

function turnsOf(value: unknown): TurnSettings {
  if (typeof value !== 'object' || value === null) return NO_TURNS;
  const record = value as Record<string, unknown>;
  const cast = typeof record['cast'] === 'object' && record['cast'] !== null ? record['cast'] : {};
  return {
    on: record['on'] === true,
    campaign:
      typeof record['campaign'] === 'number' && Number.isSafeInteger(record['campaign']) ? record['campaign'] : null,
    cast: Object.fromEntries(
      Object.entries(cast).filter((entry): entry is [string, Record<string, string>] => isTextMap(entry[1])),
    ),
  };
}

/** Metres first: German groups write their stat blocks in metres. Dice off. */
export const DEFAULT_SETTINGS: DmSettings = {
  units: 'm',
  dice: false,
  openCampaign: null,
  openPage: null,
  openMonster: null,
  openEncounter: null,
  party: [],
  blocks: 'one',
  rollEach: false,
  turns: NO_TURNS,
};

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
      openCampaign: typeof record['openCampaign'] === 'string' ? record['openCampaign'] : null,
      openPage: typeof record['openPage'] === 'string' ? record['openPage'] : null,
      openMonster: typeof record['openMonster'] === 'string' ? record['openMonster'] : null,
      openEncounter: typeof record['openEncounter'] === 'string' ? record['openEncounter'] : null,
      party: names(record['party']),
      blocks: record['blocks'] === 'all' ? 'all' : 'one',
      rollEach: record['rollEach'] === true,
      turns: turnsOf(record['turns']),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}
