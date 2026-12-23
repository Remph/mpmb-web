<!--
  The search, the Filter and "Change several" above the Lager's list. The Filter folds its choices open under the
  search (where an item is, who carries it, its rarity), so the list below changes with each tap; folded, what is on
  stays as chips.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import {
    filterCounts,
    filterSize,
    NO_FILTER,
    RARITIES,
    toggled,
    type Lager,
    type LagerFilter,
    type PlaceKind,
  } from '../../lager/lager.ts';
  import { rarityWord } from './rarity.ts';

  interface Props {
    lager: Lager;
    query: string;
    filter: LagerFilter;
    /** The Filter's choices are folded open under the search. */
    filterOpen: boolean;
    /** What the filter and the search leave of the magic items: the line under the open Filter. */
    shownCount: number;
    /** "Change several" is on: the Filter steps aside for its hint. */
    several: boolean;
    readonly: boolean;
    onseveral: () => void;
    t: Texts;
  }

  let {
    lager,
    query = $bindable(),
    filter = $bindable(),
    filterOpen = $bindable(),
    shownCount,
    several,
    readonly,
    onseveral,
    t,
  }: Props = $props();

  let searchInput: HTMLInputElement | undefined = $state();
  let filterButton: HTMLButtonElement | undefined = $state();
  let doneButton: HTMLButtonElement | undefined = $state();
  let severalButton: HTMLButtonElement | undefined = $state();
  let severalHint: HTMLElement | undefined = $state();

  const counts = $derived(filterCounts(lager, filter));
  const filtering = $derived(filterSize(filter) > 0);
  const hasPlaces = $derived(Boolean(lager.groups.some((group) => group.kind === 'place')));
  const hasCounts = $derived(Boolean(lager.groups.some((group) => group.kind === 'count')));
  const PLACES: readonly [PlaceKind, 'lagerFilterLager' | 'lagerFilterCharacter' | 'lagerFilterGone'][] = [
    ['lager', 'lagerFilterLager'],
    ['character', 'lagerFilterCharacter'],
    ['gone', 'lagerFilterGone'],
  ];
  const placeWord = (kind: PlaceKind): string => t[PLACES.find(([each]) => each === kind)?.[1] ?? 'lagerFilterLager'];
  /** The filter's choices that are on, as chips under the search, each with its own way off. */
  const onChips = $derived([
    ...filter.places.map((kind) => ({ key: `p-${kind}`, text: placeWord(kind), off: () => toggle('places', kind) })),
    ...filter.who.map((name) => ({ key: `w-${name}`, text: name, off: () => toggle('who', name) })),
    ...filter.rarities.map((rarity) => ({
      key: `r-${rarity}`,
      text: rarityWord(rarity, t),
      off: () => toggle('rarities', rarity),
    })),
  ]);

  function toggle<K extends keyof LagerFilter>(section: K, value: LagerFilter[K][number]): void {
    filter = toggled(filter, section, value);
  }

  /**
   * After a button that goes away with its own tap (Done, a chip's ×, "Clear filters"): the focus goes to the place
   * that stays, here the Filter button or the open choices' Done, instead of falling to the page.
   */
  async function focusAfter(change: () => void, target: () => HTMLElement | undefined): Promise<void> {
    change();
    await tick();
    target()?.focus();
  }

  /** For the panel, which switches "Change several" on and off: the button tapped for it goes away. */
  export function focusSeveralHint(): void {
    severalHint?.focus();
  }

  export function focusSeveralButton(): void {
    severalButton?.focus();
  }
</script>

