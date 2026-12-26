/* eslint-disable ts-patterns/no-magic-numbers -- counts and dates are the test data */
// The session's work on saved characters (import, the same-name question, restore, remove) on a stand-in
// engine worker and a stand-in IndexedDB. The engine's own behaviour is tested elsewhere; here the worker
// only answers the commands the session sends, so the tests are about what gets saved and what the player
// is asked and told.
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ui } from './texts/both.ts';
import { ALERT_ANSWER, ALERT_BUTTONS } from './engine/host.ts';
import { SHEET_ID } from './engine/sheet-id.ts';
import { DEFAULT_ULT } from './homebrew/ult-charges/ult.ts';
import type { Session } from './session.svelte.ts';
import { makeBackup } from './store/backup.ts';
import { CharacterStore, describeCharacter } from './store/characters.ts';
import type { StoredCharacter } from './store/characters.ts';
import { FakeSync } from '../test/fake-sync.ts';
import { StandInLocks } from '../test/stand-in-locks.ts';
import { NO_ADD_ONS, answer, openNew, pdf, sheetOf, startSession } from '../test/stand-in-session.ts';
import type { Command } from './worker/protocol.ts';
import type { FieldView } from './worker/views.ts';

const t = ui.en;

const names = (session: Session): string[] => session.characters.map((c) => c.name).sort();

