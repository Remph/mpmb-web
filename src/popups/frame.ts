// MPMB's own windows in the app's frame (finding 08 of UI review 5, Nick picked B on 2026-12-11). Every MPMB dialog
// gets an eyebrow ("MPMB asks"), MPMB's first bold line as its title, plain digits for MPMB's maths digits, and no
// "[ESC] key" advice. The two windows a newcomer meets first, the language question and the Changes alert at a level
// up, get the app's own words on top. Only the drawing changes: MPMB's scripts stay as they are, every element keeps
// its item_id (the worker's handlers answer to those), and anything this file doesn't recognise falls back to the
// frame alone, so a new MPMB version that changes its texts shows MPMB's words, never wrong ones.
import type { DialogDescription, DialogElement, DialogState } from '../engine/host.ts';
import { fill } from '../i18n.ts';
import type { Texts } from '../i18n.ts';
import { acrobatLabel, dialogTitle } from './labels.ts';

/**
 * The app's own words in an element's text: the page draws element texts as Acrobat does, where one "&" marks a
 * keyboard shortcut and is dropped ("Skills & languages" showed as "Skills  languages"), so "&" goes in as "&&".
 */
const own = (text: string): string => text.split('&').join('&&');

/**
 * MPMB writes numbers in Unicode's "mathematical bold" digits (its toUni, for bold inside plain text); the app's
 * fonts have none, so they showed in a serif fallback. U+1D7CE to U+1D7FF are five runs of 0-9 (bold, double-struck,
 * sans, sans bold, monospace).
 * Try it: https://regex101.com/?regex=%5B%5Cu%7B1D7CE%7D-%5Cu%7B1D7FF%7D%5D&flags=gu&testString=%F0%9D%9F%91%F0%9D%9F%8E%F0%9D%9F%8E%20XP
 */
const MATHS_DIGIT = /[\u{1D7CE}-\u{1D7FF}]/gu;
const FIRST_MATHS_DIGIT = 0x1d7ce;
const DIGITS = 10;

/**
 * The same for its letters: bold, italic and bold italic A-Z and a-z run from U+1D400 to U+1D49B, 52 letters each
 * (italic's h is U+210E, outside the run). Plain letters lose the emphasis, but read in the app's font.
 * Try it: https://regex101.com/?regex=%5B%5Cu%7B1D400%7D-%5Cu%7B1D49B%7D%5Cu%7B210E%7D%5D&flags=gu&testString=%F0%9D%90%81%F0%9D%90%9A%F0%9D%90%9C%F0%9D%90%A4%20Back
 */
const MATHS_LETTER = /[\u{1D400}-\u{1D49B}\u{210E}]/gu;
const FIRST_MATHS_LETTER = 0x1d400;
const ITALIC_H = 0x210e;
const LETTERS = 26;

const plainLetter = (letter: string): string => {
  const code = letter.codePointAt(0) ?? FIRST_MATHS_LETTER;
  if (code === ITALIC_H) return 'h';
  const at = (code - FIRST_MATHS_LETTER) % (LETTERS * 2);
  return at < LETTERS
    ? String.fromCharCode('A'.charCodeAt(0) + at)
    : String.fromCharCode('a'.charCodeAt(0) + at - LETTERS);
};

/** MPMB's maths digits and letters as plain ones. */
export const plainDigits = (text: string): string =>
  text
    .replace(MATHS_DIGIT, (digit) => String(((digit.codePointAt(0) ?? FIRST_MATHS_DIGIT) - FIRST_MATHS_DIGIT) % DIGITS))
    .replace(MATHS_LETTER, plainLetter);

/**
 * MPMB's advice for Acrobat: the app's windows close with Escape and the × anyway. Only the Changes alert says it
 * today ("…its functions.\nYou can always use the [ESC] key to close this dialog.").
 * Try it: https://regex101.com/?regex=%5Cs*You+can+always+use+the+%5C%5BESC%5C%5D+key+to+close+this+dialog%5C.%3F&testString=its+functions.%0AYou+can+always+use+the+%5BESC%5D+key+to+close+this+dialog.
 */
const ESC_ADVICE = /\s*You can always use the \[ESC\] key to close this dialog\.?/g;

/** A text of MPMB's as the app shows it: plain digits, no Escape advice. */
export const mpmbText = (text: string): string => plainDigits(text).replace(ESC_ADVICE, '');

/**
 * MPMB's dialogs whose own name says nothing about the question ("Ask user" holds a species variant, a size, a magic
 * item's form …): these take MPMB's first bold line as their title. Every other dialog names its window well
 * ("Source selection", "Ability scores") and keeps its name.
 */
