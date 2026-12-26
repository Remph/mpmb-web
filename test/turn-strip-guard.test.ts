// The "Your turn" strip sticks to the top of the window, on phones to the bottom (EdgeStrip.svelte). Whatever sticks to
// the same edge has to keep its room, var(--turn-top) or var(--turn-bottom) from app.css, or it slides under the strip
// for as long as a turn shows, which nobody sees outside a fight. These tests find a rule that forgot it.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';

/** Rules that stick without the strip's room, and why that is right. A new one needs a reason. */
const NEEDS_NO_ROOM: Record<string, string> = {
  'src/views/EdgeStrip.svelte .edge-strip': 'the strip itself',
  'src/views/CharacterView.svelte .tabbar': 'phones only, below the strip: the strip sits on it',
  'src/views/dm/AddToFight.svelte .coming': 'inside a window, beside the list that scrolls',
  'src/views/dm/AddToFight.svelte .search': 'inside a window, where the list scrolls',
  'src/views/dm/MonsterPicker.svelte .search': 'inside a window, where the list scrolls',
  'src/views/play/HitPoints.svelte .strip': 'phones only, at the top: the strip is at the bottom there',
  'src/views/build/BuildView.svelte .picker': 'phones only, at the top: the strip is at the bottom there',
  'src/views/build/FeatPicker.svelte .detail': 'inside a window, over the strip',
};

function sources(dir = 'src'): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry): string[] => {
    const file = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) return sources(file);
    return ['.svelte', '.css'].includes(path.extname(entry.name)) ? [file] : [];
  });
}

// A comment, which may quote CSS.
// Try it: https://regex101.com/?regex=%5C%2F%5C*%5B%5Cs%5CS%5D*%3F%5C*%5C%2F&flags=g&testString=a%20%7B%20%2F*%20position%3A%20sticky%20*%2F%20color%3A%20red%3B%20%7D
const COMMENT = /\/\*[\s\S]*?\*\//g;

// One rule without rules inside: its selector and its declarations. A media query around it has no match of its own.
// Try it: https://regex101.com/?regex=(%5B%5E%7B%7D%3B%5D%2B)%5C%7B(%5B%5E%7B%7D%5D*)%5C%7D&flags=g&testString=%40media%20(width%20%3E%3D%201000px)%20%7B%20.side%20%7B%20position%3A%20sticky%3B%20top%3A%200%3B%20%7D%20%7D
const RULE = /([^{};]+)\{([^{}]*)\}/g;

/** The selectors of the rules that stick to the window without room for the strip. */
const roomless = (css: string): string[] =>
  [...css.replace(COMMENT, '').matchAll(RULE)]
    .filter(([, , body = '']) => /position:\s*(sticky|fixed)/.test(body) && !/var\(--turn-(top|bottom)\)/.test(body))
    .map(([, selector = '']) => selector.trim());

/** A component's styles only: its script has braces of its own. */
const stylesOf = (file: string): string => {
  const text = fs.readFileSync(file, 'utf8');
  return file.endsWith('.css')
    ? text
    : text.slice(Math.max(text.lastIndexOf('<style'), 0)).replace(/^<style[^>]*>/, '');
};

test('whatever sticks to the window keeps room for the "Your turn" strip', () => {
  const found = sources().flatMap((file) => roomless(stylesOf(file)).map((selector) => `${file} ${selector}`));
  // Both ways: a rule that forgot the room, and a reason above whose rule is gone.
  expect([...new Set(found)].sort()).toEqual(Object.keys(NEEDS_NO_ROOM).sort());
});

test('the check finds what it should', () => {
  expect(roomless('.a { position: sticky; top: calc(1rem + var(--turn-top)); } .b { position: relative; }')).toEqual(
    [],
  );
  expect(roomless('.a { color: red; /* position: fixed */ }')).toEqual([]);
  expect(roomless('@media (width >= 1000px) { .a { position: sticky; top: 0; } } .b { position: fixed; }')).toEqual([
    '.a',
    '.b',
  ]);
});
