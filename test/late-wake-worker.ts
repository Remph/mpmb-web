// A Node worker thread for test/late-wake.test.ts: one side of a link or a pop-up's channel, as the engine worker is.
import { parentPort, workerData } from 'node:worker_threads';
import { waitForAnswer } from '../src/worker/channel.ts';
import { sendReply, waitForReply } from '../src/worker/link.ts';

const { buffer, side, text } = workerData as {
  buffer: SharedArrayBuffer;
  side: 'asks over the link' | 'asks the player' | 'answers';
  text?: string;
};
if (side === 'answers') sendReply({ buffer }, text ?? '');
else {
  const next = (): unknown => (side === 'asks the player' ? waitForAnswer({ buffer }) : waitForReply({ buffer }));
  parentPort?.postMessage(next());
  parentPort?.postMessage(next());
}
