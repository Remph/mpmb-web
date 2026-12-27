<!--
  An item of the Lager: its text, and every field to change, from a tap on its name. Save sends only what changed, and
  a count as the difference to what the window showed, so a change someone else made meanwhile stays. Remove asks once
  more on the same button row. Offline, the window shows the item read only.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { SimilarMagicItem } from '../../engine/magic-item-text.ts';
  import { filledItem, noteHasText, noteWith, type MpmbMagicItems } from '../../lager/mpmb-item.ts';
  import { rarityWord } from './rarity.ts';
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import Modal from '../../popups/Modal.svelte';
  import { IN_LAGER, LAGER_LIMITS, placeKind, type Lager, type LagerItem, type Op } from '../../lager/lager.ts';
  import { wholeNumber, wholeWithin } from '../../number-box.ts';
  import LagerField from './LagerField.svelte';
  import PlaceChips from './PlaceChips.svelte';
  import RaritySelect from './RaritySelect.svelte';
  import { changedWhen } from './when.ts';
  import { ticking } from './now.svelte.ts';
  import { carriedBy, onSheet, storeBack, takeItem, type LagerSheet, type Move } from '../../lager/take-store.ts';

  interface Props {
    item: LagerItem;
    lager: Lager;
    readonly: boolean;
    /** MPMB's magic items, to fill in the rarity and text from. */
    mpmb: MpmbMagicItems;
    onsave: (ops: Op[]) => void;
    /** The open character's sheet, for Take and Store; none outside a character (the Lager has no sheet then). */
    sheet?: LagerSheet;
    /** Sends Lager ops and, once the service has them, makes the sheet's steps. */
    onmove?: (move: Move) => void;
    /** Take and Store wait: the sheet can't change now, or a change to the Lager is on its way. */
    busy?: boolean;
    onclose: () => void;
    t: Texts;
  }

  let { item, lager, readonly, mpmb, onsave, sheet, onmove, busy = false, onclose, t }: Props = $props();

  // What the window opened with; the fields keep what the player types even when another device changes the item.
  const start = untrack(() => ({ ...item }));
  let name = $state(start.name);
  let groupId = $state(start.group);
  let place = $state(start.place || IN_LAGER);
  let countText = $state(String(start.count));
  let note = $state(start.note);
  let rarity = $state(start.rarity);
  let sure = $state(false);
  const clock = ticking();

  // Most open an item to read its text: Save gets the focus, not the text box, so a tablet doesn't bring up its
  // keyboard over the text. After the window's own focus (showModal), hence the frame's wait.
  let saveButton: HTMLButtonElement | undefined = $state();
  $effect(() => {
    const frame = requestAnimationFrame(() => saveButton?.focus());
    return () => cancelAnimationFrame(frame);
  });

  const kind = $derived(lager.groups.find((group) => group.id === groupId)?.kind ?? 'place');

  // MPMB's entry for an item of a magic item group, read once when the window opens (or once the sheet has
  // finished opening): it offers to fill in what the item lacks (its rarity, MPMB's text). For a name MPMB doesn't
  // know, the entry with the most similar name, which the offer says; it also corrects a name that is only misspelled.
  let known = $state<(SimilarMagicItem & { similar: boolean }) | null>(null);
  let noteBox: HTMLTextAreaElement | undefined = $state();
  let asked = false;
  $effect(() => {
    if (asked || readonly || !mpmb.available) return;
    asked = true;
    // Only the item's group at the start decides; untracked, so a change of group or name reads nothing more.
    untrack(() => {
      if (kind === 'place')
        void find(start.name)
          .then((found) => (known = found))
          .catch(() => (known = null));
    });
  });
  async function find(wanted: string): Promise<typeof known> {
    const item = await mpmb.item(wanted);
    if (item) return { item, sameWords: true, similar: false };
    const like = await mpmb.similar(wanted);
    return like && { ...like, similar: true };
  }
  const filled = $derived(known ? filledItem(known.item, known.item.version) : null);
  /** "Fill in" corrects the name too; not once the player, or someone on another device, has given another. */
  const renames = $derived(
    Boolean(known?.similar && known.sameWords) && name.trim() === start.name && item.name === start.name,
  );
  const offer = $derived(
    Boolean(filled) &&
      kind === 'place' &&
      !readonly &&
      ((!rarity && Boolean(filled?.rarity)) || !noteHasText(note, filled?.text ?? '')),
  );

  // Take and Store: only for magic items (a place group), only with a named character open.
  const who = $derived(sheet?.name ?? '');
  const movable = $derived(Boolean(sheet && who && onmove) && kind === 'place' && !readonly);
  const carried = $derived(carriedBy(item, who));
  const take = $derived(sheet && !carried ? takeItem(item, sheet.fields, who) : null);
  const where = $derived(whereText(item.place));

  function whereText(at: string): string {
    if (carriedBy(item, who)) return fill(t.lagerWith, { name: who });
    const placed = placeKind(at);
    if (placed === 'character') return fill(t.lagerElsewhere, { place: at });
    return placed === 'gone' ? t.lagerFilterGone : t.lagerInLager;
  }

  /** Take or Store; what was typed in the window goes along, except the place, which the move itself decides. */
  function move(): void {
    if (!sheet || !onmove) return;
    const { place: _place, ...edited } = edits();
    const moved = carried
      ? storeBack(item, sheet.inventory)
      : takeItem({ ...item, name: edited.name ?? item.name }, sheet.fields, who);
    if (moved) onmove({ ...moved, ops: [...changed(edited), ...moved.ops] });
  }

  function fillIn(): void {
    if (!filled) return;
    if (renames) name = filled.name;
    if (!rarity) rarity = filled.rarity;
    if (!noteHasText(note, filled.text)) note = noteWith(note, filled);
    noteBox?.focus();
  }

  /** What the player changed in the window's fields. */
  function edits(): Extract<Op, { op: 'set' }> {
    const set: Extract<Op, { op: 'set' }> = { op: 'set', id: start.id };
    if (name.trim() && name.trim() !== start.name) set.name = name.trim();
    if (groupId !== start.group) set.group = groupId;
    if (kind === 'place' && place.trim() !== (start.place || IN_LAGER)) set.place = place.trim() || IN_LAGER;
    if (note.trim() !== start.note.trim()) set.note = note.trim();
    if (kind === 'place' && rarity !== start.rarity) set.rarity = rarity;
    return set;
  }

  /** The op, when it names more than the item. */
  const changed = (set: Extract<Op, { op: 'set' }>): Op[] => (Object.keys(set).length > 2 ? [set] : []);

  function save(): void {
    if (readonly) return onclose();
    const ops = changed(edits());
    const count = wholeNumber(countText);
    const by = count === null ? 0 : Math.min(count, LAGER_LIMITS.count) - start.count;
    if (kind === 'count' && by) ops.push({ op: 'count', id: start.id, by });
    if (ops.length) onsave(ops);
    else onclose();
  }
