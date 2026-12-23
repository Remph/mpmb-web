// The campaigns in the area's state, against a stand-in IndexedDB: the first campaign takes over what was there before
// campaigns (encounters, the party in the settings, a running fight), and switching, deleting and loading files keep
// every campaign's encounters with it.
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newCampaign } from './campaign.ts';
import { newEncounter, startFight, type Encounter } from './encounter.ts';
import { aboutId, aboutPage, newPart, newSession, withPart } from './session.ts';
import { DM_SETTINGS_KEY } from './settings.ts';

const NOW = new Date('2026-12-22T20:00:00Z');

/** Fresh modules, as after a reload; the database and the settings stay. */
const reload = async () => {
  vi.resetModules();
  return (await import('./encounters.svelte.ts')).encounters;
};
const opened = async () => {
  const encounters = await reload();
  await encounters.load();
  return encounters;
};
const settings = () => JSON.parse(localStorage.getItem(DM_SETTINGS_KEY) ?? '{}') as Record<string, unknown>;

/** An encounter as version 2 of the database kept it: no campaign, nobody switched. */
function oldEncounter(id: string, name: string): Partial<Encounter> {
  const { campaignId: _campaign, party: _party, ...old } = newEncounter(id, name, NOW, { id: '', start: 'all' });
  return old;
}

/** A version 2 database with these encounters and a running fight, and a party in the settings. */
async function before(encounters: object[], fight: object): Promise<void> {
  const request = indexedDB.open('mpmb-web-dm', 2);
  request.addEventListener('upgradeneeded', () =>
    ['monsters', 'encounters', 'fights'].forEach((name) => request.result.createObjectStore(name, { keyPath: 'id' })),
  );
  await new Promise((resolve) => request.addEventListener('success', resolve));
  const tx = request.result.transaction(['encounters', 'fights'], 'readwrite');
  encounters.forEach((encounter) => tx.objectStore('encounters').put(encounter));
  tx.objectStore('fights').put(fight);
  await new Promise((resolve) => tx.addEventListener('complete', resolve));
  request.result.close();
  localStorage.setItem(DM_SETTINGS_KEY, JSON.stringify({ units: 'ft', party: ['Mira', 'Besk'] }));
}

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('the first campaign', () => {
  it('takes over the encounters, the party and the running fight from before', async () => {
    const mill = oldEncounter('enc:mill', 'The mill');
    const fight = startFight('fight:1', newEncounter('enc:mill', 'The mill', NOW, { id: '', start: 'all' }), []);
    await before([mill, oldEncounter('enc:bridge', 'Toll bridge')], fight);

    const encounters = await opened();
    expect(encounters.campaigns).toHaveLength(1);
    const first = encounters.campaign!;
    expect(first).toMatchObject({ name: '', party: ['Mira', 'Besk'], start: 'all' });
    expect(encounters.of(first.id).map((e) => e.name)).toEqual(['Toll bridge', 'The mill']);
    expect(encounters.list[0]?.party).toEqual({ start: 'all', except: [] });
    expect(encounters.fight?.id).toBe('fight:1');
    // The campaign has the names now; the other settings stay.
    expect(settings()).toMatchObject({ units: 'ft', party: [] });

    // Once only.
    const again = await opened();
    expect(again.campaigns.map((c) => c.id)).toEqual([first.id]);
    expect(again.campaign?.party).toEqual(['Mira', 'Besk']);
    expect(again.list).toHaveLength(2);
  });

  it('leaves the party in the settings while the database cannot be opened', async () => {
    localStorage.setItem(DM_SETTINGS_KEY, JSON.stringify({ party: ['Mira'] }));
    const working = indexedDB;
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new Error('no storage here');
      },
    });
    const encounters = await opened();
    expect(encounters.failed).toBe(true);
    // The area still works until the page is closed.
    expect(encounters.campaign?.party).toEqual(['Mira']);
    expect(settings()['party']).toEqual(['Mira']);

    // The database is back: what was made meanwhile is kept.
    vi.stubGlobal('indexedDB', working);
    await encounters.changeCampaign(encounters.campaign!.id, (now) => ({ ...now, name: 'Bell' }));
    await encounters.load();
    expect(encounters.campaigns).toMatchObject([{ name: 'Bell', party: ['Mira'] }]);
  });

  it('keeps the party from before when a campaign is added before the database is back', async () => {
    await before(
      [oldEncounter('enc:mill', 'The mill')],
      startFight('fight:1', oldEncounter('enc:mill', 'x') as Encounter, []),
    );
    const working = indexedDB;
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new Error('no storage here');
      },
    });
    const encounters = await opened();
    const first = encounters.campaign!;
    vi.stubGlobal('indexedDB', working);
    await encounters.addCampaign('The Night Mail');

    const again = await opened();
    // Both can be made in the same millisecond, so their order says nothing.
    expect(again.campaigns.map((c) => c.name).sort()).toEqual(['', 'The Night Mail']);
    expect(again.campaigns.find((c) => c.id === first.id)?.party).toEqual(['Mira', 'Besk']);
    expect(again.of(first.id).map((e) => e.id)).toEqual(['enc:mill']);
    expect(settings()['party']).toEqual([]);
  });

  it('takes in an encounter whose campaign is gone', async () => {
    const encounters = await opened();
    await encounters.save(newEncounter('enc:lost', 'Lost', NOW, { id: 'camp:gone', start: 'none' }));
    const again = await opened();
    expect(again.of(again.campaign!.id)).toMatchObject([{ id: 'enc:lost', party: { start: 'none' } }]);
  });
});

