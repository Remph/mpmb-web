// The admin page at /admin, behind ADMIN_PASSWORD (Plesk's Secrets). The admin keeps the groups of players and their
// campaigns (campaigns.ts): a campaign's name, game master and players, a Lager each. A new player gets an invite
// link, shown once, that makes their code on their own device; "New link" replaces a lost code the same way. Removing
// a player or a campaign takes a second press (no scripts, so no confirm() either).
//
// A plain page without scripts: every button posts the one main form, and the answer is the page again. Enter in a
// text box presses the form's FIRST button, so that is always the harmless "Show", and a removal is confirmed in a
// form of its own.
import { createHash, timingSafeEqual } from 'node:crypto';
import { ADMIN_ALL_KEY, ADMIN_OVERALL, clearTries, takeTry, triesKey } from './attempts.ts';
import { newInvite, openInvites } from './campaigns.ts';
import { hashCode, newCode } from './codes.ts';
import type { Queries } from './db.ts';
import { Refusal, TOO_MANY } from './http.ts';
import { BUILD, type BuildInfo } from './build-info.ts';
import { cleanName, type Context } from './sync.ts';

export type Lang = 'de' | 'en';

const TEXT = {
  en: {
    title: 'MPMB Web sync',
    password: 'Admin password',
    show: 'Show',
    group: 'Group',
    rename: 'Rename',
    newGroup: 'New group',
    campaign: 'Campaign',
    newCampaign: 'New campaign',
    gm: 'Game master',
    nobody: 'Nobody yet',
    players: 'Players',
    save: 'Save',
    lager: (items: number, gp: string) => `Lager: ${items} ${items === 1 ? 'item' : 'items'}, ${gp} gp`,
    add: 'Add',
    groupPlayers: 'Players in this group',
    newPlayer: 'New player',
    joins: 'Plays in',
    makeLink: 'Make invite link',
    newLink: 'New link',
    newLinkNote: 'A new link signs out all of that player’s devices once it is used.',
    joined: 'Joined',
    open: (until: string) => `Invite open until ${until}`,
    devices: 'Devices',
    characters: 'Characters',
    lastSeen: 'Last seen',
    never: 'never',
    noPlayers: 'No players in this group yet.',
    linkFor: (name: string) => `Invite link for ${name}`,
    linkNote: (name: string, until: string) =>
      `Shown only now. Send it to ${name} (chat or mail). It works once and runs out on ${until}. Opening it makes ${name}’s code on their own device: nobody else sees it, not even you.`,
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
    password: 'Admin-Passwort',
    show: 'Zeigen',
    group: 'Gruppe',
    rename: 'Umbenennen',
    newGroup: 'Neue Gruppe',
    campaign: 'Kampagne',
    newCampaign: 'Neue Kampagne',
    gm: 'Spielleitung',
    nobody: 'Noch niemand',
    players: 'Spieler',
    save: 'Speichern',
    lager: (items: number, gp: string) => `Lager: ${items} ${items === 1 ? 'Gegenstand' : 'Gegenstände'}, ${gp} GM`,
    add: 'Hinzufügen',
    groupPlayers: 'Spieler dieser Gruppe',
    newPlayer: 'Neuer Spieler',
    joins: 'Spielt in',
    makeLink: 'Einladungslink erstellen',
    newLink: 'Neuer Link',
    newLinkNote: 'Ein neuer Link meldet alle Geräte dieses Spielers ab, sobald er benutzt wird.',
    joined: 'Beigetreten',
    open: (until: string) => `Einladung offen bis ${until}`,
    devices: 'Geräte',
    characters: 'Charaktere',
    lastSeen: 'Zuletzt gesehen',
    never: 'nie',
    noPlayers: 'Noch keine Spieler in dieser Gruppe.',
    linkFor: (name: string) => `Einladungslink für ${name}`,
    linkNote: (name: string, until: string) =>
      `Nur jetzt zu sehen. Schick ihn ${name} (Chat oder Mail). Er gilt einmal und läuft am ${until} ab. Beim Öffnen entsteht der Code auf dem eigenen Gerät: niemand sonst sieht ihn, auch du nicht.`,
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

/** The page allows no scripts, nothing from elsewhere, and posts only to itself. */
export const ADMIN_HEADERS = {
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'Referrer-Policy': 'no-referrer',
};

const escapeHtml = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

/** Compares two passwords in a time that doesn't depend on how much of them matches. */
function samePassword(given: string, expected: string): boolean {
  const digest = (text: string) => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

export interface PlayerRow {
  id: number;
  name: string;
  devices: number;
  characters: number;
  last_seen: number | null;
  /** When the player's open invite runs out, or null. */
  invite?: number | null;
}

export interface CampaignView {
  id: number;
  name: string;
  gm: number | null;
  players: number[];
  items: number;
  copper: number;
}

export interface GroupView {
  id: number;
  name: string;
  campaigns: CampaignView[];
  players: PlayerRow[];
}

/** What the page shows below the password. */
export interface AdminView {
  message?: string;
  /** An invite link just made: shown once. */
  link?: { name: string; url: string; expires: number };
  /** The player or campaign a "Remove" press asks about; the second press removes it. */
  removing?: { kind: 'player' | 'campaign'; id: number; name: string };
  groups?: GroupView[];
  /** Kept in the form so the next button doesn't need it typed again. */
  password?: string;
}

const STYLE = `
  :root { color-scheme: light dark; font-family: system-ui, sans-serif; --line: #c9c6d6; --muted: #5d5a6b;
    --soft: #f1effa; --accent: #4b3fa0; --ok: #1e6b34; }
  @media (prefers-color-scheme: dark) {
    :root { --line: #4a4660; --muted: #b5b1c7; --soft: #24213a; --accent: #b1a8f5; --ok: #7fd49a; }
  }
  body { margin: 0 auto; max-width: 52rem; padding: 1rem; line-height: 1.5; }
  h1 { font-size: 1.5rem; margin: 0.5rem 0; }
  h2 { font-size: 1.25rem; margin: 0; }
  h3 { font-size: 1rem; margin: 1rem 0 0.25rem; }
  input, button, select { font: inherit; font-size: 1rem; min-height: 2.75rem; box-sizing: border-box; }
  input:not([type=checkbox]), select { padding: 0 0.5rem; width: 100%; }
  input[type=checkbox] { width: 1.25rem; height: 1.25rem; min-height: 0; margin: 0; }
  button { padding: 0 1rem; border-radius: 0.5rem; border: 1px solid var(--line); background: Canvas; color: CanvasText;
    cursor: pointer; }
  button.primary { background: var(--accent); border-color: var(--accent); color: Canvas; font-weight: 700; }
  label { display: block; }
  .row { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: end; margin-top: 0.75rem; }
  .row label { flex: 1 1 12rem; }
  .card { border: 1px solid var(--line); border-radius: 0.75rem; padding: 1rem; margin-top: 1rem; }
  .card.done { border: 2px solid var(--accent); }
  .head { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; justify-content: space-between; }
  .muted { color: var(--muted); font-size: 0.9375rem; }
  .facts { font-variant-numeric: tabular-nums; }
  .message { font-weight: 600; }
  .campaign { background: var(--soft); border-radius: 0.625rem; padding: 0.75rem 1rem; margin-top: 0.75rem; }
  .campaign h3 { margin: 0; }
  .boxes { display: flex; flex-wrap: wrap; gap: 0 1rem; margin: 0.25rem 0 0.5rem; padding: 0; border: 0; }
  .boxes legend { padding: 0; margin-bottom: 0.25rem; color: var(--muted); font-size: 0.9375rem; }
  .boxes label { display: inline-flex; gap: 0.375rem; align-items: center; min-height: 2.75rem; }
  .players { list-style: none; padding: 0; margin: 0; }
  .players li { display: flex; flex-wrap: wrap; gap: 0.25rem 0.75rem; align-items: center;
    justify-content: space-between; padding: 0.5rem 0; border-bottom: 1px solid var(--line); }
  /* On a phone the buttons go under the facts instead of squeezing them into a narrow column. */
  .players li div { flex: 1 1 16rem; min-width: 0; overflow-wrap: anywhere; }
  .players li > span { display: flex; gap: 0.5rem; flex-wrap: wrap; }
  .tag { display: inline-block; padding: 0 0.375rem; border-radius: 0.3125rem; background: var(--soft);
    font-size: 0.8125rem; font-weight: 700; color: var(--accent); }
  .tag.ok { color: var(--ok); }
  .link { margin: 0.5rem 0; padding: 0.75rem 1rem; border: 2px solid var(--accent); border-radius: 0.625rem;
    font-size: 1.0625rem; font-weight: 700; overflow-wrap: anywhere; }
  .ask { padding: 1rem; border: 2px solid; border-radius: 0.5rem; margin-top: 1rem; }
  .ask h2 { margin-top: 0; }
  .ask button { margin: 0.5rem 0.5rem 0 0; }
`;

const when = (time: number | null, lang: Lang, t: Texts) =>
  time === null ? t.never : new Date(time).toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB', { timeZone: 'UTC' });

const day = (time: number, lang: Lang) =>
  new Date(time).toLocaleDateString(lang === 'de' ? 'de-DE' : 'en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
  });

const COPPER_PER_GOLD = 100;
/** Gold to the copper: 1,234.5 gp at most two places after the point. */
const GOLD_PLACES = 2;
const gold = (copper: number, lang: Lang) =>
  (copper / COPPER_PER_GOLD).toLocaleString(lang === 'de' ? 'de-DE' : 'en-GB', { maximumFractionDigits: GOLD_PLACES });

/** The tag after a player's name: an open invite, or "Joined" once a device signed in. */
function playerTag(player: PlayerRow, lang: Lang, t: Texts): string {
  if (player.invite) return `<span class="tag">${escapeHtml(t.open(day(player.invite, lang)))}</span>`;
  const joined = player.devices > 0 || player.last_seen !== null;
  return joined ? `<span class="tag ok">${t.joined}</span>` : '';
}

// A list, not a table: four columns don't fit a phone. Name first, the numbers on a line below, the buttons beside.
function playerRow(player: PlayerRow, lang: Lang, t: Texts): string {
  const seen = player.last_seen === null ? '' : ` · ${t.lastSeen}: ${when(player.last_seen, lang, t)} UTC`;
  const tag = playerTag(player, lang, t);
  return `<li><div><strong>${escapeHtml(player.name)}</strong> ${tag}<br>
    <span class="muted facts">${t.devices}: ${player.devices} · ${t.characters}: ${player.characters}${seen}</span></div>
    <span><button name="newLink" value="${player.id}">${t.newLink}</button>
    <button name="remove" value="${player.id}">${t.remove}</button></span></li>`;
}

function campaignBox(campaign: CampaignView, group: GroupView, lang: Lang, t: Texts): string {
  const c = campaign.id;
  const gm = `<option value="">${t.nobody}</option>${group.players
    .map((p) => `<option value="${p.id}"${p.id === campaign.gm ? ' selected' : ''}>${escapeHtml(p.name)}</option>`)
    .join('')}`;
  const boxes = group.players
    .map(
      (p) =>
        `<label><input type="checkbox" name="players-${c}" value="${p.id}"${
          campaign.players.includes(p.id) ? ' checked' : ''
        }> ${escapeHtml(p.name)}</label>`,
    )
    .join('');
  return `<div class="campaign"><div class="head"><h3>${escapeHtml(campaign.name)}</h3>
    <span class="muted facts">${escapeHtml(t.lager(campaign.items, gold(campaign.copper, lang)))}</span></div>
    <div class="row"><label>${t.campaign}<input name="name-${c}" value="${escapeHtml(campaign.name)}" maxlength="80"
      autocomplete="off"></label>
    <label>${t.gm}<select name="gm-${c}">${gm}</select></label></div>
    ${group.players.length ? `<fieldset class="boxes"><legend>${t.players}</legend>${boxes}</fieldset>` : ''}
    <div class="row"><button name="saveCampaign" value="${c}">${t.save}</button>
    <button name="removeCampaign" value="${c}">${t.remove}</button></div></div>`;
}

function groupCard(group: GroupView, lang: Lang, t: Texts): string {
  const g = group.id;
  const campaigns = group.campaigns.map((campaign) => campaignBox(campaign, group, lang, t)).join('');
  const joins = group.campaigns
    .map((c) => `<label><input type="checkbox" name="join-${g}" value="${c.id}" checked> ${escapeHtml(c.name)}</label>`)
    .join('');
  const players = group.players.length
    ? `<ul class="players">${group.players.map((p) => playerRow(p, lang, t)).join('')}</ul>
      <p class="muted">${t.newLinkNote}</p>`
    : `<p class="muted">${t.noPlayers}</p>`;
  return `<section class="card"><div class="row" style="margin-top:0">
      <label>${t.group}<input name="groupName-${g}" value="${escapeHtml(group.name)}" maxlength="80" autocomplete="off">
      </label><button name="renameGroup" value="${g}">${t.rename}</button></div>
    ${campaigns}
    <div class="row"><label>${t.newCampaign}<input name="campaignName-${g}" maxlength="80" autocomplete="off"></label>
      <button name="addCampaign" value="${g}">${t.add}</button></div>
    <h3>${t.groupPlayers}</h3>${players}
    <div class="row"><label>${t.newPlayer}<input name="playerName-${g}" maxlength="80" autocomplete="off"></label>
      <button class="primary" name="addPlayer" value="${g}">${t.makeLink}</button></div>
    ${joins ? `<fieldset class="boxes"><legend>${t.joins}</legend>${joins}</fieldset>` : ''}</section>`;
}

/** Git's short commit hash. */
const SHORT_HASH = 7;
const SOURCE = 'https://github.com/Remph/mpmb-web/tree/';

/**
 * Which build runs: the short commit, linked to its source unless the bundle was built from changed
 * files, and when it was built. /health has the same in full.
 */
function buildLine(build: BuildInfo, lang: Lang, t: Texts): string {
  if (!build.commit) return `<p class="muted facts">${t.build}: ${t.unknownBuild}</p>`;
  const [hash = ''] = build.commit.split('-');
  const short = escapeHtml(build.commit.replace(hash, hash.slice(0, SHORT_HASH)));
  const name = build.commit === hash ? `<a href="${SOURCE}${escapeHtml(hash)}">${short}</a>` : short;
  const built = build.built ? `, ${t.builtAt} ${when(Date.parse(build.built), lang, t)} UTC` : '';
  return `<p class="muted facts">${t.build}: ${name}${built}</p>`;
}

/** The whole page. */
export function adminPage(lang: Lang, view: AdminView = {}, build: BuildInfo = BUILD): string {
  const t = TEXT[lang];
  const password = escapeHtml(view.password ?? '');
  const link = view.link
    ? `<section class="card done"><h2>${escapeHtml(t.linkFor(view.link.name))}</h2>
      <p class="link">${escapeHtml(view.link.url)}</p>
      <p>${escapeHtml(t.linkNote(view.link.name, day(view.link.expires, lang)))}</p></section>`
    : '';
  const removing = view.removing;
  const confirm = removing?.kind === 'campaign' ? 'removeCampaignConfirmed' : 'removeConfirmed';
  // A form of its own, with the password hidden in it: Enter in a text box presses its form's first button, and in
  // the main form that would be "Yes, remove" (typing the next name to add would remove this player).
  const ask = removing
    ? `<form method="post" action="/admin" class="ask" role="alert">
      <h2>${escapeHtml(t.removeTitle(removing.name))}</h2>
      <p>${removing.kind === 'player' ? t.removeNote : t.removeCampaignNote}</p>
      <input type="hidden" name="password" value="${password}">
      <button name="${confirm}" value="${removing.id}">${escapeHtml(t.removeYes(removing.name))}</button>
      <button name="action" value="list">${t.cancel}</button></form>`
    : '';
  const groups = view.groups
    ? `${view.groups.map((group) => groupCard(group, lang, t)).join('')}
      <section class="card"><div class="row" style="margin-top:0"><label>${t.newGroup}
        <input name="groupName" maxlength="80" autocomplete="off"></label>
        <button name="action" value="addGroup">${t.add}</button></div></section>`
    : '';
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
    <title>${t.title}</title><style>${STYLE}</style></head><body><h1>${t.title}</h1>
    ${view.message ? `<p class="message" role="alert">${escapeHtml(view.message)}</p>` : ''}${link}${ask}
    <form method="post" action="/admin">
      <div class="row" style="margin-top:0"><label>${t.password}<input type="password" name="password"
        value="${password}" required autocomplete="current-password"></label>
      <button name="action" value="list">${t.show}</button></div>
      ${groups}
    </form>${buildLine(build, lang, t)}</body></html>`;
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

/** Players of another group are dropped: a campaign's players come from its own group. */
async function inGroup(db: Queries, group: number, ids: number[]): Promise<number[]> {
  if (!ids.length) return [];
  const rows = await db.rows<{ id: number }>(
    `SELECT id FROM players WHERE (group_id = ? OR group_id IS NULL) AND id IN (${ids.map(() => '?').join(', ')})`,
    [group, ...ids],
  );
  return rows.map((row) => row.id);
}

type Act = (context: Context, form: URLSearchParams, t: Texts, appUrl: string | null) => Promise<Partial<AdminView>>;

async function inviteView(context: Context, playerId: number, name: string, t: Texts, appUrl: string | null) {
  if (!appUrl) return { message: t.noAppUrl };
  const { token, expires } = await newInvite(context.db, playerId, context.now);
  return { link: { name, url: `${appUrl}#/join/${token}`, expires } };
}

const nameOf = async (db: Queries, table: 'players' | 'campaigns', id: number) =>
  (await db.rows<{ name: string }>(`SELECT name FROM ${table} WHERE id = ?`, [id]))[0]?.name;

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
  saveCampaign: async ({ db }, form, t) => {
    const id = idOf(form.get('saveCampaign'));
    const [campaign] = id
      ? await db.rows<{ group_id: number }>('SELECT group_id FROM campaigns WHERE id = ?', [id])
      : [];
    if (!id || !campaign) return {};
    const name = cleanName(form.get(`name-${id}`), '');
    if (!name) return { message: t.noName };
    const [gm] = await inGroup(db, campaign.group_id, [idOf(form.get(`gm-${id}`)) ?? 0].filter(Boolean));
    const players = await inGroup(db, campaign.group_id, idsOf(form, `players-${id}`));
    await db.transaction(async (tx) => {
      await tx.change('UPDATE campaigns SET name = ?, gm_player_id = ? WHERE id = ?', [name, gm ?? null, id]);
      await tx.change('DELETE FROM campaign_players WHERE campaign_id = ?', [id]);
      await addMembers(
        tx,
        players.map((player) => [id, player]),
      );
    });
    return { message: t.saved(name) };
  },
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
  remove: async ({ db }, form) => {
    const id = idOf(form.get('remove'));
    const name = id ? await nameOf(db, 'players', id) : undefined;
    return id && name !== undefined ? { removing: { kind: 'player', id, name } } : {};
  },
  removeConfirmed: async ({ db }, form, t) => {
    const id = idOf(form.get('removeConfirmed'));
    const name = id ? await nameOf(db, 'players', id) : undefined;
    if (!id || name === undefined) return {};
    // ON DELETE CASCADE (db.ts) takes the player's devices, characters, invite and campaign places along.
    await db.change('DELETE FROM players WHERE id = ?', [id]);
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
