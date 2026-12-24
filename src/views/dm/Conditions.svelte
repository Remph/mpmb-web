<!--
  The conditions on one creature in a fight, with their timers ("Frightened · 2 rounds left"), each taken off with its
  ×, and "+ Condition", which opens a condition and a number of rounds in place. A player can carry them too: the game
  master tracks them here, nothing goes to the player's sheet.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import { CONDITIONS, roundsLeft, type Combatant, type ConditionKey } from '../../dm/encounter.ts';
  import type { DmTexts } from '../../dm/texts.ts';

  interface Props {
    combatant: Combatant;
    round: number;
    d: DmTexts;
    onadd: (condition: ConditionKey, rounds: number | null) => void;
    onremove: (condition: ConditionKey) => void;
  }

  let { combatant, round, d, onadd, onremove }: Props = $props();
  let adding = $state(false);
  let picked: ConditionKey = $state('frightened');
  let rounds = $state('');

  const nameOf = (key: ConditionKey) => d[`cond_${key}`];
  const timer = (left: number | null) => {
    if (left === null) return '';
    return left === 1 ? d.roundOne : fill(d.roundMany, { count: left });
  };

  function add(event: SubmitEvent) {
    event.preventDefault();
    const value = Number.parseInt(rounds, 10);
    onadd(picked, Number.isNaN(value) || value < 1 ? null : value);
    close();
  }

  /** The rounds start empty the next time, also after Cancel: they belonged to the condition given up. */
  function close() {
    adding = false;
    rounds = '';
  }
</script>

<div class="conditions">
  {#each combatant.conditions as condition (condition.key)}
    {const left = $derived(timer(roundsLeft(condition, round)))}
    <span class="chip">
      <b>{nameOf(condition.key)}</b>{#if left}{' '}· {left}{/if}
      <button
        type="button"
        class="boxed x"
        aria-label={fill(d.takeOff, { name: nameOf(condition.key) })}
        onclick={() => onremove(condition.key)}
      >
        ×
      </button>
    </span>
  {/each}
  {#if adding}
    <form class="add" onsubmit={add}>
      <label>
        <span>{d.conditionField}</span>
        <select bind:value={picked}>
          {#each CONDITIONS as key (key)}
            <option value={key}>{nameOf(key)}</option>
          {/each}
        </select>
      </label>
      <label class="rounds">
        <span>{d.roundsField}</span>
        <input bind:value={rounds} inputmode="numeric" />
      </label>
      <button type="submit" class="primary">{d.putOn}</button>
      <button type="button" onclick={close}>{d.cancel}</button>
    </form>
  {:else}
    <button type="button" class="plus flush" onclick={() => (adding = true)}>{d.condition}</button>
  {/if}
</div>

<style>
  .conditions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.375rem;
  }

  /* The conditions' own colour, as in the order and the play view (the spell DC magenta of the sheet). */
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding-left: 0.625rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    color: var(--stat-dc);
    font-size: 0.9375rem;
  }

  .chip b {
    font-weight: 800;
  }

  .x {
    border: 0;
    background: none;
    color: var(--ink-muted);
    font-size: 1.25rem;
  }

  .add {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 0.5rem;
    width: 100%;
    padding: 0.5rem;
    border: 1px solid var(--line);
    border-radius: 0.625rem;
  }

  .add label {
    display: grid;
    gap: 0.125rem;
    min-width: 0;
  }

  .add span {
    color: var(--ink-muted);
    font-size: 0.8125rem;
    font-weight: 600;
  }

  .rounds {
    flex: 1;
    min-width: 12rem;
  }

  select,
  input {
    min-height: var(--tap);
    padding: 0 0.625rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
  }

  input {
    width: 6rem;
  }
</style>