beforeEach(() => {
  // No shared memory in these tests: pop-ups of the sheet can't wait, as in a page without the headers.
  vi.stubGlobal('crossOriginIsolated', false);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * Runs `run` while the browser storage opens only when `run` calls `openStorage`, as on a busy first visit
 * (a restore right after the page opened used to save nothing).
 */
async function withLateStorage(run: (openStorage: () => void) => Promise<void>): Promise<void> {
  let openStorage = (): void => undefined;
  const late = new Promise<void>((resolve) => (openStorage = resolve));
  const open = CharacterStore.open.bind(CharacterStore);
  const spy = vi.spyOn(CharacterStore, 'open').mockImplementation(async (...args) => {
    await late;
    return open(...args);
  });
  try {
    await run(openStorage);
  } finally {
    spy.mockRestore();
  }
}

describe('importing PDFs', () => {
  test('saves each character and says so', async () => {
    const session = await startSession();
    await session.importPdfs([pdf(sheetOf('Anna')), pdf(sheetOf('Bert'))]);
    expect(names(session)).toEqual(['Anna', 'Bert']);
    expect(session.notes.map((n) => [n.kind, n.text])).toEqual([
      ['ok', t.imported.replace('{name}', 'Anna')],
      ['ok', t.imported.replace('{name}', 'Bert')],
    ]);
  });

  test('right after the page opened, before the storage is open, waits for it and saves', async () => {
    await withLateStorage(async (openStorage) => {
      const session = await startSession({ waitForStart: false });
      const importing = session.importPdfs([pdf(sheetOf('Anna'))]);
      await new Promise((resolve) => setTimeout(resolve, 20));
      openStorage();
      await importing;
      expect(names(session)).toEqual(['Anna']);
      expect(session.notes.map((n) => n.kind)).toEqual(['ok']);
    });
  });

  test('a PDF that is not readable is named in the note and saves nothing', async () => {
    const session = await startSession();
    await session.importPdfs([pdf('not a pdf', 'notes.txt.pdf')]);
    expect(session.characters).toEqual([]);
    expect(session.notes).toMatchObject([
      { kind: 'error', text: t.importFailed.replace('{file}', 'notes.txt.pdf').replace('{reason}', t.unreadablePdf) },
    ]);
  });

  test('a character with the same name: "Replace" keeps its place (id and creation date)', async () => {
    const session = await startSession();
    await session.importPdfs([pdf(sheetOf('Anna', 'Wizard 3'))]);
    const [first] = session.characters;
    const again = session.importPdfs([pdf(sheetOf('Anna', 'Wizard 4'))]);
    const asked = await answer(session, 'replace');
    await again;
    expect(asked.choice.message).toContain('Anna');
    expect(session.characters).toHaveLength(1);
    expect(session.characters[0]).toMatchObject({ id: first?.id, created: first?.created, classes: 'Wizard 4' });
  });

  test('"Replace" keeps the character as it was as a restore point', async () => {
    const session = await startSession();
    await session.importPdfs([pdf(sheetOf('Anna', 'Wizard 4'))]);
    const again = session.importPdfs([pdf(sheetOf('Anna', 'Wizard 3'))]);
    await answer(session, 'replace');
    await again;
    await session.open(session.characters[0]!.id);
    expect((await session.points()).map((p) => [p.reason, p.meta.classes])).toContainEqual(['import', 'Wizard 4']);
  });

  test('"Replace" on a character open in another tab changes nothing: that tab would save over it', async () => {
    const browser = new IDBFactory();
    const locks = new StandInLocks();
    const first = await startSession({ browser, locks });
    await first.importPdfs([pdf(sheetOf('Anna', 'Wizard 4'))]);
    const [anna] = first.characters;
    await first.open(anna!.id);
    const second = await startSession({ browser, locks });
    const importing = second.importPdfs([pdf(sheetOf('Anna', 'Wizard 3'))]);
    await answer(second, 'replace');
    await importing;
    expect(second.notes.map((n) => [n.kind, n.text])).toEqual([
      ['error', t.importOpenElsewhere.replace('{name}', 'Anna')],
    ]);
    expect(second.characters).toMatchObject([{ id: anna!.id, classes: 'Wizard 4' }]);
  });

  test('a character with the same name: "Keep both" adds it, "Cancel" adds nothing', async () => {
    const session = await startSession();
    await session.importPdfs([pdf(sheetOf('Anna'))]);
    const both = session.importPdfs([pdf(sheetOf('Anna', 'Wizard 4'))]);
    await answer(session, 'both');
    await both;
    expect(names(session)).toEqual(['Anna', 'Anna']);

    const cancelled = session.importPdfs([pdf(sheetOf('Anna', 'Wizard 5'))]);
    await answer(session, 'cancel');
    await cancelled;
    expect(session.characters.map((c) => c.classes).sort()).toEqual(['Wizard 3', 'Wizard 4']);
    // The cancelled import leaves no line behind (not even "reading …").
    expect(session.notes).toEqual([]);
  });
});

describe('restoring a backup', () => {
  const stored = (name: string, id: string, updated: string): StoredCharacter => {
    const data = sheetOf(name);
    return { meta: describeCharacter(data, NO_ADD_ONS, { id, created: updated }, new Date(updated)), data };
  };
  const backupFile = (characters: StoredCharacter[]): File =>
    new File([JSON.stringify(makeBackup(characters, SHEET_ID))], 'backup.json', { type: 'application/json' });

  test('asks first, listing what each character does, then saves them all', async () => {
    const session = await startSession();
    await session.importPdfs([pdf(sheetOf('Anna'))]);
    const anna = session.characters[0];
    if (!anna) throw new Error('Anna was not imported');
    // An older copy of Anna (same id) and a new character.
    const file = backupFile([
      stored('Anna', anna.id, '2026-01-01T00:00:00.000Z'),
      stored('Cora', 'cora', '2026-01-02T00:00:00.000Z'),
    ]);
    const restoring = session.restore(file);
    const asked = await answer(session, 'restore');
    await restoring;
    expect(asked.choice.lines).toEqual([
      t.restoreOlder.replace('{name}', 'Anna'),
      t.restoreNew.replace('{name}', 'Cora'),
    ]);
    expect(names(session)).toEqual(['Anna', 'Cora']);
    expect(session.characters.find((c) => c.id === anna.id)?.updated).toBe('2026-01-01T00:00:00.000Z');
    expect(session.notes).toMatchObject([{ kind: 'ok' }]);
  });

  test('right after the page opened, before the storage is open, waits for it and restores', async () => {
    await withLateStorage(async (openStorage) => {
      const session = await startSession({ waitForStart: false });
      const restoring = session.restore(backupFile([stored('Cora', 'cora', '2026-01-02T00:00:00.000Z')]));
      await new Promise((resolve) => setTimeout(resolve, 20));
      openStorage();
      await answer(session, 'restore');
      await restoring;
      expect(names(session)).toEqual(['Cora']);
      expect(session.notes).toMatchObject([{ kind: 'ok' }]);
    });
  });

  test('"Cancel" changes nothing', async () => {
    const session = await startSession();
    const restoring = session.restore(backupFile([stored('Cora', 'cora', '2026-01-02T00:00:00.000Z')]));
    await answer(session, 'cancel');
    await restoring;
    expect(session.characters).toEqual([]);
  });

  test('a file that is not a backup says so and saves nothing', async () => {
    const session = await startSession();
    await session.restore(new File(['{"hello": 1}'], 'other.json'));
    expect(session.characters).toEqual([]);
    expect(session.notes).toMatchObject([{ kind: 'error', text: t.notABackup }]);
  });
});

describe('removing a character', () => {
  test('only after the player confirms', async () => {
    const session = await startSession();
    await session.importPdfs([pdf(sheetOf('Anna')), pdf(sheetOf('Bert'))]);
    const anna = session.characters.find((c) => c.name === 'Anna');
    if (!anna) throw new Error('Anna was not imported');

    const kept = session.remove(anna);
    await answer(session, 'cancel');
    await kept;
    expect(names(session)).toEqual(['Anna', 'Bert']);

    const removed = session.remove(anna);
    await answer(session, 'delete');
    await removed;
    expect(names(session)).toEqual(['Bert']);
  });

  test('a synced one: the question says it goes from every device', async () => {
    const service = new FakeSync();
    service.addPlayer('Anna', 'orbit-hazard-melt-ripple');
    const session = await startSession({ sync: service });
    await session.importPdfs([pdf(sheetOf('Anna'))]);
    const [anna] = session.characters;
    if (!anna) throw new Error('Anna was not imported');
    const local = session.remove(anna);
    expect((await answer(session, 'cancel')).choice.message).toBe(t.deleteConfirm.replace('{name}', 'Anna'));
    await local;

    expect(await session.connectSync('orbit-hazard-melt-ripple', 'Laptop')).toBe('ok');
    const synced = session.remove(anna);
    expect((await answer(session, 'delete')).choice.message).toBe(t.deleteConfirmSynced.replace('{name}', 'Anna'));
    await synced;
    expect(names(session)).toEqual([]);
  });
});

describe('a new character', () => {
  test('is saved on the blank sheet at once and gets an id', async () => {
    const session = await startSession();
    const id = await session.create();
    expect(id).not.toBeNull();
    expect(session.characters.map((c) => c.id)).toEqual([id]);
  });

  test('right after the page opened, before the storage is open, waits for it and is saved', async () => {
    await withLateStorage(async (openStorage) => {
      const session = await startSession({ waitForStart: false });
      const creating = session.create();
      await new Promise((resolve) => setTimeout(resolve, 20));
      openStorage();
      const id = await creating;
      expect(id).not.toBeNull();
      expect(session.characters.map((c) => c.id)).toEqual([id]);
    });
  });
});

describe('opening a character', () => {
  test('its card tapped while a new character is being made: the new one is finished and saved first', async () => {
    let engine: Promise<void> | undefined;
    const session = await startSession({ hold: (c) => (c.type === 'open' && !c.character ? engine : undefined) });
    await session.importPdfs([pdf(sheetOf('Anna'))]);
    const [anna] = session.characters;
    if (!anna) throw new Error('Anna was not imported');
    let ready = (): void => undefined;
    engine = new Promise((resolve) => (ready = resolve));
    const making = session.create();
    // As the page's route does: it closes what is open, then opens the one tapped.
    const opening = session.close().then(() => session.open(anna.id));
    await new Promise((resolve) => setTimeout(resolve, 20));
    ready();
    expect(await making).not.toBeNull();
    expect(await opening).toBe(true);
    expect(session.current).toMatchObject({ meta: { id: anna.id }, status: 'saved' });
    expect(session.characters).toHaveLength(2);
    expect(session.notes).toEqual([]);
  });

  test('is not open any more from the moment it is left, though it still saves', async () => {
    let engine: Promise<void> | undefined;
    const session = await startSession({ hold: (command) => (command.type === 'edit' ? engine : undefined) });
    await session.importPdfs([pdf(sheetOf('Anna'))]);
    const id = session.characters[0]?.id ?? '';
    expect(session.isOpen(id)).toBe(false);
    await session.open(id);
    expect(session.isOpen(id)).toBe(true);
    let ready = (): void => undefined;
    engine = new Promise((resolve) => (ready = resolve));
    void session.change([{ edit: 'Notes', text: 'one' }]);
    const leaving = session.close();
    expect(session.current?.meta.id).toBe(id);
    expect(session.isOpen(id)).toBe(false);
    ready();
    await leaving;
    await session.open(id);
    expect(session.isOpen(id)).toBe(true);
  });

  test('opens its saved sheet in the engine', async () => {
    const session = await startSession();
    await session.importPdfs([pdf(sheetOf('Anna'))]);
    const anna = session.characters[0];
    if (!anna) throw new Error('Anna was not imported');
    expect(await session.open(anna.id)).toBe(true);
    expect(session.current).toMatchObject({ meta: { id: anna.id, name: 'Anna' }, status: 'saved' });
  });

  test("a sheet the engine can't open shows as failed, with the reason", async () => {
    const session = await startSession();
    await session.importPdfs([pdf(sheetOf('Broken'))]);
    const broken = session.characters[0];
    if (!broken) throw new Error('Broken was not imported');
    await session.open(broken.id);
    expect(session.current?.status).toBe('error');
    expect(session.notes).toMatchObject([
      {
        kind: 'error',
        text: `${t.engineFailed.replace('{reason}', 'MPMB threw')}. ${t.reopenHint}`,
        action: { label: t.reopen },
      },
    ]);
  });

  test('an id that is not saved here opens nothing', async () => {
    const session = await startSession();
    expect(await session.open('gone')).toBe(false);
    expect(session.current).toBeNull();
  });
});

describe('opening a character while the sync service gives no answer', () => {
  const CODE = 'orbit-hazard-melt-ripple';
  const PATIENCE = 40;

  /** A device with Anna and Bram synced, and the service it talks to. */
  async function synced(patience = PATIENCE, hold?: (command: Command) => Promise<void> | undefined) {
    const service = new FakeSync();
    service.addPlayer('Anna', CODE);
    const sent: Command[] = [];
    const session = await startSession({ sync: service, patience, sent, hold });
    await session.importPdfs([pdf(sheetOf('Anna')), pdf(sheetOf('Bram'))]);
    await session.connectSync(CODE, 'Laptop');
    session.sync.stop();
    const idOf = (name: string): string => session.characters.find((c) => c.name === name)?.id ?? '';
    sent.length = 0;
    return { service, session, anna: idOf('Anna'), bram: idOf('Bram'), sent };
  }

  /** Another of the player's devices saves a newer Anna. */
  function savedElsewhere(service: FakeSync, id: string): void {
    const there = service.characters.get(1)?.get(id);
    if (!there) throw new Error('not at the service');
    const data = sheetOf('Anna');
    data.fields.Notes = { value: 'from the iPad' };
    Object.assign(there, {
      version: there.version + 1,
      data: JSON.stringify(data),
      meta: { ...(there.meta as object), updated: '2027-01-01T00:00:00.000Z' },
    });
  }

  const opens = (sent: Command[]) => sent.flatMap((c) => (c.type === 'open' ? [c.character] : []));

  test('says at once which one is opening, and opens the copy on this device after a moment', async () => {
    const { service, session, anna } = await synced();
    service.silent = true;
    const opening = session.open(anna);
    expect(session.opening).toBe(anna);
    expect(session.current).toBeNull();
    expect(await opening).toBe(true);
    expect(session.opening).toBeNull();
    expect(session.current).toMatchObject({ meta: { id: anna }, status: 'saved' });
    // Whether another device has a newer one isn't known: the bar mustn't say "Synced".
    if (session.current) expect(session.syncMark(session.current)).toBe('offline');
    service.answerHanging();
    await vi.waitFor(() => expect(session.current && session.syncMark(session.current)).toBe('synced'));
    await session.close();
  });

  test('a newer copy that comes in later replaces the open sheet, and says from where', async () => {
    const { service, session, anna, sent } = await synced();
    savedElsewhere(service, anna);
    service.silent = true;
    await session.open(anna);
    expect(opens(sent)).toHaveLength(1);
    service.answerHanging();
    await vi.waitFor(() => expect(opens(sent)).toHaveLength(2));
    await vi.waitFor(() => expect(session.current?.status).toBe('saved'));
    expect(opens(sent)[1]?.fields.Notes?.value).toBe('from the iPad');
    expect(session.notes.map((n) => n.text)).toEqual([
      t.syncNewerHere.replace('{name}', 'Anna').replace('{device}', 'Laptop'),
    ]);
    await session.close();
  });

  test('changed here meanwhile: the player is asked, and the synced copy replaces the open sheet if they want', async () => {
    const { service, session, anna, sent } = await synced();
    savedElsewhere(service, anna);
    service.silent = true;
    await session.open(anna);
    await session.change([{ edit: 'Notes', text: 'typed here' }]);
    expect(session.current?.status).toBe('saved');
    service.answerHanging();
    await answer(session, 'there');
    await vi.waitFor(() => expect(opens(sent)).toHaveLength(2));
    await vi.waitFor(() => expect(session.current?.status).toBe('saved'));
    expect(opens(sent)[1]?.fields.Notes?.value).toBe('from the iPad');
    // The one typed here is a restore point.
    const points = await session.points();
    expect(points.some((p) => p.reason === 'sync' && p.data.fields.Notes?.value === 'typed here')).toBe(true);
    await session.close();
  });

  test('back to the list while it opens: it stays closed, and nothing is held', async () => {
    const { service, session, anna } = await synced(400);
    service.silent = true;
    const opening = session.open(anna);
    await vi.waitFor(() => expect(service.hangingCount).toBeGreaterThan(0));
    await session.close();
    expect(session.opening).toBeNull();
    await opening;
    expect(session.current).toBeNull();
    service.answerHanging();
    await vi.waitFor(() => expect(service.log).toContain(`DELETE /characters/${anna}/lease`));
    expect(service.characters.get(1)?.get(anna)?.lease).toBeNull();
  });

  test('a tap on another character while the first one waits opens only the second', async () => {
    const { service, session, anna, bram, sent } = await synced(400);
    service.silent = true;
    const first = session.open(anna);
    await vi.waitFor(() => expect(service.hangingCount).toBeGreaterThan(0));
    const second = session.open(bram);
    expect(session.opening).toBe(bram);
    await Promise.all([first, second]);
    expect(session.current?.meta.id).toBe(bram);
    expect(opens(sent).map((c) => c?.fields['PC Name']?.value)).toEqual(['Bram']);
    service.loseHanging();
    await session.close();
  });

  test('open on another device, learnt while the engine still opens the sheet: read only all the same', async () => {
    let engine: Promise<void> | undefined;
    const { service, session, anna } = await synced(PATIENCE, (c) => (c.type === 'open' ? engine : undefined));
    const there = service.characters.get(1)?.get(anna);
    const ipad = service.handle('POST', 'https://sync.test/login', {}, { code: CODE, device: 'iPad' });
    if (there) there.lease = { device: (ipad.body as { device: number }).device, since: service.now, until: Infinity };
    service.silent = true;
    let ready = (): void => undefined;
    engine = new Promise((resolve) => (ready = resolve));
    const opening = session.open(anna);
    await vi.waitFor(() => expect(session.current?.status).toBe('opening'));
    service.answerHanging();
    await vi.waitFor(() => expect(session.current?.status).toBe('readonly'));
    ready();
    await opening;
    expect(session.current?.status).toBe('readonly');
    await session.close();
  });

  /** The iPad takes Anna over: the service gives it the lease. */
  function takenOnIpad(service: FakeSync, id: string): void {
    const there = service.characters.get(1)?.get(id);
    const ipad = service.handle('POST', 'https://sync.test/login', {}, { code: CODE, device: 'iPad' });
    if (there) there.lease = { device: (ipad.body as { device: number }).device, since: service.now, until: Infinity };
  }

  test('taken over on another device during a save: read only stays, and nothing more is saved here', async () => {
    let engine: Promise<void> | undefined;
    const { service, session, anna, sent } = await synced(PATIENCE, (c) => (c.type === 'save' ? engine : undefined));
    await session.open(anna);
    // A change of before, still waiting to go out: its refusal is how this device learns of the take-over.
    await session.change([{ edit: 'Notes', text: 'before' }]);
    let ready = (): void => undefined;
    engine = new Promise((resolve) => (ready = resolve));
    const saving = session.change([{ edit: 'Notes', text: 'during' }]);
    await vi.waitFor(() => expect(session.current?.status).toBe('saving'));
    takenOnIpad(service, anna);
    await session.sync.round(false);
    expect(session.current?.status).toBe('readonly');
    ready();
    await saving;
    expect(session.current?.status).toBe('readonly');
    sent.length = 0;
    await session.change([{ edit: 'Notes', text: 'after' }]);
    expect(sent).toEqual([]);
    await session.close();
    // Looked at again before the write: the other device's copy is the one that counts now.
    const store = await CharacterStore.open();
    expect((await store.get(anna))?.data.fields.Notes?.value).toBe('before');
  });

  test('taken over while MPMB works on a change: read only stays', async () => {
    let engine: Promise<void> | undefined;
    const { service, session, anna, sent } = await synced(PATIENCE, (c) => (c.type === 'edit' ? engine : undefined));
    await session.open(anna);
    await session.change([{ edit: 'Notes', text: 'before' }]);
    let ready = (): void => undefined;
    engine = new Promise((resolve) => (ready = resolve));
    const changing = session.change([{ edit: 'Notes', text: 'during' }]);
    await vi.waitFor(() => expect(session.current?.status).toBe('working'));
    takenOnIpad(service, anna);
    await session.sync.round(false);
    sent.length = 0;
    ready();
    await changing;
    expect(session.current?.status).toBe('readonly');
    expect(sent).toEqual([]);
    await session.close();
  });

  test('back to the sheet from before an update: a tap while it waits for the service changes nothing', async () => {
    const { service, session, anna, sent } = await synced(400);
    const store = await CharacterStore.open();
    const now = await store.get(anna);
    if (!now) throw new Error('no Anna');
    const copy = (notes: string): StoredCharacter => {
      const data = structuredClone(now.data);
      data.fields.Notes = { value: notes };
      return { meta: { ...now.meta }, data };
    };
    const updated = copy('after the update');
    updated.meta.sheetUpdate = { from: '24.1', to: SHEET_ID.version, date: '2026-12-01', seen: false, changes: 1 };
    await store.putUpdated(updated, { ...copy('before the update'), summary: '', changes: [] });
    await session.open(anna);

    service.silent = true;
    const undoing = session.undoUpdate();
    await vi.waitFor(() => expect(session.opening).toBe(anna));
    expect(session.current?.status).toBe('opening');
    // Until the sheet is open, the way back is still there.
    expect(await store.previous(anna)).toBeDefined();
    await session.change([{ edit: 'Notes', text: 'a tap' }]);
    await undoing;
    expect((await store.get(anna))?.data.fields.Notes?.value).toBe('before the update');
    expect(opens(sent).at(-1)?.fields.Notes?.value).toBe('before the update');
    expect(session.current).toMatchObject({ status: 'saved', meta: { sheetUpdate: { undone: true } } });
    expect(session.notes.filter((n) => n.kind === 'error')).toEqual([]);
    expect(await store.previous(anna)).toBeUndefined();
    await session.close();
  });

  test('rolling back: a tap while it waits for the service changes nothing and says nothing', async () => {
    const { service, session, anna } = await synced(400);
    await session.open(anna);
    await session.change([{ edit: 'Notes', text: 'later' }]);
    const [opened] = await session.points();
    if (!opened) throw new Error('no point on opening');
    service.silent = true;
    const rolling = session.rollBack(opened, 'Today, 19:42');
    await answer(session, 'rollback');
    await vi.waitFor(() => expect(session.opening).toBe(anna));
    await session.change([{ edit: 'Notes', text: 'a tap' }]);
    await rolling;
    expect(session.notes.map((n) => n.kind)).toEqual(['ok']);
    expect(session.current?.fields.Notes?.value).toBeUndefined();
    await session.close();
  });

  test('open on another device, learnt late: read only, saying since when it is open there', async () => {
    const { service, session, anna } = await synced();
    const there = service.characters.get(1)?.get(anna);
    const ipad = service.handle('POST', 'https://sync.test/login', {}, { code: CODE, device: 'iPad' });
    if (there) there.lease = { device: (ipad.body as { device: number }).device, since: service.now, until: Infinity };
    service.silent = true;
    await session.open(anna);
    expect(session.current?.status).toBe('saved');
    service.answerHanging();
    await vi.waitFor(() => expect(session.current?.status).toBe('readonly'));
    expect(session.notes.at(-1)?.text).toMatch(/^Open on iPad since .*: read only here\.$/);
    await session.close();
  });

  test('deleted in the list while it waits: it does not come back', async () => {
    const { service, session, anna } = await synced(400);
    service.silent = true;
    const opening = session.open(anna);
    await vi.waitFor(() => expect(service.hangingCount).toBeGreaterThan(0));
    const meta = session.characters.find((c) => c.id === anna);
    if (!meta) throw new Error('no Anna');
    const removing = session.remove(meta);
    await answer(session, 'delete');
    await removing;
    expect(await opening).toBe(false);
    expect(session.current).toBeNull();
    service.loseHanging();
  });

  test('a question about the two copies is not cut off by the wait', async () => {
    const { service, session, anna, sent } = await synced();
    const stored = session.characters.find((c) => c.id === anna);
    savedElsewhere(service, anna);
    service.offline = true;
    await session.open(anna);
    await session.change([{ edit: 'Notes', text: 'typed here' }]);
    await session.close();
    expect(stored).toBeDefined();
    service.offline = false;
    sent.length = 0;
    const opening = session.open(anna);
    await vi.waitFor(() => expect(session.popUps.entries).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, PATIENCE * 3));
    expect(session.current).toBeNull();
    await answer(session, 'there');
    await opening;
    expect(opens(sent)).toHaveLength(1);
    expect(opens(sent)[0]?.fields.Notes?.value).toBe('from the iPad');
    await session.close();
  });

  test('the synced copy they picked takes a while to come: it still replaces this one, without asking again', async () => {
    let engine: Promise<void> | undefined;
    const { service, session, anna, sent } = await synced(PATIENCE, (c) => (c.type === 'open' ? engine : undefined));
    savedElsewhere(service, anna);
    service.offline = true;
    await session.open(anna);
    await session.change([{ edit: 'Notes', text: 'typed here' }]);
    await session.close();
    service.offline = false;
    sent.length = 0;
    // The list comes at once, the copy itself only while the engine opens the one from this device.
    service.silent = (request) => request === `GET /characters/${anna}`;
    let ready = (): void => undefined;
    engine = new Promise((resolve) => (ready = resolve));
    const opening = session.open(anna);
    await answer(session, 'there');
    await vi.waitFor(() => expect(session.current?.status).toBe('opening'));
    service.answerHanging();
    await new Promise((resolve) => setTimeout(resolve, PATIENCE));
    engine = undefined;
    ready();
    await opening;
    await vi.waitFor(() => expect(opens(sent).at(-1)?.fields.Notes?.value).toBe('from the iPad'));
    await vi.waitFor(() => expect(session.current?.status).toBe('saved'));
    await session.sync.round(true);
    expect(session.popUps.entries).toHaveLength(0);
    await session.close();
  });

  test('a question answered late still gets its moment for the copy the player took', async () => {
    const { service, session, anna, sent } = await synced(300);
    savedElsewhere(service, anna);
    service.offline = true;
    await session.open(anna);
    await session.change([{ edit: 'Notes', text: 'typed here' }]);
    await session.close();
    service.offline = false;
    sent.length = 0;
    service.silent = (request) => request === `GET /characters/${anna}`;
    const opening = session.open(anna);
    await vi.waitFor(() => expect(session.popUps.entries).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 400));
    await answer(session, 'there');
    await new Promise((resolve) => setTimeout(resolve, 150));
    service.answerHanging();
    await opening;
    expect(opens(sent).map((c) => c?.fields.Notes?.value)).toEqual(['from the iPad']);
    await session.close();
  });
});

