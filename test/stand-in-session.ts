// A session (src/session.svelte.ts) on a stand-in engine worker and a stand-in IndexedDB, for the tests of what it saves
// and what the player is asked and told. The worker only answers the commands the session sends; the engine's own
// behaviour is tested elsewhere.
import { IDBFactory } from 'fake-indexeddb';
import { vi } from 'vitest';
import { ui } from '../src/texts/both.ts';
import { CHARACTER_FORMAT, FORMAT_VERSION } from '../src/engine/sheet-data.ts';
import type { CharacterData } from '../src/engine/sheet-data.ts';
import { SHEET_ID } from '../src/engine/sheet-id.ts';
import type { Entry } from '../src/popups/popups.svelte.ts';
import { Session } from '../src/session.svelte.ts';
import type { Locks } from '../src/store/tab-lock.ts';
import type { WorkerLike } from '../src/worker/client.ts';
import type { Command, FailureCode, FoundSheet, FromWorker, ToWorker } from '../src/worker/protocol.ts';
import type { FieldView } from '../src/worker/views.ts';
import type { FakeSync } from './fake-sync.ts';
import { StandInLocks } from './stand-in-locks.ts';

const t = ui.en;
export const NO_ADD_ONS = { files: [], manual: false };

export const sheetOf = (name: string, classes = 'Wizard 3'): CharacterData => ({
  format: CHARACTER_FORMAT,
  version: FORMAT_VERSION,
  info: { SheetType: SHEET_ID.type, SheetVersion: SHEET_ID.version },
  numPages: 6,
  fields: { 'PC Name': { value: name }, 'Class and Levels': { value: classes } },
});

/** What the stand-in worker answers a command with: a result, or a failure as the real worker reports it. */
export type Reply =
  { result: unknown; changed?: Record<string, FieldView> } | { error: string; code?: FailureCode; found?: FoundSheet };

/**
 * The engine worker as the session sees it. Every command gets the reply `answer` gives for it; the PDF a
 * test imports decides what `save` returns (the character in that PDF).
 */
class StandInWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<FromWorker>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;

  constructor(
    private readonly answer: (command: Command) => Reply,
    /** Holds the reply to a command back until the promise it returns settles (a slow engine). */
    private readonly hold?: (command: Command) => Promise<void> | undefined,
  ) {}

  postMessage(message: ToWorker): void {
    if (message.type !== 'command') return;
    const { command } = message;
    const reply = this.answer(command);
    const { id } = message;
    const held = this.hold?.(command);
    // Asynchronous, like a real worker.
    const send = (): void => {
      // A typed text changes its field, which the worker reports before the command is done.
      if (command.type === 'edit' && 'result' in reply) {
        const view: FieldView = { type: 'Tx', value: command.text, flags: 0, widgets: [], style: {} };
        const fields: FromWorker = { type: 'fields', changed: { [command.field]: view }, removed: [] };
        this.onmessage?.({ data: fields } as MessageEvent<FromWorker>);
      }
      // Fields the scripts changed (a reset), reported the same way.
      if ('changed' in reply && reply.changed) {
        const fields: FromWorker = { type: 'fields', changed: reply.changed, removed: [] };
        this.onmessage?.({ data: fields } as MessageEvent<FromWorker>);
      }
      const data: FromWorker =
        'result' in reply
          ? { type: 'done', id, result: reply.result, summary: { errors: 0, missing: {} } }
          : { ...reply, type: 'failed', id };
      this.onmessage?.({ data } as MessageEvent<FromWorker>);
    };
    if (held) void held.then(send);
    else queueMicrotask(send);
  }

  terminate(): void {
    this.onmessage = null;
  }
}

/**
 * A session on a fresh stand-in database; an imported "PDF" is the character's JSON. `tab`: a second tab of
 * the same browser shares the database and the locks; `sent` collects the commands its worker got.
 */
