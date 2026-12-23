<!--
  The hit points: the one bold place in the left column, or on a phone a strip that stays at the top of every tab
  (CharacterView makes the column `display: contents`, so the strip sticks to the whole page), with AC in it.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { Tween } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import { motionOn } from '../../motion.ts';
  import type { AcShown } from '../../play/ac.ts';
  import { readHitPoints } from '../../play/read.ts';
  import { maxNow } from '../../play/rules.ts';
  import {
    characterHp,
    currentHp,
    damageSteps,
    deathSaveSteps,
    endRaiseSteps,
    healSteps,
    restoreMaxSteps,
    tempSteps,
  } from '../../play/write.ts';
  import type { Step } from '../../session.svelte.ts';
  import type { FieldViews } from '../../worker/views.ts';
  import HitDice from './HitDice.svelte';
  import NumberPad from './NumberPad.svelte';

  interface Props {
    fields: FieldViews;
    disabled: boolean;
    change: (steps: Step[]) => void;
    /** In a Wild Shape form: the hit points stay the character's, and the title says so. */
    form: boolean;
    phone: boolean;
    /** The strip's AC button; null in a form, or without an AC on the sheet. */
    ac: AcShown | null;
    acButton?: HTMLButtonElement;
    onac: () => void;
    /** What is on right now, named under the strip, so a player who scrolled down still sees "Poisoned". */
    active: { name: string; bad: boolean }[];
    t: Texts;
  }

  let { fields, disabled, change, form, phone, ac, acButton = $bindable(), onac, active, t }: Props = $props();

  const hp = $derived(readHitPoints(fields));
  /**
   * Whether the sheet is filled in: right after opening there are no fields for a moment. Read as numbers that was a
   * dying character with 0 hit points, who was then healed to full.
   */
  const filledIn = $derived('HP Max' in fields);
  const top = $derived(maxNow(hp));
  const current = $derived(currentHp(hp));

  /*
   * Motion: the big number counts to its new value and the card turns its colour once, red for damage and green
   * for healing, so everyone at the table sees that the hit points changed and by how much. Only the number on
   * screen counts; every rule still reads `current`. The first value the sheet brings and a device set to reduce
   * motion jump at once.
   */
  const shownHp = new Tween(0, { duration: 450, easing: cubicOut });
  let flash: 'hurt' | 'healed' | null = $state(null);
  let flashKey = $state(0);
  let hpBefore: number | null = null;
  $effect(() => {
    if (!filledIn) return;
    const now = current;
    // Only `current` is tracked: the flash counter and the tween's own state would re-run this and stop the count.
    untrack(() => {
      const animate = hpBefore !== null && now !== hpBefore && motionOn();
      if (animate) {
        flash = now < (hpBefore ?? now) ? 'hurt' : 'healed';
        flashKey++;
      }
      void shownHp.set(now, { duration: animate ? 450 : 0 });
      hpBefore = now;
    });
  });
  const hpOnScreen = $derived(filledIn ? String(Math.round(shownHp.current)) : '–');
  const temp = $derived(hp.temp ?? 0);
  /** The bar shows hit points of the whole maximum; a lowered part is hatched at its end. */
  const percent = (n: number): string => `${hp.max ? Math.min(100, (n / hp.max) * 100) : 0}%`;
  const lost = $derived(hp.lowered !== null && hp.max !== null ? hp.max - hp.lowered : 0);
  const raisedBy = $derived(hp.raised !== null && hp.max !== null ? hp.raised - hp.max : 0);
  /** The bar under a raised maximum: measured against the raised one, so the raise is its end. */
  const ofTop = (n: number): string => `${top ? Math.min(100, Math.max(0, (n / top) * 100)) : 0}%`;
  const dying = $derived(filledIn && (current === 0 || hp.deathSaves.successes > 0 || hp.deathSaves.failures > 0));

  let pad: 'damage' | 'heal' | 'temp' | null = $state(null);
  /** The damage window's switch: this hit lowers the maximum too (Life Drain). Off each time it opens. */
  let lowersMax = $state(false);
  /** The Heal window's switch: this raises the maximum too (Aid). Off each time it opens. */
  let raisesMax = $state(false);
  function openHeal() {
    raisesMax = false;
    pad = 'heal';
  }

  function applyPad(amount: number) {
    const kind = pad;
    pad = null;
    const place = characterHp(fields);
    if (kind === 'temp') return change(tempSteps(place, amount));
    change(kind === 'damage' ? damageSteps(place, amount, lowersMax) : healSteps(place, amount, raisesMax));
  }
