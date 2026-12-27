<!--
  The Effects card's window: set up the features the player switches on and off (src/play/effects.ts).
  Changes stay in copies until Save. An effect that is on can't be changed here: its switch remembers
  what it wrote into the sheet, and a different bonus would take out something it never put in.
  The quick change at the top is the one exception to "until Save": it is switched on at once, unnamed.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { fill, type Texts } from '../../i18n.ts';
  import { signed } from '../../signed.ts';
  import Modal from '../../popups/Modal.svelte';
  import type { FieldViews } from '../../worker/views.ts';
  import { ABILITIES, SKILLS } from '../../play/read.ts';
  import { ARROW } from '../../play/edge.ts';
  import type { Edge } from '../../play/edge.ts';
  import { namesToStart } from '../../play/effect-names.ts';
  import {
    MAX_AC_NUMBER,
    MAX_BONUS,
    MAX_EFFECTS,
    MAX_NAME,
    MAX_SPEED_STEPS,
    effectOn,
    moreChanges,
    newEffect,
    speedChange,
    speedUnit,
    weaponRows,
    type Effect,
    type EffectAbility,
  } from '../../play/effects.ts';
  import Stepper from './Stepper.svelte';

  interface Props {
    /** The named effects; the quick change, if one is on, is not among them. */
    effects: Effect[];
    fields: FieldViews;
    /** Whether a quick change is on: there is only one at a time. */
    quickOn?: boolean;
    onsave: (effects: Effect[]) => void;
    /** Switches the quick change on; the list is saved with it, as Apply would. */
    onquick: (effects: Effect[], quick: Effect) => void;
    onclose: () => void;
    t: Texts;
  }

  let { effects, fields, quickOn = false, onsave, onquick, onclose, t }: Props = $props();

  const copy = (e: Effect): Effect => ({ ...e, applied: e.applied && $state.snapshot(e.applied) });
  // A new character's first effect opens ready to fill in.
  const starter = untrack(() => (effects.length ? null : newEffect(crypto.randomUUID(), '')));
  let list: Effect[] = $state(untrack(() => (starter ? [starter] : effects.map(copy))));
  // Named in the sheet's AC description like any effect, so a printed sheet says where a bonus comes from.
  const quick: Effect = $state({
    ...newEffect(
      untrack(() => crypto.randomUUID()),
      untrack(() => t.quickChange),
    ),
    quick: true,
  });
  const quickSet = $derived(quick.hit || quick.damage || quick.acNumber || quick.speed);
  const unit = $derived(speedUnit(fields));
  const MARKS: { edge: Edge; text: 'rollNormal' | 'rollAdvantage' | 'rollDisadvantage' }[] = [
    { edge: '', text: 'rollNormal' },
    { edge: 'adv', text: 'rollAdvantage' },
    { edge: 'dis', text: 'rollDisadvantage' },
  ];
  const CHOICES: ('' | EffectAbility)[] = ['', ...ABILITIES];
  const abilityText = (a: '' | EffectAbility, none: string): string => (a ? t[`short${a}`] : none);
  /** "+1.5 m", with a decimal comma in German. */
  const speedText = (steps: number): string => {
    const n = speedChange(steps, unit);
    return `${signed(n, { zero: '0', locale: t.locale })} ${unit}`;
  };

  function add() {
    list.push(newEffect(crypto.randomUUID(), ''));
  }

  const known = untrack(() => new Set(effects.map((e) => e.id)));
  /**
   * The names from the sheet a new effect can take. They stay while the player types a name of their own, so nothing
   * below the box moves then, and go once the box holds one of them.
   */
  function suggested(effect: Effect): string[] {
    if (known.has(effect.id)) return [];
    const others = list.filter((e) => e.id !== effect.id).map((e) => e.name);
    const names = namesToStart(fields, others);
    return names.length === namesToStart(fields, [...others, effect.name]).length ? names : [];
  }
  /** The name's button goes with the tap: the keyboard's place moves on to the next question, not to the page. */
  function take(effect: Effect, name: string, event: MouseEvent & { currentTarget: HTMLElement }) {
    const next = event.currentTarget.closest('fieldset')?.querySelector<HTMLElement>('.choice');
    effect.name = name;
    next?.focus({ preventScroll: true });
  }

  const named = (effects: Effect[]): Effect[] => effects.map((e) => ({ ...e, name: e.name.trim() || t.addEffect }));
  function save() {
    // An effect without a name gets the generic one, so its switch always has a label.
    onsave(named(list));
    onclose();
  }

  /** Whether the first effect a new character gets is still as it came: nothing to keep. */
  const untouched = (e: Effect): boolean =>
    e.id === starter?.id && JSON.stringify($state.snapshot(e)) === JSON.stringify(starter);

  /**
   * The other effects' unsaved edits are kept, as Apply keeps them: the window closes either way. The blank
   * effect a new character's window starts with goes, unless the player began to fill it in.
   */
  function switchQuickOn() {
    if (!quickSet || quickOn) return;
    onquick(named(list.filter((e) => !untouched(e))), $state.snapshot(quick));
    onclose();
  }
