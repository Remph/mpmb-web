// Campaigns exactly as the app stored them, one sample per format (stored-campaigns/README.md): today's code must open
// each of them with nothing lost and nothing missing. Most tests of older data make it with today's code, so it changes
// along with that code; these samples don't.
//
// A test here fails after a change to what is stored? Then a game master's campaigns would break the same way. Give the
// old data what it lacks when it is read (encounterOf in src/dm/encounter.ts does that); never change a sample.
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newCampaign } from '../src/dm/campaign.ts';
import { combatantsFor, newEncounter, nextTurn, startFight, withCondition } from '../src/dm/encounter.ts';
import type { Encounter, EncounterMonster, Npc, Treasure } from '../src/dm/encounter.ts';
import { fileText, readFile, type LoadedFile } from '../src/dm/file.ts';
import type { Monster, Phase } from '../src/dm/monster.ts';
import { parseStatBlock, templateText } from '../src/dm/parse.ts';
import { withPhase } from '../src/dm/phases.ts';
import type { DmScript } from '../src/dm/script-store.ts';
import { newSession } from '../src/dm/session.ts';
import { DM_SETTINGS_KEY } from '../src/dm/settings.ts';
import { newTerrain } from '../src/dm/terrain.ts';
import { recordsIn, samples, type StoredBrowser } from './stored-campaigns/stored.ts';

const DB = 'mpmb-web-dm';
const NOW = new Date('2027-01-09T19:00:00Z');

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

/** Puts a sample into this browser, in the versions it was stored in. */
async function restore(stored: StoredBrowser): Promise<void> {
  Object.entries(stored.localStorage).forEach(([key, value]) => localStorage.setItem(key, value));
  await Promise.all(
    stored.databases.map(
      ({ name, version, stores }) =>
        new Promise<void>((resolve, reject) => {
          const request = indexedDB.open(name, version);
          request.addEventListener('error', () => reject(request.error));
          request.addEventListener('upgradeneeded', () =>
            stores.forEach(({ name: store, keyPath, records }) => {
              const kept = request.result.createObjectStore(store, { keyPath });
              records.forEach((record) => kept.put(record));
            }),
          );
          request.addEventListener('success', () => {
            request.result.close();
            resolve();
          });
        }),
    ),
  );
}

/** The game master's area as after a reload: fresh modules that read what is stored. */
async function area() {
  vi.resetModules();
  const [{ encounters }, { ownMonsters }, { monsterPictures }, { dmItems }, { dmSettings }, { syncParty }] =
    await Promise.all([
      import('../src/dm/encounters.svelte.ts'),
      import('../src/dm/own.svelte.ts'),
      import('../src/dm/monster-pictures.svelte.ts'),
      import('../src/dm/items.svelte.ts'),
      import('../src/dm/settings.svelte.ts'),
      import('../src/dm/sync-party.svelte.ts'),
    ]);
  await Promise.all([encounters.load(), ownMonsters.load(), monsterPictures.load(), dmItems.load()]);
  expect(encounters.failed || ownMonsters.failed).toBe(false);
  return { encounters, ownMonsters, monsterPictures, dmItems, dmSettings, syncParty };
}
type Area = Awaited<ReturnType<typeof area>>;

const byId = <T extends { id: string }>(items: readonly T[]): T[] =>
  [...items].sort((a, b) => a.id.localeCompare(b.id));

/** What the area shows, by the store it is kept in. */
const shown = ({ encounters, ownMonsters }: Area) => ({
  campaigns: byId(encounters.campaigns),
  encounters: byId(encounters.list),
  sessions: byId(encounters.sessions),
  monsters: byId(ownMonsters.list),
  fights: encounters.fight ? [encounters.fight] : [],
});
const keptIn = (stored: StoredBrowser) =>
  Object.fromEntries(
    ['campaigns', 'encounters', 'sessions', 'monsters', 'fights'].map((store) => [
      store,
      byId(recordsIn(stored, DB, store)),
    ]),
  );

