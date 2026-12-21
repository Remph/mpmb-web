/* eslint-disable ts-patterns/no-magic-numbers -- rounds are the test data */
import { describe, expect, it } from 'vitest';
import { SyncOffline, type SyncApi } from '../sync/api.ts';
import type { TurnSend } from './protocol.ts';
import { TurnStore } from './turns.svelte.ts';

const turn = (round: number): TurnSend => ({ round, now: 'Bram', nowName: 'Wren', next: null, nextName: '' });

/** A service whose answers wait until the test lets them go. */
function slowApi() {
  const calls: string[] = [];
  const waiting: (() => void)[] = [];
  let failing = false;
  const answer = (call: string) => {
    calls.push(call);
    return new Promise<void>((resolve, reject) =>
      waiting.push(() => (failing ? reject(new SyncOffline()) : resolve())),
    );
  };
  const api = {
    sendTurn: (campaign: number, sent: TurnSend) => answer(`send ${campaign} ${sent.round}`),
    endTurns: (campaign: number) => answer(`end ${campaign}`),
  } as unknown as SyncApi;
  const release = async () => {
    waiting.shift()?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return { api, calls, release, fail: (on: boolean) => (failing = on) };
}

describe('TurnStore sending', () => {
  it('sends one turn at a time, and only the newest of those that piled up', async () => {
    const { api, calls, release } = slowApi();
    const store = new TurnStore(api, () => 'Mara');
    void store.send(1, turn(1));
    void store.send(1, turn(2));
    void store.send(1, turn(3));
    await release();
    await release();
    expect(calls).toEqual(['send 1 1', 'send 1 3']);
    expect(store.sent).toBe('sent');
  });

  it('doesn’t send a turn the service already has, and keeps an end behind another campaign’s turn', async () => {
    const { api, calls, release } = slowApi();
    const store = new TurnStore(api, () => 'Mara');
    void store.send(1, turn(1));
    await release();
    void store.send(1, turn(1));
    void store.send(2, turn(1));
    void store.end(1);
    await release();
    await release();
    expect(calls).toEqual(['send 1 1', 'send 2 1', 'end 1']);
  });

  it('says when a turn didn’t get through, and sends it again with the next change', async () => {
    const { api, calls, release, fail } = slowApi();
    const store = new TurnStore(api, () => 'Mara');
    fail(true);
    void store.send(1, turn(1));
    await release();
    expect(store.sent).toBe('offline');
    fail(false);
    void store.send(1, turn(1));
    await release();
    expect(calls).toEqual(['send 1 1', 'send 1 1']);
    expect(store.sent).toBe('sent');
  });
});
