<!--
  A creature's limited uses in a fight, as the dots of the players' sheet (Dots.svelte): full ones are left. An ability
  that recharges gets a button while it is used: it rolls the d6, says what came, and gives the use back on a success.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { fill } from '../../i18n.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import { rechargeText, rollD6, usedOf, type Uses } from '../../dm/uses.ts';
  import Dots from '../play/Dots.svelte';

  interface Props {
    uses: Uses;
    /** What the creature has used, by key (Combatant.used). */
    counts: Readonly<Record<string, number>>;
    onuse: (key: string, used: number) => void;
    d: DmTexts;
    locale: string;
  }

  let { uses, counts, onuse, d, locale }: Props = $props();
  const used = $derived(usedOf(counts, uses));
  /** The last d6, until a dot is tapped. */
  let rolled: number | null = $state(null);
  let box: HTMLElement | undefined = $state();

  const numbers = $derived(uses.recharge === null ? '' : rechargeText(uses.recharge));
  const rolledText = $derived.by(() => {
    if (rolled === null || uses.recharge === null) return '';
    return fill(rolled >= uses.recharge ? d.rolledBack : d.rolledNot, { roll: rolled });
  });

  async function roll() {
    rolled = rollD6();
    if (rolled < (uses.recharge ?? 0)) return;
    onuse(uses.key, 0);
    // The button goes with the use it gave back: the focus moves to the dot instead of getting lost.
    await tick();
    box?.querySelector<HTMLElement>('.dot')?.focus();
  }
  function change(next: number) {
    rolled = null;
    onuse(uses.key, next);
  }
</script>

<!-- The app's own words, inside an ability's text that may be in another language. -->
<span class="uses" lang={locale} bind:this={box}>
  {#if uses.recharge !== null}
    <span class="rolled" role="status">{rolledText}</span>
    {#if used > 0}
      <button type="button" class="roll" aria-label={fill(d.rollForNamed, { numbers, name: uses.name })} onclick={roll}>
        {fill(d.rollFor, { numbers })}
      </button>
    {/if}
  {/if}
  <Dots total={uses.total} {used} name={uses.name} onchange={change} t={d} />
</span>

<style>
  /* Over the tap area of a spell's name in the next line (StatBlock). */
  .uses {
    position: relative;
    z-index: 1;
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    max-width: 100%;
  }

  .rolled {
    color: var(--ink-muted);
    font-size: 0.8125rem;
    font-weight: 700;
  }

  .rolled:not(:empty) {
    margin-right: 0.5rem;
  }

  .roll {
    font-size: 0.875rem;
    white-space: nowrap;
  }
</style>
