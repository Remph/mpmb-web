<!--
  The group's Lager: a panel down the right edge, opened from the line at the end of the Inventory tab. The gold
  (LagerGold), the search and the Filter (LagerFind), and the groups (LagerList); a tap on an item's name opens its text
  and the rest of its fields. "+ Add" is the panel's one main action.
  "Change several" collects − and + on many materials and sends them with one Apply.
  Everyone with a sync code sees and changes the same Lager; it asks for changes every 5 seconds while open.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import { LINE_ICONS } from '../../line-icons.ts';
  import Modal from '../../popups/Modal.svelte';
  import NumberPad from '../play/NumberPad.svelte';
  import type { LagerStore } from '../../lager/lager.svelte.ts';
  import { download } from '../../download.ts';
  import {
    countTo,
    draftOps,
    draftTo,
    filterSize,
    importOps,
    lagerFile,
    lagerFileName,
    NO_FILTER,
    shownGroups,
    stepDraft,
    type CountDraft,
    type LagerFilter,
    type LagerGroup,
    type LagerItem,
    type Op,
  } from '../../lager/lager.ts';
  import { changedWhen, weakLine } from './when.ts';
  import { slow } from '../../slow.svelte.ts';
  import { ticking } from './now.svelte.ts';
  import LagerFind from './LagerFind.svelte';
  import LagerGold from './LagerGold.svelte';
  import LagerList from './LagerList.svelte';
  import LagerAddWindow from './LagerAddWindow.svelte';
  import LagerItemWindow from './LagerItemWindow.svelte';
  import type { MpmbMagicItems } from '../../lager/mpmb-item.ts';
  import LagerPlaceWindow from './LagerPlaceWindow.svelte';
  import LagerGroupWindow from './LagerGroupWindow.svelte';
  import LagerStoreWindow from './LagerStoreWindow.svelte';
  import { afterTake, type LagerSheet, type Move } from '../../lager/take-store.ts';
  import { safeReload } from '../../reload.svelte.ts';

  interface Props {
    store: LagerStore;
    /** MPMB's magic items, to fill in an item from. */
    mpmb: MpmbMagicItems;
    /** The open character's sheet, for Take and Store. */
    sheet?: LagerSheet;
    onclose: () => void;
    t: Texts;
  }

  let { store, mpmb, sheet, onclose, t }: Props = $props();
  let storing = $state(false);

  // Fresh numbers while the panel is open, and a clock for "Last changed …, just now".
  $effect(() => store.watch());
  const clock = ticking();

  let query = $state('');
  let filter = $state<LagerFilter>(NO_FILTER);
  /** The Filter's choices are folded open under the search. */
  let filterOpen = $state(false);
  let adding = $state(false);
  /** Windows by id, so a change from another device shows in an open window too. */
  let itemOpen = $state<string | null>(null);
  let placeOf = $state<string | null>(null);
  let groupOpen = $state<string | null>(null);
  let importBad = $state(false);
  let importInput: HTMLInputElement | undefined = $state();

  const lager = $derived(store.lager);
  /** Changes need a copy to make them in; on a bad line too, they wait until the service answers. */
  const readonly = $derived(store.status !== 'ready');
  const groups = $derived(lager ? shownGroups(lager, query, filter) : []);
  const filtering = $derived(filterSize(filter) > 0);
  /** What the filter and the search leave of the magic items: the line under the open Filter. */
  const shownCount = $derived(
    groups.filter(({ group }) => group.kind === 'place').reduce((sum, { items }) => sum + items.length, 0),
  );
  const found = $derived(groups.some((entry) => entry.items.length));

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
  let find: LagerFind | undefined = $state();
  const draftCount = $derived(lager ? draftOps(lager, draft).length : 0);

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

  /** One more or one fewer of a material: at once, or into the draft. */
  function step(item: LagerItem, by: 1 | -1): void {
    if (several) draft = stepDraft(draft, item, by);
    else send([{ op: 'count', id: item.id, by }]);
  }

  /**
   * In and out of "Change several". The button that was tapped goes away, so the focus goes to the hint on the way
   * in and back to the button on the way out (it would fall to the page otherwise).
   */
  async function startSeveral(): Promise<void> {
    filter = NO_FILTER;
    filterOpen = false;
    several = true;
    await tick();
    find?.focusSeveralHint();
  }

  async function endSeveral(apply: boolean): Promise<void> {
    if (apply && lager) {
      const ops = draftOps(lager, draft);
      if (ops.length) send(ops);
    }
    draft = {};
    several = false;
    await tick();
    find?.focusSeveralButton();
  }

  function send(ops: Op[]): void {
    void store.change(ops);
  }

  /**
   * Take and Store wait for the one before them: a Take would find the row still free that the last one is about to
   * fill, and an item just stored would still be on the sheet to store again.
   */
  let moving = $state(false);
  const busy = $derived(!sheet || sheet.disabled || moving || store.asking);
  /** Something waits for the service's yes or no. */
  const asking = slow(() => store.asking);

  /** On a bad line: that it is one, and how many of the player's changes wait. */
  const weakText = $derived(weakLine(store, t));
  const failedText = $derived.by(() => {
    if (!store.failed || store.status !== 'ready') return '';
    return { offline: t.lagerFailed, refused: t.lagerRefused, full: t.lagerFull }[store.failed];
  });

  /**
   * Take and Store: the Lager first; the sheet changes only once the service has the change. All it needs is read
   * before the wait: the player may close the panel or open another character meanwhile.
   */
  async function move(wanted: Move): Promise<void> {
    if (!sheet || moving) return;
    moving = true;
    try {
      await safeReload.during(moveOn(sheet, wanted));
    } finally {
      moving = false;
    }
  }

  async function moveOn(sheet: LagerSheet, { ops, steps, taken }: Move): Promise<void> {
    const lagerStore = store;
    const { id, name, change } = sheet;
    if (!(await lagerStore.ask(ops)) || !steps.length) return;
    const fields = await change(id, steps);
    if (!taken || !fields || !lagerStore.lager) return;
    const follow = afterTake(taken, fields, lagerStore.lager, name);
    if (follow.length) await lagerStore.change(follow);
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
    if (ops) void safeReload.during(store.importList(ops));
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
      {#if store.sending && !store.weak}{t.lagerSaving}{:else if store.sentAt !== null && !store.sending && !store.failed}<svg
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d={LINE_ICONS.tick} />
        </svg>{fill(t.lagerSynced, { when: changedWhen(store.sentAt, clock.now, t) })}{/if}
    </p>
  </div>
  <div class="status" role="status">
    {#if store.status === 'loading' && !lager}<p>{t.lagerLoading}</p>{/if}
    {#if store.status === 'none'}<p class="note">{t.lagerNone}</p>{/if}
    {#if store.status === 'outside'}<p class="note">{t.lagerOutside}</p>{/if}
    {#if store.status === 'offline'}<p class="note">{t.lagerOffline}</p>{/if}
    {#if store.status === 'error'}<p class="note">{t.lagerError}</p>{/if}
  </div>

  {#if lager}
    <LagerGold {lager} {readonly} {send} {t} />

    {#if lager.groups.length}
      <LagerFind
        bind:this={find}
        {lager}
        bind:query
        bind:filter
        bind:filterOpen
        {shownCount}
        {several}
        {readonly}
        onseveral={() => void startSeveral()}
        {t}
      />
      {#if (query || filtering) && !found}<p class="muted">{t.lagerNothing}</p>{/if}

      <LagerList
        {lager}
        {groups}
        {query}
        {filtering}
        {several}
        {draft}
        {readonly}
        {send}
        onstep={step}
        oncount={(id) => (typing = id)}
        onitem={(id) => (itemOpen = id)}
        onplace={(id) => (placeOf = id)}
        ongroup={(id) => (groupOpen = id)}
        {t}
      />

      <!-- A copy of the whole list outside the service; not while a search or filter shows a part of it,
           which would read as if only that part were saved. -->
      {#if !query && !filtering}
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
    <!-- Down here, not in the head: the list is long, and the head is out of sight where its − and + are tapped. -->
    <p class="line" role="status">
      {#if asking.now}{t.lagerAsking}{:else if failedText}{failedText}{:else if weakText}<b>{weakText}</b>{/if}
    </p>
    {#if several}
      <button type="button" onclick={() => void endSeveral(false)}>{t.cancel}</button>
      <button
        type="button"
        class="primary apply"
        disabled={readonly || !draftCount}
        onclick={() => void endSeveral(true)}
      >
        {draftCount ? fill(t.lagerApplyChanges, { count: draftCount }) : t.apply}
      </button>
    {:else}
      {#if sheet?.name}
        <button type="button" disabled={readonly || !lager || busy} onclick={() => (storing = true)}>
          {t.lagerStoreOpen}
        </button>
      {/if}
      <button type="button" class="primary" disabled={readonly || !lager} onclick={() => (adding = true)}>
        {t.lagerAdd}
      </button>
    {/if}
  {/snippet}
</Modal>

{#if byId(typing)}
  {const item = $derived(byId(typing) as LagerItem)}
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
    {mpmb}
    onadd={(ops) => {
      send(ops);
      adding = false;
    }}
    oncancel={() => (adding = false)}
    {t}
  />
{/if}
{#if storing && lager && sheet}
  <LagerStoreWindow
    {lager}
    {sheet}
    {busy}
    onstore={(stored) => void move(stored)}
    onclose={() => (storing = false)}
    {t}
  />
{/if}
{#if byId(itemOpen) && lager}
  <LagerItemWindow
    {sheet}
    {busy}
    onmove={(moved) => {
      void move(moved);
      itemOpen = null;
    }}
    item={byId(itemOpen) as LagerItem}
    {lager}
    {mpmb}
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

  /* A row of its own over the buttons, on phones too, where the window shares the row out equally. */
  p.line {
    flex: 1 0 100%;
    margin: 0;
    font-size: 0.875rem;
  }

  /* Empty, it takes no row (and no gap), but stays where a screen reader listens. */
  p.line:empty {
    position: absolute;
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

  /*
   * "Übernehmen (4)" stays on one line: phones share the button row equally, and at 320 px the count wrapped under
   * the word. Kept whole, the button takes what it needs and Cancel the rest.
   */
  .apply {
    white-space: nowrap;
  }
</style>
