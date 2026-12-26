// Notices that a newer build of the app is stored on this device while an older one is still open. The browser only asks
// for a new service worker when a page loads, and a tab, or the app on an iPad's home screen, can stay open for weeks: so
// the page asks too. The new worker stores its whole build and then takes the page over, which is the sign: from then on a
// reload shows the new version, also without network.
import { RUNS, type Build } from './cache-plan.ts';

/** How often an open page asks for a new version. It also asks each time it comes back into view. */
const LOOK_MS = 1_800_000;

/** What of the service worker's container is used here; a stand-in in tests. */
export interface Workers extends EventTarget {
  readonly controller: Pick<ServiceWorker, 'postMessage'> | null;
}

export class NewVersion {
  /** A newer version than the open one is stored. */
  ready = $state(false);
  /** The player closed the strip. */
  hidden = $state(false);

  /** `script`: the address of the build's own script on this page. It has another name in every build. */
  follow(workers: Workers, script: string): void {
    // The worker also tidies up then (sw.ts). A build it doesn't know says nothing yet: a page fresh from the server is
    // newer than the worker that is still in charge. An older one is the browser's own copy of the page (Back), whose
    // worker changed while the player was elsewhere.
    void this.build(workers, script).then((build) => {
      if (build === 'older') this.ready = true;
    });
    workers.addEventListener('controllerchange', () => void this.changed(workers, script));
  }

  private async changed(workers: Workers, script: string): Promise<void> {
    this.ready = (await this.build(workers, script)) !== 'stored';
    this.hidden = false;
  }

  /** What the worker in charge says of the open page's build. A worker that doesn't know the question never answers. */
  private build(workers: Workers, script: string): Promise<Build> {
    return new Promise((resolve) => {
      if (!workers.controller) return;
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = (event: MessageEvent<Build>) => {
        port1.close();
        resolve(event.data);
      };
      workers.controller.postMessage({ type: RUNS, script }, [port2]);
    });
  }
}

export const newVersion = new NewVersion();

/** Has the browser ask for a new version now and then, while the page is in view. */
export function keepLooking(registration: Pick<ServiceWorkerRegistration, 'update'>): void {
  const look = async (): Promise<void> => {
    if (document.visibilityState === 'hidden') return;
    try {
      await registration.update();
    } catch {
      // No network, or an upload just under way: the next look finds it.
    }
  };
  document.addEventListener('visibilitychange', () => void look());
  setInterval(() => void look(), LOOK_MS);
}
