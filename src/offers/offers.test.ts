/* eslint-disable ts-patterns/no-magic-numbers -- rolls and ids are the test data */
import { describe, expect, it, vi } from 'vitest';
import { FakeSync } from '../../test/fake-sync.ts';
import type { KeyValues } from '../sync/account.ts';
import { SyncApi } from '../sync/api.ts';
import type { CharacterMeta } from '../store/characters.ts';
import { OfferStore } from './offers.svelte.ts';
import { charactersFor, nextWindow, owes, REMIND_MS, stepKey } from './offers.ts';
import type { Offer, OfferReply } from './protocol.ts';

const reply = (player: string, answer: OfferReply['answer'] = null, roll: number | null = null, rolling = false) => ({
  player,
  answer,
  roll,
  rolling,
});

function offer(id: number, state: Offer['state'], replies: OfferReply[], winner: string | null = null): Offer {
  return {
    id,
    campaign: 1,
    name: `Item ${id}`,
    rarity: '',
    note: '',
    by: 'Mara',
    to: null,
    state,
    winner,
    round: 0,
    created: 0,
    updated: 0,
    replies,
  };
}

const none = { closed: new Set<string>(), followed: new Set<number>() };
const leadsNone = () => false;

describe('which hand-out window shows', () => {
  it('puts a roll-off first, then an answer owed, then an item won', () => {
    const answer = offer(1, 'open', [reply('Bram'), reply('Cora')]);
    const won = offer(2, 'won', [reply('Bram', 'want')], 'Bram');
    const roll = offer(3, 'rolling', [reply('Bram', 'want', null, true), reply('Cora', 'want', 12, true)]);
    expect(nextWindow([answer, won, roll], 'Bram', leadsNone, none)).toMatchObject({ kind: 'roll', offer: { id: 3 } });
    expect(nextWindow([answer, won], 'Bram', leadsNone, none)).toMatchObject({ kind: 'answer', offer: { id: 1 } });
    expect(nextWindow([won], 'Bram', leadsNone, none)).toMatchObject({ kind: 'won' });
    // Answered already, or not asked: nothing.
    expect(nextWindow([offer(1, 'open', [reply('Bram', 'pass')])], 'Bram', leadsNone, none)).toBeNull();
    expect(nextWindow([answer], 'Dana', leadsNone, none)).toBeNull();
  });

  it('asks the game master only when several want it', () => {
    const contested = offer(1, 'contested', [reply('Bram', 'want'), reply('Cora', 'want')]);
    expect(nextWindow([contested], 'Mara', () => true, none)).toMatchObject({ kind: 'decide' });
    expect(nextWindow([contested], 'Mara', leadsNone, none)).toBeNull();
    expect(nextWindow([offer(2, 'open', [reply('Bram')])], 'Mara', () => true, none)).toBeNull();
  });

  it('keeps a window closed with Later until the offer moves on', () => {
    const open = offer(1, 'open', [reply('Bram'), reply('Cora')]);
    const closed = { closed: new Set(['1:open:0']), followed: new Set<number>() };
    expect(nextWindow([open], 'Bram', leadsNone, closed)).toBeNull();
    const rolling = { ...open, state: 'rolling' as const, replies: [reply('Bram', 'want', null, true)] };
    expect(nextWindow([rolling], 'Bram', leadsNone, closed)).toMatchObject({ kind: 'roll' });
  });

  it('tells a player who wanted it how it ended, only when this device saw it running', () => {
    const lost = offer(1, 'won', [reply('Bram', 'want', 4), reply('Cora', 'want', 17)], 'Cora');
    expect(nextWindow([lost], 'Bram', leadsNone, none)).toBeNull();
    const seen = { closed: new Set<string>(), followed: new Set([1]) };
    expect(nextWindow([lost], 'Bram', leadsNone, seen)).toMatchObject({ kind: 'result' });
    expect(nextWindow([{ ...lost, replies: [reply('Bram', 'pass')] }], 'Bram', leadsNone, seen)).toBeNull();
    // The winner left the campaign: nobody to name.
    expect(nextWindow([{ ...lost, winner: null }], 'Bram', leadsNone, seen)).toBeNull();
    expect(nextWindow([{ ...lost, state: 'lager', winner: null }], 'Bram', leadsNone, seen)).not.toBeNull();
    // Closed, it doesn't come back when the winner puts the item into a character.
    const closed = { ...seen, closed: new Set([stepKey(lost)]) };
    expect(nextWindow([{ ...lost, state: 'taken' }], 'Bram', leadsNone, closed)).toBeNull();
  });
});

