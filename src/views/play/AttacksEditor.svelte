<!--
  The Attacks card's Edit mode: every row with arrows to change the order and boxes for its name, to hit and damage. A
  typed number goes into MPMB's blue boxes as the difference to MPMB's own (src/play/attack-edit.ts), so MPMB keeps
  working the row out. A box applies when the player leaves it, like the blue boxes in the attack's window.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { fill } from '../../i18n.ts';
  import { signedText } from '../../signed.ts';
  import type { Texts } from '../../i18n.ts';
  import { damageSteps, damageTypable, firstEmptyRow, hitSteps, nameSteps } from '../../play/attack-edit.ts';
  import type { EditProblem } from '../../play/attack-edit.ts';
  import type { AttackSetup as AttackSetupValues } from '../../play/attack-setup.ts';
  import { readBonuses } from '../../play/attack-setup.ts';
  import type { Attack } from '../../play/read.ts';
  import type { Step, StepsFrom } from '../../session.svelte.ts';
  import { appliesOnLeaving } from '../../typed.svelte.ts';
  import type { FieldViews } from '../../worker/views.ts';
  import AttackSetup from './AttackSetup.svelte';

  interface Props {
    attacks: Attack[];
    fields: FieldViews;
    disabled: boolean;
    /** Resolves once MPMB has made the steps. */
    change: (steps: Step[] | StepsFrom) => Promise<void>;
    /** Moves a row to another row (MPMB's Move up/down); resolves once the sheet shows it. */
    onmove: (from: number, to: number) => Promise<void>;
    onsetup: (row: number, set: Partial<AttackSetupValues>) => void;
    ondone: () => void;
    t: Texts;
  }

  let { attacks, fields, disabled, change, onmove, onsetup, ondone, t }: Props = $props();

  let list: HTMLElement | undefined = $state();
  /** What the player typed that can't be used, by row and box; the box shows MPMB's value again. */
  let problems: Record<string, EditProblem> = $state({});
  const problemText = (problem: EditProblem): string =>
    problem === 'number' ? t.attackEditNumber : problem === 'damage' ? t.attackEditDamage : '';
  let moving = $state(false);
  const emptyRow = $derived(firstEmptyRow(fields));

  const isDc = (attack: Attack): boolean => attack.toHit.toUpperCase().startsWith('DC');

  /** "Worked out by MPMB, with your extra: +1 to hit, +2 damage", from the blue boxes. */
  function lineOf(attack: Attack): string {
    const { hit, damage, dc } = readBonuses(fields, attack.row);
    const extras = [
      hit ? fill(dc ? t.attackEditExtraDc : t.attackEditExtraHit, { n: signedText(hit) }) : '',
      damage ? fill(t.attackEditExtraDamage, { n: signedText(damage) }) : '',
    ].filter(Boolean);
    return extras.length ? fill(t.attackEditExtra, { extra: extras.join(', ') }) : t.attackEditMpmb;
  }

  /** A name the player typed. False: nothing changes, MPMB's text stays. */
  function applyName(row: number, typed: string): boolean {
    const steps = nameSteps(fields, row, typed);
    if (steps.length) void change(steps);
    return steps.length > 0;
  }

  /**
   * A to hit or damage the player typed: makes the steps for it, or says its problem (false: MPMB's text stays). The
   * steps are the difference to MPMB's number, which may be about to change: a number typed just before, or a new
   * weapon, may still wait for MPMB. So they are worked out once their turn comes.
   */
  function applyNumber(row: number, box: 'hit' | 'damage', typed: string): false | Promise<void> {
    const stepsOf = box === 'hit' ? hitSteps : damageSteps;
    const { problem } = stepsOf(fields, row, typed);
    problems = { ...problems, [`${row}-${box}`]: problem };
    if (problem || typed.trim() === '') return false;
    // The tick: the row shows MPMB's new number only after the page's next update.
    return change((now) => stepsOf(now, row, typed).steps).then(tick);
  }

  /**
   * A tap on an iPad leaves the cursor in the box. Blurs it and waits until what was typed has applied (a microtask
   * later, src/typed.svelte.ts), to its own row: after a move another attack is in that row and would get it.
   */
  async function leaveBox() {
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    await tick();
  }

  /**
   * Up or down past the next row in the list (empty rows between are skipped). The focus then goes with the
   * row to its new place, so a second press moves it on.
   */
  async function move(index: number, by: -1 | 1, dir: 'up' | 'down') {
    const from = attacks[index]?.row;
    const to = attacks[index + by]?.row;
    if (from === undefined || to === undefined) return;
    moving = true;
    try {
      await leaveBox();
      await onmove(from, to);
    } finally {
      moving = false;
    }
    await tick();
    const target = list?.querySelector<HTMLButtonElement>(`[data-row="${to}"] button.${dir}`);
    // At the end of the list that arrow is off: the other one keeps the focus in the row.
    (target && !target.disabled
      ? target
      : list?.querySelector<HTMLButtonElement>(`[data-row="${to}"] .arrows button:not(:disabled)`)
    )?.focus();
  }

  /** "+ Own attack": a name in the first empty row; MPMB keeps a name it doesn't know as typed. */
  async function addOwn() {
    if (emptyRow === null) return;
    const row = emptyRow;
    change(nameSteps(fields, row, t.attackEditOwnName));
    await tick();
    const input = list?.querySelector<HTMLInputElement>(`[data-row="${row}"] input.name`);
    input?.focus();
    input?.select();
  }

  async function done() {
    await leaveBox();
    ondone();
  }
