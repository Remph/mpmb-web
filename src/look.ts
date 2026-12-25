// The app's look: which theme, light or dark, and whether characters show their sheet colour. Kept in this
// browser only (like the language), read before the first paint by public/look.js and then by the app.
import { fill, type Texts } from './i18n.ts';
import { APP_THEME, isTheme, themeSetting, type Theme } from './themes.ts';

export { THEMES, type Theme } from './themes.ts';

/** Light or dark: as the device is set, or always one of them. */
export const MODES = ['device', 'light', 'dark'] as const;
export type Mode = (typeof MODES)[number];

export interface Look {
  theme: Theme;
  mode: Mode;
  /** An open character's sheet colour replaces the theme's accent (see SHEET_COLORS). */
  sheetColors: boolean;
  /** The start page shows the character changed last bigger than the others. */
  lastPlayedBig: boolean;
  /** The start page's tiles are small: more characters at once, with fewer details. */
  smallTiles: boolean;
}

/**
 * The theme a visitor sees until they pick one: the host's choice when they built the app (VITE_DEFAULT_THEME),
 * else Purple. The build already stopped on an unknown name (tools/default-theme-plugin.ts).
 */
// Spelled out, not import.meta.env[DEFAULT_THEME_SETTING]: Vite writes in only the settings it sees named.
// Read the way the build read it (any case), or "Campfire" would paint Campfire first and then switch to Purple.
const DEFAULT_THEME: Theme = themeSetting(import.meta.env.VITE_DEFAULT_THEME) ?? APP_THEME;

export const DEFAULT_LOOK: Look = {
  theme: DEFAULT_THEME,
  mode: 'device',
  sheetColors: true,
  lastPlayedBig: true,
  smallTiles: false,
};

/** Where the look is kept; public/look.js reads the same key. */
export const LOOK_KEY = 'mpmb-web.look';

/** A theme that has one mode only. OLED is black or nothing: a light OLED theme would be Purple. */
const ALWAYS_DARK: readonly Theme[] = ['oled'];

export const hasOneMode = (theme: Theme): boolean => ALWAYS_DARK.includes(theme);

/** The look in one line ("Campfire, dark"), under Look in the Sheet menu and the start page's Settings. */
export function lookLine(current: Look, t: Texts): string {
  return fill(t.lookMenuLine, {
    theme: { purple: t.lookPurple, campfire: t.lookCampfire, oled: t.lookOled }[current.theme],
    mode: hasOneMode(current.theme)
      ? t.lookDark
      : { device: t.lookDevice, light: t.lookLight, dark: t.lookDark }[current.mode],
  });
}

const isMode = (value: unknown): value is Mode => MODES.includes(value as Mode);

/**
 * The stored look, or the default for whatever is missing or unknown: storage may hold a look from a newer
 * version of the app (a theme this one doesn't know), or nothing at all. A theme picked in the Look window stays,
 * whatever the host's default; the default shows only to someone who never picked one.
 */
export function parseLook(raw: string | null, fallback: Look = DEFAULT_LOOK): Look {
  return { ...fallback, ...storedChoices(raw) };
}

/** The parts of the stored look this version of the app knows, leaving out anything missing or unknown. */
function storedChoices(raw: string | null): Partial<Look> {
  let stored: Partial<Record<keyof Look, unknown>> = {};
  try {
    const parsed: unknown = JSON.parse(raw ?? '{}');
    if (parsed && typeof parsed === 'object') stored = parsed;
  } catch {
    // Not JSON: nothing chosen.
  }
  const choices: Partial<Look> = {};
  if (isTheme(stored.theme)) choices.theme = stored.theme;
  if (isMode(stored.mode)) choices.mode = stored.mode;
  if (typeof stored.sheetColors === 'boolean') choices.sheetColors = stored.sheetColors;
  if (typeof stored.lastPlayedBig === 'boolean') choices.lastPlayedBig = stored.lastPlayedBig;
  if (typeof stored.smallTiles === 'boolean') choices.smallTiles = stored.smallTiles;
  return choices;
}

/**
 * What to keep after a change in the Look window: the earlier choices plus this one, never the defaults. Someone
 * who only switched to dark has picked no theme, so they keep seeing the host's default, also after it changes.
 */
export function lookToKeep(raw: string | null, change: Partial<Look>): Partial<Look> {
  return { ...storedChoices(raw), ...change };
}

/** Light or dark as the page shows it, given whether the device asks for dark. */
export function shownMode(look: Look, deviceDark: boolean): 'light' | 'dark' {
  if (hasOneMode(look.theme)) return 'dark';
  if (look.mode === 'device') return deviceDark ? 'dark' : 'light';
  return look.mode;
}

/** The attributes <html> carries for app.css (data-theme, data-mode). */
export function lookAttributes(look: Look, deviceDark: boolean): { theme: Theme; mode: 'light' | 'dark' } {
  return { theme: look.theme, mode: shownMode(look, deviceDark) };
}

/**
 * MPMB's sheet colours (its ColorList, "Set Color Theme" on the Colorful sheet) that app.css has a readable
 * accent for. Purple is the sheet's default and keeps the theme's own accent, so it isn't one of them.
 */
export const SHEET_COLORS = [
  'aqua',
  'blue',
  'brown',
  'gray',
  'green',
  'orange',
  'pink',
  'red',
  'teal',
  'yellow',
] as const;
export type SheetColor = (typeof SHEET_COLORS)[number];

/** The accent for a sheet's "Color.Theme" field, or null for purple, an empty field or anything unknown. */
export function sheetColor(value: unknown): SheetColor | null {
  const name = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return SHEET_COLORS.includes(name as SheetColor) ? (name as SheetColor) : null;
}

/** Every colour the in-app chooser offers: MPMB's default purple first, then the others as MPMB lists them. */
export const SHEET_COLOR_CHOICES = ['purple', ...SHEET_COLORS] as const;
export type SheetColorChoice = (typeof SHEET_COLOR_CHOICES)[number];

/** The colour a sheet's "Color.Theme" field names, as one of the chooser's; purple for empty or unknown. */
export function sheetColorChoice(value: unknown): SheetColorChoice {
  return sheetColor(value) ?? 'purple';
}

/**
 * MPMB's own "Set Color Theme" bookmark and the answer for its first menu that picks the headers' colour, as the
 * player would in Acrobat. MPMB's ApplyColorScheme then sets "Color.Theme" (which the app and a filled PDF read)
 * and recolours the sheet's headers, plus the HP dragons and save DCs where those follow the headers.
 */
export const COLOR_THEME_BOOKMARK = ['Functions', 'Set Color Theme'];
export const colorThemeAnswer = (color: SheetColorChoice): string => `color#theme#${color}`;
