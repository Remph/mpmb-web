<!--
  Notes in one of the sheet's text fields: read as MPMB's sheet shows them, because MPMB writes there too, with its #bold#
  marks, which a text box shows raw. Edit gives the text box with the marks. An empty field opens as the text box;
  focusing it keeps it open, so the first words typed don't turn it into the read view when it loses focus.
-->
<script lang="ts">
  import type { Texts } from '../../i18n.ts';
  import { savesTyped } from '../../typed.svelte.ts';
  import RichText from './RichText.svelte';

  interface Props {
    /** The element ids' start: one page can have more than one of these. */
    id: string;
    title: string;
    /** What the notes are for. While a text with marks is edited, the marks are explained instead. */
    hint: string;
    /** The text as stored, with "\n" between lines. */
    stored: string;
    save: (text: string) => void;
    rows: number;
    disabled: boolean;
    t: Texts;
  }

  let { id, title, hint, stored, save, rows, disabled, t }: Props = $props();

  let editing = $state(false);
</script>

<section class="panel" aria-labelledby={`${id}-title`}>
  <header>
    <h2 id={`${id}-title`}>{title}</h2>
    {#if !stored.trim()}
      <!-- Nothing to go back to: an empty field stays a text box. -->
    {:else if editing}
      <button type="button" class="primary" onclick={() => (editing = false)}>{t.notesDone}</button>
    {:else}
      <button type="button" {disabled} onclick={() => (editing = true)}>{t.notesEdit}</button>
    {/if}
  </header>
  {#if editing || !stored.trim()}
    <p class="hint">{stored.trim() ? t.notesMarks : hint}</p>
    <textarea
      {id}
      aria-labelledby={`${id}-title`}
      {rows}
      {disabled}
      onfocus={() => (editing = true)}
      {@attach savesTyped(() => stored, save)}></textarea>
  {:else}
    <p class="hint">{hint}</p>
    <div class="text"><RichText text={stored} gaps /></div>
  {/if}
</section>

<style>
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.25rem;
  }

  h2 {
    flex: 1;
    min-width: 10rem;
    margin: 0;
    font-size: 1.125rem;
    font-weight: 800;
  }

  .hint {
    margin: 0 0 0.5rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  textarea {
    width: 100%;
    padding: 0.5rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--paper);
    color: var(--ink);
    font: inherit;
    resize: vertical;
  }

  .text {
    font-size: 0.9375rem;
    line-height: 1.45;
  }
</style>
