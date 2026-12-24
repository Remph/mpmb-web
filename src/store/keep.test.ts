// The browser is asked once a visit to keep the site's data, after the first save: a player's or the game master's.
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { newCampaign } from '../dm/campaign.ts';
import { newEncounter, startFight } from '../dm/encounter.ts';

const NOW = new Date('2026-12-22T20:00:00Z');
const persist = vi.fn(() => Promise.resolve(true));

beforeEach(() => {
  vi.resetModules();
  persist.mockClear();
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('navigator', { storage: { persisted: () => Promise.resolve(false), persist } });
});
afterEach(() => vi.unstubAllGlobals());

const dm = async () => (await import('../dm/store.ts')).DmStore.open();
/** Opening the area writes a first campaign: nothing the game master would miss yet. */
const campaign = newCampaign('', NOW);
const fight = startFight('fight:1', newEncounter('enc:1', 'Mill', NOW, campaign), []);
const picture = { src: 'data:image/jpeg;base64,/9j/', x: 0.5, y: 0.5, size: 1 };

it('is not asked for a look around', async () => {
  const store = await dm();
  await store.settle(campaign);
  await store.campaigns();
  expect(persist).not.toHaveBeenCalled();
});

it.each<[string, () => Promise<void>]>([
  ['a campaign', async () => (await dm()).change({ campaigns: [campaign] })],
  ['a fight', async () => (await dm()).change({ fight })],
  ['a monster', async () => (await dm()).put({ id: 'own:1', name: 'Grist' } as never)],
  [
    'a monster’s picture',
    async () =>
      (await (await import('../dm/picture-store.ts')).PictureStore.open()).change({ 'own:1': picture as never }),
  ],
  [
    'an add-on script',
    async () =>
      (await (await import('../dm/script-store.ts')).ScriptStore.open()).change([
        { id: 's', name: 'Items', text: '', added: NOW.toISOString() },
      ]),
  ],
])('is asked once %s is kept', async (_what, save) => {
  await save();
  await vi.waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
});

it('is asked once a visit, not after each save', async () => {
  const store = await dm();
  await store.change({ campaigns: [campaign] });
  await store.change({ fight });
  await store.change({ campaigns: [campaign] });
  await vi.waitFor(() => expect(persist).toHaveBeenCalled());
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(persist).toHaveBeenCalledTimes(1);
});
