<!--
  A monster of the game master's own, new or changed. Pasting or typing a stat block comes first, the form second; both
  describe the same monster, and switching carries it over. Beside them, the stat block as a fight will show it, and
  under the text what was understood and what was left out, so a line the reader missed is seen before saving.
  Nothing here is ever written into a player's sheet; the monster stays on this device (src/dm/store.ts).
-->
<script lang="ts">
  import { counted, fill } from '../../i18n.ts';
  import { dataFromForm, formFromData, hpFrom, boxKey, type FormState } from '../../dm/form.ts';
  import { newId } from '../../dm/file.ts';
  import { ABILITIES, DEFENCES, GROUP_KINDS, averageOf } from '../../dm/monster.ts';
  import type { Monster } from '../../dm/monster.ts';
  import { ownMonsters } from '../../dm/own.svelte.ts';
  import { parseStatBlock, statBlockText, templateText } from '../../dm/parse.ts';
  import { dmHref } from '../../dm/route.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import { leave } from '../../leave.svelte.ts';
  import Modal from '../../popups/Modal.svelte';
  import StatBlock from './StatBlock.svelte';
  import Switch from './Switch.svelte';

  interface Props {
    /** The monster changed, or null for a new one. */
    id: string | null;
    /** The text the box starts with: a copy, the monster changed, or empty. */
    start: string;
    /** Where Cancel goes. */
    back: string;
    d: DmTexts;
    locale: string;
  }

  let { id, start, back, d, locale }: Props = $props();

  type Mode = 'paste' | 'form';
  let mode: Mode = $state('paste');
  // The text box starts with the copy or the monster changed; the editor is drawn again for another monster.
  // svelte-ignore state_referenced_locally
  let text = $state(start);
  let form: FormState = $state(formFromData(parseStatBlock('').monster));
  let problem: 'nameNeeded' | 'saveFailed' | null = $state(null);
  let saving = $state(false);

  const parsed = $derived(parseStatBlock(text));
  const data = $derived(mode === 'paste' ? parsed.monster : dataFromForm(form));
  const preview: Monster = $derived({ ...data, id: id ?? 'own:new', source: 'own' });
  /** The average of the dice typed for hit points, beside the field (a number typed with them stays as typed). */
  const hpAverage = $derived(averageOf(hpFrom(form.hp).hpDice));
  const empty = $derived(!text.trim());

  /** The boxes a line can go in: the template's six, then any of the monster's own headings. */
  const boxes = $derived([
    ...GROUP_KINDS.filter((kind) => kind !== 'other').map((kind) => ({ key: kind, label: d[kind] })),
    ...[...new Set(form.rows.filter((r) => r.box.startsWith('other:')).map((r) => r.box))].map((key) => ({
      key,
      label: key.slice('other:'.length),
    })),
  ]);
  const hasLegendary = $derived(form.rows.some((r) => r.box === 'legendary'));

  /** The monster as text, the same whether it was typed as a block or in the form. */
  const written = (from: FormState) => statBlockText(dataFromForm(from));
  // svelte-ignore state_referenced_locally
  const asOpened = written(formFromData(parseStatBlock(start).monster));
  let saved = false;
  /** Something typed or pasted that isn't kept yet: leaving asks first. The template alone is nothing typed. */
  function unsaved(): boolean {
    if (saved) return false;
    if (mode === 'form') return written(form) !== asOpened;
    return ![start, asOpened, templateText()].some((known) => known.trim() === text.trim());
  }
  $effect(() => leave.guard(unsaved));

  function pick(next: Mode): void {
    if (next === mode) return;
    if (next === 'form') form = formFromData(parsed.monster);
    else text = statBlockText(dataFromForm(form));
    mode = next;
  }

  function addLine(): void {
    const last = form.rows.at(-1)?.box ?? boxKey({ kind: 'actions' });
    form.rows = [...form.rows, { box: last, name: '', text: '' }];
  }

  function removeLine(index: number): void {
    form.rows = form.rows.filter((_, i) => i !== index);
  }

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (saving) return;
    if (!data.name.trim()) {
      problem = 'nameNeeded';
      return;
    }
    saving = true;
    const monster: Monster = { ...data, name: data.name.trim(), id: id ?? newId(), source: 'own' };
    const kept = await ownMonsters.save(monster);
    saving = false;
    problem = kept ? null : 'saveFailed';
    saved = kept;
    if (!kept) return;
    // A tap that led away while the save ran was held up by the question; now there is nothing to ask any more.
    if (leave.asked !== null) leave.go();
    else location.hash = dmHref({ place: 'monsters', id: monster.id });
  }

  const modes: { value: Mode; label: 'modePaste' | 'modeForm' }[] = [
    { value: 'paste', label: 'modePaste' },
    { value: 'form', label: 'modeForm' },
  ];
