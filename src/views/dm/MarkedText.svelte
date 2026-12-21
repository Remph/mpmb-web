<!--
  A stat block's text with its key words marked (src/dm/marks.ts): to hit and save DCs in the accent, damage as a bold
  number on a grey chip (its dice beside it when the "Damage dice" switch is on), conditions in the conditions' colour.
-->
<script lang="ts">
  import { marked } from '../../dm/marks.ts';

  interface Props {
    text: string;
    dice: boolean;
  }

  let { text, dice }: Props = $props();
  const segments = $derived(marked(text));
</script>

{#each segments as segment, i (i)}{#if segment.kind === 'hit'}<span class="hit">
      {segment.text}
    </span>{:else if segment.kind === 'damage'}<span class="dmg">
      {segment.text}{#if dice && segment.dice}<span class="dice">{' '}({segment.dice})</span>{/if}
    </span>{:else if segment.kind === 'condition'}<span class="cond">
      {segment.text}
    </span>{:else if segment.kind === 'em'}<em>{segment.text}</em>{:else if segment.kind === 'strong'}<strong>
      {segment.text}
    </strong>{:else}{segment.text}{/if}{/each}

<style>
  /* Three marks, one look each: nothing else in a text is coloured. */
  .hit {
    padding: 0 0.3125rem;
    border-radius: 0.25rem;
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 800;
    white-space: nowrap;
  }

  .dmg {
    padding: 0 0.3125rem;
    border-radius: 0.25rem;
    background: var(--paper);
    font-weight: 800;
    white-space: nowrap;
  }

  .dice {
    color: var(--accent);
    font-weight: 700;
  }

  /* The conditions' own colour, as in the play view's Effects and the fight's order. */
  .cond {
    color: var(--stat-dc);
    font-weight: 800;
  }
</style>
