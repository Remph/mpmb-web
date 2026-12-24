// What counts as a change since a campaign was last saved as a file: whatever the file holds, and nothing else. A box
// that is only opened and left, or a fight, must not bring the reminder.
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DmCampaign } from './campaign.ts';
import { newEncounter, startFight, type Encounter, type Loot } from './encounter.ts';
import type { Monster } from './monster.ts';
import { parseStatBlock, templateText } from './parse.ts';

const SAVED = '2026-12-12T12:00:00.000Z';
const shade: Monster = { id: 'own:shade', source: 'own', ...parseStatBlock(templateText()).monster, name: 'Shade' };

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.resetModules();
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

/** Two campaigns, the first with an encounter and a session, and `after`: which of them a step changes. */
async function area() {
  const [{ encounters }, { ownMonsters }, { monsterPictures }, { dmSettings }] = await Promise.all([
    import('./encounters.svelte.ts'),
    import('./own.svelte.ts'),
    import('./monster-pictures.svelte.ts'),
    import('./settings.svelte.ts'),
  ]);
  await Promise.all([encounters.load(), ownMonsters.load(), monsterPictures.load()]);
  const bell = encounters.campaign!.id;
  await encounters.addCampaign('The Night Mail');
  const mail = encounters.campaign!.id;
  encounters.open(bell);
  await encounters.save({ ...newEncounter('enc:mill', 'The mill', new Date(), encounters.campaign!), notes: 'Flour.' });
  const session = encounters.addSession('Session 1', 'Notes').id;
  await ownMonsters.save(shade);
  const after = async (step: () => unknown): Promise<string[]> => {
    [bell, mail].forEach((id) => dmSettings.savedAsFile(id, { saved: SAVED, changed: false }));
    await step();
    const { files } = dmSettings.current;
    return [...(files[bell]?.changed ? ['bell'] : []), ...(files[mail]?.changed ? ['mail'] : [])];
  };
  const mill = () => encounters.list.find((e) => e.id === 'enc:mill')!;
  return { encounters, ownMonsters, monsterPictures, bell, session, mill, after };
}

it('a change belongs to its campaign', async () => {
  const { encounters, bell, session, mill, after } = await area();
  expect(await after(() => encounters.save({ ...mill(), notes: 'Flour. A trapdoor.' }))).toEqual(['bell']);
  expect(await after(() => encounters.changeCampaign(bell, (now) => ({ ...now, party: ['Mira'] })))).toEqual(['bell']);
  expect(await after(() => encounters.changeSession(session, (now) => ({ ...now, title: 'Fog' })))).toEqual(['bell']);
  expect(await after(() => encounters.addSession('Session 2', 'Notes'))).toEqual(['bell']);
  expect(await after(() => encounters.removeSession(session))).toEqual(['bell']);
  expect(await after(() => encounters.remove('enc:mill'))).toEqual(['bell']);
});

it('own monsters and pictures are in every file', async () => {
  const { ownMonsters, monsterPictures, after } = await area();
  expect(await after(() => ownMonsters.save({ ...shade, ac: 19 }))).toEqual(['bell', 'mail']);
  expect(await after(() => monsterPictures.set({ 'srd:wolf': 'icon:dog' }))).toEqual(['bell', 'mail']);
  expect(await after(() => ownMonsters.remove(shade.id))).toEqual(['bell', 'mail']);
});

it('a file that goes into a campaign here changes it, and only where it says something else', async () => {
  const { encounters, mill, after } = await area();
  const file = (one: Encounter, campaign: DmCampaign | null = null) => ({
    campaign,
    encounters: [one],
    sessions: [],
    party: null,
  });
  expect(await after(() => encounters.addFile(file(mill())))).toEqual([]);
  expect(await after(() => encounters.addFile(file({ ...mill(), notes: 'Older flour.' })))).toEqual(['bell']);
  // An encounter of a file without a campaign goes into the one that is open.
  const ferry = newEncounter('enc:ferry', 'The ferry', new Date(), encounters.campaign!);
  expect(await after(() => encounters.addFile(file(ferry)))).toEqual(['bell']);
  expect(await after(() => encounters.addFile({ ...file(mill()), party: ['Mira'] }))).toEqual(['bell']);
  // One that goes over to the file's campaign is gone from its own.
  const mail = encounters.campaigns.find(({ name }) => name === 'The Night Mail')!;
  expect(await after(() => encounters.addFile(file(mill(), mail)))).toEqual(['bell', 'mail']);
});

it('the same saved again is no change, and neither is a fight with what it leaves', async () => {
  const { encounters, ownMonsters, monsterPictures, bell, session, mill, after } = await area();
  await monsterPictures.set({ 'srd:wolf': 'icon:dog' });
  const same = async () => {
    await encounters.save(mill());
    await encounters.changeCampaign(bell, (now) => ({ ...now }));
    await encounters.changeSession(session, (now) => ({ ...now }));
    await ownMonsters.save(shade);
    await monsterPictures.set({ 'srd:wolf': 'icon:dog' });
  };
  expect(await after(same)).toEqual([]);
  const loot: Loot = { id: 'bell', name: 'Bell', kind: 'magic', count: 1, source: '', sent: false };
  const fight = async () => {
    await encounters.startFight({ ...startFight('fight:1', mill(), []), loot: [loot] }, () => true);
    await encounters.endFight(() => true);
    await encounters.changeLoot('fight:1', () => []);
  };
  expect(await after(fight)).toEqual([]);
  expect(mill().left).toEqual([loot].map((row) => ({ ...row, fight: 'fight:1' })));
});
