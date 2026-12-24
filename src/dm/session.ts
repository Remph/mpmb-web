// What the game master writes down for a campaign: its sessions, and one page about the campaign itself, each cut into
// parts with notes and the encounters planned there. Not a character's session (src/session.svelte.ts). No screen code
// here, so every rule has a test (session.test.ts).
import { fill, type Lang } from '../i18n.ts';
import type { Encounter } from './encounter.ts';

export interface SessionPart {
  id: string;
  title: string;
  /** Notes with the marks of a character's Notes, and lines to read aloud (notePieces). */
  text: string;
  /**
   * The encounters planned here, by id, in the order they were added. One that was deleted keeps its id: a campaign
   * file can bring the encounter back.
   */
  encounters: string[];
}

export interface DmSession {
  /** "sess:" and a random UUID, or aboutId() for the page about the campaign. */
  id: string;
  /** The game master's campaign it belongs to (campaign.ts). */
  campaignId: string;
  title: string;
  /** The day it is played, "2027-01-09", or '' while there is none. */
  date: string;
  parts: SessionPart[];
  /** When it was made (ISO). */
  created: string;
}

/** A part's notes are cut at this length, in the text box as in a campaign file, so a file never holds less. */
export const MAX_NOTES = 100_000;

export const newPart = (title: string): SessionPart => ({ id: crypto.randomUUID(), title, text: '', encounters: [] });

/** A new session with one part, so there is a place to write right away. */
export const newSession = (title: string, partTitle: string, now: Date, campaignId: string): DmSession => ({
  id: `sess:${crypto.randomUUID()}`,
  campaignId,
  title,
  date: '',
  parts: [newPart(partTitle)],
  created: now.toISOString(),
});

/** Made from the campaign's id, so two tabs that each write the first note about a campaign write the same page. */
export const aboutId = (campaignId: string): string => `about:${campaignId}`;
export const isAbout = (session: Pick<DmSession, 'id'>): boolean => session.id.startsWith('about:');

/** The page about a campaign before anything is written on it. */
export const aboutPage = (campaignId: string): DmSession => ({
  id: aboutId(campaignId),
  campaignId,
  title: '',
  date: '',
  parts: [],
  created: new Date(0).toISOString(),
});

/** The newest first: those without a day yet (still being planned), then by day. */
export const newestFirst = (sessions: readonly DmSession[]): DmSession[] =>
  [...sessions].sort(
    (a, b) =>
      Number(Boolean(a.date)) - Number(Boolean(b.date)) ||
      b.date.localeCompare(a.date) ||
      b.created.localeCompare(a.created),
  );

/** The session with one part changed; a part that is gone changes nothing. */
export const withPart = (
  session: DmSession,
  partId: string,
  change: (part: SessionPart) => SessionPart,
): DmSession => ({ ...session, parts: session.parts.map((part) => (part.id === partId ? change(part) : part)) });

export const withoutPart = (session: DmSession, partId: string): DmSession => ({
  ...session,
  parts: session.parts.filter((part) => part.id !== partId),
});

/** The session with a part one place earlier (-1) or later (1); at the end it stays. */
export function movedPart(session: DmSession, partId: string, by: -1 | 1): DmSession {
  const from = session.parts.findIndex((part) => part.id === partId);
  const to = from + by;
  const part = session.parts[from];
  if (!part || to < 0 || to >= session.parts.length) return session;
  const parts = session.parts.filter((other) => other.id !== partId);
  return { ...session, parts: [...parts.slice(0, to), part, ...parts.slice(to)] };
}

/** A part's encounters that are here, from the campaign's own. */
export const plannedIn = (part: Pick<SessionPart, 'encounters'>, encounters: readonly Encounter[]): Encounter[] =>
  part.encounters.flatMap((id) => encounters.find((encounter) => encounter.id === id) ?? []);

/** How many encounters a session plans; one that stands in two parts counts once. */
export const plannedCount = (session: DmSession, encounters: readonly Encounter[]): number =>
  new Set(session.parts.flatMap((part) => plannedIn(part, encounters)).map((encounter) => encounter.id)).size;

/**
 * A session's day in words, "Sat 9 January", or "Played 19 December" once it is over; the year only when it isn't
 * this one. `today` as the date field writes it (local-day.ts).
 */
export function dayText(date: string, lang: Lang, d: { played: string }, today: string): string {
  if (!date) return '';
  const past = date < today;
  // Noon, so no time zone turns it into the day before.
  const day = new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : lang, {
    ...(past ? {} : { weekday: 'short' }),
    day: 'numeric',
    month: 'long',
    ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  }).format(new Date(`${date}T12:00:00`));
  return past ? fill(d.played, { date: day }) : day;
}

/** A moment in words, "16 December at 19:42"; the year only when it isn't this one. */
export function momentText(iso: string, locale: string, now = new Date()): string {
  const at = new Date(iso);
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, {
    day: 'numeric',
    month: 'long',
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
    hour: '2-digit',
    minute: '2-digit',
  }).format(at);
}

/** Notes as they are shown: plain text, or a box to read aloud, with who speaks ('' for the narrator). */
export type NotePiece = { aloud: false; text: string } | { aloud: true; who: string; text: string };

/**
 * A line to read aloud. Group: its text.
 * Matches "> Fog lies on the water." and ">Fog"; doesn't match "5 > 3".
 * Try it: https://regex101.com/?regex=%5E%5Cs*%3E%5Cs%3F(.*)%24&testString=%3E%20Fog%20lies%20on%20the%20water.
 */
const ALOUD = /^\s*>\s?(.*)$/;

/**
 * Someone speaking in such a line: a name, a colon and a quotation mark, straight, curly, German or French (an iPad
 * types curly ones by itself). Groups: the name, what is said.
 * Matches 'Ilsa, the ferrywoman: "Two silver each."'; doesn't match 'The sign says: closed'.
 * Try it: https://regex101.com/?flags=u&regex=%5E(%5B%5E%3A%22%E2%80%9E%E2%80%9C%E2%80%9D%C2%AB%C2%BB%5D%2B)%3A%5Cs*(%5B%22%E2%80%9E%E2%80%9C%E2%80%9D%C2%AB%C2%BB%5D.*)%24&testString=Ilsa%2C%20the%20ferrywoman%3A%20%22Two%20silver%20each.%22
 */
const SPEAKS = /^([^:"„“”«»]+):\s*(["„“”«»].*)$/u;

/**
 * Notes cut into plain text and boxes to read aloud. The narrator's lines in a row share a box, each speaker has one of
 * their own.
 */
export function notePieces(text: string): NotePiece[] {
  return text
    .split('\n')
    .map((line): NotePiece => {
      const aloud = ALOUD.exec(line)?.[1];
      if (aloud === undefined) return { aloud: false, text: line };
      const said = SPEAKS.exec(aloud);
      return { aloud: true, who: said?.[1]?.trim() ?? '', text: said?.[2] ?? aloud };
    })
    .reduce<NotePiece[]>((all, piece) => {
      const last = all.at(-1);
      const together = last?.aloud === piece.aloud && !(last.aloud && last.who) && !(piece.aloud && piece.who);
      return together ? [...all.slice(0, -1), { ...last, text: `${last.text}\n${piece.text}` }] : [...all, piece];
    }, [])
    .filter((piece) => piece.text.trim() !== '');
}
