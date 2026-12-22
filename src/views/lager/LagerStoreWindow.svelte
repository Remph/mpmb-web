<!--
  Store from the open character's sheet: tick the sheet's magic items and gear that go into the Lager. Each row says
  where it lands (back to the Lager, a material of the same name, a group); Store sends them all at once and, once the
  service has them, empties their rows on the sheet.
-->
<script lang="ts">
  import { fill, type Texts } from '../../i18n.ts';
  import type { Lager } from '../../lager/lager.ts';
  import {
    amountOf,
    landing,
    storable,
    storeItems,
    type Landing,
    type LagerSheet,
    type Move,
    type StorePick,
  } from '../../lager/take-store.ts';
  import Modal from '../../popups/Modal.svelte';
  import { rarityWord } from './rarity.ts';

  interface Props {
    lager: Lager;
    sheet: LagerSheet;
    /** The sheet can't change now, or a change to the Lager is on its way. */
    busy: boolean;
    onstore: (move: Move) => void;
    onclose: () => void;
    t: Texts;
  }

  let { lager, sheet, busy, onstore, onclose, t }: Props = $props();

  const picks = $derived(storable(sheet.inventory));
  const keyOf = (pick: StorePick): string => (pick.kind === 'magic' ? `magic ${pick.item.row}` : pick.item.nameField);
  let chosen = $state<string[]>([]);
  const ticked = $derived(picks.filter((pick) => chosen.includes(keyOf(pick))));
  const sections = $derived(
    [
      { title: t.magicItems, items: picks.filter((pick) => pick.kind === 'magic') },
      { title: t.lagerGroupGear, items: picks.filter((pick) => pick.kind === 'gear') },
    ].filter((section) => section.items.length),
  );

  /** Where each row lands with what is ticked now, by keyOf. */
  const landings = $derived.by(() => {
    const back = new Set<string>();
    return new Map(
      picks.map((pick): [string, Landing] => {
        const target = landing(pick, lager, sheet.name, back);
        if ('item' in target && pick.kind === 'magic' && chosen.includes(keyOf(pick))) back.add(target.item.id);
        return [keyOf(pick), target];
      }),
    );
  });

  /** "Uncommon · back to the Lager", "3 · into Materials". */
  function line(pick: StorePick): string {
    const first = pick.kind === 'magic' ? rarityWord(pick.item.rarity, t) : String(amountOf(pick.item));
    const target = landings.get(keyOf(pick)) ?? { group: null };
    return `${first} · ${destination(pick, target)}`;
  }

  function destination(pick: StorePick, target: Landing): string {
    if ('item' in target && pick.kind === 'magic') return t.lagerStoreBackTo;
    const groupId = 'item' in target ? target.item.group : target.group;
    const group = lager.groups.find((entry) => entry.id === groupId);
    if (group) return fill(t.lagerStoreInto, { group: group.name });
    return fill(t.lagerStoreNew, { group: pick.kind === 'magic' ? t.lagerGroupMagic : t.lagerGroupGear });
  }

  function toggle(pick: StorePick, on: boolean): void {
    const key = keyOf(pick);
    chosen = on ? [...chosen, key] : chosen.filter((other) => other !== key);
  }

  function store(): void {
    const names = { magic: t.lagerGroupMagic, gear: t.lagerGroupGear };
    if (ticked.length) onstore(storeItems(ticked, lager, sheet.name, names, () => crypto.randomUUID()));
    onclose();
  }
</script>

<Modal title={fill(t.lagerStoreTitle, { name: sheet.name })} onescape={onclose} closeLabel={t.close}>
  {#if !sections.length}
    <p class="hint">{fill(t.lagerStoreNothing, { name: sheet.name })}</p>
  {/if}
  {#each sections as section (section.title)}
    <fieldset>
      <legend>{section.title}</legend>
      {#each section.items as pick (keyOf(pick))}
        <label class="row">
          <input
            type="checkbox"
            checked={chosen.includes(keyOf(pick))}
            disabled={sheet.disabled}
            onchange={(event) => toggle(pick, event.currentTarget.checked)}
          />
          <span><b>{pick.item.name}</b><small>{line(pick)}</small></span>
        </label>
      {/each}
    </fieldset>
  {/each}

  {#snippet actions()}
    <button type="button" class="quiet" onclick={onclose}>{t.cancel}</button>
    <button type="button" class="primary" disabled={!ticked.length || busy} onclick={store}>
      {fill(t.lagerStoreButton, { count: ticked.length })}
    </button>
  {/snippet}
</Modal>

<style>
  fieldset {
    margin: 0 0 1rem;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: 0.25rem;
    padding: 0;
    font-weight: 700;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 0.875rem;
    min-height: var(--tap);
    padding: 0.5rem 0.25rem;
    border-bottom: 1px solid var(--line);
  }

  .row input {
    flex: none;
    width: 1.375rem;
    height: 1.375rem;
    margin: 0;
    accent-color: var(--accent);
  }

  .row span {
    display: grid;
    gap: 0.125rem;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .row small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .hint {
    margin: 0;
    color: var(--ink-muted);
  }
</style>
