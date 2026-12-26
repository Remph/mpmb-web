<!--
  The monster list: search and two filters on the left with the list, the picked monster's condensed stat block on the
  right. The list is the address: a row is a link, so a reload, Back and a bookmark open the same monster.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { below, BREAKPOINTS } from '../../breakpoints.ts';
  import { fill, type Texts } from '../../i18n.ts';
  import { blockAt } from '../../dm/phases.ts';
  import { monsterIcon } from '../../dm/icons.ts';
  import { monsterPictures } from '../../dm/monster-pictures.svelte.ts';
  import { ownMonsters } from '../../dm/own.svelte.ts';
  import { usesOf } from '../../dm/encounter.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import { crValue, typeOf } from '../../dm/monster.ts';
  import type { Monster } from '../../dm/monster.ts';
  import { dmHref } from '../../dm/route.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import CampaignFile from './CampaignFile.svelte';
  import { tabPage } from '../tab-page.ts';
  import PhaseTabs from './PhaseTabs.svelte';
  import PictureButton from './PictureButton.svelte';
  import PictureWindow from './PictureWindow.svelte';
  import StatBlock from './StatBlock.svelte';
  import Switch from './Switch.svelte';
  import UnitsChoice from './UnitsChoice.svelte';
  import { goOnFrom } from './go-on.ts';

  interface Props {
    monsters: Monster[];
    picked: string | null;
    d: DmTexts;
    t: Texts;
    locale: string;
  }

  let { monsters, picked, d, t, locale }: Props = $props();

  let search = $state('');
  let challenge = $state('');
  let type = $state('');
  /** Which monsters: all, the SRD's, or the game master's own. */
  let source: '' | 'srd' | 'own' = $state('');
  /** The phase looked at, of the monster it was picked for. */
  let looked = $state({ id: '', at: 0 });
  /** The own monster asked about before it is deleted. */
  let deleting: string | null = $state(null);
  /** The monster whose picture window is open. */
  let picturing: string | null = $state(null);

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
        (!source || m.source === source) &&
        (!challenge || m.cr === challenge) &&
        (!type || typeOf(m.kind) === type),
    ),
  );
  const named = $derived(monsters.find((m) => m.id === picked));
  const last = $derived(monsters.find((m) => m.id === dmSettings.current.openMonster));
  /**
   * The one in the address; without one (or with one that is gone) the last looked at, else the list's first. Until the
   * own monsters are read, one of them can't be found yet: nothing shows for that moment, rather than another monster.
   */
  const current = $derived.by(() => {
    if (named) return named;
    const unread = picked !== null || (dmSettings.current.openMonster !== null && !last);
    if (unread && !ownMonsters.ready) return null;
    return last ?? monsters[0] ?? null;
  });
  /** The address's monster by its id, a string: the list is made anew with every change to an own monster. */
  const namedId = $derived(named?.id ?? null);
  $effect(() => {
    if (namedId && untrack(() => dmSettings.current.openMonster) !== namedId) dmSettings.set({ openMonster: namedId });
  });
  const filtered = $derived(shown.length !== monsters.length);

  let blockPanel: HTMLElement | undefined = $state();

  const pickedId = $derived(current?.id ?? null);
  /**
   * One column (below 700 px): the stat block sits under the long list, so a picked monster scrolls it into view.
   * Two columns show both already. Only for the address's own: the one shown without a pick leaves the page at its
   * top. Keyed on the id, so a new list with the same monster doesn't scroll.
   */
  $effect(() => {
    if (namedId && blockPanel && matchMedia(below(BREAKPOINTS.phone)).matches) {
      blockPanel.scrollIntoView({ block: 'start' });
    }
  });

  // Back leaves the monster with its picture window open: it must not open by itself when the monster is looked at again.
  $effect(() => {
    if (picturing !== pickedId) picturing = null;
  });

  /** What deleting a monster takes with it: its block in the running fight, its place in encounters of any campaign. */
  function goesWith(id: string): string[] {
    const { fight, encounters: names } = usesOf(id, encounters.fight, encounters.list);
    const list = new Intl.ListFormat(locale, { type: 'conjunction' }).format(names);
    return [
      ...(fight ? [fill(d.deleteFromFight, { name: fight })] : []),
      ...(names.length ? [fill(d.deleteFromEncounters, { names: list })] : []),
    ];
  }

  async function remove(id: string): Promise<void> {
    deleting = null;
    const goOn = goOnFrom();
    if (!(await ownMonsters.remove(id))) return;
    void monsterPictures.set({ [id]: null });
    goOn(dmHref({ place: 'monsters', id: null }));
  }
