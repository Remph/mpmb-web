// When each campaign was last saved as a file, and whether something changed since. A campaign exists only in this
// browser and in those files, so the Session place reminds the game master to save one, by the rule the start page has
// for characters. Kept in the settings (settings.ts): the app can't see whether a download was kept or thrown away.
import { overdue } from '../store/backup-reminder.ts';
import type { DmCampaign } from './campaign.ts';

export interface FileSave {
  /** When the file was made (ISO). */
  saved: string;
  /** Something the file holds is different here by now. */
  changed: boolean;
}

/** By the campaign's id. One without an entry was never saved, or only before the app kept track. */
export type FileSaves = Record<string, FileSave>;

export const isFileSave = (value: unknown): value is FileSave => {
  if (typeof value !== 'object' || value === null) return false;
  const { saved, changed } = value as Partial<Record<keyof FileSave, unknown>>;
  return typeof saved === 'string' && !Number.isNaN(Date.parse(saved)) && typeof changed === 'boolean';
};

/**
 * With a campaign saved, or loaded from a file (an older one than the last doesn't turn the date back). A date still to
 * come, from a clock that was ahead, counts as now: kept, it would hold the reminder back until that day.
 */
export function withFile(files: FileSaves, id: string, { saved, changed }: FileSave, now = new Date()): FileSaves {
  const dates = [saved, files[id]?.saved ?? saved].map((date) => Math.min(Date.parse(date), now.getTime()));
  return { ...files, [id]: { saved: new Date(Math.max(...dates)).toISOString(), changed } };
}

/** With a change in one campaign, or in what every file holds (null); the same object when that says nothing new. */
export function withChange(files: FileSaves, id: string | null): FileSaves {
  const news = Object.keys(files).filter((one) => (id === null || one === id) && !files[one]?.changed);
  if (!news.length) return files;
  return { ...files, ...Object.fromEntries(news.map((one) => [one, { saved: files[one]!.saved, changed: true }])) };
}

/** Whether it is time to save a campaign: it changed, and its last file (or, without one, the campaign) is some days old. */
export const fileDue = (
  campaign: Pick<DmCampaign, 'created'>,
  file: FileSave | undefined,
  now = new Date(),
): boolean => (file ? file.changed && overdue(file.saved, now) : overdue(campaign.created, now));

const DAY_MS = 86_400_000;
/** The local day as a number that goes up by one each day, also where the clocks change. */
const dayNumber = (at: Date): number => Date.UTC(at.getFullYear(), at.getMonth(), at.getDate()) / DAY_MS;

/** "today", "yesterday", "12 days ago", by the calendar; a clock that was ahead doesn't make it "tomorrow". */
export const daysAgo = (iso: string, locale: string, now = new Date()): string =>
  new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(
    Math.min(0, dayNumber(new Date(iso)) - dayNumber(now)),
    'day',
  );
