// What a sync round does with each character: compares the characters in this browser, what this browser last
// knew of the service (its sync records) and the service's list, and decides per character. Pure, so every case
// has a test (plan.test.ts); sync.svelte.ts carries the steps out.
//
// The rules: nothing is overwritten without a trace. Two copies that went
// apart (changed here and elsewhere since the last sync, or one a device had before its first sync, from a backup
// say) are a clash: the player picks which copy every device uses, and the other is kept as a restore point here.
// Newer isn't always right (a copy played on at the table vs. one changed to try something out), so it asks.
// A change wins over a delete from another device, so a delete never loses work.
import type { ServerCharacter } from './api.ts';

/** What this browser knows of a character at the service. */
export interface SyncRecord {
  /** The service's version this browser's copy is based on; 0 while its first save hasn't been answered. */
  version: number;
  /** The `updated` of the copy last sent or received: a different `updated` here means a change not sent yet. */
  pushed: string;
  /** Deleted here, and the service doesn't know yet. */
  deleted?: boolean;
  /**
   * The `updated` of copies that went out and were never answered, the oldest first. On a bad line a save can reach
   * the service while its answer gets lost: the service's version is then one this browser doesn't know, which looks
   * like another device's save (see `landed`).
   */
  sending?: string[];
}

/** A character in this browser, as far as the plan needs it. */
export interface LocalCharacter {
  id: string;
  updated: string;
}

export type SyncStep =
  /** New or newer at the service, unchanged here: take the service's copy. */
  | { kind: 'download'; id: string; server: ServerCharacter }
  /** Two copies that went apart: the player picks one, the other stays as a restore point here. */
  | { kind: 'clash'; id: string; server: ServerCharacter }
  /** Changed here (or new): send it over `version` (0 for a character the service doesn't have). */
  | { kind: 'push'; id: string; version: number }
  /** Deleted at the service, unchanged here: delete it here too. */
  | { kind: 'remove'; id: string }
  /** Deleted here: tell the service, over `version`. */
  | { kind: 'delete'; id: string; version: number }
  /** A record with nothing left to do (a delete both sides know of): drop it. */
  | { kind: 'drop'; id: string }
  /** The same copy here and at the service, without a record (a backup restored on both): note the version. */
  | { kind: 'adopt'; id: string; server: ServerCharacter };

/** Whether this browser's copy has a change the service hasn't had yet. */
export const changedHere = (local: LocalCharacter, record: SyncRecord | undefined): boolean =>
  record?.pushed !== local.updated;

/** The `updated` of the service's copy, from its list entry (its meta is the app's own list entry). */
export const serverUpdated = (server: ServerCharacter): string | undefined => {
  const updated = (server.meta as { updated?: unknown } | null)?.updated;
  return typeof updated === 'string' ? updated : undefined;
};

/**
 * The records of characters whose copy at the service is one this browser sent without hearing back: the version is
 * its own, so there is nothing to ask the player. Only the records that change.
 */
export function landed(
  records: ReadonlyMap<string, SyncRecord>,
  server: ServerCharacter[],
): ReadonlyMap<string, SyncRecord> {
  const found = new Map<string, SyncRecord>();
  server.forEach((there) => {
    const record = records.get(there.id);
    const updated = serverUpdated(there);
    if (!record?.sending || updated === undefined || !record.sending.includes(updated)) return;
    const { sending: _sending, ...rest } = record;
    found.set(there.id, { ...rest, version: there.version, pushed: updated });
  });
  return found;
}

/**
 * The steps for one sync round. `server` null: push only (between full rounds, after a save; the service's list
 * isn't asked for). `hold`: characters left alone except for pushes (the one open here, while this device edits
 * it: a download would swap the sheet under the player). `leave`: characters left out of this round altogether
 * (with auto sync off, the player kept their changes on this device for now: nothing goes out, nothing comes in).
 */
export function planSync(
  local: LocalCharacter[],
  records: ReadonlyMap<string, SyncRecord>,
  server: ServerCharacter[] | null,
  hold: ReadonlySet<string> = new Set(),
  leave: ReadonlySet<string> = new Set(),
): SyncStep[] {
  const steps: SyncStep[] = [];
  const here = new Map(local.map((c) => [c.id, c]));
  const there = new Map((server ?? []).map((c) => [c.id, c]));

  records.forEach((record, id) => {
    const found = there.get(id);
    if (!record.deleted) {
      // A record left over from a character gone from both sides.
      if (server && !here.has(id) && (!found || found.deleted)) steps.push({ kind: 'drop', id });
      return;
    }
    if (!server) {
      // Its first save was never answered: only the service's list says over which version it is deleted, if any.
      if (record.version > 0) steps.push({ kind: 'delete', id, version: record.version });
    } else if (!found || found.deleted) steps.push({ kind: 'drop', id });
    else if (found.version === record.version) steps.push({ kind: 'delete', id, version: record.version });
    // Changed elsewhere after this browser's copy: the change wins, the character comes back.
    else if (!hold.has(id)) steps.push({ kind: 'download', id, server: found });
  });

  here.forEach((character, id) => {
    if (leave.has(id)) return;
    const known = records.get(id);
    // A first save that was never answered says nothing about a copy at the service.
    const record = known && known.version > 0 ? known : undefined;
    const changed = changedHere(character, record);
    if (!server) {
      if (changed) steps.push({ kind: 'push', id, version: record?.version ?? 0 });
      return;
    }
    const found = there.get(id);
    // Not at the service (new here, or its row is gone): it starts there with this copy.
    if (!found) {
      steps.push({ kind: 'push', id, version: 0 });
      return;
    }
    if (found.deleted) {
      // Changed here: the change wins over the delete and brings it back (a save over the deleted row).
      steps.push(changed ? { kind: 'push', id, version: found.version } : { kind: 'remove', id });
      return;
    }
    if (!record) {
      // Known here and there without this browser having synced it: the same copy, or two that went apart.
      if (serverUpdated(found) === character.updated) steps.push({ kind: 'adopt', id, server: found });
      else if (!hold.has(id)) steps.push({ kind: 'clash', id, server: found });
      return;
    }
    if (record.version === found.version) {
      if (changed) steps.push({ kind: 'push', id, version: found.version });
      return;
    }
    if (hold.has(id)) {
      // Only pushes for the held character; one from an older copy is refused (409) and waits for the player.
      if (changed) steps.push({ kind: 'push', id, version: record.version });
      return;
    }
    steps.push(changed ? { kind: 'clash', id, server: found } : { kind: 'download', id, server: found });
  });

  // New at the service (from another device), never here.
  there.forEach((found, id) => {
    if (here.has(id) || found.deleted || records.get(id)?.deleted) return;
    steps.push({ kind: 'download', id, server: found });
  });
  return steps;
}
