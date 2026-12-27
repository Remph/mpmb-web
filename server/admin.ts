// The admin page at /admin, behind ADMIN_PASSWORD (Plesk's Secrets). The admin keeps the groups of players and their
// campaigns (campaigns.ts): a campaign's name, game master and players, a Lager each. A new player gets an invite
// link, shown once, that makes their code on their own device; "New link" replaces a lost code the same way. "New
// code" is for a link that won't open: it shows the admin a code to pass on. Removing a player or a campaign, and a
// new code that signs devices out, take a second press (no scripts, so no confirm() either).
//
// A plain page without scripts: every button posts the one main form, and the answer is the page again. Enter in a
// text box presses the form's FIRST button, so that is always the harmless "Refresh" in the top bar, and a removal is
// confirmed in a form of its own.
//
// Each campaign is drawn as a table: its game master at the head, and along the sides only the players who play in
// it. The seats and "Add player" open a window with everyone to tick, players of other groups too (somebody in two
// groups needs one code). The window is a popover, which opens and closes without a script. The page follows the app's Campfire look (dusk in light mode, night in dark mode) with the
// app's own letters (admin-fonts.ts).
import { createHash, timingSafeEqual } from 'node:crypto';
import { ADMIN_FONT_FACES } from './admin-fonts.ts';
import { ADMIN_ALL_KEY, ADMIN_OVERALL, clearTries, takeTry, triesKey } from './attempts.ts';
import { newInvite, newPlayerCode, openInvites } from './campaigns.ts';
import { hashCode, newCode } from './codes.ts';
import type { Queries } from './db.ts';
import { Refusal, TOO_MANY } from './http.ts';
import { withoutLeavers } from './offers.ts';
import { BUILD, type BuildInfo } from './build-info.ts';
import { cleanName, type Context } from './sync.ts';

export type Lang = 'de' | 'en';

const TEXT = {
  en: {
    title: 'MPMB Web sync',
    heading: 'Sync admin',
    app: 'MPMB Web',
    signNote: 'Groups, campaigns and invite links for MPMB Web’s sync.',
    password: 'Admin password',
    open: 'Open',
    refresh: 'Refresh',
    lock: 'Lock',
    groupName: 'Group name',
    rename: 'Rename',
    newGroup: 'New group',
    campaignName: 'Campaign name',
    newCampaign: 'New campaign',
    name: 'Name',
    gm: 'Game master',
    nobody: 'Nobody yet',
    save: 'Save',
    items: (n: number) => `${n} ${n === 1 ? 'item' : 'items'} in the Lager`,
    gp: (gp: string) => `${gp} gp`,
    atTable: (n: number) => `${n} at the table`,
    addToTable: 'Add player',
    changeSeat: (name: string) => `${name}, change who plays`,
    whoPlays: (campaign: string) => `Who plays in ${campaign}?`,
    whoPlaysNote: 'Only ticked players see the campaign and its Lager.',
    otherGroups: 'From other groups',
    add: 'Add',
    groupPlayers: (group: string) => `Players in ${group}`,
    newPlayer: 'Invite a player',
    joins: 'Plays in',
    makeLink: 'Make invite link',
    newLink: 'New link',
    newLinkNote: 'A new link signs out all of that player’s devices once it is used.',
    newLinkFor: (name: string) => `New link for ${name}`,
    newCode: 'New code',
    newCodeNote: 'A new code does so right away, and you see it too. Use it when a link won’t open.',
    newCodeFor: (name: string) => `New code for ${name}`,
    removeName: (name: string) => `Remove ${name}`,
    inviteOpen: (until: string) => `Invite open until ${until}`,
    noDevice: 'No device signed in',
    campaignsOf: 'Campaigns:',
    noCampaign: 'In no campaign',
    leads: 'leads',
    devices: (n: number) => `${n} ${n === 1 ? 'device' : 'devices'}`,
    characters: (n: number) => `${n} ${n === 1 ? 'character' : 'characters'}`,
    seen: (when: string) => `seen ${when}`,
    noPlayers: 'No players in this group yet.',
    linkFor: (name: string) => `Invite link for ${name}`,
    linkNote: (name: string, until: string) =>
      `Shown only now. Send it to ${name} (chat or mail). It works once and runs out on ${until}. Opening it makes ${name}’s code on their own device: nobody else sees it, not even you.`,
    once: 'Works once',
    until: (until: string) => `until ${until}`,
    joinsCampaigns: (names: string) => `Joins ${names}`,
    codeFor: (name: string) => `Sync code for ${name}`,
    codeNote: (name: string) =>
      `Shown only now. Pass it on to ${name}, who types it with “Type your code” on the app’s start page. An older link or code for ${name} no longer works.`,
    valid: 'Stays valid',
    everyDevice: 'on every device',
    playsIn: (names: string) => `Plays in ${names}`,
    recodeTitle: (name: string) => `Make a new code for ${name}?`,
    recodeNote: (name: string, devices: number) =>
      `${name}’s ${devices === 1 ? 'device is' : `${devices} devices are`} signed out right away, and the old code stops working. The characters stay.`,
    recodeYes: 'Yes, make a new code',
    noAppUrl: 'Set APP_URL (the app’s address, like https://example.org/mpmb/) on the Node.js page in Plesk.',
    wrong: 'Wrong password.',
    tooMany: 'Too many wrong tries. Wait a quarter of an hour.',
    tooManyAll: 'Too many wrong passwords from everyone together. Wait up to an hour.',
    noPassword: 'There is no admin password yet. Add ADMIN_PASSWORD under Secrets on the Node.js page in Plesk.',
    noDatabase: 'The database isn’t set up (DB_HOST, DB_NAME, DB_USER, DB_PASSWORD).',
    taken: 'That name is taken.',
    noName: 'Type a name first.',
    remove: 'Remove',
    removeTitle: (name: string) => `Remove ${name}?`,
    removeNote:
      'Their code stops working, and their devices and characters are deleted from the sync. Each device keeps its own copies in its browser.',
    removeCampaignNote: 'Its Lager is deleted with it. The players stay, and so do their characters.',
    removeYes: (name: string) => `Yes, remove ${name}`,
    cancel: 'Cancel',
    removed: (name: string) => `${name} was removed.`,
    saved: (name: string) => `${name} was saved.`,
    build: 'Service build',
    builtAt: 'built',
    unknownBuild: 'unknown (not built with pnpm build:server)',
  },
  de: {
    title: 'MPMB Web Sync',
    heading: 'Sync-Verwaltung',
    app: 'MPMB Web',
    signNote: 'Gruppen, Kampagnen und Einladungslinks für den Sync von MPMB Web.',
    password: 'Admin-Passwort',
    open: 'Öffnen',
    refresh: 'Neu laden',
    lock: 'Sperren',
    groupName: 'Name der Gruppe',
    rename: 'Umbenennen',
    newGroup: 'Neue Gruppe',
    campaignName: 'Name der Kampagne',
    newCampaign: 'Neue Kampagne',
    name: 'Name',
    gm: 'Spielleitung',
    nobody: 'Noch niemand',
    save: 'Speichern',
    items: (n: number) => `${n} ${n === 1 ? 'Gegenstand' : 'Gegenstände'} im Lager`,
    gp: (gp: string) => `${gp} GM`,
    atTable: (n: number) => `${n} am Tisch`,
    addToTable: 'Spieler',
    changeSeat: (name: string) => `${name}, ändern, wer spielt`,
    whoPlays: (campaign: string) => `Wer spielt in ${campaign}?`,
    whoPlaysNote: 'Nur wer angehakt ist, sieht die Kampagne und ihr Lager.',
    otherGroups: 'Aus anderen Gruppen',
    add: 'Hinzufügen',
    groupPlayers: (group: string) => `Spieler in ${group}`,
    newPlayer: 'Spieler einladen',
    joins: 'Spielt in',
    makeLink: 'Einladungslink erstellen',
    newLink: 'Neuer Link',
    newLinkNote: 'Ein neuer Link meldet alle Geräte dieses Spielers ab, sobald er benutzt wird.',
    newLinkFor: (name: string) => `Neuer Link für ${name}`,
    newCode: 'Neuer Code',
    newCodeNote: 'Ein neuer Code macht das sofort, und du siehst ihn auch. Nimm ihn, wenn sich ein Link nicht öffnet.',
    newCodeFor: (name: string) => `Neuer Code für ${name}`,
    removeName: (name: string) => `${name} entfernen`,
    inviteOpen: (until: string) => `Einladung offen bis ${until}`,
    noDevice: 'Kein Gerät angemeldet',
    campaignsOf: 'Kampagnen:',
    noCampaign: 'In keiner Kampagne',
    leads: 'leitet',
    devices: (n: number) => `${n} ${n === 1 ? 'Gerät' : 'Geräte'}`,
    characters: (n: number) => `${n} ${n === 1 ? 'Charakter' : 'Charaktere'}`,
    seen: (when: string) => `zuletzt ${when}`,
    noPlayers: 'Noch keine Spieler in dieser Gruppe.',
    linkFor: (name: string) => `Einladungslink für ${name}`,
    linkNote: (name: string, until: string) =>
      `Nur jetzt zu sehen. Schick ihn ${name} (Chat oder Mail). Er gilt einmal und läuft am ${until} ab. Beim Öffnen entsteht der Code auf dem eigenen Gerät: niemand sonst sieht ihn, auch du nicht.`,
    once: 'Gilt einmal',
    until: (until: string) => `bis ${until}`,
    joinsCampaigns: (names: string) => `Spielt in ${names}`,
    codeFor: (name: string) => `Sync-Code für ${name}`,
    codeNote: (name: string) =>
      `Nur jetzt zu sehen. Gib ihn an ${name} weiter: Eingetippt wird er auf der Startseite der App unter „Code eingeben“. Ein älterer Link oder Code für ${name} gilt nicht mehr.`,
    valid: 'Bleibt gültig',
    everyDevice: 'auf jedem Gerät',
    playsIn: (names: string) => `Spielt in ${names}`,
    recodeTitle: (name: string) => `Neuen Code für ${name} machen?`,
    recodeNote: (name: string, devices: number) =>
      `${devices === 1 ? `Das Gerät von ${name} wird` : `Die ${devices} Geräte von ${name} werden`} sofort abgemeldet, und der alte Code gilt nicht mehr. Die Charaktere bleiben.`,
    recodeYes: 'Ja, neuen Code machen',
    noAppUrl: 'Lege APP_URL (die Adresse der App, etwa https://example.org/mpmb/) auf der Node.js-Seite in Plesk an.',
    wrong: 'Falsches Passwort.',
    tooMany: 'Zu viele falsche Versuche. Warte eine Viertelstunde.',
    tooManyAll: 'Zu viele falsche Passwörter von allen zusammen. Warte bis zu einer Stunde.',
    noPassword:
      'Es gibt noch kein Admin-Passwort. Lege ADMIN_PASSWORD unter Secrets auf der Node.js-Seite in Plesk an.',
    noDatabase: 'Die Datenbank ist nicht eingerichtet (DB_HOST, DB_NAME, DB_USER, DB_PASSWORD).',
    taken: 'Den Namen gibt es schon.',
    noName: 'Tippe zuerst einen Namen ein.',
    remove: 'Entfernen',
    removeTitle: (name: string) => `${name} entfernen?`,
    removeNote:
      'Der Code gilt nicht mehr, und Geräte und Charaktere werden aus dem Sync gelöscht. Jedes Gerät behält seine eigenen Kopien im Browser.',
    removeCampaignNote: 'Ihr Lager wird mit gelöscht. Die Spieler bleiben, ihre Charaktere auch.',
    removeYes: (name: string) => `Ja, ${name} entfernen`,
    cancel: 'Abbrechen',
    removed: (name: string) => `${name} wurde entfernt.`,
    saved: (name: string) => `${name} wurde gespeichert.`,
    build: 'Stand des Dienstes',
    builtAt: 'gebaut',
    unknownBuild: 'unbekannt (nicht mit pnpm build:server gebaut)',
  },
} as const;

