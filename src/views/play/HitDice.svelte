<!-- The hit dice with their steppers: in the hit points card, and on a phone in a window behind their tile. -->
<script lang="ts">
  import type { Texts } from '../../i18n.ts';
  import type { HitDice } from '../../play/read.ts';
  import { hitDieSteps } from '../../play/write.ts';
  import type { Step } from '../../session.svelte.ts';
  import Stepper from './Stepper.svelte';

  interface Props {
    dice: HitDice[];
    disabled: boolean;
    change: (steps: Step[]) => void;
    t: Texts;
  }

  let { dice, disabled, change, t }: Props = $props();
</script>

<div class="dice">
  <span class="label">{t.hitDice}</span>
  {#each dice as hd (hd.row)}
    <span class="die">
      <span>{hd.die}</span>
      <Stepper
        text={`${hd.total - hd.used}/${hd.total}`}
        name={`${t.hitDice} ${hd.die}`}
        canLess={hd.used < hd.total}
        canMore={hd.used > 0}
        {disabled}
        onless={() => change(hitDieSteps(hd, 1))}
        onmore={() => change(hitDieSteps(hd, -1))}
        {t}
      />
    </span>
  {/each}
</div>

<style>
  .label {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .dice {
    align-items: center;
    margin-top: 0.5rem;
    row-gap: 0;
  }

  .label {
    flex-basis: 100%;
  }

  /*
   * Hit dice: one die per row on a shared grid, so "d8" and "d10" take the same column
   * and every row's − button, count and + button line up. The count already has a fixed width in the Stepper
   * (wide enough for "20/20"), so a shared die column is all the rows need.
   */
  .dice {
    display: grid;
    grid-template-columns: max-content max-content;
    justify-content: start;
    column-gap: 0.5rem;
  }

  .dice .label {
    grid-column: 1 / -1;
  }

  /* The die's name and its stepper become the grid's two cells. */
  .die {
    display: contents;
    font-weight: 700;
  }
</style>
