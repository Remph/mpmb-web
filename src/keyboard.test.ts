import { describe, expect, it } from 'vitest';
import { takesText, wayUp } from './keyboard.ts';

describe('wayUp', () => {
  const seen = { top: 0, bottom: 400 };

  it('leaves a box alone that can be seen', () => {
    expect(wayUp({ top: 300, bottom: 344 }, seen)).toBe(0);
  });

  it('brings a box from behind the keyboard, with a gap', () => {
    expect(wayUp({ top: 500, bottom: 544 }, seen)).toBe(160);
  });

  it('answers in whole px, enough for the box', () => {
    expect(wayUp({ top: 500.2, bottom: 544.2 }, { top: 0, bottom: 399.9 })).toBe(161);
  });

  it('counts from the part that can be seen when the browser moved it down', () => {
    expect(wayUp({ top: 500, bottom: 544 }, { top: 200, bottom: 600 })).toBe(0);
  });

  it("stops at the top of a box higher than the room, so its first line isn't lost", () => {
    expect(wayUp({ top: 100, bottom: 900 }, seen)).toBe(84);
  });

  it('never moves a box down', () => {
    expect(wayUp({ top: -50, bottom: -6 }, seen)).toBe(0);
  });
});

describe('takesText', () => {
  const element = (tagName: string, type = '') => ({ tagName, type }) as unknown as Element;

  it('knows the boxes that bring up a keyboard', () => {
    expect(takesText(element('INPUT', 'text'))).toBe(true);
    expect(takesText(element('INPUT', 'search'))).toBe(true);
    expect(takesText(element('INPUT', 'number'))).toBe(true);
    expect(takesText(element('TEXTAREA'))).toBe(true);
  });

  it('leaves out what is only tapped', () => {
    expect(takesText(element('INPUT', 'checkbox'))).toBe(false);
    expect(takesText(element('INPUT', 'file'))).toBe(false);
    expect(takesText(element('BUTTON'))).toBe(false);
    expect(takesText(null)).toBe(false);
  });
});
