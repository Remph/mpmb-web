<!--
  One encounter, prepared: its name, its monsters and how many of each, the players (typed in by the game master,
  the same on every encounter of this device), notes, and "Start the fight", the page's one main action. Every change
  is kept at once; name and notes when the field is left.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import { crValue, initiativeOf, signed, type Monster } from '../../dm/monster.ts';
  import { monsterCount, partyFrom, withCount, type Encounter, type Fight } from '../../dm/encounter.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import { dmHref } from '../../dm/route.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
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

  // The fields' own copies, so typing isn't reset by a save that comes back.
  // svelte-ignore state_referenced_locally
  let name = $state(encounter.name);
  // svelte-ignore state_referenced_locally
  let notes = $state(encounter.notes);
  let picking = $state(false);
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

  function keepParty() {
    const party = partyFrom(partyText);
    dmSettings.set({ party });
    partyText = party.join(', ');
    changingParty = false;
  }

  async function remove() {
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
        bind:value={name}
        onchange={() => save({ name: name.trim() || d.untitled })}
        autocomplete="off"
        spellcheck="false"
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
      <button type="button" class="add" onclick={() => (picking = true)}>{d.addMonsters}</button>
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
                onclick={() => setCount(monster.id, count - 1)}>−</button
              >
              <b aria-live="polite">{count}</b>
              <button
                type="button"
                aria-label={fill(d.more, { name: monster.name })}
                onclick={() => setCount(monster.id, count + 1)}>+</button
              >
            </div>
          </li>
        {/each}
      </ul>
      <p class="hint">{d.hpAverage}</p>
    {:else}
      <p class="hint">{d.noMonstersYet}</p>
    {/if}
  </section>

  <section class="panel" aria-labelledby="enc-players">
    <div class="panel-head">
      <h2 id="enc-players">{d.players}</h2>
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
  </section>

  <section class="panel">
    <label class="notes">
      <span>{d.notes}</span>
      <textarea bind:value={notes} onchange={() => save({ notes })} rows="4"></textarea>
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

{#if picking}
  <MonsterPicker {encounter} {monsters} {d} {locale} onclose={() => (picking = false)} />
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
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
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
    min-height: 44px;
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
    min-height: 44px;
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
