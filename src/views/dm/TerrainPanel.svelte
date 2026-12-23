<!--
  What the place does in an encounter: each effect with its initiative count, when it comes and what happens. In the
  fight it is a reminder between two turns (TerrainReminder.svelte), not a turn.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import { newTerrain, TERRAIN_LIMITS, TERRAIN_WHEN, type Terrain, type TerrainWhen } from '../../dm/terrain.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import { savesTyped, typing } from '../../typed.svelte.ts';

  interface Props {
    terrain: Terrain[];
    onchange: (terrain: Terrain[]) => void;
    d: DmTexts;
  }

  let { terrain, onchange, d }: Props = $props();

  const add = () => onchange([...terrain, newTerrain(crypto.randomUUID(), d.newTerrain)]);
  const set = (id: string, change: Partial<Terrain>) =>
    onchange(terrain.map((row) => (row.id === id ? { ...row, ...change } : row)));
  function remove(id: string) {
    // On an iPad the tap on × leaves the cursor in the box: saved only as the box goes, what was typed there would
    // bring the row back.
    typing.flush();
    onchange(terrain.filter((row) => row.id !== id));
  }

  /** The field's whole number, kept within what is allowed; what isn't one keeps the old. The field shows the result. */
  function numberFrom(field: HTMLInputElement, old: number, min: number, max: number): number {
    const typed = Number.parseInt(field.value.replace('−', '-'), 10);
    const value = Number.isNaN(typed) ? old : Math.min(max, Math.max(min, typed));
    field.value = String(value);
    return value;
  }
</script>

<section class="panel" aria-labelledby="enc-terrain">
  <div class="head">
    <h2 id="enc-terrain">{d.terrain}</h2>
    <button type="button" class="add" onclick={add}>{d.addTerrain}</button>
  </div>
  {#if terrain.length}
    <ul>
      {#each terrain as row (row.id)}
        <li>
          <label class="name">
            <span>{d.terrainName}</span>
            <input
              autocomplete="off"
              {@attach savesTyped(
                () => row.name,
                (text) => set(row.id, { name: text.trim() || d.newTerrain }),
              )}
            />
          </label>
          <button
            type="button"
            class="x"
            aria-label={fill(d.removeNamed, { name: row.name })}
            onclick={() => remove(row.id)}
          >
            ×
          </button>
          <div class="time">
            <label class="number">
              <span>{d.initiative}</span>
              <input
                value={row.at}
                inputmode="numeric"
                autocomplete="off"
                onchange={(event) =>
                  set(row.id, {
                    at: numberFrom(event.currentTarget, row.at, -TERRAIN_LIMITS.count, TERRAIN_LIMITS.count),
                  })}
              />
            </label>
            <label class="when">
              <span>{d.terrainWhen}</span>
              <select
                value={row.when}
                onchange={(event) => set(row.id, { when: event.currentTarget.value as TerrainWhen })}
              >
                {#each TERRAIN_WHEN as when (when)}<option value={when}>{d[`when_${when}`]}</option>{/each}
              </select>
            </label>
            {#if row.when !== 'every'}
              <label class="number">
                <span>{d.round}</span>
                <input
                  value={row.round}
                  inputmode="numeric"
                  autocomplete="off"
                  onchange={(event) =>
                    set(row.id, { round: numberFrom(event.currentTarget, row.round, 1, TERRAIN_LIMITS.round) })}
                />
              </label>
            {/if}
          </div>
          <label class="text">
            <span>{d.terrainText}</span>
            <textarea
              rows="3"
              {@attach savesTyped(
                () => row.text,
                (text) => set(row.id, { text }),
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

  .add {
    border-color: transparent;
    background: none;
    color: var(--accent);
    font-weight: 700;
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
