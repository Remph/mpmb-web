// The words of a turn in MPMB's rules text ("As a Bonus Action, I can …"), found so the print sheet can give each the
// colour of its kind: what a feature costs is seen without reading it. MPMB's texts are English in every language.

export type ActionKind = 'action' | 'bonus' | 'reaction';

/** A piece of the text, and the kind of action it names (null for everything between). */
export interface ActionPiece {
  text: string;
  kind: ActionKind | null;
}

/**
 * "Bonus Action(s)", "Reaction(s)", and an action only where it is spent: "as an Action", "As a Magic action". Not "the
 * Attack action", nor "in action".
 * Try it: https://regex101.com/?regex=%5Cb%28bonus%20actions%3F%29%5Cb%7C%5Cb%28reactions%3F%29%5Cb%7C%28%3F%3C%3D%5Cbas%20an%3F%20%29%28%28%3F%3Amagic%20%29%3Faction%29%5Cb&flags=gi&testString=As%20a%20Bonus%20Action%2C%20as%20an%20action%2C%20the%20Attack%20action%2C%20my%20Reaction
 */
const ACTION_WORDS = /\b(bonus actions?)\b|\b(reactions?)\b|(?<=\bas an? )((?:magic )?action)\b/gi;

export function actionPieces(text: string): ActionPiece[] {
  const pieces: ActionPiece[] = [];
  let at = 0;
  for (const match of text.matchAll(ACTION_WORDS)) {
    if (match.index > at) pieces.push({ text: text.slice(at, match.index), kind: null });
    pieces.push({ text: match[0], kind: match[1] ? 'bonus' : match[2] ? 'reaction' : 'action' });
    at = match.index + match[0].length;
  }
  if (at < text.length) pieces.push({ text: text.slice(at), kind: null });
  return pieces;
}
