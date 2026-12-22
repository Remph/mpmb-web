/* eslint-disable ts-patterns/no-magic-numbers -- counts are the test data */
// A character saved on the sheet before this one: how it moves onto the current sheet, what is kept of the copy from
// before, and the player's ways on from there (keep it, go back, update again, "Not now"). And restore points where
// something is in the way. Restore points in play are in session.test.ts. On a stand-in engine
// (test/stand-in-session.ts); what the move does to a sheet is tested with the real one (kept-version.test.ts,
// carry-over.test.ts).
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ui } from '../texts/both.ts';
import type { CharacterData } from '../engine/sheet-data.ts';
import { SHEET_ID } from '../engine/sheet-id.ts';
import { fill } from '../i18n.ts';
import type { Session } from '../session.svelte.ts';
import { keptVersions } from '../sheet-versions.ts';
import { CharacterStore, describeCharacter } from '../store/characters.ts';
import type { StoredCharacter } from '../store/characters.ts';
import type { Command } from '../worker/protocol.ts';
import { StandInLocks } from '../../test/stand-in-locks.ts';
import { NO_ADD_ONS, answer, openNew, sheetOf, startSession } from '../../test/stand-in-session.ts';
import type { Reply } from '../../test/stand-in-session.ts';

const t = ui.en;
/** The newest sheet version before the current one that the app keeps. */
const OLD = keptVersions().at(-1) ?? '';
const TEXTS = { name: 'Anna', from: OLD, to: SHEET_ID.version };