describe('several campaigns', () => {
  it('open one at a time, each with its own encounters, and stay open after a reload', async () => {
    const encounters = await opened();
    const first = encounters.campaign!;
    await encounters.save(newEncounter('enc:1', 'Mill', NOW, first));
    await encounters.addCampaign('The Night Mail');
    const second = encounters.campaign!;
    expect(second.name).toBe('The Night Mail');
    await encounters.changeCampaign(second.id, (now) => ({ ...now, start: 'none' }));
    await encounters.save(newEncounter('enc:2', 'Train', NOW, encounters.campaign!));

    const again = await opened();
    expect(again.campaign).toMatchObject({ id: second.id, start: 'none' });
    expect(again.of(second.id).map((e) => e.id)).toEqual(['enc:2']);
    again.open(first.id);
    expect(again.of(again.campaign!.id).map((e) => e.id)).toEqual(['enc:1']);
  });

  it('keep a campaign added while the first read runs', async () => {
    const encounters = await reload();
    const loading = encounters.load();
    await Promise.all([encounters.addCampaign('The Night Mail'), loading]);
    expect(encounters.campaigns.map((c) => c.name)).toEqual(['The Night Mail']);
    expect(encounters.campaign?.name).toBe('The Night Mail');
  });

  it('go with their encounters, and only theirs; a running fight goes on', async () => {
    const encounters = await opened();
    const first = encounters.campaign!;
    const mill = newEncounter('enc:1', 'Mill', NOW, first);
    await encounters.save(mill);
    await encounters.setFight(startFight('fight:1', mill, []));
    await encounters.addCampaign('The Night Mail');
    await encounters.save(newEncounter('enc:2', 'Train', NOW, encounters.campaign!));
    await encounters.removeCampaign(first.id);
    expect(encounters.campaigns.map((c) => c.name)).toEqual(['The Night Mail']);

    const again = await opened();
    expect(again.campaigns.map((c) => c.name)).toEqual(['The Night Mail']);
    expect(again.list.map((e) => e.id)).toEqual(['enc:2']);
    expect(again.fight?.id).toBe('fight:1');
  });

  it('leave an empty one behind when the last is deleted', async () => {
    const encounters = await opened();
    const only = encounters.campaign!;
    await encounters.changeCampaign(only.id, (now) => ({ ...now, name: 'Bell', party: ['Mira'] }));
    await encounters.removeCampaign(only.id);
    expect(encounters.campaign).toMatchObject({ name: '', party: [] });
    expect(encounters.campaign?.id).not.toBe(only.id);
    // A box that saves as it goes away doesn't bring the campaign back.
    await encounters.changeCampaign(only.id, (now) => ({ ...now, name: 'Bell' }));
    expect((await opened()).campaigns).toHaveLength(1);
  });
});

