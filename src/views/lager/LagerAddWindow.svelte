<!--
  "+ Add" in the Lager (M16; Nick: "we need to be able to add items"). A name, its group (or a new one), where it
  is or how many, and a note or the item's text. A name the count group has already counts up instead of making a
  second row ("Add 3 to Iron Ore"), so two players adding the same material don't end up with two lines.
-->
<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { pickerGroups } from '../../build/magic-items.ts';
  import type { MagicItemEntry } from '../../engine/gear.ts';
  import type { MagicItemDetail } from '../../engine/magic-item-text.ts';
  import { filledItem, type MpmbMagicItems } from '../../lager/mpmb-item.ts';
  import GearPick from '../build/GearPick.svelte';
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import Modal from '../../popups/Modal.svelte';
  import {
    IN_LAGER,
    LAGER_LIMITS,
    sameItem,
    type GroupKind,
    type Lager,
    type Op,
    type Rarity,
  } from '../../lager/lager.ts';
  import PlaceChips from './PlaceChips.svelte';
  import RaritySelect from './RaritySelect.svelte';

  interface Props {
    lager: Lager;
    /** The group to add to at first; null: the first one. */
    group: string | null;
    /** MPMB's magic items, to fill in the name, rarity and text from. */
    mpmb: MpmbMagicItems;
    onadd: (ops: Op[]) => void;
    oncancel: () => void;
    t: Texts;
  }

  let { lager, group, mpmb, onadd, oncancel, t }: Props = $props();

  /** The select's value for "New group …"; never an id the app makes (those are UUIDs). */
  const NEW_GROUP = 'new';

  let name = $state('');
  let groupId = $state(untrack(() => group ?? lager.groups[0]?.id ?? NEW_GROUP));
  let groupName = $state('');
  let kind = $state<GroupKind>('place');
  let place = $state(IN_LAGER);
  let count = $state(1);
  let note = $state('');
  let rarity = $state<Rarity | ''>('');

  const chosen = $derived(lager.groups.find((entry) => entry.id === groupId) ?? null);
  const kindNow = $derived(chosen?.kind ?? kind);
  /** Materials: the same name counts up the row that is there. */
  const same = $derived(chosen?.kind === 'count' && name.trim() ? sameItem(lager, chosen.id, name) : null);
  const howMany = $derived(Number.isSafeInteger(count) && count > 0 ? Math.min(count, LAGER_LIMITS.count) : 1);
  const ready = $derived(Boolean(name.trim()) && (groupId !== NEW_GROUP || Boolean(groupName.trim())));

  // Choosing from MPMB's list. The list is read each time the picker opens: another character can have other
  // sources and add-on scripts. `reads` drops an answer that a newer read has overtaken.
  let list = $state<MagicItemEntry[] | null | undefined>(undefined);
  let reading = $state(false);
  let picking = $state(false);
  let fromMpmb = $state<MagicItemDetail | null>(null);
  let version = $state('');
  let reads = 0;
  let nameInput: HTMLInputElement | undefined = $state();
  let anotherButton: HTMLButtonElement | undefined = $state();

  const pickGroups = $derived(list ? pickerGroups(list, t) : []);

  async function choose(): Promise<void> {
    const read = ++reads;
    reading = true;
    const loaded = await mpmb.list().catch(() => null);
    if (read !== reads) return;
    reading = false;
    list = loaded;
    picking = Boolean(loaded);
  }

  /** Name, rarity and note from the item, or from the version chosen in the select. */
  function fillFrom(item: MagicItemDetail, choice: string): void {
    const filled = filledItem(item, choice || null);
    name = filled.name;
    rarity = filled.rarity;
    note = filled.note;
  }

  async function take(picked: string): Promise<void> {
    picking = false;
    const read = ++reads;
    reading = true;
    // A name typed into the picker's "another name" row that MPMB doesn't know fills only the name.
    const item = await mpmb.item(picked).catch(() => null);
    if (read !== reads) return;
    reading = false;
    fromMpmb = item;
    version = item?.version ?? '';
    if (item) fillFrom(item, version);
    else name = picked;
    await focusBack();
  }

  /** Back into this window once the picker has closed (its own focus hand-back runs first). */
  async function focusBack(): Promise<void> {
    await tick();
    requestAnimationFrame(() => (anotherButton ?? nameInput)?.focus());
  }

  function add(): void {
    if (!ready) return;
    if (same) return onadd([{ op: 'count', id: same.id, by: howMany }]);
    const ops: Op[] = [];
    let target = groupId;
    if (!chosen) {
      target = crypto.randomUUID();
      ops.push({ op: 'addGroup', id: target, name: groupName.trim(), kind });
    }
    ops.push({
      op: 'add',
      id: crypto.randomUUID(),
      group: target,
      name: name.trim(),
      count: howMany,
      place: kindNow === 'place' ? place.trim() || IN_LAGER : '',
      note: note.trim(),
      ...(kindNow === 'place' && rarity ? { rarity } : {}),
    });
    onadd(ops);
  }
</script>