/** The fields a new one has and an old one lacks, as paths ("parts.0.title"). Lists are compared by their first item. */
function missing(old: unknown, fresh: unknown, at = ''): string[] {
  if (Array.isArray(fresh)) {
    if (!Array.isArray(old)) return [at];
    return fresh.length && old.length ? old.flatMap((item, i) => missing(item, fresh[0], `${at}.${i}`)) : [];
  }
  if (typeof fresh !== 'object' || fresh === null) return old === undefined ? [at] : [];
  if (typeof old !== 'object' || old === null) return [at];
  return Object.entries(fresh).flatMap(([key, value]) =>
    missing((old as Record<string, unknown>)[key], value, at ? `${at}.${key}` : key),
  );
}

/**
 * Rows the screens make themselves, so no function here gives one. Their types make a new field show up: `pnpm check`
 * asks for it here, and once it is filled in, the tests below ask the samples for it.
 */
const { monster: BLOCK } = parseStatBlock(templateText());
const PHASE: Phase = { id: 'phase:new', name: 'New', hp: 'stay', block: BLOCK };
const MONSTER: Monster = { id: 'own:new', source: 'own', ...BLOCK };
const ROW: EncounterMonster = { monsterId: MONSTER.id, count: 1 };
const NPC: Npc = { id: 'npc:new', monsterId: MONSTER.id, name: 'New', role: 'fights' };
const TREASURE: Treasure = { id: 'new', name: 'New', kind: 'coins', count: 1, from: null };
const SCRIPT: DmScript = { id: 'new', name: 'New', text: '', added: NOW.toISOString() };

/** One of each as today's code makes it, with something in every list. */
function fresh() {
  const campaign = newCampaign('New', NOW, ['Mira']);
  const encounter: Encounter = {
    ...newEncounter('enc:new', 'New', NOW, campaign),
    monsters: [ROW],
    npcs: [NPC, { ...NPC, id: 'npc:beside', role: 'escorted' }],
    treasure: [TREASURE, { ...TREASURE, id: 'carried', from: MONSTER.id }],
    terrain: [newTerrain('new', 'New')],
    left: [{ id: 'left', name: 'New', kind: 'coins', count: 1, source: '', sent: false, fight: 'fight:before' }],
  };
  const find = () => MONSTER;
  const begun = startFight('fight:new', encounter, combatantsFor(encounter, find, []), find);
  // The first in the order gets a condition and a phase: lists are compared by their first item.
  const { key } = begun.order[0]!;
  const fight = nextTurn(withPhase(withCondition(begun, key, 'prone', null), key, MONSTER, PHASE));
  // A turn's lists by creature say nothing about what an old one needs.
  const history = fight.history.map((step) => ({ ...step, expired: {}, refilled: {} }));
  return {
    campaigns: campaign,
    encounters: encounter,
    sessions: newSession('New', 'Notes', NOW, campaign.id),
    monsters: MONSTER,
    phases: PHASE,
    fights: { ...fight, history },
    scripts: SCRIPT,
  };
}

const phasesIn = (monsters: readonly Monster[]): Phase[] => monsters.flatMap(({ phases }) => phases ?? []);

