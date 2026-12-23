<!-- Terrain whose count has come: what happens, above the stat block, until the game master is done with it. -->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import { textLines } from '../../dm/marks.ts';
  import type { Terrain } from '../../dm/terrain.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import MarkedText from './MarkedText.svelte';
  import { whenText } from './terrain-text.ts';

  interface Props {
    terrain: Terrain;
    /** Its text in the units picked. */
    text: string;
    dice: boolean;
    ondone: () => void;
    d: DmTexts;
  }

  let { terrain, text, dice, ondone, d }: Props = $props();
</script>

<section class="panel remind" aria-label={terrain.name}>
  <div class="what">
    <h2>{terrain.name}</h2>
    <p class="when">{fill(d.terrainOn, { at: terrain.at, when: whenText(terrain, d) })}</p>
    {#each textLines(text) as line, i (i)}
      {#if line.text.trim()}
        <p>
          {#if line.roll !== null}<b>{line.roll}</b>{' '}{/if}<MarkedText text={line.text} {dice} />
        </p>
      {/if}
    {/each}
  </div>
  <button type="button" class="primary" aria-label={fill(d.doneWith, { name: terrain.name })} onclick={ondone}>
    {d.done}
  </button>
</section>

<style>
  .remind {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.75rem;
    min-width: 0;
    margin: 0;
    border-color: var(--stat-pp);
    background: var(--stat-pp-soft);
  }

  .what {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  h2 {
    margin: 0;
    font-size: 1.125rem;
    font-weight: 800;
  }

  p {
    margin: 0.125rem 0 0;
  }

  .when {
    margin: 0;
    color: var(--stat-pp);
    font-size: 0.875rem;
    font-weight: 700;
  }
</style>