describe('changes on the open character', () => {
  test('quick taps in line save once, after the last of them', async () => {
    const sent: Command[] = [];
    const session = await startSession({ sent });
    await openNew(session);
    sent.length = 0;
    void session.change([{ edit: 'Notes', text: 'one' }]);
    void session.change([{ edit: 'Notes', text: 'two' }]);
    await session.change([{ edit: 'Notes', text: 'three' }]);
    expect(sent.filter((c) => c.type === 'edit')).toHaveLength(3);
    expect(sent.filter((c) => c.type === 'save')).toHaveLength(1);
    expect(session.current?.status).toBe('saved');
    // What was saved is the last state.
    const id = session.current?.meta.id ?? '';
    await session.close();
    await session.open(id);
    expect(sent.at(-1)).toMatchObject({ type: 'open', character: { fields: { Notes: { value: 'three' } } } });
  });

  test('steps worked out from the fields: only once the change before them is made, without what still waits', async () => {
    let engine: Promise<void> | undefined;
    const session = await startSession({ hold: (command) => (command.type === 'edit' ? engine : undefined) });
    await openNew(session);
    let ready = (): void => undefined;
    engine = new Promise((resolve) => (ready = resolve));
    const seen: unknown[] = [];
    const add = (more: string) =>
      session.change((fields) => {
        seen.push(fields['Notes']?.value);
        return [{ edit: 'Notes', text: `${String(fields['Notes']?.value)}${more}` }];
      });
    void session.change([{ edit: 'Notes', text: 'one' }]);
    void add(' two');
    const all = add(' three');
    void session.change([{ edit: 'Notes', text: 'last' }]);
    expect(seen).toEqual([]);
    engine = undefined;
    ready();
    await all;
    expect(seen).toEqual(['one', 'one two']);
    await session.close();
    expect(session.notes).toEqual([]);
  });

  test('a change shows as not saved from the tap on, not only once the work before it is over', async () => {
    const session = await startSession();
    await openNew(session);
    const changing = session.change([{ edit: 'Notes', text: 'one' }]);
    // A reload right now would lose the change: the bar must not say "Saved".
    expect(session.current?.status).toBe('working');
    await changing;
    expect(session.current?.status).toBe('saved');
  });

  test('"Saved" waits for a change that came while the one before it was saving', async () => {
    const sent: Command[] = [];
    let slow: Promise<void> | undefined;
    const session = await startSession({ sent, hold: (command) => (command.type === 'addOns' ? slow : undefined) });
    await openNew(session);
    let letGo = (): void => undefined;
    slow = new Promise((resolve) => (letGo = resolve));
    const first = session.change([{ edit: 'Notes', text: 'one' }]);
    await vi.waitFor(() => expect(session.current?.status).toBe('saving'));
    const second = session.change([{ edit: 'Notes', text: 'two' }]);
    slow = undefined;
    // The status each time the first save's list of characters is read (the save is written by then), and
    // whether the second change had reached the engine.
    const seen: { status: string | undefined; sentTwo: boolean }[] = [];
    const list = CharacterStore.prototype.list;
    const spy = vi.spyOn(CharacterStore.prototype, 'list').mockImplementation(function (this: CharacterStore) {
      seen.push({
        status: session.current?.status,
        sentTwo: sent.some((c) => c.type === 'edit' && c.text === 'two'),
      });
      return list.call(this);
    });
    try {
      letGo();
      await Promise.all([first, second]);
    } finally {
      spy.mockRestore();
    }
    expect(seen).toEqual([
      { status: 'working', sentTwo: false },
      { status: 'saved', sentTwo: true },
    ]);
  });

  test('"Saved" waits for a menu entry tapped while a change was saving', async () => {
    const held = new Map<string, Promise<void>>();
    const session = await startSession({ hold: (command) => held.get(command.type) });
    await openNew(session);
    let finishSave = (): void => undefined;
    let finishUnits = (): void => undefined;
    held.set('addOns', new Promise((resolve) => (finishSave = resolve)));
    held.set('units', new Promise((resolve) => (finishUnits = resolve)));
    const change = session.change([{ edit: 'Notes', text: 'one' }]);
    await vi.waitFor(() => expect(session.current?.status).toBe('saving'));
    const units = session.setUnits('metric');
    held.delete('addOns');
    finishSave();
    await change;
    expect(session.current?.status).toBe('working');
    finishUnits();
    await units;
    expect(session.current?.status).toBe('saved');
  });

  test('a change meant for another character than the open one is dropped, not made on this one', async () => {
    const sent: Command[] = [];
    const session = await startSession({ sent });
    const anna = await openNew(session);
    expect((await session.changeOn(anna, [{ edit: 'Notes', text: 'hers' }]))?.Notes?.value).toBe('hers');
    await openNew(session, 'Bram');
    sent.length = 0;
    expect(await session.changeOn(anna, [{ edit: 'Notes', text: 'late' }])).toBeNull();
    expect(sent).toEqual([]);
  });

  test('a second tap on a menu button before its menu is answered does nothing', async () => {
    const sent: Command[] = [];
    let answerMenu = (): void => undefined;
    const hold = (command: Command): Promise<void> | undefined =>
      command.type === 'click' ? new Promise<void>((resolve) => (answerMenu = resolve)) : undefined;
    const session = await startSession({ sent, hold });
    await openNew(session);
    sent.length = 0;
    const clicks = (): number => sent.filter((c) => c.type === 'click').length;

    const taps = [
      session.change([{ click: 'Adventuring Gear Button 1', menuTitle: 'Rope' }]),
      session.change([{ click: 'Adventuring Gear Button 1', menuTitle: 'Rope' }]),
      // Another menu button too: one menu at a time.
      session.change([{ click: 'Adventuring Gear Button 2', menuTitle: 'Torch' }]),
    ];
    await vi.waitFor(() => expect(clicks()).toBe(1));
    answerMenu();
    await Promise.all(taps);
    expect(clicks()).toBe(1);

    // Once the menu is answered, the button works again.
    const again = session.change([{ click: 'Adventuring Gear Button 1', menuTitle: 'Rope' }]);
    await vi.waitFor(() => expect(clicks()).toBe(2));
    answerMenu();
    await again;
  });

  test('quick taps on a button without a menu all count', async () => {
    const sent: Command[] = [];
    const session = await startSession({ sent });
    await openNew(session);
    sent.length = 0;
    void session.change([{ click: 'Dot 1' }]);
    await session.change([{ click: 'Dot 1' }]);
    expect(sent.filter((c) => c.type === 'click')).toHaveLength(2);
  });

  test('an entry picked so that a field shows is picked once, also when two changes ask for it', async () => {
    const sent: Command[] = [];
    const box = (flags: number): FieldView => ({
      type: 'Tx',
      value: '',
      flags: 0,
      widgets: [{ page: 0, rect: [0, 0, 1, 1], flags }],
      style: {},
    });
    // The entry shows the box; picked again, MPMB's menu would hide it.
    const replies = () => (command: Command) =>
      command.type === 'pick' ? { result: true, changed: { Box: box(0) } } : undefined;
    const session = await startSession({ sent, replies });
    await openNew(session);
    const showBox = { click: 'Menu button', answer: 'box', toShow: 'Box' };
    void session.change([{ edit: 'Notes', text: 'one' }, showBox]);
    await session.change([{ edit: 'Notes', text: 'two' }, showBox]);
    expect(sent.filter((c) => c.type === 'edit').map((c) => c.text)).toEqual(['one', 'two']);
    expect(sent.filter((c) => c.type === 'pick')).toEqual([{ type: 'pick', field: 'Menu button', answer: 'box' }]);
    expect(session.current?.status).toBe('saved');
  });

  test('a new maximum takes the "current maximum" box along (level up)', async () => {
    const sent: Command[] = [];
    const session = await startSession({ sent });
    await openNew(session);
    // The box repeats the maximum, as players type it in Acrobat; the stand-in's edit of "HP Max" plays
    // MPMB raising the maximum after a level up.
    await session.change([
      { edit: 'HP Max', text: '76' },
      { edit: 'HP Max Current', text: '76' },
    ]);
    sent.length = 0;
    await session.change([{ edit: 'HP Max', text: '85' }]);
    expect(sent.filter((c) => c.type === 'edit')).toEqual([
      expect.objectContaining({ field: 'HP Max', text: '85' }),
      expect.objectContaining({ field: 'HP Max Current', text: '85' }),
    ]);
    expect(session.current?.fields['HP Max Current']?.value).toBe('85');
    expect(sent.filter((c) => c.type === 'save')).toHaveLength(1);
  });

  test('a failed change offers to reopen the character, which loads what was saved', async () => {
    const session = await startSession();
    await openNew(session);
    await session.change([{ edit: 'Notes', text: 'kept' }]);
    await session.change([{ edit: 'Notes', text: 'boom' }]);
    expect(session.current?.status).toBe('error');
    const note = session.notes.find((n) => n.kind === 'error');
    expect(note?.action?.label).toBe(t.reopen);
    note?.action?.run();
    await vi.waitFor(() => expect(session.current?.status).toBe('saved'));
    expect(session.notes).toEqual([]);
  });

  test('ult charges count as a change: the date moves on', async () => {
    const session = await startSession();
    await openNew(session);
    const before = session.current?.meta.updated ?? '';
    await new Promise((resolve) => setTimeout(resolve, 5));
    await session.setRuleValue('ult', { name: 'Ult', charges: 2, max: 5, kind: 'none', text: '' });
    expect((session.current?.meta.updated ?? '') > before).toBe(true);
    expect(session.characters[0]?.updated).toBe(session.current?.meta.updated);
  });
});

