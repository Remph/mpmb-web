<!--
  Build step 1: name, classes and levels. It replaces MPMB's Class Selection dialog: one row per class, each change
  written to MPMB's "Class and Levels" field, which MPMB reads as if the player had typed it.
-->
<script lang="ts">
  import {
    addClass,
    classFieldText,
    meetsPrereqs,
    nextLevelXp,
    parseLevel,
    removeClass,
    rowsOf,
    setClass,
    setLevel,
    setSubclass,
    totalLevel,
    MAX_LEVEL,
  } from '../../build/classes.ts';
  import type { ClassRow } from '../../build/classes.ts';
  import type { BuilderInfo } from '../../engine/builder.ts';
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import { ABILITIES, numberOf, shown, valueOf } from '../../play/read.ts';
  import type { Step } from '../../session.svelte.ts';
  import { appliesOnLeaving, savesTyped, typing } from '../../typed.svelte.ts';
  import type { FieldViews } from '../../worker/views.ts';
  import { addExperienceSteps } from '../../play/experience.ts';
  import NumberPad from '../play/NumberPad.svelte';
  import PickList from './PickList.svelte';

  interface Props {
    info: BuilderInfo;
    fields: FieldViews;
    disabled: boolean;
    change: (steps: Step[]) => void;
    onlevelup: () => void;
    /** Asks the player before a class is removed (true: remove it). */
    confirmRemove: (name: string, first: boolean) => Promise<boolean>;
    /**
     * The guide for new players is on: no Level up, no second class, no hit points or experience cards. A first
     * character needs one class at the level the DM names, and Level up is for later.
     */
    guided?: boolean;
    t: Texts;
  }

  let { info, fields, disabled, change, onlevelup, confirmRemove, guided = false, t }: Props = $props();

  const name = $derived(valueOf(fields, 'PC Name'));
  function rename(text: string) {
    if (text.trim() !== name) change([{ edit: 'PC Name', text }]);
  }

  /** Rows written but not yet read back from MPMB: shown meanwhile, so quick taps count from them. */
  let pending: ClassRow[] | null = $state(null);
  $effect(() => {
    // Fresh information from the sheet replaces what was waiting.
    void info;
    pending = null;
  });
  const rows = $derived(pending ?? rowsOf(info.known));
  const level = $derived(totalLevel(rows));
  const scores = $derived(Object.fromEntries(ABILITIES.map((a) => [a, numberOf(fields, a)])));
  const xp = $derived(numberOf(fields, 'Total Experience') ?? 0);
  const nextXp = $derived(nextLevelXp(level, info.xpTable));
  const proficiency = $derived(shown(fields, 'Proficiency Bonus'));

  let picking: { kind: 'class' | 'subclass' | 'add'; index: number } | null = $state(null);
  /**
   * The number pad for experience points. MPMB's button adds what its "Add Experience" box holds and
   * does nothing while it is empty, so the pad asks first (the same as in the play view).
   */
  let addingXp = $state(false);
  const XP_DIGITS = 6;

  const classInfo = (key: string) => info.classes.filter((c) => c.key === key)[0];

  function write(next: ClassRow[]) {
    pending = next;
    change([{ edit: 'Class and Levels', text: classFieldText(next, info.classes) }]);
  }

  /**
   * A level typed into a row's box. MPMB's own limits apply (setLevel: 1 up to what the total of 20
   * leaves); the box shows the level that was written, or the old one for text that is no level.
   */
  function typeLevel(index: number, text: string): boolean {
    const wanted = parseLevel(text);
    const row = rows[index];
    if (!row || wanted === null) return false;
    const next = setLevel(rows, index, wanted);
    // The same level, or already at the limit (25 typed at 18 of 20): nothing to write, so MPMB isn't asked to redo
    // the class.
    if (next[index]?.level === row.level) return false;
    write(next);
    return true;
  }

  /** − and +. On an iPad the tap leaves the cursor in the box: the step counts from a level just typed there. */
  function stepLevel(index: number, by: -1 | 1) {
    typing.flush();
    const row = rows[index];
    if (row) write(setLevel(rows, index, row.level + by));
  }

  async function remove(index: number) {
    const row = rows[index];
    if (!row || !(await confirmRemove(classInfo(row.key)?.name ?? row.key, index === 0 && rows.length > 1))) return;
    // The rows may have changed while the question was open: remove the class by its key.
    const now = rows.findIndex((r) => r.key === row.key);
    if (now >= 0) write(removeClass(rows, now));
  }

  function prereqNote(key: string): string {
    const text = classInfo(key)?.prereqs ?? '';
    const met = meetsPrereqs(text, scores);
    if (!text) return '';
    return `${fill(t.buildNeeds, { what: text })} ${met === false ? t.buildNotMet : met ? '✓' : ''}`.trim();
  }

  function note(row: ClassRow, index: number): string {
    const die = classInfo(row.key)?.die;
    return [
      index === 0 ? t.buildFirstClass : '',
      die ? fill(t.buildHitDie, { die }) : '',
      // Prerequisites matter only for multiclassing.
      rows.length > 1 ? prereqNote(row.key) : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }

  const pickOptions = $derived.by(() => {
    if (!picking) return [];
    if (picking.kind === 'subclass') {
      const cls = classInfo(rows[picking.index]?.key ?? '');
      return [
        { value: '', label: t.buildNoSubclass },
        ...(cls?.subclasses ?? []).map((s) => ({ value: s.key, label: s.name, source: s.source })),
      ];
    }
    const index = picking.index;
    const taken = rows.filter((_, i) => i !== index).map((r) => r.key);
    // The needs are the multiclass entry rules: on the only class they read as "a Barbarian needs Strength 13"
    // so they show only when another class stays beside the one picked.
    const multiclass = taken.length > 0;
    return info.classes
      .filter((c) => !taken.includes(c.key))
      .map((c) => ({
        value: c.key,
        label: c.name,
        line: [fill(t.buildHitDie, { die: c.die }), multiclass && c.prereqs && fill(t.buildNeeds, { what: c.prereqs })]
          .filter(Boolean)
          .join(' · '),
        source: c.source,
      }));
  });

  function picked(value: string) {
    const p = picking;
    picking = null;
    if (!p) return;
    if (p.kind === 'add') write(addClass(rows, value));
    else if (p.kind === 'class') write(setClass(rows, p.index, value));
    else write(setSubclass(rows, p.index, value));
  }
</script>

<section class="card">
  <label class="name">
    <span class="lbl">{t.buildName}</span>
    <input type="text" {disabled} {@attach savesTyped(() => name, rename)} />
  </label>
</section>

<section class="card classes">
  <header class="head">
    <div>
      {#if !guided}<h2>{t.buildClassTitle}</h2>{/if}
      <p>
        {[
          level ? fill(t.buildLevel, { level }) : t.buildNoClass,
          fill(t.buildXp, { xp: xp.toLocaleString(t.locale) }),
          proficiency && level ? fill(t.buildProficiency, { bonus: proficiency }) : '',
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
    </div>
    {#if rows.length && !guided}
      <button type="button" class="primary" disabled={disabled || level >= MAX_LEVEL} onclick={onlevelup}>
        {t.levelUp}
      </button>
    {/if}
  </header>

  {#each rows as row, i (row.key)}
    <div class="row">
      <div class="cls">
        <span class="lbl">{t.buildClass}</span>
        <button type="button" class="boxed pick" {disabled} onclick={() => (picking = { kind: 'class', index: i })}>
          <span>{classInfo(row.key)?.name ?? row.key}</span>
          <span class="src">{classInfo(row.key)?.source ?? ''}</span>
        </button>
      </div>
      <div class="sub">
        <span class="lbl">{t.buildSubclass}</span>
        <button type="button" class="boxed pick" {disabled} onclick={() => (picking = { kind: 'subclass', index: i })}>
          <span>
            {classInfo(row.key)?.subclasses.filter((s) => s.key === row.subclass)[0]?.name ?? t.buildNoSubclass}
          </span>
        </button>
      </div>
      <div class="lvl">
        <span class="lbl" id={`level-${i}`}>{t.buildLevelLabel}</span>
        <div class="stepper" role="group" aria-labelledby={`level-${i}`}>
          <button
            type="button"
            class="boxed"
            aria-label={t.buildLevelDown}
            disabled={disabled || row.level <= 1}
            onclick={() => stepLevel(i, -1)}
          >
            −
          </button>
          <!-- Typed too, to go from 1 to 8 in one go; − and + stay for one level at a time. -->
          <input
            type="text"
            inputmode="numeric"
            aria-labelledby={`level-${i}`}
            {disabled}
            onfocus={(e) => e.currentTarget.select()}
            onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            {@attach appliesOnLeaving(
              () => String(row.level),
              (typed) => typeLevel(i, typed),
            )}
          />
          <button
            type="button"
            class="boxed"
            aria-label={t.buildLevelUp}
            disabled={disabled || level >= MAX_LEVEL}
            onclick={() => stepLevel(i, 1)}
          >
            +
          </button>
        </div>
      </div>
      <button
        type="button"
        class="quiet remove"
        aria-label={fill(t.buildRemoveClass, { name: classInfo(row.key)?.name ?? row.key })}
        title={fill(t.buildRemoveClass, { name: classInfo(row.key)?.name ?? row.key })}
        {disabled}
        onclick={() => remove(i)}
      >
        ✕
      </button>
      {#if note(row, i)}<p class="note">{note(row, i)}</p>{/if}
    </div>
  {/each}

  {#if !guided || !rows.length}
    <button
      type="button"
      class="add flush"
      class:plus={rows.length}
      class:primary={!rows.length}
      disabled={disabled || level >= MAX_LEVEL}
      onclick={() => (picking = { kind: 'add', index: rows.length })}
    >
      {rows.length ? t.buildAddClass : t.buildChooseClass}
    </button>
  {/if}
</section>

{#if !guided}
  <div class="pair">
    <section class="card">
      <h3>{t.buildHitPoints}</h3>
      <div class="line">
        <p>
          {fill(t.buildMaxHp, { hp: shown(fields, 'HP Max') || '–' })}<br /><small>{t.buildHpHow}</small>
        </p>
        <button type="button" {disabled} onclick={() => change([{ click: 'Buttons.HP Max' }])}>{t.buildChange}</button>
      </div>
    </section>
    <section class="card">
      <h3>{t.buildExperience}</h3>
      <div class="line">
        <p>
          {fill(t.buildXp, { xp: xp.toLocaleString(t.locale) })}
          {#if nextXp !== null}<br /><small>
              {fill(t.buildNextLevelAt, { level: level + 1, xp: nextXp.toLocaleString(t.locale) })}
            </small>{/if}
        </p>
        <button type="button" {disabled} onclick={() => (addingXp = true)}>{t.buildAddXp}</button>
      </div>
    </section>
  </div>
{/if}

{#if addingXp}
  <NumberPad
    title={t.xpAddTitle}
    hint={fill(t.buildXp, { xp: xp.toLocaleString(t.locale) })}
    applyLabel={t.xpAdd}
    maxDigits={XP_DIGITS}
    onapply={(amount) => {
      addingXp = false;
      if (amount > 0) change(addExperienceSteps(amount));
    }}
    onclose={() => (addingXp = false)}
    {t}
  />
{/if}

{#if picking}
  <PickList
    title={picking.kind === 'subclass'
      ? t.buildSubclass
      : picking.kind === 'add'
        ? rows.length
          ? t.buildAddClass
          : t.buildChooseClass
        : t.buildClass}
    options={pickOptions}
    current={picking.kind === 'subclass' ? (rows[picking.index]?.subclass ?? '') : (rows[picking.index]?.key ?? '')}
    onpick={picked}
    onclose={() => (picking = null)}
    {t}
  />
{/if}

<style>
  .card {
    min-width: 0;
    padding: 1rem 1.25rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
  }

  h2 {
    margin: 0;
    font-size: 1.5rem;
    font-weight: 800;
  }

  h3 {
    margin: 0 0 0.5rem;
    font-size: 1rem;
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    margin-bottom: 1rem;
  }

  .head p {
    margin: 0.125rem 0 0;
    color: var(--ink-muted);
  }

  .lbl {
    display: block;
    margin-bottom: 0.125rem;
    color: var(--ink-muted);
    font-size: 0.8125rem;
    font-weight: 600;
  }

  .name {
    display: block;
  }

  input {
    width: 100%;
    min-height: var(--tap);
    padding: 0 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--paper);
    color: var(--ink);
    font: inherit;
    font-weight: 700;
  }

  .row {
    display: grid;
    grid-template-columns: minmax(9rem, 1.1fr) minmax(10rem, 1.4fr) auto var(--tap);
    gap: 0.5rem 0.75rem;
    align-items: end;
    padding: 0.75rem 0;
    border-top: 1px solid var(--line);
  }

  .row:first-of-type {
    padding-top: 0;
    border-top: 0;
  }

  .pick {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    text-align: left;
  }

  .pick span:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .pick::after {
    content: '▾';
    margin-left: auto;
    color: var(--ink-muted);
  }

  .src {
    flex: none;
    margin-left: auto;
    color: var(--ink-muted);
    font-size: 0.8125rem;
  }

  .stepper {
    display: flex;
    align-items: center;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
  }

  .stepper button {
    border: 0;
    background: none;
    color: var(--accent);
    font-size: 1.25rem;
  }

  .stepper input {
    width: 3.25rem;
    min-height: var(--tap);
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 0.375rem;
    background: var(--paper);
    color: var(--ink);
    font: inherit;
    font-size: 1.125rem;
    font-weight: 800;
    text-align: center;
  }

  .stepper input:focus {
    border-color: var(--accent);
    outline: none;
  }

  .remove {
    padding: 0;
  }

  .note {
    grid-column: 1 / -1;
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .add {
    margin-top: 0.5rem;
  }

  .add.primary {
    width: 100%;
  }

  .pair {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
    gap: 0.75rem;
  }

  .line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .line p {
    margin: 0;
  }

  small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  /*
   * Under 42 rem of card (iPads, and 901-980 px beside the steps' list, where four columns cut "Paladin"): class
   * and subclass side by side, the level under them.
   */
  @container (max-width: 42rem) {
    .row {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) var(--tap);
    }

    .lvl {
      grid-column: 1 / 3;
    }

    .remove {
      grid-row: 1;
      grid-column: 3;
    }
  }

  /* The rows below follow the card's own width: beside the steps' list (700-760 px) it is as narrow as on a phone. */
  .classes {
    container-type: inline-size;
  }

  /*
   * A narrow card (phones, and 700-760 px beside the steps): class and subclass each get a
   * row of their own, so the class's name and the subclass's ("Oath of Devotion") show whole instead of
   * "SRD'24 53 ▾" and "Oath o…". ✕ stays beside the class. 32 rem: two columns hold "Paladin SRD'24 53 ▾" from there.
   */
  @container (max-width: 32rem) {
    .row {
      grid-template-columns: minmax(0, 1fr) var(--tap);
    }

    .cls {
      grid-column: 1;
    }

    .sub,
    .lvl {
      grid-column: 1 / -1;
    }

    .remove {
      grid-row: 1;
      grid-column: 2;
    }
  }
</style>
