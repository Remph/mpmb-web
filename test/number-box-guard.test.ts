// Number boxes are text boxes with the number keyboard (`inputmode="numeric"`; whole numbers: src/number-box.ts). Chrome
// counts a focused `type="number"` box up or down when the mouse wheel turns over it, so scrolling on changed an ability
// score that was just typed.
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

test('no component has a number box the mouse wheel would change', () => {
  const found = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.svelte'))
    .filter((file) => /type=["']number["']/.test(readFileSync(`src/${file}`, 'utf8')));
  expect(found).toEqual([]);
});