</script>

<p class="hint">{t.attackEditHint}</p>
<ol class="rows" bind:this={list}>
  {#each attacks as attack, i (attack.row)}
    {const hitProblem = $derived(problems[`${attack.row}-hit`] ?? null)}
    {const damageProblem = $derived(problems[`${attack.row}-damage`] ?? null)}
    <li class="row" data-row={attack.row}>
      <div class="arrows">
        <button
          type="button"
          class="boxed up"
          aria-label={fill(t.attackEditUp, { name: attack.name })}
          title={fill(t.attackEditUp, { name: attack.name })}
          disabled={disabled || moving || i === 0}
          onclick={() => void move(i, -1, 'up')}
        >
          ↑
        </button>
        <button
          type="button"
          class="boxed down"
          aria-label={fill(t.attackEditDown, { name: attack.name })}
          title={fill(t.attackEditDown, { name: attack.name })}
          disabled={disabled || moving || i === attacks.length - 1}
          onclick={() => void move(i, 1, 'down')}
        >
          ↓
        </button>
      </div>
      <div class="boxes">
        <label class="box name-box">
          {t.attackEditName}<input
            class="name"
            {disabled}
            {@attach appliesOnLeaving(
              () => attack.name,
              (typed) => applyName(attack.row, typed),
            )}
          />
        </label>
        <label class="box">
          {isDc(attack) ? t.attackSetupDcBonus : t.attackSetupHitBonus}{#if attack.toHit}<input
              inputmode="text"
              aria-invalid={hitProblem ? 'true' : undefined}
              {disabled}
              {@attach appliesOnLeaving(
                () => attack.toHit,
                (typed) => applyNumber(attack.row, 'hit', typed),
              )}
            />{:else}<span class="plain">—</span>{/if}
        </label>
        <label class="box">
          {t.attackSetupDamageBonus}{#if damageTypable(fields, attack.row)}<input
              aria-invalid={damageProblem ? 'true' : undefined}
              {disabled}
              {@attach appliesOnLeaving(
                () => attack.damage,
                (typed) => applyNumber(attack.row, 'damage', typed),
              )}
            />{:else}<span class="plain" title={t.attackEditWords}>{attack.damage}</span>{/if}
        </label>
      </div>
      <p class="line">
        <span>{lineOf(attack)}</span>
        <AttackSetup row={attack.row} name={attack.name} {fields} {disabled} onset={onsetup} {change} {t} />
      </p>
      {#if hitProblem || damageProblem}
        <p class="problem" role="alert">{problemText(hitProblem ?? damageProblem)}</p>
      {/if}
    </li>
  {/each}
</ol>
<div class="foot">
  {#if emptyRow !== null}
    <button type="button" class="own plus flush" {disabled} onclick={() => void addOwn()}>{t.attackEditOwn}</button>
  {/if}
  <button type="button" class="primary done" onclick={() => void done()}>{t.attackEditDone}</button>
</div>

<style>
  .hint {
    margin: 0 0 0.5rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .rows {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .row {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.375rem 0.75rem;
    padding: 0.75rem 0;
    border-top: 1px solid var(--line);
  }

  .row:first-child {
    padding-top: 0.25rem;
    border-top: 0;
  }

  .arrows {
    grid-row: span 3;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .arrows button {
    min-width: var(--tap);
    min-height: var(--tap);
    padding: 0;
    font-size: 1.125rem;
  }

  .boxes {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1.3fr);
    gap: 0.5rem;
  }

  .box {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    min-width: 0;
    color: var(--ink-muted);
    font-size: 0.8125rem;
    font-weight: 600;
  }

  /* 1rem: phones zoom in on smaller text in a box and stay zoomed. */
  .box input {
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
    font-weight: 700;
  }

  .box input[aria-invalid='true'] {
    border-color: var(--danger);
  }

  .plain {
    display: flex;
    align-items: center;
    min-height: var(--tap);
    color: var(--ink);
    font-size: 1rem;
    font-weight: 700;
  }

  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.5rem;
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.8125rem;
  }

  .problem {
    grid-column: 2;
    margin: 0;
    color: var(--danger);
    font-size: 0.875rem;
    font-weight: 600;
  }

  .foot {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.5rem;
    padding-top: 0.5rem;
    border-top: 1px solid var(--line);
  }

  .foot button {
    min-height: var(--tap);
  }

  /* Phones: the name gets a line of its own, to hit and damage share the next. */
  @media (max-width: 600px) {
    .boxes {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    }

    .name-box {
      grid-column: 1 / -1;
    }
  }
</style>
