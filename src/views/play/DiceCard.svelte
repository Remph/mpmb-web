<!--
  The roll card: a tap on a to-hit, save, skill or initiative rolls at once and this card shows it at the bottom of the
  play view, above a phone's tab bar, so the sheet stays in view. An attack's damage is its main button (doubled dice
  after a natural 20), above it the switches for its extra damage; "again with advantage or disadvantage" rolls the same thing once more that way; Mark opens the
  advantage pop-up. Not a window: the page stays usable, and the next tap replaces the roll. The play view reads each
  roll out (its live region stays while the card comes and goes).
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import { signed } from '../../signed.ts';
  import type { Texts } from '../../i18n.ts';
  import { LINE_ICONS } from '../../line-icons.ts';
  import { formulaText, natural } from '../../dice/dice.ts';
  import type { RollMode } from '../../dice/dice.ts';
  import {
    TOP_SLOT,
    damageByType,
    damageText,
    dice,
    isCritical,
    leastDie,
    titleOf,
    totalOf,
  } from '../../play/dice.svelte.ts';
  import ExtraDamage from './ExtraDamage.svelte';
  import Stepper from './Stepper.svelte';
  import Tumble from './Tumble.svelte';
  import type { HealShown, Shown } from '../../play/dice.svelte.ts';

  interface Props {
    shown: Shown;
    /** A phone's tab bar is under the card (the character's play view; companion pages have none yet). */
    onTabBar?: boolean;
    /** The card's height in px, for the page to keep that much room under its last rows. */
    height?: number;
    t: Texts;
  }

  let { shown, onTabBar = true, height = $bindable(0), t }: Props = $props();

  const MODE_WORD: Record<RollMode, 'advantage' | 'disadvantage' | 'doubleAdvantage' | 'doubleDisadvantage' | ''> = {
    normal: '',
    advantage: 'advantage',
    disadvantage: 'disadvantage',
    doubleAdvantage: 'doubleAdvantage',
    doubleDisadvantage: 'doubleDisadvantage',
  };

  const title = $derived(titleOf(shown, t));
  const total = $derived(totalOf(shown));
  /** The attack on the card, whose extra damage can be switched. */
  const attack = $derived.by(() => {
    if (shown.kind === 'damage') return shown.ask;
    return shown.kind === 'd20' ? shown.ask.damage : undefined;
  });
  /** The rolls of the extra damage that counts, after the weapon's own. */
  const extraRolls = $derived(
    shown.kind === 'damage' ? dice.extrasOn(shown.ask).flatMap((extra) => shown.extra[extra.key] ?? []) : [],
  );
  const least = $derived(shown.kind === 'damage' ? leastDie(shown) : 1);
  /** "10 Slashing + 9 Fire", only when there are two types: a creature may resist one of them. */
  const types = $derived.by(() => {
    const sums = shown.kind === 'damage' ? damageByType(shown) : [];
    return sums.length > 1 ? sums.map(({ type, sum }) => `${sum} ${type}`.trim()).join(' + ') : '';
  });
  /** "+ 8", "− 1": the sign of src/signed.ts, spaced like the formula's other parts ("d20 + 8"). */
  const spaced = (n: number): string => signed(n).replace(/^[+−]/, '$& ');
  const bonus = $derived.by(() => {
    if (shown.kind === 'd20') return shown.ask.bonus;
    const extra = extraRolls.reduce((sum, roll) => sum + roll.formula.bonus, 0);
    return (shown.roll ? shown.roll.formula.bonus : 0) + extra;
  });
  /** "d20 + 8 · with advantage" under the dice. */
  const line = $derived.by(() => {
    if (shown.kind === 'damage') {
      const formula = damageText(shown.ask, shown.crit, shown.slot, shown.twoHands);
      if (shown.slot !== null) return fill(t.diceSlotLine, { formula, level: shown.slot });
      return least > 1 ? `${formula} · ${fill(t.diceLowDice, { count: least })}` : formula;
    }
    if (shown.kind === 'heal') {
      const formula = formulaText(shown.formula);
      return [
        shown.roll ? formula : fill(t.diceHealFull, { formula }),
        fill(t.diceHealNow, { hp: shown.hp, max: shown.max }),
        shown.left === null ? '' : fill(t.potionLeft, { count: shown.left }),
      ]
        .filter(Boolean)
        .join(' · ');
    }
    const word = MODE_WORD[shown.roll.mode];
    const formula = shown.ask.bonus ? `d20 ${spaced(shown.ask.bonus)}` : 'd20';
    return word ? `${formula} · ${fill(t.diceWith, { mode: t[word] })}` : formula;
  });
  const nat = $derived(shown.kind === 'd20' ? natural(shown.roll) : null);
  const crit = $derived(isCritical(shown));
  const damage = $derived(shown.kind === 'd20' ? shown.ask.damage : undefined);
  const second = $derived(shown.kind === 'd20' ? shown.ask.second : undefined);
  /**
   * A spell whose damage grows with the slot: the card steps the slot level, from the spell's own up to 9.
   * The next damage roll uses it; a roll already on the card stays as it was rolled.
   */
  const upcast = $derived(attack?.upcast);
  const slot = $derived(dice.slot ?? upcast?.level ?? 0);
  /**
   * A damage card whose slot was stepped, or whose weapon went into two hands (or back): other dice, so its main button
   * rolls the new damage, not the old one again.
   */
  const restepped = $derived(
    shown.kind === 'damage' &&
      ((shown.slot !== null && shown.slot !== dice.slot) || shown.twoHands !== dice.twoHands(shown.ask)),
  );

  function again(mode?: RollMode) {
    if (shown.kind === 'd20') dice.d20(shown.ask, { mode });
    else if (shown.kind === 'damage') dice.damage(shown.ask, { crit: shown.crit });
  }

  /** Undo a drunk potion: the hit points and the count go back, the card closes and the focus returns. */
  function undo(heal: HealShown) {
    heal.undo();
    close();
  }

  let card: HTMLElement | undefined = $state();

  /**
   * Closes the card. If the focus was in it (✕, or Escape after "Again"), it goes back to the number the roll came
   * from: the card's buttons are gone, and a lost focus falls to the top of the page.
   */
  function close() {
    const from = dice.from;
    const inside = !!card?.contains(document.activeElement);
    dice.close();
    if (inside) from?.focus();
  }

  /** Escape closes the card, unless a window is open (its own Escape comes first). */
  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && !document.querySelector('dialog[open]')) close();
  }

  // The card outlines the number its roll came from (app.css `[data-rolled]`), so the eye finds it again.
  // An attribute on another component's element: that component doesn't own it, so this one puts it back.
  $effect(() => {
    const from = dice.from;
    if (!from) return;
    from.dataset.rolled = '';
    return () => delete from.dataset.rolled;
  });
