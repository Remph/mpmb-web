<!--
  One encounter, prepared: its name, its monsters and how many of each, the party (the players typed in by the game
  master, the same on every encounter of this device, and NPCs that fight with them or are escorted), the treasure
  and who drops it, notes, and "Start the fight", the page's one main action. Every change is kept at once; names
  and notes a moment after the last key (typed.svelte.ts).
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import { crValue, initiativeOf, signed, type Monster } from '../../dm/monster.ts';
  import {
    monsterCount,
    partyFrom,
    TREASURE_KINDS,
    withCount,
    type Encounter,
    type Fight,
    type Npc,
    type Treasure,
    type TreasureKind,
  } from '../../dm/encounter.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import { LAGER_LIMITS } from '../../lager/lager.ts';
  import { dmHref } from '../../dm/route.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import { savesTyped, typing } from '../../typed.svelte.ts';
  import InitiativeWindow from './InitiativeWindow.svelte';
  import MonsterPicker from './MonsterPicker.svelte';

  interface Props {
    encounter: Encounter;
    monsters: Monster[];
    find: (id: string) => Monster | undefined;
    d: DmTexts;
    locale: string;
  }

  let { encounter, monsters, find, d, locale }: Props = $props();

  let picking: 'monsters' | 'npc' | null = $state(null);
  let starting = $state(false);
  let deleting = $state(false);
  let changingParty = $state(false);
  // svelte-ignore state_referenced_locally
  let partyText = $state(dmSettings.current.party.join(', '));

  const rows = $derived(
    encounter.monsters.flatMap(({ monsterId, count }) => {
      const monster = find(monsterId);
      return monster ? [{ monster, count }] : [];
    }),
  );
  const total = $derived(monsterCount(encounter));
  /** "CR 9, 3 × CR 1/4": the challenge ratings, highest first, each counted once (no XP: milestones). */
  const ratings = $derived.by(() => {
    const counts = rows
      .filter((row) => row.monster.cr)
      .reduce(
        (all, row) => all.set(row.monster.cr, (all.get(row.monster.cr) ?? 0) + row.count),
        new Map<string, number>(),
      );
    return [...counts]
      .sort(([a], [b]) => crValue(b) - crValue(a))
      .map(([cr, count]) => `${count > 1 ? `${count} × ` : ''}${d.crShort} ${cr}`)
      .join(', ');
  });
  const summary = $derived(
    [total === 1 ? d.monsterOne : fill(d.monsterMany, { count: total }), ratings].filter(Boolean).join(' · '),
  );

  const save = (change: Partial<Encounter>) => encounters.save({ ...encounter, ...change });
  const setCount = (monsterId: string, count: number) => encounters.save(withCount(encounter, monsterId, count));
  const countOf = (id: string) => encounter.monsters.find((m) => m.monsterId === id)?.count ?? 0;

  function addNpc(monsterId: string) {
    const npc: Npc = { id: crypto.randomUUID(), monsterId, name: find(monsterId)?.name ?? '', role: 'fights' };
    save({ npcs: [...encounter.npcs, npc] });
    picking = null;
  }
  const setNpc = (id: string, change: Partial<Npc>) =>
    save({ npcs: encounter.npcs.map((npc) => (npc.id === id ? { ...npc, ...change } : npc)) });
  const removeNpc = (id: string) => save({ npcs: encounter.npcs.filter((npc) => npc.id !== id) });

  function addTreasure() {
    const first = encounter.monsters[0]?.monsterId ?? null;
    const row: Treasure = { id: crypto.randomUUID(), name: d.newTreasure, kind: 'magic', count: 1, from: first };
    save({ treasure: [...encounter.treasure, row] });
  }
  const setTreasure = (id: string, change: Partial<Treasure>) =>
    save({ treasure: encounter.treasure.map((t) => (t.id === id ? { ...t, ...change } : t)) });
  const removeTreasure = (id: string) => save({ treasure: encounter.treasure.filter((t) => t.id !== id) });
  /** A whole number of at least 1 from a field, at most what the Lager takes; what isn't one keeps the old count. */
  const countFrom = (text: string, old: number) => {
    const value = Number.parseInt(text, 10);
    return Number.isNaN(value) || value < 1 ? old : Math.min(value, LAGER_LIMITS.count);
  };
  /** Where a treasure comes from as the select shows it: a kind no longer in the encounter is found afterwards. */
  const fromOf = (row: Treasure) => (rows.some(({ monster }) => monster.id === row.from) ? (row.from ?? '') : '');

  function keepParty() {
    const party = partyFrom(partyText);
    dmSettings.set({ party });
    partyText = party.join(', ');
    changingParty = false;
  }

  async function remove() {
    // A tap on a button leaves the cursor in the box on an iPad: saved only once the page goes, what was typed there
    // would bring the encounter back.
    typing.flush();
    await encounters.remove(encounter.id);
    location.hash = dmHref({ place: 'encounters', id: null });
  }

  async function begin(fight: Fight) {
    starting = false;
    await encounters.setFight(fight);
    location.hash = dmHref({ place: 'fight' });
  }
