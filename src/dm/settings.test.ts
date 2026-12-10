import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings } from './settings.ts';

const rest = { party: [], blocks: 'one', rollEach: false };

describe('the area settings', () => {
  it('start with metres, no dice, no party and one stat block', () => {
    expect(parseSettings(null)).toEqual({ units: 'm', dice: false, ...rest });
    expect(DEFAULT_SETTINGS).toEqual({ units: 'm', dice: false, ...rest });
  });

  it('keep what was stored, and ignore what they do not know', () => {
    expect(parseSettings('{"units":"ft","dice":true}')).toEqual({ units: 'ft', dice: true, ...rest });
    expect(parseSettings('{"units":"yards","dice":"yes"}')).toEqual({ units: 'm', dice: false, ...rest });
    expect(parseSettings('not json')).toEqual({ units: 'm', dice: false, ...rest });
  });

  it('keep the party, the stat block choice and the roll choice', () => {
    const stored = '{"party":["Ana"," ",3,"Bo"],"blocks":"all","rollEach":true}';
    expect(parseSettings(stored)).toEqual({
      units: 'm',
      dice: false,
      party: ['Ana', 'Bo'],
      blocks: 'all',
      rollEach: true,
    });
  });
});