</script>

{#snippet deathSaves()}
  <div class="death">
    <span class="label">{t.deathSaves}</span>
    {#each [['Success', t.successes, hp.deathSaves.successes], ['Fail', t.failures, hp.deathSaves.failures]] as const as [kind, label, count] (kind)}
      <span class="saves" role="group" aria-label={label}>
        <span class="muted">{label}</span>
        {#each [1, 2, 3] as n (n)}
          <button
            type="button"
            class="box"
            class:fail={kind === 'Fail'}
            aria-pressed={n <= count}
            aria-label={`${label} ${n}`}
            {disabled}
            onclick={() => change(deathSaveSteps(kind, n))}
          ></button>
        {/each}
      </span>
    {/each}
  </div>
{/snippet}

{#snippet raised()}
  <div class="lowered raised">
    <span>
      {fill(t.hpMaxRaised, { count: raisedBy })}{' '}<small>· {fill(t.hpMaxNormal, { max: hp.max ?? 0 })}</small>
    </span>
    <button
      type="button"
      {disabled}
      aria-label={fill(t.hpMaxEndLabel, { max: hp.max ?? 0 })}
      onclick={() => change(endRaiseSteps(fields))}
    >
      {t.hpMaxEnd}
    </button>
  </div>
{/snippet}

{#snippet bar()}
  <div class="bar" aria-hidden="true">
    {#if raisedBy > 0}
      <!-- The raise at the bar's end in the Temp HP blue: a tint for its room, filled as far as hit points reach. -->
      <em style:left={ofTop(hp.max ?? 0)}></em>
      <i style:width={ofTop(current)}></i>
      {#if current > (hp.max ?? 0)}<u style:left={ofTop(hp.max ?? 0)} style:width={ofTop(current - (hp.max ?? 0))}
        ></u>{/if}
    {:else if filledIn}
      <i style:width={percent(current)}></i>
      {#if lost > 0}<b style:width={percent(lost)}></b>{/if}
    {/if}
  </div>
{/snippet}

{#snippet maxText()}
  {#if top !== null}<span class="max" class:up={raisedBy > 0}>/ {top}</span>{/if}
{/snippet}

{#snippet lowered()}
  <div class="lowered">
    <span>{fill(t.hpMaxLowered, { count: lost })} <s>{hp.max}</s></span>
    <button
      type="button"
      {disabled}
      aria-label={fill(t.hpMaxRestoreLabel, { max: hp.max ?? 0 })}
      onclick={() => change(restoreMaxSteps(fields))}
    >
      {t.hpMaxRestore}
    </button>
  </div>
{/snippet}

{#if phone}
  <!-- Phones: one band with what every turn needs, sticky over every tab. -->
  <section class="strip" aria-labelledby="hp-title">
    {#key flashKey}{#if flash}<span class="flash {flash}" aria-hidden="true"></span>{/if}{/key}
    <h2 id="hp-title" class="sr">{form ? t.formHpTitle : t.hpTitle}</h2>
    <p class="numbers">
      <span class="now">{hpOnScreen}</span>
      {@render maxText()}
      <!-- The number alone, in the temp colour: "+5 temporär" didn't fit beside the buttons. -->
      {#if temp > 0}<span class="temp">
          <span aria-hidden="true">+{temp}</span><span class="sr">{fill(t.tempHp, { count: temp })}</span>
        </span>{/if}
    </p>
    <div class="strip-buttons">
      {#if ac}
        <button
          type="button"
          class="ac"
          aria-haspopup="dialog"
          aria-label={ac.name}
          {disabled}
          bind:this={acButton}
          onclick={onac}
        >
          <small>{t.tileAc}</small><b>
            {ac.value}{#if ac.badge}<span class="badge">{ac.badge}</span>{/if}{#if ac.edge}<span
                class="edge against {ac.edge}"
              >
                {ac.arrow}
              </span>{/if}
          </b>
        </button>
      {/if}
      <button
        type="button"
        class="primary"
        {disabled}
        onclick={() => {
          lowersMax = false;
          pad = 'damage';
        }}
      >
        <b aria-hidden="true">−</b><small>{t.damage}</small>
      </button>
      <button type="button" {disabled} onclick={() => openHeal()}>
        <b aria-hidden="true">+</b><small>{t.heal}</small>
      </button>
    </div>
    {@render bar()}
    {#if active.length}
      <p class="active">
        <span class="sr">{t.rightNow}:</span>
        {#each active as a, i (i)}<span class="on" class:bad={a.bad}>{a.name}</span>{/each}
      </p>
    {/if}
    {#if lost > 0}{@render lowered()}{/if}
    {#if raisedBy > 0}{@render raised()}{/if}
    {#if dying}{@render deathSaves()}{/if}
  </section>
{:else}
  <section class="hp" aria-labelledby="hp-title">
    {#key flashKey}{#if flash}<span class="flash {flash}" aria-hidden="true"></span>{/if}{/key}
    <div class="head">
      <h2 id="hp-title">{form ? t.formHpTitle : t.hpTitle}</h2>
      {#if temp > 0}<span class="temp">{fill(t.tempHp, { count: temp })}</span>{/if}
    </div>
    <p class="numbers">
      <span class="now">{hpOnScreen}</span>
      {@render maxText()}
    </p>
    {@render bar()}
    {#if lost > 0}{@render lowered()}{/if}
    {#if raisedBy > 0}{@render raised()}{/if}
    <div class="buttons">
      <button
        type="button"
        class="primary"
        {disabled}
        onclick={() => {
          lowersMax = false;
          pad = 'damage';
        }}
      >
        {t.damage}
      </button>
      <button type="button" {disabled} onclick={() => openHeal()}>{t.heal}</button>
      <button type="button" {disabled} onclick={() => (pad = 'temp')}>{t.tempHpButton}</button>
    </div>
    {#if hp.hitDice.length}<HitDice dice={hp.hitDice} {disabled} {change} {t} />{/if}
    {#if dying}{@render deathSaves()}{/if}
  </section>
{/if}

{#if pad === 'damage'}
  <NumberPad
    title={t.damageTitle}
    applyLabel={t.damageTitle}
    danger
    onapply={applyPad}
    onclose={() => (pad = null)}
    {t}
  >
    <label class="lowers">
      <input type="checkbox" bind:checked={lowersMax} />
      <span>{t.lowersMax}<small>{t.lowersMaxHint}</small></span>
    </label>
  </NumberPad>
{:else if pad === 'heal' || pad === 'temp'}
  <!-- One window for both, so the phone's Heal / Temp HP switch keeps the typed number and the focus. -->
  <NumberPad
    title={pad === 'heal' ? t.healTitle : t.tempTitle}
    hint={pad === 'heal' ? '' : t.tempHint}
    applyLabel={pad === 'heal' ? t.heal : t.apply}
    onapply={applyPad}
    onclose={() => (pad = null)}
    top={phone ? healOrTemp : undefined}
    {t}
  >
    {#if pad === 'heal'}
      <label class="lowers">
        <input type="checkbox" bind:checked={raisesMax} />
        <span>{t.raisesMax}<small>{t.raisesMaxHint}</small></span>
      </label>
    {/if}
  </NumberPad>
{/if}

<!-- Phones have no Temp HP button in the strip: the Heal window switches between the two. -->
{#snippet healOrTemp()}
  <div class="switch-two" role="group" aria-label={t.healTitle}>
    <button type="button" aria-pressed={pad === 'heal'} onclick={() => (pad = 'heal')}>{t.heal}</button>
    <button type="button" aria-pressed={pad === 'temp'} onclick={() => (pad = 'temp')}>{t.tempHpButton}</button>
  </div>
{/snippet}

<style>
  section {
    margin-bottom: 0.625rem;
  }

  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }

  h2 {
    margin: 0 0 0.5rem;
    font-size: 1rem;
    font-weight: 800;
  }

  .muted,
  .label {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  /*
   * Motion: the glow after a change (the strip on a phone is sticky, so already placed). It lies on the card's own
   * colour but under its text and buttons, and it is opaque: a see-through green over the red card made grey, and it
   * dimmed the buttons.
   */
  .hp {
    position: relative;
    isolation: isolate;
  }

  .flash {
    position: absolute;
    z-index: -1;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    opacity: 0;
  }

  .flash.hurt {
    background: color-mix(in srgb, var(--hp) 34%, var(--surface));
  }

  .flash.healed {
    background: color-mix(in srgb, var(--ok) 30%, var(--surface));
  }

  @media (prefers-reduced-motion: no-preference) {
    .flash {
      animation: hp-flash 900ms ease-in;
    }

    @keyframes hp-flash {
      from {
        opacity: 1;
      }
    }

    .bar i {
      transition: width 450ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }
  }

  .hp {
    padding: 0.75rem;
    border-radius: 0.75rem;
    background: var(--hp-soft);
  }

  .temp {
    padding: 0.125rem 0.5rem;
    border-radius: 0.375rem;
    background: var(--temp-soft);
    color: var(--temp);
    font-weight: 700;
    font-size: 0.9375rem;
  }

  .numbers {
    margin: 0;
    white-space: nowrap;
  }

  .now {
    font-size: 3.5rem;
    font-weight: 800;
    line-height: 0.95;
    letter-spacing: -0.02em;
    color: var(--hp);
  }

  .max {
    font-size: 1.25rem;
    font-weight: 700;
    color: var(--ink-muted);
  }

  .bar {
    position: relative;
    height: 0.5rem;
    margin: 0.625rem 0;
    border-radius: 0.25rem;
    background: color-mix(in srgb, var(--hp) 18%, transparent);
    overflow: hidden;
  }

  .bar i {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: 0.25rem;
    background: var(--hp);
  }

  /* The part of the maximum an attack took: hatched, so it reads as gone for now, not as damage. */
  .bar b {
    position: absolute;
    inset: 0 0 0 auto;
    border-left: 2px solid var(--surface);
    background: repeating-linear-gradient(
      135deg,
      color-mix(in srgb, var(--ink-muted) 55%, transparent) 0 3px,
      transparent 3px 6px
    );
  }

  .lowered {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin: -0.25rem 0 0.5rem;
    color: var(--hp);
    font-size: 0.875rem;
    font-weight: 700;
  }

  /* A raised maximum reads in the Temp HP colour: both are extra hit points for a while. */
  .raised,
  .max.up {
    color: var(--temp);
  }

  /* "· sonst 92" wraps as one piece on a 320 px phone, never the number alone. */
  .raised small {
    color: var(--ink-muted);
    font-size: inherit;
    font-weight: 500;
    white-space: nowrap;
  }

  .bar em {
    position: absolute;
    inset: 0 0 0 auto;
    border-left: 2px solid var(--surface);
    background: color-mix(in srgb, var(--temp) 28%, transparent);
  }

  .bar u {
    position: absolute;
    inset: 0 auto 0 auto;
    border-left: 2px solid var(--surface);
    background: var(--temp);
  }

  .lowered s {
    color: var(--ink-muted);
    font-weight: 500;
  }

  .lowered button {
    padding: 0 0.625rem;
    color: var(--accent);
    font-weight: 600;
  }

  .lowers {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    min-height: var(--tap);
    margin-top: 0.5rem;
    padding: 0.25rem 0.625rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    font-weight: 600;
    cursor: pointer;
  }

  .lowers small {
    display: block;
    color: var(--ink-muted);
    font-size: 0.8125rem;
    font-weight: 400;
  }

  .lowers input {
    flex: none;
    width: 1.25rem;
    height: 1.25rem;
    margin: 0;
    accent-color: var(--hp);
  }

  /* Each button as wide as its word plus padding, the rest shared out ("Temp HP" is the longest). */
  .buttons {
    display: flex;
    gap: 0.375rem;
  }

  .buttons button {
    flex: 1 1 auto;
    padding: 0 0.625rem;
    white-space: nowrap;
  }

  .buttons .primary {
    flex-grow: 1.5;
  }

  /* Red, also under the pointer: the shared hover rule would turn it purple. */
  .buttons .primary,
  .buttons .primary:not(:disabled):hover {
    border-color: var(--hp);
    background: var(--hp);
    color: var(--on-hp);
  }

  .death {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 0.75rem;
    margin-top: 0.5rem;
  }

  .label {
    flex-basis: 100%;
  }

  .saves {
    display: inline-flex;
    align-items: center;
  }

  .box {
    width: var(--tap);
    padding: 0;
    border: 0;
    background: none;
    display: grid;
    place-items: center;
  }

  .box::before {
    content: '';
    width: 1.125rem;
    height: 1.125rem;
    border: 2px solid var(--ok);
    border-radius: 0.25rem;
  }

  .box.fail::before {
    border-color: var(--hp);
  }

  .box[aria-pressed='true']::before {
    background: var(--ok);
  }

  .box.fail[aria-pressed='true']::before {
    background: var(--hp);
  }

  /* The effects' share of the AC, in the effect switches' own colour so it reads as theirs. */
  .badge {
    display: inline-block;
    margin-left: 0.25rem;
    padding: 0 0.3125rem;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
    border-radius: 0.375rem;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 0.75rem;
    font-weight: 800;
    line-height: 1.35;
    vertical-align: 0.25rem;
  }

  .edge {
    margin-left: 0.25rem;
    color: var(--ok);
    font-size: 0.75rem;
    vertical-align: 0.2rem;
  }

  /* Against the character the colours swap: enemies rolling with disadvantage is good news. */
  .against.adv {
    color: var(--hp);
  }

  .against.dis {
    color: var(--ok);
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /*
   * Phones: the strip. Sticky at the top of the page, full width (the play view's padding is
   * cancelled with negative margins), the hit points on the left, AC, Damage and Heal on the right.
   */
  .strip {
    position: sticky;
    top: 0;
    z-index: 5;
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 0 0.5rem;
    margin: 0 -0.75rem 0.625rem;
    padding: 0.5rem 0.75rem;
    border-bottom: 1px solid var(--line);
    background: var(--hp-soft);
  }

  .strip .numbers {
    display: flex;
    align-items: baseline;
    gap: 0.25rem;
  }

  .strip .now {
    font-size: 2.125rem;
    line-height: 1;
  }

  .strip .max {
    font-size: 0.9375rem;
  }

  .strip .temp {
    align-self: center;
    margin-left: 0.25rem;
    padding: 0 0.375rem;
    font-size: 0.8125rem;
  }

  .strip .bar {
    grid-column: 1;
    margin: 0.375rem 0 0;
    height: 0.375rem;
  }

  .strip-buttons {
    grid-row: 1 / span 2;
    grid-column: 2;
    display: flex;
    gap: 0.375rem;
  }

  .strip-buttons button {
    display: grid;
    place-items: center;
    align-content: center;
    min-width: 3.375rem;
    min-height: 2.75rem;
    padding: 0.125rem 0.375rem;
    line-height: 1;
  }

  .strip-buttons b {
    font-size: 1.25rem;
  }

  .strip-buttons small {
    font-size: 0.6875rem;
    font-weight: 700;
  }

  .strip-buttons .primary,
  .strip-buttons .primary:not(:disabled):hover {
    border-color: var(--hp);
    background: var(--hp);
    color: var(--on-hp);
  }

  /* AC in its tile's colours, so it reads as the same number as on a laptop. */
  .strip-buttons .ac,
  .strip-buttons .ac:not(:disabled):hover {
    min-width: 3.25rem;
    border-color: color-mix(in srgb, var(--stat-ac) 35%, transparent);
    background: var(--stat-ac-soft);
    color: var(--stat-ac);
  }

  .strip-buttons .ac small {
    order: -1;
    letter-spacing: 0.04em;
  }

  .strip-buttons .ac b {
    font-size: 1.25rem;
    font-weight: 800;
    white-space: nowrap;
  }

  .strip-buttons .ac .badge {
    vertical-align: 0.125rem;
  }

  .active {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.875rem;
    margin: 0.375rem 0 0;
  }

  /* What is on, by name: a green dot before what helps, a red one before a condition. */
  .active .on {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    font-size: 0.8125rem;
    font-weight: 700;
  }

  .active .on::before {
    content: '';
    flex: none;
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: var(--ok);
  }

  .active .on.bad::before {
    background: var(--hp);
  }

  .strip .lowered,
  .strip .death {
    grid-column: 1 / -1;
    margin: 0.375rem 0 0;
  }

  /* The Heal window's two kinds on a phone: a two-part switch above the number. */
  .switch-two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    margin-bottom: 0.5rem;
    border: 1px solid var(--line);
    border-radius: 0.625rem;
    overflow: hidden;
  }

  .switch-two button {
    border: 0;
    border-radius: 0;
    background: var(--surface);
    color: var(--ink-muted);
    font-weight: 700;
  }

  .switch-two button[aria-pressed='true'] {
    background: var(--accent-soft);
    color: var(--accent);
  }
</style>
