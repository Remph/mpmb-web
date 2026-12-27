// The sync service's front page names the emblems' artists itself (server/front-page.ts): the service's own checks can't
// import the list of who drew what, which belongs to the app's tools.
import { expect, it } from 'vitest';
import { EMBLEM_ARTISTS, frontPage, SEATED } from '../server/front-page.ts';
import { EMBLEMS_DRAWN } from '../tools/make-picture-icons.ts';

it('names everyone who drew an emblem on the front page, and nobody else', () => {
  expect(new Set(EMBLEM_ARTISTS)).toEqual(new Set(SEATED.map((key) => EMBLEMS_DRAWN[key][1])));
  for (const artist of EMBLEM_ARTISTS) expect(frontPage('en', undefined)).toContain(artist);
});
