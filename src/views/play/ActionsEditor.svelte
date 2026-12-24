<!--
  The Actions card's Edit mode, built like the Attacks card's: every action row of the sheet by kind. A row typed by
  hand gets a name box and Remove; a row MPMB filled from a feature gets Hide (src/play/action-edit.ts says why);
  each kind gets "+ Own". A name box applies when the player leaves it, like the Attacks card's.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import { clearPress, isHidden, readActionRows, renameSteps } from '../../play/action-edit.ts';
  import type { ActionKind, ActionRow, HiddenAction } from '../../play/action-edit.ts';
  import { actionItem } from '../../play/actions.ts';
  import type { Step } from '../../session.svelte.ts';
  import { appliesOnLeaving, typing } from '../../typed.svelte.ts';
  import type { FieldViews } from '../../worker/views.ts';

  interface Props {
    fields: FieldViews;
    hidden: HiddenAction[];
    disabled: boolean;
    change: (steps: Step[]) => void;
    /** Picks an item of the menu that a button of MPMB's shows (CharacterView: session.pick). */
    pick: (field: string, answer: string) => Promise<void>;
    onhide: (kind: ActionKind, text: string, hide: boolean) => void;
    ondone: () => void;
    t: Texts;
  }

  let { fields, hidden, disabled, change, pick, onhide, ondone, t }: Props = $props();

  let list: HTMLElement | undefined = $state();
  const kinds = $derived(readActionRows(fields));
  const KIND_LABEL = $derived<Record<ActionKind, string>>({
    action: t.action,
    bonus: t.bonusAction,
    reaction: t.reaction,
  });
  const OWN_LABEL = $derived<Record<ActionKind, string>>({
    action: t.actionEditOwnAction,
    bonus: t.actionEditOwnBonus,
    reaction: t.actionEditOwnReaction,
  });

  const hiddenRow = (kind: ActionKind, row: ActionRow): boolean => isHidden(hidden, kind, actionItem(row.text));

  /** A name box the player left: an empty one removes the row, as emptying it in the PDF does. */
  function rename(row: ActionRow, typed: string): boolean {
    if (!typed.trim()) {
      remove(row);
      return true;
    }
    const steps = renameSteps(fields, row.field, typed);
    if (steps.length) change(steps);
    return steps.length > 0;
  }

  function remove(row: ActionRow) {
    const press = clearPress(row.field);
    void pick(press.field, press.answer);
  }

  /** "+ Own": a name in the kind's first empty row, selected so typing replaces it. */
  async function addOwn(field: string) {
    change(renameSteps(fields, field, t.actionEditOwnName));
    await tick();
    const input = list?.querySelector<HTMLInputElement>(`[data-field="${field}"] input`);
    input?.focus();
    input?.select();
  }

  /** Leaving with a box still focused: blur it first, so what was typed applies (like the Attacks card's). */
  function done() {
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    ondone();
  }
</script>

<p class="hint">{t.actionEditHint}</p>
<div class="kinds" bind:this={list}>
  {#each kinds as { kind, rows, empty } (kind)}
    <section class="kind {kind}" aria-label={KIND_LABEL[kind]}>
      <h3>{KIND_LABEL[kind]}</h3>
      {#if !rows.length}<p class="none">{t.actionEditNone}</p>{/if}
      <ul>
        {#each rows as row (row.field)}
          {const isHid = $derived(hiddenRow(kind, row))}
          <li class="row" data-field={row.field}>
            {#if row.from.length}
              <span class={['name', { hid: isHid }]}>{row.text}</span>
              <button
                type="button"
                aria-label={fill(isHid ? t.actionEditShowOf : t.actionEditHideOf, { name: row.text })}
                {disabled}
                onclick={() => onhide(kind, row.text, !isHid)}
              >
                {isHid ? t.actionEditShow : t.actionEditHide}
              </button>
              <span class="line">
                {fill(isHid ? t.actionEditHidden : t.actionEditFrom, { from: row.from.join(', ') })}
              </span>
            {:else}
              <input
                aria-label={fill(t.actionEditName, { name: row.text })}
                {disabled}
                {@attach appliesOnLeaving(
                  () => row.text,
                  (typed) => rename(row, typed),
                )}
              />
              <button
                type="button"
                aria-label={fill(t.actionEditRemoveOf, { name: row.text })}
                {disabled}
                onclick={() => {
                  // On an iPad the tap leaves the cursor in the box: applied only as the box goes, what was typed there
                  // would bring the row back.
                  typing.flush();
                  remove(row);
                }}
              >
                {t.actionEditRemove}
              </button>
              <span class="line typed">{t.actionEditTyped}</span>
            {/if}
          </li>
        {/each}
      </ul>
      {#if empty}
        {const field = $derived(empty)}
        <button type="button" class="own plus flush" {disabled} onclick={() => void addOwn(field)}>
          {OWN_LABEL[kind]}
        </button>
      {/if}
    </section>
  {/each}
</div>
<div class="foot">
  <button type="button" class="primary done" onclick={done}>{t.actionEditDone}</button>
</div>

<style>
  .hint {
    margin: 0 0 0.5rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .kind {
    --k: var(--stat-prof);
    padding: 0.5rem 0 0.75rem;
    border-top: 1px solid var(--line);
  }

  /* The kinds' colours, as the card's rows have them. */
  .kind.bonus {
    --k: var(--stat-init);
  }

  .kind.reaction {
    --k: var(--stat-pp);
  }

  h3 {
    margin: 0.25rem 0;
    color: var(--k);
    font-size: 0.875rem;
    font-weight: 800;
  }

  .none {
    margin: 0.25rem 0 0.5rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.125rem 0.75rem;
    padding: 0.375rem 0;
  }

  .name {
    font-size: 1.0625rem;
    font-weight: 800;
    overflow-wrap: anywhere;
  }

  .name.hid {
    color: var(--ink-muted);
    text-decoration: line-through;
  }

  .row button {
    min-width: var(--tap);
    min-height: var(--tap);
  }

  /* 1rem: phones zoom in on smaller text in a box and stay zoomed. */
  input {
    width: 100%;
    min-width: 0;
    min-height: var(--tap);
    padding: 0 0.625rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
    font-weight: 700;
  }

  /* Under the name and its button both: a long source still fits on one line beside nothing. */
  .line {
    grid-column: 1 / -1;
    color: var(--ink-muted);
    font-size: 0.8125rem;
  }

  .line.typed {
    color: var(--accent);
    font-weight: 600;
  }

  .own {
    margin-top: 0.25rem;
  }

  .foot {
    display: flex;
    justify-content: flex-end;
    padding-top: 0.5rem;
    border-top: 1px solid var(--line);
  }

  .foot button {
    min-height: var(--tap);
  }
</style>
