// The guide for new players (design A, Nick picked it 2026-12-08) keeps two of MPMB's pop-ups away from a
// beginner: the Source Selection on a new sheet (the guide's first step asks about books and add-on scripts
// in plain words instead), and the "Changes Requiring Your Attention" reminder after a class, a level or new
// scores (the Build screen says in one line what MPMB filled in). MPMB's real questions ("Ask user": which
// gaming set) still go to the player, because only they can answer them.
import type { DialogElement, DialogReply, DialogView } from './host.ts';

/** MPMB's Source Selection (SourceSelectionDialog), which it opens on a blank sheet. */
export const SOURCES_DIALOG = 'SOURCE SELECTION DIALOG';
/** MPMB's reminder after changes (UpdateSheetDisplay in Functions3.js). */
export const CHANGES_DIALOG = 'CHANGES ALERT DIALOG';

/**
 * The parts of MPMB's Changes dialog, by the item_id of each part's "Don't alert me" check box (MPMB's
 * ChangesDialogSkip keys): experience points, ability scores, hit points, spells, skills, attacks, notes,
 * companions, Wild Shape.
 */
export const CHANGE_KINDS = ['chXP', 'chAS', 'chHP', 'chSP', 'chSK', 'chAT', 'chNO', 'chCO', 'chWS'] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

const isKind = (id: string | undefined): id is ChangeKind => CHANGE_KINDS.includes(id as ChangeKind);

/** The parts a Changes dialog shows, in its order, read from the check boxes MPMB puts under each part. */
export function changeKindsOf(elements: DialogElement[] = []): ChangeKind[] {
  const found: ChangeKind[] = [];
  const walk = (list: DialogElement[]) =>
    list.forEach((element) => {
      if (element.type === 'check_box' && isKind(element.item_id) && !found.includes(element.item_id))
        found.push(element.item_id);
      walk(element.elements ?? []);
    });
  walk(elements);
  return found;
}

/** The Source Selection closed with OK as it is: the free rules (SRD) and any add-on script's sources. */
export const answerSources = (view: DialogView): DialogReply | null =>
  view.description.name === SOURCES_DIALOG ? { type: 'close', result: 'ok', state: view.state } : null;

/**
 * In the guide: MPMB's Changes dialog closed with its "Close" button (as a player would, the "Don't alert me"
 * boxes left as they are), and what it was about. Null for any other dialog: the player answers those.
 */
export function answerChanges(view: DialogView): { reply: DialogReply; kinds: ChangeKind[] } | null {
  if (view.description.name !== CHANGES_DIALOG) return null;
  return {
    reply: { type: 'close', result: 'ok', state: view.state },
    kinds: changeKindsOf(view.description.elements),
  };
}

/** Kinds seen so far plus new ones, each once, in the order they first came. */
export const mergeKinds = (seen: readonly ChangeKind[], more: readonly ChangeKind[]): ChangeKind[] => [
  ...seen,
  ...more.filter((kind, i) => !seen.includes(kind) && more.indexOf(kind) === i),
];

/**
 * A new player's hit points: MPMB keeps the maximum empty until someone picks a method in its Hit Points dialog
 * (the 4th part of the field's submitName). The guide picks "fixed" (MPMB's own option: the full hit die at level
 * 1, the fixed value after), so the maximum follows the class and Constitution without a dialog the player can't
 * judge yet. It stays on the character; the Build screen's Hit points card can change it later.
 */
export const AUTO_HP_SCRIPT = `(function () {
  var field = tDoc.getField("HP Max");
  var settings = field.submitName.split(",");
  settings[3] = "fixed";
  field.submitName = settings.join();
})();`;
