// The service's front page at /, for whoever types its address: what it is, and the way to the app. The app never asks
// for it. It is the admin page's sign-in with a table that is already full: the maker's logo and the class emblems in
// the seats, and at the head, where the password box would be, the button to the app.
//
// The service runs on other people's servers too, so the way to the app is their own APP_URL. Without one the seat
// at the head stays free.
import { ICON_LICENCE, ICON_SOURCE } from '../src/dm/icon-artists.ts';
import EMBLEMS from '../src/start/emblems.json' with { type: 'json' };
import { appUrlOf, buildLine, escapeHtml, freeSeats, head, type Lang } from './admin.ts';
import { BUILD, type BuildInfo } from './build-info.ts';

/** The maker's site, as in the app's credits (src/version.ts, which only the app's own build can load). */
const MAKER_URL = 'https://remph.de';

const TEXT = {
  en: {
    title: 'Sync for MPMB Web',
    note: 'From here, your characters follow you to every device. You play in the app.',
    open: 'Open MPMB Web',
    madeBy: 'MPMB Web is made by',
    iconsBy: 'Icons by',
  },
  de: {
    title: 'Sync für MPMB Web',
    note: 'Von hier aus folgen dir deine Charaktere auf jedes Gerät. Gespielt wird in der App.',
    open: 'MPMB Web öffnen',
    madeBy: 'MPMB Web ist ein Projekt von',
    iconsBy: 'Icons von',
  },
} as const;

/** Who sits at the table beside the maker's logo, which has the first seat: from there on right and left in turn. */
export const SEATED = [
  'paladin',
  'rogue',
  'wizard',
  'bard',
  'cleric',
  'ranger',
  'druid',
  'barbarian',
  'warlock',
  'fighter',
  'monk',
] as const;

/**
 * Who drew their emblems (tools/make-picture-icons.ts) and the tab's die (public/favicon.svg, by Delapouite): the icons'
 * licence asks for the names where they are shown.
 */
export const EMBLEM_ARTISTS = ['Lorc', 'Delapouite', 'Skoll'] as const;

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
  /* The logo's own round ground has the seat's colours (--accent), so it can be smaller than the seat: moon and flame
     are then as large as the emblems. */
  .taken img { display: block; width: 2.625rem; height: 2.625rem; }
  .sign .credit { padding-bottom: 0; }
`;

export function frontPage(lang: Lang, appUrl: string | undefined, build: BuildInfo = BUILD): string {
  const t = TEXT[lang];
  const app = appUrlOf(appUrl);
  const headSeat = app
    ? `<a class="toApp" href="${escapeHtml(app)}">${t.open}</a>`
    : '<div class="toApp free" aria-hidden="true"></div>';
  const logoSeat = `<i class="taken"><picture><source srcset="/logo/dark.svg" media="(prefers-color-scheme: dark)">
    <img src="/logo/light.svg" alt=""></picture></i>`;
  const taken = SEATED.map(
    (key) => `<i class="taken"><svg viewBox="0 0 512 512"><path d="${EMBLEMS[key]}"/></svg></i>`,
  ).join('');
  return `${head(lang, t.title, STYLE)}<body><main class="sign"><div class="top">
    <h1>${t.title}</h1><p>${t.note}</p>${headSeat}</div>
    ${freeSeats(logoSeat + taken)}<div><p class="foot credit">${t.madeBy} <a href="${MAKER_URL}">Remph</a></p>
    <p class="foot credit">${t.iconsBy} ${EMBLEM_ARTISTS.join(', ')}
    (<a href="${ICON_SOURCE}">game-icons.net</a>, <a href="${ICON_LICENCE}">CC BY 3.0</a>)</p>${buildLine(build, lang)}</div></main>
    </body></html>`;
}
