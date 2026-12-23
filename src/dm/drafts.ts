// The editor of an own monster holds one draft for each of its stat blocks: the monster itself, then its phases. Each is
// typed as text or in the form, and both describe the same block.
import { newPhaseId } from './file.ts';
import { dataFromForm, formFromData, numberFrom, type FormState } from './form.ts';
import type { Monster, MonsterData, Phase } from './monster.ts';
import { parseStatBlock, statBlockText, templateText } from './parse.ts';
import { blockAt, MAX_PHASE_HP } from './phases.ts';

export type EditMode = 'paste' | 'form';

export interface Draft {
  mode: EditMode;
  text: string;
  form: FormState;
  /** What the text was as the editor opened, to tell whether something was typed. */
  start: string;
  /** What only a phase has; null for the monster itself. */
  phase: PhaseDraft | null;
}

interface PhaseDraft {
  id: string;
  name: string;
  hp: 'stay' | 'full' | 'own';
  /** The number typed for `own`. */
  number: string;
  /**
   * The monster's name when this block was opened or copied. A block that still says it has no name of its own: renaming
   * the monster renames it in every phase.
   */
  follows: string;
}

const draftOf = (text: string, phase: PhaseDraft | null = null): Draft => ({
  mode: 'paste',
  text,
  form: formFromData(parseStatBlock('').monster),
  start: text,
  phase,
});

/** The drafts as the editor opens: the monster from its text, and the phases of an own one that is changed. */
export function draftsOf(start: string, from: Monster | null): Draft[] {
  const phases = (from?.phases ?? []).map((phase, i) =>
    draftOf(statBlockText(blockAt(from!, i)), {
      id: phase.id,
      name: phase.name,
      hp: typeof phase.hp === 'number' ? 'own' : phase.hp,
      number: typeof phase.hp === 'number' ? String(phase.hp) : '',
      follows: from!.name,
    }),
  );
  return [draftOf(start), ...phases];
}

/** The stat block a draft describes. */
export const blockIn = (draft: Draft): MonsterData =>
  draft.mode === 'paste' ? parseStatBlock(draft.text).monster : dataFromForm(draft.form);

/** The draft typed the other way: what is there is carried over. */
export function inMode(draft: Draft, mode: EditMode): Draft {
  if (mode === draft.mode) return draft;
  const block = blockIn(draft);
  return mode === 'form'
    ? { ...draft, mode, form: formFromData(block) }
    : { ...draft, mode, text: statBlockText(block) };
}

/** The name a phase's block has for itself; '' when it goes by the monster's, as it is now or was before a rename. */
function ownName({ follows }: PhaseDraft, block: MonsterData, monsterName: string): string {
  const name = block.name.trim();
  return name === monsterName || name === follows ? '' : name;
}

/** A new phase: a copy of the last block, typed the same way. */
export function nextPhase(drafts: readonly Draft[]): Draft {
  const last = drafts.at(-1)!;
  const monsterName = blockIn(drafts[0]!).name.trim();
  const block = blockIn(last);
  // A phase opened before a rename still says the old name: copied as it is, it would look like a name of its own.
  const name = last.phase ? ownName(last.phase, block, monsterName) || monsterName : block.name;
  const phase = { id: newPhaseId(), name: '', hp: 'stay' as const, number: '', follows: monsterName };
  return inMode(draftOf(statBlockText({ ...block, name }), phase), last.mode);
}

/** The hit points typed for a phase; null when they should be a number and aren't one. */
export function phaseHp({ hp, number }: PhaseDraft): Phase['hp'] | null {
  if (hp !== 'own') return hp;
  const typed = numberFrom(number);
  return typed !== null && typed >= 1 && typed <= MAX_PHASE_HP ? typed : null;
}

/** The monster all drafts describe together. A phase whose number is missing leaves the hit points as they are. */
export function monsterFrom(drafts: readonly Draft[], id: string): Monster {
  const first = blockIn(drafts[0]!);
  const block = { ...first, name: first.name.trim() };
  const phases = drafts.flatMap((draft): Phase[] => {
    if (!draft.phase) return [];
    const own = blockIn(draft);
    return [
      {
        id: draft.phase.id,
        name: draft.phase.name.trim(),
        hp: phaseHp(draft.phase) ?? 'stay',
        block: { ...own, name: ownName(draft.phase, own, block.name) },
      },
    ];
  });
  return { ...block, id, source: 'own', ...(phases.length ? { phases } : {}) };
}

/** Typed or pasted into one draft since it was opened or copied. The template alone is nothing typed. */
function isTyped(draft: Draft): boolean {
  const read = statBlockText(parseStatBlock(draft.start).monster);
  if (draft.mode === 'form') return statBlockText(blockIn(draft)) !== read;
  return ![draft.start, read, templateText()].some((known) => known.trim() === draft.text.trim());
}

/** Something that isn't kept yet: a stat block typed in, a phase added or taken out, or its name or hit points changed. */
export function isChanged(drafts: readonly Draft[], opened: readonly Draft[]): boolean {
  const phases = (all: readonly Draft[]) => JSON.stringify(all.map((draft) => draft.phase));
  return drafts.some(isTyped) || phases(drafts) !== phases(opened);
}