describe('a campaign picked while a save runs', () => {
  /** Runs `meanwhile` as the next save of the whole character is on its way into the storage. */
  function duringNextSave(meanwhile: () => Promise<void>): Promise<void> {
    return new Promise((resolve, reject) => {
      const put = CharacterStore.prototype.put;
      vi.spyOn(CharacterStore.prototype, 'put').mockImplementationOnce(async function (this: CharacterStore, ...all) {
        const saving = put.apply(this, all);
        const doing = meanwhile();
        doing.then(resolve, reject);
        // The save's answer comes last, as on a slow device.
        await Promise.all([saving, doing]);
      });
    });
  }
  afterEach(() => vi.restoreAllMocks());

  test('stays picked, also after the next save', async () => {
    const session = await startSession();
    await openNew(session);
    await session.setCampaign(1);
    const picking = duringNextSave(() => session.setCampaign(2));
    await session.change([{ edit: 'Notes', text: 'one' }]);
    await picking;
    expect(session.current?.meta.campaign).toBe(2);
    await session.change([{ edit: 'Notes', text: 'two' }]);
    expect(session.current?.meta.campaign).toBe(2);
    expect(session.characters[0]?.campaign).toBe(2);
  });

  test('keeps its place in time: the character counts as changed when it was picked', async () => {
    const session = await startSession();
    await openNew(session);
    const picking = duringNextSave(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      await session.setCampaign(2);
    });
    await session.change([{ edit: 'Notes', text: 'one' }]);
    await picking;
    expect(session.characters[0]).toMatchObject({ campaign: 2, updated: session.current?.meta.updated });
  });
});

