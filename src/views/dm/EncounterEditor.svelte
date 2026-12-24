<!--
  One encounter, prepared: its name, its monsters and how many of each, the party (who of the campaign's characters is
  in it, PlayerSwitches.svelte, and NPCs that fight with them or are escorted), the treasure
  and who drops it, the terrain (TerrainPanel.svelte), notes, and "Start the fight", the page's one main action. Every
  change is kept at once; names and notes a moment after the last key (typed.svelte.ts).
-->
<script lang="ts">
  import { fill, type Texts } from '../../i18n.ts';
  import ItemPicker from './ItemPicker.svelte';
  import ScriptsWindow from './ScriptsWindow.svelte';
  import { monsterIcon, treasureIcon, type IconKey } from '../../dm/icons.ts';
  import { monsterPictures } from '../../dm/monster-pictures.svelte.ts';
  import { crValue, initiativeOf, signed, type Monster } from '../../dm/monster.ts';
  import { playersIn, type DmCampaign } from '../../dm/campaign.ts';
  import {
    canStart,
    monsterCount,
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
  import { iconPicture, type Picture } from '../../dm/pictures.ts';
  import { dmHref } from '../../dm/route.ts';
  import { MAX_NOTES } from '../../dm/session.ts';
  import { syncParty } from '../../dm/sync-party.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import { appliesOnLeaving, savesTyped, typing } from '../../typed.svelte.ts';
  import InitiativeWindow from './InitiativeWindow.svelte';
  import MonsterPicker from './MonsterPicker.svelte';
  import PictureButton from './PictureButton.svelte';
  import PictureWindow from './PictureWindow.svelte';
  import PlayerSwitches from './PlayerSwitches.svelte';
  import TerrainPanel from './TerrainPanel.svelte';
  import { goOnFrom } from './go-on.ts';

  interface Props {
    encounter: Encounter;
    /** The campaign it belongs to. */
    campaign: DmCampaign | undefined;
    monsters: Monster[];
    find: (id: string) => Monster | undefined;
    d: DmTexts;
    t: Texts;
    locale: string;
  }

  let { encounter, campaign, monsters, find, d, t, locale }: Props = $props();

  let picking: 'monsters' | 'npc' | 'item' | 'scripts' | null = $state(null);
  let starting = $state(false);
  let deleting = $state(false);

  const rows = $derived(
    encounter.monsters.flatMap(({ monsterId, count }) => {
      const monster = find(monsterId);
      return monster ? [{ monster, count }] : [];
    }),
  );
  const total = $derived(monsterCount(encounter, find));
  const startable = $derived(canStart(encounter, find));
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
  // Before a row goes: a tap on its × leaves the cursor in its box on an iPad, and what was typed there, saved only as
  // the box goes, would bring the row back.
  function removeNpc(id: string) {
    typing.flush();
    save({ npcs: encounter.npcs.filter((npc) => npc.id !== id) });
  }

  function addTreasure(name = d.newTreasure) {
    const first = encounter.monsters[0]?.monsterId ?? null;
    const row: Treasure = { id: crypto.randomUUID(), name, kind: 'magic', count: 1, from: first };
    save({ treasure: [...encounter.treasure, row] });
  }
  const setTreasure = (id: string, change: Partial<Treasure>) =>
    save({ treasure: encounter.treasure.map((t) => (t.id === id ? { ...t, ...change } : t)) });
  function removeTreasure(id: string) {
    typing.flush();
    save({ treasure: encounter.treasure.filter((t) => t.id !== id) });
  }
  /** A whole number of at least 1, at most what the Lager takes; what isn't one keeps the old count. */
  function setTreasureCount(row: Treasure, typed: string): boolean {
    const value = Math.min(Number.parseInt(typed, 10), LAGER_LIMITS.count);
    if (Number.isNaN(value) || value < 1 || value === row.count) return false;
    setTreasure(row.id, { count: value });
    return true;
  }
  /** Where a treasure comes from as the select shows it: a kind no longer in the encounter is found afterwards. */
  const fromOf = (row: Treasure) => (rows.some(({ monster }) => monster.id === row.from) ? (row.from ?? '') : '');

  /** What the picture window is open for: by id, so its row can change underneath. */
  let picturing: { of: 'monster' | 'npc' | 'treasure'; id: string } | null = $state(null);
  /** An NPC without a picture of its own looks like its monster. */
  const npcPicture = (npc: Npc): Picture | null => npc.picture ?? monsterPictures.of(npc.monsterId);
  const iconOf = (monster: Monster | undefined): IconKey => monsterIcon(monster?.name ?? '', monster?.kind ?? '');
  /** The open picture window's subject as it is now, and how a choice is kept. */
  const subject = $derived.by(() => {
    if (!picturing) return null;
    const { of, id } = picturing;
    if (of === 'monster') {
      const monster = find(id);
      if (!monster) return null;
      const keep = (picture: Picture | null) => monsterPictures.set({ [id]: picture });
      const hint = fill(d.pictureEverywhere, { name: monster.name });
      return { name: monster.name, picture: monsterPictures.of(id), usual: iconOf(monster), hint, keep, item: false };
    }
    if (of === 'npc') {
      const npc = encounter.npcs.find((one) => one.id === id);
      if (!npc) return null;
      const usual = iconOf(find(npc.monsterId));
      const monsters = monsterPictures.of(npc.monsterId);
      // Its monster's picture is no picture of its own, and the usual icon is one where the monster has a picture.
      const keep = (picture: Picture | null) =>
        setNpc(id, { picture: picture === monsters ? undefined : (picture ?? iconPicture(usual)) });
      return { name: npc.name, picture: npcPicture(npc), usual, hint: '', keep, item: false };
    }
    const row = encounter.treasure.find((one) => one.id === id);
    if (!row) return null;
    const keep = (picture: Picture | null) => setTreasure(id, { picture: picture ?? undefined });
    const usual = treasureIcon(row.name, row.kind);
    return { name: row.name, picture: row.picture ?? null, usual, hint: '', keep, item: true };
  });
  function openPicture(of: 'monster' | 'npc' | 'treasure', id: string) {
    // A name just typed, its cursor still in the box on an iPad, names the window and picks the usual icon.
    typing.flush();
    picturing = { of, id };
  }

  async function remove() {
    // A tap on a button leaves the cursor in the box on an iPad: saved only once the page goes, what was typed there
    // would bring the encounter back.
    typing.flush();
    const goOn = goOnFrom();
    await encounters.remove(encounter.id);
    goOn(dmHref({ place: 'encounters', id: null }));
  }

  function start() {
    // On an iPad the tap leaves the cursor in the box, and the fight takes the encounter as it is saved.
    typing.flush();
    starting = true;
  }

  async function begin(fight: Fight) {
    starting = false;
    const goOn = goOnFrom();
    await encounters.setFight(fight);
    goOn(dmHref({ place: 'fight' }));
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
          true,
        )}
      />
    </label>
    <p class="summary">{summary}</p>
    <div class="go">
      {#if encounters.fight}
        <p class="warn">{fill(d.fightRunning, { name: encounters.fight.name })}</p>
      {/if}
      <button type="button" class="primary" disabled={!startable} onclick={start}>{d.startFight}</button>
      {#if !startable}<p class="hint">{d.addFirst}</p>{/if}
    </div>
  </section>

  <div class="column">
    <section class="panel" aria-labelledby="enc-monsters">
      <div class="panel-head">
        <h2 id="enc-monsters">{d.monsters}</h2>
        <button type="button" class="plus" onclick={() => (picking = 'monsters')}>{d.addMonsters}</button>
      </div>
      {#if rows.length}
        <ul class="rows">
          {#each rows as { monster, count } (monster.id)}
            <li>
              <PictureButton
                name={monster.name}
                picture={monsterPictures.of(monster.id)}
                icon={iconOf(monster)}
                onopen={() => openPicture('monster', monster.id)}
                {d}
              />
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
                  class="boxed"
                  aria-label={fill(d.fewer, { name: monster.name })}
                  onclick={() => setCount(monster.id, count - 1)}
                >
                  −
                </button>
                <b aria-live="polite">{count}</b>
                <button
                  type="button"
                  class="boxed"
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
        <button type="button" class="plus" onclick={() => (picking = 'npc')}>{d.addNpc}</button>
      </div>
      {#if campaign}<PlayerSwitches {encounter} {campaign} {d} />{/if}
      {#if encounter.npcs.length}
        <ul class="rows npcs">
          {#each encounter.npcs as npc (npc.id)}
            {@const monster = find(npc.monsterId)}
            <li>
              <PictureButton
                name={npc.name}
                picture={npcPicture(npc)}
                icon={iconOf(monster)}
                onopen={() => openPicture('npc', npc.id)}
                {d}
              />
              <div class="who">
                <input
                  aria-label={d.npcName}
                  autocomplete="off"
                  spellcheck="false"
                  {@attach savesTyped(
                    () => npc.name,
                    (text) => setNpc(npc.id, { name: text.trim() || monster?.name || '' }),
                    true,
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
                class="boxed x"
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
  </div>
  <div class="column">
    <section class="panel" aria-labelledby="enc-treasure">
      <div class="panel-head">
        <h2 id="enc-treasure">{d.treasure}</h2>
        <span class="adds">
          <button type="button" class="quiet" onclick={() => (picking = 'scripts')}>{d.scripts}</button>
          <button type="button" class="plus" onclick={() => (picking = 'item')}>{d.chooseItem}</button>
          <button type="button" class="plus" onclick={() => addTreasure()}>{d.addTreasure}</button>
        </span>
      </div>
      {#if encounter.treasure.length}
        <ul class="rows treasure">
          {#each encounter.treasure as row (row.id)}
            <li>
              <PictureButton
                name={row.name}
                picture={row.picture ?? null}
                icon={treasureIcon(row.name, row.kind)}
                onopen={() => openPicture('treasure', row.id)}
                {d}
              />
              <label class="grow">
                <span>{d.treasureName}</span>
                <input
                  maxlength={LAGER_LIMITS.itemName}
                  autocomplete="off"
                  {@attach savesTyped(
                    () => row.name,
                    (text) => setTreasure(row.id, { name: text.trim() || d.newTreasure }),
                    true,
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
                  inputmode="numeric"
                  {@attach appliesOnLeaving(
                    () => String(row.count),
                    (typed) => setTreasureCount(row, typed),
                  )}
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
                class="boxed x"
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

    <TerrainPanel terrain={encounter.terrain} onchange={(terrain) => save({ terrain })} {d} />

    <section class="panel">
      <label class="notes">
        <span>{d.notes}</span>
        <textarea
          rows="4"
          maxlength={MAX_NOTES}
          {@attach savesTyped(
            () => encounter.notes,
            (text) => save({ notes: text }),
            true,
          )}></textarea>
      </label>
    </section>
  </div>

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
{#if picking === 'item'}
  <ItemPicker
    onpick={(name) => {
      picking = null;
      addTreasure(name);
    }}
    onclose={() => (picking = null)}
    {d}
    {t}
  />
{:else if picking === 'scripts'}
  <ScriptsWindow onclose={() => (picking = null)} {d} {t} />
{/if}
{#if subject}
  <PictureWindow
    name={subject.name}
    picture={subject.picture}
    usual={subject.usual}
    item={subject.item}
    hint={subject.hint}
    onpick={subject.keep}
    onclose={() => (picturing = null)}
    {d}
    {locale}
  />
{/if}
{#if starting}
  <InitiativeWindow
    {encounter}
    party={campaign ? playersIn(encounter, syncParty.names(campaign)) : []}
    {find}
    {d}
    onbegin={begin}
    onclose={() => (starting = false)}
  />
{/if}

<style>
  .adds {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .editor {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 0.625rem;
    align-items: start;
  }

  /* Each column closes up on its own: a short box beside a long one leaves no hole under it. */
  .column {
    display: grid;
    gap: 0.625rem;
    min-width: 0;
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
  .notes span {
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
    flex: 1;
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

  .npcs input {
    min-height: var(--tap);
    font-weight: 700;
  }

  .npcs select {
    flex: none;
    width: auto;
  }

  /* In a narrow column the role and the × stand under the name: beside it they leave a few letters of room. */
  .npcs {
    container-type: inline-size;
  }

  @container (width < 27rem) {
    .npcs li {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: 0.375rem 0.75rem;
    }

    .npcs .who {
      grid-column: 2 / -1;
    }

    .npcs select {
      grid-column: 2;
    }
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