</script>

<div class="library">
  <section class="panel list-panel" aria-labelledby="monsters-title">
    <a class="button primary new" href={dmHref({ place: 'new', from: null })}>{d.newButton}</a>
    <div class="list-head">
      <h2 id="monsters-title">{d.monsters}</h2>
      <span class="count" aria-live="polite">
        {filtered ? fill(d.countShown, { count: shown.length, total: monsters.length }) : monsters.length}
      </span>
    </div>
    <label class="field">
      <span>{d.search}</span>
      <input type="search" bind:value={search} placeholder={d.searchHint} autocomplete="off" />
    </label>
    <div class="filters">
      <label class="field full">
        <span>{d.filterLabel}</span>
        <select bind:value={source}>
          <option value="">{d.filterAll}</option>
          <option value="srd">{d.filterSrd}</option>
          <option value="own">{d.filterOwn} · {ownMonsters.list.length}</option>
        </select>
      </label>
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
              aria-current={monster.id === pickedId ? 'true' : undefined}
            >
              <span class="name" lang={monster.source === 'srd' ? 'en' : undefined}>{monster.name}</span>
              <span class="sub">
                <span lang={monster.source === 'srd' ? 'en' : undefined}>
                  {monster.kind}
                </span>{#if monster.source === 'own'}{monster.kind ? ' · ' : ''}<span class="yours">
                    {d.yours}
                  </span>{/if}
              </span>
              <span class="cr"><small>{d.crShort}</small> {monster.cr || '–'}</span>
            </a>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="empty">{source === 'own' && !ownMonsters.list.length ? d.ownNone : d.noneFound}</p>
    {/if}
    {#if ownMonsters.failed}<p class="note problem">{d.storageFailed}</p>{/if}
    <CampaignFile
      {d}
      {locale}
      hint={false}
      onloaded={(loaded) => {
        if (loaded.monsters.length) source = 'own';
      }}
      onfoundry={(brought, goOn) => {
        source = 'own';
        if (brought[0]) goOn(dmHref({ place: 'monsters', id: brought[0].id }));
      }}
    />
  </section>

  <!-- No aria-live here: a screen reader would read the whole block again on every pick and every switch. -->
  <section class="panel block-panel" bind:this={blockPanel}>
    {#if current}
      {const phases = $derived(current.phases ?? [])}
      {const at = $derived(looked.id === current.id && looked.at <= phases.length ? looked.at : 0)}
      {#if phases.length}
        {const id = $derived(current.id)}
        <div class="phases">
          <PhaseTabs
            count={phases.length + 1}
            names={['', ...phases.map((phase) => phase.name)]}
            {at}
            onpick={(next) => (looked = { id, at: next })}
            {d}
          />
        </div>
      {/if}
      <div {@attach tabPage(() => ({ tab: at, of: current.id }))}>
        <StatBlock
          monster={blockAt(current, at - 1)}
          {d}
          {t}
          {locale}
          units={dmSettings.current.units}
          dice={dmSettings.current.dice}
        >
          {#snippet face()}
            <PictureButton
              name={current.name}
              picture={monsterPictures.of(current.id)}
              icon={monsterIcon(current.name, current.kind)}
              onopen={() => (picturing = current.id)}
              {d}
            />
          {/snippet}
          {#snippet head()}
            <UnitsChoice {d} />
            <Switch label={d.diceSwitch} on={dmSettings.current.dice} onchange={(dice) => dmSettings.set({ dice })} />
          {/snippet}
        </StatBlock>
      </div>
      <div class="block-acts">
        <button type="button" onclick={() => (picturing = current.id)}>{d.changePicture}</button>
        {#if current.source === 'own'}
          <a class="button" href={dmHref({ place: 'edit', id: current.id })}>{d.change}</a>
          <button type="button" class="danger" onclick={() => (deleting = current.id)}>{d.delete}</button>
        {:else}
          <a class="button" href={dmHref({ place: 'new', from: current.id })}>{d.copyChange}</a>
        {/if}
      </div>
      {#if deleting === current.id}
        {const id = $derived(current.id)}
        <div class="confirm" role="alertdialog" aria-labelledby="delete-ask">
          <p id="delete-ask">{[fill(d.deleteAsk, { name: current.name }), ...goesWith(id)].join(' ')}</p>
          <div class="answers">
            <button type="button" class="danger" onclick={() => remove(id)}>{d.delete}</button>
            <button type="button" onclick={() => (deleting = null)}>{d.keep}</button>
          </div>
        </div>
      {/if}
      {#if picturing === current.id}
        {const id = $derived(current.id)}
        <PictureWindow
          name={current.name}
          picture={monsterPictures.of(id)}
          usual={monsterIcon(current.name, current.kind)}
          hint={fill(d.pictureEverywhere, { name: current.name })}
          onpick={(picture) => monsterPictures.set({ [id]: picture })}
          onclose={() => (picturing = null)}
          {d}
          {locale}
        />
      {/if}
      {#if current.source === 'srd'}<p class="note">{d.srdNote}</p>{/if}
    {/if}
  </section>
</div>

<style>
  .phases {
    margin-bottom: 0.625rem;
  }

  .library {
    display: grid;
    grid-template-columns: minmax(18rem, 24rem) minmax(0, 1fr);
    gap: 0.625rem;
    align-items: start;
  }

  .panel {
    min-width: 0;
  }

  /*
   * The list keeps its place while the stat block beside it is read: it stays in the window and scrolls inside
   * itself, which is the one scrolling box on this page.
   */
  .list-panel {
    position: sticky;
    top: calc(0.625rem + var(--turn-top));
    display: flex;
    flex-direction: column;
    max-height: calc(100dvh - 1.25rem - var(--turn-top));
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
    min-height: var(--tap);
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
    color: var(--accent);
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

  /* The list's one main action. */
  .new {
    display: flex;
    margin-bottom: 0.625rem;
  }

  .filters .full {
    grid-column: 1 / -1;
  }

  .yours {
    color: var(--accent);
    font-weight: 700;
  }

  .problem {
    color: var(--danger);
  }

  .block-acts,
  .confirm {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0.625rem;
  }

  .confirm {
    padding: 0.5rem 0.625rem;
    border: 1px solid var(--danger);
    border-radius: 0.5rem;
  }

  .confirm p {
    flex: 1 1 14rem;
    margin: 0;
    font-weight: 600;
  }

  /* One box, so that both answers go under the text together where there is no room beside it. */
  .answers {
    display: flex;
    gap: 0.5rem;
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

  /*
   * Phones: the list, then the block. The panel grows with the page; only the list itself keeps a height of its
   * own. Capping the whole panel left the list what the search, filters and "+ New monster" didn't take: one row
   * at 390x844, none at 320x640. The list keeps an inner scroll so the search and the stat block
   * stay one short swipe apart instead of 300 rows apart; a short filtered list shrinks to its rows.
   */
  @media (max-width: 699px) {
    .library {
      grid-template-columns: minmax(0, 1fr);
    }

    .list-panel {
      position: static;
      max-height: none;
    }

    .list {
      flex: none;
      max-height: 65dvh;
    }
  }
</style>
