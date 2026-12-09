// The game master's area's places in the address, so a reload opens the same screen: "#/dm" is the monster list,
// "#/dm/monsters/<id>" the list with one monster's stat block open. Later places (encounters, the fight) join here.

export type DmPlace = { place: 'monsters'; id: string | null };

/**
 * The area's address: "#/dm", "#/dm/", "#/dm/monsters" and "#/dm/monsters/<id>". Group: the monster's id.
 * Matches "#/dm/monsters/srd%3Awolf"; doesn't match "#/dmx" or "#/character/abc".
 * Try it: https://regex101.com/?regex=%5E%23%5C%2Fdm(%3F%3A%5C%2F%7C%5C%2Fmonsters(%3F%3A%5C%2F(%5B%5E%2F%5D*))%3F)%3F%24&testString=%23%2Fdm%2Fmonsters%2Fsrd%253Awolf
 */
const DM_ROUTE = /^#\/dm(?:\/|\/monsters(?:\/([^/]*))?)?$/;

/** The place an address names, or null when it isn't the game master's area. */
export function dmPlace(hash: string): DmPlace | null {
  const match = DM_ROUTE.exec(hash);
  if (!match) return null;
  return { place: 'monsters', id: match[1] ? decoded(match[1]) : null };
}

/** An id from the address; a broken escape ("%") is kept as typed rather than throwing in the router. */
function decoded(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** The address of a place. */
export function dmHref(place: DmPlace): string {
  return place.id ? `#/dm/monsters/${encodeURIComponent(place.id)}` : '#/dm';
}
