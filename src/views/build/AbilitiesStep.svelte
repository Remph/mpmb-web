<!--
  Build step 4: the ability scores. One row per ability with MPMB's columns: the base score (made by the standard
  array, point buy or typed in), the background's +2/+1, feats & level-ups, magic (read only: it comes from the magic
  items) and the total. Every change goes into MPMB's own columns through its Ability Scores dialog, which the app
  answers, so MPMB adds them up as always. With the homebrew switch "background boosts anywhere" the background's bonus
  may go to any ability.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import {
    POINT_BUDGET,
    STANDARD_ARRAY,
    backgroundBonusOf,
    backgroundColumn,
    backgroundDone,
    bonusOf,
    canLower,
    canRaise,
    changesOf,
    methodOf,
    modifierOf,
    pickArray,
    pointsUsed,
    stepBonus,
    tapBackground,
    toArray,
    toPoints,
    totalsOf,
    typedScore,
    withColumn,
    withScore,
    POINT_MIN,
  } from '../../build/abilities.ts';
  import type { Method } from '../../build/abilities.ts';
  import {
    freeCanPick,
    freeColumnFor,
    freeDone,
    freeModeOf,
    tapFreeOne,
  } from '../../homebrew/background-anywhere/bonus.ts';
  import type { FreeMode } from '../../homebrew/background-anywhere/bonus.ts';
  import { backgroundAnywhere } from '../../homebrew/background-anywhere/rule.ts';
  import { ruleTexts } from '../../homebrew/house-rule.ts';
  import { homebrew } from '../../homebrew/switches.svelte.ts';
  import type { BuilderInfo } from '../../engine/builder.ts';
  import type { ScoreChange, ScoreColumn } from '../../engine/scores.ts';
  import { counted, fill } from '../../i18n.ts';
  import { signed } from '../../signed.ts';
  import type { Texts } from '../../i18n.ts';
  import type { Step } from '../../session.svelte.ts';
  import { appliesOnLeaving, typing } from '../../typed.svelte.ts';

  interface Props {
    info: BuilderInfo;
    disabled: boolean;
    change: (steps: Step[]) => void;
    setScores: (changes: ScoreChange[]) => Promise<void>;
    /** Runs MPMB's dialog with the columns as they are, so that it writes their totals onto the sheet. */
    addUp: () => Promise<void>;
    t: Texts;
    /**
     * In the guide for new players: the feats & level-ups column hides while it adds nothing,
     * and its card above has the step's title already.
     */
    guided?: boolean;
  }

  let { info, disabled, change, setScores, addUp, t, guided = false }: Props = $props();

  /**
   * Columns written but not yet read back from MPMB: shown meanwhile, so quick taps count from them. Raw
   * state (always replaced, never changed in place), so the numbers can go to the worker as they are.
   */
  let pending: ScoreColumn[] | null = $state.raw(null);
  /**
   * Taps in quick succession go to MPMB as one change, a moment after the last one: one run of its dialog
   * (and of any reminder it shows, like the hit points one) instead of one per tap.
   */
  const BATCH_MS = 600;
  // Plain variables, not state: the effect below must run only when fresh info arrives.
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sending = 0;
  $effect(() => {
    void info;
    // A reading taken while changes are still waiting or on their way doesn't have them yet: keep showing
    // the pending columns, or the next tap would start from the older numbers and undo the ones before.
    if (timer === undefined && sending === 0) pending = null;
  });

  /** What stands for the waiting changes in `typing`: the browser's Back sends them before the character closes. */
  const batch = {};
  /** What waits to go out. Not read back from `pending`: while the step goes away, state still gives its old value. */
  let latest: ScoreColumn[] | undefined;
  let gone = false;

  function send(next: ScoreColumn[]) {
    clearTimeout(timer);
    timer = undefined;
    latest = undefined;
    typing.dropLeaving(batch);
    const changes = changesOf(info.scores.columns, next);
    if (!changes.length) return;
    sending += 1;
    void setScores(changes).finally(() => {
      sending -= 1;
    });
  }

  // Leaving the step (or the Build screen) sends what is still waiting.
  $effect(() => () => {
    gone = true;
    if (latest) send(latest);
  });
  const columns = $derived(pending ?? info.scores.columns);
  const columnScores = (type: string): number[] | undefined => columns.filter((c) => c.type === type)[0]?.scores;
  const base = $derived(columnScores('base') ?? Array.from({ length: 6 }, () => POINT_MIN));
  const backgroundCol = $derived(columnScores('background'));
  const bonus = $derived(bonusOf(columns));
  // A new player at level 1 has nothing in it yet; without it the table fits a phone (no sideways scrolling).
  const lean = $derived(guided && bonus.every((b) => b === 0));
  // What the columns add up to. After some changes (a new background resets its column) MPMB waits for
  // its dialog before it writes the totals, so the sheet can still show older ones: then the page says so.
  const totals = $derived(totalsOf(columns, info.scores.ongoing));
  const stale = $derived(!pending && totals.some((n, i) => n !== info.scores.totals[i]));

  /** The way the player picked in this visit; otherwise how the scores look made. */
  let picked = $state<Method | null>(null);
  const method = $derived<Method>(picked ?? methodOf(base));
  const used = $derived(pointsUsed(base));

  const background = $derived(info.origins.backgrounds.filter((b) => b.key === info.origins.background.key)[0]);
  const ALL_ABILITIES = [0, 1, 2, 3, 4, 5];
  // The house rule lets the bonus go to any ability; MPMB's own dialog takes any number in its column anyway.
  const anywhere = $derived(homebrew.switches.bgAnywhere);
  const own = $derived(ruleTexts(backgroundAnywhere, t));
  // A background without abilities MPMB can read (an older add-on) lets the bonus go anywhere too.
  const allowed = $derived(!anywhere && background?.abilities.length ? background.abilities : ALL_ABILITIES);
  const bgBonus = $derived(backgroundCol ? backgroundBonusOf(backgroundCol, allowed) : null);
  /**
   * With the house rule, "+2 and +1" or "three +1": the column says which when it can (a +2, or two +1s),
   * otherwise the one the player picked in this visit, else "+2 and +1".
   */
  let pickedMode = $state<FreeMode | null>(null);
  const freeMode = $derived<FreeMode>((backgroundCol && freeModeOf(backgroundCol)) || pickedMode || 'split');
  const three = $derived(anywhere && freeMode === 'three');
  const bgDone = $derived(anywhere ? !!backgroundCol && freeDone(backgroundCol) : !!bgBonus && backgroundDone(bgBonus));

  const names = $derived([t.abilityStr, t.abilityDex, t.abilityCon, t.abilityInt, t.abilityWis, t.abilityCha]);
  const shorts = $derived([t.shortStr, t.shortDex, t.shortCon, t.shortInt, t.shortWis, t.shortCha]);
  // 0 is "no change" here, as in the boost columns, so it shows without a sign.
  const signedOrZero = (n: number): string => signed(n, { zero: '0' });

  function write(next: ScoreColumn[]) {
    // A typed score's box goes after the step itself: nothing would send it later.
    if (gone) return send(next);
    pending = next;
    latest = next;
    clearTimeout(timer);
    timer = setTimeout(() => send(next), BATCH_MS);
    typing.addLeaving(batch, () => send(next));
  }

  const writeBase = (scores: number[]) => write(withColumn(columns, 'base', scores));

  /** A typed score. The box then shows the score there is, also when the text gave the same one or none. */
  function typeBase(ability: number, text: string): boolean {
    const old = base[ability] ?? POINT_MIN;
    const score = typedScore(text, old);
    if (score === old) return false;
    writeBase(withScore(base, ability, score));
    return true;
  }

  /**
   * One rule for picking: numbers change the sheet as you tap, so there is no "Put them
   * on the sheet" to press. When the sheet's totals lag behind the columns (a new background resets its column and
   * MPMB waits for its dialog), the step runs MPMB's dialog itself, once for each reading: should the totals still
   * lag after that (a sheet MPMB won't total), the old bar comes back with its button instead of a loop.
   */
  const lag = $derived(stale ? JSON.stringify([info.scores.columns, info.scores.totals]) : '');
  /**
   * The lag the step last ran MPMB's dialog for, and the reading on screen once that run was over (null while it
   * runs: MPMB may wait for the player, its hit points reminder). Raw: `info` is compared by identity.
   */
  let tried = $state.raw<{ lag: string; after: BuilderInfo | null } | null>(null);
  // Stuck: a newer reading than the one at the end of the run still lags the same way, so the run changed nothing.
  const stuck = $derived(stale && (disabled || (tried?.lag === lag && tried.after !== null && tried.after !== info)));
  $effect(() => {
    if (!lag || disabled || tried?.lag === lag) return;
    // addUp() reads and writes the session's state: untracked, so only a new reading of the sheet runs this again.
    untrack(() => {
      const run = { lag, after: null };
      tried = run;
      void addUp().finally(() => {
        if (tried === run) tried = { lag, after: untrack(() => info) };
      });
    });
  });

  function setMethod(next: Method) {
    // On an iPad the tap leaves the cursor in the box: a score typed there comes before the change, not on top of it.
    typing.flush();
    picked = next;
    if (next === 'array' && methodOf(base) !== 'array') writeBase(toArray(base));
    if (next === 'points') {
      const clamped = toPoints(base);
      if (clamped.some((n, i) => n !== base[i])) writeBase(clamped);
    }
  }

  function tapBg(ability: number, amount: 1 | 2) {
    if (!bgBonus) return;
    write(withColumn(columns, 'background', backgroundColumn(tapBackground(bgBonus, ability, amount), allowed)));
  }

  function setFreeMode(next: FreeMode) {
    pickedMode = next;
    if (!backgroundCol || next === freeMode) return;
    write(withColumn(columns, 'background', freeColumnFor(backgroundCol, next)));
  }

  function tapOne(ability: number) {
    // The mode may have come from the column (after a reload): giving +1s back until only one is left makes the
    // column ambiguous, and without this the step would jump to "+2 and +1" under the player's finger.
    pickedMode = 'three';
    if (backgroundCol) write(withColumn(columns, 'background', tapFreeOne(backgroundCol, ability)));
  }

  function allThree() {
    write(withColumn(columns, 'background', backgroundColumn({ plus2: null, plus1: null, allThree: true }, allowed)));
  }

  const holderOf = (value: number, ability: number): number => base.findIndex((n, i) => n === value && i !== ability);