const NAMELESS = ['ASK USER DIALOG', 'SIMPLE TEXT DIALOG', 'COMPARE DIALOG', 'CHANGES ALERT DIALOG'];

/**
 * A title longer than this is a paragraph, not a title: the dialog keeps its name then. MPMB's headings carry a feat's
 * or item's full name ("Select Spellcasting Ability for Magic Initiate [Wizard] (feat)", 62 letters, which the Sage
 * background brings to every newcomer who picks it), so the limit leaves room for those.
 */
const TITLE_MAX = 120;

export interface Framed {
  /** "MPMB asks" or "MPMB says": whose window it is. */
  eyebrow: string;
  title: string;
  /** A line under the title (the app's own words only). */
  sub: string;
  /** The elements to draw: MPMB's, with texts changed or left out, every item_id kept. */
  elements: DialogElement[];
  /** Which words the window shows: the app's own for the two known windows, MPMB's otherwise. */
  kind: 'frame' | 'language' | 'changes';
  /** Text boxes that show MPMB's reminder ("from Rogue") as a placeholder instead of a value, by item_id. */
  placeholders: Record<string, string>;
}

/** Every element of a tree, depth first. */
const walk = (elements: DialogElement[] = []): DialogElement[] =>
  elements.flatMap((element) => [element, ...walk(element.elements)]);

const textOf = (element: DialogElement | undefined): string =>
  typeof element?.name === 'string' ? mpmbText(element.name).trim() : '';

/**
 * A copy of the tree with each element passed through `change`, children first. `change` gets the copy and the
 * original, so callers can find an element they picked out of the original tree.
 */
function mapTree(
  elements: DialogElement[],
  change: (element: DialogElement, original: DialogElement) => DialogElement | null,
): DialogElement[] {
  return elements.flatMap((element) => {
    const children = element.elements ? { elements: mapTree(element.elements, change) } : {};
    const changed = change({ ...element, ...children }, element);
    return changed ? [changed] : [];
  });
}

/** The keys that hold an element's visible text: its name, and the closing buttons' names. */
const NAME_KEYS = ['name', 'ok_name', 'cancel_name', 'other_name'];

/** MPMB's texts with plain digits and without the Escape advice; buttons and check boxes too. */
const plainTree = (elements: DialogElement[]): DialogElement[] =>
  mapTree(elements, (element) => ({
    ...element,
    ...Object.fromEntries(
      NAME_KEYS.filter((key) => typeof element[key] === 'string').map((key) => [key, mpmbText(String(element[key]))]),
    ),
  }));

/**
 * The frame for any MPMB window: "MPMB asks" over the title. A dialog whose own name says nothing (NAMELESS) gets its
 * first text as the title when that is a short bold line ("Select Size Category for Halfling").
 */
function frame(description: DialogDescription, t: Texts, says: boolean): Framed {
  const elements = plainTree(description.elements ?? []);
  const first = walk(elements).filter((e) => e.type === 'static_text')[0];
  const firstText = textOf(first);
  const titled =
    NAMELESS.includes(String(description.name ?? '')) &&
    first !== undefined &&
    (first.bold === true || first.font === 'heading' || first.font === 'title') &&
    firstText !== '' &&
    firstText.length <= TITLE_MAX &&
    !firstText.includes('\n');
  return {
    eyebrow: says ? t.mpmbSays : t.mpmbAsks,
    title: titled ? acrobatLabel(firstText) : dialogTitle(String(description.name ?? '')),
    sub: '',
    elements: titled ? mapTree(elements, (e, original) => (original === first ? null : e)) : elements,
    kind: 'frame',
    placeholders: {},
  };
}

const byId = (elements: DialogElement[], id: string): DialogElement | undefined =>
  walk(elements).filter((e) => e.item_id === id)[0];

/**
 * MPMB's language question (AskUserOptions in Functions2.js: "Select proficiencies", Regarding: Languages, Gained
 * from: Rogue: Thieves' Cant, one text box per language holding MPMB's reminder "from Rogue"). The box shows the
 * reminder as a placeholder: left empty, MPMB keeps the reminder, as Acrobat does, and the Skills step counts it as
 * still to pick.
 * MPMB's own name for the box's default: "from <source>", "(1/2)" when it asks for two.
 * Try it: https://regex101.com/?regex=%5Efrom+.%2B&testString=from+Rogue+%281%2F2%29
 */
const REMINDER = /^from .+/;
/**
 * AskUserOptions' text boxes: "r000", "r001"; not its warnings "t000" or texts "txt1".
 * Try it: https://regex101.com/?regex=%5Er%5Cd%7B3%7D%24&testString=r000
 */
