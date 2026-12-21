import { describe, expect, test } from 'vitest';
import { holdsKeyboardBack } from './first-focus.ts';

/** Just what the check reads of an element. */
const field = (tagName: string, type = '', autofocus = false): Element =>
  ({ tagName, type, autofocus }) as unknown as Element;

describe('holdsKeyboardBack', () => {
  test('a search box that is first in a window gives the focus back on a touch screen', () => {
    expect(holdsKeyboardBack(field('INPUT', 'search'), true)).toBe(true);
  });

  test('a mouse or trackpad keeps the focus in the search box, ready to type', () => {
    expect(holdsKeyboardBack(field('INPUT', 'search'), false)).toBe(false);
  });

  test('a field focused on purpose, a text field and a button keep it', () => {
    expect(holdsKeyboardBack(field('INPUT', 'search', true), true)).toBe(false);
    expect(holdsKeyboardBack(field('INPUT', 'text'), true)).toBe(false);
    expect(holdsKeyboardBack(field('TEXTAREA'), true)).toBe(false);
    expect(holdsKeyboardBack(field('BUTTON'), true)).toBe(false);
    expect(holdsKeyboardBack(null, true)).toBe(false);
  });
});
