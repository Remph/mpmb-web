// A web server with the built app that can put a new version online while pages are open, as a deploy does. The new
// version is the same build under other file names: every content hash changes, in the names and wherever a file names
// another, and the files of the version before are gone.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { PORT } from './no-guide.ts';

const DIST = 'dist';
const NOT_FOUND = 404;
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};
const TEXT = /^(text\/|application\/manifest)/;

// The content hash in a built file's name: "Bk2BLtrO" in "index-Bk2BLtrO.js"; "icon-192.png" has none.
// Try it: https://regex101.com/?regex=-%28%5B%5Cw-%5D%7B8%7D%29%5C.%5Ba-z%5Cd%5D%2B%24&testString=index-Bk2BLtrO.js
const HASH = /-([\w-]{8})\.[a-z\d]+$/;
// The service worker's build id, and the SHA-256 it wants its index.html to have: 12 and 64 hex digits in quotes.
// Try it: https://regex101.com/?regex=%28%5B%60%22%27%5D%29%28%5B%5Cda-f%5D%7B64%7D%7C%5B%5Cda-f%5D%7B12%7D%29%5C1&testString=%607a509e3f7f0e%60&flags=g
const IDS = /([`"'])([\da-f]{64}|[\da-f]{12})\1/g;

export class Releases {
  private version = 0;
  /** What the page itself waits for before it is answered, as on a slow line. */
  slow: Promise<void> = Promise.resolve();
  private readonly hashes = fs.readdirSync(path.join(DIST, 'assets')).flatMap((name) => HASH.exec(name)?.[1] ?? []);
  private readonly names = new RegExp(this.hashes.map((hash) => hash.replaceAll('-', '\\-')).join('|'), 'g');
  private readonly server: http.Server;

  private constructor(headers: Record<string, string>) {
    const answer = async (request: http.IncomingMessage, response: http.ServerResponse): Promise<void> => {
      const name = new URL(request.url ?? '/', 'http://localhost').pathname.slice(1);
      if (!name) await this.slow;
      const file = this.file(name || 'index.html');
      const type = TYPES[path.extname(request.url ?? '')] ?? 'text/html';
      response.writeHead(file ? 200 : NOT_FOUND, {
        ...headers,
        'Content-Type': type,
        'Cache-Control': 'no-cache',
      });
      response.end(file);
    };
    this.server = http.createServer((request, response) => void answer(request, response));
  }

  /** Starts with the version that was built, on a port of its own, with the headers of the tests' usual server. */
  static async start(): Promise<Releases> {
    const usual = await fetch(`http://localhost:${PORT}/`);
    const kept = [...usual.headers].filter(([name]) => /^(cross-origin|content-security)-/.test(name));
    const releases = new Releases(Object.fromEntries(kept));
    await new Promise<void>((resolve) => releases.server.listen(0, 'localhost', resolve));
    return releases;
  }

  get url(): string {
    return `http://localhost:${(this.server.address() as AddressInfo).port}/`;
  }

  /** Puts the next version online. */
  release(): void {
    this.version += 1;
  }

  stop(): void {
    this.server.closeAllConnections();
    this.server.close();
  }

  /** A hash as this version writes it: the first version's own, then with its last sign changed. */
  private renamed(text: string): string {
    return this.version ? text.replace(this.names, (hash) => `${hash.slice(0, -2)}~${this.version}`) : text;
  }

  private file(name: string): Buffer | undefined {
    const built = fs.readdirSync(DIST, { recursive: true, encoding: 'utf8' }).map((file) => file.replaceAll('\\', '/'));
    const source = built.find((file) => this.renamed(file) === name);
    if (!source || !path.extname(source)) return undefined;
    const bytes = fs.readFileSync(path.join(DIST, source));
    if (!TEXT.test(TYPES[path.extname(source)] ?? '')) return bytes;
    const text = this.renamed(bytes.toString('utf8'));
    return Buffer.from(source === 'sw.js' ? this.worker(text) : text);
  }

  /** The service worker of this version: a cache of its own, and its own page to check. */
  private worker(text: string): string {
    if (!this.version) return text;
    const page = createHash('sha256')
      .update(this.file('index.html') ?? '')
      .digest('hex');
    return text.replace(IDS, (_, quote: string, id: string) =>
      id.length === page.length ? `${quote}${page}${quote}` : `${quote}${id.slice(0, -1)}-${this.version}${quote}`,
    );
  }
}
