// The app takes only pictures made by people, each with its artist named. A little cross or arrow is quickly typed into a
// component as a few coordinates, where nobody would notice that it has no artist. This test finds that.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';

/**
 * Coordinates of a drawn shape in quotes: matches "m9 6l6 6" and 'M256.0 152.4L138.9 352.6'; doesn't match 'Medium 5'
 * or 'm9'.
 * Try it: https://regex101.com/?regex=%5B%22%27%60%5D%5Cs%2A%5BMm%5D%5Cs%2A-%3F%5B%5Cd.%5D%2B%5B%5Cs%2C-%5D%2B%5B%5Cd.%5D%2B%5Cs%2A%5BA-Za-z%5D&testString=d%3D%22m9%206l6%206%22
 */
const PATH = /["'`]\s*[Mm]\s*-?[\d.]+[\s,-]+[\d.]+\s*[A-Za-z]/;
/**
 * A shape as a tag: matches '<circle cx="12"' and '<line x1'; doesn't match '<LineIcon' or '<linearGradient'.
 * Try it: https://regex101.com/?regex=%3C%28circle%7Cellipse%7Cline%7Cpolygon%7Cpolyline%7Crect%29%5Cb&testString=%3Ccircle%20cx%3D%2212%22
 */
const SHAPE = /<(circle|ellipse|line|polygon|polyline|rect)\b/;

/** Where coordinates may stand: Feather's icons, and the roll-off's d20 (Delapouite's, as its comment says). */
const DRAWN_BY_PEOPLE = ['src/line-icons.ts', 'src/views/offers/RollOffDie.svelte'];

const files = ['src', 'server'].flatMap((folder) =>
  fs
    .readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(svelte|ts|css)$/.test(file) && !file.endsWith('.test.ts') && !file.includes('node_modules'))
    .map((file) => path.join(folder, file).replaceAll('\\', '/')),
);
const drawsItself = (file: string): boolean => {
  const source = fs.readFileSync(file, 'utf8');
  return PATH.test(source) || SHAPE.test(source);
};

test('no component draws a shape of its own', () => {
  expect(files.filter(drawsItself).sort()).toEqual([...DRAWN_BY_PEOPLE].sort());
});