const BOX_ID = /^r\d{3}$/;
/**
 * MPMB's line of the languages known so far: matches "Currently already known: Common and Thieves' Cant." (the list
 * is the group), not "You can always change what you set here".
 * Try it: https://regex101.com/?regex=%5ECurrently+already+known%3A+%28.%2A%29%5C.%24&flags=s&testString=Currently+already+known%3A+Common+and+Thieves%27+Cant.
 */
const KNOWN = /^Currently already known: (.*)\.$/s;
/**
 * Where MPMB's English list of known languages splits: "Common, Elvish, and Thieves' Cant" or "Common and Elvish",
 * so the list reads "Common und Elvish" in German. Matches ", ", ", and " and " and "; not "Halfling".
 * Try it: https://regex101.com/?regex=%2C%3F+and+%7C%2C+&flags=g&testString=Common%2C+Elvish%2C+and+Thieves%27+Cant
 */
const LIST_SPLIT = /,? and |, /;
/** The box's width in Acrobat's characters: a long language name ("Primordial (Auran)") fits. */
const BOX_CHARS = 40;

function languageWords(
  description: DialogDescription,
  state: DialogState,
  placeholders: Record<string, string>,
  t: Texts,
): Framed | null {
  const elements = description.elements ?? [];
  if (description.name !== 'ASK USER DIALOG' || textOf(byId(elements, 'txt1')) !== 'Languages') return null;
  const boxes = walk(elements).filter((e) => e.type === 'edit_text' && BOX_ID.test(e.item_id ?? ''));
  const source = textOf(byId(elements, 'txt3'));
  if (!boxes.length || !source) return null;
  const list = new Intl.ListFormat(t.locale, { type: 'conjunction' });
  const knownList = KNOWN.exec(textOf(byId(elements, 'txtO')))?.[1] ?? '';
  const known = knownList ? list.format(knownList.split(LIST_SPLIT)) : '';
  const many = boxes.length > 1;
  const shown: DialogElement[] = boxes.flatMap((box, i) => {
    const id = box.item_id ?? '';
    const label = many ? fill(t.langAskFieldN, { n: String(i + 1) }) : t.langAskField;
    const warning = `t${id.slice(1)}`;
    return [
      {
        type: 'view',
        alignment: 'align_fill',
        elements: [
          { type: 'static_text', name: own(label), bold: true },
          {
            type: 'edit_text',
            item_id: id,
            name: own(label),
            placeholder: placeholders[id] ?? '',
            char_width: BOX_CHARS,
          },
          { type: 'static_text', item_id: warning, name: own(t.langAskKnownAlready) },
        ],
      },
    ];
  });
  const typed = boxes
    .map((box) => String(state[box.item_id ?? ''] ?? '').trim())
    .filter((value) => value !== '' && !REMINDER.test(value));
  return {
    eyebrow: t.mpmbAsks,
    title: many ? fill(t.langAskTitleN, { n: String(boxes.length) }) : t.langAskTitle,
    sub: many
      ? fill(t.langAskFromN, { source: acrobatLabel(source), n: String(boxes.length) })
      : fill(t.langAskFrom, { source: acrobatLabel(source) }),
    elements: [
      ...shown,
      ...(known ? [{ type: 'static_text', name: fill(own(t.langAskKnown), { known }) }] : []),
      { type: 'static_text', name: own(t.langAskLater), font: 'palette' },
      {
        type: 'ok',
        ok_name: own(typed.length ? fill(t.langAskAdd, { names: list.format(typed) }) : t.langAskLaterButton),
      },
    ],
    kind: 'language',
    placeholders,
  };
}

/**
 * MPMB's numbers in the XP and HP parts of the Changes alert (Functions3.js), after plainDigits.
 * Try them: https://regex101.com/?regex=experience+points+%5C%28%28%5Cd%2B%29%5C%29.%2A%3Fcurrent+level+%5C%28%28%5Cd%2B%29%5C%29.%2A%3Frequires+%28%5Cd%2B%29&flags=s&testString=The+current+amount+of+experience+points+%280%29+are+not+enough+to+attain+the+current+level+%282%29%2C+as+that+requires+300+experience+points.
 * and https://regex101.com/?regex=changed+from+%28%5Cd%2B%29+to+%28%5Cd%2B%29&testString=Maximum+Hit+Points+have+been+changed+from+10+to+17.
 */
const XP_NUMBERS = /experience points \((\d+)\).*?current level \((\d+)\).*?requires (\d+)/s;
const HP_NUMBERS = /changed from (\d+) to (\d+)/;
/**
 * The XP to go back to, from MPMB's button: matches "Change XP back to 0" (the 0), not "Change XP".
 * Try it: https://regex101.com/?regex=Change+XP+back+to+%28%5Cd%2B%29&testString=Change+XP+back+to+0
 */
