<!--
  A magic item's rarity in the add window and the item window: the rules' six words, or none.
-->
<script lang="ts">
  import type { Texts } from '../../i18n.ts';
  import { RARITIES, type Rarity } from '../../lager/lager.ts';
  import LagerField from './LagerField.svelte';
  import { rarityWord } from './rarity.ts';

  interface Props {
    value: Rarity | '';
    disabled?: boolean;
    t: Texts;
  }

  let { value = $bindable(), disabled = false, t }: Props = $props();
</script>

<LagerField label={t.lagerRarity}>
  <select class="text-box" bind:value {disabled}>
    <option value="">{rarityWord('', t)}</option>
    {#each RARITIES as rarity (rarity)}
      <option value={rarity}>{rarityWord(rarity, t)}</option>
    {/each}
  </select>
</LagerField>
