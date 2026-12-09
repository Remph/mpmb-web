<!--
  Adding monsters to an encounter: search by name or kind, one tap adds one more. The window stays open, so three
  goblins and a worg are four taps; the count beside each says what the encounter holds.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import { withCount, type Encounter } from '../../dm/encounter.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import type { Monster } from '../../dm/monster.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import Modal from '../../popups/Modal.svelte';

  interface Props {
    encounter: Encounter;
    monsters: Monster[];
    d: DmTexts;
    locale: string;
    onclose: () => void;
  }

  let { encounter, monsters, d, locale, onclose }: Props = $props();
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
  // The encounter as it is now: it changes with every tap, the prop given at the start doesn't.
  const current = $derived(encounters.list.find((e) => e.id === encounter.id) ?? encounter);
  const countOf = (id: string) => current.monsters.find((m) => m.monsterId === id)?.count ?? 0;
  const add = (id: string) => encounters.save(withCount(current, id, countOf(id) + 1));
</script>

<Modal title={d.addMonstersTitle} onescape={onclose} closeLabel={d.close} wide>
  <label class="search">
    <span>{d.search}</span>
    <!-- svelte-ignore a11y_autofocus -->
    <input bind:value={query} placeholder={d.searchHint} autocomplete="off" spellcheck="false" autofocus />
  </label>
  <ul class="rows">
    {#each found as monster (monster.id)}
      {@const count = countOf(monster.id)}
      <li>
        <div class="who">
          <b>{monster.name}</b>
          <span>
            {monster.kind}{#if monster.cr}{' '}· {d.crShort} {monster.cr}{/if}
            {#if count}<em>· {fill(d.added, { count })}</em>{/if}
          </span>
        </div>
        <button type="button" aria-label={fill(d.addMonster, { name: monster.name })} onclick={() => add(monster.id)}
          >+</button
        >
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
  .search {
    display: grid;
    gap: 0.25rem;
  }

  .search span {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
  }

  input {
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

  .rows {
    margin: 0.5rem 0 0;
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