export async function startSession(
  tab: {
    browser?: IDBFactory;
    locks?: Locks;
    sent?: Command[];
    hold?: (command: Command) => Promise<void> | undefined;
    /** False: start the session like the page does, without waiting for its storage to open. */
    waitForStart?: boolean;
    /** The player's answer to MPMB's "Reset the whole sheet" question (the bookmark empties the sheet on Yes). */
    reset?: 'yes' | 'no';
    /** A stand-in sync service this device can connect to. */
    sync?: FakeSync;
    /** How long an opening waits for the service (ms). */
    patience?: number;
    /**
     * Called for each worker the session starts: its own answers to commands, before the ones below; undefined
     * leaves a command to them.
     */
    replies?: () => (command: Command) => Reply | undefined;
  } = {},
): Promise<Session> {
  vi.stubGlobal('indexedDB', tab.browser ?? new IDBFactory());
  let opened: CharacterData | null = null;
  const answer = (command: Command): Reply => {
    if (command.type === 'edit') {
      if (command.text === 'boom') return { error: 'MPMB threw' };
      if (opened) opened.fields[command.field] = { value: command.text };
      return { result: null };
    }
    if (command.type === 'addOns') return { result: NO_ADD_ONS };
    if (command.type === 'click') return { result: null };
    if (command.type === 'setImage') {
      const { slot, image } = command;
      if (opened) {
        const { [slot]: _old, ...others } = opened.images ?? {};
        opened.images = image ? { ...others, [slot]: image } : others;
      }
      return { result: null };
    }
    if (command.type === 'units') {
      if (opened) opened.fields['Unit System'] = { value: command.system };
      return { result: null };
    }
    if (command.type === 'importPdf') {
      const text = new TextDecoder().decode(command.bytes);
      if (text === 'not a pdf') return { error: 'Invalid PDF structure', code: 'unreadable-pdf' };
      opened = JSON.parse(text) as CharacterData;
      return { result: { addOns: NO_ADD_ONS } };
    }
    if (command.type === 'open') {
      if (command.character?.fields['PC Name']?.value === 'Broken') return { error: 'MPMB threw' };
      opened = command.character ?? sheetOf('');
      return { result: { addOns: NO_ADD_ONS } };
    }
    if (command.type === 'save') return { result: structuredClone(opened) };
    if (command.type === 'bookmark' && command.path.includes('Reset')) {
      if (tab.reset !== 'yes') return { result: null };
      opened = sheetOf('');
      const empty: FieldView = { type: 'Tx', value: '', flags: 0, widgets: [], style: {} };
      return { result: null, changed: { 'PC Name': empty, Notes: empty } };
    }
    return { error: `no stand-in for ${command.type}` };
  };
  const session = new Session(
    () => t,
    () => {
      const own = tab.replies?.();
      const first = (command: Command): Reply => {
        tab.sent?.push(command);
        return own?.(command) ?? answer(command);
      };
      return new StandInWorker(first, tab.hold);
    },
    // Not the runtime's own locks: every test in a process would share them.
    tab.locks ?? new StandInLocks(),
    tab.sync
      ? { fetcher: tab.sync.fetcher, storage: memoryStorage(), base: 'https://sync.test', patience: tab.patience }
      : {},
  );
  const starting = session.start();
  if (tab.waitForStart !== false) await starting;
  return session;
}

/** The device's account storage: localStorage's three calls on a map. */
function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

export const pdf = (data: CharacterData | string, name = 'sheet.pdf'): File =>
  new File([typeof data === 'string' ? data : JSON.stringify(data)], name, { type: 'application/pdf' });

/** Waits for the session's question and answers it like the player; returns the question. */
export async function answer(session: Session, value: string): Promise<Extract<Entry, { kind: 'choice' }>> {
  const asked = await vi.waitFor(() => {
    const entry = session.popUps.entries.find((e) => e.kind === 'choice');
    if (!entry || entry.kind !== 'choice') throw new Error('no question yet');
    return entry;
  });
  session.popUps.answerChoice(asked.id, value);
  return asked;
}

/** Imports a character and opens it; returns its id. */
export async function openNew(session: Session, name = 'Anna'): Promise<string> {
  await session.importPdfs([pdf(sheetOf(name))]);
  const meta = session.characters.find((c) => c.name === name);
  if (!meta) throw new Error(`${name} was not imported`);
  await session.open(meta.id);
  return meta.id;
}
