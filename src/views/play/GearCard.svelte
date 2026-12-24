<!--
  The gear of page 2's and page 3's lists, grouped by where it is carried: names to edit in place, amounts to count
  down (potions, arrows), and the weight. A tap on an item's weight sets its weight and where it is carried (MPMB's
  location column).
-->
<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import { localMeasures, localNumber } from '../../decimals.ts';
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import type { Step } from '../../session.svelte.ts';
  import { potionOf } from '../../play/potions.ts';
  import type { Potion } from '../../play/potions.ts';
  import type { GearItem, GearList, Inventory } from '../../play/read.ts';
  import Modal from '../../popups/Modal.svelte';
  import { appliesOnLeaving, typing } from '../../typed.svelte.ts';
  import type { FieldViews } from '../../worker/views.ts';
  import { tabInk } from '../tab-ink.ts';
  import { tabPage } from '../tab-page.ts';
  import DrinkButton from './DrinkButton.svelte';
  import Stepper from './Stepper.svelte';

  interface Props {
    fields: FieldViews;
    inventory: Inventory;
    disabled: boolean;
    change: (steps: Step[]) => void;
    ondrink: (name: string, potion: Potion, from: HTMLElement, item: GearItem) => void;
    t: Texts;
  }

  let { fields, inventory, disabled, change, ondrink, t }: Props = $props();

  /** Page 2's and page 3's lists; page 3 only when the sheet has its fields. */
  const LISTS = [
    ['gear', 'gearList'],
    ['extra', 'extraList'],
  ] as const;
  let list = $state<GearList>('gear');
  const hasExtra = $derived(fields['Extra.Gear Row 1'] !== undefined);
  /** The chosen list, grouped by where things are carried (MPMB's location column), in the sheet's order. */
  const groups = $derived(
    inventory.gear
      .filter((item) => item.list === list)
      .reduce<{ location: string; items: GearItem[] }[]>((all, item) => {
        const group = all.filter((g) => g.location === item.location)[0];
        if (group) group.items.push(item);
        else all.push({ location: item.location, items: [item] });
        return all;
      }, [])
      // Things carried nowhere in particular first: under no heading after "Backpack" they'd seem in it.
      .sort((a, b) => Number(a.location !== '') - Number(b.location !== '')),
  );
  const free = $derived(inventory.freeRow[list]);

  /** On an iPad the tap leaves the cursor in the box: an item typed there goes into the list it was typed under. */
  function showList(next: GearList) {
    typing.flush();
    list = next;
  }

  /** A name is one line on the sheet; a pasted line break becomes a space. */
  function rename(item: GearItem, typed: string): boolean {
    const name = typed.split('\n').join(' ').trim();
    if (name === item.name) return false;
    change([{ edit: item.nameField, text: name }]);
    return true;
  }

  /**
   * Opens one of MPMB's menus. A tap on an iPad leaves the cursor in the box: what is typed there applies first, as the
   * menu can move or fill the row it belongs to.
   */
  function openMenu(click: () => string, menuTitle: string) {
    typing.flush();
    change([{ click: click(), menuTitle }]);
  }

  /**
   * Enter saves the name, as in a one-line field, instead of starting a new line. Not while an input
   * method is still composing a word: there Enter confirms the word and the name stays open.
   */
  function enterSaves(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    (event.currentTarget as HTMLTextAreaElement).blur();
  }

  /**
   * Long names wrap onto more lines instead of being cut off, so the
   * name is a text area as tall as its text. CSS `field-sizing: content` would do this, but Firefox,
   * the group's browser, doesn't have it yet. Runs again when the name or the column's width changes. It goes after
   * the attachment that puts the name into the box, so it measures the new one.
   */
  function fitHeight(name: () => string): Attachment<HTMLTextAreaElement> {
    return (node) => {
      const fit = () => {
        node.style.height = 'auto';
        // scrollHeight leaves out the borders; the box is border-box.
        node.style.height = `${node.scrollHeight + node.offsetHeight - node.clientHeight}px`;
      };
      const resized = new ResizeObserver(fit);
      resized.observe(node);
      node.addEventListener('input', fit);
      $effect(() => {
        void name();
        fit();
      });
      return () => {
        resized.disconnect();
        node.removeEventListener('input', fit);
      };
    };
  }

  /** A name typed into the empty row goes into the list's first free row, one of it. The empty row is empty again. */
  function add(typed: string): boolean {
    const name = typed.trim();
    const prefix = list === 'gear' ? 'Adventuring Gear' : 'Extra.Gear';
    if (name && free !== null) {
      change([
        { edit: `${prefix} Row ${free}`, text: name },
        { edit: `${prefix} Amount ${free}`, text: '1' },
      ]);
    }
    return false;
  }

  /** The item whose weight and place are open, by its name field (the row may move while it is open). */
  let detailsOf = $state<string | null>(null);
  const details = $derived(inventory.gear.filter((item) => item.nameField === detailsOf)[0] ?? null);
  /** The places already used, offered while typing one. */
  const places = $derived([...new Set(inventory.gear.map((item) => item.location).filter(Boolean))]);

  /** MPMB's weight field takes a number; a decimal comma is read as a point. */
  function setWeight(item: GearItem, typed: string): boolean {
    const text = typed.trim().replace(',', '.');
    // The same weight, or not a number: the field shows the stored weight again, never what wasn't saved.
    if (text === item.weightValue.replace(',', '.') || (text !== '' && !Number.isFinite(Number(text)))) return false;
    change([{ edit: item.weightField, text }]);
    return true;
  }

  function setLocation(item: GearItem, typed: string): boolean {
    const text = typed.trim();
    if (text === item.location) return false;
    change([{ edit: item.locationField, text }]);
    return true;
  }

  /** Escape gives up what is typed in the open window's boxes; Done and a tap beside a box keep it. */
  function escapeDetails() {
    typing.forget();
    detailsOf = null;
  }
