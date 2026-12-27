<!--
  A monster of the game master's own, new or changed. Pasting or typing a stat block comes first, the form second; both
  describe the same monster, and switching carries it over. Beside them, the stat block as a fight will show it, and
  under the text what was understood and what was left out, so a line the reader missed is seen before saving.
  Nothing here is ever written into a player's sheet; the monster stays on this device (src/dm/store.ts).
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { counted, fill } from '../../i18n.ts';
  import {
    blockIn,
    draftsOf,
    inMode,
    isChanged,
    monsterFrom,
    nextPhase,
    phaseHp,
    type Draft,
    type EditMode,
  } from '../../dm/drafts.ts';
  import { hpFrom, boxKey } from '../../dm/form.ts';
  import { newId } from '../../dm/file.ts';
  import { monsterIcon } from '../../dm/icons.ts';
  import { monsterPictures } from '../../dm/monster-pictures.svelte.ts';
  import { ABILITIES, DEFENCES, GROUP_KINDS, averageOf } from '../../dm/monster.ts';
  import type { Monster } from '../../dm/monster.ts';
  import { ownMonsters } from '../../dm/own.svelte.ts';
  import { parseStatBlock, templateText } from '../../dm/parse.ts';
  import { blockAt, MAX_PHASES } from '../../dm/phases.ts';
  import { dmHref } from '../../dm/route.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import { leave } from '../../leave.svelte.ts';
  import { goOnFrom } from './go-on.ts';
  import Modal from '../../popups/Modal.svelte';
  import { tabPage } from '../tab-page.ts';
  import PhaseTabs from './PhaseTabs.svelte';
  import Picture from './Picture.svelte';
  import StatBlock from './StatBlock.svelte';
  import Switch from './Switch.svelte';
  import UnitsChoice from './UnitsChoice.svelte';

  interface Props {
    /** The monster changed, or null for a new one. */
    id: string | null;
    /** The text the box starts with: a copy, the monster changed, or empty. */
    start: string;
    /** The own monster it starts from, for its phases; null for an SRD one, which has none, or an empty text. */
    from?: Monster | null;
    /** The monster it starts from, also an SRD one: a copy begins with its picture. */
    pictureOf?: string | null;
    /** Where Cancel goes. */
    back: string;
    d: DmTexts;
    locale: string;
  }

  let { id, start, from = null, pictureOf = null, back, d, locale }: Props = $props();

  // The editor starts with the copy or the monster changed, and is drawn again for another one.
  // svelte-ignore state_referenced_locally
  const opened = draftsOf(start, from);
  /** The monster itself, then its phases. */
  // svelte-ignore state_referenced_locally
  let drafts: Draft[] = $state(draftsOf(start, from));
  /** Which of them is open. */
  let at = $state(0);
  const draft = $derived(drafts[at] ?? drafts[0]!);
  let problem: string | null = $state(null);
  let saving = $state(false);
  /** "Remove phase 2" was tapped: it asks first. */
  let removing = $state(false);
  let phaseName: HTMLInputElement | undefined = $state();
  let editor: HTMLElement | undefined = $state();

  const parsed = $derived(parseStatBlock(draft.text));
  const data = $derived(blockIn(draft));
  const monster = $derived(monsterFrom(drafts, id ?? 'own:new'));
  /** The open block as the fight shows it; a phase that says nothing else has the monster's name. */
  const preview = $derived(blockAt(monster, at - 1));
  /** The average of the dice typed for hit points, beside the field (a number typed with them stays as typed). */
  const hpAverage = $derived(averageOf(hpFrom(draft.form.hp).hpDice));
  const empty = $derived(!draft.text.trim());
  /** A phase is a copy, and a text without a name would read its next line as one. */
  const canAdd = $derived(Boolean(monster.name) && drafts.length <= MAX_PHASES);

  /** The boxes a line can go in: the template's six, then any of the monster's own headings. */
  const boxes = $derived([
    ...GROUP_KINDS.filter((kind) => kind !== 'other').map((kind) => ({ key: kind, label: d[kind] })),
    ...[...new Set(draft.form.rows.filter((r) => r.box.startsWith('other:')).map((r) => r.box))].map((key) => ({
      key,
      label: key.slice('other:'.length),
    })),
  ]);
  const hasLegendary = $derived(draft.form.rows.some((r) => r.box === 'legendary'));

  let saved = false;
  /** Something that isn't kept yet: leaving asks first. */
  const unsaved = (): boolean => !saved && isChanged(drafts, opened);
  $effect(() => leave.guard(unsaved));

  function pick(next: EditMode): void {
    drafts[at] = inMode($state.snapshot(draft), next);
  }

  function open(index: number): void {
    at = index;
    removing = false;
    problem = null;
  }

  async function addPhase(): Promise<void> {
    drafts.push(nextPhase($state.snapshot(drafts)));
    open(drafts.length - 1);
    await tick();
    phaseName?.focus();
  }

  async function removePhase(): Promise<void> {
    drafts.splice(at, 1);
    open(at - 1);
    await tick();
    editor?.querySelector<HTMLElement>('.phases button')?.focus();
  }

  function addLine(): void {
    const last = draft.form.rows.at(-1)?.box ?? boxKey({ kind: 'actions' });
    draft.form.rows = [...draft.form.rows, { box: last, name: '', text: '' }];
  }

  function removeLine(index: number): void {
    draft.form.rows = draft.form.rows.filter((_, i) => i !== index);
  }

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (saving) return;
    if (!monster.name) {
      open(0);
      problem = d.nameNeeded;
      return;
    }
    const unclear = drafts.findIndex((one) => one.phase && phaseHp(one.phase) === null);
    if (unclear !== -1) {
      open(unclear);
      problem = fill(d.phaseHpNeeded, { number: unclear + 1 });
      return;
    }
    saving = true;
    const goOn = goOnFrom();
    const written = monsterFrom($state.snapshot(drafts), id ?? newId());
    const kept = await ownMonsters.save(written);
    const picture = monsterPictures.of(pictureOf);
    if (kept && !id && picture) await monsterPictures.set({ [written.id]: picture });
    saving = false;
    problem = kept ? null : d.saveFailed;
    saved = kept;
    if (!kept) return;
    // A tap that led away while the save ran was held up by the question; now there is nothing to ask any more.
    if (leave.asked !== null) leave.go();
    else goOn(dmHref({ place: 'monsters', id: written.id }));
  }

  const modes: { value: EditMode; label: 'modePaste' | 'modeForm' }[] = [
    { value: 'paste', label: 'modePaste' },
    { value: 'form', label: 'modeForm' },
  ];
