<!--
  Someone in the fight as a row to tap: the picture, the name with what they are and their conditions under it, and the
  hit points. For the order (FightOrder.svelte) and for the party's NPCs. The list around it is the size container `rows`.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import { isDown, roundsLeft, type Combatant } from '../../dm/encounter.ts';
  import type { Monster } from '../../dm/monster.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import CombatantPicture from './CombatantPicture.svelte';

  interface Props {
    c: Combatant;
    /** The fight's round, for how long a condition still lasts. */
    round: number;
    /** What they are, under the name; empty for none. */
    sub: string;
    /** Whoever has the turn. */
    now?: boolean;
    /** Their stat block is the one that shows. */
    shown: boolean;
    /** Nothing stands beside the row, so the ground of the one looked at is its own. In the order it is the whole line's. */
    alone?: boolean;
    find: (id: string) => Monster | undefined;
    onpress: (row: HTMLElement) => void;
    onmousedown?: (event: MouseEvent) => void;
    d: DmTexts;
  }

  let { c, round, sub, now = false, shown, alone = false, find, onpress, onmousedown, d }: Props = $props();

  const conditions = $derived(
    c.conditions
      .map((x) => {
        const left = roundsLeft(x, round);
        const name = d[`cond_${x.key}`];
        if (left === null) return name;
        return `${name} · ${left === 1 ? d.roundOne : fill(d.roundMany, { count: left })}`;
      })
      .join(', '),
  );

  const t_temp = '+{count} temp';
  const raised = $derived(c.normalMax !== undefined && c.maxHp !== null && c.maxHp > c.normalMax);
  const PERCENT = 100;
  const filled = $derived(c.hp !== null && c.maxHp ? Math.round((c.hp / c.maxHp) * PERCENT) : 0);
</script>

<button
  type="button"
  class={['row', { now, shown, alone, down: isDown(c) }]}
  aria-current={now ? 'step' : undefined}
  aria-pressed={shown}
  {onmousedown}
  onclick={(event) => onpress(event.currentTarget)}
>
  <CombatantPicture {c} {find} />
  <span class="who">
    <span class="name">{c.name}</span>
    {#if sub}<small>{sub}</small>{/if}
    {#if conditions}<small class="cond">{conditions}</small>{/if}
  </span>
  {#if c.hp !== null && c.maxHp !== null}
    <span class="hp">
      <span class="sr">{fill(d.hpOf, { hp: c.hp, max: c.maxHp })}</span>
      <span aria-hidden="true">
        {#if c.temp}<i class="temp">+{c.temp}</i>{' '}{/if}<b>{c.hp}</b>/<span class={{ up: raised }}>{c.maxHp}</span>
      </span>
      {#if c.temp}<span class="sr">{fill(t_temp, { count: c.temp })}</span>{/if}
      <span class="bar" aria-hidden="true"><span style:width="{filled}%"></span></span>
    </span>
  {/if}
</button>

<style>
  .row {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    min-height: 3.25rem;
    padding: 0.25rem 0.5rem;
    border: 0;
    border-radius: 0.5rem;
    background: none;
    color: var(--ink);
    /* Only names and numbers are bold, on the picked row too. */
    font-weight: 400;
    text-align: left;
  }

  /* The one looked at: a grey ground only, as in the order. */
  .alone.shown {
    background: color-mix(in srgb, var(--ink) 7%, transparent);
  }

  .who {
    display: grid;
    min-width: 0;
  }

  .name {
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .down .name {
    color: var(--ink-muted);
    text-decoration: line-through;
  }

  /* After the one above: someone slain has the turn's colour while it is theirs. */
  .now .name {
    color: var(--accent);
    font-weight: 800;
  }

  .who small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .who .cond {
    color: var(--stat-dc);
    font-weight: 700;
  }

  .hp {
    display: grid;
    justify-items: end;
    gap: 0.125rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
  }

  .hp > span:not(.bar, .sr) {
    white-space: nowrap;
  }

  .hp .temp {
    color: var(--temp);
    font-style: normal;
    font-weight: 700;
  }

  .hp .up {
    color: var(--temp);
    font-weight: 700;
  }

  .hp b {
    color: var(--hp);
    font-size: 1.0625rem;
  }

  .bar {
    flex: 0 1 auto;
    width: 4rem;
    height: 0.25rem;
    border-radius: 0.125rem;
    background: var(--hp-soft);
    overflow: hidden;
  }

  .bar span {
    display: block;
    height: 100%;
    background: var(--hp);
  }

  /* A narrow order (small laptops, iPads): the hit points go under the name, which needs the room more. */
  @container rows (width < 17rem) {
    .row {
      --pic: 2rem;

      grid-template-columns: auto minmax(0, 1fr);
      gap: 0 0.5rem;
    }

    .row > :global(:not(.who, .hp)) {
      grid-row: 1 / span 2;
    }

    .row .hp {
      display: flex;
      grid-column: -2;
      align-items: center;
      gap: 0.5rem;
    }
  }
</style>