</script>

<section class="panel" aria-labelledby="gear-title">
  <div class="head">
    <h2 id="gear-title">{t.gear}</h2>
    {#if inventory.carried}<span class="muted">
        {localMeasures(
          inventory.capacity
            ? fill(t.carried, { carried: inventory.carried, capacity: inventory.capacity })
            : inventory.carried,
          t.locale,
        )}
      </span>{/if}
  </div>
  {#if hasExtra}
    <div class="line-tabs" role="group" aria-label={t.gear} {@attach tabInk()}>
      {#each LISTS as [key, label] (key)}
        <button type="button" aria-pressed={list === key} onclick={() => showList(key)}>
          {t[label]} <span class="count">{inventory.gear.filter((item) => item.list === key).length}</span>
        </button>
      {/each}
    </div>
  {/if}
  <div {@attach tabPage(() => ({ tab: list }))}>
    {#each groups as group (group.location)}
      {#if group.location}<h3>{group.location}</h3>{/if}
      <ul>
        {#each group.items as item (item.nameField)}
          {const potion = $derived(potionOf(item.name))}
          <li class="row item">
            <textarea
              class="name"
              rows="1"
              aria-label={t.itemName}
              {disabled}
              onkeydown={enterSaves}
              {@attach appliesOnLeaving(
                () => item.name,
                (typed) => rename(item, typed),
              )}
              {@attach fitHeight(() => item.name)}></textarea>
            <span class="controls">
              {#if potion}
                <DrinkButton
                  name={item.name}
                  short
                  disabled={disabled || item.amount === 0}
                  onclick={(from) => ondrink(item.name, potion, from, item)}
                  {t}
                />
              {/if}
              {#if item.amount !== null}
                <Stepper
                  text={String(item.amount)}
                  name={item.name}
                  canLess={item.amount > 0}
                  canMore={true}
                  {disabled}
                  onless={() => change([{ edit: item.amountField, text: String((item.amount ?? 0) - 1) }])}
                  onmore={() => change([{ edit: item.amountField, text: String((item.amount ?? 0) + 1) }])}
                  {t}
                />
              {/if}
              <!-- MPMB weighs one of a thing; the sheet multiplies it by the amount. A tap sets it and the place. -->
              <button
                type="button"
                class="boxed weight"
                aria-haspopup="dialog"
                aria-label={fill(t.itemDetailsOf, { name: item.name })}
                {disabled}
                onclick={() => (detailsOf = item.nameField)}
              >
                {#if item.weight}{const weight = $derived(localNumber(item.weight, t.locale))}{item.amount !== null
                    ? fill(t.weightEach, { weight })
                    : weight}{:else}<span class="none">{t.itemNoWeight}</span>{/if}
              </button>
              <button
                type="button"
                class="boxed more"
                aria-label={fill(t.itemMenu, { name: item.name })}
                {disabled}
                onclick={() => openMenu(() => item.button, item.name)}
              >
                ···
              </button>
            </span>
          </li>
        {/each}
      </ul>
    {/each}
    {#if free !== null}
      <!-- The list's first empty row: typing a name there adds an item; its ··· has MPMB's lists. -->
      <div class="row new">
        <input
          class="name"
          type="text"
          placeholder={t.addItem}
          aria-label={t.addItem}
          {disabled}
          {@attach appliesOnLeaving(() => '', add)}
        />
        <button
          type="button"
          class="boxed more"
          aria-label={t.addFromLists}
          {disabled}
          onclick={() =>
            openMenu(() => `${list === 'gear' ? 'Adventuring Gear' : 'Extra.Gear'} Button ${free}`, t.addFromLists)}
        >
          ···
        </button>
      </div>
    {/if}
    {#if list === 'gear'}
      <button
        type="button"
        class="lists-menu plus flush"
        {disabled}
        onclick={() => openMenu(() => 'Equipment.menu', t.packMenu)}
      >
        {t.addPack}
      </button>
    {/if}
  </div>
</section>

{#if details}
  <Modal title={details.name} onescape={escapeDetails} closeLabel={t.close}>
    <label class="detail">
      <span>{inventory.unit ? fill(t.itemWeightUnit, { unit: inventory.unit }) : t.itemWeight}</span>
      <input
        type="text"
        inputmode="decimal"
        {disabled}
        {@attach appliesOnLeaving(
          () => localNumber(details.weightValue, t.locale),
          (typed) => setWeight(details, typed),
        )}
      />
    </label>
    <label class="detail">
      <span>{t.itemLocation}</span>
      <input
        type="text"
        list="gear-places"
        placeholder={t.itemLocationExample}
        {disabled}
        {@attach appliesOnLeaving(
          () => details.location,
          (typed) => setLocation(details, typed),
        )}
      />
      <datalist id="gear-places">
        {#each places as place (place)}<option value={place}></option>{/each}
      </datalist>
    </label>
    <p class="hint">{t.itemLocationHint}</p>
    {#snippet actions()}
      <button type="button" class="primary" onclick={() => (detailsOf = null)}>{t.itemDone}</button>
    {/snippet}
  </Modal>
{/if}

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

  h2 {
    margin: 0 0 0.5rem;
    font-size: 1rem;
    font-weight: 800;
  }

  .muted {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    border-top: 1px solid var(--line);
  }

  li:first-child {
    border-top: 0;
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    min-height: var(--tap);
  }

  /*
   * One 44 px line like a magic item's tile. A narrow column (an iPad in portrait) can't hold a readable name next to
   * the amount, weight and menu: then the controls move to their own line, on the right.
   */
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

  h3 {
    margin: 0.625rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 700;
  }

  /* Page 2's and page 3's lists. */
  .line-tabs {
    margin-bottom: 0.25rem;
  }

  .count {
    margin-left: 0.375rem;
    font-weight: 400;
  }

  /* The name looks like text until it is tapped, then it is a field to type in. */
  .name {
    flex: 1 1 auto;
    min-width: 0;
    min-height: var(--tap);
    padding: 0 0.375rem;
    margin-left: -0.375rem;
    border: 1px solid transparent;
    border-radius: 0.375rem;
    background: transparent;
    color: var(--ink);
    font: inherit;
  }

  .name:hover:not(:disabled) {
    border-color: var(--line);
  }

  .name:focus {
    border-color: var(--accent);
    outline: none;
    background: var(--paper);
  }

  .new input.name {
    border: 1px solid var(--line);
    margin-left: 0;
  }

  /*
   * One line of text is as tall as the 44 px buttons beside it: 0.625rem + 1.375em + 0.625rem. Its size is set here,
   * as the row's 15 px would be inherited: a text box under 16 px makes phones zoom in when it is tapped, and they
   * stay zoomed.
   */
  .item .name {
    flex: 1 1 10rem;
    padding-block: 0.625rem;
    font-size: 1rem;
    line-height: 1.375;
    overflow: hidden;
    resize: none;
  }

  .controls {
    display: flex;
    /* On the narrowest phones the weight goes under the stepper rather than past the screen's edge. */
    flex-wrap: wrap;
    justify-content: flex-end;
    align-items: center;
    gap: 0.5rem;
    margin-left: auto;
  }

  .weight {
    flex: 0 0 auto;
    /* Wide enough for "0.25 kg each" with the padding, so the steppers line up row by row. */
    min-width: 7rem;
    min-height: var(--tap);
    padding: 0 0.375rem;
    border: 0;
    border-radius: 0.5rem;
    background: transparent;
    color: var(--ink-muted);
    font: inherit;
    font-size: 0.875rem;
    text-align: right;
  }

  .weight:hover:not(:disabled) {
    background: var(--hover);
  }

  /* On a touch screen there is no hover: a dashed underline says it can be tapped, as on the steppers. */
  .weight:not(:disabled) {
    text-decoration: underline dashed var(--ink-muted);
    text-underline-offset: 0.25rem;
  }

  .weight .none {
    opacity: 0.6;
  }

  .detail {
    display: grid;
    gap: 0.25rem;
    margin-bottom: 0.75rem;
    font-weight: 700;
  }

  .detail input {
    min-height: var(--tap);
    padding: 0 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--paper);
    color: var(--ink);
    font: inherit;
    font-weight: 400;
  }

  .hint {
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .more {
    flex: 0 0 auto;
    min-width: var(--tap);
    min-height: var(--tap);
    border: 0;
    border-radius: 0.5rem;
    background: transparent;
    color: var(--ink-muted);
    font: inherit;
    font-weight: 800;
    letter-spacing: 1px;
  }

  .more:hover:not(:disabled) {
    background: var(--hover);
  }

  .new {
    margin-top: 0.375rem;
  }

  .lists-menu {
    margin-top: 0.5rem;
  }
</style>
