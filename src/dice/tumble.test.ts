import { describe, expect, it } from 'vitest';
import { tumbleFrames } from './tumble.ts';

/** A fixed list of "random" numbers, repeated. */
const seq = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length] ?? 0;
};

describe('tumbleFrames', () => {
  it('gives the asked number of frames', () => {
    expect(tumbleFrames(25, 8)).toHaveLength(8);
    expect(tumbleFrames(25, 0)).toEqual([]);
  });

  it('never shows the real total, so the landing is the first time it appears', () => {
    for (const total of [1, 2, 5, 13, 25, 40, 120]) {
      for (let run = 0; run < 50; run++) expect(tumbleFrames(total, 8)).not.toContain(total);
    }
  });

  it('never shows the same number twice in a row', () => {
    // 0 every time: always the lowest number, so each frame must step past the one before.
    const frames = tumbleFrames(25, 8, seq(0));
    frames.forEach((n, i) => {
      if (i > 0) expect(n).not.toBe(frames[i - 1]);
    });
  });

  it('stays near the total: from 40 % to 150 % (plus 3), at least 1', () => {
    const lows = tumbleFrames(20, 30, seq(0));
    const highs = tumbleFrames(20, 30, seq(0.999));
    for (const n of [...lows, ...highs]) {
      expect(n).toBeGreaterThanOrEqual(8);
      expect(n).toBeLessThanOrEqual(33);
    }
    for (const n of tumbleFrames(1, 30)) expect(n).toBeGreaterThanOrEqual(1);
  });

  it('keeps to the sides of a single die, 1 and 20 included', () => {
    const frames = Array.from({ length: 50 }, () => tumbleFrames(17, 8, Math.random, 20)).flat();
    expect(Math.min(...frames)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...frames)).toBeLessThanOrEqual(20);
    expect(frames).not.toContain(17);
    expect(tumbleFrames(17, 1, seq(0.999), 20)).toEqual([20]);
    expect(tumbleFrames(17, 1, seq(0), 20)).toEqual([1]);
  });

  it('handles a 0 total and a negative one (a big penalty) without stalling', () => {
    expect(tumbleFrames(0, 8).every((n) => n >= 1)).toBe(true);
    expect(tumbleFrames(-3, 8)).toHaveLength(8);
  });
});
