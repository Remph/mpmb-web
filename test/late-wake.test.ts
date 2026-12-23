// A wake-up that comes late: the side that wrote an answer is held up before it wakes the other, which has seen the
// answer without sleeping, gone on and fallen asleep on its next question. That happens on a busy machine; here the
// test wakes a sleeping worker without an answer.
import { once } from 'node:events';
import { Worker } from 'node:worker_threads';
import { expect, test } from 'vitest';
import { createChannel, sendAnswer } from '../src/worker/channel.ts';
import { createLink, sendReply, waitForReply } from '../src/worker/link.ts';

const BYTES = 1024;
/** Small enough that a text goes over the link in several pieces. */
const FEW_BYTES = 7;

const start = (workerData: object): Worker =>
  new Worker(new URL('late-wake-worker.ts', import.meta.url), { workerData });

/** Wakes the worker once it sleeps on the buffer's state, and says nothing new. */
async function wakeForNothing(buffer: SharedArrayBuffer): Promise<void> {
  const header = new Int32Array(buffer, 0, 1);
  while (Atomics.notify(header, 0) === 0) await new Promise((resolve) => setTimeout(resolve, 1));
}

const nextMessage = async (worker: Worker): Promise<unknown> => ((await once(worker, 'message')) as unknown[])[0];

test.each([
  {
    side: 'asks over the link',
    ...createLink(BYTES),
    send: (b: SharedArrayBuffer, t: string) => sendReply({ buffer: b }, t),
  },
  {
    side: 'asks the player',
    ...createChannel(BYTES),
    send: (b: SharedArrayBuffer, t: string) => sendAnswer({ buffer: b }, t),
  },
])(
  'a worker that $side sleeps on after a late wake-up, instead of taking the last answer again',
  async ({ side, buffer, send }) => {
    const worker = start({ buffer, side });
    try {
      send(buffer, 'first');
      expect(await nextMessage(worker)).toBe('first');
      const second = nextMessage(worker);
      await wakeForNothing(buffer);
      // Asleep again, so the second wake-up finds it too.
      await wakeForNothing(buffer);
      send(buffer, 'second');
      expect(await second).toBe('second');
    } finally {
      await worker.terminate();
    }
  },
  10_000,
);

test('a worker that answers in pieces keeps the next piece back until this one is taken', async () => {
  const text = 'one piece after the other';
  const link = createLink(FEW_BYTES);
  const worker = start({ ...link, side: 'answers', text });
  try {
    await wakeForNothing(link.buffer);
    await wakeForNothing(link.buffer);
    expect(waitForReply(link)).toBe(text);
  } finally {
    await worker.terminate();
  }
});