describe('sessions', () => {
  it('are kept in their campaign, apart from the page about it', async () => {
    const encounters = await opened();
    const first = encounters.campaign!;
    const session = encounters.addSession('Session 1', 'Notes');
    const part = session.parts[0]!.id;
    await encounters.changeSession(session.id, (now) => withPart(now, part, (p) => ({ ...p, text: 'Fog.' })));
    // Nothing is stored about a campaign until something is written.
    expect(encounters.about(first.id).parts).toEqual([]);
    expect(encounters.sessions).toHaveLength(1);
    await encounters.changeSession(aboutId(first.id), (now) => ({ ...now, parts: [newPart('People')] }));

    const again = await opened();
    expect(again.sessionsOf(first.id)).toMatchObject([{ title: 'Session 1', parts: [{ text: 'Fog.' }] }]);
    expect(again.about(first.id).parts).toMatchObject([{ title: 'People' }]);
  });

  it('go one by one or with their campaign, and a late save brings none back', async () => {
    const encounters = await opened();
    const first = encounters.campaign!;
    const gone = encounters.addSession('Session 1', 'Notes');
    encounters.addSession('Session 2', 'Notes');
    await encounters.changeSession(aboutId(first.id), (now) => ({ ...now, parts: [newPart('People')] }));
    await encounters.removeSession(gone.id);
    await encounters.changeSession(gone.id, (now) => ({ ...now, title: 'Late' }));
    expect((await opened()).sessionsOf(first.id).map((s) => s.title)).toEqual(['Session 2']);

    await encounters.addCampaign('The Night Mail');
    const kept = encounters.addSession('Departure', 'Notes');
    await encounters.removeCampaign(first.id);
    await encounters.changeSession(aboutId(first.id), (now) => ({ ...now, parts: [newPart('Late')] }));
    expect((await opened()).sessions.map((s) => s.id)).toEqual([kept.id]);
  });

  it('written in another tab for a campaign deleted here are taken in', async () => {
    const other = await opened();
    await other.addCampaign('The Night Mail');
    const mail = other.campaign!;
    const here = await opened();
    await here.removeCampaign(mail.id);
    // The other tab still shows the campaign.
    other.addSession('Departure', 'Notes');
    await other.changeSession(aboutId(mail.id), (now) => ({ ...now, parts: [newPart('People')] }));

    const again = await opened();
    const home = again.campaign!.id;
    expect(again.sessionsOf(home)).toHaveLength(2);
    expect(
      again
        .sessionsOf(home)
        .flatMap((s) => s.parts.map((p) => p.title))
        .sort(),
    ).toEqual(['Notes', 'People']);
    expect(again.about(home).parts).toEqual([]);
  });

  it('keep notes written in one tab when another changes the campaign', async () => {
    const notes = await opened();
    const session = notes.addSession('Session 1', 'Notes');
    await notes.changeSession(session.id, (now) => now);
    const fight = await opened();
    await notes.changeSession(session.id, (now) => ({ ...now, title: 'Written meanwhile' }));
    await fight.changeCampaign(fight.campaign!.id, (now) => ({ ...now, party: ['Mira'] }));
    expect((await opened()).sessions[0]?.title).toBe('Written meanwhile');
  });
});

describe('a campaign file', () => {
  const bell = { ...newCampaign('The Drowned Bell', NOW, ['Mira']), start: 'none' as const };
  const chapel = newEncounter('enc:chapel', 'Chapel', NOW, bell);

  it('takes the place of the empty campaign of a first visit, and is open', async () => {
    const encounters = await opened();
    await encounters.addFile({ campaign: bell, encounters: [chapel], sessions: [], party: null });
    expect(encounters.campaigns).toEqual([bell]);
    expect((await opened()).campaigns).toEqual([bell]);
  });

  it('comes beside the campaigns that are here, and replaces itself when loaded again', async () => {
    const encounters = await opened();
    const here = encounters.campaign!;
    await encounters.changeCampaign(here.id, (now) => ({ ...now, party: ['Ana'] }));
    await encounters.addFile({ campaign: bell, encounters: [chapel], sessions: [], party: null });
    await encounters.addFile({
      campaign: { ...bell, name: 'Bell 2' },
      encounters: [chapel],
      sessions: [],
      party: null,
    });
    expect(encounters.campaigns.map((c) => c.name).sort()).toEqual(['', 'Bell 2']);
    expect(encounters.campaign?.id).toBe(bell.id);
    expect(encounters.campaigns.find((c) => c.id === here.id)?.party).toEqual(['Ana']);
    expect(encounters.of(bell.id)).toHaveLength(1);
  });

  it('without a campaign goes into the open one; an encounter here already stays where it is', async () => {
    const encounters = await opened();
    await encounters.addFile({ campaign: bell, encounters: [chapel], sessions: [], party: null });
    await encounters.addCampaign('The Night Mail');
    const mail = encounters.campaign!;
    await encounters.changeCampaign(mail.id, (now) => ({ ...now, party: ['Fenn'] }));
    const old = { campaignId: '', party: { start: 'all' as const, except: [] } };
    await encounters.addFile({
      campaign: null,
      encounters: [
        { ...chapel, ...old, name: 'Old chapel' },
        { ...chapel, ...old, id: 'enc:train', name: 'Train' },
      ],
      sessions: [],
      party: ['Oda', 'Fenn'],
    });
    const again = await opened();
    expect(again.campaign).toMatchObject({ id: mail.id, party: ['Fenn', 'Oda'] });
    expect(again.of(mail.id).map((e) => e.name)).toEqual(['Train']);
    expect(again.of(bell.id)).toMatchObject([{ name: 'Old chapel', party: { start: 'none' } }]);
  });

  it('replaces its sessions that are here and keeps the others', async () => {
    const encounters = await opened();
    const old = newSession('Session 1', 'Notes', NOW, bell.id);
    const about = { ...aboutPage(bell.id), parts: [newPart('People')] };
    await encounters.addFile({ campaign: bell, encounters: [chapel], sessions: [old, about], party: null });
    const later = encounters.addSession('Session 2', 'Notes');
    const changed = { ...old, title: 'Session 1: Three rings' };
    await encounters.addFile({ campaign: bell, encounters: [chapel], sessions: [changed], party: null });
    const again = await opened();
    expect(again.sessionsOf(bell.id).map((s) => s.title)).toEqual([later.title, changed.title]);
    expect(again.about(bell.id).parts).toHaveLength(1);
  });
});
