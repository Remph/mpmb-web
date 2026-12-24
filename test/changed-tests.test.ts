import { describe, expect, it } from 'vitest';
import { countIn, MOST_RUNS, MOST_TIMES, timesFor } from '../tools/changed-tests.ts';

describe('how often new and changed browser tests run before a merge', () => {
  it.each([
    [0, 0],
    [1, MOST_TIMES],
    [MOST_RUNS / MOST_TIMES, MOST_TIMES],
    [50, 3],
    [MOST_RUNS / 2, 2],
    // Once is what the other jobs do anyway.
    [MOST_RUNS / 2 + 1, 0],
    [1000, 0],
  ])('%i tests: %i times', (tests, times) => expect(timesFor(tests)).toBe(times));

  it('reads the number of tests from Playwright’s list', () => {
    expect(
      countIn('Listing tests:\n  [firefox] › a.spec.ts:1:1 › Total: 9 tests in 9\nTotal: 12 tests in 5 files\n'),
    ).toBe(12);
    expect(countIn('Listing tests:\nTotal: 1 test in 1 file\n')).toBe(1);
    expect(countIn('Listing tests:\nTotal: 0 tests in 0 files\n')).toBe(0);
    expect(() => countIn('Error: no such commit')).toThrow('no total');
  });
});