</script>

<section class="card">
  <header class="head">
    <div>
      {#if !guided}<h2>{t.buildAbilities}</h2>{/if}
      <p>
        {t.buildScoresLine}{#if method === 'points' && used !== null}{' · '}<span class={{ over: used > POINT_BUDGET }}>
            {used > POINT_BUDGET
              ? counted(t.buildPointsOverOne, t.buildPointsOver, used - POINT_BUDGET)
              : fill(t.buildPointsLeft, { left: POINT_BUDGET - used, budget: POINT_BUDGET })}
          </span>{/if}
      </p>
    </div>
    <div class="seg" role="group" aria-label={t.buildMethod}>
      {#each [['array', t.buildMethodArray], ['points', t.buildMethodPoints], ['typed', t.buildMethodTyped]] as [key, label] (key)}
        <button type="button" aria-pressed={method === key} {disabled} onclick={() => setMethod(key as Method)}>
          {label}
        </button>
      {/each}
    </div>
  </header>

  <div class="tiles">
    {#each shorts as short, i (short)}
      <div class="tile">
        <span class="abbr">{short}</span>
        <b>{totals[i]}</b>
        <span class="mod">{signedOrZero(modifierOf(totals[i] ?? 0))}</span>
      </div>
    {/each}
  </div>

  {#if stuck}
    <div class="stale">
      <span>{t.buildScoresStale}</span>
      <button type="button" class="primary" {disabled} onclick={() => void addUp()}>{t.buildScoresApply}</button>
    </div>
  {:else}
    <p class="live">{t.buildScoresLive}</p>
  {/if}

  <div class={['table', { lean, points: method === 'points' }]} role="table" aria-label={t.buildAbilities}>
    <div class="row header" role="row">
      <span role="columnheader">{t.buildColAbility}</span>
      <span role="columnheader" class="c">{t.buildColBase}</span>
      <span role="columnheader">{t.buildBackground}</span>
      <span role="columnheader" class="c bonus">{t.buildColBonus}</span>
      <span role="columnheader" class="magic">{t.buildColMagic}</span>
      <span role="columnheader" class="r">{t.buildColTotal}</span>
    </div>
    {#each names as name, i (name)}
      <div class="row" role="row">
        <span role="rowheader" class="name">
          <span class="long">{name}</span><span class="short" aria-hidden="true">{shorts[i]}</span>
        </span>
        <span role="cell" class="c base">
          {#if method === 'array'}
            <select
              aria-label={fill(t.buildBaseOf, { ability: name })}
              value={base[i]}
              {disabled}
              onchange={(e) => writeBase(pickArray(base, i, Number(e.currentTarget.value)))}
            >
              {#if !STANDARD_ARRAY.includes(base[i] ?? 0)}<option value={base[i]}>{base[i]}</option>{/if}
              {#each STANDARD_ARRAY as value (value)}
                <option {value}>
                  {holderOf(value, i) === -1
                    ? value
                    : fill(t.buildArrayHeld, { value, ability: shorts[holderOf(value, i)] ?? '' })}
                </option>
              {/each}
            </select>
          {:else if method === 'points'}
            <span class="stepper">
              <button
                type="button"
                class="boxed"
                aria-label={fill(t.buildScoreDown, { ability: name })}
                disabled={disabled || (base[i] ?? 0) <= POINT_MIN}
                onclick={() => writeBase(withScore(base, i, (base[i] ?? 0) - 1))}
              >
                −
              </button>
              <b>{base[i]}</b>
              <button
                type="button"
                class="boxed"
                aria-label={fill(t.buildScoreUp, { ability: name })}
                disabled={disabled || !canRaise(base, i)}
                onclick={() => writeBase(withScore(base, i, (base[i] ?? 0) + 1))}
              >
                +
              </button>
            </span>
          {:else}
            <input
              type="text"
              inputmode="numeric"
              aria-label={fill(t.buildBaseOf, { ability: name })}
              {disabled}
              {@attach appliesOnLeaving(
                () => String(base[i] ?? ''),
                (typed) => typeBase(i, typed),
              )}
            />
          {/if}
        </span>
        <span role="cell" class="bg">
          {#if three && backgroundCol && background}
            <!-- Three +1 on any abilities: one chip per row; a fourth waits until one is given back. -->
            <button
              type="button"
              class="chip"
              aria-pressed={backgroundCol[i] === 1}
              aria-label={fill(t.buildBgBonus, { ability: name, n: 1 })}
              disabled={disabled || !freeCanPick(backgroundCol, i)}
              onclick={() => tapOne(i)}
            >
              +1
            </button>
          {:else if bgBonus && background && allowed.includes(i)}
            {#each [2, 1] as amount (amount)}
              <button
                type="button"
                class="chip"
                aria-pressed={bgBonus.allThree ? amount === 1 : (amount === 2 ? bgBonus.plus2 : bgBonus.plus1) === i}
                aria-label={fill(t.buildBgBonus, { ability: name, n: amount })}
                {disabled}
                onclick={() => tapBg(i, amount as 1 | 2)}
              >
                +{amount}
              </button>
            {/each}
          {:else if backgroundCol?.[i]}
            <span class="fixed">{signedOrZero(backgroundCol[i] ?? 0)}</span>
          {:else}
            <span class="dash">–</span>
          {/if}
        </span>
        <span role="cell" class="c bonus">
          <span class="stepper">
            <button
              type="button"
              class="boxed"
              aria-label={fill(t.buildScoreDown, { ability: `${name} (${t.buildColBonus})` })}
              disabled={disabled || !canLower(columns, i)}
              onclick={() => write(stepBonus(columns, i, -1))}
            >
              −
            </button>
            <b>{signedOrZero(bonus[i] ?? 0)}</b>
            <button
              type="button"
              class="boxed"
              aria-label={fill(t.buildScoreUp, { ability: `${name} (${t.buildColBonus})` })}
              {disabled}
              onclick={() => write(stepBonus(columns, i, 1))}
            >
              +
            </button>
          </span>
        </span>
        <span role="cell" class={['magic', { none: !info.scores.magic[i] }]} lang="en">
          {info.scores.magic[i] || '–'}
        </span>
        <span role="cell" class="r total">{totals[i]}</span>
      </div>
    {/each}
  </div>

  <div class="notes">
    {#if background && bgBonus}
      <p>
        <b>{background.name}:</b> <span lang="en">{background.scoresText}</span>
        {#if bgDone}<span class="done">{t.buildBgDone}</span>{:else}<span class="open">{t.buildBgOpen}</span>{/if}
        {#if !anywhere && allowed.length === 3 && !bgBonus.allThree}
          <button type="button" class="quiet all" {disabled} onclick={allThree}>{t.buildAllThree}</button>
        {/if}
      </p>
      {#if anywhere}
        <div class="anywhere">
          <span class="tag">{own.tag}</span>
          <div class="seg" role="group" aria-label={own.modes}>
            {#each [['split', own.split], ['three', own.three]] as [key, label] (key)}
              <button
                type="button"
                aria-pressed={freeMode === key}
                {disabled}
                onclick={() => setFreeMode(key as FreeMode)}
              >
                {label}
              </button>
            {/each}
          </div>
        </div>
      {/if}
    {:else}
      <p>{t.buildNoBackgroundYet}</p>
    {/if}
    {#each info.scores.improvements as imp (imp.name)}
      <p>
        {fill(counted(t.buildImprovementsOne, t.buildImprovements, imp.count), {
          class: imp.name,
          level: imp.level,
          count: imp.count,
        })}
      </p>
    {/each}
    <div class="more">
      <span>{t.buildScoresMore}</span>
      <button type="button" {disabled} onclick={() => change([{ click: 'Ability Scores Button' }])}>
        {t.buildOpenScores}
      </button>
    </div>
  </div>
</section>

<style>
  .card {
    min-width: 0;
    padding: 1rem 1.25rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    margin-bottom: 1rem;
  }

  h2 {
    margin: 0;
    font-size: 1.5rem;
    font-weight: 800;
  }

  .head p {
    margin: 0.125rem 0 0;
    color: var(--ink-muted);
  }

  .over {
    color: var(--danger);
    font-weight: 700;
  }

  /*
   * Equal segments, each label centred in its own: with each button as wide as its text, German "Standardreihe" filled
   * its segment edge to edge and the three looked off centre; at 320-360 px the switch was cut off (overflow hidden).
   * A German label that can't fit breaks at its soft hyphen (i18n: "Standard-reihe"; the browser's own hyphenation
   * made "Standar-dreihe").
   */
  .seg {
    display: inline-grid;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;
    max-width: 100%;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
  }

  .seg button {
    padding: 0.25rem 0.75rem;
    border: 0;
    border-radius: 0;
    color: var(--ink-muted);
    font-weight: 600;
    line-height: 1.2;
    text-align: center;
    hyphens: manual;
    overflow-wrap: break-word;
  }

  .seg button + button {
    border-left: 1px solid var(--line);
  }

  .seg button[aria-pressed='true'] {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .tiles {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 0.5rem;
    margin-bottom: 1rem;
  }

  .tile {
    display: grid;
    justify-items: center;
    padding: 0.375rem 0.25rem;
    border: 1px solid var(--line);
    border-radius: 0.625rem;
    line-height: 1.2;
  }

  .tile b {
    font-size: 1.5rem;
    font-weight: 800;
  }

  .abbr,
  .mod {
    color: var(--ink-muted);
    font-size: 0.8125rem;
    font-weight: 700;
  }

  /* One grid per row with the same columns, so the table lines up and can rearrange on narrow screens. */
  .row {
    display: grid;
    grid-template-columns: minmax(6.5rem, 1fr) 8rem 6rem 8rem minmax(6rem, 1.2fr) 3rem;
    gap: 0.5rem;
    align-items: center;
    min-height: 52px;
    padding: 0.25rem 0;
    border-top: 1px solid var(--line);
  }

  .row.header {
    min-height: 0;
    border-top: 0;
    color: var(--ink-muted);
    font-size: 0.8125rem;
    font-weight: 700;
  }

  .c {
    display: flex;
    justify-content: center;
  }

  .r {
    text-align: right;
  }

  .total {
    font-size: 1.125rem;
    font-weight: 800;
  }

  .magic {
    min-width: 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .stepper {
    display: inline-flex;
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

  .stepper b {
    min-width: 2rem;
    text-align: center;
  }

  select,
  input {
    width: 6.5rem;
    min-height: var(--tap);
    padding: 0 0.5rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--paper);
    color: var(--ink);
    font: inherit;
    font-weight: 700;
    text-align: center;
  }

  .bg {
    display: flex;
    gap: 0.375rem;
  }

  .chip {
    padding: 0 0.5rem;
    color: var(--ink-muted);
  }

  .chip[aria-pressed='true'] {
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 700;
  }

  .dash,
  .fixed {
    color: var(--ink-muted);
  }

  .stale {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    margin-bottom: 1rem;
    padding: 0.5rem 0.5rem 0.5rem 1rem;
    border: 1px solid var(--accent);
    border-radius: 0.75rem;
  }

  /* The rule for this step, in one line: what you tap is on the sheet. */
  .live {
    display: flex;
    /* The tick on the first line when the line wraps (German on a phone), not between the two. */
    align-items: baseline;
    gap: 0.5rem;
    margin: 0 0 1rem;
    color: var(--ink-muted);
  }

  .live::before {
    content: '✓';
    color: var(--ok);
    font-weight: 800;
  }

  .notes {
    margin-top: 1rem;
    padding: 0.75rem 1rem;
    border-radius: 0.75rem;
    background: var(--accent-soft);
  }

  .notes p {
    margin: 0 0 0.375rem;
  }

  .done {
    color: var(--ok);
    font-weight: 700;
  }

  .open {
    color: var(--danger);
    font-weight: 700;
  }

  .all {
    margin-left: 0.25rem;
  }

  .anywhere {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
    margin: 0.5rem 0 0.75rem;
  }

  .tag {
    padding: 0.125rem 0.5rem;
    border-radius: 0.375rem;
    background: var(--surface);
    color: var(--accent);
    font-size: 0.8125rem;
    font-weight: 700;
  }

  .anywhere .seg {
    background: var(--surface);
  }

  .more {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    margin-top: 0.5rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .short {
    display: none;
  }

  /* iPad upright (the step is about 520 px wide): short names, and magic under the row when there is any. */
  @media (max-width: 999px) {
    .row {
      grid-template-columns: minmax(2.75rem, 1fr) 8rem 6rem 8rem 2.5rem;
    }

    .long {
      display: none;
    }

    .short {
      display: inline;
      font-weight: 700;
    }

    /* After the total (order), so the total stays on the row's first line. */
    .row .magic {
      grid-column: 1 / -1;
      order: 1;
      margin-top: -0.25rem;
    }

    .row.header .magic,
    .row .magic.none {
      display: none;
    }

    .tiles {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  /*
   * On a phone the table keeps its columns and scrolls sideways inside its card: anything wider than the screen would
   * make the whole page scroll sideways, and Chrome on Android then zooms the page out and keeps it that way. 29.25
   * rem is the columns above plus their gaps.
   */
  @media (max-width: 699px) {
    .table {
      overflow-x: auto;
    }

    /* On a phone the switch has a line of its own (the header wraps): three equal thirds of the card. */
    .head .seg {
      display: grid;
      width: 100%;
    }

    .head .seg button {
      padding-inline: 0.25rem;
    }

    .row {
      min-width: 29.25rem;
    }
  }

  /* The guide without feats yet: the same rows minus the feats & level-ups column (and its gap). */
  .lean .bonus {
    display: none;
  }

  .lean .row {
    grid-template-columns: minmax(6.5rem, 1fr) 8rem 6rem minmax(6rem, 1.2fr) 3rem;
  }

  @media (max-width: 999px) {
    .lean .row {
      grid-template-columns: minmax(2.75rem, 1fr) 8rem 6rem 2.5rem;
    }
  }

  /*
   * Phones: the name and the base select give way first (6 rem holds the two +2/+1 chips; the total takes the
   * width of its header, "Gesamt" in German), so the rows fit the card from a 360 px phone up; narrower, the
   * table still scrolls inside its card as above.
   */
  @media (max-width: 699px) {
    .lean .row {
      min-width: 0;
      grid-template-columns: minmax(2.5rem, 1fr) minmax(4.5rem, 8rem) 6rem minmax(2.5rem, auto);
    }

    .lean select,
    .lean input {
      width: 100%;
      max-width: 6.5rem;
    }

    /* Point buy's stepper (7.625 rem) can't give way: below about 380 px the table scrolls inside again. */
    .lean.points .row {
      min-width: 20.25rem;
    }
  }
</style>
