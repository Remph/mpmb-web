<!--
  The group's Lager (M16, Nick's picks 2026-11-15): a panel down the right edge, opened from the line at the end of
  the Inventory tab. The gold, a search, the place filter, and the groups: magic items with a place each (tap the
  chip to move one), materials with a count each (− and +). A tap on an item's name opens its text and the rest of
  its fields. "+ Add" is the panel's one main action; each group also takes a quick "Add an item …" line.
  A tap on a count types a new one; "Change several" collects − and + on many materials and sends them with one
  Apply (session notes 2026-12-16, Nick picked pad + Apply).
  Everyone with a sync code sees and changes the same Lager; it asks for changes every 5 seconds while open.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import Modal from '../../popups/Modal.svelte';
  import Stepper from '../play/Stepper.svelte';
  import NumberPad from '../play/NumberPad.svelte';
  import type { LagerStore } from '../../lager/lager.svelte.ts';
  import { download } from '../../download.ts';
  import { tick } from 'svelte';
  import {
    countTo,
    draftEnd,
    draftOps,
    draftTo,
    goldText,
    importOps,
    IN_LAGER,
    LAGER_LIMITS,
    lagerFile,
    lagerFileName,
    noteLine,
    parseGold,
    placeCounts,
    placeKind,
    sameItem,
    shownGroups,
    stepDraft,
    type CountDraft,
    type LagerGroup,
    type LagerItem,
    type Op,
    type PlaceFilter,
  } from '../../lager/lager.ts';
  import { changedWhen } from './when.ts';
  import { ticking } from './now.svelte.ts';
  import { loadFolded, toggleFolded } from '../../lager/folded.ts';
  import LagerAddWindow from './LagerAddWindow.svelte';
  import LagerItemWindow from './LagerItemWindow.svelte';
  import LagerPlaceWindow from './LagerPlaceWindow.svelte';
  import LagerGroupWindow from './LagerGroupWindow.svelte';

  interface Props {
    store: LagerStore;
    onclose: () => void;
    t: Texts;
  }

  let { store, onclose, t }: Props = $props();

  // Fresh numbers while the panel is open, and a clock for "Last changed …, just now".
  $effect(() => store.watch());
  const clock = ticking();

  /** The groups this device shows folded (a tap on a group's heading). */
  const storage = typeof localStorage === 'undefined' ? undefined : localStorage;
  let folded = $state(loadFolded(storage));
  let query = $state('');
  let searchInput: HTMLInputElement | undefined = $state();
  let filter = $state<PlaceFilter>('all');
  let adding = $state<{ group: string | null } | null>(null);
  /** Windows by id, so a change from another device shows in an open window too. */
  let itemOpen = $state<string | null>(null);
  let placeOf = $state<string | null>(null);
  let groupOpen = $state<string | null>(null);
  let importBad = $state(false);
  /**
   * The gold box holds text it can't read: it stays there with a hint instead of quietly going back. Kept as the gold
   * it was typed over: once the gold changes (someone else's change), the box shows the new sum and the hint goes.
   */
  let goldBadAt = $state<number | null>(null);
  let importInput: HTMLInputElement | undefined = $state();

  const lager = $derived(store.lager);
  /** Changes only with an answer from the service; offline the panel shows the last copy, read only. */
  const readonly = $derived(store.status !== 'ready');
  const groups = $derived(lager ? shownGroups(lager, query, filter) : []);
  const counts = $derived(lager ? placeCounts(lager) : null);
  const hasPlaces = $derived(Boolean(lager?.groups.some((group) => group.kind === 'place')));
  const found = $derived(groups.some((entry) => entry.items.length));
  const goldBad = $derived(goldBadAt !== null && goldBadAt === lager?.copper);
  const FILTERS = [
    ['all', 'lagerFilterAll'],
    ['lager', 'lagerFilterLager'],
    ['character', 'lagerFilterCharacter'],
    ['gone', 'lagerFilterGone'],
  ] as const;

  const byId = (id: string | null): LagerItem | null => lager?.items.find((item) => item.id === id) ?? null;
  const groupById = (id: string | null): LagerGroup | null => lager?.groups.find((group) => group.id === id) ?? null;

  /** The item whose count is being typed in the number pad. */
  let typing = $state<string | null>(null);
  /**
   * "Change several" is on: − and + (and a typed count) only collect changes, shown in the rows, until Apply sends
   * them as one request. The magic items and the place filter step aside meanwhile; only materials have counts.
   */
  let several = $state(false);
  let draft = $state<CountDraft>({});
  let severalButton: HTMLButtonElement | undefined = $state();
  let severalHint: HTMLElement | undefined = $state();
  const draftCount = $derived(lager ? draftOps(lager, draft).length : 0);
  const hasCounts = $derived(Boolean(lager?.groups.some((group) => group.kind === 'count')));

  /** The pad's number: at once, or into the draft while "Change several" is on. */
  function typed(id: string, to: number): void {
    const item = byId(id);
    if (!lager || !item) return;
    if (several) draft = draftTo(draft, item, to);
    else {
      const op = countTo(lager, id, to);
      if (op) send([op]);
    }
  }

  /**
   * In and out of "Change several". The button that was tapped goes away, so the focus goes to the hint on the way
   * in and back to the button on the way out (it would fall to the page otherwise).
   */
  async function startSeveral(): Promise<void> {
    filter = 'all';
    several = true;
    await tick();
    severalHint?.focus();
  }

  async function endSeveral(apply: boolean): Promise<void> {
    if (apply && lager) {
      const ops = draftOps(lager, draft);
      if (ops.length) send(ops);
    }
    draft = {};
    several = false;
    await tick();
    severalButton?.focus();
  }

  function send(ops: Op[]): void {
    void store.change(ops);
  }

  /**
   * The gold box, on Enter and when it loses focus: "+50" or "−20" changes the gold by that amount; a new total goes
   * as the difference to what the box showed, so a change by someone else meanwhile isn't undone. Not on `change`:
   * Firefox fires no change when the text is the same as at the last one, so a second "+50" in a row did nothing.
   * Safe to run twice (Enter, then the blur): afterwards the box holds the new total, which changes nothing.
   */
  function goldChanged(input: HTMLInputElement): void {
    if (!lager) return;
    const entry = parseGold(input.value);
    goldBadAt = entry === null && input.value.trim() !== '' ? lager.copper : null;
    if (goldBadAt !== null) return;
    const by = entry === null ? 0 : 'by' in entry ? entry.by : entry.to - lager.copper;
    if (by) send([{ op: 'gold', by }]);
    // The new total at once ("+50" becomes the sum): the store shows a change before the service answers.
    input.value = goldText(store.lager?.copper ?? lager.copper, t.locale);
  }

  /**
   * "Add an item …" under a group, on Enter only: a tap elsewhere keeps the half-typed name in the box instead of
   * adding it for everyone. A name already there counts up (materials) instead of a second row.
   */
  function quickAdd(input: HTMLInputElement, group: LagerGroup): void {
    const name = input.value.trim();
    input.value = '';
    if (!lager || !name) return;
    const same = group.kind === 'count' ? sameItem(lager, group.id, name) : null;
    if (same) send([{ op: 'count', id: same.id, by: 1 }]);
    else {
      const place = group.kind === 'place' ? IN_LAGER : '';
      send([{ op: 'add', id: crypto.randomUUID(), group: group.id, name, count: 1, place, note: '' }]);
    }
  }

  async function importFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    let ops: Op[] | null = null;
    try {
      ops = importOps(JSON.parse(await file.text()), () => crypto.randomUUID());
    } catch {
      ops = null;
    }
    importBad = ops === null;
    if (ops) void store.importList(ops);
  }

  function saveCopy(): void {
    if (!lager) return;
    download(new Blob([JSON.stringify(lagerFile(lager), null, 2)], { type: 'application/json' }), lagerFileName());
  }
