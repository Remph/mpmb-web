// A component in a script of its own, loaded once something needs it, so the main script stays small. The service worker
// stores that script with the rest: it opens offline too.

export class OnDemand<Shown> {
  /** The component once it is loaded, null before. */
  shown = $state.raw<Shown | null>(null);

  constructor(private readonly read: () => Promise<{ default: Shown }>) {}

  /** Loads it, once. Fails when the script can't be had; the next call then tries again. */
  async load(): Promise<void> {
    this.shown ??= (await this.read()).default;
  }
}
