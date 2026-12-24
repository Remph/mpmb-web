// The game master's own monsters: kept in their own database (on a stand-in IndexedDB), saved to a file and loaded
// back, and a file that isn't one read safely.
/* eslint-disable ts-patterns/no-magic-numbers -- the invented test monster's numbers */
import { IDBDatabase, IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import { newEncounter, startFight, type Encounter } from './encounter.ts';
import { fileName, fileText, monsterOf, newId, readFile } from './file.ts';
import { LAGER_LIMITS } from '../lager/lager.ts';
import type { Monster, Phase } from './monster.ts';
import type { DmCampaign } from './campaign.ts';
import { aboutId, MAX_NOTES, type DmSession } from './session.ts';
import { DmStore } from './store.ts';

/** An invented monster (never one of the group's own). */
const grist: Monster = {
  id: 'own:grist',
  source: 'own',
  name: 'Mother Grist',
  kind: 'Large Fey',
  cr: '9',
  ac: 16,
  hp: 220,
  hpDice: '21d10+84',
  speed: '9 m',
  initiative: 3,
  scores: [18, 14, 18, 13, 16, 16],
  saves: [null, null, 8, null, 7, null],
  defences: { resist: 'cold, necrotic' },
  notes: ['Darkvision 18 m'],
  groups: [{ kind: 'actions', entries: [{ name: 'Claw', text: '+8 to hit, reach 1.5 m. Hit: 15 slashing damage.' }] }],
};

const CAMPAIGN: DmCampaign = {
  id: 'camp:bell',
  name: 'The Drowned Bell',
  party: ['Ana', 'Bo'],
  start: 'none',
  created: '2026-12-01T18:00:00.000Z',
};

describe('the own monster store', () => {
  it('keeps monsters by name, replaces one with the same id and deletes one', async () => {
    const store = await DmStore.open(new IDBFactory());
    await store.put(grist, { ...grist, id: 'own:ash', name: 'Ashen Stag' });
    expect((await store.list()).map((m) => m.name)).toEqual(['Ashen Stag', 'Mother Grist']);
    await store.put({ ...grist, cr: '10' });
    expect((await store.list()).find((m) => m.id === grist.id)?.cr).toBe('10');
    await store.delete('own:ash');
    expect((await store.list()).map((m) => m.id)).toEqual([grist.id]);
    store.close();
  });

  it('keeps encounters, newest changed first, and one running fight', async () => {
    const store = await DmStore.open(new IDBFactory());
    const mill = { ...newEncounter('enc:mill', 'Ambush at the old mill', new Date('2026-12-01'), CAMPAIGN) };
    const bridge = { ...newEncounter('enc:bridge', 'Toll bridge', new Date('2026-12-05'), CAMPAIGN) };
    await store.change({ encounters: [mill] });
    await store.change({ encounters: [bridge] });
    expect((await store.encounters()).map((e) => e.id)).toEqual(['enc:bridge', 'enc:mill']);
    await store.change({ gone: { encounters: ['enc:bridge'] } });
    expect((await store.encounters()).map((e) => e.id)).toEqual(['enc:mill']);

    expect(await store.fight()).toBeNull();
    const fight = startFight('fight:1', mill, []);
    await store.change({ fight });
    await store.change({ fight: { ...fight, id: 'fight:2' } });
    expect((await store.fight())?.id).toBe('fight:2');
    await store.change({ fight: null });
    expect(await store.fight()).toBeNull();
    store.close();
  });

  it('writes the end of a fight and the loot it leaves in one go: a reload in between can’t bring the fight back', async () => {
    const factory = new IDBFactory();
    const store = await DmStore.open(factory);
    const mill = newEncounter('enc:mill', 'The mill', new Date('2026-12-01'), CAMPAIGN);
    await store.change({ encounters: [mill], fight: startFight('fight:1', mill, []) });
    const transaction = vi.spyOn(IDBDatabase.prototype, 'transaction');
    const left = [
      { id: 't', name: 'Bell', kind: 'magic' as const, count: 1, source: '', sent: false, fight: 'fight:1' },
    ];
    await store.change({ encounters: [{ ...mill, left }], fight: null });
    expect(transaction).toHaveBeenCalledTimes(1);
    transaction.mockRestore();
    expect((await store.encounters())[0]?.left).toEqual(left);
    expect(await store.fight()).toBeNull();
    store.close();
  });

  it('keeps the monsters of a version 1 database when it gains the encounters', async () => {
    const factory = new IDBFactory();
    const old = factory.open('mpmb-web-dm', 1);
    old.addEventListener('upgradeneeded', () => old.result.createObjectStore('monsters', { keyPath: 'id' }));
    await new Promise((resolve) => old.addEventListener('success', resolve));
    const tx = old.result.transaction('monsters', 'readwrite');
    tx.objectStore('monsters').put(grist);
    await new Promise((resolve) => tx.addEventListener('complete', resolve));
    old.result.close();

    const store = await DmStore.open(factory);
    expect((await store.list()).map((m) => m.id)).toEqual([grist.id]);
    expect(await store.encounters()).toEqual([]);
    store.close();
  });
});

const NOW = new Date('2026-12-16T18:00:00Z');

describe('the campaign file', () => {
  const mill: Encounter = {
    id: 'enc:mill',
    campaignId: CAMPAIGN.id,
    party: { start: 'none', except: ['Bo'] },
    name: 'Ambush at the old mill',
    notes: 'Flour everywhere.',
    monsters: [
      { monsterId: grist.id, count: 1 },
      { monsterId: 'srd:goblin-warrior', count: 3 },
    ],
    npcs: [{ id: 'npc:pim', monsterId: 'srd:commoner', name: 'Old Pim', role: 'escorted' }],
    treasure: [
      { id: 't1', name: 'Potion of Healing', kind: 'magic', count: 1, from: 'srd:goblin-warrior' },
      { id: 't2', name: 'Gold', kind: 'coins', count: 7, from: null },
    ],
    terrain: [
      { id: 'g1', name: 'Rising water', at: 20, when: 'every', round: 1, text: 'DC 13 Strength save.' },
      { id: 'g2', name: 'Falling stones', at: -1, when: 'from', round: 3, text: '' },
    ],
    left: [],
    changed: '2026-12-09T20:00:00.000Z',
  };

  it('leaves out the loot a fight left here', () => {
    const left = [{ ...mill.treasure[0]!, source: '', sent: false, fight: 'fight:1' }];
    const text = fileText(CAMPAIGN, [{ ...mill, left }], [], [], {}, [], NOW);
    expect(text).not.toContain('fight:1');
    expect(readFile(text)).toMatchObject({ encounters: [mill] });
  });

  it('holds one campaign with its encounters and the own monsters, and reads them back the same', () => {
    const srd: Monster = { ...grist, id: 'srd:wolf', source: 'srd', name: 'Wolf' };
    const other = { ...mill, id: 'enc:other', campaignId: 'camp:other' };
    const part = { id: 'p1', title: 'The mill', text: '> The wheel stands still.', encounters: [mill.id] };
    const session: DmSession = {
      id: 'sess:1',
      campaignId: CAMPAIGN.id,
      title: 'Session 1',
      date: '2027-01-09',
      parts: [part],
      created: '2026-12-09T20:00:00.000Z',
    };
    const about: DmSession = { ...session, id: aboutId(CAMPAIGN.id), title: '', date: '' };
    const away: DmSession = { ...session, id: 'sess:2', campaignId: 'camp:other' };
    const loaded = readFile(fileText(CAMPAIGN, [mill, other], [session, about, away], [grist, srd], {}, [], NOW));
    expect(loaded).toEqual({
      campaign: CAMPAIGN,
      monsters: [grist],
      encounters: [mill],
      sessions: [session, about],
      party: null,
      pictures: {},
      characters: [],
      skipped: 0,
      cut: false,
      saved: NOW.toISOString(),
    });
  });

  it('keeps long notes whole, and says when something was longer than a file may be', () => {
    const long = 'x'.repeat(MAX_NOTES);
    const block = { ...grist, groups: [{ kind: 'actions' as const, entries: [{ name: 'Claw', text: long }] }] };
    const terrain = [{ ...mill.terrain[0]!, text: long }];
    const file = (notes: string, count = 1) =>
      readFile(
        fileText(
          CAMPAIGN,
          [
            {
              ...mill,
              notes,
              terrain,
              npcs: Array.from({ length: count }, (_, i) => ({ ...mill.npcs[0]!, id: `n${i}` })),
            },
          ],
          [],
          [block],
        ),
      );
    expect(file(long)).toMatchObject({ encounters: [{ notes: long, terrain }], monsters: [block], cut: false });
    expect(file(`${long}x`)).toMatchObject({ encounters: [{ notes: long }], cut: true });
    // Read again, a file that fits says nothing.
    expect(file('Short.')).toMatchObject({ cut: false });
    expect(file('Short.', 201)).toMatchObject({ cut: true });
  });

  it('carries the pictures of monsters, NPCs and items, and nothing else that calls itself one', () => {
    const photo = 'data:image/webp;base64,UklGRg==';
    const drawn: Encounter = {
      ...mill,
      npcs: [{ ...mill.npcs[0]!, picture: photo }],
      treasure: [{ ...mill.treasure[0]!, picture: 'icon:bell' }, mill.treasure[1]!],
    };
    const pictures = { [grist.id]: photo, 'srd:wolf': 'icon:dog' };
    expect(readFile(fileText(CAMPAIGN, [drawn], [], [grist], pictures))).toMatchObject({
      encounters: [drawn],
      pictures,
    });

    const track = 'https://example.org/track.png';
    const bad = { ...drawn, npcs: [{ ...drawn.npcs[0]!, picture: track }], treasure: [] };
    const read = readFile(fileText(CAMPAIGN, [bad], [], [], { [grist.id]: track, wolf: photo }));
    expect(read).toMatchObject({ pictures: {}, encounters: [{ npcs: mill.npcs }] });
    expect(JSON.stringify(read)).not.toContain(track);
  });

  it('still reads a version 2 file: encounters with everyone in, and a party without a campaign', () => {
    const { campaignId: _campaign, party: _party, ...old } = mill;
    const v2 = JSON.stringify({ format: 'mpmb-web-dm', version: 2, monsters: [], encounters: [old], party: ['Ana'] });
    expect(readFile(v2)).toEqual({
      campaign: null,
      monsters: [],
      encounters: [{ ...mill, campaignId: '', party: { start: 'all', except: [] } }],
      sessions: [],
      party: ['Ana'],
      pictures: {},
      characters: [],
      skipped: 0,
      cut: false,
      saved: null,
    });
  });

  it('reads a session field by field, and counts what is none', () => {
    const part = {
      id: 'p1',
      title: ' One ',
      text: 'x'.repeat(MAX_NOTES + 1),
      encounters: ['enc:1', 'enc:1', 3],
      more: 1,
    };
    const file = (sessions: unknown) =>
      readFile(JSON.stringify({ format: 'mpmb-web-dm', version: 4, campaign: CAMPAIGN, sessions }));
    const loaded = file([
      { id: 'sess:1', title: ' First ', date: '9.1.2027', parts: [part, part, { title: 'no id' }, 7], created: 'x' },
      { id: 'sess:1', title: 'A second copy' },
      { id: 'about:camp:other', parts: [part] },
      { title: 'no id' },
    ]);
    expect(loaded).toMatchObject({ skipped: 2 });
    expect(typeof loaded === 'string' ? [] : loaded.sessions).toEqual([
      {
        id: 'sess:1',
        campaignId: CAMPAIGN.id,
        title: 'First',
        date: '',
        parts: [{ id: 'p1', title: 'One', text: 'x'.repeat(MAX_NOTES), encounters: ['enc:1'] }],
        created: new Date(0).toISOString(),
      },
    ]);
    expect(file('none')).toMatchObject({ sessions: [], skipped: 0 });
  });

  it('leaves out the empty campaign of a file saved for its monsters', () => {
    const empty = { ...CAMPAIGN, name: '', party: [], start: 'all' as const };
    expect(readFile(fileText(empty, [], [], [grist]))).toMatchObject({ campaign: null, monsters: [grist], skipped: 0 });
  });

  it('reads a campaign field by field, and counts one it cannot read', () => {
    const file = (campaign: unknown) => readFile(JSON.stringify({ format: 'mpmb-web-dm', version: 3, campaign }));
    expect(
      file({ ...CAMPAIGN, name: 7, party: ['Ana', ' Ana', 3, 'Bo, Cyra'], start: 'some', created: 'x', extra: 1 }),
    ).toMatchObject({
      campaign: {
        id: CAMPAIGN.id,
        name: '',
        party: ['Ana', 'Bo', 'Cyra'],
        start: 'all',
        created: new Date(0).toISOString(),
      },
      skipped: 0,
    });
    expect(file({ ...CAMPAIGN, id: 4 })).toMatchObject({ campaign: null, skipped: 1 });
  });

  it('still reads a version 1 file: own monsters, no encounters, the party here stays', () => {
    const v1 = JSON.stringify({ format: 'mpmb-web-dm', version: 1, saved: '', monsters: [grist] });
    expect(readFile(v1)).toEqual({
      campaign: null,
      monsters: [grist],
      encounters: [],
      sessions: [],
      party: null,
      pictures: {},
      characters: [],
      skipped: 0,
      cut: false,
      saved: null,
    });
  });

  it('reads an encounter field by field and counts one it cannot read', () => {
    const file = JSON.stringify({
      format: 'mpmb-web-dm',
      version: 2,
      encounters: [
        {
          ...mill,
          extra: '<script>',
          changed: 'yesterday',
          monsters: [...mill.monsters, { monsterId: 'srd:wolf', count: 500 }, { count: 2 }],
          npcs: [...mill.npcs, { id: 'npc:x', monsterId: 'srd:guard', name: '', role: 'fights' }],
          treasure: [...mill.treasure, { id: 't3', name: 'Rope', kind: 'weapon', count: 1, from: null }],
        },
        { id: 'mill', name: 'No enc: id' },
        { id: 'enc:empty', name: '  ' },
      ],
      party: ['Ana', 7, '  '],
    });
    const loaded = readFile(file);
    expect(loaded).toMatchObject({ skipped: 2, party: ['Ana'] });
    const [read] = typeof loaded === 'string' ? [] : loaded.encounters;
    expect(read).toEqual({ ...mill, campaignId: '', changed: new Date(0).toISOString() });
  });

  it('keeps one of each id and party name, so lists keyed by them can draw', () => {
    // Svelte's keyed lists (the encounter list, NPC and treasure rows, the fight's order) stop the page on a
    // duplicate key; a file written by hand can hold one.
    const file = JSON.stringify({
      format: 'mpmb-web-dm',
      version: 2,
      monsters: [grist, { ...grist, name: 'Second Grist' }],
      encounters: [
        {
          ...mill,
          monsters: [...mill.monsters, { monsterId: grist.id, count: 4 }],
          npcs: [...mill.npcs, { ...mill.npcs[0], name: 'Pim again' }],
          treasure: [...mill.treasure, { ...mill.treasure[0], name: 'Rope' }],
          changed: 'Wed, 09 Dec 2026 20:00:00 GMT',
        },
        { ...mill, name: 'The mill again' },
      ],
      party: ['Ana', 'Bo', ' Ana ', 'Cyra, Dax'],
    });
    const loaded = readFile(file);
    expect(loaded).toEqual({
      campaign: null,
      monsters: [grist],
      encounters: [{ ...mill, campaignId: '' }],
      sessions: [],
      party: ['Ana', 'Bo', 'Cyra', 'Dax'],
      pictures: {},
      characters: [],
      skipped: 0,
      cut: false,
      saved: null,
    });
  });

  it('keeps a treasure name within what the Lager takes', () => {
    const long = { ...mill, treasure: [{ ...mill.treasure[0], name: 'x'.repeat(500) }] };
    const loaded = readFile(JSON.stringify({ format: 'mpmb-web-dm', version: 2, encounters: [long] }));
    const [read] = typeof loaded === 'string' ? [] : loaded.encounters;
    expect(read?.treasure[0]?.name).toHaveLength(LAGER_LIMITS.itemName);
  });

  it('reads terrain field by field, and an encounter from before there was any', () => {
    const file = (terrain: unknown) => {
      const source = JSON.stringify({ format: 'mpmb-web-dm', version: 5, encounters: [{ ...mill, terrain }] });
      const loaded = readFile(source);
      return typeof loaded === 'string' ? loaded : loaded.encounters[0]?.terrain;
    };
    const [water] = mill.terrain;
    expect(file(undefined)).toEqual([]);
    expect(
      file([
        { ...water, when: 'sometimes', round: -4, extra: 1 },
        water,
        { ...water, id: 'g3', at: 1e9 },
        { ...water, id: 'g4', at: '20' },
        { ...water, id: 'g5', name: ' ' },
        7,
      ]),
    ).toEqual([water]);
  });

  it('is refused by an app that would drop its characters from Sync without a word', () => {
    expect(JSON.parse(fileText(CAMPAIGN, [mill], [], []))).toMatchObject({ version: 8 });
  });

  it('carries the link to Sync with the names last heard, also ones with a comma', () => {
    const linked = { ...CAMPAIGN, sync: { id: 3, name: 'Ashfall' }, out: ['Pip, the Small'] };
    const cast = [
      { name: 'Wren, the Bold', player: 'Bram' },
      { name: 'Pip, the Small', player: 'Cora' },
    ];
    const without = { ...mill, party: { start: 'all' as const, except: ['Wren, the Bold'] } };
    expect(readFile(fileText(linked, [without], [], [], {}, cast))).toMatchObject({
      campaign: linked,
      encounters: [without],
      characters: cast,
      skipped: 0,
    });
    // Names a campaign doesn't take from Sync stay out of its file.
    expect(readFile(fileText(CAMPAIGN, [mill], [], [], {}, cast))).toMatchObject({ characters: [] });
  });

  it('reads a broken link to Sync as none', () => {
    const file = (more: object) =>
      readFile(JSON.stringify({ format: 'mpmb-web-dm', version: 8, campaign: { ...CAMPAIGN, ...more } }));
    ['3', { id: '3' }, { id: -1 }, { id: 1.5 }, null].forEach((sync) => {
      const read = file({ sync, out: ['Pip'] });
      expect(read).toMatchObject({ campaign: CAMPAIGN });
      expect(typeof read === 'string' ? null : read.campaign).not.toHaveProperty('sync');
    });
    expect(file({ sync: { id: 3 }, out: 'Pip' })).toMatchObject({ campaign: { sync: { id: 3, name: '' } } });
  });

  it('carries a monster’s phases, and reads broken ones safely', () => {
    const { id: _i, source: _s, ...block } = grist;
    const flood: Phase = { id: 'phase:1', name: 'The mill floods', hp: 80, block: { ...block, ac: 14 } };
    const phased: Monster = { ...grist, phases: [flood, { ...flood, id: 'phase:2', hp: 'full' }] };
    expect(readFile(fileText(CAMPAIGN, [], [], [phased]))).toMatchObject({ monsters: [phased] });

    const read = (phases: unknown) => monsterOf({ ...grist, phases })?.phases;
    expect(read([{ ...flood, hp: -3 }])).toEqual([{ ...flood, hp: 'stay' }]);
    expect(read([{ id: 'phase:1', block: {} }])).toMatchObject([
      { name: '', hp: 'stay', block: { name: '', hp: null } },
    ]);
    expect(read([flood, flood, null, 7, { ...flood, id: '' }, { ...flood, id: 'phase:3', block: 'x' }])).toEqual([
      flood,
    ]);
    expect(read(Array.from({ length: 50 }, (_, i) => ({ ...flood, id: `phase:${i}` })))).toHaveLength(8);
    expect(read('no')).toBeUndefined();
  });

  it('names the file by the campaign and the local date', () => {
    const day = new Date(2026, 0, 5);
    expect(fileName('', day)).toBe('mpmb-web-campaign-2026-01-05.json');
    expect(fileName('Die Glocke: Über/Unter!', day)).toBe('mpmb-web-campaign-die-glocke-über-unter-2026-01-05.json');
  });

  it('says why a file is not loaded', () => {
    expect(readFile('not json')).toBe('notJson');
    expect(readFile('{"format":"something-else"}')).toBe('notOurs');
    expect(readFile('{"format":"mpmb-web-dm","version":99,"monsters":[]}')).toBe('newer');
  });

  it('counts a monster it cannot read and drops fields it does not know', () => {
    const file = JSON.stringify({
      format: 'mpmb-web-dm',
      version: 1,
      monsters: [
        { ...grist, extra: '<script>', ac: '16', groups: [{ kind: 'spells', entries: [] }, ...grist.groups] },
        { id: 'srd:wolf', name: 'Not own' },
        { id: 'own:x', name: '   ' },
        'nonsense',
      ],
    });
    const loaded = readFile(file);
    expect(loaded).toMatchObject({ skipped: 3 });
    const [read] = typeof loaded === 'string' ? [] : loaded.monsters;
    expect(read).toEqual({ ...grist, ac: null });
  });

  it('cuts a text that is far too long', () => {
    const long = monsterOf({ ...grist, kind: 'x'.repeat(50_000) });
    expect(long?.kind.length).toBe(20_000);
  });

  it('gives a new monster an own id', () => {
    // "own:" and a UUID. Matches "own:0b6f2c1e-8d4a-4f3b-9c2d-1a2b3c4d5e6f"; doesn't match "srd:wolf".
    // Try it: https://regex101.com/?regex=%5Eown%3A%5B0-9a-f-%5D%7B36%7D%24&testString=own%3A0b6f2c1e-8d4a-4f3b-9c2d-1a2b3c4d5e6f
    expect(newId()).toMatch(/^own:[0-9a-f-]{36}$/);
  });
});
