// The start page's small helpers: emblems, dates, the kept pictures and the colours to write on.
import { describe, expect, it } from 'vitest';
import { color, contrast, mix, themeTokens } from '../../test/theme-css.ts';
import { EMBLEMS_DRAWN } from '../../tools/make-picture-icons.ts';
import { ICON_ARTISTS } from '../dm/icon-artists.ts';
import { SHEET_COLORS } from '../look.ts';
import { de } from '../texts/de.ts';
import { en } from '../texts/en.ts';
import { changedText } from './changed.ts';
import outlines from './emblems.json' with { type: 'json' };
import { emblemOf } from './emblems.ts';
import { keepPicture, pictureRead } from './portrait.ts';
import { levelsKept, withoutSubclasses } from './slab.svelte.ts';

describe('emblems', () => {
  it('go by the class named first', () => {
    expect(emblemOf('Paladin (Oath of Devotion) 8, Warlock (Fiend Patron) 2')).toBe('paladin');
    expect(emblemOf('Warlock 2, Paladin 8')).toBe('warlock');
    expect(emblemOf('wizard 1')).toBe('wizard');
  });

  it('have one for a class of an add-on and for none yet', () => {
    expect(emblemOf('Blood Hunter 3')).toBe('other');
    expect(emblemOf('')).toBe('other');
  });

  it('are all drawn, by artists the About window names', () => {
    expect(Object.keys(outlines)).toEqual(Object.keys(EMBLEMS_DRAWN));
    for (const [, artist] of Object.values(EMBLEMS_DRAWN)) expect(ICON_ARTISTS).toContain(artist);
  });
});

describe('the class line', () => {
  it('drops the subclasses where there is no room, and never breaks before a level', () => {
    const classes = 'Paladin (Oath of Devotion) 8, Warlock (Fiend Patron) 2';
    expect(withoutSubclasses(classes)).toBe('Paladin 8, Warlock 2');
    expect(levelsKept('Paladin 8, Warlock 2')).toBe('Paladin\u00a08, Warlock\u00a02');
  });
});

describe('changedText', () => {
  const now = new Date(2026, 11, 23, 18);
  const at = (...date: [number, number, number]) => new Date(...date, 9).toISOString();

  it('says today, a day, and the year only for another one', () => {
    expect(changedText(at(2026, 11, 23), en, now)).toBe('Changed today');
    expect(changedText(at(2026, 11, 19), en, now)).toBe('Changed Dec 19');
    expect(changedText(at(2025, 10, 3), en, now)).toBe('Changed Nov 3, 2025');
    expect(changedText(at(2026, 11, 19), de, now)).toBe('Geändert am 19. Dez.');
  });
});

describe('the kept full pictures', () => {
  it('count only for the portrait they were read for', () => {
    keepPicture('a', 'small', 'full');
    expect(pictureRead('a', 'small')).toBe('full');
    expect(pictureRead('a', 'another portrait')).toBeNull();
    expect(pictureRead('b', 'small')).toBeNull();
  });
});

describe('the colours to write on', () => {
  /** WCAG AA for normal text. */
  const READABLE = 4.5;
  /** What is left of an emblem behind the lines of text (Emblem.svelte): 0.35 of its 0.2. */
  const EMBLEM = 0.07;
  // The same in every theme and mode: they are set once, on :root.
  const tokens = themeTokens('purple', 'light');

  it.each(['purple', ...SHEET_COLORS])('%s carries the text, also over an emblem', (name) => {
    const fill = color(tokens, `fill-${name}`);
    const letters = color(tokens, 'on-fill');
    expect(contrast(letters, fill)).toBeGreaterThanOrEqual(READABLE);
    expect(contrast(color(tokens, 'on-fill-muted'), fill)).toBeGreaterThanOrEqual(READABLE);
    expect(contrast(letters, mix(letters, EMBLEM, fill))).toBeGreaterThanOrEqual(READABLE);
  });

  it("the game master's slab carries it over the full emblem", () => {
    const letters = color(tokens, 'on-fill');
    expect(contrast(letters, mix(letters, 0.2, color(tokens, 'fill-dm')))).toBeGreaterThanOrEqual(READABLE);
  });
});
