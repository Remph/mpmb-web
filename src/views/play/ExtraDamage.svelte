<!--
  The roll card's switches for what can add to an attack's damage: a magic weapon's dice, a versatile weapon in two
  hands, a feat's bonus. What comes with every hit starts on, the rest waits for the player ("vs Dragons").
-->
<script lang="ts">
  import type { Texts } from '../../i18n.ts';
  import { formulaText } from '../../dice/dice.ts';
  import { dice } from '../../play/dice.svelte.ts';
  import type { DamageAsk } from '../../play/dice.svelte.ts';
  import { signed } from '../../signed.ts';

  let { ask, t }: { ask: DamageAsk; t: Texts } = $props();
</script>

{#if ask.extras && (ask.extras.list.length || ask.extras.twoHanded)}
  <div class="extras" role="group" aria-label={t.diceExtra}>
    {#if ask.extras.twoHanded}
      <button type="button" aria-pressed={dice.twoHands(ask)} onclick={() => dice.flipHands(ask)}>
        <b>{formulaText(ask.extras.twoHanded)}</b> <small>{t.diceTwoHands}</small>
      </button>
    {/if}
    {#each ask.extras.list as extra (extra.key)}
      {const dicePart = $derived(extra.formula.groups.length ? `+${formulaText(extra.formula)}` : '')}
      <button type="button" aria-pressed={dice.isExtraOn(ask, extra)} onclick={() => dice.flipExtra(ask, extra)}>
        <b>{dicePart || signed(extra.formula.bonus)}</b> <small>{extra.label || ask.type}</small>
      </button>
    {/each}
  </div>
{/if}

<style>
  .extras {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    margin: 0 0.625rem 0.625rem 0;
  }

  button {
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    justify-content: center;
    gap: 0.375rem;
    padding: 0.375rem 0.75rem;
    font-weight: 400;
  }

  b {
    font-weight: 800;
    white-space: nowrap;
  }

  /* A long condition ("If moved 20 ft and hit ≤Large") wraps inside its button. */
  small {
    min-width: 0;
    font-size: 0.8125rem;
    text-align: left;
    overflow-wrap: anywhere;
  }
</style>
