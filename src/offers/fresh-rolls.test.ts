import { describe, expect, it } from 'vitest';
import { FreshRolls } from './fresh-rolls.ts';

describe('FreshRolls', () => {
  it('calls a number new once, on the die that waited for it', () => {
    const rolls = new FreshRolls();
    rolls.waiting('1/0/Bram');
    expect(rolls.isNew('1/0/Bram', 1000)).toBe(true);
    // The same drawing may ask twice; the next window, seconds later, may not tumble it again.
    expect(rolls.isNew('1/0/Bram', 1010)).toBe(true);
    expect(rolls.isNew('1/0/Bram', 4000)).toBe(false);
  });

  it('leaves a number still that was there from the start', () => {
    const rolls = new FreshRolls();
    rolls.waiting('1/0/Bram');
    expect(rolls.isNew('1/0/Cora', 1000)).toBe(false);
  });

  it('starts over for the next round after a tie', () => {
    const rolls = new FreshRolls();
    rolls.waiting('1/0/Bram');
    rolls.isNew('1/0/Bram', 1000);
    rolls.waiting('1/1/Bram');
    expect(rolls.isNew('1/1/Bram', 9000)).toBe(true);
  });
});