describe('what an offer still waits for', () => {
  const owed = (state: Offer['state'], own: OfferReply, winner: string | null = null) =>
    owes(offer(1, state, [own, reply('Cora', 'want')], winner), 'Bram', leadsNone);

  it('an answer, a roll and a character for the item, each only until it is there', () => {
    expect(owed('open', reply('Bram'))).toBe(true);
    expect(owed('open', reply('Bram', 'want'))).toBe(false);
    expect(owed('rolling', reply('Bram', 'want', null, true))).toBe(true);
    expect(owed('rolling', reply('Bram', 'want', 12, true))).toBe(false);
    // Out after a lost tie: the others roll on.
    expect(owed('rolling', reply('Bram', 'want'))).toBe(false);
    expect(owed('won', reply('Bram', 'want'), 'Bram')).toBe(true);
    expect(owed('taken', reply('Bram', 'want'), 'Bram')).toBe(false);
    // Someone else's: the window only told how it ended.
    expect(owed('won', reply('Bram', 'want'), 'Cora')).toBe(false);
    expect(owes(offer(1, 'open', [reply('Cora')]), 'Bram', leadsNone)).toBe(false);
  });

  it('the game master’s call, not the players’ answers or rolls', () => {
    const asked = [reply('Bram', 'want'), reply('Cora', 'want')];
    expect(owes(offer(1, 'contested', asked), 'Mara', () => true)).toBe(true);
    expect(owes(offer(1, 'contested', asked), 'Bram', leadsNone)).toBe(false);
    for (const state of ['open', 'rolling', 'won', 'lager', 'cancelled'] as const) {
      expect(owes(offer(1, state, asked, 'Cora'), 'Mara', () => true)).toBe(false);
    }
  });
});

describe('where a won item can go', () => {
  const meta = (id: string, campaign?: number | 'none'): CharacterMeta =>
    ({ id, name: id, classes: '', species: '', campaign }) as CharacterMeta;

  it('lists the characters of the offer’s campaign, unset ones counting for the first campaign', () => {
    const list = [meta('Wren', 1), meta('Ash', 2), meta('Pip'), meta('Hob', 'none')];
    expect(charactersFor({ campaign: 1 }, list, 1).list.map((m) => m.id)).toEqual(['Wren', 'Pip']);
    expect(charactersFor({ campaign: 2 }, list, 1)).toMatchObject({ list: [{ id: 'Ash' }], inCampaign: true });
  });

  it('offers all but those in no campaign when none plays in it', () => {
    const list = [meta('Wren', 1), meta('Hob', 'none')];
    expect(charactersFor({ campaign: 3 }, list, 1)).toMatchObject({ list: [{ id: 'Wren' }], inCampaign: false });
  });
});

function memory(): KeyValues {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
}

async function device(service: FakeSync, code: string, storage = memory()) {
  let token: string | null = null;
  const api = new SyncApi(() => token, 'https://sync.test', service.fetcher);
  const login = await api.login(code, 'Laptop');
  token = login.token;
  return new OfferStore(api, () => login.player, storage);
}

function table(): FakeSync {
  const service = new FakeSync();
  service.addPlayer('Mara', 'mara-code');
  service.addPlayer('Bram', 'bram-code');
  service.addPlayer('Cora', 'cora-code');
  service.addCampaign('Ashfall', 'Mara', ['Bram', 'Cora']);
  return service;
}

