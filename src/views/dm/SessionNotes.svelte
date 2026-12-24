<!--
  A part's notes, to be read: the marks of a character's Notes, and the lines to read aloud in boxes, with who speaks
  on top.
-->
<script lang="ts">
  import { notePieces } from '../../dm/session.ts';
  import RichText from '../play/RichText.svelte';

  let { text }: { text: string } = $props();
  const pieces = $derived(notePieces(text));
</script>

<div class="notes">
  {#each pieces as piece, i (i)}
    {#if piece.aloud}
      <blockquote>
        {#if piece.who}<b class="who">{piece.who}</b>{/if}
        <RichText text={piece.text} gaps links />
      </blockquote>
    {:else}
      <RichText text={piece.text} gaps links />
    {/if}
  {/each}
</div>

<style>
  .notes {
    isolation: isolate;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  blockquote {
    max-width: 70ch;
    margin: 0.5rem 0;
    padding: 0.5rem 0.875rem;
    border-radius: 0.625rem;
    background: var(--gp-soft);
    font-size: 1.0625rem;
  }

  blockquote > :global(:last-child) {
    margin-bottom: 0;
  }

  .who {
    display: block;
    color: var(--gp);
    font-size: 0.875rem;
  }
</style>
