<!--
  The magic items as tiles, one open at a time with its text, its Drink button (a healing potion) and its attunement.
  "Change" opens the window that adds and removes them.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import type { Texts, UiKey } from '../../i18n.ts';
  import type { Step } from '../../session.svelte.ts';
  import type { BuilderInfo } from '../../engine/builder.ts';
  import { potionOf } from '../../play/potions.ts';
  import type { Potion } from '../../play/potions.ts';
  import type { Inventory, MagicItem, Rarity } from '../../play/read.ts';
  import type { FieldViews } from '../../worker/views.ts';
  import DrinkButton from './DrinkButton.svelte';
  import MagicItemsWindow from './MagicItemsWindow.svelte';

  interface Props {
    fields: FieldViews;
    inventory: Inventory;
    disabled: boolean;
    change: (steps: Step[]) => void;
    /** MPMB's lists, for "Change magic items". */
    load: () => Promise<BuilderInfo | null>;
    ondrink: (name: string, potion: Potion, from: HTMLElement) => void;
    t: Texts;
  }

  let { fields, inventory, disabled, change, load, ondrink, t }: Props = $props();

  let changingMagic = $state(false);
  const attuned = $derived(inventory.magicItems.filter((item) => item.attuned).length);
  /** The magic item whose text is open under the tiles, by row: one at a time, like the Actions card. */
  let itemOpen: number | null = $state(null);
  const openItem = $derived(inventory.magicItems.find((item) => item.row === itemOpen) ?? null);
  /** A healing potion picked from MPMB's magic items drinks like one in the gear list, without a count. */
  const openPotion = $derived(openItem ? potionOf(openItem.name) : null);

  const RARITY_WORD: Record<Rarity, UiKey> = {
    common: 'rarityCommon',
    uncommon: 'rarityUncommon',
    rare: 'rarityRare',
    'very rare': 'rarityVeryRare',
    legendary: 'rarityLegendary',
    artifact: 'rarityArtifact',
  };

  /** "Uncommon · needs attunement" under a tapped item's name. */
  function kindOf(item: MagicItem): string {
    const line = [item.rarity ? t[RARITY_WORD[item.rarity]] : '', item.attunable ? t.needsAttunement : '']
      .filter(Boolean)
      .join(' · ');
    return line.charAt(0).toUpperCase() + line.slice(1);
  }
</script>

