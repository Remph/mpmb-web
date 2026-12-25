import { beforeEach, describe, expect, test, vi } from 'vitest';
import { parsePerCampaign, parseSwitches, placeOf, splitRules } from './per-campaign.ts';
import type { PerCampaign, RulePlace } from './per-campaign.ts';

const OFF = parseSwitches(null);
const ASHFALL = { id: 3, name: 'Ashfall' };
const ROAD = { id: 7, name: 'The Salt Road' };

describe('what is stored about the campaigns', () => {
  const nothing: PerCampaign = { split: false, player: null, campaigns: [], rules: {} };

  test('nothing or something broken reads as not split', () => {
    for (const text of [null, 'not json', 'null', '7', '{"split":"yes","player":4,"campaigns":{},"rules":[]}']) {
      expect(parsePerCampaign(text)).toEqual(nothing);
    }
  });

  test('broken campaigns and rules are left out, the others stay', () => {
    const text = JSON.stringify({
      split: true,
      player: 'Anna',
      campaigns: [{ ...ASHFALL, gm: 'Mara' }, { id: '7', name: 'x' }, null],
      rules: { 3: { noAmmo: true, gone: true }, none: 'all' },
    });
    expect(parsePerCampaign(text)).toEqual({
      split: true,
      player: 'Anna',
      campaigns: [ASHFALL],
      rules: { 3: { ...OFF, noAmmo: true }, none: OFF },
    });
  });
});

describe('whose rules a character gets', () => {
  const campaigns = [ASHFALL, ROAD];

  test('those of the campaign chosen, or of the oldest when none was', () => {
    expect(placeOf(ROAD.id, campaigns)).toBe(ROAD.id);
    expect(placeOf(undefined, campaigns)).toBe(ASHFALL.id);
  });

  test('those for no campaign when it plays in none, or in one that is not the player’s', () => {
    expect(placeOf('none', campaigns)).toBe('none');
    expect(placeOf(99, campaigns)).toBe('none');
    expect(placeOf(undefined, [])).toBe('none');
  });
});

test('splitting copies the rules to every place, except where the player set some before', () => {
  const everywhere = { ...OFF, noAmmo: true };
  const before = { ...OFF, ultCharges: true };
  const now = splitRules(
    { split: false, player: 'Anna', campaigns: [ASHFALL, ROAD], rules: { 7: before } },
    everywhere,
  );
  expect(now.split).toBe(true);
  expect(now.rules).toEqual({ 3: everywhere, 7: before, none: everywhere });
});

describe('the switches', () => {
  let kept: Map<string, string>;
  let player: string | null;
  let character: { campaign?: RulePlace } | null;

  /** The module as a page that has just loaded has it. */
  async function load() {
    vi.resetModules();
    const { homebrew } = await import('./switches.svelte.ts');
    homebrew.follow({ player: () => player, character: () => character });
    return homebrew;
  }

  beforeEach(() => {
    kept = new Map();
    player = 'Anna';
    character = null;
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    });
    return () => vi.unstubAllGlobals();
  });

  test('not split, every character has the same rules, stored as they always were', async () => {
    kept.set('mpmb-web.homebrew', '{"ultCharges":true}');
    const homebrew = await load();
    homebrew.heard('Anna', [ASHFALL, ROAD]);
    character = { campaign: ROAD.id };
    homebrew.set('noAmmo', true, null);
    expect(homebrew.switches).toEqual({ ...OFF, ultCharges: true, noAmmo: true });
    expect(JSON.parse(kept.get('mpmb-web.homebrew') ?? '')).toEqual({ ...OFF, ultCharges: true, noAmmo: true });
  });

  test('split, a character has its campaign’s, and everything is back when the split is turned off and on', async () => {
    const homebrew = await load();
    homebrew.set('noAmmo', true, null);
    homebrew.heard('Anna', [ASHFALL, ROAD]);
    homebrew.setSplit(true);
    homebrew.set('doubleEdge', true, ROAD.id);

    character = { campaign: ROAD.id };
    expect(homebrew.switches).toEqual({ ...OFF, noAmmo: true, doubleEdge: true });
    character = {};
    expect(homebrew.switches).toEqual({ ...OFF, noAmmo: true });
    character = { campaign: 'none' };
    expect(homebrew.switches).toEqual({ ...OFF, noAmmo: true });

    homebrew.setSplit(false);
    character = { campaign: ROAD.id };
    expect(homebrew.switches).toEqual({ ...OFF, noAmmo: true });
    homebrew.setSplit(true);
    expect(homebrew.switches).toEqual({ ...OFF, noAmmo: true, doubleEdge: true });
  });

  test('after a reload the split counts before the service has answered', async () => {
    const first = await load();
    first.heard('Anna', [ASHFALL, ROAD]);
    first.setSplit(true);
    first.set('ultCharges', true, ROAD.id);
    const homebrew = await load();
    character = { campaign: ROAD.id };
    expect(homebrew.split).toBe(true);
    expect(homebrew.switches.ultCharges).toBe(true);
  });

  test('a campaign joined later starts with the rules for every character', async () => {
    const homebrew = await load();
    homebrew.set('noAmmo', true, null);
    homebrew.heard('Anna', [ASHFALL]);
    homebrew.setSplit(true);
    character = { campaign: ROAD.id };
    expect(homebrew.outdated).toBe(true);
    homebrew.heard('Anna', [ASHFALL, ROAD]);
    expect(homebrew.outdated).toBe(false);
    expect(homebrew.place).toBe(ROAD.id);
    expect(homebrew.switches).toEqual({ ...OFF, noAmmo: true });
  });

  test('without a sync code, or for another player, the rules for every character count', async () => {
    const homebrew = await load();
    homebrew.heard('Anna', [ASHFALL]);
    homebrew.setSplit(true);
    homebrew.set('noAmmo', true, ASHFALL.id);
    character = { campaign: ASHFALL.id };
    for (player of [null, 'Bram']) {
      expect(homebrew.split).toBe(false);
      expect(homebrew.listed).toBe(false);
      expect(homebrew.switches).toEqual(OFF);
    }
    player = 'Anna';
    expect(homebrew.switches.noAmmo).toBe(true);
  });
});