</script>

<div class="editor">
  <form class="panel work" onsubmit={save} novalidate>
    <h2>{id ? d.changeMonster : d.newMonster}</h2>
    <div class="seg" role="group" aria-label={d.modeLabel}>
      {#each modes as choice (choice.value)}
        <button type="button" aria-pressed={mode === choice.value} onclick={() => pick(choice.value)}>
          {d[choice.label]}
        </button>
      {/each}
    </div>

    {#if mode === 'paste'}
      <label class="field">
        <span>{d.statBlock}</span>
        <textarea bind:value={text} rows="18" spellcheck="false" aria-describedby="paste-hint paste-report"></textarea>
      </label>
      <p class="hint" id="paste-hint">{d.pasteHint}</p>
      <div class="report" id="paste-report" aria-live="polite">
        {#if empty}
          <p>
            {d.nothingYet}
            <button type="button" class="inline" onclick={() => (text = templateText())}>{d.template}</button>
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
        <input bind:value={form.name} autocomplete="off" />
      </label>

      <fieldset>
        <legend>{d.basics}</legend>
        <div class="grid basics">
          <label class="field wide"><span>{d.kindField}</span><input bind:value={form.kind} /></label>
          <label class="field"><span>{d.challenge}</span><input bind:value={form.cr} inputmode="decimal" /></label>
          <label class="field"><span>{d.acField}</span><input bind:value={form.ac} inputmode="numeric" /></label>
          <label class="field"><span>{d.initiative}</span><input bind:value={form.initiative} /></label>
          <label class="field"><span>{d.speed}</span><input bind:value={form.speed} /></label>
          <label class="field wide">
            <span>{d.hpField}</span>
            <input bind:value={form.hp} />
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
              <input bind:value={form.scores[i]} inputmode="numeric" aria-label={d[`${ability}Name`]} />
            </label>
          {/each}
        </div>
        <p class="sub">{d.savesField}</p>
        <div class="grid six">
          {#each ABILITIES as ability, i (ability)}
            <label class="field">
              <span aria-hidden="true">{d[ability]}</span>
              <input bind:value={form.saves[i]} aria-label={`${d.saves}: ${d[`${ability}Name`]}`} />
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
              <input bind:value={form.defences[key]} />
            </label>
          {/each}
        </div>
        <label class="field">
          <span>{d.notesField}</span>
          <textarea bind:value={form.notes} rows="3"></textarea>
        </label>
      </fieldset>

      <fieldset>
        <legend>{d.linesTitle}</legend>
        {#each form.rows as row, i (i)}
          <div class="row">
            <label class="field">
              <span>{d.box}</span>
              <select bind:value={row.box}>
                {#each boxes as box (box.key)}<option value={box.key}>{box.label}</option>{/each}
              </select>
            </label>
            <label class="field"><span>{d.name}</span><input bind:value={row.name} /></label>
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
              <textarea bind:value={row.text} rows={Math.max(2, row.text.split('\n').length)}></textarea>
            </label>
          </div>
        {/each}
        <div class="adds">
          <button type="button" onclick={addLine}>{d.addLine}</button>
          {#if hasLegendary}
            <label class="field uses">
              <span>{d.usesField}</span>
              <input bind:value={form.uses} inputmode="numeric" />
            </label>
          {/if}
        </div>
      </fieldset>
    {/if}

    {#if problem}<p class="problem" role="alert">{d[problem]}</p>{/if}
    <div class="actions">
      <button type="submit" class="primary" disabled={saving}>{d.save}</button>
      <a class="cancel" href={back}>{d.cancel}</a>
      <p class="stored">{d.storedHere}</p>
    </div>
  </form>

  <section class="preview" aria-label={d.preview}>
    <p class="eyebrow" aria-hidden="true">{d.preview}</p>
    <div class="panel">
      <StatBlock monster={preview} {d} {locale} units={dmSettings.current.units} dice={dmSettings.current.dice}>
        {#snippet head()}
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

  .work {
    display: grid;
    gap: 0.625rem;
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

  input,
  select,
  textarea {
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
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 600;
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
    font-size: 0.8125rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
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

  .cancel {
    display: inline-flex;
    align-items: center;
    min-height: var(--tap);
    padding: 0 0.5rem;
    color: var(--accent);
    font-weight: 600;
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
    font-size: 0.8125rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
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
