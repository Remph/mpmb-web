// When an open page hears of a new version (new-version.svelte.ts), on a stand-in for the browser's service workers.
import { describe, expect, it } from 'vitest';
import type { Build } from './cache-plan.ts';
import { NewVersion, type Workers } from './new-version.svelte.ts';

const SCRIPT = 'https://example.org/mpmb/assets/index-old.js';

/** A service worker that has the build with this script stored, and an `older` one; null: one from before pages asked. */
const worker = (script: string | null, older?: string) => ({
  postMessage(message: { script: string }, [port]: [MessagePort]) {
    if (script === null) return;
    const known = message.script === older ? 'older' : 'unknown';
    port.postMessage((message.script === script ? 'stored' : known) satisfies Build);
  },
});

class Container extends EventTarget {
  controller: ReturnType<typeof worker> | null = null;

  takeOver(script: string | null): Promise<unknown> {
    this.controller = worker(script);
    this.dispatchEvent(new Event('controllerchange'));
    return answered();
  }
}

const answered = () => new Promise((resolve) => setTimeout(resolve, 20));

function page(first: string | null | undefined, older?: string) {
  const container = new Container();
  if (first !== undefined) container.controller = worker(first, older);
  const version = new NewVersion();
  version.follow(container as unknown as Workers, SCRIPT);
  return { container, version };
}

describe('a new version', () => {
  it('is there once another build takes the page over', async () => {
    const { container, version } = page(SCRIPT);
    await answered();
    expect(version.ready).toBe(false);
    await container.takeOver('https://example.org/mpmb/assets/index-new.js');
    expect(version.ready).toBe(true);
  });

  it('is not the first visit, nor a fresh page whose own worker comes after it', async () => {
    const first = page(undefined);
    await first.container.takeOver(SCRIPT);
    expect(first.version.ready).toBe(false);

    const fresh = page('https://example.org/mpmb/assets/index-older.js');
    await answered();
    expect(fresh.version.ready).toBe(false);
    await fresh.container.takeOver(SCRIPT);
    expect(fresh.version.ready).toBe(false);
  });

  it('is there at once for an old page the browser kept, when its worker has changed meanwhile', async () => {
    const { version } = page('https://example.org/mpmb/assets/index-new.js', SCRIPT);
    await answered();
    expect(version.ready).toBe(true);
  });

  it('says nothing while a worker does not know the question', async () => {
    const { container, version } = page(null);
    await container.takeOver(null);
    expect(version.ready).toBe(false);
  });

  it('shows again for the next version after it was hidden', async () => {
    const { container, version } = page(SCRIPT);
    await container.takeOver('https://example.org/mpmb/assets/index-b.js');
    version.hidden = true;
    await container.takeOver('https://example.org/mpmb/assets/index-c.js');
    expect([version.ready, version.hidden]).toEqual([true, false]);
  });
});
