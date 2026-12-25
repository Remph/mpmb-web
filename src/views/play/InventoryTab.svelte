<!--
  Magic items, gear, coins and the carried weight, each a card of its own; at the end the sheet's "Other holdings" box
  (page 3 of the PDF) and the group's Lager.
-->
<script lang="ts">
  import type { Texts } from '../../i18n.ts';
  import type { Step } from '../../session.svelte.ts';
  import type { BuilderInfo } from '../../engine/builder.ts';
  import type { MagicItemDetail, SimilarMagicItem } from '../../engine/magic-item-text.ts';
  import type { LagerStore } from '../../lager/lager.svelte.ts';
  import type { MpmbMagicItems } from '../../lager/mpmb-item.ts';
  import type { LagerSheet } from '../../lager/take-store.ts';
  import type { Potion } from '../../play/potions.ts';
  import { readInventory, valueOf } from '../../play/read.ts';
  import type { GearItem } from '../../play/read.ts';
  import { savesTyped } from '../../typed.svelte.ts';
  import type { FieldViews } from '../../worker/views.ts';
  import LagerLine from '../lager/LagerLine.svelte';
  import CoinsCard from './CoinsCard.svelte';
  import DrinkWindow, { type Drinking } from './DrinkWindow.svelte';
  import GearCard from './GearCard.svelte';
  import MagicItemsCard from './MagicItemsCard.svelte';

  interface Props {
    fields: FieldViews;
    characterId: string;
    disabled: boolean;
    change: (steps: Step[]) => void;
    /** `change` for a character by id, after the Lager answered (session.changeOn). */
    changeOn: LagerSheet['change'];
    /** MPMB's lists, for "Change magic items". */
    load: () => Promise<BuilderInfo | null>;
    /** One magic item's full entry from MPMB's list, for the Lager. */
    magicItem: (name: string) => Promise<MagicItemDetail | null>;
    /** The magic item of the list whose name is most like one that isn't in it, for the Lager. */
    similarMagicItem: (name: string) => Promise<SimilarMagicItem | null>;
    /** The group's Lager: its line ends the tab. */
    lager?: LagerStore;
    t: Texts;
  }

  let { fields, characterId, disabled, change, changeOn, load, magicItem, similarMagicItem, lager, t }: Props =
    $props();
  const mpmb: MpmbMagicItems = {
    get available() {
      return !disabled;
    },
    list: async () => (await load())?.gear.magicItems ?? null,
    item: (name) => magicItem(name),
    similar: (name) => similarMagicItem(name),
  };
  const inventory = $derived(readInventory(fields));
  /** The sheet as the Lager's Take and Store see it; a getter each, so they read the sheet as it is now. */
  const sheet: LagerSheet = {
    get id() {
      return characterId;
    },
    get name() {
      return valueOf(fields, 'PC Name').trim();
    },
    get fields() {
      return fields;
    },
    get inventory() {
      return inventory;
    },
    get disabled() {
      return disabled;
    },
    change: (id, steps) => changeOn(id, steps),
  };

  /** The healing potion whose Drink button was tapped: a gear row's, or a magic item's. */
  let drinking: Drinking | null = $state(null);

  function openDrink(name: string, potion: Potion, from: HTMLElement, item?: GearItem) {
    // A row without a number in its count (empty, or "a few") drinks without counting, like a magic item.
    const counted = item && item.amount !== null;
    drinking = { name, potion, from, amountField: counted ? item.amountField : null, amount: item?.amount ?? null };
  }

  /** Page 3's free text box. Acrobat's line breaks ("\r") become the browser's. */
  const HOLDINGS = 'Extra.Other Holdings';
  const holdings = $derived(valueOf(fields, HOLDINGS).replace(/\r/g, '\n'));
  /** Tall enough for what is there plus a line to type on. */
  const holdingsRows = $derived(Math.max(2, holdings.split('\n').length + 1));

  function saveHoldings(value: string) {
    if (value.trim() !== holdings.trim()) change([{ edit: HOLDINGS, text: value }]);
  }
</script>

<MagicItemsCard {fields} {inventory} {disabled} {change} {load} ondrink={openDrink} {t} />
<GearCard {fields} {inventory} {disabled} {change} ondrink={openDrink} {t} />
<DrinkWindow bind:drinking {fields} {disabled} {change} {t} />
<CoinsCard {inventory} {disabled} {change} {t} />

{#if fields[HOLDINGS]}
  <section class="panel" aria-labelledby="holdings-title">
    <h2 id="holdings-title">{t.otherHoldings}</h2>
    <!-- Named by the heading, the hint as its description: otherwise a screen reader names the box by the hint. -->
    <label class="holdings">
      <span class="muted" id="holdings-hint">{t.otherHoldingsHint}</span>
      <textarea
        rows={holdingsRows}
        {disabled}
        aria-labelledby="holdings-title"
        aria-describedby="holdings-hint"
        {@attach savesTyped(() => holdings, saveHoldings)}></textarea>
    </label>
  </section>
{/if}

{#if lager}<LagerLine store={lager} {mpmb} {sheet} {t} />{/if}

<style>
  .panel {
    margin-bottom: 0.625rem;
  }

  h2 {
    margin: 0 0 0.5rem;
    font-size: 1rem;
    font-weight: 800;
  }

  .muted {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .holdings {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
  }

  /* As the Profile tab's boxes: a soft field that turns white while typing. */
  .holdings textarea {
    width: 100%;
    min-height: var(--tap);
    padding: 0.5rem;
    border: 1px solid transparent;
    border-radius: 0.5rem;
    background: var(--paper);
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
    resize: vertical;
  }

  .holdings textarea:focus {
    border-color: var(--accent);
    outline: none;
    background: var(--surface);
  }
</style>
