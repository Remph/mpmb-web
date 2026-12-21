<!--
  A magic item's rarity in the add window and the item window: the rules' six words, or none.
-->
<script lang="ts">
  import type { Texts } from '../../i18n.ts';
  import { RARITIES, type Rarity } from '../../lager/lager.ts';
  import { rarityWord } from './rarity.ts';

  interface Props {
    value: Rarity | '';
    disabled?: boolean;
    t: Texts;
  }

  let { value = $bindable(), disabled = false, t }: Props = $props();
</script>

<label class="field">
  <span>{t.lagerRarity}</span>
  <select bind:value {disabled}>
    <option value="">{rarityWord('', t)}</option>
    {#each RARITIES as rarity (rarity)}
      <option value={rarity}>{rarityWord(rarity, t)}</option>
    {/each}
  </select>
</label>

<style>
  .field {
    display: grid;
    gap: 0.25rem;
  }

  .field > span {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
  }

  select {
    width: 100%;
    min-height: var(--tap);
    padding: 0 0.625rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
  }
</style>
