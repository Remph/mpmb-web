<!--
  Someone joins a fight that runs: a player who comes late, more monsters, an NPC. On the left who can come, on the
  right who does, with their initiative: monsters are rolled, or take their kind's number, players tell theirs. Nothing
  changes in the fight before "Into the fight".
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { fill } from '../../i18n.ts';
  import { withNames, type DmCampaign } from '../../dm/campaign.ts';
  import { partyFrom, type Fight } from '../../dm/encounter.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import { initiativeFor, type Newcomer } from '../../dm/joining.ts';
  import type { Monster } from '../../dm/monster.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import { syncParty } from '../../dm/sync-party.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import Modal from '../../popups/Modal.svelte';
  import Choice from './Choice.svelte';
  import TypeNames from './TypeNames.svelte';

  interface Props {
    fight: Fight;
    /** The fight's campaign, whose party can join; undefined once it was deleted. */
    campaign: DmCampaign | undefined;
    monsters: Monster[];
    d: DmTexts;
    locale: string;
    onadd: (newcomers: Newcomer[]) => void;
    onclose: () => void;
  }

  let { fight, campaign, monsters, d, locale, onadd, onclose }: Props = $props();

  let coming: Newcomer[] = $state.raw([]);
  let as: 'monster' | 'npc' = $state('monster');
  let query = $state('');
  let list: HTMLElement | undefined = $state();
  let pick: HTMLElement | undefined = $state();

  const isThere = (name: string) => fight.order.some((c) => c.kind === 'player' && c.name === name);
  /** The party's characters who are neither in the fight nor on their way. */
  const missing = $derived(
    (campaign ? syncParty.members(campaign) : []).filter(
      ({ name, out }) => !out && !isThere(name) && !coming.some((one) => one.kind === 'player' && one.name === name),
    ),
  );

  /** Enough rows to find one by scrolling; a longer list is narrowed by the search. */
  const SHOWN = 80;
  const inFight = (id: string) => fight.order.filter((c) => c.kind === 'monster' && c.monsterId === id).length;
  /** Those that are in the fight first: a reinforcement is mostly more of the same. */
  const found = $derived.by(() => {
    const words = query.toLocaleLowerCase(locale).trim();
    const hits = words
      ? monsters.filter((m) => `${m.name} ${m.kind}`.toLocaleLowerCase(locale).includes(words))
      : monsters;
    return [...hits.filter((m) => inFight(m.id)), ...hits.filter((m) => !inFight(m.id))].slice(0, SHOWN);
  });

  async function addPlayers(names: readonly string[]) {
    const fresh = names.filter((name) => !isThere(name) && !coming.some((c) => c.kind === 'player' && c.name === name));
    if (!fresh.length) return;
    const rows = fresh.map((name): Newcomer => ({ id: `p:${name}`, kind: 'player', name, initiative: null }));
    coming = [...coming, ...rows];
    await tick();
    list?.querySelector<HTMLInputElement>(`[data-row="${CSS.escape(rows[0]!.id)}"] .number`)?.focus();
  }

  function typedNames(typed: string) {
    if (campaign) void encounters.changeCampaign(campaign.id, (now) => withNames(now, typed));
    void addPlayers(partyFrom(typed));
  }

  async function addMonster(monster: Monster) {
    const each = dmSettings.current.rollEach;
    const same =
      as === 'monster' && !each ? coming.find((c) => c.kind === 'monster' && c.monster.id === monster.id) : undefined;
    if (same) return count(same.id, 1);
    const row = {
      id: crypto.randomUUID(),
      name: monster.name,
      monster,
      initiative: initiativeFor(fight, monster, each || as === 'npc'),
    };
    coming = [...coming, as === 'npc' ? { ...row, kind: 'npc' } : { ...row, kind: 'monster', count: 1 }];
    if (as !== 'npc') return;
    // An NPC mostly has a name of their own.
    await tick();
    const name = list?.querySelector<HTMLInputElement>(`[data-row="${CSS.escape(row.id)}"] .name`);
    name?.focus();
    name?.select();
  }

  const change = (id: string, change: Partial<Pick<Newcomer, 'name' | 'initiative'>>) =>
    (coming = coming.map((c) => (c.id === id ? { ...c, ...change } : c)));

  /** One more or one less of a kind; the last one takes its row along. */
  const count = (id: string, by: number) =>
    (coming = coming
      .map((c) => (c.id === id && c.kind === 'monster' ? { ...c, count: c.count + by } : c))
      .filter((c) => c.kind !== 'monster' || c.count > 0));

  /** A row may go with its last button: the focus moves to another row's, or back to who can come. */
  async function keepFocus() {
    await tick();
    if (document.activeElement?.closest('dialog button, dialog input')) return;
    (list?.querySelector<HTMLElement>('button') ?? pick?.querySelector<HTMLElement>('button'))?.focus();
  }
  function oneLess(id: string) {
    count(id, -1);
    void keepFocus();
  }
  function remove(id: string) {
    coming = coming.filter((c) => c.id !== id);
    void keepFocus();
  }

  /** Enter goes to the next number, as when a fight begins. */
  function numberKey(event: KeyboardEvent & { currentTarget: HTMLInputElement }) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const boxes = [...(list?.querySelectorAll<HTMLInputElement>('.number') ?? [])];
    const next = boxes[boxes.indexOf(event.currentTarget) + 1];
    next?.focus();
    next?.select();
  }

  let names: TypeNames | undefined = $state();
  function add() {
    // A name still in its field isn't lost with the window: it comes in first, and its number is asked for.
    if (names?.takeTyped()) return;
    // An NPC whose name was emptied goes by its monster's.
    onadd(coming.map((c) => (c.kind === 'npc' ? { ...c, name: c.name.trim() || c.monster.name } : c)));
  }

  function typed(id: string, text: string) {
    if (text.trim() === '-') return;
    const number = Number.parseInt(text, 10);
    change(id, { initiative: Number.isNaN(number) ? null : number });
  }

  const subOf = (c: Newcomer) => (c.kind === 'player' ? d.player : c.kind === 'npc' ? d.npcFights : c.monster.kind);
