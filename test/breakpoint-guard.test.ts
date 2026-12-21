// The layout changes at a few window widths (src/breakpoints.ts), and CSS can't read them from there: every media
// query about the width repeats a number. A number that isn't in the module makes a layout that changes in two steps,
// a pixel or a hundred apart, and nobody sees it until a window happens to be that wide. These tests find it.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';
import { below, BREAKPOINTS } from '../src/breakpoints.ts';

const SCANNED = ['.svelte', '.css'];

function sources(dir = 'src'): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry): string[] => {
    const file = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) return sources(file);
    return SCANNED.includes(path.extname(entry.name)) ? [file] : [];
  });
}

// A media query up to its block: "@media (max-width: 699px) {". Not "@container", which asks a card's own width.
// Try it: https://regex101.com/?regex=%40media%5B%5E%7B%5D*&flags=g&testString=%40media%20(max-width%3A%20699px)%20%7B
const MEDIA = /@media[^{]*/g;

// One condition on the width: "max-width: 699px", "min-width: 700px", "width < 700px", "width >= 1000px". Anything else
// that names the width (other units, "400px <= width") has no match, and the test below names it.
// Try it: https://regex101.com/?regex=(max-width%3A%7Cmin-width%3A%7Cwidth%20%3C%7Cwidth%20%3E%3D)%20(%5Cd%2B)px&flags=g&testString=(max-width%3A%20699px)%20and%20(width%20%3E%3D%201000px)
const CONDITION = /(max-width:|min-width:|width <|width >=) (\d+)px/g;

/** The width where a media query changes the layout: the first one it no longer (or first) applies to; null: unknown. */
function widthsOf(query: string): (number | null)[] {
  const read = [...query.matchAll(CONDITION)].map(([, kind, px]) => Number(px) + (kind === 'max-width:' ? 1 : 0));
  const named = query.split('width').length - 1;
  return read.length === named ? read : [...read, null];
}

const known = new Set<number | null>(Object.values(BREAKPOINTS));
const unknown = (css: string): string[] =>
  (css.match(MEDIA) ?? []).filter((query) => widthsOf(query).some((width) => !known.has(width))).map((q) => q.trim());

test('every media query about the width uses a breakpoint of src/breakpoints.ts', () => {
  const offenders = sources().flatMap((file) =>
    unknown(fs.readFileSync(file, 'utf8')).map((query) => `${file}: ${query}`),
  );
  expect(offenders).toEqual([]);
});

test('the check finds what it should', () => {
  expect(unknown('@media (max-width: 699px) {} @media (width < 700px) {} @media (min-width: 700px) {}')).toEqual([]);
  expect(unknown('@media print {} @media (prefers-reduced-motion: reduce) {} @container (width < 321px) {}')).toEqual(
    [],
  );
  // One pixel off, a number of its own, a second condition, a unit the check can't read.
  const wrong = [
    '@media (max-width: 700px)',
    '@media (width < 640px)',
    '@media (min-width: 700px) and (max-width: 1000px)',
    '@media (max-width: 40rem)',
  ];
  expect(unknown(wrong.map((query) => `${query} { a { color: red } }`).join('\n'))).toEqual(wrong);
});

test('scripts ask the same question as the CSS', () => {
  expect(below(BREAKPOINTS.phone)).toBe('(max-width: 699px)');
});