</script>

<Modal title={item.name} onescape={onclose} closeLabel={t.close}>
  <form
    id="lager-item"
    onsubmit={(event) => {
      event.preventDefault();
      save();
    }}
  >
    {#if movable && sheet}
      <div class="move">
        <span>{where}</span>
        <button type="button" class="primary" disabled={busy || (!carried && !take)} onclick={move}>
          {carried ? t.lagerStoreBack : fill(t.lagerTake, { name: who })}
        </button>
      </div>
      {#if !carried && !take}
        <p class="hint" role="status">{fill(t.lagerTakeFull, { name: who })}</p>
      {:else if carried && !onSheet(item, sheet.inventory)}
        <p class="hint">{fill(t.lagerNotOnSheet, { name: who })}</p>
      {/if}
    {/if}
    {#if item.updated}
      <p class="hint">
        {fill(t.lagerChanged, { who: item.by || '?', when: changedWhen(item.updated, clock.now, t) })}
      </p>
    {/if}
    {#if offer && filled}
      <div class="mpmb">
        <small>
          {fill(known?.similar ? t.lagerMpmbSimilar : t.lagerMpmbKnows, {
            name: filled.name,
            rarity: rarityWord(filled.rarity, t),
          })}
          {#if renames}{t.lagerMpmbRenames}{/if}
        </small>
        <button type="button" onclick={fillIn}>{t.lagerFillIn}</button>
      </div>
    {/if}
    <LagerField label={t.lagerNote}>
      <textarea
        class="text-box"
        rows="6"
        bind:this={noteBox}
        bind:value={note}
        maxlength={LAGER_LIMITS.note}
        disabled={readonly}></textarea>
    </LagerField>

    {#if kind === 'place'}
      <RaritySelect bind:value={rarity} disabled={readonly} {t} />
      <fieldset>
        <legend>{t.lagerPlace}</legend>
        <PlaceChips bind:value={place} {lager} disabled={readonly} {t} />
      </fieldset>
    {:else}
      <LagerField label={t.lagerCount}>
        <input
          class="text-box"
          type="text"
          inputmode="numeric"
          bind:value={countText}
          disabled={readonly}
          {@attach wholeWithin(0, LAGER_LIMITS.count, fill(t.numberWithin, { min: 0, max: LAGER_LIMITS.count }))}
        />
      </LagerField>
    {/if}

    <LagerField label={t.lagerName}>
      <input
        class="text-box"
        type="text"
        bind:value={name}
        maxlength={LAGER_LIMITS.itemName}
        required
        disabled={readonly}
      />
    </LagerField>
    <LagerField label={t.lagerGroup}>
      <select class="text-box" bind:value={groupId} disabled={readonly}>
        {#each lager.groups as group (group.id)}
          <option value={group.id}>{group.name}</option>
        {/each}
      </select>
    </LagerField>
  </form>

  {#snippet actions()}
    {#if !readonly}
      {#if sure}
        <button type="button" onclick={() => (sure = false)}>{t.cancel}</button>
        <button type="button" class="danger" onclick={() => onsave([{ op: 'remove', id: start.id }])}>
          {t.lagerRemoveSure}
        </button>
      {:else}
        <button type="button" class="quiet danger remove" onclick={() => (sure = true)}>{t.lagerRemove}</button>
        <!-- With Take or Store above, that is the window's main action and Save steps back. -->
        <button bind:this={saveButton} type="submit" form="lager-item" class={{ primary: !movable }}>
          {t.lagerSave}
        </button>
      {/if}
    {/if}
  {/snippet}
</Modal>

<style>
  form {
    display: grid;
    gap: 0.875rem;
  }

  legend {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
  }

  .hint {
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.8125rem;
  }

  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: 0.375rem;
    padding: 0;
  }

  /* Take or Store: the window's main action, in a band of its own over the item's fields. */
  .move {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 0.75rem;
    padding: 0.5rem 0.5rem 0.5rem 0.875rem;
    border-radius: 0.75rem;
    background: var(--accent-soft);
  }

  .move span {
    flex: 1 1 8rem;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .move button {
    flex: 0 1 auto;
    max-width: 100%;
    white-space: normal;
  }

  /* MPMB's offer to fill in: set apart from the item's own fields. */
  .mpmb {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 0.75rem;
    padding: 0.625rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.625rem;
  }

  .mpmb small {
    flex: 1 1 12rem;
    min-width: 0;
    color: var(--ink-muted);
    font-size: 0.8125rem;
    overflow-wrap: anywhere;
  }

  .mpmb button {
    min-width: auto;
    padding: 0 1rem;
  }

  /* Remove sits apart from Save, on the left. */
  .remove {
    margin-right: auto;
  }
</style>