</script>

<Modal title={d.addToFightTitle} onescape={onclose} closeLabel={d.close} wide steady>
  <div class="columns">
    <div bind:this={pick}>
      <TypeNames bind:this={names} title={d.players} level="h3" {d} onadd={typedNames} />
      {#if missing.length}
        <ul>
          {#each missing as { name, player } (name)}
            <li>
              <span class="who">
                <b>{name}</b>{#if player}<small>{player}</small>{/if}
              </span>
              <button
                type="button"
                class="boxed plus-one"
                aria-label={fill(d.letIn, { name })}
                onclick={() => addPlayers([name])}
              >
                +
              </button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="hint">{d.allIn}</p>
      {/if}
      <h3 class="monsters">{d.monsters}</h3>
      <Choice
        label={d.comeAs}
        options={[
          { value: 'monster', label: d.asMonsters },
          { value: 'npc', label: d.asNpcs },
        ]}
        value={as}
        onpick={(value) => (as = value)}
      />
      <label class="search">
        <span>{d.search}</span>
        <input bind:value={query} placeholder={d.searchHint} autocomplete="off" spellcheck="false" />
      </label>
      <ul class="found">
        {#each found as monster (monster.id)}
          {const there = $derived(inFight(monster.id))}
          <li>
            <span class="who">
              <b>{monster.name}</b>
              <small>
                {monster.kind}{#if monster.cr}{' '}· {d.crShort}&nbsp;{monster.cr}{/if}
                {#if there}<em>· {fill(d.inFightNow, { count: there })}</em>{/if}
              </small>
            </span>
            <button
              type="button"
              class="boxed plus-one"
              aria-label={fill(d.letIn, { name: monster.name })}
              onclick={() => addMonster(monster)}
            >
              +
            </button>
          </li>
        {:else}
          <li class="hint">{d.noneFound}</li>
        {/each}
      </ul>
    </div>

    <section class="coming" aria-labelledby="coming-title">
      <div class="coming-head">
        <h3 id="coming-title">{d.comesIn}</h3>
        {#if coming.length}<span class="over">{d.initiative}</span>{/if}
      </div>
      {#if coming.length}
        <ul bind:this={list}>
          {#each coming as c (c.id)}
            <li data-row={c.id}>
              <span class="who">
                {#if c.kind === 'npc'}
                  <input
                    class="name"
                    aria-label={d.npcName}
                    value={c.name}
                    autocomplete="off"
                    oninput={(event) => change(c.id, { name: event.currentTarget.value })}
                  />
                {:else}
                  <b>{c.name}{c.kind === 'monster' && c.count > 1 ? ` × ${c.count}` : ''}</b>
                {/if}
                <small>{subOf(c)}</small>
              </span>
              <span class="steps">
                <input
                  class="number"
                  inputmode="numeric"
                  autocomplete="off"
                  aria-label={fill(d.initiativeOf, { name: c.name })}
                  value={c.initiative ?? ''}
                  oninput={(event) => typed(c.id, event.currentTarget.value)}
                  onkeydown={numberKey}
                />
                {#if c.kind === 'monster'}
                  <button
                    type="button"
                    class="boxed plus-one"
                    aria-label={fill(d.oneLess, { name: c.name })}
                    onclick={() => oneLess(c.id)}
                  >
                    −
                  </button>
                {:else}
                  <button
                    type="button"
                    class="boxed plus-one out"
                    aria-label={fill(d.removeNamed, { name: c.name })}
                    onclick={() => remove(c.id)}
                  >
                    ×
                  </button>
                {/if}
              </span>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="hint">{d.comesInNone}</p>
      {/if}
    </section>
  </div>
  {#snippet actions()}
    <button type="button" class="primary" disabled={!coming.length} onclick={add}>
      {d.comesInButton}
    </button>
  {/snippet}
</Modal>

<style>
  .columns {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 1.5rem;
    align-items: start;
  }

  /* Beside a long list, who comes in stays in sight. */
  .coming {
    position: sticky;
    top: 0;
  }

  .coming-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: var(--tap);
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  /* Over the numbers, which stand left of the last button. */
  .over {
    margin-right: 3.25rem;
  }

  h3 {
    margin: 0;
    color: var(--ink);
    font-size: 1rem;
    font-weight: 800;
  }

  .monsters {
    margin: 1rem 0 0.5rem;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    min-height: 3.25rem;
    padding: 0.25rem 0;
    border-top: 1px solid var(--line);
  }

  .who {
    display: grid;
    flex: 1;
    min-width: 0;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  em {
    color: var(--accent);
    font-style: normal;
    font-weight: 700;
  }

  .plus-one {
    flex: none;
    color: var(--accent);
    font-size: 1.25rem;
    font-weight: 700;
  }

  .out {
    border-color: transparent;
    background: none;
    color: var(--ink-muted);
  }

  .steps {
    display: flex;
    flex: none;
    align-items: center;
    gap: 0.5rem;
  }

  .search {
    position: sticky;
    /* Over the window's own padding too, or the list would show above it. */
    top: -0.25rem;
    z-index: 1;
    display: grid;
    gap: 0.25rem;
    padding: 0.5rem 0;
    background: var(--surface);
  }

  .search span {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
  }

  input {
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

  .name {
    margin-bottom: 0.25rem;
    font-weight: 700;
  }

  .number {
    width: 4rem;
    padding: 0;
    color: var(--stat-init);
    font-size: 1.25rem;
    font-weight: 800;
    text-align: center;
  }

  .hint {
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.9375rem;
  }

  /* Phones: who comes in under the list, which scrolls in itself so that both stay near. */
  @media (width < 700px) {
    .columns {
      grid-template-columns: minmax(0, 1fr);
    }

    .coming,
    .search {
      position: static;
    }

    .found {
      max-height: 17rem;
      overflow-y: auto;
      border-bottom: 1px solid var(--line);
    }
  }
</style>
