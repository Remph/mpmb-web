// The character sheet's icons (tabs, Drink, empty picture frames) and the app's own.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHEET_ICONS_DRAWN } from '../../tools/make-picture-icons.ts';
import { ICON_ARTISTS } from '../dm/icon-artists.ts';
import outlines from './sheet-icons.json' with { type: 'json' };

/**
 * The white d20 in one of the app icon's files.
 * Matches 'm2 3z' in '<path fill="#ffffff" d="m2 3z" />'; doesn't match the square behind it.
 * Try it: https://regex101.com/?regex=fill%3D%22%23ffffff%22%20d%3D%22%28%5B%5E%22%5D%2B%29%22&testString=%3Cpath%20fill%3D%22%23ffffff%22%20d%3D%22m2%203z%22%20%2F%3E
 */
const D20 = /fill="#ffffff" d="([^"]+)"/;

describe('the sheet’s icons', () => {
  it('are all drawn, by artists the About window names', () => {
    expect(Object.keys(outlines)).toEqual(Object.keys(SHEET_ICONS_DRAWN));
    for (const [, artist] of Object.values(SHEET_ICONS_DRAWN)) expect(ICON_ARTISTS).toContain(artist);
  });
});

describe('the app’s icon', () => {
  // XML forbids "--" inside a comment: a browser then shows nothing at all, also where the file is only a picture.
  it.each(['tools/app-icon.svg', 'public/favicon.svg'])('%s has no double hyphen in its comments', (file) => {
    const comments = fs.readFileSync(file, 'utf8').split('<!--').slice(1);
    expect(comments).not.toHaveLength(0);
    for (const comment of comments) expect(comment.slice(0, comment.indexOf('-->'))).not.toContain('--');
  });

  it('is the same d20 on the home screen and in the browser’s tab', () => {
    const [home, tab] = ['tools/app-icon.svg', 'public/favicon.svg'].map(
      (file) => D20.exec(fs.readFileSync(file, 'utf8'))?.[1],
    );
    expect(home).toBeTruthy();
    expect(tab).toBe(home);
  });
});
