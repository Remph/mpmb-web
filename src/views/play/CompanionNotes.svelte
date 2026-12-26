<!--
  The Notes tab of a companion: the player's own notes about it, and the rules text of the feature that gave it (MPMB
  writes Find Familiar's or Pact of the Chain's text on the page).
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { Texts } from '../../i18n.ts';
  import { notesSteps } from '../../play/companions.ts';
  import type { Companion } from '../../play/companions.ts';
  import type { Step } from '../../session.svelte.ts';
  import NotesBox from './NotesBox.svelte';
  import RichText from './RichText.svelte';

  interface Props {
    /** One companion for as long as this is on the page: another one's notes get their own (a {#key} around it). */
    companion: Companion;
    disabled: boolean;
    change: (steps: Step[]) => void;
    t: Texts;
  }

  let { companion, disabled, change, t }: Props = $props();

  // Kept from the start: `companion` can already be the next one while this one's box goes away.
  const prefix = untrack(() => companion.prefix);
  const lines = (text: string): string => text.replace(/\r\n?/g, '\n');
  const stored = $derived(lines(companion.notes));

  function save(text: string) {
    if (companion.prefix === prefix && text.trim() !== stored.trim()) change(notesSteps(companion, text));
  }
</script>

<NotesBox
  id="companion-notes"
  title={t.notes}
  hint={companion.notesOnSheet === 'covered' ? t.companionNotesCovered : t.companionNotesHint}
  {stored}
  {save}
  rows={6}
  {disabled}
  {t}
/>

{#if companion.rules}
  <section class="panel text" aria-labelledby="companion-rules-title">
    <h2 id="companion-rules-title">{t.companionRules}</h2>
    <RichText text={companion.rules} />
  </section>
{/if}

<style>
  .panel {
    margin-top: 0.625rem;
  }

  h2 {
    margin: 0 0 0.5rem;
    font-size: 1rem;
    font-weight: 800;
  }

  .text {
    line-height: 1.45;
  }
</style>
