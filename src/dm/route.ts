// The game master's area's places in the address, so a reload opens the same screen:
//   "#/dm"                       the start page's way in, which names no place: the monster list, or on a first evening
//                                the page about the campaign with its first steps (DmView.svelte)
//   "#/dm/monsters"              the monster list
//   "#/dm/session"               the page about the open campaign: its name, party and setting
//   "#/dm/session/about/<part>"  that page with a part of its notes open
//   "#/dm/session/<id>"          a session, with its first part open, or the part named after it ("/<part>")
//   "#/dm/monsters/<id>"         the list with one monster's stat block open
//   "#/dm/new"                   a new monster of the game master's own
//   "#/dm/new/<id>"              a new one, starting as a copy of a monster (an SRD one, to change it)
//   "#/dm/monsters/<id>/edit"    an own monster, changed
//   "#/dm/encounters"            the encounters
//   "#/dm/encounters/<id>"       one encounter open
//   "#/dm/fight"                 the running fight

export type DmPlace =
  | { place: 'session'; session: string | null; part: string | null }
  | { place: 'monsters'; id: string | null }
  | { place: 'new'; from: string | null }
  | { place: 'edit'; id: string }
  | { place: 'encounters'; id: string | null }
  | { place: 'fight' };

/**
 * The monster list: "#/dm", "#/dm/", "#/dm/monsters" and "#/dm/monsters/<id>", or that monster changed
 * ("/edit"). Groups: the monster's id, "edit".
 * Matches "#/dm/monsters/srd%3Awolf" and "#/dm/monsters/own%3Ax/edit"; doesn't match "#/dmx" or "#/character/abc".
 * Try it: https://regex101.com/?regex=%5E%23%5C%2Fdm(%3F%3A%5C%2F%7C%5C%2Fmonsters(%3F%3A%5C%2F(%5B%5E%2F%5D%2B)(%3F%3A%5C%2F(edit))%3F)%3F)%3F%24&testString=%23%2Fdm%2Fmonsters%2Fown%253Ax%2Fedit
 */
const LIST_ROUTE = /^#\/dm(?:\/|\/monsters(?:\/([^/]+)(?:\/(edit))?)?)?$/;

/**
 * A new monster, maybe from a copy: "#/dm/new" and "#/dm/new/<id>". Group: the id copied.
 * Matches "#/dm/new" and "#/dm/new/srd%3Awolf"; doesn't match "#/dm/newer".
 * Try it: https://regex101.com/?regex=%5E%23%5C%2Fdm%5C%2Fnew(%3F%3A%5C%2F(%5B%5E%2F%5D%2B))%3F%24&testString=%23%2Fdm%2Fnew%2Fsrd%253Awolf
 */
const NEW_ROUTE = /^#\/dm\/new(?:\/([^/]+))?$/;

/**
 * The encounters, maybe one open: "#/dm/encounters" and "#/dm/encounters/<id>". Group: the encounter's id.
 * Matches "#/dm/encounters" and "#/dm/encounters/enc%3Aab"; doesn't match "#/dm/encountersx".
 * Try it: https://regex101.com/?regex=%5E%23%5C%2Fdm%5C%2Fencounters(%3F%3A%5C%2F(%5B%5E%2F%5D%2B))%3F%24&testString=%23%2Fdm%2Fencounters%2Fenc%253Aab
 */
const ENCOUNTERS_ROUTE = /^#\/dm\/encounters(?:\/([^/]+))?$/;

/** In the address in place of a session's id: the page about the campaign that is open. */
export const ABOUT = 'about';

/**
 * The page about the campaign, or a session, maybe with one part open. Groups: the session's id, the part's.
 * Matches "#/dm/session", "#/dm/session/sess%3Aab" and "#/dm/session/about/cd"; doesn't match "#/dm/sessions".
 * Try it: https://regex101.com/?regex=%5E%23%5C%2Fdm%5C%2Fsession(%3F%3A%5C%2F(%5B%5E%2F%5D%2B)(%3F%3A%5C%2F(%5B%5E%2F%5D%2B))%3F)%3F%24&testString=%23%2Fdm%2Fsession%2Fsess%253Aab%2Fcd
 */
const SESSION_ROUTE = /^#\/dm\/session(?:\/([^/]+)(?:\/([^/]+))?)?$/;

/** An id from the address; a broken escape ("%") is read as it stands instead of stopping the app. */
function decoded(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** The place an address names, or null when it isn't the game master's area. */
export function dmPlace(hash: string): DmPlace | null {
  const session = SESSION_ROUTE.exec(hash);
  if (session) {
    const [id, part] = [session[1], session[2]].map((found) => (found ? decoded(found) : null));
    return { place: 'session', session: id ?? null, part: part ?? null };
  }
  if (hash === '#/dm/fight') return { place: 'fight' };
  const encounters = ENCOUNTERS_ROUTE.exec(hash);
  if (encounters) return { place: 'encounters', id: encounters[1] ? decoded(encounters[1]) : null };
  const fresh = NEW_ROUTE.exec(hash);
  if (fresh) return { place: 'new', from: fresh[1] ? decoded(fresh[1]) : null };
  const match = LIST_ROUTE.exec(hash);
  if (!match) return null;
  const id = match[1] ? decoded(match[1]) : null;
  if (id && match[2]) return { place: 'edit', id };
  return { place: 'monsters', id };
}

/** Whether an address leads into the area without saying where to. */
export const namesNoPlace = (hash: string): boolean => hash === '#/dm' || hash === '#/dm/';

/** The address of a place. */
export function dmHref(place: DmPlace): string {
  if (place.place === 'session') {
    const ids = place.session ? [place.session, ...(place.part ? [place.part] : [])] : [];
    return ['#/dm/session', ...ids.map(encodeURIComponent)].join('/');
  }
  if (place.place === 'fight') return '#/dm/fight';
  if (place.place === 'encounters')
    return place.id ? `#/dm/encounters/${encodeURIComponent(place.id)}` : '#/dm/encounters';
  if (place.place === 'new') return place.from ? `#/dm/new/${encodeURIComponent(place.from)}` : '#/dm/new';
  if (place.place === 'edit') return `#/dm/monsters/${encodeURIComponent(place.id)}/edit`;
  return place.id ? `#/dm/monsters/${encodeURIComponent(place.id)}` : '#/dm/monsters';
}
