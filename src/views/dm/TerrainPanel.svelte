<!--
  What the place does in an encounter: each effect with its initiative count, when it comes and what happens. In the
  fight it is a reminder between two turns (TerrainReminder.svelte), not a turn.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import { MAX_NOTES } from '../../dm/session.ts';
  import { newTerrain, TERRAIN_LIMITS, TERRAIN_WHEN, type Terrain, type TerrainWhen } from '../../dm/terrain.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import { appliesOnLeaving, savesTyped, typing } from '../../typed.svelte.ts';
  import { afterRow, pickText } from './row-focus.ts';

  interface Props {
    terrain: Terrain[];
    onchange: (terrain: Terrain[]) => void;
    d: DmTexts;
  }

  let { terrain, onchange, d }: Props = $props();

  let list: HTMLElement | undefined = $state();
  let addButton: HTMLButtonElement | undefined = $state();

  function add() {
    onchange([...terrain, newTerrain(crypto.randomUUID(), d.newTerrain)]);
    void pickText(() => list?.querySelector('li:last-child input'));
  }
  const set = (id: string, change: Partial<Terrain>) =>
    onchange(terrain.map((row) => (row.id === id ? { ...row, ...change } : row)));
  function remove(id: string) {
    // On an iPad the tap on × leaves the cursor in the box: saved only as the box goes, what was typed there would
    // bring the row back.
    typing.flush();
    const at = terrain.findIndex((row) => row.id === id);
    onchange(terrain.filter((row) => row.id !== id));
    void afterRow(list, at, () => addButton);
  }

  /** A typed whole number, kept within what is allowed; what isn't one changes nothing. */
  function setNumber(row: Terrain, key: 'at' | 'round', text: string): boolean {
    const typed = Number.parseInt(text.replace('−', '-'), 10);
    const [min, max] = key === 'at' ? [-TERRAIN_LIMITS.count, TERRAIN_LIMITS.count] : [1, TERRAIN_LIMITS.round];
    const value = Number.isNaN(typed) ? row[key] : Math.min(max, Math.max(min, typed));
    if (value === row[key]) return false;
    set(row.id, { [key]: value });
    return true;
  }

  function setWhen(id: string, when: TerrainWhen) {
    // "Every round" takes the round's box away: a number typed there, saved only then, would put the old choice back.
    typing.flush();
    set(id, { when });
  }
</script>

<section class="panel" aria-labelledby="enc-terrain">
  <div class="head">
    <h2 id="enc-terrain">{d.terrain}</h2>
    <button type="button" class="plus" bind:this={addButton} onclick={add}>{d.addTerrain}</button>
  </div>
  {#if terrain.length}
    <ul bind:this={list}>
      {#each terrain as row (row.id)}
        <li>
          <label class="name">
            <span>{d.terrainName}</span>
            <input
              autocomplete="off"
              {@attach savesTyped(
                () => row.name,
                (text) => set(row.id, { name: text.trim() || d.newTerrain }),
                true,
              )}
            />
          </label>
          <button
            type="button"
            class="boxed x"
            aria-label={fill(d.removeNamed, { name: row.name })}
            onclick={() => remove(row.id)}
          >
            ×
          </button>
          <div class="time">
            <label class="number">
              <span>{d.initiative}</span>
              <input
                inputmode="numeric"
                autocomplete="off"
                {@attach appliesOnLeaving(
                  () => String(row.at),
                  (typed) => setNumber(row, 'at', typed),
                )}
              />
            </label>
            <label class="when">
              <span>{d.terrainWhen}</span>
              <select value={row.when} onchange={(event) => setWhen(row.id, event.currentTarget.value as TerrainWhen)}>
                {#each TERRAIN_WHEN as when (when)}<option value={when}>{d[`when_${when}`]}</option>{/each}
              </select>
            </label>
            {#if row.when !== 'every'}
              <label class="number">
                <span>{d.round}</span>
                <input
                  inputmode="numeric"
                  autocomplete="off"
                  {@attach appliesOnLeaving(
                    () => String(row.round),
                    (typed) => setNumber(row, 'round', typed),
                  )}
                />
              </label>
            {/if}
          </div>
          <label class="text">
            <span>{d.terrainText}</span>
            <textarea
              rows="3"
              maxlength={MAX_NOTES}
              {@attach savesTyped(
                () => row.text,
                (text) => set(row.id, { text }),
                true,
              )}></textarea>
          </label>
        </li>
      {/each}
    </ul>
    <p class="hint">{d.terrainHint}</p>
  {:else}
    <p class="hint">{d.terrainNone}</p>
  {/if}
</section>

<style>
  .panel {
    min-width: 0;
  }

  .head {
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

  ul {
    margin: 0.25rem 0 0;
    padding: 0;
    list-style: none;
  }

  /* What and its ×, then when it comes, then what happens. */
  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: end;
    gap: 0.5rem;
    padding: 0.5rem 0;
    border-top: 1px solid var(--line);
  }

  .time,
  .text {
    grid-column: 1 / -1;
  }

  .time {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 0.5rem;
  }

  label {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.125rem;
    min-width: 0;
  }

  label span {
    color: var(--ink-muted);
    font-size: 0.8125rem;
    font-weight: 600;
  }

  .number {
    width: 5rem;
  }

  .when {
    flex: 0 1 14rem;
  }

  input,
  select,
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

  .name input {
    font-weight: 700;
  }

  textarea {
    padding: 0.5rem 0.625rem;
    resize: vertical;
  }

  .x {
    border-color: transparent;
    background: none;
    color: var(--ink-muted);
    font-size: 1.25rem;
  }

  .hint {
    margin: 0.5rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }
</style>
