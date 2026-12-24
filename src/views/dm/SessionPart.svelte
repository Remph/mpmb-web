<!--
  One part of a session (or of the page about the campaign): its notes to be read and the encounters planned in it.
  Edit turns the notes into a text box, with buttons that type the marks. Kept a moment after the last key
  (typed.svelte.ts).
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { fill } from '../../i18n.ts';
  import type { DmCampaign } from '../../dm/campaign.ts';
  import { newEncounter } from '../../dm/encounter.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import type { Monster } from '../../dm/monster.ts';
  import { noteEdit, type NoteMark } from '../../dm/note-marks.ts';
  import { dmHref } from '../../dm/route.ts';
  import { MAX_NOTES, plannedIn, withPart, type SessionPart } from '../../dm/session.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import type { OfferStore } from '../../offers/offers.svelte.ts';
  import { savesTyped, typing } from '../../typed.svelte.ts';
  import PlannedEncounter from './PlannedEncounter.svelte';
  import SessionNotes from './SessionNotes.svelte';
  import { encounterText } from './encounter-text.ts';
  import { goOnFrom } from './go-on.ts';

  interface Props {
    /** The id of the session (or the page about the campaign) it is in. */
    pageId: string;
    part: SessionPart;
    /** Whether it is the first and the last part, for moving it. */
    first: boolean;
    last: boolean;
    campaign: DmCampaign;
    /** Whether its text box is open. */
    editing: boolean;
    /** Just added: its title is picked, to be typed over. */
    fresh: boolean;
    find: (id: string) => Monster | undefined;
    offers?: OfferStore | null;
    d: DmTexts;
    onedit: (on: boolean) => void;
    onmove: (by: -1 | 1) => void;
    ondelete: () => void;
  }

  let {
    pageId,
    part,
    first,
    last,
    campaign,
    editing,
    fresh,
    find,
    offers = null,
    d,
    onedit,
    onmove,
    ondelete,
  }: Props = $props();

  let titleBox: HTMLInputElement | undefined = $state();
  let box: HTMLTextAreaElement | undefined = $state();
  let editButton: HTMLButtonElement | undefined = $state();
  let addButton: HTMLButtonElement | undefined = $state();
  let choosing = $state(false);
  let deleting = $state(false);

  const MARKS: NoteMark[] = ['bold', 'italic', 'heading', 'aloud', 'speaks', 'link'];
  const own = $derived(encounters.of(campaign.id));
  const planned = $derived(plannedIn(part, own));
  /** The campaign's other encounters, to be planned here too. */
  const others = $derived(own.filter((encounter) => !part.encounters.includes(encounter.id)));

  const change = (changes: (now: SessionPart) => SessionPart) =>
    encounters.changeSession(pageId, (session) => withPart(session, part.id, changes));

  $effect(() => {
    const box = fresh ? titleBox : undefined;
    // Once the box has its text (savesTyped): written after the selection, it would drop it.
    void tick().then(() => {
      box?.focus();
      box?.select();
    });
  });

  async function edit() {
    onedit(true);
    await tick();
    box?.focus();
  }

  async function finish() {
    typing.flush();
    choosing = false;
    deleting = false;
    onedit(false);
    await tick();
    editButton?.focus();
  }

  /**
   * Types a mark into the text box the way the keyboard does, so the browser's undo takes it back and the box saves
   * itself (`input`). A browser that doesn't know the command gets the text set, without the undo.
   */
  function mark(kind: NoteMark) {
    if (!box) return;
    const words = { name: d.speakerName, open: d.quoteOpen, close: d.quoteClose };
    const { from, to, insert, start, end } = noteEdit(kind, box.value, box.selectionStart, box.selectionEnd, words);
    // The browser cuts what doesn't fit any more: the end of the marked text itself would be gone.
    if (box.value.length - (to - from) + insert.length > MAX_NOTES) return;
    box.focus();
    box.setSelectionRange(from, to);
    const typed = from === to && !insert ? true : document.execCommand(insert ? 'insertText' : 'delete', false, insert);
    if (!typed) {
      box.setRangeText(insert, from, to);
      box.dispatchEvent(new Event('input', { bubbles: true }));
    }
    box.setSelectionRange(start, end);
  }

  const plan = (id: string) => change((now) => ({ ...now, encounters: [...now.encounters, id] }));

  async function add(id: string) {
    choosing = false;
    void plan(id);
    await tick();
    addButton?.focus();
  }

  /** A new encounter, planned here and opened for its monsters; the Session tab leads back to this part. */
  async function create() {
    typing.flush();
    choosing = false;
    const encounter = newEncounter(`enc:${crypto.randomUUID()}`, d.untitled, new Date(), campaign);
    const goOn = goOnFrom();
    encounters.fresh = encounter.id;
    await Promise.all([encounters.save(encounter), plan(encounter.id)]);
    goOn(dmHref({ place: 'encounters', id: encounter.id }));
  }

  async function takeOut(id: string) {
    void change((now) => ({ ...now, encounters: now.encounters.filter((other) => other !== id) }));
    await tick();
    addButton?.focus();
  }