<div class="find">
  <span class="search">
    <input
      bind:this={searchInput}
      type="search"
      placeholder={t.lagerSearch}
      aria-label={t.lagerSearch}
      bind:value={query}
    />
    {#if query}
      <button
        type="button"
        class="clear"
        aria-label={t.lagerSearchClear}
        onclick={() => {
          query = '';
          searchInput?.focus();
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    {/if}
  </span>
  <!-- Filter and "Change several" stay together: on a phone they drop under the search as one row. -->
  {#if (hasPlaces || hasCounts) && !several}
    <span class="tools">
      {#if hasPlaces}
        <button
          bind:this={filterButton}
          type="button"
          class="filter-button"
          class:on={filtering}
          aria-expanded={filterOpen}
          aria-controls="lager-filter"
          onclick={() => (filterOpen = !filterOpen)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" /></svg>{t.lagerFilter}
          {#if filtering}<span class="badge" aria-hidden="true">{filterSize(filter)}</span><span class="sr-only">
              {fill(t.lagerFilterOn, { count: filterSize(filter) })}
            </span>{/if}
        </button>
      {/if}
      {#if hasCounts}
        <button bind:this={severalButton} type="button" class="several" disabled={readonly} onclick={onseveral}>
          {t.lagerSeveral}
        </button>
      {/if}
    </span>
  {/if}
</div>
{#if several}<p class="several-hint" tabindex="-1" bind:this={severalHint}>{t.lagerSeveralHint}</p>{/if}
{#if filterOpen && hasPlaces && !several}
  <div class="choices" id="lager-filter">
    <fieldset>
      <legend>{t.lagerPlace}</legend>
      <div class="chips">
        {#each PLACES as [kind, word] (kind)}
          <button type="button" aria-pressed={filter.places.includes(kind)} onclick={() => toggle('places', kind)}>
            {t[word]} <span class="count">{counts.places[kind]}</span>
          </button>
        {/each}
      </div>
    </fieldset>
    {#if counts.who.size}
      <fieldset>
        <legend>{t.lagerFilterWho}</legend>
        <div class="chips">
          {#each counts.who as [name, count] (name)}
            <button type="button" aria-pressed={filter.who.includes(name)} onclick={() => toggle('who', name)}>
              {name} <span class="count">{count}</span>
            </button>
          {/each}
        </div>
      </fieldset>
    {/if}
    <fieldset>
      <legend>{t.lagerRarity}</legend>
      <div class="chips">
        {#each [...RARITIES, ''] as const as rarity (rarity)}
          <button
            type="button"
            class="rarity {rarity ? rarity.replace(' ', '-') : 'none'}"
            aria-pressed={filter.rarities.includes(rarity)}
            onclick={() => toggle('rarities', rarity)}
          >
            {rarityWord(rarity, t)} <span class="count">{counts.rarities[rarity]}</span>
          </button>
        {/each}
      </div>
    </fieldset>
    <div class="choices-foot">
      <p role="status">{fill(t.lagerFilterShown, { count: shownCount })}</p>
      {#if filtering}
        <button
          type="button"
          class="quiet"
          onclick={() =>
            void focusAfter(
              () => (filter = NO_FILTER),
              () => doneButton,
            )}
        >
          {t.lagerFilterClear}
        </button>
      {/if}
      <button
        bind:this={doneButton}
        type="button"
        onclick={() =>
          void focusAfter(
            () => (filterOpen = false),
            () => filterButton,
          )}
      >
        {t.done}
      </button>
    </div>
  </div>
{:else if filtering && !several}
  <div class="on-chips">
    {#each onChips as chip (chip.key)}
      <button
        type="button"
        aria-label={fill(t.lagerFilterRemove, { name: chip.text })}
        onclick={() => void focusAfter(chip.off, () => filterButton)}
      >
        {chip.text}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
      </button>
    {/each}
    <button
      type="button"
      class="quiet"
      onclick={() =>
        void focusAfter(
          () => (filter = NO_FILTER),
          () => filterButton,
        )}
    >
      {t.lagerFilterClear}
    </button>
  </div>
{/if}

<style>
  input[type='search'] {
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

  .search {
    position: relative;
    display: block;
    margin-bottom: 0.5rem;
  }

  /* Room for the clear button, which sits inside the box's right end. */
  .search input {
    padding-right: 2.75rem;
  }

  /* Our own clear button on every browser: Safari's built-in one is too small to hit on a tablet, Firefox has none. */
  .search input::-webkit-search-cancel-button {
    appearance: none;
  }

  .clear {
    position: absolute;
    top: 0;
    right: 0;
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    padding: 0;
    border-color: transparent;
    background: none;
    color: var(--ink-muted);
  }

  .clear svg {
    width: 1.125rem;
    height: 1.125rem;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-width: 2.25;
  }

  /* The Filter's choices, folded open under the search on a ground of their own: they float over the list's flow. */
  .choices {
    margin-bottom: 0.75rem;
    padding: 0.75rem 0.75rem 0.5rem;
    border: 1px solid var(--line);
    border-radius: 0.625rem;
    background: var(--paper);
  }

  .choices fieldset {
    min-width: 0;
    margin: 0 0 0.75rem;
    padding: 0;
    border: 0;
  }

  .choices legend {
    margin-bottom: 0.375rem;
    padding: 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
  }

  .chips,
  .on-chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.375rem;
  }

  /* A choice is a chip like the item window's places; the names are the players' own, so a long one wraps. */
  .chips button {
    max-width: 100%;
    padding: 0 0.75rem;
    border-radius: 0.5rem;
    overflow-wrap: anywhere;
  }

  .chips button[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 700;
  }

  /* A rarity's chip in its colour, so the list's tags and the choices match. */
  .chips button.rarity:not(.none) {
    border-color: var(--rarity-line);
    color: var(--rarity);
  }

  .chips button.rarity:not(.none)[aria-pressed='true'] {
    border-color: var(--rarity);
    background: var(--rarity-soft);
  }

  .choices-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .choices-foot p {
    flex: 1 1 auto;
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  /* What the folded Filter has on: one chip per choice, a tap takes it out. */
  .on-chips {
    margin-bottom: 0.5rem;
  }

  .on-chips button:not(.quiet) {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    max-width: 100%;
    padding: 0 0.5rem 0 0.75rem;
    border-color: var(--accent);
    border-radius: 0.5rem;
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .on-chips svg,
  .filter-button svg {
    flex: none;
    width: 1rem;
    height: 1rem;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-width: 2.25;
  }

  .filter-button {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    padding: 0 0.875rem;
    font-weight: 600;
  }

  .filter-button.on {
    border-color: var(--accent);
    color: var(--accent);
  }

  .badge {
    display: inline-grid;
    place-items: center;
    min-width: 1.375rem;
    height: 1.375rem;
    padding: 0 0.25rem;
    border-radius: 999px;
    background: var(--accent);
    color: var(--on-accent);
    font-size: 0.8125rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  /* An unchosen rarity chip's border: its colour, faint, so the row reads as the six colours without shouting. */
  .rarity {
    --rarity-line: color-mix(in srgb, var(--rarity) 45%, var(--line));
  }

  .count {
    font-size: 0.8125rem;
  }

  /* The search with Filter and "Change several" beside it; the two drop under it together when the panel is narrow. */
  .find {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-bottom: 0.5rem;
  }

  .find .search {
    flex: 1 1 12rem;
    min-width: 0;
    margin-bottom: 0;
  }

  .tools {
    display: flex;
    flex: none;
    gap: 0.5rem;
  }

  .several {
    flex: none;
    padding: 0 0.875rem;
    font-weight: 600;
  }

  .several-hint {
    margin: 0 0 0.5rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
