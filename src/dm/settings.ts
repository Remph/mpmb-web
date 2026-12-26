// The game master's own settings for the area: feet or metres, whether damage shows its dice, the campaign that is
// open, one stat block or all in a fight. Kept in this browser, like the look.
import { isFileSave, type FileSaves } from './file-saves.ts';
import type { FirstEvening } from './first-evening.ts';
import type { Units } from './units.ts';

export const DM_SETTINGS_KEY = 'mpmb-web.dm';

export interface DmSettings {
  units: Units;
  /** Damage shows its dice beside the average (the "Damage dice" switch; averages always show). */
  dice: boolean;
  /** The steps for someone's first evening (first-evening.ts). */
  firstEvening: FirstEvening;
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
  /** Monsters start a fight with hit points of their own, rolled from the stat block's dice. */
  rollHp: boolean;
  /**
   * Which of the sync service's campaigns one of the campaigns here is, by the id here, where the game master was asked:
   * for a campaign that takes no characters from Sync (sync-campaign.ts).
   */
  syncCampaigns: Record<string, number>;
  /** When each campaign was last saved as a file (file-saves.ts). */
  files: FileSaves;
  /** "Your turn" on the players' devices, by the service's campaign id. Not the campaigns above. */
  turns: TurnSettings;
}

export interface TurnSettings {
  /** For a campaign that isn't in `by`: on once it was switched on for any. */
  on: boolean;
  /** The service's campaign it was set up for last. */
  campaign: number | null;
  /** Campaign id to on or off, where the game master said. */
  by: Record<string, boolean>;
  /** Campaign id to party name to player name, where the game master picked one (NOBODY: nobody plays it). */
  cast: Record<string, Record<string, string>>;
}

const NO_TURNS: TurnSettings = { on: false, campaign: null, by: {}, cast: {} };

/** Whether "Your turn" goes out for one of the service's campaigns. */
export const turnsOnFor = (turns: TurnSettings, campaign: number): boolean => turns.by[String(campaign)] ?? turns.on;

/** The settings with "Your turn" switched on or off for one of the service's campaigns; the others stay. */
export function withTurnsOn(turns: TurnSettings, campaign: number, on: boolean): TurnSettings {
  const by = { ...turns.by, [String(campaign)]: on };
  return { ...turns, on: Object.values(by).some(Boolean), campaign, by };
}

const isObject = (value: unknown): value is object =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The entries of a stored map whose values pass. */
const entriesOf = <T>(value: unknown, passes: (one: unknown) => one is T): Record<string, T> =>
  Object.fromEntries(
    Object.entries(isObject(value) ? value : {}).filter((entry): entry is [string, T] => passes(entry[1])),
  );

const isId = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value);

const isTextMap = (value: unknown): value is Record<string, string> =>
  isObject(value) && Object.values(value).every((v) => typeof v === 'string');

function turnsOf(value: unknown): TurnSettings {
  if (!isObject(value)) return NO_TURNS;
  const record = value as Record<string, unknown>;
  const on = record['on'] === true;
  const campaign = isId(record['campaign']) ? record['campaign'] : null;
  // Stored before each campaign had its own switch: the one there was, was that campaign's.
  const before = campaign !== null && record['by'] === undefined ? { [String(campaign)]: on } : {};
  return {
    on,
    campaign,
    by: { ...before, ...entriesOf(record['by'], (one) => typeof one === 'boolean') },
    cast: entriesOf(record['cast'], isTextMap),
  };
}

/** Metres first: German groups write their stat blocks in metres. Dice off. */
export const DEFAULT_SETTINGS: DmSettings = {
  units: 'm',
  dice: false,
  firstEvening: null,
  openCampaign: null,
  openPage: null,
  openMonster: null,
  openEncounter: null,
  party: [],
  blocks: 'one',
  rollEach: false,
  rollHp: false,
  syncCampaigns: {},
  files: {},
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
      firstEvening:
        record['firstEvening'] === 'steps' || record['firstEvening'] === 'done' ? record['firstEvening'] : null,
      openCampaign: typeof record['openCampaign'] === 'string' ? record['openCampaign'] : null,
      openPage: typeof record['openPage'] === 'string' ? record['openPage'] : null,
      openMonster: typeof record['openMonster'] === 'string' ? record['openMonster'] : null,
      openEncounter: typeof record['openEncounter'] === 'string' ? record['openEncounter'] : null,
      party: names(record['party']),
      blocks: record['blocks'] === 'all' ? 'all' : 'one',
      rollEach: record['rollEach'] === true,
      rollHp: record['rollHp'] === true,
      syncCampaigns: entriesOf(record['syncCampaigns'], isId),
      files: entriesOf(record['files'], isFileSave),
      turns: turnsOf(record['turns']),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}