{#if changingMagic}
  <MagicItemsWindow {fields} {disabled} {change} {load} onclose={() => (changingMagic = false)} {t} />
{/if}

<section class="panel" aria-labelledby="magic-title">
  <div class="head">
    <h2 id="magic-title">{t.magicItems}</h2>
    {#if attuned}<span class="muted">{attuned} {t.attuned}</span>{/if}
    <button type="button" class="change" aria-label={t.magicItemsChangeLabel} onclick={() => (changingMagic = true)}>
      {t.magicItemsChange}
    </button>
  </div>
  <!-- Tiles like the Actions card, in one quiet tint: the kind colours mean actions there. -->
  {#if inventory.magicItems.length}
    <div class="items">
      {#each inventory.magicItems as item (item.row)}
        {#if item.description || item.attunable || item.rarity}
          <button
            type="button"
            class="item"
            aria-expanded={itemOpen === item.row}
            aria-controls="magic-text"
            onclick={() => (itemOpen = itemOpen === item.row ? null : item.row)}
          >
            {item.name}{#if item.attuned}<span class="tag">{t.attuned}</span>{/if}
          </button>
        {:else}
          <span class="item">
            {item.name}{#if item.attuned}<span class="tag">{t.attuned}</span>{/if}
          </span>
        {/if}
      {/each}
      {#if openItem}
        {@const kind = kindOf(openItem)}
        <div class="text" id="magic-text">
          <b>{openItem.name}</b>
          {#if kind}<p class="kind">{kind}</p>{/if}
          {#if openItem.description}<p>{openItem.description}</p>{/if}
          {#if openPotion}
            {@const itemPotion = openPotion}
            {@const name = openItem.name}
            <DrinkButton {name} {disabled} onclick={(from) => ondrink(name, itemPotion, from)} {t} />
          {/if}
          <!-- MPMB's own attunement box: ticking it applies the item's features, unticking removes them.
               The rules allow three; MPMB doesn't stop a fourth, so neither do we. -->
          {#if openItem.attunable}
            <div class="attune">
              <button
                type="button"
                class="chip switch"
                class:on={openItem.attuned}
                aria-pressed={openItem.attuned}
                {disabled}
                onclick={() => change([{ click: `Extra.Magic Item Attuned ${openItem.row}` }])}
              >
                <span class="dot" aria-hidden="true"></span>{t.attuneSwitch}
              </button>
              {#if !openItem.attuned && attuned >= 3}<span class="muted">
                  {fill(t.attuneFull, { n: String(attuned) })}
                </span>{/if}
            </div>
          {/if}
        </div>
      {/if}
    </div>
  {:else}
    <p class="muted">{t.noItems}</p>
  {/if}
</section>

<style>
  .panel {
    margin-bottom: 0.625rem;
  }

  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }

  /* Like "Change weapons" on the Combat tab: quiet, the panel's own content comes first. */
  .change {
    margin-left: auto;
    padding: 0 0.75rem;
    color: var(--accent);
    font-weight: 600;
  }

  .head:has(.change) {
    align-items: center;
    margin-bottom: 0.25rem;
  }

  .head:has(.change) h2 {
    margin: 0;
  }

  /* Narrow phones in German: "Magische Gegenstände · 2 eingestimmt" leaves "Ändern" too little room, so it wraps. */
  @media (max-width: 699px) {
    .head:has(.change) {
      flex-wrap: wrap;
    }

    .change {
      flex: none;
    }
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

  .items {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
    gap: 0.25rem;
  }

  /* One 44 px line like an action tile; long names wrap and push the tag below. */
  .item {
    display: flex;
    flex-wrap: wrap;
    align-content: center;
    align-items: baseline;
    gap: 0.125rem 0.375rem;
    min-height: var(--tap);
    padding: 0.375rem 0.625rem;
    border: 1px solid transparent;
    border-radius: 0.5rem;
    background: color-mix(in srgb, var(--ink) 6%, var(--surface));
    color: var(--ink);
    font: inherit;
    font-size: 0.9375rem;
    font-weight: 700;
    text-align: left;
  }

  button.item:not(:disabled):hover {
    background: color-mix(in srgb, var(--ink) 6%, var(--surface));
    border-color: var(--ink-muted);
  }

  button.item[aria-expanded='true'],
  button.item[aria-expanded='true']:not(:disabled):hover {
    background: var(--ink);
    color: var(--surface);
  }

  .item .tag {
    margin: 0;
  }

  button.item[aria-expanded='true'] .tag {
    background: color-mix(in srgb, var(--surface) 20%, transparent);
    color: var(--surface);
  }

  .text {
    grid-column: 1 / -1;
    padding: 0.625rem 0.75rem;
    border-radius: 0.5rem;
    background: var(--paper);
    font-size: 0.9375rem;
    line-height: 1.45;
  }

  .text p {
    margin: 0.25rem 0 0;
    white-space: pre-line;
  }

  .text p.kind {
    margin: 0.125rem 0 0.375rem;
    color: var(--ink-muted);
  }

  .attune {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.75rem;
    margin-top: 0.5rem;
  }

  /* The switch as in the Damage window's effects: an empty ring when off, a filled dot when on. */
  .chip.switch {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-height: var(--tap);
    border-radius: 0.5rem;
    font-weight: 500;
  }

  .dot {
    width: 0.75rem;
    height: 0.75rem;
    border: 2px solid currentColor;
    border-radius: 50%;
  }

  .chip.on {
    border-color: var(--accent);
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 700;
  }

  .chip.on .dot {
    background: currentColor;
  }

  .text :global(.drink) {
    margin-top: 0.5rem;
  }

  .tag {
    padding: 0.125rem 0.5rem;
    border-radius: 0.375rem;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 0.75rem;
    font-weight: 700;
  }
</style>
