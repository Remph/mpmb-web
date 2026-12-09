<!--
  The fight (layout A, picked by Nick and the group's game master on 2026-12-09; mock round 2): the round, the turn
  and "Next turn: <name>" with the order under it on the left; the stat block of whoever has the turn beside it. A tap
  on anyone in the order shows their block without moving the turn. On a player's turn the block is the next monster
  to act. "All" (top bar) shows one block per kind of monster side by side (Nick, 2026-12-09).
  Foundry stays the map: nothing here draws one. NPCs and the loot pile join in PR 1.4.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import {
    isDown,
    kindsIn,
    nextMonster,
    nextTurn,
    nextUp,
    previousTurn,
    roundsLeft,
    withCondition,
    withHarm,
    withoutCondition,
    type Combatant,
    type ConditionKey,
    type Fight,
  } from '../../dm/encounter.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import type { Monster } from '../../dm/monster.ts';
  import { dmHref } from '../../dm/route.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import Conditions from './Conditions.svelte';
  import HitPoints from './HitPoints.svelte';
  import StatBlock from './StatBlock.svelte';
  import Switch from './Switch.svelte';

  interface Props {
    find: (id: string) => Monster | undefined;
    d: DmTexts;
    locale: string;
  }

  let { find, d, locale }: Props = $props();

  /** Someone tapped in the order to look at; null follows the turn. */
  let looking: string | null = $state(null);

  const fight = $derived(encounters.fight);
  const current = $derived(fight?.order[fight.turn]);
  /** The block in the middle: the one looked at, or whoever has the turn, or on a player's turn the next monster. */
  const shown = $derived.by(() => {
    if (!fight || !current) return undefined;
    const looked = looking ? fight.order.find((c) => c.key === looking) : undefined;
    if (looked) return looked;
    return current.kind === 'player' ? (nextMonster(fight) ?? current) : current;
  });
  const eyebrow = $derived.by(() => {
    if (!current || !shown) return '';
    if (shown.key === current.key)
      return current.kind === 'player' ? fill(d.playersTurn, { name: current.name }) : d.itsTurn;
    if (looking) return d.lookingAt;
    return fill(d.upNext, { name: current.name });
  });
  /** In "All": the other kinds of monster, one block each, with how many of them still stand. */
  const others = $derived.by(() => {
    if (!fight) return [];
    return kindsIn(fight)
      .filter((id) => id !== shown?.monsterId)
      .flatMap((id) => {
        const monster = find(id);
        const standing = fight.order.filter((c) => c.monsterId === id && !isDown(c)).length;
        return monster ? [{ monster, standing }] : [];
      });
  });
  const upNext = $derived(fight ? nextUp(fight) : undefined);

  const change = (next: Fight) => encounters.setFight(next);
  function next() {
    if (!fight) return;
    looking = null;
    change(nextTurn(fight));
  }
  function back() {
    if (!fight) return;
    looking = null;
    change(previousTurn(fight));
  }
  const harm = (key: string, amount: number) => fight && change(withHarm(fight, key, amount));
  const addCondition = (key: string, condition: ConditionKey, rounds: number | null) =>
    fight && change(withCondition(fight, key, condition, rounds));
  const removeCondition = (key: string, condition: ConditionKey) =>
    fight && change(withoutCondition(fight, key, condition));

  const conditionText = (c: Combatant) =>
    c.conditions
      .map((x) => {
        const left = fight ? roundsLeft(x, fight.round) : null;
        const name = d[`cond_${x.key}`];
        if (left === null) return name;
        return `${name} · ${left === 1 ? d.roundOne : fill(d.roundMany, { count: left })}`;
      })
      .join(', ');
  const PERCENT = 100;
  const filled = (c: Combatant) => (c.hp !== null && c.maxHp ? Math.round((c.hp / c.maxHp) * PERCENT) : 0);
</script>

{#if !encounters.ready}
  <!-- A moment while the fight is read. -->
{:else if !fight || !current || !shown}
  <p class="panel empty">
    {d.noFight} <a href={dmHref({ place: 'encounters', id: fight?.encounterId ?? null })}>{d.encounters}</a>
  </p>
{:else}
  <div class="fight" class:all={dmSettings.current.blocks === 'all'}>
    <div class="side">
      <section class="panel turn" aria-label={d.round}>
        <div class="numbers">
          <p class="round"><span>{d.round}</span><b aria-live="polite">{fight.round}</b></p>
          <p class="turnof">
            <span>{d.turn}</span><b>{fill(d.turnOf, { turn: fight.turn + 1, count: fight.order.length })}</b>
          </p>
        </div>
        <div class="buttons">
          <button type="button" disabled={!fight.history.length} onclick={back}>{d.previousTurn}</button>
          <button type="button" class="primary" onclick={next}>{fill(d.nextTurn, { name: upNext?.name ?? '' })}</button>
        </div>
      </section>

      <section class="panel" aria-label={d.order}>
        <ol class="order">
          {#each fight.order as c, i (c.key)}
            {@const down = isDown(c)}
            <li>
              <button
                type="button"
                class="row"
                class:now={i === fight.turn}
                class:shown={c.key === shown.key && i !== fight.turn}
                class:down
                aria-current={i === fight.turn ? 'step' : undefined}
                aria-pressed={c.key === shown.key}
                onclick={() => (looking = i === fight.turn ? null : c.key)}
              >
                <b class="init">{c.initiative ?? '–'}</b>
                <span class="who">
                  <span class="name">{c.name}</span>
                  {#if down}
                    <small>{d.slain}</small>
                  {:else if c.kind === 'player'}
                    <small>{d.player}</small>
                  {/if}
                  {#if c.conditions.length}<small class="cond">{conditionText(c)}</small>{/if}
                </span>
                {#if c.hp !== null && c.maxHp !== null}
                  <span class="hp">
                    <span class="sr">{fill(d.hpOf, { hp: c.hp, max: c.maxHp })}</span>
                    <span aria-hidden="true"><b>{c.hp}</b>/{c.maxHp}</span>
                    <span class="bar" aria-hidden="true"><span style:width="{filled(c)}%"></span></span>
                  </span>
                {/if}
              </button>
            </li>
          {/each}
        </ol>
      </section>
    </div>

    <div class="blocks">
      <section class="panel main" class:turn-now={shown.key === current.key}>
        <div class="eyebrow">
          <p>{eyebrow}</p>
          {#if looking && shown.key !== current.key}
            <button type="button" class="link" onclick={() => (looking = null)}
              >{fill(d.backTo, { name: current.name })}</button
            >
          {/if}
        </div>
        {#if shown.kind === 'monster' && shown.monsterId && find(shown.monsterId)}
          {@const monster = find(shown.monsterId)!}
          <StatBlock
            monster={{ ...monster, name: shown.name }}
            {d}
            {locale}
            units={dmSettings.current.units}
            dice={dmSettings.current.dice}
          >
            {#snippet head()}
              <Switch label={d.diceSwitch} on={dmSettings.current.dice} onchange={(dice) => dmSettings.set({ dice })} />
            {/snippet}
            {#snippet hp()}
              <!-- Keyed: a damage or condition field left open must close when another creature shows, or the
                   number typed for one would land on the next. -->
              {#key shown.key}
                <HitPoints combatant={shown} {d} onharm={(amount) => harm(shown.key, amount)} />
                <div class="conds">
                  <Conditions
                    combatant={shown}
                    round={fight.round}
                    {d}
                    onadd={(x, rounds) => addCondition(shown.key, x, rounds)}
                    onremove={(x) => removeCondition(shown.key, x)}
                  />
                </div>
              {/key}
            {/snippet}
          </StatBlock>
        {:else}
          <h2 class="player">{shown.name}</h2>
          <p class="note">{d.playerNote}</p>
          {#key shown.key}
            <Conditions
              combatant={shown}
              round={fight.round}
              {d}
              onadd={(x, rounds) => addCondition(shown.key, x, rounds)}
              onremove={(x) => removeCondition(shown.key, x)}
            />
          {/key}
        {/if}
      </section>

      {#if dmSettings.current.blocks === 'all'}
        {#each others as { monster, standing } (monster.id)}
          <section class="panel">
            <StatBlock
              monster={{ ...monster, name: standing > 1 ? `${monster.name} × ${standing}` : monster.name }}
              {d}
              {locale}
              units={dmSettings.current.units}
              dice={dmSettings.current.dice}
            />
          </section>
        {/each}
      {/if}
    </div>
  </div>
{/if}

<style>
  .fight {
    display: grid;
    grid-template-columns: minmax(16rem, 22rem) minmax(0, 1fr);
    gap: 0.625rem;
    align-items: start;
  }

  /* Upright iPads: a narrower order, so the block keeps its two columns of boxes as long as it can. */
  @media (width < 1000px) {
    .fight {
      grid-template-columns: minmax(15rem, 17rem) minmax(0, 1fr);
    }
  }

  /* Phones: the order over the block. */
  @media (width < 760px) {
    .fight {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .side {
    display: grid;
    gap: 0.625rem;
  }

  /* On a laptop the order stays in the window while the block beside it is read. */
  @media (width >= 760px) {
    .side {
      position: sticky;
      top: 0.625rem;
    }
  }

  .panel {
    min-width: 0;
    margin: 0;
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
  }

  .empty a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: var(--accent);
  }

  .numbers {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .numbers p {
    display: grid;
    margin: 0;
  }

  .numbers span {
    color: var(--ink-muted);
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .round b {
    font-size: 2.75rem;
    font-weight: 800;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }

  .turnof {
    text-align: right;
  }

  .turnof b {
    font-size: 1.125rem;
    font-variant-numeric: tabular-nums;
  }

  .buttons {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.375rem;
    margin-top: 0.5rem;
  }

  .buttons .primary {
    min-height: 3.25rem;
    overflow-wrap: anywhere;
    font-size: 1.0625rem;
  }

  .order {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .order li + li {
    border-top: 1px solid var(--line);
  }

  .row {
    display: grid;
    grid-template-columns: 2.25rem minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    min-height: 3.25rem;
    padding: 0.25rem 0.5rem;
    border: 0;
    border-radius: 0.5rem;
    background: none;
    text-align: left;
  }

  /* Whoever has the turn: ringed in the accent. The one looked at: tinted only. */
  .row.now {
    background: var(--accent-soft);
    box-shadow: inset 0 0 0 2px var(--accent);
  }

  .row.shown {
    background: var(--hover);
  }

  .init {
    color: var(--stat-init);
    font-size: 1.25rem;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .who {
    display: grid;
    min-width: 0;
  }

  .name {
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .who small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .who .cond {
    color: var(--stat-dc);
    font-weight: 700;
  }

  .down .name {
    color: var(--ink-muted);
    text-decoration: line-through;
  }

  .down .init {
    color: var(--ink-muted);
  }

  .hp {
    display: grid;
    justify-items: end;
    gap: 0.125rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
  }

  .hp b {
    color: var(--hp);
    font-size: 1.0625rem;
  }

  .bar {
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

  .blocks {
    display: grid;
    gap: 0.625rem;
    align-items: start;
  }

  /* "All": the blocks side by side as far as the screen allows, the one with the turn first. */
  .all .blocks {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 28rem), 1fr));
  }

  .main.turn-now {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }

  .eyebrow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0 0.75rem;
  }

  .eyebrow p {
    margin: 0;
    color: var(--accent);
    font-size: 0.75rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .link {
    border-color: transparent;
    background: none;
    color: var(--accent);
    font-weight: 700;
  }

  /* The conditions under the hit points: what the creature is like right now, in one place. */
  .conds {
    margin-top: 0.5rem;
    color: var(--ink);
  }

  .player {
    margin: 0.25rem 0 0;
    font-size: 1.375rem;
    font-weight: 800;
  }

  .note {
    color: var(--ink-muted);
  }
  /* Read aloud, not shown: the numbers say "of" in words for a screen reader. */
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
