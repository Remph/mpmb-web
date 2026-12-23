// The print sheet has its own copy of some of app.css's colours: paper is white, whatever mode the screen is in, so it
// can't use the theme's. This keeps the copy equal to the light mode's.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHEET_COLORS } from '../../look.ts';

const read = (file: string): string => readFileSync(new URL(file, import.meta.url), 'utf8');
const app = read('../../app.css');
const print = read('./print.css');

/** The first value of a custom property after a point in a stylesheet: app.css has the light mode first. */
function valueAfter(css: string, start: string, name: string): string | undefined {
  const from = css.indexOf(start);
  // Try it: https://regex101.com/?regex=--p-accent%3A%20%28%23%5B0-9a-f%5D%7B6%7D%29%3B&testString=--p-accent%3A%20%234b3fa0%3B
  return from < 0 ? undefined : new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(css.slice(from))?.[1];
}

describe('the colours on paper', () => {
  it.each(SHEET_COLORS)('has the sheet colour %s as app.css has it for the light mode', (color) => {
    const own = valueAfter(print, `[data-colour='${color}']`, 'p-accent');
    expect(own).toBeDefined();
    expect(own).toBe(valueAfter(app, '--sheet-purple', `sheet-${color}`));
  });

  it('starts from purple, the colour of a sheet without one', () => {
    expect(valueAfter(print, '.print-sheet {', 'p-accent')).toBe(valueAfter(app, ':root', 'sheet-purple'));
  });

  it.each(['ac', 'init', 'speed', 'prof', 'dc', 'pp'])('has the number colour %s as the play view has it', (stat) => {
    const own = valueAfter(print, '.print-sheet {', `p-${stat}`);
    expect(own).toBeDefined();
    expect(own).toBe(valueAfter(app, ':root', `stat-${stat}`));
  });
});
