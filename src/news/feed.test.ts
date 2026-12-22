/* eslint-disable ts-patterns/no-magic-numbers -- times and counts are the test data */
// The one question an open page asks every few seconds, with the real stores and the service stand-in.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { FakeSync } from '../../test/fake-sync.ts';
import { LagerStore } from '../lager/lager.svelte.ts';
import { OfferStore } from '../offers/offers.svelte.ts';
import { SyncApi, SyncRefused } from '../sync/api.ts';
import { TurnStore } from '../turns/turns.svelte.ts';
import { NewsFeed, POLL_MS, pollMs } from './feed.ts';

const GROUP = { op: 'addGroup', id: 'g1', name: 'Materials', kind: 'count' } as const;

/** Mara leads Ashfall, Bram plays in it; the page is Bram's, with its three stores on one feed. */
async function page() {
  const service = new FakeSync();
  service.addPlayer('Mara', 'orbit-hazard-melt-ripple');
  service.addPlayer('Bram', 'cedar-falcon-moss-tide');
  const campaign = service.addCampaign('Ashfall', 'Mara', ['Bram']);
  const signIn = async (code: string) => {
    let token: string | null = null;
    const api = new SyncApi(() => token, 'https://sync.test', service.fetcher);
    token = (await api.login(code, 'Laptop')).token;
    return api;
  };
  const mara = await signIn('orbit-hazard-melt-ripple');
  const api = await signIn('cedar-falcon-moss-tide');
  const news = new NewsFeed(api);
  /** Who is signed in, and whose Lager is on screen; a test changes them while an answer is on its way. */
  const shown: { player: string | null; campaign: number } = { player: 'Bram', campaign };
  const player = () => shown.player;
  const lager = new LagerStore(
    api,
    player,
    () => service.now,
    () => shown.campaign,
    { storage: null, news },
  );
  const offers = new OfferStore(api, player, null, () => service.now, news);
  const turns = new TurnStore(api, player, news);
  /** The requests made while `job` runs. */
  const during = async (job: () => Promise<unknown>): Promise<string[]> => {
    const before = service.log.length;
    await job();
    return service.log.slice(before);
  };
  return { service, campaign, shown, mara, lager, offers, turns, during };
}

const tick = () => vi.advanceTimersByTimeAsync(POLL_MS);

describe('how often an open page asks', () => {
  test('every 5 seconds in a build that sets nothing, like the site', () => {
    expect(POLL_MS).toBe(5_000);
    expect(pollMs(undefined)).toBe(5_000);
  });
  test('as often as a test build says, but never without a pause', () => {
    expect(pollMs('500')).toBe(500);
    expect(['', '0', '-1', 'soon', 'Infinity'].map(pollMs)).toEqual([5_000, 5_000, 5_000, 5_000, 5_000]);
  });
});

