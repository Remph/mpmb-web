import { describe, expect, it } from 'vitest';
import { goOnFrom } from './go-on.ts';

function fakeAddress(start: string) {
  const address = { now: start, get: () => address.now, set: (to: string) => void (address.now = to) };
  return address;
}

describe('goOnFrom', () => {
  it('goes on when the page is still the one from before the wait', () => {
    const address = fakeAddress('#/dm/new');
    const goOn = goOnFrom(address);
    expect(goOn('#/dm/monsters/own%3A1')).toBe(true);
    expect(address.now).toBe('#/dm/monsters/own%3A1');
  });

  it('stays where the player went during the wait', () => {
    const address = fakeAddress('#/dm/new');
    const goOn = goOnFrom(address);
    address.now = '#/dm/encounters';
    expect(goOn('#/dm/monsters/own%3A1')).toBe(false);
    expect(address.now).toBe('#/dm/encounters');
  });

  it('goes on after a trip away and back to the same page', () => {
    const address = fakeAddress('#/dm/encounters');
    const goOn = goOnFrom(address);
    address.now = '#/dm/fight';
    address.now = '#/dm/encounters';
    expect(goOn('#/dm/encounters/enc%3A1')).toBe(true);
  });
});
