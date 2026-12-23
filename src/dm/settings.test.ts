import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings } from './settings.ts';

const NO_TURNS = { on: false, campaign: null, cast: {} };
const rest = {
  openCampaign: null,
  openPage: null,
  openMonster: null,
  openEncounter: null,
  party: [],
  blocks: 'one',
  rollEach: false,
  turns: NO_TURNS,
};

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
      ...rest,
      party: ['Ana', 'Bo'],
      blocks: 'all',
      rollEach: true,
    });
  });

  it('keep which campaign is open', () => {
    expect(parseSettings('{"openCampaign":"camp:1"}').openCampaign).toBe('camp:1');
    expect(parseSettings('{"openCampaign":7}').openCampaign).toBeNull();
  });

  it('keep the monster and the encounter last looked at', () => {
    expect(parseSettings('{"openMonster":"srd:wolf","openEncounter":"enc:1"}')).toMatchObject({
      openMonster: 'srd:wolf',
      openEncounter: 'enc:1',
    });
    expect(parseSettings('{"openMonster":3,"openEncounter":{}}')).toMatchObject({
      openMonster: null,
      openEncounter: null,
    });
  });

  it('keep who plays whom per campaign, and drop what isn’t a name', () => {
    const stored = JSON.stringify({
      turns: { on: true, campaign: 2, cast: { '2': { Wren: 'Bram', Pip: '' }, '3': { Wren: 4 }, '4': 'x' } },
    });
    expect(parseSettings(stored).turns).toEqual({ on: true, campaign: 2, cast: { '2': { Wren: 'Bram', Pip: '' } } });
    expect(parseSettings('{"turns":{"on":"yes","campaign":"2","cast":[]}}').turns).toEqual(NO_TURNS);
  });
});