</script>

<div class="editor">
  <section class="panel head">
    <label class="title">
      <span>{d.name}</span>
      <input
        autocomplete="off"
        spellcheck="false"
        {@attach savesTyped(
          () => encounter.name,
          (text) => save({ name: text.trim() || d.untitled }),
        )}
      />
    </label>
    <p class="summary">{summary}</p>
    <div class="go">
      {#if encounters.fight}
        <p class="warn">{fill(d.fightRunning, { name: encounters.fight.name })}</p>
      {/if}
      <button type="button" class="primary" disabled={!total} onclick={() => (starting = true)}>{d.startFight}</button>
      {#if !total}<p class="hint">{d.addFirst}</p>{/if}
    </div>
  </section>

  <section class="panel" aria-labelledby="enc-monsters">
    <div class="panel-head">
      <h2 id="enc-monsters">{d.monsters}</h2>
      <button type="button" class="add" onclick={() => (picking = 'monsters')}>{d.addMonsters}</button>
    </div>
    {#if rows.length}
      <ul class="rows">
        {#each rows as { monster, count } (monster.id)}
          <li>
            <div class="who">
              <a href={dmHref({ place: 'monsters', id: monster.id })}>{monster.name}</a>
              <span class="sub">
                {#if monster.cr}{d.crShort} {monster.cr} ·{' '}{/if}{monster.hp ?? '–'}
                {d.hpUnit} · {d.acShort}
                {monster.ac ?? '–'} · {d.initiative}
                {signed(initiativeOf(monster) ?? 0)}
              </span>
            </div>
            <div class="stepper">
              <button
                type="button"
                aria-label={fill(d.fewer, { name: monster.name })}
                onclick={() => setCount(monster.id, count - 1)}
              >
                −
              </button>
              <b aria-live="polite">{count}</b>
              <button
                type="button"
                aria-label={fill(d.more, { name: monster.name })}
                onclick={() => setCount(monster.id, count + 1)}
              >
                +
              </button>
            </div>
          </li>
        {/each}
      </ul>
      <p class="hint">{d.hpAverage}</p>
    {:else}
      <p class="hint">{d.noMonstersYet}</p>
    {/if}
  </section>

  <section class="panel" aria-labelledby="enc-party">
    <div class="panel-head">
      <h2 id="enc-party">{d.withParty}</h2>
      <button type="button" class="add" onclick={() => (picking = 'npc')}>{d.addNpc}</button>
    </div>
    <div class="panel-head sub-head">
      <h3>{d.players}</h3>
      {#if !changingParty}
        <button type="button" class="add" onclick={() => (changingParty = true)}>{d.change}</button>
      {/if}
    </div>
    {#if changingParty}
      <form
        class="party"
        onsubmit={(event) => {
          event.preventDefault();
          keepParty();
        }}
      >
        <label>
          <span>{d.partyField}</span>
          <input bind:value={partyText} autocomplete="off" spellcheck="false" />
        </label>
        <button type="submit">{d.done}</button>
      </form>
    {:else}
      <p class="party-names">{dmSettings.current.party.join(', ') || d.partyNone}</p>
    {/if}
    <p class="hint">{d.partyHint}</p>
    {#if encounter.npcs.length}
      <ul class="rows npcs">
        {#each encounter.npcs as npc (npc.id)}
          {@const monster = find(npc.monsterId)}
          <li>
            <div class="who">
              <input
                aria-label={d.npcName}
                autocomplete="off"
                spellcheck="false"
                {@attach savesTyped(
                  () => npc.name,
                  (text) => setNpc(npc.id, { name: text.trim() || monster?.name || '' }),
                )}
              />
              {#if monster}<span class="sub">
                  {monster.name} · {monster.hp ?? '–'}
                  {d.hpUnit} · {d.acShort}
                  {monster.ac ?? '–'}
                </span>{/if}
            </div>
            <select
              aria-label={fill(d.roleOf, { name: npc.name })}
              value={npc.role}
              onchange={(event) => setNpc(npc.id, { role: event.currentTarget.value as Npc['role'] })}
            >
              <option value="fights">{d.roleFights}</option>
              <option value="escorted">{d.roleEscorted}</option>
            </select>
            <button
              type="button"
              class="x"
              aria-label={fill(d.removeNamed, { name: npc.name })}
              onclick={() => removeNpc(npc.id)}
            >
              ×
            </button>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="hint">{d.npcNone}</p>
    {/if}
  </section>

  <section class="panel" aria-labelledby="enc-treasure">
    <div class="panel-head">
      <h2 id="enc-treasure">{d.treasure}</h2>
      <button type="button" class="add" onclick={addTreasure}>{d.addTreasure}</button>
    </div>
    {#if encounter.treasure.length}
      <ul class="rows treasure">
        {#each encounter.treasure as row (row.id)}
          <li>
            <label class="grow">
              <span>{d.treasureName}</span>
              <input
                maxlength={LAGER_LIMITS.itemName}
                autocomplete="off"
                {@attach savesTyped(
                  () => row.name,
                  (text) => setTreasure(row.id, { name: text.trim() || d.newTreasure }),
                )}
              />
            </label>
            <label>
              <span>{d.treasureKind}</span>
              <select
                value={row.kind}
                onchange={(event) => setTreasure(row.id, { kind: event.currentTarget.value as TreasureKind })}
              >
                {#each TREASURE_KINDS as kind (kind)}<option value={kind}>{d[`kind_${kind}`]}</option>{/each}
              </select>
            </label>
            <label class="count">
              <span>{d.treasureCount}</span>
              <input
                value={row.count}
                inputmode="numeric"
                onchange={(event) => setTreasure(row.id, { count: countFrom(event.currentTarget.value, row.count) })}
              />
            </label>
            <label class="grow">
              <span>{d.treasureFrom}</span>
              <select
                value={fromOf(row)}
                onchange={(event) => setTreasure(row.id, { from: event.currentTarget.value || null })}
              >
                {#each rows as { monster } (monster.id)}
                  <option value={monster.id}>{fill(d.dropsIt, { name: monster.name })}</option>
                {/each}
                <option value="">{d.foundAfter}</option>
              </select>
            </label>
            <button
              type="button"
              class="x"
              aria-label={fill(d.removeNamed, { name: row.name })}
              onclick={() => removeTreasure(row.id)}
            >
              ×
            </button>
          </li>
        {/each}
      </ul>
      <p class="hint">{d.treasureHint}</p>
    {:else}
      <p class="hint">{d.treasureNone}</p>
    {/if}
  </section>

  <section class="panel">
    <label class="notes">
      <span>{d.notes}</span>
      <textarea
        rows="4"
        {@attach savesTyped(
          () => encounter.notes,
          (text) => save({ notes: text }),
        )}></textarea>
    </label>
  </section>

  <div class="foot">
    {#if deleting}
      <p role="alert">{fill(d.deleteAsk, { name: encounter.name })}</p>
      <button type="button" class="danger" onclick={remove}>{d.delete}</button>
      <button type="button" onclick={() => (deleting = false)}>{d.keep}</button>
    {:else}
      <button type="button" class="quiet" onclick={() => (deleting = true)}>{d.deleteEncounter}</button>
    {/if}
  </div>
</div>

{#if picking === 'monsters'}
  <MonsterPicker
    title={d.addMonstersTitle}
    label={d.addMonster}
    {countOf}
    onadd={(id) => setCount(id, countOf(id) + 1)}
    {monsters}
    {d}
    {locale}
    onclose={() => (picking = null)}
  />
{:else if picking === 'npc'}
  <MonsterPicker
    title={d.addNpcTitle}
    label={d.pickNpc}
    countOf={() => 0}
    onadd={addNpc}
    {monsters}
    {d}
    {locale}
    onclose={() => (picking = null)}
  />
{/if}
{#if starting}
  <InitiativeWindow {encounter} {find} {d} onbegin={begin} onclose={() => (starting = false)} />
{/if}

<style>
  .editor {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 0.625rem;
    align-items: start;
  }

  .head,
  .foot {
    grid-column: 1 / -1;
  }

  @media (width < 1100px) {
    .editor {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .panel {
    min-width: 0;
  }

  .head {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: 'title go' 'summary go';
    gap: 0.25rem 1rem;
    align-items: center;
  }

  @media (width < 700px) {
    .head {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: 'title' 'summary' 'go';
    }
  }

  .title {
    grid-area: title;
    display: grid;
    gap: 0.125rem;
  }

  .title span,
  .notes span,
  .party span {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
  }

  .title input {
    font-size: 1.375rem;
    font-weight: 800;
  }

  .summary {
    grid-area: summary;
    margin: 0;
    color: var(--ink-muted);
  }

  .go {
    grid-area: go;
    display: grid;
    justify-items: end;
    gap: 0.25rem;
    max-width: 22rem;
  }

  .go p {
    margin: 0;
    text-align: right;
  }

  .warn {
    color: var(--danger);
    font-size: 0.875rem;
  }

  input,
  textarea {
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

  textarea {
    padding: 0.5rem 0.625rem;
    resize: vertical;
  }

  .panel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  h2 {
    margin: 0;
    font-size: 1rem;
    font-weight: 800;
  }

  .add {
    border-color: transparent;
    background: none;
    color: var(--accent);
    font-weight: 700;
  }

  .hint {
    margin: 0.5rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .rows {
    margin: 0.25rem 0 0;
    padding: 0;
    list-style: none;
  }

  .rows li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.375rem 0;
    border-top: 1px solid var(--line);
  }

  .who {
    display: grid;
    min-width: 0;
  }

  .who a {
    display: inline-flex;
    align-items: center;
    min-height: var(--tap);
    color: inherit;
    font-weight: 700;
    text-decoration: none;
    overflow-wrap: anywhere;
  }

  .who a:hover {
    text-decoration: underline;
  }

  .sub {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  /* − count +: one control that reads as a whole. */
  .stepper {
    display: flex;
    flex: none;
    align-items: center;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
  }

  .stepper button {
    border: 0;
    background: none;
    font-size: 1.25rem;
    font-weight: 700;
  }

  .stepper b {
    min-width: 2ch;
    text-align: center;
    font-size: 1.125rem;
    font-variant-numeric: tabular-nums;
  }

  .sub-head {
    margin-top: 0.25rem;
  }

  h3 {
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .npcs input {
    min-height: var(--tap);
    font-weight: 700;
  }

  .npcs select {
    flex: none;
    width: auto;
  }

  select {
    min-height: var(--tap);
    padding: 0 0.5rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
  }

  .x {
    flex: none;
    border-color: transparent;
    background: none;
    color: var(--ink-muted);
    font-size: 1.25rem;
  }

  /* A treasure row: what, kind, how many, where from, and its ×; it wraps on a narrow column. */
  .treasure li {
    flex-wrap: wrap;
    align-items: end;
    justify-content: flex-start;
    gap: 0.5rem;
  }

  .treasure label {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.125rem;
    min-width: 0;
    max-width: 100%;
  }

  /* A select is as wide as its longest option ("Goblin Warrior lässt es fallen") unless told otherwise: let it
     shrink with its label on a narrow column. */
  .treasure .grow :is(input, select) {
    width: 100%;
    min-width: 0;
  }

  .treasure label span {
    color: var(--ink-muted);
    font-size: 0.8125rem;
    font-weight: 600;
  }

  .treasure .grow {
    flex: 1 1 10rem;
  }

  .treasure .count input {
    width: 5rem;
  }

  .party {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 0.5rem;
    margin-top: 0.25rem;
  }

  .party label {
    display: grid;
    flex: 1;
    min-width: 12rem;
    gap: 0.125rem;
  }

  .party-names {
    margin: 0.25rem 0 0;
    overflow-wrap: anywhere;
  }

  .notes {
    display: grid;
    gap: 0.25rem;
  }

  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }

  .foot p {
    margin: 0;
    font-weight: 600;
  }
</style>
