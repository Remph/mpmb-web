// Who drew the icons of the game master's area (icons.ts), the start page's class emblems (src/start/emblems.ts), the
// character sheet's tabs (src/play/sheet-icons.json) and the app's own icon (tools/app-icon.svg), for the credits their
// licence (CC BY 3.0) asks for. In a file of its own: the About window names them without loading the area.
export const ICON_SOURCE = 'https://game-icons.net';
export const ICON_LICENCE = 'https://creativecommons.org/licenses/by/3.0/';
export const ICON_ARTISTS = [
  'Lorc',
  'Delapouite',
  'Skoll',
  'Sbed',
  'Caro Asercion',
  'Carl Olsen',
  'Cathelineau',
  'DarkZaitzev',
  'Lucas',
  'Faithtoken',
] as const;

/** Where the start page's Settings gear (App.svelte) comes from; its MIT licence asks for the author's notice. */
export const GEAR_CREDIT = {
  source: 'https://feathericons.com',
  licence: 'https://github.com/feathericons/feather/blob/main/LICENSE',
  notice: '©\u00a02013-2023 Cole Bemis',
} as const;
