<!--
  The Lager's groups: magic items with a place and a rarity each (tap the chip to move one), materials with a count
  each (− and +, a tap on the count types a new one). A tap on a group's heading folds it, a tap on an item's name
  opens its window; each group ends in a quick "Add an item …" line.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import Stepper from '../play/Stepper.svelte';
  import {
    draftEnd,
    IN_LAGER,
    LAGER_LIMITS,
    noteLine,
    placeKind,
    sameItem,
    type CountDraft,
    type Lager,
    type LagerGroup,
    type LagerItem,
    type Op,
    type shownGroups,
  } from '../../lager/lager.ts';
  import { loadFolded, toggleFolded } from '../../lager/folded.ts';
  import { rarityWord } from './rarity.ts';

  interface Props {
    lager: Lager;
    /** What the search and the filter leave to show. */
    groups: ReturnType<typeof shownGroups>;
    query: string;
    filtering: boolean;
    /** "Change several" is on: the magic items step aside, the counts show what `draft` would make of them. */
    several: boolean;
    draft: CountDraft;
    readonly: boolean;
    send: (ops: Op[]) => void;
    /** One more or one fewer of a material. */
    onstep: (item: LagerItem, by: 1 | -1) => void;
    /** Taps that open a window: a count to type, an item, its place, a group's options. */
    oncount: (id: string) => void;
    onitem: (id: string) => void;
    onplace: (id: string) => void;
    ongroup: (id: string) => void;
    t: Texts;
  }

  let {
    lager,
    groups,
    query,
    filtering,
    several,
    draft,
    readonly,
    send,
    onstep,
    oncount,
    onitem,
    onplace,
    ongroup,
    t,
  }: Props = $props();

  /** The groups this device shows folded (a tap on a group's heading). */
  const storage = typeof localStorage === 'undefined' ? undefined : localStorage;
  let folded = $state(loadFolded(storage));

  /**
   * "Add an item …" under a group, on Enter only: a tap elsewhere keeps the half-typed name in the box instead of
   * adding it for everyone. A name already there counts up (materials) instead of a second row.
   */
  function quickAdd(input: HTMLInputElement, group: LagerGroup): void {
    const name = input.value.trim();
    input.value = '';
    if (!name) return;
    const same = group.kind === 'count' ? sameItem(lager, group.id, name) : null;
    if (same) send([{ op: 'count', id: same.id, by: 1 }]);
    else {
      const place = group.kind === 'place' ? IN_LAGER : '';
      send([{ op: 'add', id: crypto.randomUUID(), group: group.id, name, count: 1, place, note: '' }]);
    }
  }
</script>

{#each groups as { group, items, total } (group.id)}
  {#if (items.length || (!query && !filtering)) && !(several && group.kind === 'place')}
    <!-- A search or the filter opens folded groups: what it found must show. The filter hides the materials
         (shownGroups), and their folding stays as it was for when it's off. -->
    {@const finding = Boolean(query) || filtering}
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
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
            {group.name} <small>{total}</small>
          </button>
        </h3>
        <button
          type="button"
          class="more"
          aria-label={fill(t.lagerGroupOptions, { name: group.name })}
          disabled={readonly}
          onclick={() => ongroup(group.id)}
        >
          ···
        </button>
      </div>
      {#if open}
        <ul>
          {#each items as item (item.id)}
            {@const end = draftEnd(item, draft)}
            <li class="row" class:picked={several && end !== item.count}>
              <button type="button" class="name" onclick={() => onitem(item.id)}>
                <span>
                  {item.name}{#if item.rarity}
                    <em class="rarity {item.rarity.replace(' ', '-')}">{rarityWord(item.rarity, t)}</em>{/if}
                </span>{#if item.note}<small>{noteLine(item, query)}</small>{/if}
              </button>
              {#if group.kind === 'place'}
                {#if item.count !== 1}<span class="times">{item.count}×</span>{/if}
                <button
                  type="button"
                  class="place {placeKind(item.place)}"
                  aria-label={fill(t.lagerPlaceOf, { name: item.name })}
                  disabled={readonly}
                  onclick={() => onplace(item.id)}
                >
                  {item.place || IN_LAGER}
                </button>
              {:else}
                <Stepper
                  text={end !== item.count ? `${item.count} → ${end}` : String(item.count)}
                  name={item.name}
                  canLess={end > 0}
                  canMore={end < LAGER_LIMITS.count}
                  disabled={readonly}
                  onless={() => onstep(item, -1)}
                  onmore={() => onstep(item, 1)}
                  onpick={() => oncount(item.id)}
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
              maxlength={LAGER_LIMITS.itemName}
              enterkeyhint="done"
              disabled={readonly}
            />
          </form>
        {/if}
      {/if}
    </section>
  {/if}
{/each}

<style>
  input[type='text'] {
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

  .quick {
    margin-top: 0.25rem;
    border-style: dashed !important;
  }

  /*
   * A magic item's rarity after its name: a small tag in the rarity's colour (app.css), on one line with itself
   * ("Sehr selten" never splits), wrapping as a whole under a long name.
   */
  em.rarity {
    display: inline-block;
    margin-left: 0.375rem;
    padding: 0 0.375rem;
    border-radius: 0.3125rem;
    background: var(--rarity-soft);
    color: var(--rarity);
    font-size: 0.75rem;
    font-style: normal;
    font-weight: 700;
    line-height: 1.375rem;
    vertical-align: 0.0625rem;
    white-space: nowrap;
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
     the next line. */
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

  /* A row with a change waiting for Apply. */
  .row.picked {
    background: var(--hover);
  }
</style>