</script>

{#snippet number(effect: Effect, key: 'hit' | 'damage' | 'acNumber', label: string, max: number)}
  <div class="part step">
    <span class="label">{label}</span>
    <Stepper
      text={signed(effect[key], { zero: '0' })}
      name={label}
      canLess={effect[key] > -max}
      canMore={effect[key] < max}
      disabled={effectOn(effect)}
      onless={() => (effect[key] -= 1)}
      onmore={() => (effect[key] += 1)}
      {t}
    />
  </div>
{/snippet}

{#snippet speed(effect: Effect)}
  <div class="part step">
    <span class="label">{t.effectSpeed}</span>
    <Stepper
      text={speedText(effect.speed)}
      name={t.effectSpeed}
      canLess={effect.speed > -MAX_SPEED_STEPS}
      canMore={effect.speed < MAX_SPEED_STEPS}
      disabled={effectOn(effect)}
      onless={() => (effect.speed -= 1)}
      onmore={() => (effect.speed += 1)}
      {t}
    />
  </div>
{/snippet}

{#snippet marks(effect: Effect, key: 'against' | 'attackEdge', label: string)}
  <div class="part">
    <span class="label" id={`${key}-${effect.id}`}>{label}</span>
    <!-- Against the character the colours swap, as in the AC tile's window: enemies with disadvantage is good. -->
    <div class={['choices', { against: key === 'against' }]} role="group" aria-labelledby={`${key}-${effect.id}`}>
      {#each MARKS as mark (mark.edge)}
        <button
          type="button"
          class="choice mark {mark.edge}"
          aria-pressed={effect[key] === mark.edge}
          onclick={() => (effect[key] = mark.edge)}
        >
          {#if mark.edge}<span aria-hidden="true">{ARROW[mark.edge]}</span>{' '}{/if}{t[mark.text]}
        </button>
      {/each}
    </div>
  </div>
{/snippet}

{#snippet more(effect: Effect)}
  {const count = $derived(moreChanges(effect))}
  <details class="fold">
    <summary>{count ? fill(t.effectMoreSet, { count: String(count) }) : t.effectMore}</summary>
    <div class="more">
      {@render number(effect, 'hit', t.effectHit, MAX_BONUS)}
      {@render number(effect, 'damage', t.effectDamage, MAX_BONUS)}
      {@render speed(effect)}
      <label class="part">
        <span class="label">{t.effectSkill}</span>
        <select bind:value={effect.skill}>
          <option value="">{t.effectSkillNone}</option>
          {#each SKILLS as [key] (key)}<option value={key}>{t[`skill${key}`]}</option>{/each}
        </select>
      </label>
      {@render marks(effect, 'against', t.effectAgainst)}
      {@render marks(effect, 'attackEdge', t.effectAttackEdge)}
    </div>
  </details>
{/snippet}

<Modal title={t.effectsTitle} onescape={onclose} closeLabel={t.close} wide>
  <form
    id="effects-form"
    onsubmit={(e) => {
      e.preventDefault();
      save();
    }}
  >
    <p class="hint">{t.effectsIntro}</p>
    <details class="fold quick">
      <summary>{t.quickChange}</summary>
      <div class="more">
        <p class="note">{t.quickHint}</p>
        {@render number(quick, 'hit', t.effectHit, MAX_BONUS)}
        {@render number(quick, 'damage', t.effectDamage, MAX_BONUS)}
        {@render number(quick, 'acNumber', t.effectAc, MAX_AC_NUMBER)}
        {@render speed(quick)}
        {#if quickOn}<p class="note">{t.quickIsOn}</p>{/if}
        <button type="button" class="quick-on" disabled={!quickSet || quickOn} onclick={switchQuickOn}>
          {t.quickSwitchOn}
        </button>
      </div>
    </details>
    {#each list as effect, i (effect.id)}
      {const on = $derived(effectOn(effect))}
      {const rows = $derived(weaponRows(fields, effect.weaponAbility))}
      {const names = $derived(suggested(effect))}
      <fieldset class="effect" disabled={on}>
        <legend class="sr">{effect.name || t.addEffect}</legend>
        <label class="name">
          {t.effectName}<input
            type="text"
            maxlength={MAX_NAME}
            placeholder={t.effectNamePlaceholder}
            bind:value={effect.name}
          />
        </label>
        {#if names.length}
          <div class="from-sheet" role="group" aria-labelledby={`names-${effect.id}`}>
            <span id={`names-${effect.id}`}>{t.effectNamesOnSheet}</span>
            {#each names as name (name)}
              <button type="button" class="flush" onclick={(event) => take(effect, name, event)}>{name}</button>
            {/each}
          </div>
        {/if}
        {#if on}<p class="note">{t.effectIsOn}</p>{/if}
        <div class="part">
          <span class="label" id={`ac-${effect.id}`}>{t.effectAc}</span>
          <div class="row">
            <div class="choices" role="group" aria-labelledby={`ac-${effect.id}`}>
              {#each CHOICES as a (a)}
                <button
                  type="button"
                  class="choice"
                  aria-pressed={effect.acAbility === a}
                  onclick={() => (effect.acAbility = a)}
                >
                  {abilityText(a, t.effectNone)}
                </button>
              {/each}
            </div>
            <Stepper
              text={signed(effect.acNumber, { zero: '0' })}
              name={`${t.effectAc}: ${t.effectAcNumber}`}
              canLess={effect.acNumber > -MAX_AC_NUMBER}
              canMore={effect.acNumber < MAX_AC_NUMBER}
              disabled={on}
              onless={() => (effect.acNumber -= 1)}
              onmore={() => (effect.acNumber += 1)}
              {t}
            />
          </div>
        </div>
        <div class="part">
          <span class="label" id={`weapon-${effect.id}`}>{t.effectWeapon}</span>
          <div class="choices" role="group" aria-labelledby={`weapon-${effect.id}`}>
            {#each CHOICES as a (a)}
              <button
                type="button"
                class="choice"
                aria-pressed={effect.weaponAbility === a}
                onclick={() => (effect.weaponAbility = a)}
              >
                {abilityText(a, t.effectSame)}
              </button>
            {/each}
          </div>
          {#if effect.weaponAbility && !on}
            <p class="note">
              {rows.length
                ? fill(t.effectWeaponRows, { names: rows.map((r) => r.name).join(', ') })
                : t.effectWeaponNoRows}
            </p>
          {/if}
        </div>
        {@render more(effect)}
        <!-- Last, after what it removes: on a phone a new effect's first button was Remove. -->
        <button
          type="button"
          class="danger remove"
          aria-label={fill(t.effectRemoveLabel, { name: effect.name || t.addEffect })}
          onclick={() => list.splice(i, 1)}
        >
          {t.effectRemove}
        </button>
      </fieldset>
    {/each}
    {#if list.length < MAX_EFFECTS}
      <button type="button" class="add plus flush" onclick={add}>+ {t.addEffectLong}</button>
    {/if}
    <p class="hint">{t.effectsHint}</p>
  </form>
  {#snippet actions()}
    <button type="button" onclick={onclose}>{t.cancel}</button>
    <button type="submit" form="effects-form" class="primary">{t.apply}</button>
  {/snippet}
</Modal>

<style>
  form {
    display: grid;
    gap: 0.75rem;
  }

  .effect {
    display: grid;
    gap: 0.625rem;
    min-width: 0;
    margin: 0;
    padding: 0.75rem 0 0;
    border: 0;
    border-top: 1px solid var(--line);
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .name {
    display: grid;
    gap: 0.25rem;
    min-width: 0;
    font-weight: 600;
  }

  input {
    min-width: 0;
    min-height: var(--tap);
    padding: 0 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 1.0625rem;
    font-weight: 700;
  }

  /* Quiet and at the block's end, on its own line on the right: not the main action of the window. */
  .remove {
    justify-self: end;
  }

  /* Words, each a finger high, right under the box they fill. */
  .from-sheet {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 1.25rem;
    margin-top: -0.375rem;
  }

  .from-sheet span {
    color: var(--ink-muted);
  }

  .part {
    display: grid;
    gap: 0.375rem;
  }

  .label {
    font-weight: 600;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
  }

  .choices {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
  }

  .choice {
    min-width: var(--tap);
    min-height: var(--tap);
    padding: 0 0.625rem;
    border-radius: 0.5rem;
  }

  .add {
    justify-self: start;
    min-height: var(--tap);
  }

  /* The "More changes" fold in each effect, and the quick change at the top. */
  .fold {
    border-top: 1px solid var(--line);
  }

  summary {
    display: flex;
    align-items: center;
    min-height: var(--tap);
    color: var(--accent);
    font-weight: 700;
    cursor: pointer;
  }

  .more {
    display: grid;
    gap: 0.625rem;
  }

  /* A label and its stepper on one line while they fit; the stepper goes under a long German label. */
  .step {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.375rem 0.75rem;
  }

  select {
    justify-self: start;
    max-width: 100%;
    min-height: var(--tap);
    padding: 0 0.5rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
  }

  .mark.adv {
    color: var(--ok);
  }

  .mark.dis {
    color: var(--hp);
  }

  .against .mark.adv {
    color: var(--hp);
  }

  .against .mark.dis {
    color: var(--ok);
  }

  .mark.adv[aria-pressed='true'],
  .against .mark.dis[aria-pressed='true'] {
    background: color-mix(in srgb, var(--ok) 14%, var(--surface));
  }

  .mark.dis[aria-pressed='true'],
  .against .mark.adv[aria-pressed='true'] {
    background: var(--hp-soft);
  }

  /* Outlined: Apply stays the window's one main button. */
  .quick-on {
    justify-self: start;
  }

  .note,
  .hint {
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.9375rem;
  }
</style>
