import type { en } from './texts/en.ts';

export const languages = ['de', 'en'] as const;
export type Lang = (typeof languages)[number];

const fallback: Lang = 'en';

function isLang(value: string | null | undefined): value is Lang {
  return languages.includes(value as Lang);
}

const storageKey = 'mpmb-web.lang';

/** The language the player chose last, if any. Storage can be blocked (private mode, strict settings). */
export function storedLanguage(): string | null {
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

/** Remembers the player's choice; when storage is blocked, the switch still works for this visit. */
export function storeLanguage(lang: Lang): void {
  try {
    localStorage.setItem(storageKey, lang);
  } catch {
    // Not remembered.
  }
}

/**
 * The language to show: an explicit earlier choice wins, then the first browser
 * language we support ("de-AT" counts as German), then English.
 */
export function pickLanguage(browserLanguages: readonly string[], stored?: string | null): Lang {
  if (isLang(stored)) return stored;
  for (const tag of browserLanguages) {
    const base = tag.toLowerCase().split('-')[0];
    if (isLang(base)) return base;
  }
  return fallback;
}

/** Every visible text of one language (src/texts/en.ts; src/texts/de.ts must have the same keys). */
export type Texts = typeof en;
export type UiKey = keyof Texts;

/**
 * The texts of one language, loaded on demand: only the language on screen is part of the first start, the other
 * comes when the player switches (the service worker keeps both for offline use).
 */
export async function loadTexts(lang: Lang): Promise<Texts> {
  return lang === 'de' ? (await import('./texts/de.ts')).de : (await import('./texts/en.ts')).en;
}

/**
 * A {name} placeholder: matches "{count}" in "{count} left", not "{ count }" or "{}".
 * Try it: https://regex101.com/?regex=%5C%7B(%5Cw%2B)%5C%7D&testString=%7Bcount%7D%20left
 */
const PLACEHOLDER = /\{(\w+)\}/g;

/** Puts values into a text's {placeholders}: fill('{count} left', { count: 3 }) is "3 left". */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(PLACEHOLDER, (whole, key: string) => (key in values ? String(values[key]) : whole));
}

/** A text with a count: the `one` text for 1, else `many` with {count} filled in. */
export function counted(
  one: string,
  many: string,
  count: number,
  values: Record<string, string | number> = {},
): string {
  return fill(count === 1 ? one : many, { ...values, count });
}
