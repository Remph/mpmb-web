import { describe, expect, it } from 'vitest';
import { ABOUT, dmHref, dmPlace, namesNoPlace } from './route.ts';

describe('the area in the address', () => {
  it('opens the monster list, with or without a monster', () => {
    expect(dmPlace('#/dm')).toEqual({ place: 'monsters', id: null });
    expect(dmPlace('#/dm/')).toEqual({ place: 'monsters', id: null });
    expect(dmPlace('#/dm/monsters')).toEqual({ place: 'monsters', id: null });
    expect(dmPlace('#/dm/monsters/srd%3Agiant-elk')).toEqual({ place: 'monsters', id: 'srd:giant-elk' });
  });

  it('opens a new monster, a copy and a change', () => {
    expect(dmPlace('#/dm/new')).toEqual({ place: 'new', from: null });
    expect(dmPlace('#/dm/new/srd%3Awolf')).toEqual({ place: 'new', from: 'srd:wolf' });
    expect(dmPlace('#/dm/monsters/own%3Ax/edit')).toEqual({ place: 'edit', id: 'own:x' });
    expect(dmPlace('#/dm/newer')).toBeNull();
  });

  it('opens the encounters, one encounter and the fight', () => {
    expect(dmPlace('#/dm/encounters')).toEqual({ place: 'encounters', id: null });
    expect(dmPlace('#/dm/encounters/enc%3Aab')).toEqual({ place: 'encounters', id: 'enc:ab' });
    expect(dmPlace('#/dm/fight')).toEqual({ place: 'fight' });
    expect(dmPlace('#/dm/encountersx')).toBeNull();
    expect(dmPlace('#/dm/fight/x')).toBeNull();
  });

  it('opens the session', () => {
    expect(dmPlace('#/dm/session')).toEqual({ place: 'session', session: null, part: null });
    const session = { place: 'session' as const, session: 'sess:1', part: null };
    expect(dmPlace('#/dm/session/sess%3A1')).toEqual(session);
    expect(dmPlace(dmHref(session))).toEqual(session);
    expect(dmPlace(dmHref({ ...session, part: 'a b' }))).toEqual({ ...session, part: 'a b' });
    expect(dmHref({ ...session, session: ABOUT, part: 'x' })).toBe('#/dm/session/about/x');
    expect(dmPlace('#/dm/session/a/b/c')).toBeNull();
    expect(dmPlace('#/dm/sessions')).toBeNull();
    expect(dmHref({ place: 'session', session: null, part: null })).toBe('#/dm/session');
  });

  it('reads a broken escape as it stands instead of failing', () => {
    expect(dmPlace('#/dm/monsters/%')).toEqual({ place: 'monsters', id: '%' });
  });

  it('is not the area for other addresses', () => {
    expect(dmPlace('#/dmx')).toBeNull();
    expect(dmPlace('#/character/abc')).toBeNull();
    expect(dmPlace('')).toBeNull();
  });

  it('keeps a broken escape as typed instead of throwing', () => {
    expect(dmPlace('#/dm/monsters/%')).toEqual({ place: 'monsters', id: '%' });
  });

  it('knows the address that names no place, as the start page’s tile has it', () => {
    expect(namesNoPlace('#/dm')).toBe(true);
    expect(namesNoPlace('#/dm/')).toBe(true);
    expect(namesNoPlace('#/dm/monsters')).toBe(false);
    expect(namesNoPlace('#/dm/fight')).toBe(false);
  });

  it('writes the address a place is read back from', () => {
    const place = { place: 'monsters', id: 'own:a/b c' } as const;
    expect(dmPlace(dmHref(place))).toEqual(place);
    expect(dmHref({ place: 'monsters', id: null })).toBe('#/dm/monsters');
    const places = [
      { place: 'new', from: null },
      { place: 'new', from: 'srd:wolf' },
      { place: 'edit', id: 'own:a/b c' },
      { place: 'encounters', id: null },
      { place: 'encounters', id: 'enc:a/b' },
      { place: 'fight' },
    ] as const;
    expect(places.map((p) => dmPlace(dmHref(p)))).toEqual(places);
  });
});
