// The invite in the address ("#/join/<token>", from the admin page's link). A link is sent on by chat or mail and
// often picks something up there: the full stop of its sentence, a bracket, a tracking mark, an invisible space. All
// of that must still open the invite window, or the player sees the plain start page and nobody knows why.

/**
 * An invite's address, and its token as far as it goes. Group: the token, a base64url one; empty when it is missing.
 * Matches "#/join/k7Qm2x-V_9" and "#/join/k7Qm2x-V_9.", "#join/k7Qm2x-V_9)" (both without the mark at the end) and
 * "#/join/" (no token); doesn't match "#/joiner", "#/join-us" or "#/character/join".
 * Try it: https://regex101.com/?regex=%5E%23%5C%2F%3Fjoin(%3F!%5B%5Cw-%5D)%5C%2F*(%5B%5Cw-%5D*)&flags=i&testString=%23%2Fjoin%2Fk7Qm2x-V_9.
 */
const JOIN_ROUTE = /^#\/?join(?![\w-])\/*([\w-]*)/i;

/**
 * What chat apps put inside a link: a backslash that keeps "_" from meaning italics, and characters without a shape
 * that say where a long word may wrap (zero width space, soft hyphen; Unicode calls the kind "Cf").
 * Matches the backslash of "V\_9"; doesn't match a letter, "_" or a plain space.
 * Try it: https://regex101.com/?regex=%5B%5C%5C%5Cp%7BCf%7D%5D&flags=gu&testString=k7Qm2x-V%5C_9
 */
const SLIPPED_IN = /[\\\p{Cf}]/gu;

/**
 * The invite token an address holds: '' when it is an invite's address without one (the link was cut), null when it
 * is another place. Only reads what is there: the service alone knows whether the invite is good.
 */
export function inviteOf(hash: string): string | null {
  let plain = hash;
  try {
    plain = decodeURIComponent(hash);
  } catch {
    // Half an escape ("%" at the end): the token before it stands as it is.
  }
  return JOIN_ROUTE.exec(plain.replace(SLIPPED_IN, ''))?.[1] ?? null;
}
