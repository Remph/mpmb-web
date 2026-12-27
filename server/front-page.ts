// The service's front page at /, for whoever types its address: what it is, and the way to the app. The app never asks
// for it. It is the admin page's sign-in with a table that is already full: a class emblem in every seat, and at the
// head, where the password box would be, the button to the app.
//
// The service runs on other people's servers too, so the way to the app is their own APP_URL. Without one the seat
// at the head stays free.
import { ICON_LICENCE, ICON_SOURCE } from '../src/dm/icon-artists.ts';
import EMBLEMS from '../src/start/emblems.json' with { type: 'json' };
import { ADMIN_HEADERS, appUrlOf, buildLine, escapeHtml, freeSeats, head, type Lang } from './admin.ts';
import { BUILD, type BuildInfo } from './build-info.ts';

/** The admin page's rules, and the logo from the service itself. */
export const FRONT_HEADERS = {
  ...ADMIN_HEADERS,
  'Content-Security-Policy': `${ADMIN_HEADERS['Content-Security-Policy']}; img-src 'self'`,
};

/** The maker's site, as in the app's credits (src/version.ts, which only the app's own build can load). */
const MAKER_URL = 'https://remph.de';

const TEXT = {
  en: {
    title: 'Sync for MPMB Web',
    note: 'From here, your characters follow you to every device. You play in the app.',
    open: 'Open MPMB Web',
    madeBy: 'MPMB Web is made by',
    emblemsBy: 'Class emblems by',
  },
  de: {
    title: 'Sync für MPMB Web',
    note: 'Von hier aus folgen dir deine Charaktere auf jedes Gerät. Gespielt wird in der App.',
    open: 'MPMB Web öffnen',
    madeBy: 'MPMB Web ist ein Projekt von',
    emblemsBy: 'Klassenzeichen von',
  },
} as const;

/** Who sits at the table, from its head down, left and right in turn. */
export const SEATED = [
  'paladin',
  'wizard',
  'rogue',
  'cleric',
  'bard',
  'druid',
  'ranger',
  'warlock',
  'barbarian',
  'sorcerer',
  'fighter',
  'monk',
] as const;

/** Who drew their emblems (tools/make-picture-icons.ts): the icons' licence asks for the names where they are shown. */
export const EMBLEM_ARTISTS = ['Lorc', 'Delapouite', 'Skoll', 'Carl Olsen'] as const;

const STYLE = `
  .sign .top { position: relative; z-index: 1; display: grid; justify-items: center; width: 100%; }
  .sign .top h1 { text-wrap: balance; }
  .sign .top > p { max-width: 26rem; margin-top: .5rem; color: var(--ink-muted); text-wrap: balance; }
  .toApp { display: flex; align-items: center; justify-content: center; width: min(100%, 21rem); min-height: 3.5rem;
    margin-top: clamp(1rem, 4vh, 2rem); border-radius: 999px; background: var(--accent); color: var(--on-accent);
    font-size: 1.125rem; font-weight: 700; text-decoration: none; box-shadow: 0 .5rem 1.5rem rgb(12 6 28 / 20%); }
  a.toApp:hover { filter: brightness(1.1); }
  .toApp.free { border: 2px dashed var(--accent); background: var(--paper); box-shadow: none; }
  .freeSeats .taken { display: grid; place-items: center; border: 0; background: var(--accent); }
  .taken svg { width: 1.875rem; fill: var(--on-accent); }
  .madeBy { display: flex; align-items: center; justify-content: center; gap: .875rem; margin-top: .5rem;
    text-align: start; }
  .madeBy img { display: block; width: auto; height: 3rem; }
  .madeBy a { display: inline-block; margin: -.75rem 0; padding: .75rem 0; color: var(--accent); font-weight: 700; }
  .sign .credit { padding-bottom: 0; }
`;

export function frontPage(lang: Lang, appUrl: string | undefined, build: BuildInfo = BUILD): string {
  const t = TEXT[lang];
  const app = appUrlOf(appUrl);
  const headSeat = app
    ? `<a class="toApp" href="${escapeHtml(app)}">${t.open}</a>`
    : '<div class="toApp free" aria-hidden="true"></div>';
  const taken = SEATED.map(
    (key) => `<i class="taken"><svg viewBox="0 0 512 512"><path d="${EMBLEMS[key]}"/></svg></i>`,
  ).join('');
  return `${head(lang, t.title, STYLE)}<body><main class="sign"><div class="top">
    <h1>${t.title}</h1><p>${t.note}</p>${headSeat}</div>
    ${freeSeats(taken)}<div><p class="madeBy"><picture><source srcset="/logo/dark.svg" media="(prefers-color-scheme: dark)">
    <img src="/logo/light.svg" width="323" height="383" alt=""></picture>
    <span>${t.madeBy} <a href="${MAKER_URL}">Remph</a></span></p>
    <p class="foot credit">${t.emblemsBy} ${EMBLEM_ARTISTS.join(', ')}
    (<a href="${ICON_SOURCE}">game-icons.net</a>, <a href="${ICON_LICENCE}">CC BY 3.0</a>)</p>${buildLine(build, lang)}</div></main>
    </body></html>`;
}
