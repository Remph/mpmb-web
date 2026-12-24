// The area's settings with two tabs of the app open, each with its own copy of them.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DM_SETTINGS_KEY } from './settings.ts';

const kept = new Map<string, string>();

beforeEach(() => {
  kept.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

/** The settings as a tab opened now reads them. */
async function tab() {
  vi.resetModules();
  return (await import('./settings.svelte.ts')).dmSettings;
}

it('a page change in one tab keeps what another tab set', async () => {
  const notes = await tab();
  const fight = await tab();
  const turns = { on: true, campaign: 7, by: { 7: true }, cast: { 7: { Wren: 'Bram' } } };
  fight.set({ turns, units: 'ft' });
  notes.set({ openPage: '#/dm/session' });
  expect((await tab()).current).toMatchObject({ turns, units: 'ft', openPage: '#/dm/session' });
});

it('a tab keeps the campaign it has open when another tab opens another', async () => {
  const one = await tab();
  const other = await tab();
  one.set({ openCampaign: 'camp:1' });
  other.set({ openCampaign: 'camp:2' });
  one.set({ dice: true });
  expect(one.current.openCampaign).toBe('camp:1');
  expect((await tab()).current).toMatchObject({ openCampaign: 'camp:2', dice: true });
});

it('a change inside a setting starts from what is stored by now', async () => {
  const one = await tab();
  const other = await tab();
  other.set(({ syncCampaigns }) => ({ syncCampaigns: { ...syncCampaigns, 'camp:2': 2 } }));
  one.set(({ syncCampaigns }) => ({ syncCampaigns: { ...syncCampaigns, 'camp:1': 1 } }));
  expect((await tab()).current.syncCampaigns).toEqual({ 'camp:1': 1, 'camp:2': 2 });
});

it('without storage the settings count for the visit', async () => {
  vi.stubGlobal('localStorage', {
    getItem: () => {
      throw new Error('storage is off');
    },
    setItem: () => {
      throw new Error('storage is off');
    },
  });
  const here = await tab();
  here.set({ units: 'ft' });
  here.set(({ units }) => ({ dice: units === 'ft' }));
  expect(here.current).toMatchObject({ units: 'ft', dice: true });
  expect(kept.has(DM_SETTINGS_KEY)).toBe(false);
});
