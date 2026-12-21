// A won hand-out into one of the player's characters: into the sheet's first free magic item row (MPMB fills in the
// rest, as with a pick from its list), then the service hears it is taken and lists it in the Lager with that
// character. The sheet goes first: only once MPMB has the item is it "taken", so an item MPMB refuses stays won and
// can go into another character. A note in localStorage (OfferStore.noteTaken) between the two keeps a lost answer
// from putting it into the sheet twice: the next try only tells the service again.
import { freeMagicRow, magicItemField } from '../../build/magic-items.ts';
import { placeName } from '../../lager/take-store.ts';
import type { OfferStore } from '../../offers/offers.svelte.ts';
import type { Offer } from '../../offers/protocol.ts';
import { readInventory, valueOf } from '../../play/read.ts';
import { readOnly, type Session } from '../../session.svelte.ts';

/** How it went; each but done has its own line in the window. */
export type PutInResult = 'done' | 'full' | 'notTaken' | 'readOnly' | 'offline' | 'refused';

/**
 * Puts a won item into a character. `open` shows the character (the address changes with it) and answers once it is
 * open, or false when it can't be.
 */
export async function putIn(
  session: Session,
  offers: OfferStore,
  offer: Offer,
  character: string,
  open: (id: string) => Promise<boolean>,
  unnamed: string,
): Promise<PutInResult> {
  const told = (): PutInResult => (offers.failed === 'offline' ? 'offline' : 'refused');
  const pending = offers.pendingFor(offer.id);
  if (pending) return (await offers.taken(pending)) ? 'done' : told();
  // Another of the player's devices may have put it in meanwhile: ask once more before the sheet changes. Without an
  // answer nothing changes yet.
  await offers.refresh();
  if (offers.status !== 'ready') return 'offline';
  if (offers.find(offer.id)?.state !== 'won') return 'refused';
  if (!(await open(character))) return 'notTaken';
  const shown = session.current;
  if (shown?.meta.id !== character) return 'notTaken';
  if (readOnly(shown.status)) return 'readOnly';
  const row = freeMagicRow(shown.fields);
  if (row === null) return 'full';
  // Cancelable: a question MPMB asks while it applies the item (which version?) and the player cancels means the row
  // stays empty, as in the magic item picker.
  const fields = await session.changeOn(character, [{ edit: magicItemField(row), text: offer.name, cancelable: true }]);
  const magic = fields && readInventory(fields).magicItems.find((entry) => entry.row === row);
  if (!fields || !magic) return 'notTaken';
  // The save failed, or another device took the character over meanwhile: the row on screen isn't saved, so the item
  // would be gone with the next opening.
  if (!session.current || readOnly(session.current.status)) return 'readOnly';
  const name = valueOf(fields, 'PC Name').trim() || shown.meta.name || unnamed;
  const entry = { offer: offer.id, character, place: placeName(name), name: magic.name.trim() };
  offers.noteTaken(entry);
  return (await offers.taken(entry)) ? 'done' : told();
}
