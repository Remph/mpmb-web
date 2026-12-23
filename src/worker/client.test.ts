/* eslint-disable ts-patterns/no-magic-numbers -- buffer offsets and counts are the test data */
// The page's side of the worker, with a stand-in worker: which worker gets which answer, and what
// happens to commands when a worker dies.
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { AlertReply, DialogReply, DialogView } from '../engine/host.ts';
import { PopUpStack } from '../popups/popups.svelte.ts';
import { CHANNEL_BYTES, waitForAnswer } from './channel.ts';
import { EngineClient } from './client.ts';
import type { PopUps, WorkerLike } from './client.ts';
import type { FromWorker, Summary, ToWorker } from './protocol.ts';

class FakeWorker implements WorkerLike {
  readonly received: ToWorker[] = [];
  onmessage: ((event: MessageEvent<FromWorker>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  terminated = false;

  postMessage(message: ToWorker): void {
    this.received.push(message);
  }
  terminate(): void {
    this.terminated = true;
  }
  /** What the worker would post to the page. */
  emit(message: FromWorker): void {
    this.onmessage?.({ data: message } as MessageEvent<FromWorker>);
  }
  get buffer(): SharedArrayBuffer | null {
    const setup = this.received[0];
    return setup?.type === 'setup' ? setup.buffer : null;
  }
}

const popUps = (alert: PopUps['alert'], openFile: PopUps['openFile'] = () => Promise.resolve(null)): PopUps => ({
  alert,
  dialog: () => Promise.reject(new Error('no dialogs here')),
  menu: () => Promise.resolve(null),
  openFile,
});

const workers = (): { all: FakeWorker[]; make: () => FakeWorker } => {
  const all: FakeWorker[] = [];
  return {
    all,
    make: () => {
      const worker = new FakeWorker();
      all.push(worker);
      return worker;
    },
  };
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('reading the items of add-on scripts', () => {
  test('ends its worker with the answer', async () => {
    const { all, make } = workers();
    const client = new EngineClient(
      popUps(() => Promise.reject(new Error('no alerts here'))),
      make,
    );
    const asked = client.scriptItems([{ key: 'one', text: 'x' }]);
    const command = all[0]!.received[1];
    expect(command).toMatchObject({ command: { type: 'scriptItems', files: [{ key: 'one', text: 'x' }] } });
    const items = { items: [], broken: ['one'] };
    all[0]!.emit({
      type: 'done',
      id: command?.type === 'command' ? command.id : 0,
      result: items,
      summary: {} as Summary,
    });
    expect(await asked).toEqual(items);
    expect(all[0]!.terminated).toBe(true);
  });

  test('ends it too when a script never comes to an end', async () => {
    const { all, make } = workers();
    const client = new EngineClient(
      popUps(() => Promise.reject(new Error('no alerts here'))),
      make,
    );
    await expect(client.scriptItems([{ key: 'loop', text: 'for (;;);' }], 5)).rejects.toThrow('too long');
    expect(all[0]!.terminated).toBe(true);
  });
});

describe('engine client', () => {
  test('an answer to a closed sheet’s pop-up does not reach the next sheet’s worker', async () => {
    // Shared memory needs a cross-origin isolated page; Node has SharedArrayBuffer, so pretend.
    vi.stubGlobal('crossOriginIsolated', true);
    let answer: (reply: AlertReply) => void = () => undefined;
    const pending = new Promise<AlertReply>((resolve) => (answer = resolve));
    const { all, make } = workers();
    const client = new EngineClient(
      popUps(() => pending),
      make,
    );
    const first = client.open().catch(() => 'closed');
    all[0]?.emit({ type: 'ask', ask: { kind: 'alert', request: { message: '?', title: '', icon: 0, buttons: 0 } } });
    void client.open();
    answer({ answer: 1 });
    await pending;
    await Promise.resolve();
    expect(await first).toBe('closed');
    const [old, next] = all;
    expect(old?.buffer).not.toBe(next?.buffer);
    // State 1 means "answer ready" (channel.ts); the new worker's channel must still be empty.
    expect(new Int32Array(next?.buffer ?? new SharedArrayBuffer(8))[0]).toBe(0);
    expect(new Int32Array(old?.buffer ?? new SharedArrayBuffer(8))[0]).toBe(1);
  });

  test('a closed worker’s last messages are dropped', async () => {
    const { all, make } = workers();
    const client = new EngineClient(
      popUps(() => Promise.resolve({ answer: 1 })),
      make,
    );
    void client.open().catch(() => undefined);
    void client.open();
    all[0]?.emit({ type: 'fields', changed: { Old: {} as never }, removed: [] });
    all[1]?.emit({ type: 'fields', changed: { New: {} as never }, removed: [] });
    expect(Object.keys(client.fields)).toEqual(['New']);
    expect(all[0]?.terminated).toBe(true);
  });

  test('the worker asking for a file opens the page’s picker, and its answer goes back', async () => {
    vi.stubGlobal('crossOriginIsolated', true);
    const { all, make } = workers();
    const openFile = vi.fn(() => Promise.resolve('var iFileName = "a.js";'));
    const client = new EngineClient(
      popUps(() => Promise.resolve({ answer: 1 }), openFile),
      make,
    );
    void client.open().catch(() => undefined);
    all[0]?.emit({ type: 'ask', ask: { kind: 'file' } });
    await vi.waitFor(() => expect(new Int32Array(all[0]?.buffer ?? new SharedArrayBuffer(8))[0]).toBe(1));
    expect(openFile).toHaveBeenCalledOnce();
  });

  test('an answer too large for the channel still wakes the worker, with "cancelled"', async () => {
    vi.stubGlobal('crossOriginIsolated', true);
    const { all, make } = workers();
    const client = new EngineClient(
      popUps(
        () => Promise.resolve({ answer: 1 }),
        () => Promise.resolve('x'.repeat(CHANNEL_BYTES)),
      ),
      make,
    );
    void client.open().catch(() => undefined);
    all[0]?.emit({ type: 'ask', ask: { kind: 'file' } });
    const buffer = all[0]?.buffer ?? new SharedArrayBuffer(8);
    await vi.waitFor(() => expect(new Int32Array(buffer)[0]).toBe(1));
    expect(waitForAnswer({ buffer })).toBeNull();
  });

  test('a worker that crashes takes its open windows with it: nothing would answer them any more', () => {
    vi.stubGlobal('crossOriginIsolated', true);
    const { all, make } = workers();
    const stack = new PopUpStack();
    const client = new EngineClient(stack, make);
    client.open().catch(() => undefined);
    all[0]?.emit({
      type: 'ask',
      ask: { kind: 'dialog', view: { title: 'Weapon' } as unknown as DialogView, first: true },
    });
    // The app's own question on top has nothing to do with the engine.
    void stack.choose({ title: 'Delete?', message: '', buttons: [], cancel: 'no' });
    const [weapon] = stack.entries;
    stack.answerDialog(weapon?.id ?? 0, {} as DialogReply);
    all[0]?.onerror?.({ message: 'out of memory' } as ErrorEvent);
    expect(stack.entries.map((e) => e.kind)).toEqual(['choice']);
  });

  test('a worker that fails rejects the commands waiting for it', async () => {
    const { all, make } = workers();
    const client = new EngineClient(
      popUps(() => Promise.resolve({ answer: 1 })),
      make,
    );
    const opening = client.open();
    all[0]?.onerror?.({ message: 'SyntaxError in the worker' } as ErrorEvent);
    await expect(opening).rejects.toThrow('The engine stopped: SyntaxError in the worker');
    await expect(client.edit('A', '1')).rejects.toThrow('No sheet open');
  });
});