describe('the hand-out store', () => {
  it('runs an offer from the game master through a tied roll-off to the Lager entry of the winner’s character', async () => {
    const service = table();
    const mara = await device(service, 'mara-code');
    const bram = await device(service, 'bram-code');
    const cora = await device(service, 'cora-code');
    const made = await mara.make({ campaign: 1, name: 'Cloak of Protection', rarity: 'uncommon' }, 'row');
    expect(made).toMatchObject({ state: 'open', replies: [{ player: 'Bram' }, { player: 'Cora' }] });
    await Promise.all([bram.refresh(), cora.refresh()]);
    expect(bram.list).toHaveLength(1);
    await bram.answer(1, true);
    await cora.answer(1, true);
    await mara.refresh();
    expect(mara.find(1)?.state).toBe('contested');
    await mara.decide(1, { roll: true });
    service.offers.rolls.push(15, 15, 9, 18);
    await bram.roll(1);
    // Sent again after a lost answer, it changes nothing: Bram's roll stays.
    expect((await mara.decide(1, { roll: true }))?.replies[0]).toMatchObject({ player: 'Bram', roll: 15 });
    expect((await cora.roll(1))?.round).toBe(1);
    await bram.roll(1);
    const won = await cora.roll(1);
    expect(won).toMatchObject({ state: 'won', winner: 'Cora' });
    // Bram can't take what Cora won.
    expect(await bram.taken({ offer: 1, character: 'x', place: 'Wren', name: 'Cloak of Protection' })).toBeNull();
    expect(bram.failed).toBe('refused');
    cora.noteTaken({ offer: 1, character: 'c-1', place: 'Ysolde', name: 'Cloak of Protection' });
    expect(
      await cora.taken({ offer: 1, character: 'c-1', place: 'Ysolde', name: 'Cloak of Protection' }),
    ).toMatchObject({
      state: 'taken',
    });
    // The note goes with the next read, which says the service has it.
    await cora.refresh();
    expect(cora.pending).toEqual([]);
    expect(service.lagerOf(1).items).toEqual([
      expect.objectContaining({ name: 'Cloak of Protection', place: 'Ysolde', rarity: 'uncommon' }),
    ]);
  });

  it('keeps the note of an item in a sheet until the service hears it, across a reload', async () => {
    const service = table();
    const storage = memory();
    const mara = await device(service, 'mara-code');
    await mara.make({ campaign: 1, name: 'Wand of Web', to: 'Bram' }, 'row');
    const bram = await device(service, 'bram-code', storage);
    const entry = { offer: 1, character: 'b-1', place: 'Wren', name: 'Wand of Web' };
    bram.noteTaken(entry);
    service.offline = true;
    expect(await bram.taken(entry)).toBeNull();
    expect(bram.failed).toBe('offline');
    // The page opens again: the note is still there, and sending it again is all that is left.
    const again = await device(service, 'bram-code', storage).catch(() => null);
    expect(again).toBeNull();
    service.offline = false;
    const reloaded = await device(service, 'bram-code', storage);
    expect(reloaded.pendingFor(1)).toEqual(entry);
    expect(await reloaded.taken(entry)).toMatchObject({ state: 'taken' });
    expect(reloaded.pending).toEqual([]);
    expect(storage.getItem('mpmb-web.offer-taken')).toBeNull();
    expect(service.lagerOf(1).items).toHaveLength(1);
  });

  it('asks one question at a time, and an old one’s failure does not count against a newer answer', async () => {
    const service = table();
    const bram = await device(service, 'bram-code');
    service.silent = true;
    bram.look();
    bram.look();
    await vi.waitFor(() => expect(service.hangingCount).toBe(1));
    service.silent = false;
    expect(await bram.refresh()).toBe(true);
    service.loseHanging();
    await vi.waitFor(() => {
      bram.look();
      expect(service.log.filter((line) => line === 'GET /news')).toHaveLength(2);
    });
    expect(bram.status).toBe('ready');
    service.offline = true;
    expect(await bram.refresh()).toBe(false);
    expect(bram.status).toBe('offline');
  });

  it('keeps a note for each of two items the service has not heard of', async () => {
    const service = table();
    const storage = memory();
    const mara = await device(service, 'mara-code');
    await mara.make({ campaign: 1, name: 'Wand of Web', to: 'Bram' }, 'row 1');
    await mara.make({ campaign: 1, name: 'Rope of Climbing', to: 'Bram' }, 'row 2');
    const bram = await device(service, 'bram-code', storage);
    bram.noteTaken({ offer: 1, character: 'b-1', place: 'Wren', name: 'Wand of Web' });
    bram.noteTaken({ offer: 2, character: 'b-2', place: 'Ash', name: 'Rope of Climbing' });
    const again = await device(service, 'bram-code', storage);
    expect(again.pendingFor(1)).toMatchObject({ character: 'b-1' });
    expect(again.pendingFor(2)).toMatchObject({ character: 'b-2' });
  });

  it('makes one hand-out when the first try’s answer got lost', async () => {
    const service = table();
    let lost = true;
    const api = new SyncApi(
      () => token,
      'https://sync.test',
      async (...request) => {
        const answer = await service.fetcher(...request);
        if (!lost || !String(request[0]).endsWith('/offers')) return answer;
        lost = false;
        throw new TypeError('network');
      },
    );
    let token: string | null = null;
    token = (await api.login('mara-code', 'Laptop')).token;
    const mara = new OfferStore(api, () => 'Mara', memory());
    const item = { campaign: 1, name: 'Wand of Web' };
    expect(await mara.make(item, 'row 1')).toBeNull();
    expect(mara.failed).toBe('offline');
    expect(await mara.make(item, 'row 1')).toMatchObject({ id: 1 });
    expect(service.offers.offers).toHaveLength(1);
    // The same row handed out again later (taken back) is a new hand-out.
    expect(await mara.make(item, 'row 1')).toMatchObject({ id: 2 });
  });

  it('remembers which offers it saw running and forgets them for another player', async () => {
    const service = table();
    const mara = await device(service, 'mara-code');
    await mara.make({ campaign: 1, name: 'Wand of Web' }, 'row');
    await mara.refresh();
    expect(mara.followed).toEqual([1]);
    mara.close(mara.list[0] as Offer);
    expect(mara.closed).toEqual(['1:open:0']);
  });

  it('shows a window closed to open a character again, once', async () => {
    const service = table();
    const mara = await device(service, 'mara-code');
    await mara.make({ campaign: 1, name: 'Wand of Web' }, 'row 1');
    await mara.make({ campaign: 1, name: 'Cloak of Protection' }, 'row 2');
    const [web, cloak] = mara.list as [Offer, Offer];
    mara.close(web, true);
    mara.close(cloak);
    mara.reopenUnread();
    expect(mara.closed).toEqual(['2:open:0']);
    // Closed again with its text read: it stays closed when the next character opens.
    mara.close(web);
    mara.reopenUnread();
    expect(mara.closed).toEqual(['2:open:0', '1:open:0']);
  });

  it('brings back a window that still waits for the player a while after Later, without a reload', async () => {
    const service = table();
    const storage = memory();
    const mara = await device(service, 'mara-code');
    await mara.make({ campaign: 1, name: 'Wand of Web' }, 'row 1');
    await mara.make({ campaign: 1, name: 'Cloak of Protection' }, 'row 2');
    await mara.refresh();
    const [web, cloak] = mara.list as [Offer, Offer];
    let now = 1000;
    let token: string | null = null;
    const api = new SyncApi(() => token, 'https://sync.test', service.fetcher);
    token = (await api.login('bram-code', 'Laptop')).token;
    const bram = new OfferStore(
      api,
      () => 'Bram',
      storage,
      () => now,
    );
    await bram.refresh();
    const due = () => bram.remindDue((offer) => owes(offer, 'Bram', leadsNone));
    bram.close(web);
    bram.close(cloak);
    now += REMIND_MS - 1;
    due();
    expect(bram.closed).toEqual(['1:open:0', '2:open:0']);
    // Answered on another device meanwhile: nothing is owed there any more, so it stays closed.
    await api.answerOffer(cloak.id, true);
    await bram.refresh();
    now += 1;
    due();
    expect(bram.closed).toEqual(['2:open:0']);
    // Closed again, it waits the whole time again.
    bram.close(web);
    now += REMIND_MS - 1;
    due();
    expect(bram.closed).toContain('1:open:0');
  });
});