const XP_BACK = /Change XP back to (\d+)/;

/** The elements without Acrobat's fixed widths: they fill the window instead. */
const unsized = (elements: DialogElement[] = []): DialogElement[] =>
  mapTree(elements, (e) => ({ ...e, width: undefined, char_width: undefined }));

/** The Changes alert's parts the app words itself, by their check box's item_id; the others keep MPMB's words. */
function changesWords(description: DialogDescription, t: Texts): Framed | null {
  const plain = plainTree(description.elements ?? []);
  if (description.name !== 'CHANGES ALERT DIALOG' || !byId(plain, 'Hea0')) return null;
  const parts = walk(plain).filter((e) => e.type === 'cluster');
  const ownPart = (cluster: DialogElement): DialogElement => {
    const has = (id: string) => byId(cluster.elements ?? [], id) !== undefined;
    const text = walk(cluster.elements).filter((e) => e.type === 'static_text')[0];
    const said = textOf(text);
    const words = (heading: string, line: string, buttons: Record<string, string>, mute: string): DialogElement => ({
      ...mapTree([cluster], (e, original) => {
        if (original === cluster) return e;
        if (original === text) return { ...e, name: own(line), width: undefined };
        const button = e.type === 'button' ? buttons[e.item_id ?? ''] : undefined;
        if (button) return { ...e, name: own(button) };
        if (e.type === 'check_box') return { ...e, name: own(mute) };
        return { ...e, width: undefined };
      })[0],
      name: own(heading),
      width: undefined,
    });
    if (has('chXP')) {
      const xp = XP_NUMBERS.exec(said);
      const [was, level, now] = xp ? [xp[1] ?? '', xp[2] ?? '', xp[3] ?? ''] : ['', '', ''];
      const back = XP_BACK.exec(textOf(byId(cluster.elements ?? [], 'bXPo')))?.[1] ?? was;
      return xp
        ? words(
            t.changesXP,
            fill(t.changesXPLine, { now, was, level }),
            { bXPo: fill(t.changesXPBack, { xp: back }) },
            t.changesXPMute,
          )
        : cluster;
    }
    if (has('chHP')) {
      const hp = HP_NUMBERS.exec(said);
      const line = hp ? fill(t.changesHPLine, { was: hp[1] ?? '', now: hp[2] ?? '' }) : t.changesHPDice;
      return words(t.changesHP, line, { bHPc: t.changesHPSee }, t.changesHPMute);
    }
    return cluster;
  };
  const elements = mapTree(plain, (e) => {
    // The title and MPMB's explanation (with "has effected" and the Escape advice) go to the window's header.
    if (e.item_id === 'Hea0' || e.item_id === 'txt0') return null;
    // Every part as wide as the window: MPMB's 500 points left half of it empty.
    if (e.type === 'cluster') {
      const part = ownPart(e);
      return { ...part, width: undefined, elements: unsized(part.elements) };
    }
    if (e.type === 'ok' && e.item_id === 'CLOS') return { ...e, ok_name: own(t.dlgDone) };
    return e;
  });
  return {
    eyebrow: t.mpmbSays,
    title: t.changesTitle,
    sub: parts.length === 1 ? t.changesSubOne : fill(t.changesSub, { n: String(parts.length) }),
    elements,
    kind: 'changes',
    placeholders: {},
  };
}

/**
 * The window as the app draws it. `placeholders` holds MPMB's reminders taken out of the text boxes (DialogPopUp
 * keeps them between the dialog's views); `state` is the player's input, for the language question's button.
 */
export function frameDialog(
  description: DialogDescription,
  state: DialogState,
  placeholders: Record<string, string>,
  t: Texts,
): Framed {
  return (
    languageWords(description, state, placeholders, t) ??
    changesWords(description, t) ??
    frame(description, t, description.name === 'CHANGES ALERT DIALOG')
  );
}

/**
 * The language question's reminders ("from Rogue"), taken out of the boxes the first time the dialog shows: the box
 * starts empty, the reminder shows as its placeholder. Empty boxes go back to MPMB as they are; its commit then keeps
 * the reminder (`theResult ? theResult : this.subj[i]`), as in Acrobat when the player leaves it.
 */
export function takeReminders(description: DialogDescription, state: DialogState): Record<string, string> {
  if (description.name !== 'ASK USER DIALOG' || textOf(byId(description.elements ?? [], 'txt1')) !== 'Languages')
    return {};
  return Object.fromEntries(
    Object.entries(state).filter(
      (entry): entry is [string, string] =>
        BOX_ID.test(entry[0]) && typeof entry[1] === 'string' && REMINDER.test(entry[1]),
    ),
  );
}
