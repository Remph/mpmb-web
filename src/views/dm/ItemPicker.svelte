<!--
  "From the list" at the treasure: MPMB's magic items and those of the game master's add-on scripts, the scripts' own
  first, in the window the sheet picks its magic items in. Another name can be typed there too.
-->
<script lang="ts">
  import { pickerGroups } from '../../build/magic-items.ts';
  import { dmItems } from '../../dm/items.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import type { MagicItemEntry } from '../../engine/gear.ts';
  import type { ListedMagicItem } from '../../engine/magic-item-text.ts';
  import type { Texts } from '../../i18n.ts';
  import Modal from '../../popups/Modal.svelte';
  import GearPick from '../build/GearPick.svelte';

  interface Props {
    onpick: (name: string) => void;
    onclose: () => void;
    d: DmTexts;
    t: Texts;
  }

  let { onpick, onclose, d, t }: Props = $props();
  void dmItems.need();

  const entry = (item: ListedMagicItem): MagicItemEntry => ({
    name: item.name,
    type: item.type ?? '',
    rarity: item.rarity ?? '',
    attunement: Boolean(item.attunement),
    description: item.description ?? '',
    choices: item.choices.length > 0,
  });
  const groups = $derived.by(() => {
    const all = [...(dmItems.items ?? [])].sort((a, b) => a.name.localeCompare(b.name, t.locale));
    // The scripts' few items by name, not kind by kind.
    const own = all
      .filter((item) => item.added)
      .flatMap((item) => pickerGroups([entry(item)], t))
      .flatMap((group) => group.options);
    return [
      ...(own.length ? [{ title: d.chooseItemOwn, options: own }] : []),
      ...pickerGroups(all.filter((item) => !item.added).map(entry), t),
    ];
  });
</script>

{#if dmItems.items}
  <GearPick
    title={d.chooseItemTitle}
    line={d.chooseItemLine}
    {groups}
    current=""
    magic={false}
    placeholder={t.magicItemPlaceholder}
    ontake={(name) => onpick(name)}
    {onclose}
    {t}
  />
{:else}
  <Modal title={d.chooseItemTitle} onescape={onclose} closeLabel={d.close} wide>
    <p role="status">{dmItems.failed ? d.itemsFailed : d.itemsReading}</p>
  </Modal>
{/if}
