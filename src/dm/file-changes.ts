// What loading a campaign file does to what is here: how the file's campaign, encounters and sessions join it, and
// which things here would be written over by different ones. A file can be older than the work done since, so the game
// master is asked first (LoadFileWindow.svelte). No screen code here, so every rule has a test (file-changes.test.ts).
import { isUntouched, withNames, type DmCampaign } from './campaign.ts';
import type { Encounter } from './encounter.ts';
import { sameInFile, type LoadedFile } from './file.ts';
import type { Monster } from './monster.ts';
import type { Picture } from './pictures.ts';
import { isAbout, type DmSession } from './session.ts';

/** What is on this device. */
export interface Here {
  /** The campaign that is open. */
  open: DmCampaign;
  campaigns: readonly DmCampaign[];
  encounters: readonly Encounter[];
  sessions: readonly DmSession[];
  monsters: readonly Monster[];
  /** By the monster's id. */
  pictures: Readonly<Record<string, Picture>>;
}

/** What goes into the database for a file's campaign, encounters and sessions. */
export interface Joined {
  campaign: DmCampaign;
  /** The empty campaign of a first visit, which makes room for the file's. */
  room: string[];
  encounters: Encounter[];
  sessions: DmSession[];
}

/**
 * A file with its campaign adds or replaces that one; the empty campaign of a first visit makes room for it. An older
 * file has no campaign: its encounters and names go into the open one, but an encounter that is here already stays in
 * its campaign, with who is in it. So do the sessions of a file whose campaign can't be read. Loot left at an encounter
 * here stays: no file says anything about it.
 */
export function joinedWith(
  file: Pick<LoadedFile, 'campaign' | 'encounters' | 'sessions' | 'party'>,
  { open, encounters, sessions }: Pick<Here, 'open' | 'encounters' | 'sessions'>,
): Joined {
  const campaign = file.campaign ?? withNames(open, (file.party ?? []).join(','));
  return {
    campaign,
    room: file.campaign && open.id !== campaign.id && isUntouched(open, encounters, sessions) ? [open.id] : [],
    encounters: file.encounters.map((encounter): Encounter => {
      const old = encounters.find((e) => e.id === encounter.id);
      const here = file.campaign ? undefined : old;
      return {
        ...encounter,
        campaignId: here?.campaignId ?? campaign.id,
        party: here?.party ?? encounter.party,
        left: old?.left ?? [],
      };
    }),
    sessions: file.sessions.map((session): DmSession => {
      const here = file.campaign ? undefined : sessions.find((s) => s.id === session.id);
      return { ...session, campaignId: here?.campaignId ?? campaign.id };
    }),
  };
}

/** What is here and different in the file: loading the file writes over it. */
export interface FileChanges {
  /** The campaign's name, characters or settings. */
  campaign: boolean;
  /** The page about the campaign. */
  about: boolean;
  /** The sessions and encounters by the names they have here. */
  sessions: string[];
  encounters: string[];
  /** The monsters, by their block or their picture; every campaign shares them. One of the free rules has no name. */
  monsters: { id: string; name: string }[];
}

const replaced = <T extends { id: string }>(
  here: readonly T[],
  items: readonly T[],
  same: (a: T, b: T) => boolean,
): T[] =>
  items.flatMap((item) => {
    const old = here.find((one) => one.id === item.id);
    return old && !same(old, item) ? [old] : [];
  });

export function changesIn(file: LoadedFile, joined: Joined, here: Here): FileChanges {
  const sessions = replaced(here.sessions, joined.sessions, sameInFile.session);
  const blocks = replaced(here.monsters, file.monsters, sameInFile.monster).map(({ id }) => id);
  const pictures = Object.entries(file.pictures).flatMap(([id, picture]) =>
    here.pictures[id] !== undefined && here.pictures[id] !== picture ? [id] : [],
  );
  return {
    campaign: file.campaign !== null && replaced(here.campaigns, [file.campaign], sameInFile.campaign).length > 0,
    about: sessions.some(isAbout),
    sessions: sessions.filter((session) => !isAbout(session)).map(({ title }) => title),
    encounters: replaced(here.encounters, joined.encounters, sameInFile.encounter).map(({ name }) => name),
    monsters: [...new Set([...blocks, ...pictures])].map((id) => ({
      id,
      name: here.monsters.find((monster) => monster.id === id)?.name ?? '',
    })),
  };
}

export const isEmpty = ({ campaign, about, sessions, encounters, monsters }: FileChanges): boolean =>
  !campaign && !about && !sessions.length && !encounters.length && !monsters.length;

/** The file without some of its monsters and their pictures: those here stay as they are. */
export const withoutMonsters = (file: LoadedFile, ids: readonly string[]): LoadedFile => ({
  ...file,
  monsters: file.monsters.filter(({ id }) => !ids.includes(id)),
  pictures: Object.fromEntries(Object.entries(file.pictures).filter(([id]) => !ids.includes(id))),
});

/**
 * Whether something here isn't in the file its campaign was just loaded from: what stayed beside it, was cut short, or
 * was changed while the file was still being stored.
 */
export function holdsMore(
  file: LoadedFile,
  id: string,
  here: Pick<Here, 'campaigns' | 'encounters' | 'sessions' | 'monsters' | 'pictures'>,
): boolean {
  const more = <T extends { id: string }>(items: readonly T[], inFile: readonly T[], same: (a: T, b: T) => boolean) =>
    items.some((item) => !inFile.some((one) => one.id === item.id && same(item, one)));
  return (
    file.cut ||
    file.skipped > 0 ||
    more(
      here.campaigns.filter((one) => one.id === id),
      file.campaign ? [file.campaign] : [],
      sameInFile.campaign,
    ) ||
    more(
      here.encounters.filter((one) => one.campaignId === id),
      file.encounters,
      sameInFile.encounter,
    ) ||
    more(
      here.sessions.filter((one) => one.campaignId === id),
      file.sessions,
      sameInFile.session,
    ) ||
    more(here.monsters, file.monsters, sameInFile.monster) ||
    Object.entries(here.pictures).some(([monster, picture]) => file.pictures[monster] !== picture)
  );
}
