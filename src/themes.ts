// The app's themes on their own, without the rest of the look, so the build (tools/default-theme-plugin.ts) can
// check a host's chosen default against them.

/** The themes, in the Look window's order: the app's own, remph.de's campfire, true black for OLED screens. */
export const THEMES = ['purple', 'campfire', 'oled'] as const;
export type Theme = (typeof THEMES)[number];

/** The theme a build without a chosen default starts with. */
export const APP_THEME: Theme = 'purple';

/** The build setting that names a host's default theme (docs/self-hosting.md). */
export const DEFAULT_THEME_SETTING = 'VITE_DEFAULT_THEME';

export const isTheme = (value: unknown): value is Theme => THEMES.includes(value as Theme);

/** A host's setting as a theme, forgiving case and spaces (" Campfire " is campfire); undefined if it names none. */
export function themeSetting(value: unknown): Theme | undefined {
  const name = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return isTheme(name) ? name : undefined;
}

/**
 * The default theme a host named when building, or the app's own when they named none. A name the app doesn't
 * know stops the build: a typo would otherwise quietly give every visitor Purple.
 */
export function chosenDefaultTheme(value: string | undefined): Theme {
  if ((value ?? '').trim() === '') return APP_THEME;
  const theme = themeSetting(value);
  if (theme) return theme;
  throw new Error(`${DEFAULT_THEME_SETTING}="${value}" is no theme. Use one of: ${THEMES.join(', ')}.`);
}