describe('the same character in two tabs', () => {
  async function twoTabs(): Promise<{ first: Session; second: Session; firstSent: Command[] }> {
    const browser = new IDBFactory();
    const locks = new StandInLocks();
    const firstSent: Command[] = [];
    const first = await startSession({ browser, locks, sent: firstSent });
    const second = await startSession({ browser, locks });
    return { first, second, firstSent };
  }

  test('the second tab shows it as open elsewhere and changes nothing', async () => {
    const { first, second } = await twoTabs();
    const id = await openNew(first);
    await second.open(id);
    expect(second.current?.status).toBe('elsewhere');
    expect(second.notes).toMatchObject([{ kind: 'info', text: t.openElsewhere, action: { label: t.takeOver } }]);
    await second.change([{ edit: 'Notes', text: 'ignored' }]);
    expect(second.current?.status).toBe('elsewhere');
  });

  test('taking over: the first tab is told and stops saving', async () => {
    const { first, second, firstSent } = await twoTabs();
    const id = await openNew(first);
    await second.open(id);
    second.notes[0]?.action?.run();
    await vi.waitFor(() => expect(second.current?.status).toBe('saved'));
    await vi.waitFor(() => expect(first.current?.status).toBe('elsewhere'));
    expect(first.notes).toMatchObject([{ kind: 'info', text: t.takenElsewhere }]);
    firstSent.length = 0;
    await first.change([{ edit: 'Notes', text: 'lost' }]);
    expect(firstSent.filter((c) => c.type === 'save')).toEqual([]);
  });

  test('taken over while the first tab was saving: the first tab does not write over what the second read', async () => {
    const browser = new IDBFactory();
    const locks = new StandInLocks();
    // The first tab's engine is slow to report its add-on scripts, the last step before a save writes.
    let slow: Promise<void> | undefined;
    const first = await startSession({
      browser,
      locks,
      hold: (command) => (command.type === 'addOns' ? slow : undefined),
    });
    const secondSent: Command[] = [];
    const second = await startSession({ browser, locks, sent: secondSent });
    const id = await openNew(first);
    await second.open(id);
    let letGo = (): void => undefined;
    slow = new Promise((resolve) => (letGo = resolve));
    const changing = first.change([{ edit: 'Notes', text: 'late' }]);
    await vi.waitFor(() => expect(first.current?.status).toBe('saving'));
    await second.takeOver();
    letGo();
    await changing;
    expect(first.current?.status).toBe('elsewhere');
    // What the second tab opened is still what is saved.
    const opened = secondSent.findLast((c) => c.type === 'open');
    await second.close();
    await second.open(id);
    expect(secondSent.at(-1)).toMatchObject({
      type: 'open',
      character: opened?.type === 'open' ? opened.character : {},
    });
    expect(secondSent.at(-1)).not.toMatchObject({ character: { fields: { Notes: { value: 'late' } } } });
  });

  test('reopening after a failure keeps the character for this tab', async () => {
    const { first, second } = await twoTabs();
    const id = await openNew(first);
    await first.change([{ edit: 'Notes', text: 'boom' }]);
    await first.reopen();
    expect(first.current?.status).toBe('saved');
    await second.open(id);
    expect(second.current?.status).toBe('elsewhere');
  });

  test('deleting it in the list of another tab is refused while it is open', async () => {
    const { first, second } = await twoTabs();
    const id = await openNew(first);
    const meta = first.characters.find((c) => c.id === id);
    if (!meta) throw new Error('not listed');
    const removing = second.remove(meta);
    await answer(second, 'delete');
    await removing;
    expect(second.notes).toMatchObject([{ kind: 'error', text: t.deleteOpenElsewhere.replace('{name}', 'Anna') }]);
    // Still saved: the first tab opens it again.
    await first.close();
    expect(await first.open(id)).toBe(true);
  });
});

