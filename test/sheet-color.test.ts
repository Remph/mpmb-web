// The in-app sheet colour: MPMB's own "Set Color Theme" bookmark with its first menu answered, as the worker's
// `pickBookmark` does, sets the field the app's accent and a filled PDF read.
import { describe, expect, test, vi } from 'vitest';
import { offers } from '../src/engine/choices.ts';
import type { Engine } from '../src/engine/engine.ts';
import type { MenuItem } from '../src/engine/host.ts';
import { COLOR_THEME_BOOKMARK, colorThemeAnswer, SHEET_COLOR_CHOICES, sheetColorChoice } from '../src/look.ts';
import { redrawScript } from '../src/pdf/redraw-script.ts';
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

/** What the script did to the look of the sheet: "<field> <- <saved picture>", and each field's new colours. */
function recordLook(engine: Engine): { icons: Map<string, string>; colors: Map<string, unknown> } {
  const icons = new Map<string, string>();
  const colors = new Map<string, unknown>();
  const getField = engine.doc.getField.bind(engine.doc);
  vi.spyOn(engine.doc, 'getField').mockImplementation((name: string) => {
    const field = getField(name);
    if (!field) return field;
    return new Proxy(field, {
      get: (target, key) => {
        if (key === 'buttonGetIcon') return () => name;
        if (key === 'buttonSetIcon') return (icon: string) => icons.set(name, icon);
        return Reflect.get(target, key, target) as unknown;
      },
      set: (target, key, value) => {
        if (key === 'fillColor' || key === 'strokeColor' || key === 'textColor') colors.set(`${name} ${key}`, value);
        return Reflect.set(target, key, value, target);
      },
    });
  });
  return { icons, colors };
}

describe('the opening script of a filled PDF', () => {
  // The script prints a line when a colour fails, instead of stopping.
  const printed: string[] = [];
  const host = Object.assign(new ScriptedHost(), { log: (line: string) => printed.push(line) });

  /** The sheet as Acrobat opens the filled PDF: these colour names in it, the pictures still the blank's. */
  const opened = (colors: Record<string, string>): Engine => {
    const sheet = referenceSheet('paladin8-warlock2');
    const fields = { ...sheet.fields };
    Object.entries(colors).forEach(([name, value]) => {
      fields[name] = { ...fields[name]!, value };
    });
    return openSheet({ ...sheet, fields }, host);
  };
  const run = (engine: Engine) => {
    const look = recordLook(engine);
    engine.evaluate(redrawScript([], 'stamp', true));
    expect(engine.stats.errors).toEqual([]);
    expect(printed).toEqual([]);
    return look;
  };

  test("runs MPMB's colour functions: every header picture, also on added pages, and the borders", () => {
    const engine = opened({ 'Color.Theme': 'teal', 'BlueText.Attack.1.Weight Title': 'same as headers' });
    const { icons, colors } = run(engine);
    expect(icons.get('Image.Header.Left')).toBe('SaveIMG.Header.Left.teal');
    expect(icons.get('Image.Stats')).toBe('SaveIMG.Stats.teal');
    expect(icons.get('Image.Attack.1')).toBe('SaveIMG.Attack.teal');
    const spellPage = String(engine.doc.getField('Template.extras.SSfront')?.value).split(',')[1];
    expect(spellPage).toBeTruthy();
    expect(icons.get(`${spellPage}Image.Title`)).toBe('SaveIMG.Title.teal');
    expect(colors.get('Circle strokeColor')).toEqual(engine.evaluate('ColorList.teal.CMYK'));
    // The other colours stay MPMB's defaults.
    expect(icons.get('Image.HPdragonhead')).toBe('SaveIMG.HPdragonhead.red');
    expect(icons.get('Image.SaveDC.2')).toBe('SaveIMG.SaveDC.aqua');
    expect(engine.evaluate('[this.calculate, this.delay, app.calculate].join()')).toBe('true,false,true');
  }, 60_000);

  test("MPMB's default colour goes on too, over a PDF that had another one", () => {
    expect(run(opened({})).icons.get('Image.Header.Left')).toBe('SaveIMG.Header.Left.purple');
  }, 60_000);
});

describe('sheetColorChoice', () => {
  test('purple for an empty or unknown field', () => {
    expect(sheetColorChoice('')).toBe('purple');
    expect(sheetColorChoice('magenta')).toBe('purple');
    expect(sheetColorChoice(' Blue ')).toBe('blue');
  });
});
