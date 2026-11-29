import { describe, expect, it } from 'vitest';
import { insideUnshrunk } from './press.ts';

// A 240 x 52 px button around (200, 100); shrunk to 96 % it loses about 5 px on each side.
const MIDDLE_X = 200;
const MIDDLE_Y = 100;
const HALF_WIDTH = 120;
const HALF_HEIGHT = 26;
const box = { x: MIDDLE_X, y: MIDDLE_Y, width: 2 * HALF_WIDTH, height: 2 * HALF_HEIGHT };
/** Inside the button, in the band the shrink takes away. */
const IN_BAND = 2;
/** Past the button's edge: a press dragged off it. */
const OFF = 3;
const ROUNDED = 0.4;

describe('insideUnshrunk', () => {
  it('takes a point the shrink left outside the button', () => {
    expect(insideUnshrunk(box, MIDDLE_X - HALF_WIDTH + IN_BAND, MIDDLE_Y)).toBe(true);
    expect(insideUnshrunk(box, MIDDLE_X + HALF_WIDTH - IN_BAND, MIDDLE_Y)).toBe(true);
    expect(insideUnshrunk(box, MIDDLE_X, MIDDLE_Y - HALF_HEIGHT + IN_BAND)).toBe(true);
  });

  it('allows half a pixel of rounding at the edge', () => {
    expect(insideUnshrunk(box, MIDDLE_X - HALF_WIDTH - ROUNDED, MIDDLE_Y)).toBe(true);
  });

  it('leaves a press dragged off the button alone', () => {
    expect(insideUnshrunk(box, MIDDLE_X - HALF_WIDTH - OFF, MIDDLE_Y)).toBe(false);
    expect(insideUnshrunk(box, MIDDLE_X, MIDDLE_Y + HALF_HEIGHT + OFF)).toBe(false);
  });
});