describe.each(samples('browser'))("a browser's storage ($file)", ({ text }) => {
  const stored = JSON.parse(text) as StoredBrowser;

  it('opens with everything that was in it', async () => {
    await restore(stored);
    const opened = await area();
    expect(shown(opened)).toMatchObject(keptIn(stored));
    expect(
      Object.entries(opened.monsterPictures.all)
        .map(([id, picture]) => ({ id, picture }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    ).toEqual(byId(recordsIn(stored, 'mpmb-web-dm-pictures', 'pictures')));
    expect(opened.dmItems.scripts).toEqual(recordsIn(stored, 'mpmb-web-dm-scripts', 'scripts'));
    expect(opened.dmSettings.current).toMatchObject(JSON.parse(stored.localStorage[DM_SETTINGS_KEY]!) as object);
    expect(opened.syncParty.names(opened.encounters.campaign!)).toEqual(['Wren, the Bold', 'Pip', 'Tolan']);
  });

  it('has every field that a new one has', async () => {
    await restore(stored);
    const here = await area();
    const opened = { ...shown(here), phases: phasesIn(here.ownMonsters.list), scripts: here.dmItems.scripts };
    const lacking = Object.entries(fresh()).flatMap(([store, one]) =>
      opened[store as keyof typeof opened].flatMap((old) => missing(old, one).map((path) => `${store}: ${path}`)),
    );
    expect(lacking).toEqual([]);
  });

  it('keeps the rest when something in it is changed', async () => {
    await restore(stored);
    const here = await area();
    const { encounters } = here;
    const { id } = encounters.campaign!;
    await encounters.changeCampaign(id, (now) => ({ ...now, name: 'Renamed' }));
    await encounters.changeSession(encounters.sessionsOf(id)[0]!.id, (now) => ({ ...now, title: 'Renamed' }));
    await encounters.setFight(nextTurn(encounters.fight!));

    const again = shown(await area());
    expect(again).toEqual(shown(here));
    expect(again.campaigns.map((c) => c.name)).toContain('Renamed');
    expect(again.sessions.map((s) => s.title)).toContain('Renamed');
    expect(again.fights).not.toMatchObject(recordsIn(stored, DB, 'fights'));
  });
});

describe.each(samples('campaign-file'))('a campaign file ($file)', ({ text }) => {
  const saved = JSON.parse(text) as LoadedFile & { version: number };
  const read = (): LoadedFile => {
    const loaded = readFile(text);
    if (typeof loaded === 'string') throw new Error(`The file wasn't read: ${loaded}`);
    return loaded;
  };

  it('is read with everything that is in it', () => {
    const { campaign, encounters, sessions, monsters, pictures, characters } = saved;
    expect(read()).toMatchObject({
      campaign,
      encounters,
      sessions,
      monsters,
      pictures,
      characters,
      skipped: 0,
      cut: false,
    });
  });

  it('has every field that a new one has', () => {
    const loaded = read();
    const { campaigns, encounters, sessions, monsters, phases } = fresh();
    expect(missing(loaded.campaign, campaigns)).toEqual([]);
    expect(missing(loaded.encounters, [encounters])).toEqual([]);
    expect(missing(loaded.sessions, [sessions])).toEqual([]);
    expect(missing(loaded.monsters, [monsters])).toEqual([]);
    expect(missing(phasesIn(loaded.monsters), [phases])).toEqual([]);
  });

  it('comes into an empty browser whole, and out of it again', async () => {
    const loaded = read();
    const { encounters, ownMonsters, monsterPictures, syncParty } = await area();
    await ownMonsters.save(...loaded.monsters);
    await encounters.addFile(loaded);
    await monsterPictures.set(loaded.pictures);
    syncParty.fill(loaded.campaign!.sync!.id, loaded.characters);

    const opened = await area();
    const campaign = opened.encounters.campaign!;
    const again = readFile(
      fileText(
        campaign,
        opened.encounters.list,
        opened.encounters.sessions,
        opened.ownMonsters.list,
        opened.monsterPictures.all,
        opened.syncParty.cast(campaign.sync?.id),
      ),
    ) as LoadedFile;
    const sorted = ({ saved: _when, ...file }: LoadedFile) => ({
      ...file,
      encounters: byId(file.encounters),
      sessions: byId(file.sessions),
      monsters: byId(file.monsters),
    });
    expect(sorted(again)).toEqual(sorted(loaded));
  });
});

describe('the samples', () => {
  it('are compared with something in every list', () => {
    const { encounters, fights } = fresh();
    const { monsters, npcs, treasure, terrain, left } = encounters;
    const { order, escorted, carried, loot, reminders, history } = fights;
    const [first] = order;
    const lists = { monsters, npcs, treasure, terrain, left, order, escorted, carried, loot, reminders, history };
    const all = { ...lists, conditions: first!.conditions, phases: first!.phases };
    expect(Object.entries(all).flatMap(([name, list]) => (list.length ? [] : [name]))).toEqual([]);
  });

  const HOW = 'What is stored has a new format: add its samples (test/stored-campaigns/README.md)';

  it('have one of the format a campaign file is saved in today', () => {
    const { version } = JSON.parse(fileText(newCampaign('', NOW), [], [], [])) as { version: number };
    expect(samples('campaign-file').at(-1)?.version, HOW).toBe(version);
  });

  it('have one of the databases as they are today', async () => {
    await area();
    const today = (await indexedDB.databases())
      .map(({ name, version }) => ({ name, version }))
      .sort((a, b) => a.name!.localeCompare(b.name!));
    const newest = JSON.parse(samples('browser').at(-1)!.text) as StoredBrowser;
    expect(
      newest.databases.map(({ name, version }) => ({ name, version })),
      HOW,
    ).toEqual(today);
  });
});
