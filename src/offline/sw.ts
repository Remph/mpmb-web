// The service worker: keeps the app usable without network.
//
// On install it stores every file of its own build in one cache (the list is written in by the build,
// tools/offline-plugin.ts). Then:
// - the page (index.html) comes from the network first, so a new version shows at once when online, and
//   from the cache only when the network fails or takes too long;
// - the build's other files come from the cache. Their names carry a content hash, so a cached file is
//   never out of date; a new build has new names and a new cache.
// Everything else (other sites, other folders of remph.de) is left to the browser.
//
// A new build's service worker takes over at once (skipWaiting), also in the middle of a game: open pages look for a new
// version (new-version.svelte.ts). An old page still open goes on needing its own old files, the Build screen's for one,
// maybe without network, or after the server dropped them. So the old caches stay until a page of the new build says it
// runs and is the only one open.
//
// The cached answers keep the server's headers, the isolation headers (COOP/COEP) included: without them
// the engine worker can't wait for pop-up answers (src/worker/channel.ts).
//
// Built on its own, as a classic script without imports (tools/offline-plugin.ts), and type-checked with
// the worker's types (tsconfig.sw.json), not the page's.
import { PAGE_WAIT_MS, RUNS, cacheName, hex, isOldCache, type Build } from './cache-plan.ts';

declare const self: ServiceWorkerGlobalScope;
/** The build's files, relative to this script (filled in by the build). */
declare const __OFFLINE_FILES__: string[];
/** A hash of those files' contents: a new build, a new cache (filled in by the build). */
declare const __OFFLINE_BUILD__: string;
/** The SHA-256 of this build's index.html, in hex (filled in by the build). */
declare const __OFFLINE_PAGE_SHA256__: string;

const CACHE = cacheName(__OFFLINE_BUILD__);
const FILES = __OFFLINE_FILES__.map((file) => new URL(file, self.location.href).href);
const KNOWN = new Set(FILES);
/** Where the files with a content hash in their name are. */
const ASSETS = new URL('assets/', self.location.href).href;
const PAGE = new URL('index.html', self.location.href).href;
/**
 * The server sends `Vary: Accept-Encoding` with compressed files, and the browser sets that header
 * itself, out of the script's sight: matching on it could miss a file that is there.
 */
const MATCH: CacheQueryOptions = { ignoreVary: true };
/** HTTP status codes from here on are the server's failures (500 Internal Server Error and up). */
const SERVER_ERROR = 500;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // 'no-cache' asks the server whether a file changed instead of trusting the browser's own copy,
      // which for the page and the icons could be from an older build.
      await cache.addAll(FILES.map((url) => new Request(url, { cache: 'no-cache' })));
      // During an upload this sw.js can be on the server before its index.html (an upload by hand in any
      // order): the cache would then keep the old page, whose scripts this worker doesn't store, and the
      // app would fail offline until the next version. So the stored page must be this build's own; if
      // not, the install fails, the old worker stays in charge, and the browser tries again on a later
      // visit, when the upload is complete.
      const stored = await cache.match(PAGE, MATCH);
      const sha = stored ? hex(await crypto.subtle.digest('SHA-256', await stored.arrayBuffer())) : '';
      if (sha !== __OFFLINE_PAGE_SHA256__) {
        await caches.delete(CACHE);
        throw new Error('index.html on the server is not this build’s: not installing yet');
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  // Also serve the tab that installed this worker, so it keeps working if the network goes before
  // its first sheet loads the engine.
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
  const asked = event.data as { type?: unknown; script?: unknown } | null;
  if (asked?.type !== RUNS || typeof asked.script !== 'string') return;
  event.waitUntil(answer(asked.script, event.ports[0]));
});

async function answer(script: string, port: MessagePort | undefined): Promise<void> {
  const build = await buildOf(script);
  port?.postMessage(build);
  if (build === 'stored') await tidy();
}

async function buildOf(script: string): Promise<Build> {
  if (KNOWN.has(script)) return 'stored';
  const kept = await caches.match(script, MATCH);
  // Not while a newer build is being stored: the script can be that one's.
  return kept && !newerComing() ? 'older' : 'unknown';
}

/** A newer build's worker is storing its files, or has just stored them. */
const newerComing = (): boolean => Boolean(self.registration.installing ?? self.registration.waiting);

/** Removes the caches of older builds once no other page is open that may still need them. */
async function tidy(): Promise<void> {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  // Not the hidden frame that a page starts its engine from, nor other pages of the same site (remph.de's own).
  const pages = windows.filter(
    (page) => page.frameType === 'top-level' && page.url.startsWith(self.registration.scope),
  );
  if (pages.length > 1) return;
  const names = await caches.keys();
  // Asked after the names: a newer build's cache among them isn't an old one.
  if (newerComing()) return;
  await Promise.all(names.filter((name) => isOldCache(name, CACHE)).map((name) => caches.delete(name)));
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') event.respondWith(page(request));
  else if (KNOWN.has(request.url)) event.respondWith(file(request));
  else if (request.url.startsWith(ASSETS)) event.respondWith(olderFile(request));
});

/** The page: the network's when it answers in time, else the stored one. */
async function page(request: Request): Promise<Response> {
  const network = fetch(request);
  try {
    const response = await within(network, PAGE_WAIT_MS);
    // A server error isn't a page; a stored one is better. A 404 or a redirect is the server's answer.
    if (response.status < SERVER_ERROR) return response;
  } catch {
    // No network, or too slow: the stored page below.
  }
  const stored = await (await caches.open(CACHE)).match(PAGE, MATCH);
  return stored ?? network;
}

/** One of the build's files: the stored one, or the network's should the cache have lost it. */
async function file(request: Request): Promise<Response> {
  const stored = await (await caches.open(CACHE)).match(request, MATCH);
  return stored ?? fetch(request);
}

/** A file of an older build, for a page still open from then: a name with a content hash is the same file in any cache. */
async function olderFile(request: Request): Promise<Response> {
  const stored = await caches.match(request, MATCH);
  return stored ?? fetch(request);
}

/** The promise's result, or a rejection when it takes longer than `ms`. */
async function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}
