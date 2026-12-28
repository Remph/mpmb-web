<!-- MOCK-UP: the switches for an attack's extra damage. -->
<script lang="ts">
  import { formulaText } from '../../dice/dice.ts';
  import { gripOn, isOnNow, switches, word } from '../../play/mock/extras.svelte.ts';
  import type { Extras } from '../../play/mock/extras.svelte.ts';
  let { extras, small = false }: { extras: Extras; small?: boolean } = $props();
</script>

{#if extras.list.length || extras.grip}
  <div class={['extras', { small }]} role="group" aria-label={word('Extra damage', 'Zusätzlicher Schaden')}>
    {#if extras.grip}
      <button type="button" aria-pressed={gripOn(extras)} onclick={() => switches.flip(extras.gripKey, false)}>
        <b>{formulaText(extras.grip)}</b> <small>{word('Two hands', 'Zwei Hände')}</small>
      </button>
    {/if}
    {#each extras.list as e (e.key)}
      <button type="button" aria-pressed={isOnNow(e)} onclick={() => switches.flip(e.key, e.on)}>
        <b>{e.amount}</b> <small>{e.label}</small>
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
    align-items: baseline;
    justify-content: center;
    gap: 0.375rem;
    padding: 0.375rem 0.75rem;
    min-height: 44px;
    align-items: center;
    font-weight: 400;
  }

  button[aria-pressed='false'] {
    color: var(--ink-muted);
  }

  b {
    font-weight: 800;
  }

  small {
    font-size: 0.8125rem;
    text-align: left;
  }

  .small {
    grid-column: 1 / -1;
    margin: 0.375rem 0 0;
  }

  .small button {
    flex: 0 1 auto;
  }
</style>