describe('backups and the reminder', () => {
  test('a backup notes its date without moving the character in the list', async () => {
    const session = await startSession();
    await session.importPdfs([pdf(sheetOf('Anna'))]);
    const before = session.characters[0];
    // The download link: Node has no page to click it on.
    vi.stubGlobal('document', { createElement: () => ({ click: () => undefined }) });
    await session.backUp();
    const after = session.characters[0];
    expect(after?.lastBackup).toBeDefined();
    expect(after?.updated).toBe(before?.updated);
  });

  test('restored characters count as backed up on the date of their file', async () => {
    const session = await startSession();
    const data = sheetOf('Anna');
    const anna = { meta: describeCharacter(data, NO_ADD_ONS, null, new Date('2026-10-30T10:00:00Z')), data };
    const backup = makeBackup([anna], SHEET_ID, new Date('2026-11-01T10:00:00Z'));
    const restoring = session.restore(new File([JSON.stringify(backup)], 'backup.json'));
    await answer(session, 'restore');
    await restoring;
    expect(session.characters[0]?.lastBackup).toBe('2026-11-01T10:00:00.000Z');
  });
});

describe('the spot of the face in the portrait', () => {
  const PORTRAIT = { src: 'data:image/jpeg;base64,AAAA', thumb: 'data:image/jpeg;base64,BBBB' };
  const FACE = { x: 0.4, y: 0.6 };
  const ULT = { ult: { ...DEFAULT_ULT, name: 'Storm', charges: 3 } };

  /** A session with one character, Anna, who has a portrait, a picked spot and other homebrew. */
  async function withFace(): Promise<{ session: Awaited<ReturnType<typeof startSession>>; id: string }> {
    const session = await startSession();
    const data = { ...sheetOf('Anna'), images: { portrait: PORTRAIT } };
    const meta = describeCharacter(data, NO_ADD_ONS, null);
    const anna = { meta: { ...meta, homebrew: { ...ULT, face: FACE } }, data };
    const restoring = session.restore(new File([JSON.stringify(makeBackup([anna], SHEET_ID))], 'backup.json'));
    await answer(session, 'restore');
    await restoring;
    expect(session.characters[0]?.homebrew).toEqual({ ...ULT, face: FACE });
    return { session, id: meta.id };
  }

  test('goes with the portrait: another one, or none, starts at the usual spot', async () => {
    const { session, id } = await withFace();
    await session.open(id);
    await session.setImage('symbol', null);
    expect(session.current?.meta.homebrew).toEqual({ ...ULT, face: FACE });
    await session.setImage('portrait', null);
    expect(session.current?.meta.homebrew).toEqual(ULT);
    expect(session.characters[0]?.homebrew).toEqual(ULT);
  });

  test('goes when an imported PDF replaces the character with another portrait', async () => {
    const { session } = await withFace();
    const importing = session.importPdfs([pdf(sheetOf('Anna', 'Wizard 4'))]);
    await answer(session, 'replace');
    await importing;
    expect(session.characters).toHaveLength(1);
    expect(session.characters[0]?.homebrew).toEqual(ULT);
  });

  test('is not saved over a character another device has taken over', async () => {
    const { session, id } = await withFace();
    await session.open(id);
    if (session.current) session.current.status = 'readonly';
    await session.setFace({ x: 0.1, y: 0.1 });
    expect(session.characters[0]?.homebrew).toEqual({ ...ULT, face: FACE });
  });
});

