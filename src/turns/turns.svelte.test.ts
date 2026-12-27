/* eslint-disable ts-patterns/no-magic-numbers -- rounds are the test data */
import { describe, expect, it, vi } from 'vitest';
import { safeReload } from '../reload.svelte.ts';
import { SyncOffline, SyncRefused, type SyncApi } from '../sync/api.ts';
import type { TurnSend } from './protocol.ts';
import { TurnStore } from './turns.svelte.ts';

const turn = (round: number): TurnSend => ({ round, now: 'Bram', nowName: 'Wren', next: null, nextName: '' });

const FORBIDDEN = 403;
const FIGHT = 'fight:1';

/** A service whose answers wait until the test lets them go. */
function slowApi() {
  const calls: string[] = [];
  const waiting: (() => void)[] = [];
  let failing = false;
  const refused = new Set<number>();
  const answer = (call: string, campaign: number) => {
    calls.push(call);
    return new Promise<void>((resolve, reject) =>
      waiting.push(() => {
        if (failing) reject(new SyncOffline());
        else if (refused.has(campaign)) reject(new SyncRefused(FORBIDDEN, {}));
        else resolve();
      }),
    );
  };
  const api = {
    sendTurn: (campaign: number, sent: TurnSend) => answer(`send ${campaign} ${sent.round}`, campaign),
    news: () => (failing ? Promise.reject(new SyncOffline()) : Promise.resolve({ offers: [], turns: [] })),
    endTurns: (campaign: number) => answer(`end ${campaign}`, campaign),
  } as unknown as SyncApi;
  const release = async () => {
    waiting.shift()?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return { api, calls, release, fail: (on: boolean) => (failing = on), refused };
}

describe('TurnStore sending', () => {
  it('sends one turn at a time, and only the newest of those that piled up', async () => {
    const { api, calls, release } = slowApi();
    const store = new TurnStore(api, () => 'Mara');
    void store.send(1, FIGHT, turn(1));
    void store.send(1, FIGHT, turn(2));
    void store.send(1, FIGHT, turn(3));
    await release();
    await release();
    expect(calls).toEqual(['send 1 1', 'send 1 3']);
    expect(store.sent).toBe('sent');
  });

  it('doesn’t send a turn the service already has, and keeps an end behind another campaign’s turn', async () => {
    const { api, calls, release } = slowApi();
    const store = new TurnStore(api, () => 'Mara');
    void store.send(1, FIGHT, turn(1));
    await release();
    void store.send(1, FIGHT, turn(1));
    void store.send(2, FIGHT, turn(1));
    void store.end(1);
    await release();
    await release();
    expect(calls).toEqual(['send 1 1', 'send 2 1', 'end 1']);
  });

  it('holds up a reload until the fight’s end is there: nothing would send it again', async () => {
    const { api, release } = slowApi();
    const store = new TurnStore(api, () => 'Mara');
    const go = vi.spyOn(safeReload as unknown as { go: () => void }, 'go').mockImplementation(() => undefined);
    void store.end(1);
    const reload = safeReload.reload();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(go).not.toHaveBeenCalled();
    await release();
    await reload;
    expect(go).toHaveBeenCalledOnce();
    safeReload.giveUp();
  });

  it('says when a turn didn’t get through, and sends it again with the next change', async () => {
    const { api, calls, release, fail } = slowApi();
    const store = new TurnStore(api, () => 'Mara');
    fail(true);
    void store.send(1, FIGHT, turn(1));
    await release();
    expect(store.sent).toBe('offline');
    fail(false);
    void store.send(1, FIGHT, turn(1));
    await release();
    expect(calls).toEqual(['send 1 1', 'send 1 1']);
    expect(store.sent).toBe('sent');
  });

  it('sends what didn’t get through once the service answers again, a fight’s end too', async () => {
    const { api, calls, release, fail } = slowApi();
    const store = new TurnStore(api, () => 'Mara');
    void store.send(1, FIGHT, turn(1));
    await release();
    fail(true);
    void store.end(1);
    await release();
    await store.refresh();
    expect(calls).toEqual(['send 1 1', 'end 1']);
    fail(false);
    void store.refresh();
    await release();
    await release();
    expect(calls).toEqual(['send 1 1', 'end 1', 'end 1']);
    expect(store.sent).toBe('sent');
    // Through: the next reads don't send it again.
    await store.refresh();
    expect(calls).toHaveLength(3);
  });

  it('sends the turn before again when the one after it may have arrived without an answer', async () => {
    const { api, calls, release, fail } = slowApi();
    const store = new TurnStore(api, () => 'Mara');
    void store.send(1, FIGHT, turn(1));
    await release();
    fail(true);
    void store.send(1, FIGHT, turn(2));
    await release();
    fail(false);
    void store.send(1, FIGHT, turn(1));
    await release();
    expect(calls).toEqual(['send 1 1', 'send 1 2', 'send 1 1']);
    expect(store.sent).toBe('sent');
  });

  it('sends a turn again after another tab sent one, also when this one was still on its way', async () => {
    const { api, calls, release } = slowApi();
    const store = new TurnStore(api, () => 'Mara');
    void store.send(1, FIGHT, turn(1));
    await release();
    store.forget();
    // "Back", here, to the turn sent last from here.
    void store.send(1, FIGHT, turn(1));
    store.forget();
    await release();
    void store.send(1, FIGHT, turn(1));
    await release();
    expect(calls).toEqual(['send 1 1', 'send 1 1', 'send 1 1']);
    expect(store.sent).toBe('sent');
  });

  it('sends a new fight’s first turn, though the fight before began the same and its end went out from another tab', async () => {
    const { api, calls, release } = slowApi();
    const store = new TurnStore(api, () => 'Mara');
    void store.send(1, FIGHT, turn(1));
    await release();
    // No forget() between: this tab hasn't heard of the end yet.
    void store.send(1, 'fight:2', turn(1));
    await release();
    expect(calls).toEqual(['send 1 1', 'send 1 1']);
    expect(store.sent).toBe('sent');
  });

  it('doesn’t send an old turn that waited for the service once another tab sent a newer one', async () => {
    const { api, calls, release, fail } = slowApi();
    const store = new TurnStore(api, () => 'Mara');
    fail(true);
    void store.send(1, FIGHT, turn(1));
    await release();
    store.forget();
    expect(store.sent).toBeNull();
    fail(false);
    await store.refresh();
    expect(calls).toEqual(['send 1 1']);
  });

  it('still ends the turns of another campaign than the one the other tab sends to', async () => {
    const { api, calls, release, fail } = slowApi();
    const store = new TurnStore(api, () => 'Mara');
    fail(true);
    void store.end(1);
    await release();
    void store.end(2);
    await release();
    calls.length = 0;
    store.forget(2);
    expect(store.sent).toBe('offline');
    fail(false);
    void store.refresh();
    await release();
    await release();
    expect(calls).toEqual(['end 1']);
    expect(store.sent).toBe('sent');
  });

  it('doesn’t end again what has ended before the other tab’s fight in another campaign', async () => {
    const { api, calls, release } = slowApi();
    const store = new TurnStore(api, () => 'Mara');
    void store.end(1);
    await release();
    store.forget(2);
    expect(store.sent).toBeNull();
    void store.send(2, 'tower', turn(1));
    await release();
    await release();
    // Another device may show a fight of its own in the first campaign by now.
    expect(calls).toEqual(['end 1', 'send 2 1']);
  });

  it('isn’t held up by a campaign that refuses, and says so', async () => {
    const { api, calls, release, refused } = slowApi();
    const store = new TurnStore(api, () => 'Mara');
    void store.send(1, FIGHT, turn(1));
    await release();
    refused.add(1);
    // Moved to another campaign after losing the first one: its end is refused, the new one's turn goes out.
    void store.end(1);
    void store.send(2, FIGHT, turn(1));
    await release();
    expect(store.sent).toBe('sending');
    await release();
    void store.send(2, FIGHT, turn(2));
    await release();
    expect(calls).toEqual(['send 1 1', 'end 1', 'send 2 1', 'send 2 2']);
    expect(store.sent).toBe('sent');
    void store.send(1, FIGHT, turn(3));
    await release();
    expect(store.sent).toBe('refused');
  });
});

describe('TurnStore reading', () => {
  it('asks one question at a time, however long the answer takes', async () => {
    let asked = 0;
    let arrive = () => {};
    const news = () => {
      asked++;
      return new Promise((resolve) => (arrive = () => resolve({ offers: [], turns: [] })));
    };
    const store = new TurnStore({ news } as unknown as SyncApi, () => 'Bram');
    store.look();
    store.look();
    await vi.waitFor(() => expect(asked).toBe(1));
    arrive();
    await vi.waitFor(() => {
      store.look();
      expect(asked).toBe(2);
    });
  });
});