</script>

<section class="panel" aria-labelledby={editing ? undefined : 'dm-part'}>
  <div class="head">
    {#if editing}
      <label>
        <span>{d.partTitle}</span>
        <input
          bind:this={titleBox}
          autocomplete="off"
          {@attach savesTyped(
            () => part.title,
            (text) => void change((now) => ({ ...now, title: text.trim() || d.newPart })),
            true,
          )}
        />
      </label>
      <button type="button" class="primary" onclick={finish}>{d.done}</button>
    {:else}
      <h2 id="dm-part">{part.title || d.newPart}</h2>
      <button type="button" class="quiet" bind:this={editButton} onclick={edit}>{d.editPart}</button>
    {/if}
  </div>

  {#if editing}
    <div class="tools" role="toolbar" aria-label={d.marks}>
      {#each MARKS as kind (kind)}
        <!-- The text box keeps the focus and what is selected in it (an iPad's keyboard would close otherwise). -->
        <button
          type="button"
          class="boxed {kind}"
          onpointerdown={(event) => event.preventDefault()}
          onclick={() => mark(kind)}
        >
          {d[`mark_${kind}`]}
        </button>
      {/each}
    </div>
    <textarea
      bind:this={box}
      rows="13"
      maxlength={MAX_NOTES}
      aria-label={d.notes}
      {@attach savesTyped(
        () => part.text,
        (text) => void change((now) => ({ ...now, text })),
        true,
      )}></textarea>
    <p class="hint">{d.marksHint}</p>
  {:else if part.text.trim()}
    <SessionNotes text={part.text} />
  {:else}
    <p class="hint">{d.partEmpty}</p>
  {/if}

  {#each planned as encounter (encounter.id)}
    <PlannedEncounter
      {encounter}
      {campaign}
      {find}
      {offers}
      {d}
      onout={editing ? () => void takeOut(encounter.id) : null}
    />
  {/each}

  <button
    type="button"
    class="add plus flush"
    bind:this={addButton}
    aria-expanded={others.length ? choosing : undefined}
    onclick={() => (others.length ? (choosing = !choosing) : void create())}
  >
    {d.encounterHere}
  </button>
  {#if choosing}
    <div class="choose" role="group" aria-label={d.whichEncounter}>
      <button type="button" class="plus" onclick={create}>{d.aNewEncounter}</button>
      {#each others as encounter (encounter.id)}
        <button type="button" class="boxed" onclick={() => add(encounter.id)}>{encounterText(encounter, find)}</button>
      {/each}
    </div>
  {/if}

  {#if editing}
    <div class="foot">
      {#if deleting}
        <p role="alert">{fill(planned.length ? d.deletePageKeeps : d.deletePageAsk, { name: part.title })}</p>
        <button type="button" class="danger" onclick={ondelete}>{d.delete}</button>
        <button type="button" onclick={() => (deleting = false)}>{d.keep}</button>
      {:else}
        {#if !(first && last)}
          <button type="button" class="quiet" disabled={first} onclick={() => onmove(-1)}>{d.movePartEarlier}</button>
          <button type="button" class="quiet" disabled={last} onclick={() => onmove(1)}>{d.movePartLater}</button>
        {/if}
        <button type="button" class="quiet" onclick={() => (deleting = true)}>{d.deletePart}</button>
      {/if}
    </div>
  {/if}
</section>

<style>
  .panel {
    min-width: 0;
    padding-top: 0.375rem;
  }

  .head {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.25rem;
  }

  h2 {
    align-self: center;
    min-width: 0;
    margin: 0;
    font-size: 1.125rem;
    font-weight: 800;
    overflow-wrap: anywhere;
  }

  label {
    display: grid;
    flex: 1;
    gap: 0.125rem;
    min-width: 0;
  }

  label span {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
  }

  input,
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

  input {
    font-size: 1.125rem;
    font-weight: 800;
  }

  textarea {
    display: block;
    padding: 0.625rem;
    line-height: 1.5;
    resize: vertical;
  }

  .tools {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    margin: 0.5rem 0 0.375rem;
  }

  .bold,
  .heading {
    font-weight: 700;
  }

  .italic {
    font-style: italic;
  }

  .hint {
    margin: 0.25rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .add {
    margin-top: 0.375rem;
  }

  .choose {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
  }

  .choose button {
    max-width: 100%;
    overflow-wrap: anywhere;
  }

  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0.75rem;
    padding-top: 0.375rem;
    border-top: 1px solid var(--line);
  }

  .foot p {
    margin: 0;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
</style>