<Modal title={t.lagerAddTitle} onescape={oncancel} closeLabel={t.close}>
  <form
    id="lager-add"
    onsubmit={(event) => {
      event.preventDefault();
      add();
    }}
  >
    {#if kindNow === 'place'}
      <div class="mpmb">
        {#if fromMpmb}
          <div class="chosen">
            <p>{fill(t.lagerChosen, { name: fromMpmb.name })}</p>
            <button
              type="button"
              bind:this={anotherButton}
              disabled={reading || !mpmb.available}
              onclick={() => void choose()}
            >
              {t.lagerChooseAnother}
            </button>
          </div>
          {#if fromMpmb.choices.length}
            <label class="field">
              <span>{t.lagerVersion}</span>
              <select
                bind:value={version}
                onchange={() => {
                  if (fromMpmb) fillFrom(fromMpmb, version);
                }}
              >
                <option value="">{t.lagerVersionNone}</option>
                {#each fromMpmb.choices as choice (choice)}
                  <option value={choice}>{choice}</option>
                {/each}
              </select>
            </label>
          {/if}
        {:else}
          <button type="button" class="choose" disabled={reading || !mpmb.available} onclick={() => void choose()}>
            {t.lagerChooseMpmb}
          </button>
          <small>{t.lagerChooseHint}</small>
        {/if}
        <!-- Kept in the page when empty, so the next text is read out. -->
        <p class="hint" role="status">{reading ? t.magicItemsLoading : ''}</p>
      </div>
    {/if}

    <label class="field">
      <span>{t.lagerName}</span>
      <input type="text" bind:this={nameInput} bind:value={name} maxlength={LAGER_LIMITS.itemName} required />
    </label>
    {#if same}<p class="hint" role="status">{fill(t.lagerSameName, { name: same.name, count: same.count })}</p>{/if}

    <label class="field">
      <span>{t.lagerGroup}</span>
      <select bind:value={groupId}>
        {#each lager.groups as entry (entry.id)}
          <option value={entry.id}>{entry.name}</option>
        {/each}
        <option value={NEW_GROUP}>{t.lagerNewGroup}</option>
      </select>
    </label>

    {#if groupId === NEW_GROUP}
      <label class="field">
        <span>{t.lagerNewGroupName}</span>
        <input type="text" bind:value={groupName} maxlength={LAGER_LIMITS.groupName} required />
      </label>
      <fieldset>
        <legend>{t.lagerKind}</legend>
        <label class="radio"><input type="radio" bind:group={kind} value="place" /> {t.lagerKindPlace}</label>
        <label class="radio"><input type="radio" bind:group={kind} value="count" /> {t.lagerKindCount}</label>
      </fieldset>
    {/if}

    {#if kindNow === 'place'}
      <RaritySelect bind:value={rarity} {t} />
      <fieldset>
        <legend>{t.lagerPlace}</legend>
        <PlaceChips bind:value={place} {lager} {t} />
      </fieldset>
    {:else}
      <label class="field">
        <span>{t.lagerCount}</span>
        <input type="number" inputmode="numeric" min="1" max={LAGER_LIMITS.count} step="1" bind:value={count} />
      </label>
    {/if}

    {#if !same}
      <label class="field">
        <span>{t.lagerNote}</span>
        <textarea rows={fromMpmb ? 6 : 3} bind:value={note} maxlength={LAGER_LIMITS.note}></textarea>
        <small>{t.lagerNoteHint}</small>
      </label>
    {/if}
  </form>

  {#snippet actions()}
    <button type="button" onclick={oncancel}>{t.cancel}</button>
    <button type="submit" form="lager-add" class="primary" disabled={!ready}>
      {same ? fill(t.lagerAddToCount, { count: howMany, name: same.name }) : t.lagerAddIt}
    </button>
  {/snippet}
</Modal>

{#if picking && list}
  <GearPick
    title={t.lagerChooseTitle}
    line={t.lagerChooseLine}
    groups={pickGroups}
    current={fromMpmb?.name ?? ''}
    magic={false}
    placeholder={t.magicItemPlaceholder}
    ontake={(picked) => void take(picked)}
    onclose={() => {
      picking = false;
      void focusBack();
    }}
    {t}
  />
{/if}

<style>
  form {
    display: grid;
    gap: 0.875rem;
  }

  .field {
    display: grid;
    gap: 0.25rem;
  }

  .field > span,
  legend {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
  }

  .field small,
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

  input[type='text'],
  input[type='number'],
  select,
  textarea {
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

  textarea {
    padding: 0.5rem 0.625rem;
    resize: vertical;
  }

  /* Choosing from MPMB's list: the window's first step for a magic item, so a full-width button at the top. */
  .mpmb {
    display: grid;
    gap: 0.375rem;
  }

  .mpmb small {
    color: var(--ink-muted);
    font-size: 0.8125rem;
  }

  .choose {
    width: 100%;
    border: 1px solid var(--accent);
    background: transparent;
    color: var(--accent);
    font-weight: 600;
  }

  .chosen {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 0.75rem;
  }

  .chosen p {
    flex: 1 1 14rem;
    min-width: 0;
    margin: 0;
    overflow-wrap: anywhere;
  }

  .chosen button {
    min-width: auto;
    padding: 0 1rem;
  }

  .radio {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: var(--tap);
  }

  .radio input {
    width: 1.25rem;
    height: 1.25rem;
    accent-color: var(--accent);
  }
</style>
