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
  let seen = $state(0);
  // With "Show all" on, all of it is seen: the button must stay to fold it again.
  const long = $derived(open || whole > seen + 1);
</script>

<section class="panel" aria-labelledby={id}>
  <h2 {id}>{d.notes}</h2>
  <div class="text" class:open bind:clientHeight={seen}><p bind:offsetHeight={whole}>{text.trim()}</p></div>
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
