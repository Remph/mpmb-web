import { newEncounter } from '../../dm/encounter.ts';
import { encounters } from '../../dm/encounters.svelte.ts';
import { dmHref } from '../../dm/route.ts';
import { goOnFrom } from './go-on.ts';

/** A new encounter in the open campaign, and on to its page, where its name is ready to be typed over. */
export async function addEncounter(name: string): Promise<void> {
  if (!encounters.campaign) return;
  const encounter = newEncounter(`enc:${crypto.randomUUID()}`, name, new Date(), encounters.campaign);
  const goOn = goOnFrom();
  encounters.fresh = encounter.id;
  await encounters.save(encounter);
  goOn(dmHref({ place: 'encounters', id: encounter.id }));
}