type Texts = (typeof TEXT)[Lang];

/** German when the browser asks for it first, English otherwise. */
export const langOf = (acceptLanguage: string | undefined): Lang =>
  (acceptLanguage ?? '').trim().toLowerCase().startsWith('de') ? 'de' : 'en';

/** No scripts, nothing from elsewhere (the fonts and pictures come from the service), and forms post only to it. */
export const ADMIN_HEADERS = {
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'Referrer-Policy': 'no-referrer',
};

export const escapeHtml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/** Compares two passwords in a time that doesn't depend on how much of them matches. */
function samePassword(given: string, expected: string): boolean {
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

interface PlayerRow {
  id: number;
  name: string;
  devices: number;
  characters: number;
  last_seen: number | null;
  /** When the player's open invite runs out, or null. */
  invite?: number | null;
}

interface CampaignView {
  id: number;
  name: string;
  gm: number | null;
  players: number[];
  items: number;
  copper: number;
}

interface GroupView {
  id: number;
  name: string;
  campaigns: CampaignView[];
  players: PlayerRow[];
}

/** What the page shows. Without groups it is the sign-in page (with the message, if any). */
export interface AdminView {
  message?: string;
  /** An invite link just made: shown once, with the campaigns the player is in. */
  link?: { name: string; url: string; expires: number; campaigns?: string[] };
  /** A code just made by the admin: shown once, with the campaigns the player is in. */
  code?: { name: string; code: string; campaigns: string[] };
  /** The player or campaign a "Remove" press asks about; the second press removes it. */
  removing?: { kind: 'player' | 'campaign'; id: number; name: string };
  /** The player a "New code" press asks about, because devices are signed in; the second press makes the code. */
  recoding?: { id: number; name: string; devices: number };
  groups?: GroupView[];
  /** Kept in the form so the next button doesn't need it typed again. */
  password?: string;
}

// Campfire, as in the app's src/app.css: dusk in light mode, night with campfire orange in dark mode. The page has
// no Look window, so it follows the system's mode. One density throughout: .75rem between blocks, .875rem inside.
const STYLE = `
  :root { color-scheme: light dark; --tap: 2.75rem;
    --font: 'Atkinson Hyperlegible Next', system-ui, sans-serif; --display: 'Recursive Variable', var(--font);
    --backdrop: linear-gradient(180deg, #eadcf7, rgb(247 240 245 / 0) 26rem) #f7f0f5;
    --bar: linear-gradient(100deg, #48309a, #7448ad 55%, #8c4a8e); --on-bar: #fff3cf; --on-bar-muted: #ece0fa;
    --ink: #2a1a40; --ink-muted: #625579; --paper: #f7f0f5; --surface: #fffbf6; --line: #e7dae6; --field: #fbf5f6;
    --accent: #5b3fa6; --accent-soft: #eee5f9; --on-accent: #ffffff; --hover: #f6ecf1; --danger: #b3261e;
    --gp: #8a5f00;
    --shadow: 0 0 0 1px rgb(42 26 64 / 7%), 0 1px 2px -1px rgb(42 26 64 / 10%), 0 3px 8px rgb(42 26 64 / 5%); }
  @media (prefers-color-scheme: dark) { :root {
    --backdrop: radial-gradient(70rem 24rem at 50% 100%, rgb(255 138 61 / 0.09), transparent),
      linear-gradient(180deg, #080517, rgb(14 9 32 / 0) 26rem) #0e0920;
    --bar: linear-gradient(100deg, #0b0720, #1f1444); --on-bar: #fff3cf; --on-bar-muted: #c9bce6;
    --ink: #f3ead6; --ink-muted: #b5a8cf; --paper: #0e0920; --surface: #1a1233; --line: #33285a; --field: #140d29;
    --accent: #ffb454; --accent-soft: #3a2a1f; --on-accent: #1a1006; --hover: #251a45; --danger: #ff8a80;
    --gp: #f2c75c; --shadow: 0 0 0 1px rgb(255 243 207 / 8%); } }
  * { box-sizing: border-box; min-width: 0; }
  body { margin: 0; min-height: 100vh; background: var(--backdrop); color: var(--ink); font: 1rem/1.5 var(--font);
    -webkit-font-smoothing: antialiased; }
  h1, h2, p { margin: 0; }
  h1, h2, .title { font-family: var(--display); font-variation-settings: 'CASL' 1; font-weight: 800; }
  button, input, select { font: inherit; font-size: 1rem; color: inherit; }
  /* As in the app: a button is bold words in the accent, and only the main one of its place is filled. */
  button, .btn { display: inline-flex; align-items: center; justify-content: center; min-width: var(--tap);
    min-height: var(--tap); padding: 0 .5rem; border: 1px solid transparent; border-radius: .5rem; background: none;
    color: var(--accent); font-weight: 700; text-decoration: none; cursor: pointer; }
  button:hover, .btn:hover { background: color-mix(in srgb, currentColor 9%, transparent); }
  button:active { transform: scale(.97); }
  button.primary, button.primary:hover { padding: 0 1rem; background: var(--accent); color: var(--on-accent); }
  button.primary:hover, .ask button.go:hover { filter: brightness(1.1); }
  button.quiet { color: var(--ink); }
  button.danger { color: var(--danger); }
  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
  input:not([type=checkbox]), select { width: 100%; min-height: var(--tap); padding: 0 .75rem;
    border: 1px solid var(--line); border-radius: .5rem; background: var(--field); }
  .l { display: block; margin-bottom: .25rem; color: var(--ink-muted); font-size: .875rem; font-weight: 700; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .muted { color: var(--ink-muted); }
  .num { font-variant-numeric: tabular-nums; }
  .av { display: grid; place-items: center; flex: none; width: 2rem; height: 2rem; border-radius: 50%;
    background: var(--hover); font-weight: 800; }

  .bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem 1rem;
    padding: .625rem max(1rem, calc((100% - 68rem) / 2 + 1rem)); background: var(--bar); color: var(--on-bar); }
  .bar h1 { font-size: 1.375rem; line-height: 1.15; }
  .bar h1 small { display: block; color: var(--on-bar-muted); font-family: var(--font); font-size: .8125rem; }
  /* Here and below: pulled out by a button's own padding, so the words stand in line with what is above and below
     them, also where a narrow page puts them on a line of their own. */
  .bar .tools { display: flex; gap: .5rem; margin: 0 calc(-.5rem - 1px); }
  .bar button, .bar .btn { color: var(--on-bar); }
  /* By day the bar is as purple as the accent, and a ring in it would vanish. */
  .bar :focus-visible { outline-color: var(--on-bar); }
  .page { display: grid; gap: .75rem; max-width: 68rem; margin: 0 auto; padding: .75rem 1rem 2rem; }
  .page > form { display: grid; gap: .75rem; }
  .note { padding: .5rem .875rem; border-radius: .75rem; background: var(--surface); box-shadow: var(--shadow);
    font-weight: 700; }
  .foot { max-width: 68rem; margin: 0 auto; padding: 0 1rem 2rem; color: var(--ink-muted); font-size: .8125rem; }
  .foot a { color: inherit; }

  .group { display: grid; gap: .75rem; }
  .groupHead { display: flex; flex-wrap: wrap; align-items: center; gap: 0 .5rem; }
  .groupHead label { flex: 1 1 16rem; }
  .groupHead button { margin: 0 calc(-.5rem - 1px); }
  /* A name is an input that looks like a heading, so renaming needs no window. One line only: a name longer than
     the card ends in "…" until the box is focused. */
  input.title { min-height: var(--tap); padding: 0 .5rem; margin-left: -.5rem; border-color: transparent;
    background: none; font-size: 1.5rem; text-overflow: ellipsis; }
  input.title:hover, input.title:focus { border-color: var(--line); background: var(--field); }
  .tables { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 26rem), 1fr)); gap: .75rem; }
  .table, .roster, .newTable, .ask { padding: .875rem 1rem; border-radius: .875rem; background: var(--surface);
    box-shadow: var(--shadow); }
  .table header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start;
    gap: .25rem .75rem; }
  .table header label { flex: 1 1 12rem; }
  .table input.title { font-size: 1.25rem; }
  .table header small { display: block; color: var(--ink-muted); font-size: .8125rem; }
  .coins { color: var(--gp); font-size: 1.125rem; font-weight: 800; line-height: var(--tap); white-space: nowrap; }
  /* The table itself: a long board, the head seat on top and the players along both sides. */
  .board { position: relative; display: grid; grid-template-columns: 1fr 1fr; gap: .375rem 3rem;
    margin: .75rem 0 .5rem; padding: 3.75rem .25rem .75rem; }
  .board::before { content: ''; position: absolute; inset: 2.5rem calc(50% - 1.125rem) 0; border-radius: .75rem;
    background: linear-gradient(var(--accent-soft), var(--hover)); }
  .head { position: absolute; top: 0; left: 50%; transform: translateX(-50%); display: flex; align-items: center;
    gap: .25rem; max-width: 100%; padding: .25rem .5rem .25rem .25rem; border-radius: 999px; background: var(--accent);
    color: var(--on-accent); font-weight: 800; }
  .head .av { background: rgb(255 255 255 / 22%); }
  .head select { width: auto; border: 0; background: transparent; font-weight: 800; }
  .head select option { background: var(--surface); color: var(--ink); }
  /* A seat's round letter sits at the table's side: on the right in the left column, on the left in the right one. */
  .seat { justify-content: flex-start; gap: .5rem; padding: .25rem .75rem .25rem .25rem; border-radius: 999px;
    background: var(--surface); box-shadow: var(--shadow); color: var(--ink); font-weight: 600; text-align: left;
    overflow-wrap: anywhere; }
  .seat:nth-of-type(odd) { flex-direction: row-reverse; padding: .25rem .25rem .25rem .75rem; text-align: right; }
  .seat .av { background: var(--accent); color: var(--on-accent); }
  .seat.add { border: 1px dashed var(--accent); background: none; box-shadow: none; color: var(--accent);
    font-weight: 700; }
  .seat:hover, .seat.add:hover { background: var(--hover); }
  .seat.add .av { background: var(--accent-soft); color: var(--accent); }
  .chip input, .tick input { position: absolute; opacity: 0; }
  .chip:has(input:focus-visible), .tick:has(input:focus-visible) { outline: 3px solid var(--accent);
    outline-offset: 2px; }
  /* The window with everyone to tick. No "display" here: the browser hides a closed popover with display: none. */
  .who { width: min(34rem, calc(100vw - 2rem)); max-height: min(44rem, calc(100dvh - 2rem)); margin: auto;
    padding: 1rem 1.25rem 0; border: 0; border-radius: 1rem; background: var(--surface); color: var(--ink);
    box-shadow: 0 1rem 3rem rgb(0 0 0 / 35%); }
  .who::backdrop { background: rgb(12 6 28 / 55%); }
  .who h2 { font-size: 1.375rem; line-height: 1.2; overflow-wrap: anywhere; }
  .ticks { margin: .75rem 0 0; padding: 0; border: 0; }
  .ticks > div { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 13rem), 1fr));
    gap: .125rem .5rem; }
  /* A row with a line under it; the ticked ones have a ground, and their line stays, see-through: nothing moves. */
  .tick { position: relative; display: flex; align-items: center; gap: .625rem; min-height: 3.25rem;
    padding: .25rem .75rem .25rem .5rem; border-bottom: 1px solid var(--line); cursor: pointer; }
  .tick:hover { background: var(--hover); }
  .tick b { flex: 1; font-weight: 600; overflow-wrap: anywhere; }
  .tick .box { flex: none; width: 1.5rem; height: 1.5rem; border: 2px solid var(--ink-muted); border-radius: .4rem;
    text-align: center; line-height: 1.25rem; }
  .tick:has(input:checked) { border-color: transparent; border-radius: .5rem; background: var(--accent-soft);
    color: var(--accent); }
  .tick:has(input:checked) b { font-weight: 700; }
  .tick:has(input:checked) .av, .tick:has(input:checked) .box { background: var(--accent); color: var(--on-accent); }
  .tick:has(input:checked) .box { border-color: var(--accent); font-weight: 800; }
  .tick:has(input:checked) .box::before { content: '✓'; }
  .who .done { position: sticky; bottom: 0; display: flex; justify-content: flex-end; gap: .5rem;
    margin: 0 -1.25rem; padding: .75rem 1.25rem 1rem; background: var(--surface); }
  .empty { grid-column: 1 / -1; position: relative; text-align: center; }
  .table footer { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: .5rem; }
  .table footer .muted { font-size: .875rem; }
  .act { display: flex; flex-wrap: wrap; gap: .25rem; }
  .table .act { margin-left: calc(-.5rem - 1px); }
  .newTable { display: grid; align-content: center; gap: .5rem; border: 2px dashed var(--line); box-shadow: none;
    background: none; }
  .newTable div { display: flex; gap: .5rem; }
  /* The name box gives way, not the button: "Hinzufügen" once ran into its own edge. */
  .newTable button, .newGroup button { flex: none; }
  .roster h2 { font-size: 1.0625rem; }
  /* One row per player: who, which campaigns, what they have on the sync, what the admin can do. */
  .roster ul { list-style: none; margin: .5rem 0 0; padding: 0; }
  .roster li { display: grid; grid-template: 'av who in facts act' / auto 12.5rem minmax(0, 1fr) auto auto;
    align-items: center; gap: .125rem 1rem; padding: .5rem 0; border-top: 1px solid var(--line); }
  .roster li > .av { grid-area: av; width: 2.5rem; height: 2.5rem; background: var(--accent); color: var(--on-accent);
    font-size: 1.125rem; }
  .roster .person { grid-area: who; line-height: 1.3; }
  .roster .person b { display: block; font-size: 1.125rem; overflow-wrap: anywhere; }
  .roster small { color: var(--ink-muted); font-size: .875rem; }
  .roster .person small { display: block; }
  .roster .in { grid-area: in; display: flex; flex-wrap: wrap; gap: 0 1rem; font-weight: 600; }
  .roster .in > span { overflow-wrap: anywhere; }
  .roster .in small { font-weight: 400; }
  .roster .facts { grid-area: facts; }
  .roster .act { grid-area: act; flex-wrap: nowrap; margin-right: calc(-.5rem - 1px); }
  /* An open invite is a seat kept free, dashed like "Add player" at the table. */
  .roster li.waits > .av { border: 2px dashed var(--accent); background: none; color: var(--accent); }
  .roster li.waits .person small:first-of-type { color: var(--accent); font-weight: 700; }
  .invite { display: flex; flex-wrap: wrap; align-items: flex-end; gap: .75rem 1rem; margin-bottom: .5rem;
    padding-top: .75rem; border-top: 1px solid var(--line); }
  .roster > p + .invite { margin-top: .75rem; }
  .invite > label { flex: 1 1 14rem; max-width: 20rem; }
  .roster > p { font-size: .875rem; }
  .chips { display: flex; flex-wrap: wrap; gap: .375rem; margin: 0; padding: 0; border: 0; }
  .chips legend { padding: 0; margin-bottom: .25rem; }
  .chip { position: relative; display: inline-flex; align-items: center; min-height: var(--tap); padding: 0 .875rem;
    border: 1px solid var(--line); border-radius: .5rem; background: var(--surface); cursor: pointer; }
  .chip:hover { background: var(--hover); }
  .chip:has(input:checked) { border-color: transparent; background: var(--accent-soft); color: var(--accent);
    font-weight: 700; }
  details.newGroup summary { display: inline-flex; align-items: center; min-height: var(--tap); padding: 0 .5rem;
    margin-left: -.5rem; border-radius: .5rem; color: var(--accent); font-weight: 700; cursor: pointer; list-style: none; }
  details.newGroup summary::-webkit-details-marker { display: none; }
  details.newGroup summary:hover { background: color-mix(in srgb, currentColor 9%, transparent); }
  details.newGroup[open] { padding: .875rem 1rem; border-radius: .875rem; background: var(--surface);
    box-shadow: var(--shadow); }
  details.newGroup div { display: flex; gap: .5rem; margin-top: .5rem; }

  /* The invite link as a ticket: the one thing on the page that is there only once. */
  .ticket { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .25rem 1.5rem;
    padding: 1rem 1.25rem; border-radius: .875rem; background: var(--accent); color: var(--on-accent);
    box-shadow: var(--shadow); }
  .ticket::before, .ticket::after { content: ''; position: absolute; right: 9.5rem; width: 1.25rem; height: 1.25rem;
    border-radius: 50%; background: var(--paper); }
  .ticket::before { top: -.625rem; }
  .ticket::after { bottom: -.625rem; }
  .ticket h2 { font-size: 1.25rem; }
  .ticket .url { margin: .375rem 0; padding: .625rem .875rem; border-radius: .5rem; background: rgb(255 255 255 / 14%);
    font-size: 1.0625rem; font-weight: 700; overflow-wrap: anywhere; user-select: all; }
  .ticket .words { font-size: 1.5rem; }
  .ticket p { grid-column: 1; }
  .ticket p.say { font-size: .9375rem; opacity: .92; }
  .ticket .stub { grid-column: 2; grid-row: 1 / span 3; align-self: center; width: 8rem; padding-left: 1.5rem;
    border-left: 2px dashed rgb(255 255 255 / 40%); line-height: 1.3; }
  .ticket .stub b { display: block; font-size: 1.125rem; }
  .ask { border: 2px solid var(--danger); }
  .ask h2 { font-size: 1.25rem; }
  .ask p { margin: .25rem 0 .5rem; }
  .ask div { display: flex; flex-wrap: wrap; gap: .5rem; }
  .ask button.go, .ask button.go:hover { padding: 0 1rem; background: var(--danger); color: var(--surface); }

  /* Before the password: a table with every seat free, and the password box is the seat at its head. The table runs
     on to the bottom of the window, however low or high that is. */
  .sign { display: grid; grid-template-rows: auto minmax(4.5rem, 1fr) auto; justify-items: center; min-height: 100vh;
    min-height: 100dvh; padding: clamp(1rem, 12vh, 8rem) 1rem 0; text-align: center; }
  .sign form { position: relative; z-index: 1; display: grid; justify-items: center; width: 100%; }
  .sign h1 { font-size: 2.75rem; line-height: 1.05; }
  .sign form > p { max-width: 26rem; margin-top: .5rem; color: var(--ink-muted); }
  .sign form > p.message { color: var(--danger); font-weight: 700; }
  .headSeat { display: flex; align-items: center; gap: .375rem; width: min(100%, 26rem);
    margin-top: clamp(1rem, 4vh, 2rem); padding: .375rem; border-radius: 999px; background: var(--accent);
    color: var(--on-accent); box-shadow: 0 .5rem 1.5rem rgb(12 6 28 / 20%); }
  .headSeat label { flex: 1; }
  .headSeat input:not([type=checkbox]) { border: 0; border-radius: 999px; padding: 0 1.125rem; color: var(--ink); }
  .headSeat input::placeholder { color: var(--ink-muted); opacity: 1; }
  .headSeat button { flex: none; padding: 0 1rem; border-radius: 999px; color: var(--on-accent); }
  .headSeat button:hover { background: rgb(255 255 255 / 18%); }
  /* The seat has the accent colour itself, so the box's ring goes around the whole seat and the button's is light. */
  .headSeat:has(input:focus-visible) { outline: 3px solid var(--accent); outline-offset: 3px; }
  .headSeat input:focus-visible { outline: none; }
  .headSeat button:focus-visible { outline-color: var(--on-accent); outline-offset: -3px; }
  /* "contain: size": the seats fill the height that is left and never make the page longer. */
  .freeSeats { contain: size; position: relative; display: grid; grid-template-columns: 3rem 3rem; justify-content: space-between;
    align-content: start; gap: 1.25rem 0; width: min(100% - 2rem, 18rem); margin-top: -1.5rem; padding-top: 3.5rem;
    overflow: hidden; mask-image: linear-gradient(#000 35%, transparent); }
  .freeSeats::before { content: ''; position: absolute; inset: 0 1.5rem;
    background: color-mix(in srgb, var(--accent) 16%, var(--accent-soft)); }
  .freeSeats i { position: relative; height: 3rem; border: 2px dashed var(--accent); border-radius: 50%;
    background: var(--paper); }
  .sign .foot { padding: .5rem 0 1rem; }

  /* Two lines per player where one gets tight, and the buttons below on a phone. */
  @media (max-width: 60rem) {
    .roster li { grid-template: 'av who facts act' 'av in in in' / auto minmax(0, 1fr) auto auto; }
    .roster li > .av { align-self: start; }
  }
  @media (max-width: 40rem) {
    .roster li { grid-template: 'av who' 'av in' 'av facts' 'av act' / auto minmax(0, 1fr); column-gap: .75rem; }
    /* On one line at 390 px in German too: the words' own padding is gap enough. */
    .roster .act { flex-wrap: wrap; gap: 0; margin-left: calc(-.5rem - 1px); }
    .roster .act button { padding: 0 .4375rem; }
  }
  @media (max-width: 40rem) {
    .ticket { grid-template-columns: 1fr; }
    .ticket::before, .ticket::after { display: none; }
    .ticket .stub { grid-column: 1; grid-row: auto; width: auto; padding: .625rem 0 0; border-left: 0;
      border-top: 2px dashed rgb(255 255 255 / 40%); }
    .ticket .stub b { display: inline; margin-right: .5rem; }
  }
  @media (max-width: 30rem) {
    .board { gap: .375rem 2.25rem; }
    .board::before { inset: 2.5rem calc(50% - .875rem) 0; }
    .seat { font-size: .9375rem; }
    .groupHead input.title { font-size: 1.25rem; }
  }
  @media (prefers-reduced-motion: reduce) { button:active { transform: none; } }
`;

const LOCALE = { en: 'en-GB', de: 'de-DE' } as const;

const when = (time: number, lang: Lang) => new Date(time).toLocaleString(LOCALE[lang], { timeZone: 'UTC' });

/** A day with the month written out ("28 December"), for sentences. */
const day = (time: number, lang: Lang) =>
  new Date(time).toLocaleDateString(LOCALE[lang], { timeZone: 'UTC', day: 'numeric', month: 'long' });

/** A short day ("28 Dec"), for tags and the ticket's stub. */
const shortDay = (time: number, lang: Lang) =>
  new Date(time).toLocaleDateString(LOCALE[lang], { timeZone: 'UTC', day: 'numeric', month: 'short' });

const COPPER_PER_GOLD = 100;
/** Gold to the copper: 1,234.5 gp at most two places after the point. */
const GOLD_PLACES = 2;
const gold = (copper: number, lang: Lang) =>
  (copper / COPPER_PER_GOLD).toLocaleString(LOCALE[lang], { maximumFractionDigits: GOLD_PLACES });

/** The round mark in front of a name: its first letter (a whole letter, also outside the Basic Multilingual Plane). */
const initial = (name: string) => escapeHtml((Array.from(name.trim())[0] ?? '?').toUpperCase());

const avatar = (name: string) => `<span class="av" aria-hidden="true">${initial(name)}</span>`;

/** The campaigns somebody leads or plays in, of every group (a guest plays in another group's). */
function campaignsOf(player: PlayerRow, groups: GroupView[], t: Texts): string {
  const names = groups
    .flatMap((group) => group.campaigns)
    .filter((c) => c.gm === player.id || c.players.includes(player.id))
    .map((c) => `<span>${c.gm === player.id ? `<small>${t.leads}</small> ` : ''}${escapeHtml(c.name)}</span>`);
  if (!names.length) return `<small>${t.noCampaign}</small>`;
  // The gap between two names is only drawn; read aloud, they need the comma.
  return `<span class="sr">${t.campaignsOf}</span>${names.join('<span class="sr">,</span> ')}`;
}

/**
 * The lines under a player's name. An open invite comes first: it is the one that waits for somebody. A new link for
 * somebody who has devices leaves them signed in until it is used, so those keep their "seen".
 */
function playerState(player: PlayerRow, lang: Lang, t: Texts): string {
  const lines = [
    player.invite ? t.inviteOpen(shortDay(player.invite, lang)) : '',
    player.last_seen === null ? '' : t.seen(shortDay(player.last_seen, lang)),
  ].filter(Boolean);
  return (lines.length ? lines : [t.noDevice]).map((line) => `<small class="num">${escapeHtml(line)}</small>`).join('');
}

/** A player's row in the group's list. */
function playerRow(player: PlayerRow, groups: GroupView[], lang: Lang, t: Texts): string {
  const { id, name, devices, characters } = player;
  // Before the first device there is nothing to count.
  const facts = devices || characters ? `${t.devices(devices)} · ${t.characters(characters)}` : '';
  return `<li${player.invite ? ' class="waits"' : ''}>${avatar(name)}
    <div class="person"><b>${escapeHtml(name)}</b>${playerState(player, lang, t)}</div>
    <div class="in">${campaignsOf(player, groups, t)}</div>
    ${facts ? `<small class="facts num">${facts}</small>` : ''}
    <div class="act"><button name="newLink" value="${id}" aria-label="${escapeHtml(t.newLinkFor(name))}">${t.newLink}</button>
    <button name="newCode" value="${id}" aria-label="${escapeHtml(t.newCodeFor(name))}">${t.newCode}</button>
    <button class="danger" name="remove" value="${id}" aria-label="${escapeHtml(t.removeName(name))}">${t.remove}</button></div></li>`;
}

/** The players a campaign can have: its own group's first, then everybody else's. */
interface Pool {
  own: PlayerRow[];
  others: PlayerRow[];
}

/** The game master's drop-down: the group's players, and those of other groups below them. */
function gmOptions(campaign: CampaignView, group: GroupView, pool: Pool, t: Texts): string {
  const options = (players: PlayerRow[]) =>
    players
      .map((p) => `<option value="${p.id}"${p.id === campaign.gm ? ' selected' : ''}>${escapeHtml(p.name)}</option>`)
      .join('');
  if (!pool.others.length) return options(pool.own);
  const own = pool.own.length ? `<optgroup label="${escapeHtml(group.name)}">${options(pool.own)}</optgroup>` : '';
  return `${own}<optgroup label="${t.otherGroups}">${options(pool.others)}</optgroup>`;
}

/**
 * The window that says who plays in a campaign: everyone but its game master, ticked when they do. Its Save is a
 * button of its own (savePlayers), so ticks left behind by a closed window never go along with the table's Save.
 */
function whoPlaysWindow(campaign: CampaignView, group: GroupView, pool: Pool, t: Texts): string {
  const c = campaign.id;
  const ticks = (players: PlayerRow[], label: string) => {
    const rows = players
      .filter((p) => p.id !== campaign.gm)
      .map(
        (p) =>
          `<label class="tick"><input type="checkbox" name="players-${c}" value="${p.id}"${
            campaign.players.includes(p.id) ? ' checked' : ''
          }>${avatar(p.name)}<b>${escapeHtml(p.name)}</b><span class="box" aria-hidden="true"></span></label>`,
      );
    if (!rows.length) return '';
    // With a single group there is nothing to tell apart, so its name is only read out.
    const legend = `<legend class="${pool.others.length ? 'l' : 'sr'}">${escapeHtml(label)}</legend>`;
    return `<fieldset class="ticks">${legend}<div>${rows.join('')}</div></fieldset>`;
  };
  return `<div class="who" id="who-${c}" popover role="dialog" aria-labelledby="whoTitle-${c}">
      <h2 id="whoTitle-${c}">${escapeHtml(t.whoPlays(campaign.name))}</h2><p class="muted">${t.whoPlaysNote}</p>
      ${ticks(pool.own, group.name)}${ticks(pool.others, t.otherGroups)}
      <div class="done"><button type="button" class="quiet" popovertarget="who-${c}" popovertargetaction="hide">${t.cancel}</button>
      <button class="primary" name="savePlayers" value="${c}">${t.save}</button></div></div>`;
}

/** One campaign as a table: the game master's seat at the head, along the sides only who plays in it. */
function campaignTable(campaign: CampaignView, group: GroupView, pool: Pool, lang: Lang, t: Texts): string {
  const c = campaign.id;
  const everyone = [...pool.own, ...pool.others];
  const gm = everyone.find((p) => p.id === campaign.gm);
  const seated = everyone.filter((p) => p.id !== campaign.gm && campaign.players.includes(p.id));
  const seats = seated
    .map(
      (p) =>
        `<button type="button" class="seat" popovertarget="who-${c}" aria-label="${escapeHtml(t.changeSeat(p.name))}">${avatar(
          p.name,
        )}<span>${escapeHtml(p.name)}</span></button>`,
    )
    .join('');
  const add = `<button type="button" class="seat add" popovertarget="who-${c}"><span class="av" aria-hidden="true">+</span><span>${t.addToTable}</span></button>`;
  // Nobody but the game master to tick: no window that would be empty.
  const some = everyone.some((p) => p.id !== campaign.gm);
  const board = some ? seats + add : `<p class="empty muted">${t.noPlayers}</p>`;
  return `<article class="table"><header><label><span class="sr">${t.campaignName}</span>
      <input class="title" name="name-${c}" value="${escapeHtml(campaign.name)}" maxlength="80" autocomplete="off">
      <small class="num">${escapeHtml(t.items(campaign.items))}</small></label>
      <span class="coins num">${escapeHtml(t.gp(gold(campaign.copper, lang)))}</span></header>
    <div class="board"><label class="head">${avatar(gm?.name ?? '?')}<span class="sr">${t.gm}</span>
      <select name="gm-${c}"><option value="">${t.nobody}</option>${gmOptions(campaign, group, pool, t)}</select></label>${board}</div>
    ${some ? whoPlaysWindow(campaign, group, pool, t) : ''}
    <footer><span class="muted">${t.gm}: ${escapeHtml(gm?.name ?? t.nobody)} · ${t.atTable(seated.length)}</span>
      <span class="act"><button class="danger" name="removeCampaign" value="${c}">${t.remove}</button>
      <button class="primary" name="saveCampaign" value="${c}">${t.save}</button></span></footer></article>`;
}

function groupSection(group: GroupView, groups: GroupView[], lang: Lang, t: Texts): string {
  const g = group.id;
  const pool = { own: group.players, others: groups.flatMap((other) => (other === group ? [] : other.players)) };
  const tables = group.campaigns.map((campaign) => campaignTable(campaign, group, pool, lang, t)).join('');
  // With several campaigns the admin says which one: a new player shouldn't land at every table by a forgotten tick.
  const ticked = group.campaigns.length === 1 ? ' checked' : '';
  const joins = group.campaigns
    .map(
      (c) =>
        `<label class="chip"><input type="checkbox" name="join-${g}" value="${c.id}"${ticked}>${escapeHtml(c.name)}</label>`,
    )
    .join('');
  const players = group.players.map((p) => playerRow(p, groups, lang, t)).join('');
  return `<section class="group"><div class="groupHead"><label><span class="sr">${t.groupName}</span>
      <input class="title" name="groupName-${g}" value="${escapeHtml(group.name)}" maxlength="80" autocomplete="off">
      </label><button name="renameGroup" value="${g}">${t.rename}</button></div>
    <div class="tables">${tables}
      <div class="newTable"><label for="campaignName-${g}" class="l">${t.newCampaign}</label>
        <div><input id="campaignName-${g}" name="campaignName-${g}" maxlength="80" autocomplete="off">
        <button name="addCampaign" value="${g}">${t.add}</button></div></div></div>
    <section class="roster"><h2>${escapeHtml(t.groupPlayers(group.name))}</h2>
      ${players ? `<ul>${players}</ul>` : `<p class="muted">${t.noPlayers}</p>`}
      <div class="invite"><label><span class="l">${t.newPlayer}</span>
        <input name="playerName-${g}" maxlength="80" autocomplete="off" placeholder="${t.name}"></label>
        ${joins ? `<fieldset class="chips"><legend class="l">${t.joins}</legend>${joins}</fieldset>` : ''}
        <button class="primary" name="addPlayer" value="${g}">${t.makeLink}</button></div>
      ${players ? `<p class="muted">${t.newLinkNote} ${t.newCodeNote}</p>` : ''}</section></section>`;
}

/** Git's short commit hash. */
const SHORT_HASH = 7;
const SOURCE = 'https://github.com/Remph/mpmb-web/tree/';

/**
 * Which build runs: the short commit, linked to its source unless the bundle was built from changed
 * files, and when it was built. /health has the same in full.
 */
export function buildLine(build: BuildInfo, lang: Lang): string {
  const t = TEXT[lang];
  if (!build.commit) return `<p class="foot num">${t.build}: ${t.unknownBuild}</p>`;
  const [hash = ''] = build.commit.split('-');
  const short = escapeHtml(build.commit.replace(hash, hash.slice(0, SHORT_HASH)));
  const name = build.commit === hash ? `<a href="${SOURCE}${escapeHtml(hash)}">${short}</a>` : short;
  const built = build.built ? `, ${t.builtAt} ${when(Date.parse(build.built), lang)} UTC` : '';
  return `<p class="foot num">${t.build}: ${name}${built}</p>`;
}

/** The invite link just made, as a ticket: the link, what to do with it, and its stub (once, until, which campaigns). */
function ticket(link: NonNullable<AdminView['link']>, lang: Lang, t: Texts): string {
  const joins = link.campaigns?.length ? `<br>${escapeHtml(t.joinsCampaigns(link.campaigns.join(', ')))}` : '';
  return `<section class="ticket" role="status"><h2>${escapeHtml(t.linkFor(link.name))}</h2>
    <p class="url">${escapeHtml(link.url)}</p>
    <p class="say">${escapeHtml(t.linkNote(link.name, day(link.expires, lang)))}</p>
    <p class="stub"><b>${t.once}</b>${escapeHtml(t.until(shortDay(link.expires, lang)))}${joins}</p></section>`;
}

/** A code the admin just made, on the same ticket: the four words, how they get in, and that they don't run out. */
function codeTicket(made: NonNullable<AdminView['code']>, t: Texts): string {
  const plays = made.campaigns.length ? `<br>${escapeHtml(t.playsIn(made.campaigns.join(', ')))}` : '';
  return `<section class="ticket" role="status"><h2>${escapeHtml(t.codeFor(made.name))}</h2>
    <p class="url words">${escapeHtml(made.code)}</p>
    <p class="say">${escapeHtml(t.codeNote(made.name))}</p>
    <p class="stub"><b>${t.valid}</b>${t.everyDevice}${plays}</p></section>`;
}

/** What the page asks before the second press: `button` is that press's form name, `value` the id it is about. */
interface Question {
  title: string;
  note: string;
  button: string;
  value: number;
  yes: string;
}

function questionOf({ removing, recoding }: AdminView, t: Texts): Question | null {
  if (removing) {
    const player = removing.kind === 'player';
    return {
      title: t.removeTitle(removing.name),
      note: player ? t.removeNote : t.removeCampaignNote,
      button: player ? 'removeConfirmed' : 'removeCampaignConfirmed',
      value: removing.id,
      yes: t.removeYes(removing.name),
    };
  }
  if (!recoding) return null;
  return {
    title: t.recodeTitle(recoding.name),
    note: t.recodeNote(recoding.name, recoding.devices),
    button: 'newCodeConfirmed',
    value: recoding.id,
    yes: t.recodeYes,
  };
}

/** The page up to its body. `style`: a page's own rules after the shared ones (front-page.ts). */
export const head = (
  lang: Lang,
  title: string,
  style = '',
) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
    <title>${title}</title><style>${ADMIN_FONT_FACES}${STYLE}${style}</style></head>`;

/** Free seats drawn along the table's sides: enough for a high window, a lower one cuts them off. */
const FREE_SEATS = 48;

/** The table below its head: the seats already taken (the front page's), then free ones. */
export const freeSeats = (taken = '') =>
  `<div class="freeSeats" aria-hidden="true">${taken}${'<i></i>'.repeat(FREE_SEATS)}</div>`;

/** Before the password: the table waits, and the admin sits down at its head. */
function signIn(lang: Lang, view: AdminView, build: BuildInfo, t: Texts): string {
  const message = view.message ? `<p class="message" role="alert">${escapeHtml(view.message)}</p>` : '';
  return `${head(lang, t.title)}<body><main class="sign"><form method="post" action="/admin">
    <h1>${t.heading}</h1><p>${t.signNote}</p>${message}
    <div class="headSeat"><label><span class="sr">${t.password}</span><input type="password" name="password" required
      placeholder="${t.password}" autocomplete="current-password"></label>
    <button name="action" value="list">${t.open}</button></div></form>
    ${freeSeats()}${buildLine(build, lang)}</main>
    </body></html>`;
}

/** The whole page. */
export function adminPage(lang: Lang, view: AdminView = {}, build: BuildInfo = BUILD): string {
  const t = TEXT[lang];
  if (!view.groups) return signIn(lang, view, build, t);
  const password = escapeHtml(view.password ?? '');
  const question = questionOf(view, t);
  // A form of its own, with the password hidden in it: Enter in a text box presses its form's first button, and in
  // the main form that would be "Yes, remove" (typing the next name to add would remove this player).
  const ask = question
    ? `<form method="post" action="/admin" class="ask" role="alert">
      <h2>${escapeHtml(question.title)}</h2>
      <p>${escapeHtml(question.note)}</p>
      <input type="hidden" name="password" value="${password}">
      <div><button class="go" name="${question.button}" value="${question.value}">${escapeHtml(question.yes)}</button>
      <button class="quiet" name="action" value="list">${t.cancel}</button></div></form>`
    : '';
  const message = view.message ? `<p class="note" role="status">${escapeHtml(view.message)}</p>` : '';
  // "Refresh" sits in the bar but belongs to the main form (form="main"), and it comes first in the page: it is the
  // button Enter presses. "Lock" is a plain link back to the sign-in page, which drops the password.
  return `${head(lang, t.title)}<body><header class="bar"><h1><small>${t.app}</small>${t.heading}</h1>
    <div class="tools"><button form="main" name="action" value="list">${t.refresh}</button>
    <a class="btn" href="/admin">${t.lock}</a></div></header>
    <main class="page">${message}${view.link ? ticket(view.link, lang, t) : ''}${view.code ? codeTicket(view.code, t) : ''}${ask}
    <form method="post" action="/admin" id="main"><input type="hidden" name="password" value="${password}">
      ${view.groups.map((group) => groupSection(group, view.groups ?? [], lang, t)).join('')}
      <details class="newGroup"><summary>+ ${t.newGroup}</summary><label for="groupName" class="sr">${t.newGroup}</label>
        <div><input id="groupName" name="groupName" maxlength="80" autocomplete="off" placeholder="${t.name}">
        <button name="action" value="addGroup">${t.add}</button></div></details>
    </form></main>${buildLine(build, lang)}</body></html>`;
}

/** Every group with its campaigns and players, for the page. */
async function groupsOf({ db, now }: Context): Promise<GroupView[]> {
  const groups = await db.rows<{ id: number; name: string }>('SELECT id, name FROM player_groups ORDER BY id');
  const campaigns = await db.rows<{
    id: number;
    group_id: number;
    name: string;
    gm_player_id: number | null;
    copper: number;
  }>(
    `SELECT c.id, c.group_id, c.name, c.gm_player_id, COALESCE(l.copper, 0) AS copper
     FROM campaigns c LEFT JOIN lager l ON l.id = c.id ORDER BY c.id`,
  );
  const members = await db.rows<{ campaign_id: number; player_id: number }>(
    'SELECT campaign_id, player_id FROM campaign_players',
  );
  const items = await db.rows<{ campaign_id: number; n: number }>(
    'SELECT campaign_id, COUNT(*) AS n FROM lager_items GROUP BY campaign_id',
  );
  const players = await db.rows<PlayerRow & { group_id: number | null }>(
    `SELECT p.id, p.name, p.group_id,
       (SELECT COUNT(*) FROM devices d WHERE d.player_id = p.id) AS devices,
       (SELECT COUNT(*) FROM characters c WHERE c.player_id = p.id AND c.deleted = 0) AS characters,
       (SELECT MAX(d.last_seen) FROM devices d WHERE d.player_id = p.id) AS last_seen
     FROM players p ORDER BY p.name`,
  );
  const invites = await openInvites(db, now);
  return groups.map((group) => ({
    id: group.id,
    name: group.name,
    campaigns: campaigns
      .filter((c) => c.group_id === group.id)
      .map((c) => ({
        id: c.id,
        name: c.name,
        gm: c.gm_player_id,
        players: members.filter((m) => m.campaign_id === c.id).map((m) => m.player_id),
        items: Number(items.find((i) => i.campaign_id === c.id)?.n ?? 0),
        // mysql2 hands DECIMAL and BIGINT sums back as strings.
        copper: Number(c.copper),
      })),
    // A player without a group (none left after a change by hand) shows in the first one, so nobody gets lost.
    players: players
      .filter((p) => p.group_id === group.id || (p.group_id === null && group.id === groups[0]?.id))
      .map(({ group_id: _group, ...p }) => ({
        ...p,
        devices: Number(p.devices),
        characters: Number(p.characters),
        last_seen: p.last_seen === null ? null : Number(p.last_seen),
        invite: invites.get(p.id) ?? null,
      })),
  }));
}

/** MySQL's error for a value a UNIQUE column already has. */
const DUPLICATE = 'ER_DUP_ENTRY';
const isDuplicate = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === DUPLICATE;

const idOf = (value: string | null): number | null => {
  const id = Number(value);
  return value && Number.isSafeInteger(id) && id > 0 ? id : null;
};

/** Every id a form sends under one name (the ticked boxes), without doubles or junk. */
const idsOf = (form: URLSearchParams, name: string): number[] => [
  ...new Set(
    form
      .getAll(name)
      .map(idOf)
      .filter((id): id is number => id !== null),
  ),
];

/** The app's address for invite links: APP_URL, ending in "/" (the link adds "#/join/<token>"). */
export function appUrlOf(appUrl: string | undefined): string | null {
  const url = (appUrl ?? '').trim();
  // An http(s) address without spaces, "#" or "?": "https://remph.de/mpmb/" passes, "remph.de/mpmb" and
  // "https://remph.de/#/x" don't.
  if (!/^https?:\/\/[^\s#?]+$/.test(url)) return null;
  return url.endsWith('/') ? url : `${url}/`;
}

/** A campaign gets its Lager row with it, so the Lager answers at once (lager.ts reads row `id = campaign`). */
async function addCampaign(db: Queries, group: number, name: string, now: number): Promise<number> {
  const { insertId } = await db.change('INSERT INTO campaigns (group_id, name, created) VALUES (?, ?, ?)', [
    group,
    name,
    now,
  ]);
  await db.change("INSERT IGNORE INTO lager (id, version, copper, gold_note, updated) VALUES (?, 0, 0, '', ?)", [
    insertId,
    now,
  ]);
  return insertId;
}

/** Puts players into campaigns: [campaign, player] pairs, in one statement. */
async function addMembers(db: Queries, pairs: [number, number][]): Promise<void> {
  if (!pairs.length) return;
  await db.change(
    `INSERT IGNORE INTO campaign_players (campaign_id, player_id) VALUES ${pairs.map(() => '(?, ?)').join(', ')}`,
    pairs.flat(),
  );
}

/** The ids that are players: a page open since before somebody was removed still sends them. */
async function knownPlayers(db: Queries, ids: number[]): Promise<number[]> {
  if (!ids.length) return [];
  const rows = await db.rows<{ id: number }>(
    `SELECT id FROM players WHERE id IN (${ids.map(() => '?').join(', ')})`,
    ids,
  );
  return rows.map((row) => row.id);
}

type Act = (context: Context, form: URLSearchParams, t: Texts, appUrl: string | null) => Promise<Partial<AdminView>>;

/** The campaigns a player leads or plays in, for the ticket. */
async function campaignNames(db: Queries, playerId: number): Promise<string[]> {
  const rows = await db.rows<{ name: string }>(
    `SELECT name FROM campaigns WHERE gm_player_id = ? OR id IN
       (SELECT campaign_id FROM campaign_players WHERE player_id = ?) ORDER BY id`,
    [playerId, playerId],
  );
  return rows.map((row) => row.name);
}

async function inviteView(context: Context, playerId: number, name: string, t: Texts, appUrl: string | null) {
  if (!appUrl) return { message: t.noAppUrl };
  const { token, expires } = await newInvite(context.db, playerId, context.now);
  const campaigns = await campaignNames(context.db, playerId);
  return { link: { name, url: `${appUrl}#/join/${token}`, expires, campaigns } };
}