</script>

<svelte:window {onkeydown} />

<section class={['card', { bar: onTabBar }]} aria-label={t.diceCard} bind:this={card} bind:offsetHeight={height}>
  <div class="head">
    <h2>{title}</h2>
    {#if shown.kind === 'd20' && shown.ask.mark}
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={fill(t.diceMarkLabel, { title })}
        onclick={shown.ask.mark}
      >
        {t.diceMark}
      </button>
    {/if}
    <button type="button" class="boxed x" aria-label={t.close} onclick={close}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d={LINE_ICONS.cross} stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
    </button>
  </div>

  {#key dice.count}
    <div class="result">
      <span class={['total', { heal: shown.kind === 'heal' }]}>
        <!-- A drunk potion's total is healing: "+7". -->
        <Tumble {total} prefix={shown.kind === 'heal' ? '+' : ''} />
      </span>
      <span class="what">
        <span class="dice">
          {#if shown.kind === 'd20'}
            {#each shown.roll.rolls as die, i (i)}
              {const kept = $derived(i === shown.roll.keptIndex)}
              <span class={['die', { drop: !kept, nat20: kept && nat === 'nat20', nat1: kept && nat === 'nat1' }]}>
                {die}{#if !kept}<span class="sr"> ({t.diceDropped})</span>{/if}
              </span>
            {/each}
          {:else if shown.roll}
            {#each shown.roll.rolls as group, g (g)}
              {#if group.group.sign < 0}<span aria-hidden="true">−</span>{:else if g > 0}<span aria-hidden="true">
                  +
                </span>{/if}
              {#each group.dice as die, i (i)}{@render damageDie(die)}{/each}
            {/each}
            {#each extraRolls as roll, r (r)}
              {#each roll.rolls as group, g (g)}
                <span aria-hidden="true">+</span>
                {#each group.dice as die, i (i)}{@render damageDie(die)}{/each}
              {/each}
            {/each}
          {/if}
          {#if bonus && (shown.kind !== 'heal' || shown.roll)}<span>{spaced(bonus)}</span>{/if}
        </span>
        <span class="line">
          {line}{#if types}<b class="types">{types}</b>{/if}{#if nat}{' · '}<b class={nat}>
              {nat === 'nat20' ? t.diceNat20 : t.diceNat1}
            </b>{/if}
        </span>
      </span>
    </div>
  {/key}

  {#if attack}<ExtraDamage ask={attack} {t} />{/if}

  <div class="acts">
    {#if damage}
      <button type="button" class="primary" onclick={() => dice.damage(damage, { crit })}>
        {fill(crit ? t.diceCritDamage : t.diceDamage, { formula: damageText(damage, crit, dice.slot) })}
      </button>
    {/if}
    {#if second}
      <!-- The attack hit one creature; this is for the one beside it, so its dice never double. -->
      <button type="button" onclick={() => dice.damage(second)}>
        {fill(t.diceDamage, { formula: damageText(second, false) })}
      </button>
    {/if}
    {#if shown.kind === 'd20'}
      {#if !damage}
        <button type="button" aria-label={t.diceAgainLabel} onclick={() => again()}>{t.diceAgain}</button>
      {/if}
      <!-- One pair: in German they share the row under the damage button rather than split over two rows. -->
      <span class="again">
        <button type="button" aria-label={t.diceAgainAdvLabel} onclick={() => again('advantage')}>
          {t.diceAgainAdv}
        </button>
        <button type="button" aria-label={t.diceAgainDisLabel} onclick={() => again('disadvantage')}>
          {t.diceAgainDis}
        </button>
      </span>
    {:else if shown.kind === 'heal'}
      {const heal = $derived(shown)}
      <!-- Drinking already healed: Undo is the way back from a mis-tap, nothing rolls again. It goes once the hit
           points or the count changed otherwise (damage, a second drink): writing the old values back would undo
           that too. -->
      {#if heal.canUndo()}
        <button type="button" aria-label={fill(t.diceUndoLabel, { name: title })} onclick={() => undo(heal)}>
          {t.diceUndo}
        </button>
      {/if}
    {:else if restepped}
      <button type="button" class="primary" onclick={() => again()}>
        {fill(shown.crit ? t.diceCritDamage : t.diceDamage, {
          formula: damageText(shown.ask, shown.crit, dice.slot),
        })}
      </button>
    {:else}
      <button type="button" aria-label={t.diceAgainLabel} onclick={() => again()}>{t.diceAgain}</button>
    {/if}
  </div>
  {#if upcast}
    <div class="slot">
      <span>{t.diceSlot}</span>
      <Stepper
        text={String(slot)}
        name={t.diceSlot}
        canLess={slot > upcast.level}
        canMore={slot < TOP_SLOT}
        onless={() => dice.setSlot(slot - 1)}
        onmore={() => dice.setSlot(slot + 1)}
        {t}
      />
    </div>
  {/if}
</section>

<!-- A die of a damage roll; one that counts as more than it shows has its own number struck beside that. -->
{#snippet damageDie(die: number)}
  {#if die < least}
    <span class="die raised">
      <s aria-hidden="true">{die}</s><span aria-hidden="true">{least}</span>
      <span class="sr">{die}, {fill(t.diceCountsAs, { count: least })}</span>
    </span>
  {:else}
    <span class="die">{die}</span>
  {/if}
{/snippet}

<style>
  /* Floats at the bottom middle on a laptop or iPad; on a phone it sits on top of the tab bar. */
  .card {
    position: fixed;
    z-index: 40;
    left: 50%;
    bottom: calc(1.5rem + var(--turn-bottom) + env(safe-area-inset-bottom));
    width: min(28rem, calc(100% - 1.5rem));
    transform: translateX(-50%);
    padding: 0.375rem 0.375rem 0.75rem 1rem;
    border: 1px solid var(--line);
    border-radius: 0.875rem;
    background: var(--surface);
    color: var(--ink);
    box-shadow: 0 0.75rem 2.5rem rgb(0 0 0 / 0.28);
  }

  @media (max-width: 699px) {
    .card.bar {
      bottom: calc(var(--tab-bar-height) + var(--turn-bottom) + 0.5rem + env(safe-area-inset-bottom));
    }
  }

  .head {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }

  h2 {
    flex: 1;
    min-width: 0;
    margin: 0;
    font-size: 1rem;
    overflow-wrap: anywhere;
  }

  .x {
    display: grid;
    place-items: center;
    width: var(--tap);
    height: var(--tap);
    padding: 0;
    border: 0;
    border-radius: 0.5rem;
    background: none;
    color: var(--ink-muted);
  }

  .x:hover,
  .x:focus-visible {
    background: var(--hover);
  }

  .result {
    display: flex;
    align-items: center;
    gap: 1rem;
    margin: 0 0.625rem 0.625rem 0;
  }

  .total {
    min-width: 2ch;
    font-family: var(--font-display, var(--font));
    font-size: 3.25rem;
    font-weight: 800;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }

  /*
   * Motion: the card rises from the bottom edge, the total tumbles (Tumble.svelte), and the dice and
   * the line come in as it lands. `translate`, not `transform`: the card is centred with a transform of its own.
   */
  @media (prefers-reduced-motion: no-preference) {
    .card {
      animation: card-rise 220ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }

    @keyframes card-rise {
      from {
        opacity: 0;
        translate: 0 1.5rem;
      }
    }

    .what {
      animation: dice-what 220ms ease-out 380ms backwards;
    }

    @keyframes dice-what {
      from {
        opacity: 0;
        translate: -0.375rem 0;
      }
    }
  }

  .what {
    display: grid;
    gap: 0.25rem;
    min-width: 0;
  }

  .dice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.375rem;
    color: var(--ink-muted);
  }

  .die {
    display: inline-grid;
    place-items: center;
    min-width: 2.25rem;
    height: 2.25rem;
    padding: 0 0.375rem;
    border: 1.5px solid var(--line);
    border-radius: 0.5rem;
    background: var(--paper);
    color: var(--ink);
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }

  /* The die that doesn't count (advantage keeps the other): struck and dashed, not dimmed (contrast stays). */
  .die.drop {
    border-style: dashed;
    color: var(--ink-muted);
    font-weight: 600;
    text-decoration: line-through;
  }

  .die.raised {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.25rem;
    border-color: var(--ok);
    color: var(--ok);
  }

  .die.raised s {
    color: var(--ink-muted);
    font-size: 0.8125rem;
    font-weight: 600;
  }

  .types {
    display: block;
    color: var(--ink);
  }

  .die.nat20,
  b.nat20 {
    border-color: var(--ok);
    color: var(--ok);
  }

  .die.nat1,
  b.nat1 {
    border-color: var(--danger);
    color: var(--danger);
  }

  /* Healing in the hit points' colour, like the HP number it adds to. */
  .total.heal {
    color: var(--hp);
  }

  .line {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-right: 0.625rem;
  }

  .acts button {
    flex: 1 1 auto;
    padding: 0 0.75rem;
  }

  .slot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin: 0.5rem 0.625rem 0 0;
    color: var(--ink-muted);
    font-size: 0.9375rem;
  }

  .again {
    display: flex;
    flex: 1 1 auto;
    gap: 0.5rem;
  }

  /* German "Kritischer Schaden 2d10+4" takes the row; the two "again" buttons share the next one. */
  .acts .primary {
    flex: 1 1 10rem;
  }
</style>
