import { describe, expect, it } from 'vitest';
import { dmHref, dmPlace } from './route.ts';

describe('the area in the address', () => {
  it('opens the monster list, with or without a monster', () => {
    expect(dmPlace('#/dm')).toEqual({ place: 'monsters', id: null });
    expect(dmPlace('#/dm/')).toEqual({ place: 'monsters', id: null });
    expect(dmPlace('#/dm/monsters')).toEqual({ place: 'monsters', id: null });
    expect(dmPlace('#/dm/monsters/srd%3Agiant-elk')).toEqual({ place: 'monsters', id: 'srd:giant-elk' });
  });

  it('is not the area for other addresses', () => {
    expect(dmPlace('#/dmx')).toBeNull();
    expect(dmPlace('#/character/abc')).toBeNull();
    expect(dmPlace('')).toBeNull();
  });

  it('keeps a broken escape as typed instead of throwing', () => {
    expect(dmPlace('#/dm/monsters/%')).toEqual({ place: 'monsters', id: '%' });
  });

  it('writes the address a place is read back from', () => {
    const place = { place: 'monsters', id: 'own:a/b c' } as const;
    expect(dmPlace(dmHref(place))).toEqual(place);
    expect(dmHref({ place: 'monsters', id: null })).toBe('#/dm');
  });
});