async function codeView({ db }: Context, playerId: number, name: string): Promise<Partial<AdminView>> {
  return { code: { name, code: await newPlayerCode(db, playerId), campaigns: await campaignNames(db, playerId) } };
}

const nameOf = async (db: Queries, table: 'players' | 'campaigns', id: number) =>
  (await db.rows<{ name: string }>(`SELECT name FROM ${table} WHERE id = ?`, [id]))[0]?.name;

/** Saves a campaign's name and game master; from the window (savePlayers) also who plays in it. */
async function saveTable(
  context: Context,
  form: URLSearchParams,
  t: Texts,
  button: 'saveCampaign' | 'savePlayers',
): Promise<Partial<AdminView>> {
  const { db } = context;
  const id = idOf(form.get(button));
  if (!id) return {};
  const [campaign] = await db.rows<{ gm_player_id: number | null; gm_plays: number }>(
    `SELECT c.gm_player_id, EXISTS (SELECT 1 FROM campaign_players cp
       WHERE cp.campaign_id = c.id AND cp.player_id = c.gm_player_id) AS gm_plays
     FROM campaigns c WHERE c.id = ?`,
    [id],
  );
  if (!campaign) return {};
  const name = cleanName(form.get(`name-${id}`), '');
  if (!name) return { message: t.noName };
  const [gm = null] = await knownPlayers(db, idsOf(form, `gm-${id}`));
  const ticked = await knownPlayers(db, idsOf(form, `players-${id}`));
  // The window has no row for the game master, so the form says nothing about them. Without this, any save dropped a
  // game master who also played in the campaign (and with it their Lager), and a new game master dropped the old one.
  // Replaced, they get a seat (the admin can take it away next); kept, their place stays as it was.
  const old = campaign.gm_player_id;
  const keeps: [number, number][] = old !== null && (old !== gm || Number(campaign.gm_plays)) ? [[id, old]] : [];
  await db.transaction(async (tx) => {
    await tx.change('UPDATE campaigns SET name = ?, gm_player_id = ? WHERE id = ?', [name, gm, id]);
    if (button === 'saveCampaign') return addMembers(tx, keeps);
    return withoutLeavers(context, tx, [id], async () => {
      await tx.change('DELETE FROM campaign_players WHERE campaign_id = ?', [id]);
      await addMembers(tx, [...ticked.map((player): [number, number] => [id, player]), ...keeps]);
    });
  });
  return { message: t.saved(name) };
}