describe('restore points', () => {
  // Points are keyed by the time they were taken, and a change is told apart by its date: a minute between
  // the steps, as between a player's, so a fast test machine doesn't make two steps the same millisecond.
  let clock = Date.parse('2026-11-08T19:00:00Z');
  const later = (): void => {
    clock += 60_000;
    vi.setSystemTime(clock);
  };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    later();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** The Notes field of the sheet a command opened in the engine. */
  const notesOpened = (sent: Command[]): unknown => {
    const last = sent.filter((c) => c.type === 'open').at(-1);
    return last?.type === 'open' ? last.character?.fields['Notes']?.value : undefined;
  };

  test('opening keeps one; opening again without a change keeps no second one', async () => {
    const session = await startSession();
    const id = await openNew(session);
    expect((await session.points()).map((p) => p.reason)).toEqual(['opened']);
    await session.close();
    await session.open(id);
    expect(await session.points()).toHaveLength(1);
  });

  test('before the Build screen, one of the sheet as saved after the changes before it', async () => {
    const session = await startSession();
    await openNew(session);
    later();
    void session.change([{ edit: 'Notes', text: 'before building' }]);
    await session.takePoint('build');
    const [newest] = await session.points();
    expect(newest?.reason).toBe('build');
    expect(newest?.data.fields['Notes']).toEqual({ value: 'before building' });
  });

  test('"Start over" keeps the sheet before it, once the player said Yes', async () => {
    const session = await startSession({ reset: 'yes' });
    await openNew(session);
    later();
    void session.change([{ edit: 'Notes', text: 'before starting over' }]);
    later();
    await session.runMenu(['Reset']);
    const points = await session.points();
    expect(points.map((p) => p.reason)).toEqual(['reset', 'opened']);
    expect(points[0]?.data.fields['Notes']).toEqual({ value: 'before starting over' });
    expect(session.current?.fields['PC Name']?.value).toBe('');
  });

  test('"No" to "Start over" keeps no point', async () => {
    const session = await startSession({ reset: 'no' });
    await openNew(session);
    later();
    await session.change([{ edit: 'Notes', text: 'kept' }]);
    later();
    await session.runMenu(['Reset']);
    expect((await session.points()).map((p) => p.reason)).toEqual(['opened']);
    expect(session.current?.status).toBe('saved');
  });

  test("the arrow on one of MPMB's windows opens the menu again, on a sheet that takes changes", async () => {
    const session = await startSession({ reset: 'no' });
    await openNew(session);
    const seen: (string | undefined)[] = [];
    const back = { label: 'Back to Sheet menu', go: () => void seen.push(session.current?.status) };
    await session.runMenu(['Reset'], undefined, back);
    expect(seen).toEqual([]);

    vi.spyOn(session.client, 'bookmark').mockImplementation(async () => {
      const asked = session.popUps.alert({ title: '', message: 'Sure?', icon: 2, buttons: ALERT_BUTTONS.yesNo });
      const open = session.popUps.entries.at(-1);
      if (open?.kind !== 'alert') throw new Error('nothing asked');
      open.back?.go();
      session.popUps.answerAlert(open.id, { answer: ALERT_ANSWER.no });
      await asked;
      return { result: null, summary: { errors: 0, missing: {} } };
    });
    await session.runMenu(['Reset'], undefined, back);
    expect(seen).toEqual(['saved']);
    expect((await session.points()).map((p) => p.reason)).toEqual(['opened']);
  });

  test('rolling back asks, opens the sheet of the point, and keeps the sheet before it as a point', async () => {
    const sent: Command[] = [];
    const session = await startSession({ sent });
    const id = await openNew(session);
    later();
    await session.change([{ edit: 'Notes', text: 'later' }]);
    later();
    const [opened] = await session.points();
    if (!opened) throw new Error('no point on opening');
    const rolling = session.rollBack(opened, 'Today, 19:42');
    const asked = await answer(session, 'rollback');
    await rolling;
    expect(asked.choice.title).toBe(t.rollbackAsk.replace('{when}', 'Today, 19:42'));
    expect(session.current).toMatchObject({ meta: { id }, status: 'saved' });
    expect(notesOpened(sent)).toBeUndefined();
    // The way back, and no "opened" point of the sheet just rolled back to.
    const points = await session.points();
    expect(points.map((p) => [p.reason, p.data.fields['Notes']])).toEqual([['rollback', { value: 'later' }]]);
    expect(session.notes).toMatchObject([{ kind: 'ok', text: t.rolledBack.replace('{when}', 'Today, 19:42') }]);
  });

  test('"Cancel" rolls nothing back', async () => {
    const session = await startSession();
    await openNew(session);
    await session.change([{ edit: 'Notes', text: 'later' }]);
    const [opened] = await session.points();
    if (!opened) throw new Error('no point on opening');
    const rolling = session.rollBack(opened, 'Today, 19:42');
    await answer(session, 'cancel');
    await rolling;
    expect((await session.points()).map((p) => p.reason)).toEqual(['opened']);
  });

  test('restoring a backup over a character keeps the character as it was first', async () => {
    const session = await startSession();
    const id = await openNew(session);
    later();
    await session.change([{ edit: 'Notes', text: 'mine' }]);
    await session.close();
    later();
    const data = sheetOf('Anna');
    const older = { meta: describeCharacter(data, NO_ADD_ONS, { id, created: '2026-10-01T00:00:00Z' }), data };
    const restoring = session.restore(new File([JSON.stringify(makeBackup([older], SHEET_ID))], 'backup.json'));
    await answer(session, 'restore');
    await restoring;
    later();
    await session.open(id);
    const points = await session.points();
    expect(points.map((p) => p.reason)).toEqual(['opened', 'restore', 'opened']);
    expect(points[1]?.data.fields['Notes']).toEqual({ value: 'mine' });
  });
});

describe('before a reload for a new version', () => {
  test('waits for the change under way and its save', async () => {
    let engine: Promise<void> | undefined;
    const session = await startSession({ hold: (command) => (command.type === 'edit' ? engine : undefined) });
    await openNew(session);
    let ready = (): void => undefined;
    engine = new Promise((resolve) => (ready = resolve));
    void session.change([{ edit: 'Notes', text: 'typed last' }]);
    let through = false;
    const stored = session.stored().then((ok) => {
      through = true;
      return ok;
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(through).toBe(false);
    ready();
    expect(await stored).toBe(true);
    const saved = await (await CharacterStore.open()).get(session.current?.meta.id ?? '');
    expect(saved?.data.fields['Notes']).toEqual({ value: 'typed last' });
  });

  test('says when the last change could not be saved', async () => {
    const session = await startSession();
    await openNew(session);
    vi.spyOn(CharacterStore.prototype, 'put').mockRejectedValueOnce(new Error('disk full'));
    await session.change([{ edit: 'Notes', text: 'lost' }]);
    expect(await session.stored()).toBe(false);
    // Left, there is nothing here any more that a reload could lose.
    await session.close();
    expect(await session.stored()).toBe(true);
  });
});
