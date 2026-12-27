// The SRD's monsters that come with the game master's area, made by tools/make-srd-monsters.ts. They are more than half
// of it and almost never change, so they have a script of their own: a new version of the app doesn't bring them along
// again.
import type { Monster } from './monster.ts';

/** Empty until loadSrdMonsters() is done, which App.svelte waits for before the area shows. */
export let srdMonsters: readonly Monster[] = [];

export async function loadSrdMonsters(): Promise<void> {
  srdMonsters = (await import('./data/srd-creatures.json')).default as Monster[];
}