</script>

{#snippet add()}
  <button type="button" class="plus" onclick={addPhase}>{d.addPhase}</button>
{/snippet}

<div class="editor" bind:this={editor}>
  <form class="panel work" onsubmit={save} novalidate>
    <div class="title">
      <h2>{id ? d.changeMonster : d.newMonster}</h2>
      <!-- Most monsters have one block: until there is a second, no tabs, only the way to one. -->
      {#if drafts.length === 1 && canAdd}{@render add()}{/if}
    </div>
    {#if drafts.length > 1}
      <PhaseTabs count={drafts.length} {at} onpick={open} {d}>
        {#if canAdd}{@render add()}{/if}
      </PhaseTabs>
    {/if}
    <div class="one-block" {@attach tabPage(() => ({ tab: at }))}>
      {#if draft.phase}
        <div class="grid two phase">
          <label class="field">
            <span>{d.phaseName}</span>
            <input class="text-box" bind:value={draft.phase.name} bind:this={phaseName} autocomplete="off" />
          </label>
          <div class="start">
            <label class="field">
              <span>{d.phaseHp}</span>
              <select class="text-box" bind:value={draft.phase.hp}>
                {#each ['stay', 'full', 'own'] as const as choice (choice)}
                  <option value={choice}>{d[`hp_${choice}`]}</option>
                {/each}
              </select>
            </label>
            {#if draft.phase.hp === 'own'}
              <label class="field number">
                <span>{d.phaseHpNumber}</span>
                <input class="text-box" bind:value={draft.phase.number} inputmode="numeric" autocomplete="off" />
              </label>
            {/if}
          </div>
        </div>
        <p class="hint">{fill(d.phaseHint, { number: at + 1, before: at })}</p>
      {/if}
      <div class="seg" role="group" aria-label={d.modeLabel}>
        {#each modes as choice (choice.value)}
          <button type="button" aria-pressed={draft.mode === choice.value} onclick={() => pick(choice.value)}>
            {d[choice.label]}
          </button>
        {/each}
      </div>

      {#if draft.mode === 'paste'}
        <label class="field">
          <span>{d.statBlock}</span>
          <textarea
            class="text-box"
            bind:value={draft.text}
            rows="18"
            spellcheck="false"
            aria-describedby="paste-hint paste-report"></textarea>
        </label>
        <p class="hint" id="paste-hint">{d.pasteHint}</p>
        <div class="report" id="paste-report" aria-live="polite">
          {#if empty}
            <p>
              {d.nothingYet}
              <button type="button" class="inline" onclick={() => (draft.text = templateText())}>{d.template}</button>
            </p>
          {:else}
            <p>
              <b class="ok">{d.understood}</b>
              {data.name || '–'} · {counted(d.boxOne, d.boxMany, parsed.report.boxes)} · {counted(
                d.lineOne,
                d.lineMany,
                parsed.report.entries,
              )} · {counted(d.markOne, d.markMany, parsed.report.marks)}.
              {#if parsed.report.empty.length}
                <b>{d.leftOut}</b>
                {parsed.report.empty.map((name) => fill(d.emptyBox, { name })).join(', ')}.
              {/if}
            </p>
            {#if parsed.report.notes.length}
              <p><b>{d.keptNote}</b> {parsed.report.notes.join(' · ')}</p>
            {/if}
          {/if}
        </div>
      {:else}
        <label class="field">
          <span>{d.name}</span>
          <input class="text-box" bind:value={draft.form.name} autocomplete="off" />
        </label>

        <fieldset>
          <legend>{d.basics}</legend>
          <div class="grid basics">
            <label class="field wide">
              <span>{d.kindField}</span><input class="text-box" bind:value={draft.form.kind} />
            </label>
            <label class="field">
              <span>{d.challenge}</span><input class="text-box" bind:value={draft.form.cr} inputmode="decimal" />
            </label>
            <label class="field">
              <span>{d.acField}</span><input class="text-box" bind:value={draft.form.ac} inputmode="numeric" />
            </label>
            <label class="field">
              <span>{d.initiative}</span><input class="text-box" bind:value={draft.form.initiative} />
            </label>
            <label class="field"><span>{d.speed}</span><input class="text-box" bind:value={draft.form.speed} /></label>
            <label class="field wide">
              <span>{d.hpField}</span>
              <input class="text-box" bind:value={draft.form.hp} />
            </label>
            <p class="average" aria-live="polite">
              {#if hpAverage !== null}{fill(d.average, { value: hpAverage })}{/if}
            </p>
          </div>
        </fieldset>

        <fieldset>
          <legend>{d.abilities}</legend>
          <div class="grid six">
            {#each ABILITIES as ability, i (ability)}
              <label class="field">
                <span title={d[`${ability}Name`]}>{d[ability]}</span>
                <input
                  class="text-box"
                  bind:value={draft.form.scores[i]}
                  inputmode="numeric"
                  aria-label={d[`${ability}Name`]}
                />
              </label>
            {/each}
          </div>
          <p class="sub">{d.savesField}</p>
          <div class="grid six">
            {#each ABILITIES as ability, i (ability)}
              <label class="field">
                <span aria-hidden="true">{d[ability]}</span>
                <input
                  class="text-box"
                  bind:value={draft.form.saves[i]}
                  aria-label={`${d.saves}: ${d[`${ability}Name`]}`}
                />
              </label>
            {/each}
          </div>
        </fieldset>

        <fieldset>
          <legend>{d.defencesTitle}</legend>
          <div class="grid two">
            {#each DEFENCES as key (key)}
              <label class="field">
                <span>{key === 'never' ? d.neverField : d[key]}</span>
                <input class="text-box" bind:value={draft.form.defences[key]} />
              </label>
            {/each}
          </div>
          <label class="field">
            <span>{d.notesField}</span>
            <textarea class="text-box" bind:value={draft.form.notes} rows="3"></textarea>
          </label>
        </fieldset>

        <fieldset>
          <legend>{d.linesTitle}</legend>
          {#each draft.form.rows as row, i (i)}
            <div class="row">
              <label class="field">
                <span>{d.box}</span>
                <select class="text-box" bind:value={row.box}>
                  {#each boxes as box (box.key)}<option value={box.key}>{box.label}</option>{/each}
                </select>
              </label>
              <label class="field"><span>{d.name}</span><input class="text-box" bind:value={row.name} /></label>
              <button
                type="button"
                class="quiet remove"
                aria-label={fill(d.removeLine, { number: i + 1 })}
                onclick={() => removeLine(i)}
              >
                ✕
              </button>
              <label class="field text">
                <span>{d.entryText}</span>
                <!-- As high as its lines (a die table's rows), so nothing typed hides behind a scroll bar. -->
                <textarea class="text-box" bind:value={row.text} rows={Math.max(2, row.text.split('\n').length)}
                ></textarea>
              </label>
            </div>
          {/each}
          <div class="adds">
            <button type="button" class="plus" onclick={addLine}>{d.addLine}</button>
            {#if hasLegendary}
              <label class="field uses">
                <span>{d.usesField}</span>
                <input class="text-box" bind:value={draft.form.uses} inputmode="numeric" />
              </label>
            {/if}
          </div>
        </fieldset>
      {/if}

      {#if draft.phase}
        <div class="remove-phase">
          {#if removing}
            <p id="remove-ask">{fill(d.removePhaseAsk, { number: at + 1 })}</p>
            <button type="button" class="danger" onclick={removePhase}>{d.delete}</button>
            <button type="button" onclick={() => (removing = false)}>{d.keep}</button>
          {:else}
            <button type="button" class="quiet" onclick={() => (removing = true)}>
              {fill(d.removePhase, { number: at + 1 })}
            </button>
          {/if}
        </div>
      {/if}
    </div>

    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
    <div class="actions">
      <button type="submit" class="primary" disabled={saving}>{d.save}</button>
      <a class="button" href={back}>{d.cancel}</a>
      <p class="stored">{d.storedHere}</p>
    </div>
  </form>

  <section class="preview" aria-label={d.preview}>
    <p class="eyebrow" aria-hidden="true">{d.preview}</p>
    <div class="panel" {@attach tabPage(() => ({ tab: at }))}>
      <StatBlock monster={preview} {d} {locale} units={dmSettings.current.units} dice={dmSettings.current.dice}>
        {#snippet face()}
          <Picture picture={monsterPictures.of(pictureOf)} icon={monsterIcon(monster.name, monster.kind)} />
        {/snippet}
        {#snippet head()}
          <UnitsChoice {d} />
          <Switch label={d.diceSwitch} on={dmSettings.current.dice} onchange={(dice) => dmSettings.set({ dice })} />
        {/snippet}
      </StatBlock>
    </div>
  </section>
</div>

{#if leave.asked !== null}
  <Modal title={d.leaveTitle} onescape={() => leave.stay()} closeLabel={d.leaveStay} unasked>
    <p>{d.leaveAsk}</p>
    {#snippet actions()}
      <button type="button" onclick={() => leave.go()}>{d.leaveGo}</button>
      <button type="button" class="primary" onclick={() => leave.stay()}>{d.leaveStay}</button>
    {/snippet}
  </Modal>
{/if}

<style>
  .editor {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
    gap: 0.625rem;
    align-items: start;
  }

  .panel {
    min-width: 0;
  }

  .work,
  .one-block {
    display: grid;
    gap: 0.625rem;
  }

  .title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.25rem 0.75rem;
  }

  /* A phase's choice of hit points, with the number beside it when one is typed. */
  .start {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .start .field {
    flex: 1 1 9rem;
  }

  .start .number {
    flex: 0 1 6rem;
  }

  .remove-phase {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
  }

  .remove-phase p {
    margin: 0;
    font-weight: 600;
  }

  h2 {
    margin: 0;
    font-size: 1.375rem;
    font-weight: 800;
  }

  /* Two buttons that read as one control, as the area's Metres | Feet. */
  .seg {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    overflow: hidden;
  }

  .seg button {
    border: 0;
    border-left: 1px solid var(--line);
    border-radius: 0;
    padding: 0.375rem 0.75rem;
    font-weight: 600;
  }

  .seg button:first-child {
    border-left: 0;
  }

  .seg button[aria-pressed='true'] {
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 800;
  }

  .field {
    display: grid;
    gap: 0.25rem;
    min-width: 0;
    align-content: start;
  }

  .field > span {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
  }

  textarea {
    padding: 0.5rem 0.625rem;
    line-height: 1.45;
    resize: vertical;
  }

  .hint,
  .sub,
  .stored {
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .report {
    padding: 0.5rem 0.625rem;
    border-radius: 0.5rem;
    background: var(--paper);
    font-size: 0.9375rem;
  }

  .report p {
    margin: 0;
  }

  .report p + p {
    margin-top: 0.25rem;
  }

  .ok {
    color: var(--ok);
  }

  /* A button inside a sentence: the look of a link, still a 44 px target. */
  .inline {
    padding: 0 0.5rem;
  }

  fieldset {
    display: grid;
    gap: 0.5rem;
    min-width: 0;
    margin: 0;
    padding: 0.5rem 0 0;
    border: 0;
    border-top: 1px solid var(--line);
  }

  legend {
    padding: 0 0.375rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 800;
  }

  .grid {
    display: grid;
    gap: 0.5rem;
  }

  .basics {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .basics .wide {
    grid-column: span 2;
  }

  .average {
    align-self: end;
    margin: 0 0 0.75rem;
    font-weight: 700;
  }

  .six {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }

  .two {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  /* One entry: its box and name on a line with the remove button, the text under them. */
  .row {
    display: grid;
    grid-template-columns: minmax(0, 12rem) minmax(0, 1fr) auto;
    gap: 0.375rem 0.5rem;
    padding: 0.5rem;
    border-radius: 0.5rem;
    background: var(--paper);
  }

  .row .text {
    grid-column: 1 / -1;
  }

  .remove {
    align-self: end;
  }

  .adds {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 0.5rem 1rem;
  }

  .uses {
    width: 14rem;
  }

  .problem {
    margin: 0;
    color: var(--danger);
    font-weight: 600;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 1rem;
    padding-top: 0.625rem;
    border-top: 1px solid var(--line);
  }

  /* The block stays in view while the text beside it is long. */
  .preview {
    position: sticky;
    top: calc(0.625rem + var(--turn-top));
    min-width: 0;
  }

  .eyebrow {
    margin: 0 0 0.375rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 800;
  }

  /* An upright iPad and narrower: the editor, then the block under it. */
  @media (max-width: 999px) {
    .editor {
      grid-template-columns: minmax(0, 1fr);
    }

    .preview {
      position: static;
    }
  }

  @media (max-width: 599px) {
    .six {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .two,
    .basics {
      grid-template-columns: minmax(0, 1fr);
    }

    .basics .wide {
      grid-column: auto;
    }

    .row {
      grid-template-columns: minmax(0, 1fr) auto;
    }

    .row .field:first-child {
      grid-column: 1 / -1;
    }
  }
</style>
