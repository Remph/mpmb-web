<!-- A line of MPMB's text on paper: its bold and italic words, and the words of a turn in the colour of their kind. -->
<script lang="ts">
  import { actionPieces } from '../../play/action-words.ts';
  import { textRuns } from '../../play/read.ts';

  let { text }: { text: string } = $props();
</script>

{#each textRuns(text) as run, i (i)}{#if run.bold}<b>{run.text}</b>{:else if run.italic}<i>
      {run.text}
    </i>{:else}{#each actionPieces(run.text) as piece, k (k)}{#if piece.kind}<b class={piece.kind}>
          {piece.text}
        </b>{:else}{piece.text}{/if}{/each}{/if}{/each}
