<!--
  The two ways to drink a healing potion: an action heals the full value, a bonus action rolls. The window is the
  confirmation, so a stray tap on Drink never drinks.
-->
<script module lang="ts">
  import type { Potion } from '../../play/potions.ts';

  export interface Drinking {
    name: string;
    potion: Potion;
    /** The gear row's count field and how many there are; null for a magic item (no count). */
    amountField: string | null;
    amount: number | null;
    /** The Drink button: the card hands the focus back to it. */
    from: HTMLElement;
  }
</script>

<script lang="ts">
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import type { Step } from '../../session.svelte.ts';
  import { formulaText, rollFormula } from '../../dice/dice.ts';
  import Modal from '../../popups/Modal.svelte';
  import { dice } from '../../play/dice.svelte.ts';
  import { fullValue, healing, leastValue, unchangedSince } from '../../play/potions.ts';
  import { readHitPoints } from '../../play/read.ts';
  import { maxNow } from '../../play/rules.ts';
  import type { FieldViews } from '../../worker/views.ts';

  interface Props {
    drinking: Drinking | null;
    fields: FieldViews;
    disabled: boolean;
    change: (steps: Step[]) => void;
    t: Texts;
  }

  let { drinking = $bindable(), fields, disabled, change, t }: Props = $props();

  const hp = $derived(readHitPoints(fields));
  const hpTop = $derived(maxNow(hp) ?? 0);
  const hpNow = $derived(hp.current ?? hpTop);

  /**
   * Drinks the potion: an action heals the full value, a bonus action rolls (the group's house rule). The healing
   * and one potion fewer go to the sheet at once; the dice card shows what happened and offers Undo.
   */
  function drink(how: 'action' | 'bonus') {
    const open = drinking;
    if (!open) return;
    drinking = null;
    const { formula } = open.potion;
    const roll = how === 'bonus' ? rollFormula(formula) : null;
    // Never below 0, like fullValue: a homebrew formula with a minus must not hurt.
    const total = roll ? Math.max(0, roll.total) : fullValue(formula);
    const healed = healing(fields, total);
    const counted = open.amountField !== null && open.amount !== null && open.amount > 0;
    const left = counted ? (open.amount ?? 1) - 1 : null;
    const count: Step[] = counted && open.amountField ? [{ edit: open.amountField, text: String(left) }] : [];
    const back: Step[] = counted && open.amountField ? [{ edit: open.amountField, text: String(open.amount) }] : [];
    const after = counted && open.amountField && left !== null ? { field: open.amountField, left } : null;
    change([...healed.edits, ...healed.clicks.map((click) => ({ click })), ...count]);
    dice.heal(
      {
        name: open.name,
        how,
        formula,
        roll,
        total,
        hp: healed.current,
        max: hpTop,
        left,
        undo: () => change([...healed.undo.edits, ...healed.undo.clicks.map((click) => ({ click })), ...back]),
        // Reads the `fields` prop, so the card's Undo goes away as soon as anything else changes the sheet.
        canUndo: () => unchangedSince(fields, { hp: healed.after, count: after, unticked: healed.clicks }),
      },
      { from: open.from },
    );
  }
</script>

{#if drinking}
  {const potion = $derived(drinking.potion)}
  {const formula = $derived(formulaText(potion.formula))}
  <Modal title={drinking.name} onescape={() => (drinking = null)} closeLabel={t.close}>
    <p class="heals">
      {[
        fill(t.potionHeals, { formula }),
        drinking.amount === null ? '' : fill(t.potionLeft, { count: drinking.amount }),
        fill(t.potionHpNow, { hp: hpNow, max: hpTop }),
      ]
        .filter(Boolean)
        .join(' · ')}
    </p>
    <div class="choices">
      <button type="button" class="boxed choice main" {disabled} onclick={() => drink('action')}>
        <span class="k">{fullValue(potion.formula)}</span>
        <b>{t.potionAction}</b>
        <small>{fill(t.potionActionLine, { value: fullValue(potion.formula) })}</small>
      </button>
      <button type="button" class="boxed choice" {disabled} onclick={() => drink('bonus')}>
        <span class="k">{formula}</span>
        <b>{t.potionBonus}</b>
        <small>
          {fill(t.potionBonusLine, {
            formula,
            least: leastValue(potion.formula),
            full: fullValue(potion.formula),
          })}
        </small>
      </button>
    </div>
    {#if drinking.amountField}<p class="hint">{t.potionCountHint}</p>{/if}
  </Modal>
{/if}

<style>
  .hint {
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .heals {
    margin: 0 0 0.875rem;
    color: var(--ink-muted);
  }

  .choices {
    display: grid;
    gap: 0.5rem;
  }

  .choice {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    column-gap: 0.75rem;
    min-height: 56px;
    padding: 0.5rem 0.875rem;
    border: 1px solid var(--line);
    border-radius: 0.625rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    text-align: left;
  }

  .choice .k {
    grid-row: span 2;
    display: grid;
    place-items: center;
    min-width: 3.25rem;
    height: 2.5rem;
    padding: 0 0.5rem;
    border-radius: 0.5rem;
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }

  .choice small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .choice.main {
    border-color: var(--accent);
  }

  .choice.main .k {
    background: var(--accent);
    color: var(--on-accent);
    font-size: 1.25rem;
  }

  .choices + .hint {
    margin-top: 0.75rem;
  }
</style>