describe('the feed', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  test('hand-outs and turns that start together share their first read, and every one after it', async () => {
    const { service, campaign, mara, offers, turns, during } = await page();
    await mara.offer({ campaign, name: 'Cloak of Protection' });
    await mara.sendTurn(campaign, { round: 1, now: 'Bram', nowName: 'Wren', next: null, nextName: '' });
    const start = await during(async () => {
      offers.watch();
      turns.watch();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(start).toEqual(['GET /news']);
    expect(offers.list.map((offer) => offer.name)).toEqual(['Cloak of Protection']);
    expect(turns.news).toMatchObject([{ state: 'now', name: 'Wren' }]);
    service.turns.turns.length = 0;
    expect(await during(tick)).toEqual(['GET /news']);
    expect(turns.news).toEqual([]);
  });

  test('the open Lager comes along with its version, and is read only when that is a new one', async () => {
    const { campaign, mara, lager, offers, turns, during } = await page();
    offers.watch();
    turns.watch();
    lager.watch();
    await vi.advanceTimersByTimeAsync(0);
    expect(lager.status).toBe('ready');
    expect(await during(tick)).toEqual(['GET /news']);
    await mara.changeLager([GROUP], 'r-1', campaign);
    expect(await during(tick)).toEqual(['GET /news', 'GET /lager']);
    expect(lager.lager?.groups).toMatchObject([{ name: 'Materials' }]);
    expect(await during(tick)).toEqual(['GET /news']);
  });

  test('a hidden page asks nothing; shown again, the next tick does', async () => {
    const { lager, offers, turns, during } = await page();
    offers.watch();
    turns.watch();
    lager.watch();
    await vi.advanceTimersByTimeAsync(0);
    const shown = { visibilityState: 'hidden' };
    vi.stubGlobal('document', shown);
    expect(await during(tick)).toEqual([]);
    shown.visibilityState = 'visible';
    expect(await during(tick)).toEqual(['GET /news']);
  });

  test('while one waits for its answer no second one goes out; the answer reaches all of them', async () => {
    const { service, campaign, mara, lager, offers, turns } = await page();
    offers.watch();
    turns.watch();
    lager.watch();
    await vi.advanceTimersByTimeAsync(0);
    await mara.changeLager([GROUP], 'r-1', campaign);
    service.silent = (request) => request === 'GET /news';
    await tick();
    await tick();
    await tick();
    expect(service.hangingCount).toBe(1);
    await mara.offer({ campaign, name: 'Wand of Web' });
    service.answerHanging();
    await vi.advanceTimersByTimeAsync(0);
    expect(offers.list).toHaveLength(1);
    expect(lager.lager?.groups).toHaveLength(1);
  });

  test('two reads without an answer call the Lager’s line bad, the next answer calls it fine', async () => {
    const { service, lager, offers } = await page();
    offers.watch();
    lager.watch();
    await vi.advanceTimersByTimeAsync(0);
    service.offline = true;
    await tick();
    expect(offers.status).toBe('offline');
    expect(lager.weak).toBe(false);
    await tick();
    expect(lager.weak).toBe(true);
    service.offline = false;
    await tick();
    expect([lager.weak, lager.status, offers.status]).toEqual([false, 'ready', 'ready']);
  });

  test('taken out of the Lager’s campaign, the player still gets the rest', async () => {
    const { service, lager, offers, turns, mara } = await page();
    const other = service.addCampaign('The Salt Road', 'Mara', ['Bram']);
    offers.watch();
    turns.watch();
    lager.watch();
    await vi.advanceTimersByTimeAsync(0);
    service.campaigns[0]!.players = [];
    await mara.offer({ campaign: other, name: 'Rope of Climbing' });
    await tick();
    expect(lager.status).toBe('outside');
    expect(offers.list.map((offer) => offer.name)).toEqual(['Rope of Climbing']);
  });

  test('signed out while the answer is on its way: none of it is shown', async () => {
    const { service, campaign, shown, mara, offers, turns } = await page();
    offers.watch();
    turns.watch();
    await vi.advanceTimersByTimeAsync(0);
    await mara.offer({ campaign, name: 'Wand of Web' });
    await mara.sendTurn(campaign, { round: 1, now: 'Bram', nowName: 'Wren', next: null, nextName: '' });
    service.silent = (request) => request === 'GET /news';
    await tick();
    expect(service.hangingCount).toBe(1);
    shown.player = null;
    service.answerHanging();
    await vi.advanceTimersByTimeAsync(0);
    expect([offers.list, turns.news]).toEqual([[], []]);
  });

  test('another campaign’s Lager opened while the answer is on its way: the old one doesn’t come back', async () => {
    const { service, campaign, shown, mara, lager } = await page();
    const other = service.addCampaign('The Salt Road', 'Mara', ['Bram']);
    lager.watch();
    await vi.advanceTimersByTimeAsync(0);
    await mara.changeLager([GROUP], 'r-1', campaign);
    service.silent = (request) => request === 'GET /news';
    await tick();
    expect(service.hangingCount).toBe(1);
    shown.campaign = other;
    await lager.refresh();
    expect(lager.status).toBe('ready');
    service.answerHanging();
    await vi.advanceTimersByTimeAsync(0);
    expect(lager.lager?.groups).toEqual([]);
    await tick();
    expect(lager.lager?.groups).toEqual([]);
  });

  test('a refused question says nothing about the Lager: it is read on its own', async () => {
    const { lager, during } = await page();
    lager.watch();
    await vi.advanceTimersByTimeAsync(0);
    vi.spyOn(SyncApi.prototype, 'news').mockRejectedValue(new SyncRefused(404, {}));
    expect(await during(tick)).toEqual(['GET /lager']);
    expect(lager.status).toBe('ready');
    vi.restoreAllMocks();
  });

  test('a store watched in two places is asked for once, until both are gone', async () => {
    const { lager, offers, during } = await page();
    const stopPanel = lager.watch();
    const stopLine = lager.watch();
    const stopOffers = offers.watch();
    await vi.advanceTimersByTimeAsync(0);
    stopPanel();
    stopPanel();
    expect(await during(tick)).toEqual(['GET /news']);
    stopLine();
    vi.spyOn(SyncApi.prototype, 'news');
    await tick();
    // The Lager isn't on screen any more: its version isn't asked for.
    expect(SyncApi.prototype.news).toHaveBeenLastCalledWith(undefined);
    vi.restoreAllMocks();
    stopOffers();
    expect(await during(tick)).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
