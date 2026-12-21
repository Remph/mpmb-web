<!--
  The gear of page 2's and page 3's lists, grouped by where it is carried: names to edit in place, amounts to count
  down (potions, arrows), and the weight. A tap on an item's weight sets its weight and where it is carried (MPMB's
  location column).
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import type { Step } from '../../session.svelte.ts';
  import { potionOf } from '../../play/potions.ts';
  import type { Potion } from '../../play/potions.ts';
  import type { GearItem, GearList, Inventory } from '../../play/read.ts';
  import Modal from '../../popups/Modal.svelte';
  import type { FieldViews } from '../../worker/views.ts';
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

  /** A name is one line on the sheet; a pasted line break becomes a space. */
  function rename(field: string, event: Event) {
    const name = (event.currentTarget as HTMLTextAreaElement).value.split('\n').join(' ').trim();
    change([{ edit: field, text: name }]);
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
   * the group's browser, doesn't have it yet. Runs again when the name or the column's width changes.
   */
  function fitHeight(node: HTMLTextAreaElement, _name: string) {
    const fit = () => {
      node.style.height = 'auto';
      // scrollHeight leaves out the borders; the box is border-box.
      node.style.height = `${node.scrollHeight + node.offsetHeight - node.clientHeight}px`;
    };
    const resized = new ResizeObserver(fit);
    resized.observe(node);
    node.addEventListener('input', fit);
    return {
      update: fit,
      destroy: () => {
        resized.disconnect();
        node.removeEventListener('input', fit);
      },
    };
  }

  /** A name typed into the empty row goes into the list's first free row, one of it. */
  function add(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const name = input.value.trim();
    const prefix = list === 'gear' ? 'Adventuring Gear' : 'Extra.Gear';
    if (name && free !== null) {
      change([
        { edit: `${prefix} Row ${free}`, text: name },
        { edit: `${prefix} Amount ${free}`, text: '1' },
      ]);
    }
    input.value = '';
  }

  /** The item whose weight and place are open, by its name field (the row may move while it is open). */
  let detailsOf = $state<string | null>(null);
  const details = $derived(inventory.gear.filter((item) => item.nameField === detailsOf)[0] ?? null);
  /** The places already used, offered while typing one. */
  const places = $derived([...new Set(inventory.gear.map((item) => item.location).filter(Boolean))]);

  /** MPMB's weight field takes a number; a decimal comma is read as a point. */
  function setWeight(item: GearItem, event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const text = input.value.trim().replace(',', '.');
    if (text === item.weightValue) return;
    // Not a number: show the stored weight again, so the field never shows what wasn't saved.
    if (text !== '' && !Number.isFinite(Number(text))) {
      input.value = item.weightValue;
      return;
    }
    change([{ edit: item.weightField, text }]);
  }

  function setLocation(item: GearItem, event: Event) {
    const text = (event.currentTarget as HTMLInputElement).value.trim();
    if (text !== item.location) change([{ edit: item.locationField, text }]);
  }
</script>

<section class="panel" aria-labelledby="gear-title">
  <div class="head">
    <h2 id="gear-title">{t.gear}</h2>
    {#if inventory.carried}<span class="muted">
        {inventory.capacity
          ? fill(t.carried, { carried: inventory.carried, capacity: inventory.capacity })
          : inventory.carried}
      </span>{/if}
  </div>
  {#if hasExtra}
    <div class="lists" role="group" aria-label={t.gear}>
      {#each LISTS as [key, label] (key)}
        <button type="button" aria-pressed={list === key} onclick={() => (list = key)}>
          {t[label]} <span class="count">{inventory.gear.filter((item) => item.list === key).length}</span>
        </button>
      {/each}
    </div>
  {/if}
  {#each groups as group (group.location)}
    {#if group.location}<h3>{group.location}</h3>{/if}
    <ul>
      {#each group.items as item (item.nameField)}
        {@const potion = potionOf(item.name)}
        <li class="row item">
          <textarea
            class="name"
            rows="1"
            value={item.name}
            aria-label={t.itemName}
            {disabled}
            use:fitHeight={item.name}
            onkeydown={enterSaves}
            onchange={(event) => rename(item.nameField, event)}></textarea>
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
              class="weight"
              aria-haspopup="dialog"
              aria-label={fill(t.itemDetailsOf, { name: item.name })}
              {disabled}
              onclick={() => (detailsOf = item.nameField)}
            >
              {#if item.weight}{item.amount !== null
                  ? fill(t.weightEach, { weight: item.weight })
                  : item.weight}{:else}<span class="none">{t.itemNoWeight}</span>{/if}
            </button>
            <button
              type="button"
              class="more"
              aria-label={fill(t.itemMenu, { name: item.name })}
              {disabled}
              onclick={() => change([{ click: item.button, menuTitle: item.name }])}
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
        onchange={(event) => add(event)}
      />
      <button
        type="button"
        class="more"
        aria-label={t.addFromLists}
        {disabled}
        onclick={() =>
          change([
            {
              click: `${list === 'gear' ? 'Adventuring Gear' : 'Extra.Gear'} Button ${free}`,
              menuTitle: t.addFromLists,
            },
          ])}
      >
        ···
      </button>
    </div>
  {/if}
  {#if list === 'gear'}
    <button
      type="button"
      class="lists-menu"
      {disabled}
      onclick={() => change([{ click: 'Equipment.menu', menuTitle: t.packMenu }])}
    >
      {t.addPack}
    </button>
  {/if}
</section>

{#if details}
  <Modal title={details.name} onescape={() => (detailsOf = null)} closeLabel={t.close}>
    <label class="detail">
      <span>{inventory.unit ? fill(t.itemWeightUnit, { unit: inventory.unit }) : t.itemWeight}</span>
      <input
        type="text"
        inputmode="decimal"
        value={details.weightValue}
        {disabled}
        onchange={(event) => setWeight(details, event)}
      />
    </label>
    <label class="detail">
      <span>{t.itemLocation}</span>
      <input
        type="text"
        list="gear-places"
        value={details.location}
        placeholder={t.itemLocationExample}
        {disabled}
        onchange={(event) => setLocation(details, event)}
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
    font-size: 0.8125rem;
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  /* Page 2's and page 3's lists, as two buttons that look like one switch. */
  .lists {
    display: inline-flex;
    margin-bottom: 0.25rem;
    border: 1px solid var(--line);
    border-radius: 0.625rem;
    overflow: hidden;
  }

  .lists button {
    min-height: var(--tap);
    padding: 0 0.875rem;
    border: 0;
    border-radius: 0;
    background: transparent;
    color: var(--ink-muted);
    font: inherit;
    font-weight: 700;
  }

  .lists button[aria-pressed='true'] {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .count {
    font-weight: 400;
  }

  /*
   * Phones: the two gear lists share the width, each name on its line and the count under it, rather than
   * "Adventuring gear 3" breaking wherever it runs out of room.
   */
  @media (max-width: 699px) {
    .lists {
      display: flex;
    }

    .lists button {
      flex: 1 1 0;
      min-width: 0;
      padding: 0.25rem 0.5rem;
      line-height: 1.2;
      /* "Abenteuerausrüstung" is one word wider than half a phone: break it as German does, with a hyphen. */
      hyphens: auto;
      overflow-wrap: anywhere;
    }

    .lists .count {
      display: block;
      font-size: 0.8125rem;
    }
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
    border: 1px dashed var(--line);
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
    min-height: var(--tap);
    margin-top: 0.5rem;
    padding: 0 0.875rem;
    border: 1px dashed var(--line);
    border-radius: 0.5rem;
    background: transparent;
    color: var(--accent);
    font: inherit;
  }
</style>
