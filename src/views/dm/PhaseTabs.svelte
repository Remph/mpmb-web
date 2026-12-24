<!--
  A monster's phases to pick from: in the editor the one typed, in the monster list the one looked at. In a fight there
  are no tabs: there a phase is started, not looked at (PhaseBar.svelte).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { fill } from '../../i18n.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import { tabInk } from '../tab-ink.ts';

  interface Props {
    /** How many there are, the monster's first block counted. */
    count: number;
    /** Their names, where they should show ('' for one without). */
    names?: readonly string[];
    /** The open one, from 0. */
    at: number;
    onpick: (index: number) => void;
    d: DmTexts;
    /** After the last one ("+ Add a phase"). */
    children?: Snippet;
  }

  let { count, names = [], at, onpick, d, children }: Props = $props();
  const label = (index: number) =>
    fill(names[index] ? d.phaseNamed : d.phase, { number: index + 1, name: names[index] ?? '' });
</script>

<div class="line-tabs phases" role="group" aria-label={d.phases} {@attach tabInk()}>
  {#each { length: count }, index (index)}
    <button type="button" aria-pressed={at === index} onclick={() => onpick(index)}>{label(index)}</button>
  {/each}
  {@render children?.()}
</div>
