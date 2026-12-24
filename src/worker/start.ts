// Starting the engine worker in the browser.
//
// In the built app each sheet gets a worker made from one Blob of the worker script, fetched once.
// Safari (WebKit) refuses to start a worker again from its cache when the server's 304 answer lacks
// the Cross-Origin-Embedder-Policy header, which servers often send on full answers only (vite
// preview does; Apache's handling of 304s varies). Opening a second sheet then failed. A blob: worker
// takes the isolation of the page and never asks the server again. In development the worker is an ES
// module that imports other files by path, which a blob can't, so it loads from its URL there.
//
// A blob: worker also takes the Content Security Policy of the page that starts it. The app's page has to reach
// its own server and the sync service, the worker nothing at all. So an empty hidden frame, whose policy adds "no
// connections" to the app's, starts it. A worker file with a policy header of its own would need every host to send
// that header with scripts, and some web servers hand out .js files without the headers set for the folder.
//
// The worker's messages arrive as objects of that frame, not of the page: `instanceof Uint8Array` is false for them, and
// Svelte's $state doesn't follow changes made inside them. Copy one before changing it in place.
import type { WorkerLike } from './client.ts';
import type { ToWorker } from './protocol.ts';
import scriptUrl from './engine.worker.ts?worker&url';

const OPTIONS: WorkerOptions = { type: 'module', name: 'mpmb-engine' };

let blobUrl: Promise<string> | null = null;

/** The worker script as a blob: URL, fetched on first use. */
function workerBlob(): Promise<string> {
  blobUrl ??= fetch(scriptUrl)
    .then((response) => {
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      return response.blob();
    })
    .then((blob) => URL.createObjectURL(new Blob([blob], { type: 'text/javascript' })));
  // A failed fetch (offline for a moment) is tried again next time.
  blobUrl.catch(() => (blobUrl = null));
  return blobUrl;
}

/** What the frame's policy adds to the app's, which it takes over as well. */
const WORKER_POLICY = "connect-src 'none'";

/** A frame without a page of its own to fetch loads in milliseconds; one that takes this long (ms) never will. */
const FRAME_LIMIT = 30_000;

let inFrame: { frame: HTMLIFrameElement; ready: Promise<typeof Worker> } | null = null;

/**
 * The hidden frame's own Worker: a worker made with it takes the frame's policy. The frame stays, made on first use, and
 * again when something took it off the page (a browser extension that tidies up frames, say): its Worker starts nothing
 * any more then.
 */
function workerInFrame(): Promise<typeof Worker> {
  if (inFrame?.frame.isConnected) return inFrame.ready;
  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.srcdoc = `<meta http-equiv="Content-Security-Policy" content="${WORKER_POLICY}">`;
  const ready = new Promise<typeof Worker>((resolve, reject) => {
    frame.onload = () => {
      try {
        // Throws when something else was loaded in the frame's place.
        resolve((frame.contentWindow as Window & { Worker: typeof Worker }).Worker);
      } catch (err) {
        reject(err as Error);
      }
    };
    setTimeout(() => reject(new Error('the frame it starts in did not load')), FRAME_LIMIT);
  });
  // A frame that failed makes room for a new one next time.
  ready.catch(() => frame.remove());
  document.body.append(frame);
  inFrame = { frame, ready };
  return ready;
}

/**
 * A worker that exists at once for the client but starts when its script is ready; messages wait
 * until then.
 */
class BlobWorker implements WorkerLike {
  onmessage: WorkerLike['onmessage'] = null;
  onerror: WorkerLike['onerror'] = null;
  private worker: Worker | null = null;
  private waiting: [ToWorker, Transferable[]][] = [];
  private ended = false;

  constructor(url: Promise<string>, workerClass: Promise<typeof Worker>) {
    Promise.all([url, workerClass])
      .then(([u, FrameWorker]) => this.start(u, FrameWorker))
      .catch((err: unknown) =>
        this.onerror?.(new ErrorEvent('error', { message: `The engine could not load: ${String(err)}` })),
      );
  }

  private start(url: string, FrameWorker: typeof Worker): void {
    if (this.ended) return;
    const worker = new FrameWorker(url, OPTIONS);
    worker.onmessage = (event) => this.onmessage?.(event);
    worker.onerror = (event) => this.onerror?.(event);
    this.waiting.forEach(([message, transfer]) => worker.postMessage(message, transfer));
    this.waiting = [];
    this.worker = worker;
  }

  postMessage(message: ToWorker, transfer: Transferable[] = []): void {
    if (this.worker) this.worker.postMessage(message, transfer);
    else this.waiting.push([message, transfer]);
  }

  terminate(): void {
    this.ended = true;
    this.worker?.terminate();
    this.waiting = [];
  }
}

export const newEngineWorker = (): WorkerLike =>
  import.meta.env.DEV
    ? (new Worker(scriptUrl, OPTIONS) as unknown as WorkerLike)
    : new BlobWorker(workerBlob(), workerInFrame());