</script>

<Modal title={t.lagerTitle} onescape={onclose} closeLabel={t.close} side>
  <div class="head-line">
    {#if lager?.updated}
      <p class="muted">
        {fill(t.lagerChanged, { who: lager.by || '?', when: changedWhen(lager.updated, clock.now, t) })}
      </p>
    {/if}
    <!-- Only after a change from this device: "Last changed" shows a change at once, before the service has it. -->
    <p class="muted sync" role="status">
      {#if store.sending}{t.lagerSaving}{:else if store.sentAt !== null && !store.failed}<svg
          viewBox="0 0 24 24"
          aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg
        >{fill(t.lagerSynced, { when: changedWhen(store.sentAt, clock.now, t) })}{/if}
    </p>
  </div>
  <div class="status" role="status">
    {#if store.status === 'loading' && !lager}<p>{t.lagerLoading}</p>{/if}
    {#if store.status === 'offline'}<p class="note">{t.lagerOffline}</p>{/if}
    {#if store.status === 'error'}<p class="note">{t.lagerError}</p>{/if}
    {#if store.failed && store.status === 'ready'}<p class="note">{t.lagerFailed}</p>{/if}
  </div>

  {#if lager}
    <div class="gold">
      <label class="coin">
        <input
          type="text"
          inputmode="decimal"
          value={goldText(lager.copper, t.locale)}
          disabled={readonly}
          aria-invalid={goldBad}
          aria-describedby={goldBad ? 'lager-gold-bad' : undefined}
          oninput={() => (goldBadAt = null)}
          onkeydown={(event) => {
            if (event.key === 'Enter') goldChanged(event.currentTarget);
          }}
          onblur={(event) => goldChanged(event.currentTarget)}
        />
        <span>{t.lagerGold}</span>
      </label>
      <label class="gold-note">
        <span class="sr-only">{t.lagerGoldNote}</span>
        <input
          type="text"
          placeholder={t.lagerGoldNote}
          value={lager.goldNote}
          maxlength={200}
          disabled={readonly}
          onchange={(event) => send([{ op: 'goldNote', note: event.currentTarget.value }])}
        />
      </label>
      {#if goldBad}<p class="gold-bad" id="lager-gold-bad" role="alert">{t.lagerGoldBad}</p>{/if}
    </div>

    {#if lager.groups.length}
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
              }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button
            >
          {/if}
        </span>
        {#if hasCounts && !several}
          <button
            bind:this={severalButton}
            type="button"
            class="several"
            disabled={readonly}
            onclick={() => void startSeveral()}>{t.lagerSeveral}</button
          >
        {/if}
      </div>
      {#if several}<p class="several-hint" tabindex="-1" bind:this={severalHint}>{t.lagerSeveralHint}</p>{/if}
      {#if hasPlaces && counts && !several}
        <div class="filter" role="group" aria-label={t.lagerShow}>
          {#each FILTERS as [key, label] (key)}
            <button type="button" aria-pressed={filter === key} onclick={() => (filter = key)}
              >{t[label]} <span class="count">{counts[key]}</span></button
            >
          {/each}
        </div>
      {/if}
      {#if (query || filter !== 'all') && !found}<p class="muted">{t.lagerNothing}</p>{/if}

      {#each groups as { group, items, total } (group.id)}
        {#if (items.length || (!query && filter === 'all')) && !(several && group.kind === 'place')}
          <!-- A search or a place filter opens folded groups: what it found must show. The filter hides the materials
               (shownGroups), and their folding stays as it was for when it's off. -->
          {@const finding = Boolean(query) || filter !== 'all'}
          {@const open = !folded.has(group.id) || finding}
          <section class="group" aria-label={group.name}>
            <div class="group-head">
              <h3>
                <button
                  type="button"
                  class="fold"
                  aria-expanded={open}
                  disabled={finding}
                  onclick={() => (folded = toggleFolded(folded, group.id, storage))}
                  ><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
                  {group.name} <small>{total}</small></button
                >
              </h3>
              <button
                type="button"
                class="more"
                aria-label={fill(t.lagerGroupOptions, { name: group.name })}
                disabled={readonly}
                onclick={() => (groupOpen = group.id)}>···</button
              >
            </div>
            {#if open}
              <ul>
                {#each items as item (item.id)}
                  {@const end = draftEnd(item, draft)}
                  <li class="row" class:picked={several && end !== item.count}>
                    <button type="button" class="name" onclick={() => (itemOpen = item.id)}
                      ><span>{item.name}</span>{#if item.note}<small>{noteLine(item, query)}</small>{/if}</button
                    >
                    {#if group.kind === 'place'}
                      {#if item.count !== 1}<span class="times">{item.count}×</span>{/if}
                      <button
                        type="button"
                        class="place {placeKind(item.place)}"
                        aria-label={fill(t.lagerPlaceOf, { name: item.name })}
                        disabled={readonly}
                        onclick={() => (placeOf = item.id)}>{item.place || IN_LAGER}</button
                      >
                    {:else}
                      <Stepper
                        text={end !== item.count ? `${item.count} → ${end}` : String(item.count)}
                        name={item.name}
                        canLess={end > 0}
                        canMore={end < LAGER_LIMITS.count}
                        disabled={readonly}
                        onless={() =>
                          several ? (draft = stepDraft(draft, item, -1)) : send([{ op: 'count', id: item.id, by: -1 }])}
                        onmore={() =>
                          several ? (draft = stepDraft(draft, item, 1)) : send([{ op: 'count', id: item.id, by: 1 }])}
                        onpick={() => (typing = item.id)}
                        pickLabel={fill(t.lagerCountTitle, { name: item.name })}
                        pickAlways
                        {t}
                      />
                    {/if}
                  </li>
                {/each}
              </ul>
              {#if !query && !several}
                <form
                  onsubmit={(event) => {
                    event.preventDefault();
                    const input = event.currentTarget.elements.namedItem('name');
                    if (input instanceof HTMLInputElement) quickAdd(input, group);
                  }}
                >
                  <input
                    class="quick"
                    type="text"
                    name="name"
                    placeholder={t.lagerAddLine}
                    aria-label={`${group.name}: ${t.lagerAddLine}`}
                    maxlength={200}
                    enterkeyhint="done"
                    disabled={readonly}
                  />
                </form>
              {/if}
            {/if}
          </section>
        {/if}
      {/each}

      <!-- A copy of the whole list outside the service; not while a search or filter shows a part of it,
           which would read as if only that part were saved. -->
      {#if !query && filter === 'all'}
        <div class="copy">
          <button type="button" onclick={saveCopy}>{t.lagerSaveCopy}</button>
          <p>{t.lagerSaveCopyHint}</p>
        </div>
      {/if}
    {:else if store.status === 'ready'}
      <p class="empty">{t.lagerEmpty}</p>
      <button type="button" disabled={store.importing} onclick={() => importInput?.click()}>{t.lagerImport}</button>
      <input
        bind:this={importInput}
        type="file"
        accept=".json,application/json"
        hidden
        onchange={(event) => void importFile(event.currentTarget)}
      />
      {#if importBad}<p class="note" role="alert">{t.lagerImportBad}</p>{/if}
    {/if}
  {/if}

  {#snippet actions()}
    {#if several}
      <button type="button" onclick={() => void endSeveral(false)}>{t.cancel}</button>
      <button
        type="button"
        class="primary apply"
        disabled={readonly || !draftCount}
        onclick={() => void endSeveral(true)}
        >{draftCount ? fill(t.lagerApplyChanges, { count: draftCount }) : t.apply}</button
      >
    {:else}
      <button type="button" class="primary" disabled={readonly || !lager} onclick={() => (adding = { group: null })}
        >{t.lagerAdd}</button
      >
    {/if}
  {/snippet}
</Modal>

{#if byId(typing)}
  {@const item = byId(typing) as LagerItem}
  <NumberPad
    title={fill(t.lagerCountTitle, { name: item.name })}
    hint={fill(several ? t.lagerCountHintSeveral : t.lagerCountHint, { count: item.count })}
    applyLabel={t.apply}
    maxDigits={7}
    onapply={(to) => {
      typed(item.id, to);
      typing = null;
    }}
    onclose={() => (typing = null)}
    {t}
  />
{/if}
{#if adding && lager}
  <LagerAddWindow
    {lager}
    group={adding.group}
    onadd={(ops) => {
      send(ops);
      adding = null;
    }}
    oncancel={() => (adding = null)}
    {t}
  />
{/if}
{#if byId(itemOpen) && lager}
  <LagerItemWindow
    item={byId(itemOpen) as LagerItem}
    {lager}
    {readonly}
    onsave={(ops) => {
      send(ops);
      itemOpen = null;
    }}
    onclose={() => (itemOpen = null)}
    {t}
  />
{/if}
{#if byId(placeOf) && lager}
  <LagerPlaceWindow
    item={byId(placeOf) as LagerItem}
    {lager}
    onpick={(place) => {
      send([{ op: 'set', id: placeOf as string, place }]);
      placeOf = null;
    }}
    onclose={() => (placeOf = null)}
    {t}
  />
{/if}
{#if groupById(groupOpen) && lager}
  <LagerGroupWindow
    group={groupById(groupOpen) as LagerGroup}
    count={lager.items.filter((item) => item.group === groupOpen).length}
    {lager}
    onmove={send}
    {readonly}
    onsave={(ops) => {
      send(ops);
      groupOpen = null;
    }}
    onclose={() => (groupOpen = null)}
    {t}
  />
{/if}

<style>
  .muted {
    margin: 0 0 0.5rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  /* Who changed the Lager last, and beside it whether this device's own change has reached the service. */
  .head-line {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0 0.75rem;
  }

  .sync {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    margin-left: auto;
  }

  /* Empty, it stays in place without room: a status line taken away with display: none leaves the accessibility tree,
   * so the "Sending …" that fills it next would not be read out. */
  .sync:empty {
    margin: 0;
  }

  .sync svg {
    width: 1rem;
    height: 1rem;
    fill: none;
    stroke: var(--ok);
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 2.5;
  }

  .status p {
    margin: 0 0 0.5rem;
  }

  .note {
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--paper);
  }

  /* The gold as the Inventory tab's gold coin, with its note beside it. */
  .gold {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
    margin-bottom: 0.75rem;
  }

  .coin {
    display: grid;
    justify-items: center;
    flex: 0 1 12rem;
    padding: 0.375rem 0.5rem;
    border: 2px solid var(--gp);
    border-radius: 0.625rem;
    background: var(--gp-soft);
  }

  .coin input {
    width: 100%;
    min-height: 44px;
    border: 0;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 1.375rem;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    text-align: center;
  }

  .coin span {
    color: var(--gp);
    font-size: 0.8125rem;
    font-weight: 700;
  }

  .gold-note {
    flex: 1 1 10rem;
  }

  input[type='text'],
  input[type='search'] {
    width: 100%;
    min-height: 44px;
    padding: 0 0.625rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
  }

  /* Repeats the size and weight: `input[type='text']` above is as specific as `.coin input` and comes later. */
  .coin input[type='text'] {
    border: 0;
    background: transparent;
    font-size: 1.375rem;
    font-weight: 800;
  }

  .gold-bad {
    flex: 1 1 100%;
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .quick {
    margin-top: 0.25rem;
    border-style: dashed !important;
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
    width: 44px;
    height: 44px;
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

  /* Like the Gear panel's two lists: one row of choices, the chosen one lit. */
  .filter {
    display: flex;
    margin-bottom: 0.5rem;
    border: 1px solid var(--line);
    border-radius: 0.625rem;
    overflow: hidden;
  }

  .filter button {
    flex: 1 1 0;
    min-width: 0;
    padding: 0.25rem 0.375rem;
    border: 0;
    border-radius: 0;
    line-height: 1.2;
    /* Our own short words: at a pinch "Im Lager" breaks at its space, never "La-ger". */
    overflow-wrap: anywhere;
  }

  /* The smallest phones: a little less room around the words, so "Getragen" and "Im Lager" stay on one line. */
  @media (max-width: 359px) {
    .filter button {
      padding-inline: 0.125rem;
      font-size: 0.875rem;
    }
  }

  /* The count on its own line under the word, on every width, so all four sit at the same height. */
  .filter .count {
    display: block;
  }

  .filter button + button {
    border-left: 1px solid var(--line);
  }

  .filter button[aria-pressed='true'] {
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 700;
  }

  .count {
    font-size: 0.8125rem;
  }

  .group {
    margin-top: 1rem;
  }

  .group-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  h3 {
    margin: 0;
    font-size: 1rem;
    font-weight: 800;
  }

  /* The heading folds its group: the whole name is the target, with a chevron that points down when open. */
  .fold {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    min-width: 0;
    padding: 0 0.5rem 0 0.25rem;
    border-color: transparent;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    /* A group's name is the players' own: a long one-word German name wraps instead of widening the panel. */
    overflow-wrap: anywhere;
  }

  /* Hyphens only in German, whose long compounds need them; in English they split short names that would fit on
     the next line (UI review of M16, finding 09). */
  :global(:lang(de)) .fold,
  :global(:lang(de)) .name span {
    hyphens: auto;
  }

  .fold:disabled {
    opacity: 1;
  }

  .fold svg {
    flex: none;
    width: 1.125rem;
    height: 1.125rem;
    fill: none;
    stroke: var(--ink-muted);
    stroke-width: 2.5;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: transform 0.15s;
  }

  .fold[aria-expanded='true'] svg {
    transform: rotate(90deg);
  }

  .fold:disabled svg {
    visibility: hidden;
  }

  @media (prefers-reduced-motion: reduce) {
    .fold svg {
      transition: none;
    }
  }

  h3 small {
    color: var(--ink-muted);
    font-weight: 400;
    font-size: 0.875rem;
  }

  .more {
    border-color: transparent;
    background: none;
    color: var(--ink-muted);
    font-weight: 700;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 52px;
    padding: 0.25rem 0;
    border-top: 1px solid var(--line);
  }

  .row:first-child {
    border-top: 0;
  }

  /* The name opens the item's window: its text, and the rest of its fields. */
  .name {
    display: grid;
    flex: 1 1 auto;
    min-width: 0;
    padding: 0.25rem 0.5rem;
    border-color: transparent;
    background: none;
    text-align: left;
    font-weight: 700;
  }

  /* One long word (German materials: "Feuersalamanderschuppen") breaks instead of pushing the row wider. */
  .name span {
    overflow-wrap: anywhere;
  }

  .name small {
    overflow: hidden;
    color: var(--ink-muted);
    font-size: 0.8125rem;
    font-weight: 400;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .times {
    color: var(--ink-muted);
    font-variant-numeric: tabular-nums;
  }

  /* Where an item is: the accent in the Lager, plain with a character, muted when gone. */
  .place {
    flex: none;
    max-width: 11rem;
    padding: 0 0.875rem;
    border-radius: 999px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .place.lager {
    border-color: var(--accent);
    color: var(--accent);
  }

  .place.gone {
    color: var(--ink-muted);
    text-decoration: line-through;
  }

  .empty {
    margin: 0.5rem 0 0.75rem;
  }

  /* Quiet, at the end of the list: "+ Add" stays the panel's one main action. */
  .copy {
    margin-top: 1.5rem;
    padding-top: 0.75rem;
    border-top: 1px solid var(--line);
  }

  .copy p {
    margin: 0.375rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  /* The search with "Change several" beside it; the button drops under it when the panel is narrow. */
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

  /*
   * "Übernehmen (4)" stays on one line: phones share the button row equally, and at 320 px the count wrapped under
   * the word. Kept whole, the button takes what it needs and Cancel the rest.
   */
  .apply {
    white-space: nowrap;
  }

  /* A row with a change waiting for Apply. */
  .row.picked {
    background: var(--hover);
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