/** Each button of the page: its form name, and what it does with the form. */
const ACTIONS: Record<string, Act> = {
  addGroup: async ({ db, now }, form, t) => {
    const name = cleanName(form.get('groupName'), '');
    if (!name) return { message: t.noName };
    await db.change('INSERT INTO player_groups (name, created) VALUES (?, ?)', [name, now]);
    return {};
  },
  renameGroup: async ({ db }, form, t) => {
    const id = idOf(form.get('renameGroup'));
    const name = cleanName(form.get(`groupName-${id}`), '');
    if (!id || !name) return { message: t.noName };
    await db.change('UPDATE player_groups SET name = ? WHERE id = ?', [name, id]);
    return {};
  },
  addCampaign: async ({ db, now }, form, t) => {
    const group = idOf(form.get('addCampaign'));
    const name = cleanName(form.get(`campaignName-${group}`), '');
    if (!group || !name) return { message: t.noName };
    await db.transaction((tx) => addCampaign(tx, group, name, now));
    return {};
  },
  // The table's own Save: the name and the game master. Who else plays is savePlayers' (whoPlaysWindow says why).
  saveCampaign: (context, form, t) => saveTable(context, form, t, 'saveCampaign'),
  savePlayers: (context, form, t) => saveTable(context, form, t, 'savePlayers'),
  removeCampaign: async ({ db }, form) => {
    const id = idOf(form.get('removeCampaign'));
    const name = id ? await nameOf(db, 'campaigns', id) : undefined;
    return id && name !== undefined ? { removing: { kind: 'campaign', id, name } } : {};
  },
  removeCampaignConfirmed: async ({ db }, form, t) => {
    const id = idOf(form.get('removeCampaignConfirmed'));
    const name = id ? await nameOf(db, 'campaigns', id) : undefined;
    if (!id || name === undefined) return {};
    await db.transaction(async (tx) => {
      // The Lager's tables carry the campaign's id but no foreign key to it (the old Lager came first).
      await tx.change('DELETE FROM lager_items WHERE campaign_id = ?', [id]);
      await tx.change('DELETE FROM lager_groups WHERE campaign_id = ?', [id]);
      await tx.change('DELETE FROM lager WHERE id = ?', [id]);
      await tx.change('DELETE FROM campaigns WHERE id = ?', [id]);
    });
    return { message: t.removed(name) };
  },
  addPlayer: async (context, form, t, appUrl) => {
    const { db, now } = context;
    const group = idOf(form.get('addPlayer'));
    const name = cleanName(form.get(`playerName-${group}`), '');
    if (!group || !name) return { message: t.noName };
    const joins = await db.rows<{ id: number }>(
      `SELECT id FROM campaigns WHERE group_id = ? AND id IN (${[0, ...idsOf(form, `join-${group}`)].map(() => '?').join(', ')})`,
      [group, 0, ...idsOf(form, `join-${group}`)],
    );
    // A code nobody knows until the invite link makes the real one on the player's device.
    const unknown = await hashCode(newCode());
    let id: number;
    try {
      id = await db.transaction(async (tx) => {
        const { insertId } = await tx.change(
          'INSERT INTO players (name, code_hash, group_id, created) VALUES (?, ?, ?, ?)',
          [name, unknown, group, now],
        );
        await addMembers(
          tx,
          joins.map((c) => [c.id, insertId]),
        );
        return insertId;
      });
    } catch (error) {
      if (!isDuplicate(error)) throw error;
      return { message: t.taken };
    }
    return inviteView(context, id, name, t, appUrl);
  },
  newLink: async (context, form, t, appUrl) => {
    const id = idOf(form.get('newLink'));
    const name = id ? await nameOf(context.db, 'players', id) : undefined;
    return id && name !== undefined ? inviteView(context, id, name, t, appUrl) : {};
  },
  // At once for somebody without a device (their link won't open); with devices signed in, the page asks first.
  newCode: async (context, form) => {
    const id = idOf(form.get('newCode'));
    const name = id ? await nameOf(context.db, 'players', id) : undefined;
    if (!id || name === undefined) return {};
    const [row] = await context.db.rows<{ n: number }>('SELECT COUNT(*) AS n FROM devices WHERE player_id = ?', [id]);
    const devices = Number(row?.n ?? 0);
    return devices ? { recoding: { id, name, devices } } : codeView(context, id, name);
  },
  newCodeConfirmed: async (context, form) => {
    const id = idOf(form.get('newCodeConfirmed'));
    const name = id ? await nameOf(context.db, 'players', id) : undefined;
    return id && name !== undefined ? codeView(context, id, name) : {};
  },
  remove: async ({ db }, form) => {
    const id = idOf(form.get('remove'));
    const name = id ? await nameOf(db, 'players', id) : undefined;
    return id && name !== undefined ? { removing: { kind: 'player', id, name } } : {};
  },
  removeConfirmed: async (context, form, t) => {
    const { db } = context;
    const id = idOf(form.get('removeConfirmed'));
    const name = id ? await nameOf(db, 'players', id) : undefined;
    if (!id || name === undefined) return {};
    await db.transaction(async (tx) => {
      const places = await tx.rows<{ campaign_id: number }>(
        'SELECT campaign_id FROM campaign_players WHERE player_id = ?',
        [id],
      );
      await withoutLeavers(
        context,
        tx,
        places.map((place) => place.campaign_id),
        // ON DELETE CASCADE (db.ts) takes the player's devices, characters, invite and campaign places along.
        async () => void (await tx.change('DELETE FROM players WHERE id = ?', [id])),
      );
    });
    return { message: t.removed(name) };
  },
};

