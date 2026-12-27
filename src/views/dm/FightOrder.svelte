<!--
  The fight's order: everyone in it, highest initiative first, with the number to change beside each, and the terrain's
  lines between them. What a tap or a typed number changes is up to the fight screen (FightScreen.svelte).
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { fill } from '../../i18n.ts';
  import { isDown, type Combatant, type Fight } from '../../dm/encounter.ts';
  import type { Monster } from '../../dm/monster.ts';
  import { linesAt, stillComes, type Terrain } from '../../dm/terrain.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import { appliesOnLeaving, typing } from '../../typed.svelte.ts';
  import FightRow from './FightRow.svelte';
  import { whenText } from './terrain-text.ts';

  interface Props {
    fight: Fight;
    /** Whose stat block shows, by key. */
    shown: string;
    find: (id: string) => Monster | undefined;
    onlook: (key: string) => void;
    /** A number typed for someone, once its box is left; says whether it was one. */
    onnumber: (key: string, text: string) => boolean;
    d: DmTexts;
  }

  let { fight, shown, find, onlook, onnumber, d }: Props = $props();

  let list: HTMLElement | undefined = $state();

  /** The terrain's lines before a row of the order (after the last for its length), without what is over for good. */
  const terrainAt = (index: number): Terrain[] =>
    linesAt(fight.terrain, fight.order, index).filter(
      (terrain) => stillComes(terrain, fight.round) || fight.reminders.includes(terrain.id),
    );

  function roleOf(c: Combatant): string {
    if (isDown(c)) return d.slain;
    if (c.kind === 'player') return d.player;
    return c.kind === 'npc' ? d.npcFights : '';
  }

  /** Whose number is being changed. */
  let numbering: string | null = $state(null);
  async function numberKey(event: KeyboardEvent & { currentTarget: HTMLInputElement }, key: string) {
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    event.preventDefault();
    if (event.key === 'Enter') typing.flush();
    else typing.dropLeaving(event.currentTarget);
    numbering = null;
    // The box is gone, and its row may stand elsewhere: the focus goes along.
    await tick();
    list?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"] .init`)?.focus();
  }
  function leaveNumber(key: string) {
    if (numbering === key) numbering = null;
  }
  /**
   * With a number being typed, a press on another row leaves the cursor where it is, as on an iPad. Leaving the box moves
   * its row, and under a mouse button still held down the rows would shift: the click went to nobody or to a neighbour.
   */
  function stayInBox(event: MouseEvent) {
    if (numbering !== null) event.preventDefault();
  }
  function changeNumber(key: string) {
    typing.flush();
    numbering = key;
  }
  /** Tapped in the order. The number being typed counts now, and its box closes. */
  async function look(key: string, row: HTMLElement) {
    onlook(key);
    if (numbering === null) return;
    typing.flush();
    numbering = null;
    await tick();
    row.focus({ preventScroll: true });
  }
</script>

{#snippet terrainLines(index: number)}
  {#each terrainAt(index) as terrain (terrain.id)}
    <li class={['terrain', { up: fight.reminders.includes(terrain.id) }]}>
      <b class="count">{terrain.at}</b>
      <span>
        <span class="sr">{d.terrain}: </span>{terrain.name}
        {#if terrain.when !== 'every'}<small>{whenText(terrain, d)}</small>{/if}
      </span>
    </li>
  {/each}
{/snippet}

<ol class="order" bind:this={list}>
  {#each fight.order as c, i (c.key)}
    {const now = $derived(i === fight.turn)}
    {@render terrainLines(i)}
    <li class={['place', { now, shown: c.key === shown && !now, down: isDown(c) }]} data-key={c.key}>
      {#if numbering === c.key}
        <!-- svelte-ignore a11y_autofocus -->
        <input
          class="init"
          inputmode="numeric"
          enterkeyhint="done"
          autocomplete="off"
          autofocus
          aria-label={fill(d.initiativeOf, { name: c.name })}
          onfocus={(event) => event.currentTarget.select()}
          onblur={() => leaveNumber(c.key)}
          onkeydown={(event) => numberKey(event, c.key)}
          {@attach appliesOnLeaving(
            () => String(c.initiative ?? ''),
            (text) => onnumber(c.key, text),
          )}
        />
      {:else}
        <button
          type="button"
          class="init"
          aria-label={fill(d.changeInitiative, { name: c.name, number: c.initiative ?? d.notTyped })}
          onmousedown={stayInBox}
          onclick={() => changeNumber(c.key)}
        >
          {c.initiative ?? '–'}
        </button>
      {/if}
      <FightRow
        {c}
        round={fight.round}
        sub={roleOf(c)}
        {now}
        shown={c.key === shown}
        {find}
        onpress={(row) => void look(c.key, row)}
        onmousedown={stayInBox}
        {d}
      />
    </li>
  {/each}
  {@render terrainLines(fight.order.length)}
</ol>

<style>
  .order {
    container: rows / inline-size;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .order li + li {
    border-top: 1px solid var(--line);
  }

  /* The number to change and the row to look at, side by side on one ground. */
  .place {
    display: grid;
    grid-template-columns: 2.75rem minmax(0, 1fr);
    border-radius: 0.5rem;
  }

  /* Whoever has the turn: the chosen one's ground and colour. The one looked at: a grey ground only. */
  .place.now {
    background: var(--accent-soft);
  }

  .place.shown {
    background: color-mix(in srgb, var(--ink) 7%, transparent);
  }

  .init {
    color: var(--stat-init);
    font-size: 1.25rem;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .down .init {
    color: var(--ink-muted);
  }

  button.init {
    padding: 0;
  }

  input.init {
    align-self: center;
    width: 100%;
    min-width: 0;
    min-height: var(--tap);
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    font-family: inherit;
    text-align: center;
  }

  /* Terrain between two turns: a thin line, never as strong as someone's turn. */
  .terrain {
    display: grid;
    grid-template-columns: 2.25rem minmax(0, 1fr);
    align-items: center;
    gap: 0.5rem;
    min-height: 2.25rem;
    padding: 0.125rem 0.5rem;
    background: var(--stat-pp-soft);
    color: var(--stat-pp);
    font-size: 0.875rem;
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .terrain.up {
    box-shadow: inset 0 0 0 2px var(--stat-pp);
  }

  .terrain .count {
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .terrain small {
    font-size: 0.8125rem;
    font-weight: 400;
  }

  /* Read aloud, not shown. */
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
