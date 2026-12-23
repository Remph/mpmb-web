/* eslint-disable ts-patterns/no-magic-numbers -- numbers are the test data */
import { describe, expect, it } from 'vitest';
import { fitsWhole, wholeNumber } from './number-box.ts';

describe('a typed whole number', () => {
  it.each([
    ['12', 12],
    [' 7 ', 7],
    ['0', 0],
    ['', null],
    ['1.5', null],
    ['-3', null],
    ['1e2', null],
    ['lots', null],
  ])('%j is %j', (text, number) => {
    expect(wholeNumber(text)).toBe(number);
  });

  it.each([
    ['1', true],
    ['99', true],
    ['0', false],
    ['100', false],
    ['1.5', false],
    ['lots', false],
    // Nothing typed is for `required` to judge.
    ['', true],
  ])('%j fits 1 to 99: %j', (text, fits) => {
    expect(fitsWhole(text, 1, 99)).toBe(fits);
  });
});
