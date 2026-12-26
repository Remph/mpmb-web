// "Reload" waits until everything is stored (reload.svelte.ts).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { leave } from './leave.svelte.ts';
import { SafeReload } from './reload.svelte.ts';
import { typing } from './typed.svelte.ts';

/** A promise the test settles. */
function held<T>() {
  let settle = (_: T): void => undefined;
  const promise = new Promise<T>((resolve) => (settle = resolve));
  return { promise, settle };
}

const soon = () => new Promise((resolve) => setTimeout(resolve));

afterEach(() => typing.forget());

describe('the reload for a new version', () => {
  it('applies what is typed, waits for the storing, then reloads once', async () => {
    const go = vi.fn();
    const reload = new SafeReload(go);
    const stored = held<boolean>();
    const applied = vi.fn();
    reload.asks(() => {
      expect(applied).toHaveBeenCalled();
      return stored.promise;
    });
    typing.addLeaving({}, applied);
    const first = reload.reload();
    const second = reload.reload();
    await soon();
    expect([reload.state, go.mock.calls.length]).toEqual(['saving', 0]);
    stored.settle(true);
    await Promise.all([first, second]);
    expect(applied).toHaveBeenCalledOnce();
    expect(go).toHaveBeenCalledOnce();
  });

  it('stores again what the player typed meanwhile', async () => {
    const go = vi.fn();
    const reload = new SafeReload(go);
    const late = vi.fn();
    let asked = 0;
    reload.asks(() => {
      asked += 1;
      if (asked === 1) typing.addLeaving({}, late);
      return Promise.resolve(true);
    });
    await reload.reload();
    expect([asked, late.mock.calls.length, go.mock.calls.length]).toEqual([2, 1, 1]);
  });

  it('waits for an item halfway between two places, also when the move fails', async () => {
    const go = vi.fn();
    const reload = new SafeReload(go);
    const move = held<string>();
    const moving = reload.during(move.promise);
    const failing = reload.during(Promise.reject(new Error('no answer')));
    await expect(failing).rejects.toThrow('no answer');
    const done = reload.reload();
    await soon();
    expect(go).not.toHaveBeenCalled();
    move.settle('there');
    expect(await moving).toBe('there');
    await done;
    expect(go).toHaveBeenCalledOnce();
  });

  it('stays when something could not be stored; only "Reload anyway" goes on without it', async () => {
    const go = vi.fn();
    const reload = new SafeReload(go);
    const store = vi.fn(() => Promise.resolve(false));
    reload.asks(store);
    await reload.reload();
    expect([reload.state, go.mock.calls.length]).toEqual(['unsaved', 0]);
    // From the Sheet menu, whose line doesn't say so: it tries again, but loses nothing.
    await reload.reload();
    expect([store.mock.calls.length, go.mock.calls.length]).toEqual([2, 0]);
    await reload.reload(true);
    expect([store.mock.calls.length, go.mock.calls.length]).toEqual([3, 1]);
  });

  it('is going until the new page is there, or the player stopped it', async () => {
    vi.useFakeTimers();
    const go = vi.fn();
    const reload = new SafeReload(go);
    await reload.reload();
    await reload.reload();
    expect([reload.state, go.mock.calls.length]).toEqual(['going', 1]);
    vi.advanceTimersByTime(10_000);
    expect(reload.state).toBe('idle');
    vi.useRealTimers();
  });

  it('given up while it waits, it never reloads', async () => {
    const go = vi.fn();
    const reload = new SafeReload(go);
    const stored = held<boolean>();
    reload.asks(() => stored.promise);
    const done = reload.reload();
    reload.giveUp();
    stored.settle(true);
    await done;
    expect([reload.state, go.mock.calls.length]).toEqual(['idle', 0]);
  });

  it('lets a page with something unsaved ask first', async () => {
    const go = vi.fn();
    const reload = new SafeReload(go);
    vi.stubGlobal('location', { hash: '#/dm/new' });
    const end = leave.guard(() => true);
    await reload.reload();
    expect([reload.state, go.mock.calls.length]).toEqual(['idle', 0]);
    leave.go();
    await soon();
    expect(go).toHaveBeenCalledOnce();
    end();
    vi.unstubAllGlobals();
  });
});
