<!--
  The left column: hit points (the one bold place), the numbers checked every round, conditions and
  the two check boxes players tick during a fight. It stays on screen while the middle scrolls.
  In a Wild Shape form (`form`) the hit points stay the character's (2024 rules), and the numbers below them
  are the form's: shown as they are, since the form's page is MPMB's to work out.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import type { Step } from '../../session.svelte.ts';
  import { tick, untrack } from 'svelte';
  import { Tween } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';
  import { motionOn } from '../../motion.ts';
  import { AGAINST, ARROW, arrowOf, edgeOf, edgeWord as wordOf, isDouble } from '../../play/edge.ts';
  import type { DoubleMarks } from '../../play/edge.ts';
  import { homebrew } from '../../homebrew/switches.svelte.ts';
  import type { Edge } from '../../play/edge.ts';
  import { acFromEffects, effectOn, speedChange, speedUnit, toggle } from '../../play/effects.ts';
  import type { Effect } from '../../play/effects.ts';
  import EffectsWindow from './EffectsWindow.svelte';
  import Defences from './Defences.svelte';
  import {
    CONDITIONS,
    readConditions,
    readHitPoints,
    readNumbers,
    readRollMarks,
    readToggles,
  } from '../../play/read.ts';
  import type { Condition } from '../../play/read.ts';
  import { applyDamage, applyHealing, endRaise, maxNow, tickedDeathSaves } from '../../play/rules.ts';
  import type { FieldViews } from '../../worker/views.ts';
  import Modal from '../../popups/Modal.svelte';
  import NumberPad from './NumberPad.svelte';
  import Stepper from './Stepper.svelte';
  import EdgePopUp from './EdgePopUp.svelte';
  import { bonusOf, modeOf } from '../../dice/dice.ts';
  import { dice } from '../../play/dice.svelte.ts';
  import UltCharges from './UltCharges.svelte';
  import SpeedWindow from './SpeedWindow.svelte';
  import type { UltCharges as Ult } from '../../homebrew/ult.ts';
  import { shownTiles, statColor, statSoft } from '../../play/stat-colors.ts';
  import type { StatKind } from '../../play/stat-colors.ts';
  import type { Companion } from '../../play/companions.ts';

  interface Props {
    fields: FieldViews;
    disabled: boolean;
    change: (steps: Step[]) => void;
    /** The ult charges (homebrew), or null while their switch is off. */
    ult?: Ult | null;
    onult?: (ult: Ult) => void;
    /** The character's effects (src/play/effects.ts) and how to keep a changed list. */
    effects?: Effect[];
    /** `acEdge` only when an effect changed the "attacks against you" mark. */
    oneffects?: (effects: Effect[], acEdge?: Edge) => void;
    /** Advantage or disadvantage on attack rolls against the character (kept in the app, not the sheet). */
    acEdge?: Edge;
    onacedge?: (edge: Edge) => void;
    /** Rolls marked double (house rule, src/play/edge.ts) and how to change that. */
    doubles?: DoubleMarks;
    ondouble?: (boxes: string, edge: Edge, double: boolean) => void;
    /** A Wild Shape form shown in the companion's shape (formAsCompanion): its numbers replace the tiles. */
    form?: Companion | null;
    /**
     * Phones: the hit points become a strip that stays at the top of every tab (CharacterView makes the
     * column `display: contents`, so the strip sticks to the whole page), AC moves into it and Temp HP into the Heal
     * window. `rest` is false on tabs other than Combat: then only the strip shows.
     */
    phone?: boolean;
    rest?: boolean;
    t: Texts;
  }

  let {
    fields,
    disabled,
    change,
    ult = null,
    onult = () => {},
    effects = [],
    oneffects = () => {},
    acEdge = '',
    onacedge = () => {},
    doubles = {},
    ondouble,
    form = null,
    phone = false,
    rest = true,
    t,
  }: Props = $props();

  const hp = $derived(readHitPoints(fields));
  const numbers = $derived(readNumbers(fields));
  const conditions = $derived(readConditions(fields));
  const toggles = $derived(readToggles(fields));
  const top = $derived(maxNow(hp));
  const current = $derived(hp.current ?? top ?? 0);

  /*
   * Motion: the big number counts to its new value and the card glows once, red for damage and green
   * for healing, so everyone at the table sees that the hit points changed and by how much. Only the number on
   * screen counts; every rule still reads `current`. The first value and a device set to reduce motion jump at once.
   */
  const shownHp = new Tween(0, { duration: 450, easing: cubicOut });
  let flash: 'hurt' | 'healed' | null = $state(null);
  let flashKey = $state(0);
  let hpBefore: number | null = null;
  $effect(() => {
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
  const hpOnScreen = $derived(Math.round(shownHp.current));
  const temp = $derived(hp.temp ?? 0);
  /** The bar shows hit points of the whole maximum; a lowered part is hatched at its end. */
  const percent = (n: number): string => `${hp.max ? Math.min(100, (n / hp.max) * 100) : 0}%`;
  const lost = $derived(hp.lowered !== null && hp.max !== null ? hp.max - hp.lowered : 0);
  const raisedBy = $derived(hp.raised !== null && hp.max !== null ? hp.raised - hp.max : 0);
  /** The bar under a raised maximum: measured against the raised one, so the raise is its end. */
  const ofTop = (n: number): string => `${top ? Math.min(100, Math.max(0, (n / top) * 100)) : 0}%`;
  const dying = $derived(current === 0 || hp.deathSaves.successes > 0 || hp.deathSaves.failures > 0);

  let pad: 'damage' | 'heal' | 'temp' | null = $state(null);
  /** The damage window's switch: this hit lowers the maximum too (Life Drain). Off each time it opens. */
  let lowersMax = $state(false);
  /** The Heal window's switch: this raises the maximum too (Aid). Off each time it opens. */
  let raisesMax = $state(false);
  function openHeal() {
    raisesMax = false;
    pad = 'heal';
  }
  let picking = $state(false);

  /**
   * An empty field stays empty when the result is full health, like a fresh MPMB sheet. Not while the
   * "current maximum" box holds a raise: empty would mean full at the raised maximum then.
   */
  const hpText = (n: number, raised = hp.raised): string => (n === hp.max && raised === null ? '' : String(n));
  const tempText = (n: number): string => (n > 0 ? String(n) : '');

  function applyPad(amount: number) {
    const kind = pad;
    pad = null;
    if (kind === 'temp') return change([{ edit: 'HP Temp', text: tempText(amount) }]);
    const next = kind === 'damage' ? applyDamage(hp, amount, lowersMax) : applyHealing(hp, amount, raisesMax);
    // `raised` is left out when the raise stays as it was.
    const raised = next.raised === undefined ? hp.raised : next.raised;
    const steps: Step[] = [];
    // MPMB's "current maximum" box; the hit points get written as a number then, as empty means the full maximum.
    if (next.lowered !== hp.lowered || raised !== hp.raised)
      steps.push({ edit: 'HP Max Current', text: String(raised ?? next.lowered ?? '') });
    if (next.current !== current || ((next.lowered !== null || raised !== null) && hp.current === null))
      steps.push({ edit: 'HP Current', text: hpText(next.current, raised) });
    if (next.temp !== temp) steps.push({ edit: 'HP Temp', text: tempText(next.temp) });
    // Back above 0 hit points: the death saves start over.
    if (current === 0 && next.current > 0) steps.push(...tickedDeathSaves(fields).map((click) => ({ click })));
    change(steps);
  }

  /** End: the raise ran out early (Aid lasts 8 hours); hit points above the normal maximum go with it. */
  function endRaised() {
    const next = endRaise(hp);
    const steps: Step[] = [{ edit: 'HP Max Current', text: '' }];
    if (next.current !== current || hp.current === null)
      steps.push({ edit: 'HP Current', text: hpText(next.current, null) });
    change(steps);
  }

  /** Restore: the maximum is whole again; hit points stay where they are. */
  function restoreMax() {
    const steps: Step[] = [{ edit: 'HP Max Current', text: '' }];
    if (hp.current === null) steps.push({ edit: 'HP Current', text: hpText(current) });
    change(steps);
  }

  const conditionName = (c: Condition): string => t[`condition${c}`];
  /** Initiative's advantage or disadvantage (the PDF's "Init Adv" and "Init Dis" boxes). */
  const initiativeMark = $derived(readRollMarks(fields).initiative);
  const initiativeEdge = $derived(edgeOf(initiativeMark));
  /** MPMB's pair of boxes for initiative. */
  const INITIATIVE_BOXES = 'Init';
  const doubled = (boxes: string, e: Edge): boolean => homebrew.switches.doubleEdge && isDouble(doubles, boxes, e);
  const initiativeDouble = $derived(doubled(INITIATIVE_BOXES, initiativeEdge));
  const acDouble = $derived(doubled(AGAINST, acEdge));
  let marking = $state(false);
  /** Tapping Speed opens its window; focus goes back to the tile afterwards, as for initiative. */
  let editingSpeed = $state(false);
  let speedTile: HTMLButtonElement | undefined = $state();
  async function closeSpeed() {
    editingSpeed = false;
    await tick();
    speedTile?.focus();
  }
  let initiativeTile: HTMLButtonElement | undefined = $state();
  /** A tap rolls initiative with its mark; a value that is no number opens the pop-up as before. */
  function rollInitiative(value: string) {
    const bonus = bonusOf(value);
    if (bonus === null) return (marking = true);
    const mark = () => (marking = true);
    dice.d20(
      { title: t.initiative, bonus, mode: modeOf(initiativeEdge, initiativeDouble), mark },
      { from: initiativeTile },
    );
  }
  /** Focus goes back to the tile once the pop-up is gone (while it is open the page is inert). */
  async function closeMark() {
    marking = false;
    await tick();
    initiativeTile?.focus();
  }
  const tiles = $derived(
    shownTiles([
      { label: t.acLabel, short: t.tileAc, value: numbers.armorClass, kind: 'ac' },
      { label: t.initiative, value: numbers.initiative, kind: 'init', initiative: true },
      { label: t.speed, value: numbers.speed, kind: 'speed' },
      { label: t.proficiency, short: t.tileProficiency, value: numbers.proficiency, kind: 'prof' },
      ...numbers.spellSaveDcs.map((dc) => ({
        label: t.spellSaveDc,
        short: t.tileSpellDc,
        value: dc,
        kind: 'dc' as const,
      })),
      { label: t.passivePerception, short: t.tilePassivePerception, value: numbers.passivePerception, kind: 'pp' },
    ]),
  );
  const exhaustionText = (n: number): string => (n > 0 ? String(n) : '');
  // A form's numbers, laid out like a companion's: four tiles, then speed and senses as lines of text.
  const formTiles = $derived(
    form
      ? shownTiles([
          { label: t.acLabel, value: form.armorClass, kind: 'ac' },
          { label: t.initiative, value: form.initiative, kind: 'init' },
          { label: t.proficiency, value: form.proficiency, kind: 'prof' },
          { label: t.passivePerception, value: form.passivePerception, kind: 'pp' },
        ])
      : [],
  );
  const formLines = $derived(
    form
      ? [
          { label: t.speed, value: form.speed, kind: 'speed' as StatKind },
          { label: t.companionSenses, value: form.senses, kind: null },
        ].filter((line) => line.value !== '')
      : [],
  );

  // ---- Effects: one tap writes a feature's changes into the sheet, the next takes them out ----
  let editingEffects = $state(false);
  let effectsButton: HTMLButtonElement | undefined = $state();
  async function closeEffects() {
    editingEffects = false;
    await tick();
    effectsButton?.focus();
  }
  /** By id, from the list as it is now (see toggle in effects.ts): quick taps each see the one before. */
  function toggleEffect(id: string) {
    const { steps, effects: next, acEdge: edge } = toggle(fields, effects, id, acEdge);
    if (steps.length) change(steps);
    oneffects(next, edge !== acEdge ? edge : undefined);
  }
  /** The window's quick change: saved with the window's list, and switched on at once. */
  function switchQuickOn(list: Effect[], quick: Effect) {
    const { steps, effects: next, acEdge: edge } = toggle(fields, [...list, quick], quick.id, acEdge);
    if (steps.length) change(steps);
    oneffects(next, edge !== acEdge ? edge : undefined);
  }
  const quickOn = $derived(effects.some((e) => e.quick));
  /** The quick change in the page's language, whatever language it was made in. */
  const effectName = (effect: Effect): string => (effect.quick ? t.quickChange : effect.name);
  /** "+2"; with a locale, a decimal comma in German ("+1,5"). */
  const plus = (n: number, locale?: string): string => {
    const shown = locale ? n.toLocaleString(locale) : String(n);
    return n > 0 ? `+${shown}` : shown;
  };
  /** "Rage: AC +2, weapon attacks use Str" for the effects that are on. */
  function summary(effect: Effect): string {
    // The AC bonus in the page's language ("+INT+1"), not MPMB's field text ("Int+1").
    const ability = effect.acAbility ? `+${t[`short${effect.acAbility}`]}` : '';
    const n = effect.acNumber;
    const bonus = `${ability}${n > 0 ? `+${n}` : n < 0 ? n : ''}`;
    const unit = speedUnit(fields);
    const mark = (e: Edge): string => (e ? `${ARROW[e]} ${e === 'adv' ? t.advantage : t.disadvantage}` : '');
    const parts = [
      effect.hit ? fill(t.effectHitPart, { bonus: plus(effect.hit) }) : '',
      effect.damage ? fill(t.effectDamagePart, { bonus: plus(effect.damage) }) : '',
      bonus ? fill(t.effectAcPart, { bonus }) : '',
      effect.weaponAbility ? fill(t.effectWeaponPart, { ability: t[`short${effect.weaponAbility}`] }) : '',
      effect.speed
        ? fill(t.effectSpeedPart, { speed: `${plus(speedChange(effect.speed, unit), t.locale)} ${unit}` })
        : '',
      effect.skill ? fill(t.effectSkillPart, { skill: t[`skill${effect.skill}`] }) : '',
      effect.against ? fill(t.effectAgainstPart, { edge: mark(effect.against) }) : '',
      effect.attackEdge ? fill(t.effectAttackEdgePart, { edge: mark(effect.attackEdge) }) : '',
    ].filter(Boolean);
    return fill(t.effectSummary, { name: effectName(effect), changes: parts.join(', ') || t.effectNoChanges });
  }
  const effectsOn = $derived(effects.filter(effectOn));

  // ---- Phones: the strip and the tiles under it ----
  /** AC sits in the strip on a phone, so its tile makes way for the hit dice. */
  const acTile = $derived(tiles.find((tile) => tile.kind === 'ac'));
  const shownStatTiles = $derived(phone ? tiles.filter((tile) => tile.kind !== 'ac') : tiles);
  /** "8d10 · 2d8": what is left, in dice notation; with three classes or more only the count fits the tile. */
  const diceLeft = $derived(
    hp.hitDice.length > 2
      ? String(hp.hitDice.reduce((n, hd) => n + hd.total - hd.used, 0))
      : hp.hitDice.map((hd) => `${hd.total - hd.used}${hd.die}`).join(' · '),
  );
  let diceOpen = $state(false);
  let diceTile: HTMLButtonElement | undefined = $state();
  async function closeDice() {
    diceOpen = false;
    await tick();
    diceTile?.focus();
  }
  /** What is on right now, named under the strip, so a player who scrolled down still sees "Poisoned". */
  const activeNow = $derived([
    ...effectsOn.map((effect) => ({ name: effectName(effect), bad: false })),
    ...conditions.active.map((c) => ({ name: conditionName(c), bad: true })),
    ...(conditions.exhaustion > 0 ? [{ name: `${t.exhaustion} ${conditions.exhaustion}`, bad: true }] : []),
  ]);

  // ---- The AC tile: how enemies roll against the character ----
  let markingAc = $state(false);
  let acTileButton: HTMLButtonElement | undefined = $state();
  /** The strip's AC button on a phone, where the tile isn't drawn. */
  let acButton: HTMLButtonElement | undefined = $state();
  async function closeAcMark() {
    markingAc = false;
    await tick();
    (acTileButton ?? acButton)?.focus();
  }
  const edgeWord = (e: 'adv' | 'dis'): string => wordOf(t, e, acDouble);
  /** What the effects that are on add to the AC: a badge on the tile, named in its label and window. */
  const acEffects = $derived(acFromEffects(fields, effects, effectName));
  const acBadge = $derived(
    acEffects.bonus > 0 ? `+${acEffects.bonus}` : acEffects.bonus < 0 ? `−${-acEffects.bonus}` : '',
  );
  /** "18 (+2 from Shield of Faith)": the AC as the label and the window read it out. */
  const acSpoken = (value: string): string =>
    acBadge ? `${value}${fill(t.acFromEffects, { bonus: acBadge, names: acEffects.names.join(', ') })}` : value;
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
            onclick={() => change([{ click: `Death Save ${kind}${n}` }])}
          ></button>
        {/each}
      </span>
    {/each}
  </div>
{/snippet}

{#snippet hitDice()}
  <div class="dice">
    <span class="label">{t.hitDice}</span>
    {#each hp.hitDice as hd (hd.row)}
      <span class="die">
        <span>{hd.die}</span>
        <Stepper
          text={`${hd.total - hd.used}/${hd.total}`}
          name={`${t.hitDice} ${hd.die}`}
          canLess={hd.used < hd.total}
          canMore={hd.used > 0}
          {disabled}
          onless={() => change([{ edit: `HD${hd.row} Used`, text: String(hd.used + 1) }])}
          onmore={() => change([{ edit: `HD${hd.row} Used`, text: hd.used > 1 ? String(hd.used - 1) : '' }])}
          {t}
        />
      </span>
    {/each}
  </div>
{/snippet}

{#snippet raised()}
  <div class="lowered raised">
    <span>
      {fill(t.hpMaxRaised, { count: raisedBy })}{' '}<small>· {fill(t.hpMaxNormal, { max: hp.max ?? 0 })}</small>
    </span>
    <button type="button" {disabled} aria-label={fill(t.hpMaxEndLabel, { max: hp.max ?? 0 })} onclick={endRaised}>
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
    {:else}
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
    <button type="button" {disabled} aria-label={fill(t.hpMaxRestoreLabel, { max: hp.max ?? 0 })} onclick={restoreMax}>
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
      {#if acTile && !form}
        <button
          type="button"
          class="ac"
          aria-haspopup="dialog"
          aria-label={acEdge
            ? fill(t.acEdgeLabel, { value: acSpoken(acTile.value), edge: edgeWord(acEdge) })
            : fill(t.acTileLabel, { value: acSpoken(acTile.value) })}
          {disabled}
          bind:this={acButton}
          onclick={() => (markingAc = true)}
        >
          <small>{acTile.short ?? acTile.label}</small><b>
            {acTile.value}{#if acBadge}<span class="badge">{acBadge}</span>{/if}{#if acEdge}<span
                class="edge against {acEdge}"
              >
                {arrowOf(acEdge, acDouble)}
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
    {#if activeNow.length}
      <p class="active">
        <span class="sr">{t.rightNow}:</span>
        {#each activeNow as a, i (i)}<span class="on" class:bad={a.bad}>{a.name}</span>{/each}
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
    {#if hp.hitDice.length}{@render hitDice()}{/if}
    {#if dying}{@render deathSaves()}{/if}
  </section>
{/if}

{#if rest}
  {#if form}
    <div class="tiles form">
      {#each formTiles as tile (tile.label)}
        <div class="tile" style:--stat={statColor(tile.kind)} style:--stat-soft={statSoft(tile.kind)}>
          <span class="k">{tile.label}</span><span class="v">{tile.value}</span>
        </div>
      {/each}
    </div>
    {#each formLines as line (line.label)}
      <div
        class="tile line"
        class:plain={line.kind === null}
        style:--stat={line.kind && statColor(line.kind)}
        style:--stat-soft={line.kind && statSoft(line.kind)}
      >
        <span class="k">{line.label}</span><span class="text">{line.value}</span>
      </div>
    {/each}
  {:else}
    <div class="tiles">
      {#each shownStatTiles as tile, i (i)}
        {#if tile.initiative}
          <!-- Tapping initiative rolls it with its mark, like a skill; the card's Mark opens the pop-up. -->
          <button
            type="button"
            class="tile"
            style:--stat={statColor(tile.kind)}
            style:--stat-soft={statSoft(tile.kind)}
            aria-label={`${tile.label} ${tile.value}${initiativeEdge ? `, ${wordOf(t, initiativeEdge, initiativeDouble)}` : ''}`}
            bind:this={initiativeTile}
            onclick={() => rollInitiative(tile.value)}
          >
            <span class="k">{tile.label}</span><span class="v">
              {tile.value}{#if initiativeEdge}<span class="edge {initiativeEdge}" aria-hidden="true">
                  {arrowOf(initiativeEdge, initiativeDouble)}
                </span>{/if}
            </span>
          </button>
        {:else if tile.kind === 'ac'}
          <!-- Tapping AC marks how enemies roll against the character, like initiative's mark. -->
          <button
            type="button"
            class="tile"
            style:--stat={statColor(tile.kind)}
            style:--stat-soft={statSoft(tile.kind)}
            aria-haspopup="dialog"
            aria-label={acEdge
              ? fill(t.acEdgeLabel, { value: acSpoken(tile.value), edge: edgeWord(acEdge) })
              : fill(t.acTileLabel, { value: acSpoken(tile.value) })}
            {disabled}
            bind:this={acTileButton}
            onclick={() => (markingAc = true)}
          >
            <span class="k" title={tile.short !== tile.label ? tile.label : undefined}>
              {tile.short ?? tile.label}{#if acEdge}<small class="against {acEdge}">
                  {acEdge === 'adv' ? t.acEdgeShortAdv : t.acEdgeShortDis}
                </small>{/if}
            </span><span class="v">
              {tile.value}{#if acBadge}<span class="badge" aria-hidden="true">{acBadge}</span>{/if}{#if acEdge}<span
                  class="edge against {acEdge}"
                  aria-hidden="true"
                >
                  {arrowOf(acEdge, acDouble)}
                </span>{/if}
            </span>
          </button>
        {:else if tile.kind === 'speed'}
          <button
            type="button"
            class="tile"
            style:--stat={statColor(tile.kind)}
            style:--stat-soft={statSoft(tile.kind)}
            aria-haspopup="dialog"
            aria-label={fill(t.speedEditLabel, { value: tile.value })}
            {disabled}
            bind:this={speedTile}
            onclick={() => (editingSpeed = true)}
          >
            <span class="k">{tile.label}</span><span class="v">{tile.value}</span>
          </button>
        {:else}
          <div class="tile" style:--stat={statColor(tile.kind)} style:--stat-soft={statSoft(tile.kind)}>
            {#if tile.short && tile.short !== tile.label}
              <!-- The short name for the eye (with the full one as its tooltip), the full name for screen readers. -->
              <span class="k">
                <span aria-hidden="true" title={tile.label}>{tile.short}</span><span class="sr">{tile.label}</span>
              </span>
            {:else}
              <span class="k">{tile.label}</span>
            {/if}<span class="v">{tile.value}</span>
          </div>
        {/if}
      {/each}
      {#if phone && hp.hitDice.length}
        <!-- On a phone the hit dice leave the hit points card: a tile with what is left, the steppers behind it. -->
        <button
          type="button"
          class="tile dice-tile"
          style:--stat="var(--ink)"
          style:--stat-soft="var(--surface)"
          aria-haspopup="dialog"
          aria-label={`${t.hitDice}: ${hp.hitDice.map((hd) => `${hd.total - hd.used}/${hd.total} ${hd.die}`).join(', ')}`}
          {disabled}
          bind:this={diceTile}
          onclick={() => (diceOpen = true)}
        >
          <span class="k">{t.hitDice}</span><span class="v">{diceLeft}</span>
        </button>
      {/if}
    </div>
  {/if}

  {#if !form}<Defences {fields} {t} />{/if}

  {#if ult && !form}
    <UltCharges {ult} {disabled} onchange={onult} {t} />
  {/if}

  <!--
  "Right now" (UI review 3, finding 04): what is on at the moment, in one card, since each part is usually
  empty: the effect switches, the conditions, then Heroic Inspiration and the reaction. The summary of an
  effect that is on sits between them, so with nothing on all of it is one row of chips.
-->
  <section class="panel" aria-labelledby="now-title">
    <div class="head">
      <h2 id="now-title">{t.rightNow}</h2>
      {#if effects.length}
        <button
          type="button"
          class="change"
          aria-label={t.effectsChangeLabel}
          aria-haspopup="dialog"
          {disabled}
          bind:this={effectsButton}
          onclick={() => (editingEffects = true)}
        >
          {t.effectsChange}
        </button>
      {/if}
    </div>
    <div class="chips">
      {#each effects as effect (effect.id)}
        <button
          type="button"
          class="chip switch"
          class:on={effectOn(effect)}
          aria-pressed={effectOn(effect)}
          {disabled}
          onclick={() => toggleEffect(effect.id)}
        >
          <span class="dot" aria-hidden="true"></span>{effectName(effect)}
        </button>
      {/each}
      {#if !effects.length}
        <button
          type="button"
          class="chip add"
          aria-haspopup="dialog"
          {disabled}
          bind:this={effectsButton}
          onclick={() => (editingEffects = true)}
        >
          + {t.addEffect}
        </button>
      {/if}
      {#each conditions.active as c (c)}
        <button
          type="button"
          class="chip cond"
          aria-label={fill(t.removeCondition, { name: conditionName(c) })}
          {disabled}
          onclick={() => change([{ click: `Condition.${c}` }])}
        >
          {conditionName(c)} ✕
        </button>
      {/each}
      {#if conditions.exhaustion > 0}
        <button type="button" class="chip cond" aria-haspopup="dialog" {disabled} onclick={() => (picking = true)}>
          {t.exhaustion}
          {conditions.exhaustion}
        </button>
      {/if}
      <button
        type="button"
        class="chip add"
        aria-label={t.addCondition}
        aria-haspopup="dialog"
        {disabled}
        onclick={() => (picking = true)}
      >
        + {t.addConditionShort}
      </button>
      {#each effectsOn as effect (effect.id)}
        <p class="effect-on">{summary(effect)}</p>
      {/each}
      <!--
      The browser ticks the box and the click toggles the sheet's field, so both agree. (Cancelling the
      click instead left the box unticked: the browser undid its tick after the sheet's answer had arrived.)
    -->
      <label class="chip tick" class:ticked={toggles.inspiration}>
        <input
          type="checkbox"
          checked={toggles.inspiration}
          {disabled}
          onchange={() => change([{ click: 'Inspiration' }])}
        />
        {t.inspirationShort}
      </label>
      <label class="chip tick" class:ticked={toggles.reactionUsed}>
        <input
          type="checkbox"
          checked={toggles.reactionUsed}
          {disabled}
          onchange={() => change([{ click: 'Reaction Used This Round' }])}
        />
        {t.reactionUsed}
      </label>
    </div>
  </section>
{/if}

{#if marking}
  <EdgePopUp
    title={t.initiative}
    roll={`${t.initiative} ${numbers.initiative}`}
    state={initiativeMark}
    boxes={INITIATIVE_BOXES}
    double={initiativeDouble}
    ondouble={ondouble && ((edge, double) => ondouble(INITIATIVE_BOXES, edge, double))}
    {disabled}
    {change}
    onclose={() => void closeMark()}
    {t}
  />
{/if}

{#if markingAc}
  <EdgePopUp
    title={t.acEdgeTitle}
    roll={`${t.acLabel} ${acSpoken(numbers.armorClass)}`}
    state={{ advantage: acEdge === 'adv', disadvantage: acEdge === 'dis' }}
    boxes=""
    onmark={onacedge}
    double={acDouble}
    ondouble={ondouble && ((edge, double) => ondouble(AGAINST, edge, double))}
    note={t.acEdgeNote}
    hint={t.acEdgeHint}
    {disabled}
    {change}
    onclose={() => void closeAcMark()}
    {t}
  />
{/if}

{#if editingEffects}
  <!-- The quick change stays out of the window's list; Apply keeps it as it is. -->
  <EffectsWindow
    effects={effects.filter((e) => !e.quick)}
    {fields}
    {quickOn}
    onsave={(list) => oneffects([...list, ...effects.filter((e) => e.quick)])}
    onquick={switchQuickOn}
    onclose={() => void closeEffects()}
    {t}
  />
{/if}

{#if editingSpeed}
  <SpeedWindow {fields} {change} onclose={() => void closeSpeed()} {t} />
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

{#if diceOpen}
  <Modal title={t.hitDice} onescape={() => void closeDice()} closeLabel={t.close}>
    {@render hitDice()}
  </Modal>
{/if}

{#if picking}
  <Modal title={t.conditions} onescape={() => (picking = false)} closeLabel={t.close}>
    <div class="chips">
      {#each CONDITIONS as c (c)}
        <button
          type="button"
          class="chip"
          class:on={conditions.active.includes(c)}
          aria-pressed={conditions.active.includes(c)}
          {disabled}
          onclick={() => change([{ click: `Condition.${c}` }])}
        >
          {conditionName(c)}
        </button>
      {/each}
    </div>
    <div class="exhaustion">
      <span>{t.exhaustion}</span>
      <Stepper
        text={String(conditions.exhaustion)}
        name={t.exhaustion}
        canLess={conditions.exhaustion > 0}
        canMore={conditions.exhaustion < 6}
        {disabled}
        onless={() => change([{ edit: 'Condition.Exhaustion', text: exhaustionText(conditions.exhaustion - 1) }])}
        onmore={() => change([{ edit: 'Condition.Exhaustion', text: exhaustionText(conditions.exhaustion + 1) }])}
        {t}
      />
    </div>
  </Modal>
{/if}

<style>
  section,
  .tiles {
    margin-bottom: 0.625rem;
  }

  .panel {
    padding: 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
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

  /* Motion: the glow over the card after a change (the strip on a phone is sticky, so already placed). */
  .hp {
    position: relative;
  }

  .flash {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    opacity: 0;
  }

  .flash.hurt {
    background: color-mix(in srgb, var(--hp) 24%, transparent);
  }

  .flash.healed {
    background: color-mix(in srgb, var(--ok) 26%, transparent);
  }

  @media (prefers-reduced-motion: no-preference) {
    .flash {
      animation: hp-flash 700ms ease-out;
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
    border-radius: 1rem;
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
    min-height: 44px;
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

  .dice,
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

  /*
   * Hit dice: one die per row on a shared grid, so "d8" and "d10" take the same column
   * and every row's − button, count and + button line up. The count already has a fixed width in the Stepper
   * (wide enough for "20/20"), so a shared die column is all the rows need.
   */
  .dice {
    display: grid;
    grid-template-columns: max-content max-content;
    justify-content: start;
    column-gap: 0.5rem;
  }

  .dice .label {
    grid-column: 1 / -1;
  }

  /* The die's name and its stepper become the grid's two cells. */
  .die {
    display: contents;
    font-weight: 700;
  }

  .saves {
    display: inline-flex;
    align-items: center;
  }

  .box {
    width: 44px;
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

  /* Equal columns whatever the words: 1fr alone let a long German label widen its column. */
  .tiles {
    display: grid;
    grid-template-columns: repeat(var(--tile-columns, 3), minmax(0, 1fr));
    gap: 0.375rem;
  }

  /* A form's four numbers two by two, then its speed and senses on lines of their own (as on a companion). */
  .tiles.form {
    --tile-columns: 2;
  }

  .tile.line {
    margin-bottom: 0.625rem;
  }

  .tile.plain {
    border-color: var(--line);
    background: var(--surface);
    color: var(--ink);
  }

  .plain .k {
    color: var(--ink-muted);
  }

  .text {
    font-weight: 700;
    line-height: 1.3;
  }

  .tile {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    min-height: 56px;
    /* 6 px at the sides too: in the laptop's 89 px tile that leaves 75 px for the label's one line. */
    padding: 0.375rem;
    /* Each number in its own colour (--stat, set per tile), on a pale wash of it, so the row stands out. */
    border: 1px solid color-mix(in srgb, var(--stat) 35%, transparent);
    border-radius: 0.5rem;
    background: var(--stat-soft);
    color: var(--stat);
  }

  /* Initiative's and Speed's tiles are buttons (they open a pop-up) but look like the others. */
  button.tile {
    align-items: stretch;
    min-height: 56px;
    color: var(--stat);
    font: inherit;
    text-align: left;
  }

  /*
   * Under the pointer the border takes the full colour; the wash stays, because the shared hover rule's grey would
   * hide the colour and a deeper wash drops the advantage arrow below 4.5:1 (hover also sticks after a tap on the iPad).
   */
  button.tile:not(:disabled):hover,
  button.tile:focus-visible {
    border-color: var(--stat);
    background: var(--stat-soft);
    color: var(--stat);
  }

  /* The effects' share of the AC, in the effect switches' own colour so it reads as theirs. */
  .badge {
    display: inline-block;
    margin-left: 0.25rem;
    padding: 0 0.3125rem;
    border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
    border-radius: 999px;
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

  .edge.dis {
    color: var(--hp);
  }

  /* Against the character the colours swap: enemies rolling with disadvantage is good news. */
  .against.adv {
    color: var(--hp);
  }

  .against.dis {
    color: var(--ok);
  }

  small.against {
    display: block;
    font-size: 0.75rem;
    font-weight: 700;
    /* Its own lines under the label: the label's one-line rule would cut "Foes: disadvantage" off. */
    white-space: normal;
  }

  .chip.switch {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }

  /* The switch's state in form as well as colour: an empty ring when off, a filled dot when on. */
  .dot {
    width: 0.75rem;
    height: 0.75rem;
    border: 2px solid currentColor;
    border-radius: 50%;
  }

  .chip.on .dot {
    background: currentColor;
  }

  /* "Change" in the card's head: a quiet button, so the switches stay the main thing here. */
  .change {
    min-height: 44px;
    margin: -0.5rem -0.25rem 0 0;
    border-color: transparent;
    background: transparent;
    color: var(--accent);
    font-weight: 600;
  }

  /* A line of its own between the chips: the toggles after it start a new row. */
  .effect-on {
    flex-basis: 100%;
    margin: 0.125rem 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  /* A condition in the hit points' red: it is bad news, unlike an effect that is on. */
  .chip.cond,
  .chip.cond:not(:disabled):hover {
    border-color: var(--hp);
    background: var(--hp-soft);
    color: var(--hp);
    font-weight: 700;
  }

  .k {
    font-size: 0.8125rem;
    line-height: 1.2;
  }

  /*
   * A stat tile's name stays on one line, so the numbers in a row sit at one height. The words are
   * short enough (i18n's tile* words); the ellipsis is only a safety net. A form's tiles are twice as wide and wrap.
   */
  .tiles:not(.form) .k {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .v {
    font-size: 1.375rem;
    font-weight: 800;
    line-height: 1.2;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
  }

  .chip {
    border-radius: 22px;
    font-weight: 500;
  }

  .chip.on {
    border-color: var(--accent);
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 700;
  }

  .chip.add {
    border-style: dashed;
    color: var(--ink-muted);
  }

  /* Heroic Inspiration and the reaction: chips that tick, the box inside so the whole chip is the tap area. */
  .tick {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
    padding: 0 0.875rem;
    border: 1px solid var(--line);
    background: var(--surface);
    cursor: pointer;
  }

  .tick input {
    width: 1.125rem;
    height: 1.125rem;
    margin: 0;
    accent-color: var(--accent);
  }

  .tick.ticked {
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 700;
  }

  .tick:has(input:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .tick:has(input:disabled) {
    cursor: default;
    opacity: 0.6;
  }

  .exhaustion {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 1rem;
    font-weight: 700;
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
    gap: 0.25rem;
    margin: 0.375rem 0 0;
  }

  .active .on {
    padding: 0 0.5rem;
    border: 1px solid transparent;
    border-radius: 1rem;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 0.8125rem;
    font-weight: 700;
  }

  .active .on.bad {
    border-color: var(--hp);
    background: var(--surface);
    color: var(--hp);
  }

  .strip .lowered,
  .strip .death {
    grid-column: 1 / -1;
    margin: 0.375rem 0 0;
  }

  /* "8d10 · 2d8" fits the 93 px a 360 px phone leaves inside the tile at this size. */
  .dice-tile .v {
    /* Down to 14.7 px on a 320 px phone, where the tile is 12 px narrower (phones show no classic scroll bar). */
    font-size: clamp(0.875rem, 4.6vw, 1.0625rem);
    white-space: nowrap;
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
