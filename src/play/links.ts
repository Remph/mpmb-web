// Web addresses in notes, to be shown as links. They are cut out before the marks are read (read.ts): an address may
// hold # and *, and "https://5e.tools/bestiary.html#goblin" followed by "#bold#" would turn into bold text and a dead link.

export interface NoteLink {
  href: string;
  /** What is shown: the name the writer gave it, or the address without its "https://". */
  text: string;
  named: boolean;
}

/** Private characters that hold a cut out address's place in the text, with its number between them. */
const OPEN = '\uE000';
const CLOSE = '\uE001';
const PLACES = /\uE000(\d+)\uE001/g;
const place = (n: number): string => `${OPEN}${n}${CLOSE}`;
/** Typed text never holds them; pasted text might. */
const cleaned = (text: string): string => text.replace(/[\uE000\uE001]/g, '');

/**
 * A web address up to the next space, quotation mark or link already cut out (its place would become part of this
 * address, and that link would be gone); addressIn takes off what belongs to the sentence.
 * Matches "https://example.org/a_(b)" and "www.example.org"; doesn't match "example.org".
 * Try it: https://regex101.com/?flags=gi&regex=%5Cb(%3F%3Ahttps%3F%3A%5C%2F%5C%2F%7Cwww%5C.)%5B%5E%5Cs%3C%3E%22%E2%80%9E%E2%80%9C%E2%80%9D%C2%AB%C2%BB%5CuE000%5CuE001%5D%2B&testString=See%20https%3A%2F%2Fexample.org%2Fa_(b).
 */
const ADDRESS = /\b(?:https?:\/\/|www\.)[^\s<>"„“”«»\uE000\uE001]+/gi;

/**
 * A link with a name, whose address may hold pairs of brackets. Groups: the name (empty while the Link button's place
 * for it is not filled in), the address.
 * Matches "[The map](https://example.org/a_(b))"; doesn't match "[40 HP]" or "[The map]()".
 * Try it: https://regex101.com/?flags=gi&regex=%5C%5B(%5B%5E%5B%5C%5D%5Cn%5D*)%5C%5D%5C(((%3F%3Ahttps%3F%3A%5C%2F%5C%2F%7Cwww%5C.)(%3F%3A%5B%5E%5Cs()%5D%7C%5C(%5B%5E%5Cs()%5D*%5C))%2B)%5C)&testString=%5BThe%20map%5D(https%3A%2F%2Fexample.org%2Fa_(b))
 */
const NAMED = /\[([^[\]\n]*)\]\(((?:https?:\/\/|www\.)(?:[^\s()]|\([^\s()]*\))+)\)/gi;

/** What ends the sentence, or a mark around the address, and not the address itself. */
const TRAILING = ".,;:!?…'‘’*#";
const BRACKETS: Record<string, string> = { ')': '(', ']': '[' };

/** The address without what belongs to the sentence around it: "(see https://example.org/a)." */
function addressIn(typed: string): string {
  // Counted once and not for each letter taken off: a long row of brackets would take minutes.
  const count = (sign: string): number => typed.split(sign).length;
  const unpaired: Record<string, number> = { ')': count(')') - count('('), ']': count(']') - count('[') };
  let end = typed.length;
  for (; end > 0; end -= 1) {
    const last = typed.charAt(end - 1);
    if (last in BRACKETS && (unpaired[last] ?? 0) > 0) unpaired[last] = (unpaired[last] ?? 0) - 1;
    else if (!TRAILING.includes(last)) break;
  }
  return typed.slice(0, end);
}

const hrefOf = (address: string): string | null => {
  const href = /^www\./i.test(address) ? `https://${address}` : address;
  try {
    // Not URL.canParse: an iPad on iOS 16 doesn't have it, and would show no notes at all.
    new URL(href);
    return href;
  } catch {
    return null;
  }
};
const shortOf = (address: string): string => address.replace(/^(?:https?:\/\/)?(?:www\.)?/i, '').replace(/\/$/, '');

/** The text with a placeholder for each link, and the links by their number. */
export function cutLinks(text: string): { text: string; links: NoteLink[] } {
  const links: NoteLink[] = [];
  const cut = (link: NoteLink): string => place(links.push(link) - 1);
  return {
    text: cleaned(text)
      .replace(NAMED, (all: string, name: string, address: string) => {
        const href = hrefOf(address);
        // Marks around the name count, those inside of it don't: they may begin or end outside of the link.
        return href ? cut({ href, text: name.replace(/[#*]/g, '').trim() || shortOf(address), named: true }) : all;
      })
      .replace(ADDRESS, (all: string) => {
        const address = addressIn(all);
        const href = hrefOf(address);
        return href ? `${cut({ href, text: shortOf(address), named: false })}${all.slice(address.length)}` : all;
      }),
    links,
  };
}

/** A piece of such a text, in turn plain text and links. */
export const linkPieces = (text: string, links: readonly NoteLink[]): (string | NoteLink)[] =>
  text
    .split(PLACES)
    .map((piece, i) => (i % 2 ? (links[Number(piece)] ?? '') : piece))
    .filter((piece) => piece !== '');

/** The text with a placeholder for each address, for whoever changes the marks around them; withAddresses undoes it. */
export function cutAddresses(text: string): { text: string; addresses: string[] } {
  const addresses: string[] = [];
  const cut = cleaned(text).replace(ADDRESS, (all) => {
    const address = addressIn(all);
    return `${place(addresses.push(address) - 1)}${all.slice(address.length)}`;
  });
  return { text: cut, addresses };
}

export const withAddresses = (text: string, addresses: readonly string[]): string =>
  text.replace(PLACES, (_, n: string) => addresses[Number(n)] ?? '');
