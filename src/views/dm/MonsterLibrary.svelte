<!--
  The monster list (DM view mock round 1, "Monsters"): search and two filters on the left with the list, the picked
  monster's condensed stat block on the right. The list is the address: a row is a link, so a reload, Back and a
  bookmark open the same monster.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import { crValue, typeOf } from '../../dm/monster.ts';
  import type { Monster } from '../../dm/monster.ts';
  import { dmHref } from '../../dm/route.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import StatBlock from './StatBlock.svelte';
  import Switch from './Switch.svelte';

  interface Props {
    monsters: Monster[];
    picked: string | null;
    d: DmTexts;
    locale: string;
  }

  let { monsters, picked, d, locale }: Props = $props();

  let search = $state('');
  let challenge = $state('');
  let type = $state('');

  const challenges = $derived(
    [...new Set(monsters.map((m) => m.cr).filter(Boolean))].sort((a, b) => crValue(a) - crValue(b)),
  );
  const types = $derived(
    [...new Set(monsters.map((m) => typeOf(m.kind)).filter(Boolean))].sort((a, b) => a.localeCompare(b, locale)),
  );
  const needle = $derived(search.trim().toLowerCase());
  const shown = $derived(
    monsters.filter(
      (m) =>
        (!needle || `${m.name} ${m.kind}`.toLowerCase().includes(needle)) &&
        (!challenge || m.cr === challenge) &&
        (!type || typeOf(m.kind) === type),
    ),
  );
  const current = $derived(monsters.find((m) => m.id === picked) ?? null);
  const filtered = $derived(shown.length !== monsters.length);

  let blockPanel: HTMLElement | undefined = $state();

  /**
   * One column (below 700 px): the stat block sits under the long list, so a picked monster scrolls it into view.
   * Two columns show both already. Keyed on the id, a string, so a new list with the same monster doesn't scroll.
   */
  const pickedId = $derived(current?.id ?? null);
  $effect(() => {
    if (pickedId && blockPanel && matchMedia('(max-width: 699px)').matches) {
      blockPanel.scrollIntoView({ block: 'start' });
    }
  });
</script>

<div class="library">
  <section class="panel list-panel" aria-labelledby="monsters-title">
    <div class="list-head">
      <h2 id="monsters-title">{d.monsters}</h2>
      <span class="count" aria-live="polite"
        >{filtered ? fill(d.countShown, { count: shown.length, total: monsters.length }) : monsters.length}</span
      >
    </div>
    <label class="field">
      <span>{d.search}</span>
      <input type="search" bind:value={search} placeholder={d.searchHint} autocomplete="off" />
    </label>
    <div class="filters">
      <label class="field">
        <span>{d.challenge}</span>
        <select bind:value={challenge}>
          <option value="">{d.any}</option>
          {#each challenges as cr (cr)}<option value={cr}>{d.crShort} {cr}</option>{/each}
        </select>
      </label>
      <label class="field">
        <span>{d.type}</span>
        <select bind:value={type}>
          <option value="">{d.any}</option>
          {#each types as name (name)}<option value={name} lang="en">{name}</option>{/each}
        </select>
      </label>
    </div>
    {#if shown.length}
      <ul class="list">
        {#each shown as monster (monster.id)}
          <li>
            <a
              href={dmHref({ place: 'monsters', id: monster.id })}
              aria-current={monster.id === picked ? 'true' : undefined}
            >
              <span class="name" lang={monster.source === 'srd' ? 'en' : undefined}>{monster.name}</span>
              <span class="sub" lang={monster.source === 'srd' ? 'en' : undefined}>{monster.kind}</span>
              <span class="cr"><small>{d.crShort}</small> {monster.cr || '–'}</span>
            </a>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="empty">{d.noneFound}</p>
    {/if}
  </section>

  <!-- No aria-live here: a screen reader would read the whole block again on every pick and every switch. -->
  <section class="panel block-panel" bind:this={blockPanel}>
    {#if current}
      <StatBlock monster={current} {d} {locale} units={dmSettings.current.units} dice={dmSettings.current.dice}>
        {#snippet head()}
          <Switch label={d.diceSwitch} on={dmSettings.current.dice} onchange={(dice) => dmSettings.set({ dice })} />
        {/snippet}
      </StatBlock>
      {#if current.source === 'srd'}<p class="note">{d.srdNote}</p>{/if}
    {:else}
      <p class="empty">{d.pickOne}</p>
    {/if}
  </section>
</div>

<style>
  .library {
    display: grid;
    grid-template-columns: minmax(18rem, 24rem) minmax(0, 1fr);
    gap: 0.625rem;
    align-items: start;
  }

  .panel {
    min-width: 0;
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
  }

  /*
   * The list keeps its place while the stat block beside it is read: it stays in the window and scrolls inside
   * itself, which is the one scrolling box on this page.
   */
  .list-panel {
    position: sticky;
    top: 0.625rem;
    display: flex;
    flex-direction: column;
    max-height: calc(100dvh - 1.25rem);
  }

  .list-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.375rem;
  }

  h2 {
    margin: 0;
    font-size: 1rem;
    font-weight: 800;
  }

  .count {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .field {
    display: grid;
    gap: 0.25rem;
    min-width: 0;
  }

  .field > span {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
  }

  input,
  select {
    width: 100%;
    min-width: 0;
    min-height: 44px;
    padding: 0 0.625rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
  }

  .filters {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 0.5rem;
    margin: 0.5rem 0;
  }

  .list {
    flex: 1;
    min-height: 0;
    margin: 0;
    padding: 2px;
    overflow-y: auto;
    list-style: none;
  }

  .list li + li a {
    border-top-color: var(--line);
  }

  .list a {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: 'name cr' 'sub cr';
    align-items: center;
    column-gap: 0.5rem;
    min-height: 3.25rem;
    padding: 0.25rem 0.5rem;
    border-top: 1px solid transparent;
    color: inherit;
    text-decoration: none;
  }

  .list a:hover {
    background: var(--hover);
  }

  .list a[aria-current] {
    border-radius: 0.5rem;
    background: var(--accent-soft);
    box-shadow: inset 0 0 0 2px var(--accent);
  }

  .list li:has(a[aria-current]) + li a {
    border-top-color: transparent;
  }

  .name {
    grid-area: name;
    font-weight: 700;
    line-height: 1.25;
    overflow-wrap: anywhere;
  }

  .sub {
    grid-area: sub;
    color: var(--ink-muted);
    font-size: 0.875rem;
    line-height: 1.3;
  }

  .cr {
    grid-area: cr;
    font-weight: 800;
    white-space: nowrap;
  }

  .cr small {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 400;
  }

  .empty {
    margin: 0.5rem 0;
    color: var(--ink-muted);
  }

  .note {
    margin: 0.5rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  @media (max-width: 999px) {
    .library {
      grid-template-columns: 18rem minmax(0, 1fr);
    }
  }

  /* Phones: no layout of their own for the area in v1, but nothing breaks: the list, then the block. */
  @media (max-width: 699px) {
    .library {
      grid-template-columns: minmax(0, 1fr);
    }

    .list-panel {
      position: static;
      max-height: 60dvh;
    }
  }
</style>
