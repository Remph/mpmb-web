import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, parseSettings, turnsOnFor, withTurnsOn } from './settings.ts';

const NO_TURNS = { on: false, campaign: null, by: {}, cast: {} };
const rest = {
  firstEvening: null,
  openCampaign: null,
  openPage: null,
  openMonster: null,
  openEncounter: null,
  party: [],
  blocks: 'one',
  rollEach: false,
  rollHp: false,
  syncCampaigns: {},
  files: {},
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

  it('keep the party, the stat block choice and the roll choices', () => {
    const stored = '{"party":["Ana"," ",3,"Bo"],"blocks":"all","rollEach":true,"rollHp":true}';
    expect(parseSettings(stored)).toEqual({
      units: 'm',
      dice: false,
      ...rest,
      party: ['Ana', 'Bo'],
      blocks: 'all',
      rollEach: true,
      rollHp: true,
    });
  });

  it('keep whether the first evening is over', () => {
    expect(parseSettings('{"firstEvening":"steps"}').firstEvening).toBe('steps');
    expect(parseSettings('{"firstEvening":"done"}').firstEvening).toBe('done');
    expect(parseSettings('{"firstEvening":"soon"}').firstEvening).toBeNull();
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
    expect(parseSettings(stored).turns).toEqual({
      on: true,
      campaign: 2,
      by: { '2': true },
      cast: { '2': { Wren: 'Bram', Pip: '' } },
    });
    expect(parseSettings('{"turns":{"on":"yes","campaign":"2","cast":[]}}').turns).toEqual(NO_TURNS);
  });

  it('keep the answer which campaign on Sync one here is, and drop what isn’t an id', () => {
    const stored = '{"syncCampaigns":{"camp:1":2,"camp:2":"3","camp:3":1.5}}';
    expect(parseSettings(stored).syncCampaigns).toEqual({ 'camp:1': 2 });
    expect(parseSettings('{"syncCampaigns":[4]}').syncCampaigns).toEqual({});
  });
});

describe('when campaigns were saved as files', () => {
  it('is kept, without what can’t be read', () => {
    const bell = { saved: '2026-12-12T12:00:00.000Z', changed: true };
    const stored = JSON.stringify({
      files: { 'camp:1': bell, 'camp:2': { saved: 'soon', changed: true }, 'camp:3': 4 },
    });
    expect(parseSettings(stored).files).toEqual({ 'camp:1': bell });
  });
});

describe('"Your turn" switched on and off', () => {
  const none = parseSettings(null).turns;

  it('counts for the campaign it was switched in, and one nobody asked about follows once it is on anywhere', () => {
    const one = withTurnsOn(none, 1, true);
    expect([turnsOnFor(one, 1), turnsOnFor(one, 2)]).toEqual([true, true]);
    const two = withTurnsOn(one, 2, false);
    expect([turnsOnFor(two, 1), turnsOnFor(two, 2)]).toEqual([true, false]);
    const off = withTurnsOn(two, 1, false);
    expect([turnsOnFor(off, 1), turnsOnFor(off, 3)]).toEqual([false, false]);
  });

  it('stays off for a campaign where it was off before each had its own switch', () => {
    const old = parseSettings('{"turns":{"on":false,"campaign":1,"cast":{}}}').turns;
    const now = withTurnsOn(old, 2, true);
    expect([turnsOnFor(now, 1), turnsOnFor(now, 2)]).toEqual([false, true]);
  });
});
