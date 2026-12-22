/* eslint-disable ts-patterns/no-magic-numbers -- counts are the test data */
// Characters as files (backups, the player's own PDF filled in), deleting one that is open elsewhere, and signing this
// device in to the sync and out of it. On a stand-in engine (test/stand-in-session.ts) and sync service
// (test/fake-sync.ts); importing, restoring and plain deleting are in session.test.ts.
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ui } from '../texts/both.ts';
import { download } from '../download.ts';
import { SHEET_ID } from '../engine/sheet-id.ts';
import { fill } from '../i18n.ts';
import type { Session } from '../session.svelte.ts';
import { keptVersions } from '../sheet-versions.ts';
import { makeBackup } from '../store/backup.ts';
import { CharacterStore } from '../store/characters.ts';
import type { StoredCharacter } from '../store/characters.ts';
import type { Command, FoundSheet } from '../worker/protocol.ts';
import { FakeSync } from '../../test/fake-sync.ts';
import { StandInLocks } from '../../test/stand-in-locks.ts';
import { NO_ADD_ONS, answer, openNew, pdf, sheetOf, startSession } from '../../test/stand-in-session.ts';
import type { Reply } from '../../test/stand-in-session.ts';

// The browser's own download needs a page; here each file is caught instead.
vi.mock('../download.ts', () => ({ download: vi.fn() }));

const t = ui.en;
const CODE = 'orbit-hazard-melt-ripple';