/** The button that was pressed: a named one (its value is an id), or action=addGroup; "list" and Enter show. */
function pressed(form: URLSearchParams): Act | null {
  if (form.get('action') === 'addGroup') return ACTIONS.addGroup ?? null;
  const name = Object.keys(ACTIONS).find((key) => key !== 'addGroup' && form.has(key));
  return name ? (ACTIONS[name] ?? null) : null;
}

/**
 * A posted form: the password, then the button that was pressed. Returns what the page shows. `adminPassword` is
 * ADMIN_PASSWORD, empty when it isn't set; `appUrl` is APP_URL, for invite links.
 */
export async function adminPost(
  context: Context,
  form: URLSearchParams,
  address: string,
  adminPassword: string,
  lang: Lang,
  appUrl: string | undefined = undefined,
): Promise<AdminView> {
  const t = TEXT[lang];
  if (!adminPassword) return { message: t.noPassword };
  const key = triesKey('admin', address);
  // The address's own count first: an address that has to wait doesn't use up the overall ceiling as well.
  if (!(await tryTaken(() => takeTry(context.db, key, context.now)))) return { message: t.tooMany };
  if (!(await tryTaken(() => takeTry(context.db, ADMIN_ALL_KEY, context.now, ADMIN_OVERALL)))) {
    return { message: t.tooManyAll };
  }
  const password = form.get('password') ?? '';
  if (!samePassword(password, adminPassword)) return { message: t.wrong };
  // Only the admin knows the password, so a right one may forget the overall count as well (their own typos).
  await clearTries(context.db, key);
  await clearTries(context.db, ADMIN_ALL_KEY);
  const act = pressed(form);
  let done: Partial<AdminView> = {};
  try {
    done = act ? await act(context, form, t, appUrlOf(appUrl)) : {};
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    done = { message: t.taken };
  }
  return { password, ...done, groups: await groupsOf(context) };
}

/** Whether a try was counted and may go on; false when its count says wait (a 429 Refusal). */
async function tryTaken(take: () => Promise<void>): Promise<boolean> {
  try {
    await take();
    return true;
  } catch (error) {
    if (error instanceof Refusal && error.status === TOO_MANY) return false;
    throw error;
  }
}

export const noDatabaseView = (lang: Lang): AdminView => ({ message: TEXT[lang].noDatabase });
