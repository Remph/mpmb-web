// The in-app sheet colour: MPMB's own "Set Color Theme" bookmark with its first menu answered, as the worker's
// `pickBookmark` does, sets the field the app's accent and a filled PDF read.
import { describe, expect, test } from 'vitest';
import { offers } from '../src/engine/choices.ts';
import type { MenuItem } from '../src/engine/host.ts';
import { COLOR_THEME_BOOKMARK, colorThemeAnswer, SHEET_COLOR_CHOICES, sheetColorChoice } from '../src/look.ts';
import { openSheet, referenceSheet } from './characters.ts';
import { ScriptedHost } from './hosts.ts';

/** Answers the next menu with a cReturn and remembers what the menu offered. */
class Picking extends ScriptedHost {
  answer: string | null = null;
  picked = false;
  offered: MenuItem[] = [];

  override popUpMenu(items: MenuItem[]): string | null {
    this.offered = items;
    const answer = this.answer;
    this.answer = null;
    this.picked = answer !== null && offers(items, answer);
    return this.picked ? answer : null;
  }
}

/** Every cReturn in a menu tree. */
function returns(items: MenuItem[]): string[] {
  return items.flatMap((item) => [
    ...(item.cReturn ? [item.cReturn] : []),
    ...returns(item.oSubMenu ? [item.oSubMenu].flat() : []),
  ]);
}

describe('sheet colour', () => {
  test('MPMB offers every colour of the chooser', () => {
    const host = new Picking();
    const engine = openSheet(referenceSheet('paladin8-warlock2'), host);
    engine.clickBookmark(COLOR_THEME_BOOKMARK);
    const offered = returns(host.offered);
    for (const color of SHEET_COLOR_CHOICES) expect(offered).toContain(colorThemeAnswer(color));
  });

  test('a pick sets Color.Theme, and purple goes back to the default', () => {
    const host = new Picking();
    const engine = openSheet(referenceSheet('paladin8-warlock2'), host);
    host.answer = colorThemeAnswer('teal');
    engine.clickBookmark(COLOR_THEME_BOOKMARK);
    expect(host.picked).toBe(true);
    expect(engine.stats.errors).toEqual([]);
    expect(sheetColorChoice(engine.doc.getField('Color.Theme')?.value)).toBe('teal');

    host.answer = colorThemeAnswer('purple');
    engine.clickBookmark(COLOR_THEME_BOOKMARK);
    expect(engine.stats.errors).toEqual([]);
    expect(sheetColorChoice(engine.doc.getField('Color.Theme')?.value)).toBe('purple');
  }, 60_000);
});

describe('sheetColorChoice', () => {
  test('purple for an empty or unknown field', () => {
    expect(sheetColorChoice('')).toBe('purple');
    expect(sheetColorChoice('magenta')).toBe('purple');
    expect(sheetColorChoice(' Blue ')).toBe('blue');
  });
});