beforeEach(() => {
  vi.stubGlobal('crossOriginIsolated', false);
  vi.mocked(download).mockClear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const texts = (session: Session): string[] => session.notes.map((n) => n.text);
const names = (session: Session): string[] => session.characters.map((c) => c.name).sort();

/** The files downloaded so far: their names, and the characters a backup holds. */
async function downloads(): Promise<{ name: string; characters: StoredCharacter[] }[]> {
  return Promise.all(
    vi.mocked(download).mock.calls.map(async ([file, name]) => ({
      name,
      characters: (JSON.parse(await file.text()) as { characters: StoredCharacter[] }).characters,
    })),
  );
}

describe('backing up', () => {
  test('without a choice every character goes into one file, and each is marked with its date', async () => {
    const session = await startSession();
    await session.importPdfs([pdf(sheetOf('Anna')), pdf(sheetOf('Bert'))]);
    await session.backUp();
    const [file] = await downloads();
    expect(file?.name).toMatch(/^mpmb-web-backup-/);
    expect(file?.characters.map((c) => c.meta.name).sort()).toEqual(['Anna', 'Bert']);
    expect(session.characters.every((c) => c.lastBackup)).toBe(true);
  });

  test('the open one: with the change tapped just before', async () => {
    const session = await startSession();
    const id = await openNew(session);
    void session.change([{ edit: 'Notes', text: 'just typed' }]);
    await session.backUp([id]);
    const [file] = await downloads();
    expect(file?.name).toMatch(/^mpmb-web-anna-/);
    expect(file?.characters.map((c) => c.data.fields.Notes)).toEqual([{ value: 'just typed' }]);
    expect(session.current?.meta.lastBackup).toBe(session.characters[0]?.lastBackup);
  });

  test('characters that are gone make no file', async () => {
    const session = await startSession();
    await session.backUp(['gone']);
    await session.backUp();
    expect(download).not.toHaveBeenCalled();
  });

  test('restoring one that is open in another tab is refused: that tab would write over it', async () => {
    const browser = new IDBFactory();
    const locks = new StandInLocks();
    const first = await startSession({ browser, locks });
    const second = await startSession({ browser, locks });
    const id = await openNew(first);
    vi.stubGlobal('indexedDB', browser);
    const saved = await (await CharacterStore.open()).get(id);
    if (!saved) throw new Error('Anna was not saved');
    const older = { ...saved, data: sheetOf('Anna', 'Wizard 1') };
    const restoring = second.restore(new File([JSON.stringify(makeBackup([older], SHEET_ID))], 'backup.json'));
    await answer(second, 'restore');
    await restoring;
    expect(texts(second)).toEqual([fill(t.restoreOpenElsewhere, { names: 'Anna' })]);
    expect((await (await CharacterStore.open()).get(id))?.data).toEqual(saved.data);
  });
});

describe('deleting', () => {
  test('tells the guide which one went, only once it did', async () => {
    const session = await startSession();
    const removed: string[] = [];
    session.removed = (id) => removed.push(id);
    await session.importPdfs([pdf(sheetOf('Anna'))]);
    const [anna] = session.characters;
    if (!anna) throw new Error('Anna was not imported');
    const kept = session.remove(anna);
    await answer(session, 'cancel');
    await kept;
    expect(removed).toEqual([]);
    const gone = session.remove(anna);
    await answer(session, 'delete');
    await gone;
    expect(removed).toEqual([anna.id]);
  });

  test('one open on another device is refused, saying where; closed there, it goes from the service too', async () => {
    const service = new FakeSync();
    service.addPlayer('Anna', CODE);
    const session = await startSession({ sync: service });
    await session.importPdfs([pdf(sheetOf('Anna'))]);
    await session.connectSync(CODE, 'Laptop');
    session.sync.stop();
    const [anna] = session.characters;
    const there = anna && service.characters.get(1)?.get(anna.id);
    if (!there) throw new Error('Anna is not at the service');

    service.devices.push({
      id: 9,
      player: 1,
      name: 'iPad',
      token: 'ipad',
      created: service.now,
      lastSeen: service.now,
    });
    there.lease = { device: 9, since: service.now, until: service.now + 60_000 };
    vi.spyOn(Date, 'now').mockReturnValue(service.now);
    await session.sync.syncNow();
    const refused = session.remove(anna);
    await answer(session, 'delete');
    await refused;
    expect(texts(session).at(-1)).toBe(fill(t.syncDeleteOpenOn, { name: 'Anna', device: 'iPad' }));
    expect(names(session)).toEqual(['Anna']);

    there.lease = null;
    await session.sync.syncNow();
    const gone = session.remove(anna);
    await answer(session, 'delete');
    await gone;
    expect(names(session)).toEqual([]);
    await session.sync.syncNow();
    expect(service.characters.get(1)?.get(anna.id)?.deleted).toBe(true);
    session.sync.stop();
  });
});

describe('removing a class in the Build screen', () => {
  test('asks by its name, and warns when it is the first class', async () => {
    const session = await startSession();
    const first = session.confirmRemoveClass('Wizard', true);
    const asked = await answer(session, 'remove');
    expect(await first).toBe(true);
    expect(asked.choice).toMatchObject({
      title: fill(t.buildRemoveTitle, { name: 'Wizard' }),
      lines: [t.buildRemoveFirst],
    });

    const second = session.confirmRemoveClass('Cleric', false);
    expect((await answer(session, 'cancel')).choice.lines).toEqual([]);
    expect(await second).toBe(false);
  });
});

describe('this device and the sync', () => {
  /** The service with Anna in one campaign, and a device that doesn't sync yet. */
  async function fresh() {
    const service = new FakeSync();
    service.addPlayer('Anna', CODE);
    service.addCampaign('Ashfall', null, ['Anna']);
    const session = await startSession({ sync: service });
    await session.importPdfs([pdf(sheetOf('Anna'))]);
    return { service, session };
  }

  test('a wrong code connects nothing and says nothing here (the window does)', async () => {
    const { session } = await fresh();
    expect(await session.connectSync('not-a-code', 'Laptop')).not.toBe('ok');
    expect(session.sync.on).toBe(false);
    expect(session.notes).toEqual([]);
  });

  test('an invite link signs in, and its campaigns are there without asking again', async () => {
    const { service, session } = await fresh();
    service.addInvite('Anna', 'link');
    const joined = await session.joinSync('link', 'Laptop');
    expect(joined).toMatchObject({ player: 'Anna' });
    expect(session.sync.account?.player).toBe('Anna');
    expect(session.campaigns.list?.map((c) => c.name)).toEqual(['Ashfall']);
    expect(service.log).not.toContain('GET /campaigns');
    // Used up: the next one signs nobody in.
    expect(typeof (await session.joinSync('link', 'Laptop'))).toBe('string');
    session.sync.stop();
  });

  test('forgetting this device asks first; then its synced characters leave this browser, not the service', async () => {
    const { service, session } = await fresh();
    await session.connectSync(CODE, 'Laptop');
    session.sync.stop();
    const kept = session.forgetThisDevice();
    await answer(session, 'cancel');
    await kept;
    expect(session.sync.on).toBe(true);

    const forgotten = session.forgetThisDevice();
    await answer(session, 'forget');
    await forgotten;
    expect(texts(session)).toEqual([t.syncForgotten]);
    expect(session.sync.on).toBe(false);
    expect(names(session)).toEqual([]);
    expect([...(service.characters.get(1)?.values() ?? [])].map((c) => c.deleted)).toEqual([false]);
  });

  test('without a connection the device stays, with its characters', async () => {
    const { service, session } = await fresh();
    await session.connectSync(CODE, 'Laptop');
    session.sync.stop();
    service.offline = true;
    const forgotten = session.forgetThisDevice();
    await answer(session, 'forget');
    await forgotten;
    expect(texts(session)).toEqual([t.syncForgetOffline]);
    expect(session.sync.on).toBe(true);
    expect(names(session)).toEqual(['Anna']);
  });
});

describe("filling the player's own PDF", () => {
  const FILLED = new Uint8Array([37, 80, 68, 70]);
  const blank = pdf('a blank sheet', 'blank.pdf');

  /** An engine whose first worker, the character's own, meets a PDF of this sheet; one the character moved to fills it. */
  const meeting = (found: FoundSheet) => (): ((command: Command) => Reply | undefined) => {
    let target = false;
    return (command) => {
      if (command.type === 'migrate') {
        target = true;
        return { result: { addOns: NO_ADD_ONS, summary: '' } };
      }
      if (command.type === 'exportPdf')
        return target ? { result: FILLED } : { error: 'another sheet', code: 'wrong-sheet', found };
      if (command.type === 'values') return { result: {} };
      if (command.type === 'prepared') return { result: ['srd24|fireball'] };
      return command.type === 'serve' ? { result: null } : undefined;
    };
  };

  test('a blank of the same sheet is filled in the open one, after the last change', async () => {
    const sent: Command[] = [];
    const session = await startSession({
      sent,
      replies: () => (command) => (command.type === 'exportPdf' ? { result: FILLED } : undefined),
    });
    await openNew(session);
    void session.change([{ edit: 'Notes', text: 'just typed' }]);
    const { pdf: file, name, converted } = await session.fillPdf(blank);
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(FILLED);
    expect(name).toMatch(/^anna-mpmb-.*\.pdf$/);
    expect(converted).toBe(false);
    const order = sent.map((c) => c.type);
    expect(order.lastIndexOf('edit')).toBeLessThan(order.indexOf('exportPdf'));
  });

  test("a blank of another sheet type gets the character through MPMB's import, prepared spells too", async () => {
    vi.stubGlobal('crossOriginIsolated', true);
    const sent: Command[] = [];
    const session = await startSession({
      sent,
      replies: meeting({ type: 'Printer Friendly', version: SHEET_ID.version }),
    });
    await openNew(session);
    const filled = await session.fillPdf(blank);
    expect(filled.converted).toBe(true);
    expect(new Uint8Array(await filled.pdf.arrayBuffer())).toEqual(FILLED);
    expect(sent.find((c) => c.type === 'migrate')).toMatchObject({ prepared: ['srd24|fireball'] });
    // The character on screen stays open as it was.
    await session.change([{ edit: 'Notes', text: 'goes on' }]);
    expect(session.current).toMatchObject({ status: 'saved', fields: { Notes: { value: 'goes on' } } });
  });

  test.each([
    { why: 'of an older version', type: 'Printer Friendly', version: keptVersions().at(-1) ?? '', isolated: true },
    { why: 'MPMB can not be answered for', type: 'Printer Friendly', version: SHEET_ID.version, isolated: false },
    { why: 'of a type the app does not know', type: 'Something else', version: SHEET_ID.version, isolated: true },
  ])('a blank $why is refused, naming the sheet it takes', async ({ type, version, isolated }) => {
    vi.stubGlobal('crossOriginIsolated', isolated);
    const session = await startSession({ replies: meeting({ type, version }) });
    await openNew(session);
    await expect(session.fillPdf(blank)).rejects.toThrow(fill(t.wrongSheet, { version: SHEET_ID.version, found: '' }));
    expect(session.current?.status).toBe('saved');
  });

  test("the engine's own reason is passed on as it is", async () => {
    const session = await startSession({
      replies: () => (command) => (command.type === 'exportPdf' ? { error: 'The PDF has a password' } : undefined),
    });
    await openNew(session);
    await expect(session.fillPdf(blank)).rejects.toThrow(/^The PDF has a password$/);
  });

  test('with no sheet open there is nothing to fill in', async () => {
    const session = await startSession();
    await expect(session.fillPdf(blank)).rejects.toThrow(t.fillPdfNoSheet);
  });
});
