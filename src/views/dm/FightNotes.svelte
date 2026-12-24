<!--
  The encounter's notes in its fight, to be read: who flees when, what the boss wants. Long ones are folded, so that the
  loot pile under them stays in view.
-->
<script lang="ts">
  import type { DmTexts } from '../../dm/texts.ts';

  interface Props {
    text: string;
    d: DmTexts;
  }

  let { text, d }: Props = $props();
  const id = $props.id();
  let open = $state(false);
  let whole = $state(0);
  /** How much is seen of it folded. Measured a moment after "Show less", so kept while all of it is open: the button would
      go for that moment, and the keyboard's place with it. */
  let folded = $state(0);
  const measure = (height: number | null | undefined) => {
    if (!open) folded = height ?? 0;
  };
  const long = $derived(open || whole > folded + 1);
</script>

<section class="panel" aria-labelledby={id}>
  <h2 {id}>{d.notes}</h2>
  <div class={['text', { open }]} bind:clientHeight={null, measure}>
    <p bind:offsetHeight={whole}>{text.trim()}</p>
  </div>
  {#if long}
    <button type="button" class="flush" aria-expanded={open} onclick={() => (open = !open)}>
      {open ? d.notesLess : d.notesAll}
    </button>
  {/if}
</section>

<style>
  .panel {
    min-width: 0;
    margin: 0;
  }

  h2 {
    margin: 0;
    font-size: 1rem;
    font-weight: 800;
  }

  /* Six whole lines: a line cut through the middle would look broken. */
  .text {
    max-height: calc(6 * 1.45em);
    margin-top: 0.25rem;
    overflow: hidden;
    line-height: 1.45;
  }

  .text.open {
    max-height: none;
  }

  p {
    margin: 0;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
</style>
