import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings } from './settings.ts';

describe('the area settings', () => {
  it('start with metres and no dice', () => {
    expect(parseSettings(null)).toEqual({ units: 'm', dice: false });
    expect(DEFAULT_SETTINGS).toEqual({ units: 'm', dice: false });
  });

  it('keep what was stored, and ignore what they do not know', () => {
    expect(parseSettings('{"units":"ft","dice":true}')).toEqual({ units: 'ft', dice: true });
    expect(parseSettings('{"units":"yards","dice":"yes"}')).toEqual({ units: 'm', dice: false });
    expect(parseSettings('not json')).toEqual({ units: 'm', dice: false });
  });
});