beforeEach(() => {
  vi.stubGlobal('crossOriginIsolated', false);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** How the engine's move onto the current sheet goes. */
interface Move {
  /** The new sheet has the old one's form: the entries move over as they are. */
  sameForm: boolean;
  /** MPMB's closing text of its import; null when the player closed the import's own pop-up. */
  summary?: string | null;
  /** The move fails with this message. */
  error?: string;
  /** Holds the answer to this command until `until` settles. */
  slow?: Command['type'];
  until?: Promise<void>;
}

/** One worker's answers: the old sheet, or the current one once the character has moved onto it there. */
function engineFor(data: CharacterData, move: Move): (command: Command) => Reply | undefined {
  const onNew = structuredClone(data);
  onNew.info.SheetVersion = SHEET_ID.version;
  onNew.fields['Limited Feature 1'] = { value: 'Second Wind' };
  let moved = false;
  return (command) => {
    if (command.type === 'open') moved = !command.pack;
    if (command.type === 'carry') {
      if (move.error) return { error: move.error };
      moved = move.sameForm;
      return { result: move.sameForm ? { addOns: NO_ADD_ONS } : null };
    }
    if (command.type === 'migrate') {
      moved = true;
      return { result: { addOns: NO_ADD_ONS, summary: move.summary ?? null } };
    }
    if (command.type === 'serve') return { result: null };
    if (command.type === 'values') return { result: moved ? { 'Limited Feature 1': 'Second Wind' } : {} };
    if (command.type === 'save') return moved ? { result: structuredClone(onNew) } : undefined;
    return undefined;
  };
}

/** Anna, saved on the old sheet, and a session that hasn't opened her yet. */
async function onOldSheet(move: Move) {
  const data = sheetOf('Anna');
  data.info.SheetVersion = OLD;
  const browser = new IDBFactory();
  vi.stubGlobal('indexedDB', browser);
  const store = await CharacterStore.open();
  await store.put({ meta: describeCharacter(data, NO_ADD_ONS, { id: 'anna', created: '2026-01-01T00:00:00Z' }), data });
  const sent: Command[] = [];
  const session = await startSession({
    browser,
    sent,
    replies: () => engineFor(data, move),
    hold: (command) => (command.type === move.slow ? move.until : undefined),
  });
  const saved = async (): Promise<StoredCharacter> => {
    const found = await store.get('anna');
    if (!found) throw new Error('Anna is gone');
    return found;
  };
  /** The sheet version the engine was last told to open Anna on (the current one: undefined). */
  const openedOn = (): string | undefined => {
    const last = sent.filter((c) => c.type === 'open').at(-1);
    return last?.type === 'open' ? last.pack?.version : undefined;
  };
  return { session, store, sent, saved, openedOn };
}

const texts = (session: Session): string[] => session.notes.map((n) => n.text);

describe('opening a character of an older sheet', () => {
  test('moves it over as it is when the form is the same, and keeps the copy from before', async () => {
    const { session, saved } = await onOldSheet({ sameForm: true });
    await session.open('anna');
    expect(session.current?.status).toBe('saved');
    const now = await saved();
    expect(now.data.info.SheetVersion).toBe(SHEET_ID.version);
    expect(now.meta).toMatchObject({ id: 'anna', created: '2026-01-01T00:00:00Z' });
    expect(now.meta.sheetUpdate).toMatchObject({
      from: OLD,
      to: SHEET_ID.version,
      seen: false,
      changes: 1,
      carried: true,
    });
    // The list and the line under the top bar read the same.
    expect(session.characters[0]?.sheetUpdate).toEqual(now.meta.sheetUpdate);
    expect(session.current?.meta.sheetUpdate).toEqual(now.meta.sheetUpdate);
    expect(session.notes).toEqual([]);

    const details = await session.updateDetails();
    expect(details).toMatchObject({ summary: '', data: { info: { SheetVersion: OLD } } });
    expect(details?.changes).toEqual([{ field: 'Limited Feature 1', before: '', now: 'Second Wind' }]);
  });

  test("with another form it goes through MPMB's import, whose closing text is kept", async () => {
    vi.stubGlobal('crossOriginIsolated', true);
    const { session, sent, saved } = await onOldSheet({ sameForm: false, summary: 'Check your feats.' });
    await session.open('anna');
    expect(sent.map((c) => c.type)).toContain('migrate');
    expect((await saved()).data.info.SheetVersion).toBe(SHEET_ID.version);
    expect((await saved()).meta.sheetUpdate?.carried).toBeUndefined();
    expect((await session.updateDetails())?.summary).toBe('Check your feats.');
  });

  test('with another form and no way to answer MPMB it opens on its own version, unchanged', async () => {
    const { session, saved, openedOn } = await onOldSheet({ sameForm: false });
    const before = await saved();
    await session.open('anna');
    expect(session.current?.status).toBe('saved');
    expect(openedOn()).toBe(OLD);
    expect(await saved()).toEqual(before);
    expect(session.notes).toEqual([]);
    expect(await session.updateDetails()).toBeNull();
  });

  test.each([
    { why: 'the engine fails', move: { sameForm: true, error: 'MPMB threw' }, isolated: false, says: 'MPMB threw' },
    {
      why: 'the player closes the import',
      move: { sameForm: false, summary: null },
      isolated: true,
      says: t.sheetUpdateStopped,
    },
  ])('when $why it opens on its own version, unchanged, and says why', async ({ move, isolated, says }) => {
    vi.stubGlobal('crossOriginIsolated', isolated);
    const { session, saved, openedOn } = await onOldSheet(move);
    const before = await saved();
    await session.open('anna');
    expect(session.current?.status).toBe('saved');
    expect(openedOn()).toBe(OLD);
    expect(await saved()).toEqual(before);
    expect(session.notes).toMatchObject([{ kind: 'error' }]);
    expect(texts(session)[0]).toContain(says);
  });

  test('left while it moves: nothing is saved and nothing is said', async () => {
    let arrive = (): void => undefined;
    const until = new Promise<void>((resolve) => (arrive = resolve));
    const { session, sent, saved } = await onOldSheet({ sameForm: true, slow: 'carry', until });
    const before = await saved();
    const opening = session.open('anna');
    await vi.waitFor(() => expect(sent.map((c) => c.type)).toContain('carry'));
    expect(texts(session)).toEqual([fill(t.sheetUpdating, TEXTS)]);
    await session.close();
    arrive();
    await opening;
    expect(session.current).toBeNull();
    expect(await saved()).toEqual(before);
    expect(session.notes).toEqual([]);
  });
});

test('another character opened while the old sheet is still being read: that one is not saved as this one', async () => {
  let arrive = (): void => undefined;
  const until = new Promise<void>((resolve) => (arrive = resolve));
  const { session, store, sent, saved } = await onOldSheet({ sameForm: true, slow: 'values', until });
  const data = sheetOf('Bert');
  await store.put({ meta: describeCharacter(data, NO_ADD_ONS, { id: 'bert', created: '2026-01-02T00:00:00Z' }), data });
  const before = await saved();
  const opening = session.open('anna');
  await vi.waitFor(() => expect(sent.map((c) => c.type)).toContain('values'));
  await session.close();
  await session.open('bert');
  arrive();
  await opening;
  expect(session.current).toMatchObject({ meta: { id: 'bert' }, status: 'saved' });
  expect(await saved()).toEqual(before);
  expect(await store.previous('anna')).toBeUndefined();
});

describe('after the update', () => {
  async function updated() {
    const all = await onOldSheet({ sameForm: true });
    await all.session.open('anna');
    all.sent.length = 0;
    return all;
  }

  test('"keep" marks it as seen, here and in the list', async () => {
    const { session, saved } = await updated();
    await session.keepUpdate();
    expect(session.current?.meta.sheetUpdate?.seen).toBe(true);
    expect(session.characters[0]?.sheetUpdate?.seen).toBe(true);
    expect((await saved()).meta.sheetUpdate?.seen).toBe(true);
  });

  test('going back opens the copy from before on its own version, and it stays there', async () => {
    const { session, sent, saved, openedOn } = await updated();
    await session.undoUpdate();
    expect((await saved()).data.info.SheetVersion).toBe(OLD);
    expect(session.current).toMatchObject({ status: 'saved', meta: { sheetUpdate: { undone: true, seen: true } } });
    expect(openedOn()).toBe(OLD);
    // The copy is the character again; there is no second one to go back to.
    expect(await session.updateDetails()).toBeNull();

    await session.close();
    await session.open('anna');
    expect(sent.map((c) => c.type)).not.toContain('carry');
    expect(openedOn()).toBe(OLD);
  });

  test('"Not now" moves the offer to the Sheet menu; updating again takes it up', async () => {
    const { session, saved } = await updated();
    await session.undoUpdate();
    await session.parkUpdate();
    expect((await saved()).meta.sheetUpdate).toMatchObject({ undone: true, parked: true });
    expect(session.characters[0]?.sheetUpdate?.parked).toBe(true);

    await session.updateAgain();
    const { meta, data } = await saved();
    expect(data.info.SheetVersion).toBe(SHEET_ID.version);
    expect(meta.sheetUpdate?.undone).toBeUndefined();
    expect(meta.sheetUpdate?.parked).toBeUndefined();
    expect((await session.updateDetails())?.data.info.SheetVersion).toBe(OLD);
  });

  test('"Not now" and "update again" are only for an update taken back', async () => {
    const { session, sent, saved } = await updated();
    const before = await saved();
    await session.parkUpdate();
    await session.updateAgain();
    expect(await saved()).toEqual(before);
    expect(sent).toEqual([]);
  });

  test('going back without the copy from before leaves the sheet as it is, open for changes', async () => {
    const { session, store, saved } = await updated();
    await store.dropPrevious('anna');
    const before = await saved();
    await session.undoUpdate();
    expect(await saved()).toEqual(before);
    expect(session.current?.status).toBe('saved');
  });
});

describe('restore points with something in the way', () => {
  test('no character open: there are none, and nothing to go back to', async () => {
    const session = await startSession();
    expect(await session.points()).toEqual([]);
    expect(await session.updateDetails()).toBeNull();
    await session.takePoint('build');
    await session.keepUpdate();
    await session.undoUpdate();
    expect(session.notes).toEqual([]);
  });

  test('a point that can not be written does not stop the player', async () => {
    const session = await startSession();
    await openNew(session);
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.spyOn(CharacterStore.prototype, 'addPoint').mockRejectedValue(new Error('disk full'));
    await session.takePoint('build');
    await session.change([{ edit: 'Notes', text: 'goes on' }]);
    expect(warned).toHaveBeenCalledOnce();
    expect(session.current?.status).toBe('saved');
    expect(session.notes).toEqual([]);
  });

  test('a character open in another tab gets no point from this one', async () => {
    const browser = new IDBFactory();
    const locks = new StandInLocks();
    const first = await startSession({ browser, locks });
    const second = await startSession({ browser, locks });
    const id = await openNew(first);
    await second.open(id);
    const before = await first.points();
    await second.takePoint('build');
    expect(await first.points()).toEqual(before);
  });

  test('a rollback that can not be written says so, and the sheet goes on as it was', async () => {
    const session = await startSession();
    await openNew(session);
    await session.change([{ edit: 'Notes', text: 'later' }]);
    const [point] = await session.points();
    if (!point) throw new Error('no point on opening');
    vi.spyOn(CharacterStore.prototype, 'rollBack').mockRejectedValue(new Error('disk full'));
    const rolling = session.rollBack(point, 'Today, 19:42');
    await answer(session, 'rollback');
    await rolling;
    expect(texts(session)).toEqual([fill(t.storageFailed, { reason: 'disk full' })]);
    expect(session.current).toMatchObject({ status: 'saved', fields: { Notes: { value: 'later' } } });
    await session.change([{ edit: 'Notes', text: 'still works' }]);
    expect(session.current?.fields.Notes?.value).toBe('still works');
  });
});
