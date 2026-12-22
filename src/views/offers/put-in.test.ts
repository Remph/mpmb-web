import { describe, expect, it } from 'vitest';
import { FakeSync } from '../../../test/fake-sync.ts';
import { OfferStore } from '../../offers/offers.svelte.ts';
import type { Offer } from '../../offers/protocol.ts';
import type { Session } from '../../session.svelte.ts';
import type { OpenCharacter, Step } from '../../session/types.ts';
import { SyncApi } from '../../sync/api.ts';
import type { KeyValues } from '../../sync/account.ts';
import type { FieldViews } from '../../worker/views.ts';
import { putIn } from './put-in.ts';

const ROWS = 3;

function memory(): KeyValues {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
}

const view = (value: string) => ({ value }) as unknown as FieldViews[string];

/** A session with the sheets' magic item rows only; `mpmb` says what an edit leaves in the row. */
function sheets(mpmb: (text: string) => string = (text) => text, after: OpenCharacter['status'] = 'saved') {
  const open = (id: string): OpenCharacter => ({
    meta: { id, name: id } as OpenCharacter['meta'],
    fields: Object.fromEntries(Array.from({ length: ROWS }, (_, i) => [`Extra.Magic Item ${i + 1}`, view('')])),
    savedSpells: false,
    menu: [],
    status: 'saved',
    images: {},
  });
  const all: Record<string, OpenCharacter> = { Wren: open('Wren'), Ash: open('Ash') };
  const session = {
    current: null as OpenCharacter | null,
    changeOn(id: string, steps: Step[]): Promise<FieldViews | null> {
      const now = session.current;
      if (now?.meta.id !== id) return Promise.resolve(null);
      steps.forEach((step) => {
        if ('edit' in step) now.fields = { ...now.fields, [step.edit]: view(mpmb(step.text)) };
      });
      now.status = after;
      return Promise.resolve(now.fields);
    },
  };
  const show = (id: string): Promise<boolean> => {
    session.current = all[id] ?? null;
    return Promise.resolve(session.current !== null);
  };
  const items = (id: string) =>
    Object.values(all[id]?.fields ?? {})
      .map((field) => field?.value)
      .filter(Boolean);
  return { session: session as unknown as Session, show, items };
}

/** Bram's device with two items given to him: a wand (offer 1) and a rope (offer 2). */
async function bram() {
  const service = new FakeSync();
  service.addPlayer('Mara', 'mara-code');
  service.addPlayer('Bram', 'bram-code');
  service.addCampaign('Ashfall', 'Mara', ['Bram']);
  const device = async (code: string) => {
    let token: string | null = null;
    const api = new SyncApi(() => token, 'https://sync.test', service.fetcher);
    const login = await api.login(code, 'Laptop');
    token = login.token;
    return new OfferStore(api, () => login.player, memory());
  };
  const mara = await device('mara-code');
  await mara.make({ campaign: 1, name: 'Wand of Web', to: 'Bram' }, 'row 1');
  await mara.make({ campaign: 1, name: 'Rope of Climbing', to: 'Bram' }, 'row 2');
  const offers = await device('bram-code');
  await offers.refresh();
  return { service, offers, wand: offers.find(1) as Offer, rope: offers.find(2) as Offer };
}

describe('a won item into a character', () => {
  it('changes the sheet, then the Lager lists it there by the name MPMB gave it', async () => {
    const { service, offers, wand } = await bram();
    const { session, show, items } = sheets((text) => `${text} (charged)`);
    expect(await putIn(session, offers, wand, 'Wren', show, 'Unnamed')).toBe('done');
    expect(items('Wren')).toEqual(['Wand of Web (charged)']);
    expect(service.lagerOf(1).items).toMatchObject([{ name: 'Wand of Web (charged)', place: 'Wren' }]);
  });

  it('puts each item once into its own character when the service went away in between', async () => {
    const { service, offers, wand, rope } = await bram();
    const { session, show, items } = sheets((text) => {
      service.offline = true;
      return text;
    });
    expect(await putIn(session, offers, wand, 'Wren', show, 'Unnamed')).toBe('offline');
    service.offline = false;
    expect(await putIn(session, offers, rope, 'Ash', show, 'Unnamed')).toBe('offline');
    service.offline = false;
    // Trying again only tells the service, whichever character is picked by then.
    expect(await putIn(session, offers, wand, 'Ash', show, 'Unnamed')).toBe('done');
    expect(await putIn(session, offers, rope, 'Wren', show, 'Unnamed')).toBe('done');
    expect(items('Wren')).toEqual(['Wand of Web']);
    expect(items('Ash')).toEqual(['Rope of Climbing']);
    expect(service.lagerOf(1).items.map((item) => [item.name, item.place])).toEqual([
      ['Wand of Web', 'Wren'],
      ['Rope of Climbing', 'Ash'],
    ]);
  });

  it('leaves the sheet alone while the service does not answer', async () => {
    const { service, offers, wand } = await bram();
    const { session, show, items } = sheets();
    service.offline = true;
    expect(await putIn(session, offers, wand, 'Wren', show, 'Unnamed')).toBe('offline');
    expect(items('Wren')).toEqual([]);
  });

  it('keeps the item won when MPMB refuses it or the sheet could not be saved', async () => {
    const { service, offers, wand } = await bram();
    const refused = sheets(() => '');
    expect(await putIn(refused.session, offers, wand, 'Wren', refused.show, 'Unnamed')).toBe('notTaken');
    const unsaved = sheets((text) => text, 'error');
    expect(await putIn(unsaved.session, offers, wand, 'Wren', unsaved.show, 'Unnamed')).toBe('readOnly');
    expect(service.offers.offers[0]?.state).toBe('won');
    expect(offers.pending).toEqual([]);
  });
});
