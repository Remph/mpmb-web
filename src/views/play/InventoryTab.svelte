<!--
  Magic items, gear with amounts to count down (potions, arrows), coins and the carried weight. A tap on
  an item's weight sets its weight and where it is carried (MPMB's location column), M6.5 fix round.
  At the end the sheet's "Other holdings" box (page 3 of the PDF), M8.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import type { Texts, UiKey } from '../../i18n.ts';
  import type { Step } from '../../session.svelte.ts';
  import { goldTotal, readInventory, valueOf } from '../../play/read.ts';
  import { lifestyleText } from '../../play/labels.ts';
  import type { GearItem, GearList, MagicItem, Rarity } from '../../play/read.ts';
  import type { FieldViews } from '../../worker/views.ts';
  import Modal from '../../popups/Modal.svelte';
  import Stepper from './Stepper.svelte';
  import MagicItemsWindow from './MagicItemsWindow.svelte';
  import type { BuilderInfo } from '../../engine/builder.ts';
  import type { LagerStore } from '../../lager/lager.svelte.ts';
  import LagerLine from '../lager/LagerLine.svelte';
  import type { MagicItemDetail } from '../../engine/magic-item-text.ts';
  import type { MpmbMagicItems } from '../../lager/mpmb-item.ts';
  import { formulaText, rollFormula } from '../../dice/dice.ts';
  import { dice } from '../../play/dice.svelte.ts';
  import { fullValue, healing, leastValue, potionOf, unchangedSince } from '../../play/potions.ts';
  import type { Potion } from '../../play/potions.ts';
  import { readHitPoints } from '../../play/read.ts';
  import { maxNow } from '../../play/rules.ts';

  interface Props {
    fields: FieldViews;
    disabled: boolean;
    change: (steps: Step[]) => void;
    /** MPMB's lists, for "Change magic items". */
    load: () => Promise<BuilderInfo | null>;
    /** One magic item's full entry from MPMB's list, for the Lager. */
    magicItem: (name: string) => Promise<MagicItemDetail | null>;
    /** The group's Lager: its line ends the tab. */
    lager?: LagerStore;
    t: Texts;
  }

  let { fields, disabled, change, load, magicItem, lager, t }: Props = $props();
  const mpmb: MpmbMagicItems = {
    get available() {
      return !disabled;
    },
    list: async () => (await load())?.gear.magicItems ?? null,
    item: (name) => magicItem(name),
  };
  let changingMagic = $state(false);
  const inventory = $derived(readInventory(fields));
  const attuned = $derived(inventory.magicItems.filter((item) => item.attuned).length);
  /** The magic item whose text is open under the tiles, by row: one at a time, like the Actions card. */
  let itemOpen: number | null = $state(null);
  const openItem = $derived(inventory.magicItems.find((item) => item.row === itemOpen) ?? null);
  /** A healing potion picked from MPMB's magic items drinks like one in the gear list, without a count. */
  const openPotion = $derived(openItem ? potionOf(openItem.name) : null);

  const COIN_NAMES = {
    pp: ['coinPp', 'coinPpShort'],
    gp: ['coinGp', 'coinGpShort'],
    ep: ['coinEp', 'coinEpShort'],
    sp: ['coinSp', 'coinSpShort'],
    cp: ['coinCp', 'coinCpShort'],
  } as const;
  const total = $derived(goldTotal(inventory.coins));
  const number = $derived(new Intl.NumberFormat(t.locale, { maximumFractionDigits: 2 }));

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

  // Healing potions: a Drink button on the potion's row opens a small window
  // with the two ways to drink it. The window is the confirmation, so a stray tap never drinks.
  interface Drinking {
    name: string;
    potion: Potion;
    /** The gear row's count field and how many there are; null for a magic item (no count). */
    amountField: string | null;
    amount: number | null;
    /** The Drink button: the card hands the focus back to it. */
    from: HTMLElement;
  }
  let drinking: Drinking | null = $state(null);
  const hp = $derived(readHitPoints(fields));
  const hpTop = $derived(maxNow(hp) ?? 0);
  const hpNow = $derived(hp.current ?? hpTop);

  function openDrink(name: string, potion: Potion, from: HTMLElement, item?: GearItem) {
    // A row without a number in its count (empty, or "a few") drinks without counting, like a magic item.
    const counted = item && item.amount !== null;
    drinking = { name, potion, from, amountField: counted ? item.amountField : null, amount: item?.amount ?? null };
  }

  /**
   * Drinks the potion: an action heals the full value, a bonus action rolls (the group's house rule). The healing
   * and one potion fewer go to the sheet at once; the dice card shows what happened and offers Undo.
   */
  function drink(how: 'action' | 'bonus') {
    const open = drinking;
    if (!open) return;
    drinking = null;
    const { formula } = open.potion;
    const roll = how === 'bonus' ? rollFormula(formula) : null;
    // Never below 0, like fullValue: a homebrew formula with a minus must not hurt.
    const total = roll ? Math.max(0, roll.total) : fullValue(formula);
    const healed = healing(fields, total);
    const counted = open.amountField !== null && open.amount !== null && open.amount > 0;
    const left = counted ? (open.amount ?? 1) - 1 : null;
    const count: Step[] = counted && open.amountField ? [{ edit: open.amountField, text: String(left) }] : [];
    const back: Step[] = counted && open.amountField ? [{ edit: open.amountField, text: String(open.amount) }] : [];
    const after = counted && open.amountField && left !== null ? { field: open.amountField, left } : null;
    change([...healed.edits, ...healed.clicks.map((click) => ({ click })), ...count]);
    dice.heal(
      {
        name: open.name,
        how,
        formula,
        roll,
        total,
        hp: healed.current,
        max: hpTop,
        left,
        undo: () => change([...healed.undo.edits, ...healed.undo.clicks.map((click) => ({ click })), ...back]),
        // Reads the `fields` prop, so the card's Undo goes away as soon as anything else changes the sheet.
        canUndo: () => unchangedSince(fields, { hp: healed.after, count: after, unticked: healed.clicks }),
      },
      { from: open.from },
    );
  }

  /** Page 3's free text box. Acrobat's line breaks ("\r") become the browser's. */
  const HOLDINGS = 'Extra.Other Holdings';
  const holdings = $derived(valueOf(fields, HOLDINGS).replace(/\r/g, '\n'));
  /** Tall enough for what is there plus a line to type on. */
  const holdingsRows = $derived(Math.max(2, holdings.split('\n').length + 1));

  /** Saved when the box loses focus, so typing doesn't run MPMB's scripts on every key. */
  function saveHoldings(event: Event) {
    const value = (event.currentTarget as HTMLTextAreaElement).value;
    if (value.trim() !== holdings.trim()) change([{ edit: HOLDINGS, text: value }]);
  }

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

  /** A coin field takes what the player types; MPMB's own scripts check it. */
  function setCoins(field: string, event: Event) {
    change([{ edit: field, text: (event.currentTarget as HTMLInputElement).value.trim() }]);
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
            <button
              type="button"
              class="drink"
              aria-haspopup="dialog"
              aria-label={fill(t.potionDrinkLabel, { name })}
              {disabled}
              onclick={(ev) => openDrink(name, itemPotion, ev.currentTarget)}
            >
              {@render flask()}<span>{t.potionDrink}</span>
            </button>
          {/if}
          <!-- MPMB's own attunement box: ticking it applies the item's features, unticking removes them
                 (playtest 2026-11-07). The rules allow three; MPMB doesn't stop a fourth, so neither do we. -->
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
              <button
                type="button"
                class="drink"
                aria-haspopup="dialog"
                aria-label={fill(t.potionDrinkLabel, { name: item.name })}
                disabled={disabled || item.amount === 0}
                onclick={(ev) => openDrink(item.name, potion, ev.currentTarget, item)}
              >
                {@render flask()}<span class="word">{t.potionDrink}</span>
              </button>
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

{#snippet flask()}
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path
      d="M9 3h6M10 3v5.5L5.5 17a3 3 0 0 0 2.7 4h7.6a3 3 0 0 0 2.7-4L14 8.5V3"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    /><path d="M7.5 14h9" stroke="currentColor" stroke-width="2" />
  </svg>
{/snippet}

{#if drinking}
  {@const potion = drinking.potion}
  {@const formula = formulaText(potion.formula)}
  <Modal title={drinking.name} onescape={() => (drinking = null)} closeLabel={t.close}>
    <p class="heals">
      {[
        fill(t.potionHeals, { formula }),
        drinking.amount === null ? '' : fill(t.potionLeft, { count: drinking.amount }),
        fill(t.potionHpNow, { hp: hpNow, max: hpTop }),
      ]
        .filter(Boolean)
        .join(' · ')}
    </p>
    <div class="choices">
      <button type="button" class="choice main" {disabled} onclick={() => drink('action')}>
        <span class="k">{fullValue(potion.formula)}</span>
        <b>{t.potionAction}</b>
        <small>{fill(t.potionActionLine, { value: fullValue(potion.formula) })}</small>
      </button>
      <button type="button" class="choice" {disabled} onclick={() => drink('bonus')}>
        <span class="k">{formula}</span>
        <b>{t.potionBonus}</b>
        <small>
          {fill(t.potionBonusLine, {
            formula,
            least: leastValue(potion.formula),
            full: fullValue(potion.formula),
          })}
        </small>
      </button>
    </div>
    {#if drinking.amountField}<p class="hint">{t.potionCountHint}</p>{/if}
  </Modal>
{/if}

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

<section class="panel" aria-labelledby="coins-title">
  <h2 id="coins-title">{t.coins}</h2>
  <div class="coin-row">
    <div class="coins">
      {#each inventory.coins as coin (coin.key)}
        <label class="coin {coin.key}">
          <input
            type="text"
            inputmode="numeric"
            value={coin.amount}
            {disabled}
            onchange={(event) => setCoins(coin.field, event)}
          />
          <span><b>{t[COIN_NAMES[coin.key][0]]}</b> {t[COIN_NAMES[coin.key][1]]}</span>
        </label>
      {/each}
    </div>
  </div>
  {#if inventory.lifestyle || total !== null}
    <div class="purse">
      <span>
        {#if inventory.lifestyle}{lifestyleText(inventory.lifestyle, inventory.lifestyleCost, t)}{/if}
      </span>
      {#if total !== null}<span>{fill(t.goldTotal, { total: number.format(total) })}</span>{/if}
    </div>
  {/if}
</section>

{#if fields[HOLDINGS]}
  <section class="panel" aria-labelledby="holdings-title">
    <h2 id="holdings-title">{t.otherHoldings}</h2>
    <!-- Named by the heading, the hint as its description: otherwise a screen reader names the box by the hint. -->
    <label class="holdings">
      <span class="muted" id="holdings-hint">{t.otherHoldingsHint}</span>
      <textarea
        rows={holdingsRows}
        value={holdings}
        {disabled}
        aria-labelledby="holdings-title"
        aria-describedby="holdings-hint"
        onchange={saveHoldings}></textarea>
    </label>
  </section>
{/if}

{#if lager}<LagerLine store={lager} {mpmb} {t} />{/if}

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
    border-radius: 22px;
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
   * A narrow column (an iPad in portrait) can't hold a readable name next to the amount, weight and
   * menu: then the controls move to their own line, on the right.
   */
  .item {
    flex-wrap: wrap;
  }

  /* One line of text is as tall as the 44 px buttons beside it: 0.625rem + 1.375em + 0.625rem. */
  /*
   * The row shares the .item rule of the magic item buttons, whose 15 px text the name would inherit: a text box under
   * 16 px makes phones zoom in when it is tapped, and they stay zoomed.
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

  /* A healing potion's Drink button: outlined in the accent, the row's one action besides counting. */
  .drink {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    gap: 0.25rem;
    min-width: var(--tap);
    min-height: var(--tap);
    padding: 0 0.625rem;
    border: 1px solid var(--accent);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--accent);
    font: inherit;
    font-size: 0.9375rem;
    font-weight: 700;
  }

  .drink:disabled {
    border-color: var(--line);
    color: var(--ink-muted);
  }

  .text .drink {
    margin-top: 0.5rem;
  }

  .heals {
    margin: 0 0 0.875rem;
    color: var(--ink-muted);
  }

  .choices {
    display: grid;
    gap: 0.5rem;
  }

  .choice {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    column-gap: 0.75rem;
    min-height: 56px;
    padding: 0.5rem 0.875rem;
    border: 1px solid var(--line);
    border-radius: 0.625rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    text-align: left;
  }

  .choice .k {
    grid-row: span 2;
    display: grid;
    place-items: center;
    min-width: 3.25rem;
    height: 2.5rem;
    padding: 0 0.5rem;
    border-radius: 0.5rem;
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }

  .choice small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .choice.main {
    border-color: var(--accent);
  }

  .choice.main .k {
    background: var(--accent);
    color: var(--on-accent);
    font-size: 1.25rem;
  }

  .choices + .hint {
    margin-top: 0.75rem;
  }

  /* A phone's gear row has no room for the word: the flask alone, its name for screen readers in the label. */
  @media (max-width: 699px) {
    .controls .drink {
      padding: 0;
    }

    .controls .drink .word {
      display: none;
    }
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

  .tag {
    padding: 0.125rem 0.5rem;
    border-radius: 1rem;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 0.75rem;
    font-weight: 700;
  }

  .coin-row {
    container-type: inline-size;
  }

  .coins {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 0.375rem;
  }

  /*
   * A box needs about 4.25rem for four digits and 44 px to tap. Five of those and their gaps take 22.75rem; in a
   * narrower card (a 320 px phone) the coins go in two rows of three and two.
   */
  @container (width < 22.75rem) {
    .coins {
      grid-template-columns: repeat(3, 1fr);
    }
  }

  /* The coin's metal on its rim and name; the number keeps the ink colour so it reads in both themes. */
  .coin {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 0.25rem 0.25rem 0.375rem;
    border: 2px solid var(--coin);
    border-radius: 0.625rem;
    background: var(--coin-soft);
    color: var(--coin);
    font-size: 0.8125rem;
    text-align: center;
  }

  .coin span {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  /*
   * Phones: five coins in 312 px leave 56 px each, too narrow for "Platinum" or "Elektrum" (they broke
   * mid-word). The short name stays in sight; the long one stays in the field's label for screen readers.
   */
  @media (max-width: 699px) {
    .coin b {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    .coin span {
      font-size: 0.875rem;
      font-weight: 700;
    }
  }

  .pp {
    --coin: var(--pp);
    --coin-soft: var(--pp-soft);
  }

  .gp {
    --coin: var(--gp);
    --coin-soft: var(--gp-soft);
  }

  .ep {
    --coin: var(--ep);
    --coin-soft: var(--ep-soft);
  }

  .sp {
    --coin: var(--sp);
    --coin-soft: var(--sp-soft);
  }

  .cp {
    --coin: var(--cp);
    --coin-soft: var(--cp-soft);
  }

  .coin input {
    width: 100%;
    min-height: var(--tap);
    border: 0;
    border-radius: 0.375rem;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 1.25rem;
    font-weight: 800;
    text-align: center;
  }

  .coin input:focus-visible {
    outline: 2px solid var(--coin);
    background: var(--surface);
  }

  .purse {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.25rem 1rem;
    margin-top: 0.5rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }
</style>
