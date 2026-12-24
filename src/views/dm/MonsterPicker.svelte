<!--
  Adding monsters to an encounter: search by name or kind, one tap adds one more. The window stays open, so three
  goblins and a worg are four taps; the count beside each says what the encounter holds. The same window picks an
  NPC's stat block.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import type { Monster } from '../../dm/monster.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import Modal from '../../popups/Modal.svelte';

  interface Props {
    title: string;
    /** The + button's name: "Add {name}", "Take {name} as an NPC". */
    label: string;
    /** How many of a monster the encounter holds now (0 shows nothing). */
    countOf: (id: string) => number;
    onadd: (id: string) => void;
    monsters: Monster[];
    d: DmTexts;
    locale: string;
    onclose: () => void;
  }

  let { title, label, countOf, onadd, monsters, d, locale, onclose }: Props = $props();
  let query = $state('');

  /** Enough rows to find one by scrolling; a longer list is narrowed by the search. */
  const SHOWN = 80;
  const found = $derived.by(() => {
    const words = query.toLocaleLowerCase(locale).trim();
    const hits = words
      ? monsters.filter((m) => `${m.name} ${m.kind}`.toLocaleLowerCase(locale).includes(words))
      : monsters;
    return hits.slice(0, SHOWN);
  });
</script>

<Modal {title} onescape={onclose} closeLabel={d.close} wide steady>
  <label class="search">
    <span>{d.search}</span>
    <!-- svelte-ignore a11y_autofocus -->
    <input bind:value={query} placeholder={d.searchHint} autocomplete="off" spellcheck="false" autofocus />
  </label>
  <ul class="rows">
    {#each found as monster (monster.id)}
      {const count = $derived(countOf(monster.id))}
      <li>
        <div class="who">
          <b>{monster.name}</b>
          <span>
            {monster.kind}{#if monster.cr}{' '}· {d.crShort} {monster.cr}{/if}
            {#if count}<em>· {fill(d.added, { count })}</em>{/if}
          </span>
        </div>
        <button
          type="button"
          class="boxed"
          aria-label={fill(label, { name: monster.name })}
          onclick={() => onadd(monster.id)}
        >
          +
        </button>
      </li>
    {:else}
      <li class="none">{d.noneFound}</li>
    {/each}
  </ul>
  {#snippet actions()}
    <button type="button" class="primary" onclick={onclose}>{d.done}</button>
  {/snippet}
</Modal>

<style>
  /* It stays while the list scrolls under it: the next name can be typed at once. */
  .search {
    position: sticky;
    top: 0;
    z-index: 1;
    display: grid;
    gap: 0.25rem;
    padding-bottom: 0.5rem;
    background: var(--surface);
  }

  .search span {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
  }

  input {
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

  .rows {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .rows li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.25rem 0;
    border-top: 1px solid var(--line);
  }

  .who {
    display: grid;
    min-width: 0;
  }

  .who b {
    overflow-wrap: anywhere;
  }

  .who span {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .who em {
    color: var(--accent);
    font-style: normal;
    font-weight: 700;
  }

  .rows button {
    flex: none;
    font-size: 1.25rem;
    font-weight: 700;
    color: var(--accent);
  }

  .none {
    color: var(--ink-muted);
  }
</style>
