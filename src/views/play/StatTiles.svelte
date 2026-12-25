<!--
  The numbers checked every round, as tiles: AC, initiative, Speed and the like, or a Wild Shape form's own; on a phone
  the hit dice too. Initiative rolls, AC and Speed open their windows.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { bonusOf, modeOf } from '../../dice/dice.ts';
  import { homebrew } from '../../homebrew/switches.svelte.ts';
  import { localMeasures } from '../../decimals.ts';
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import type { AcShown } from '../../play/ac.ts';
  import type { Companion } from '../../play/companions.ts';
  import { dice } from '../../play/dice.svelte.ts';
  import { arrowOf, edgeOf, edgeWord as wordOf, isDouble } from '../../play/edge.ts';
  import type { DoubleMarks, Edge } from '../../play/edge.ts';
  import { readHitPoints, readNumbers, readRollMarks } from '../../play/read.ts';
  import { readSaveDcs } from '../../play/save-dcs.ts';
  import { shownTiles, statColor, statSoft } from '../../play/stat-colors.ts';
  import type { StatKind } from '../../play/stat-colors.ts';
  import Modal from '../../popups/Modal.svelte';
  import type { Step } from '../../session.svelte.ts';
  import type { FieldViews } from '../../worker/views.ts';
  import EdgePopUp from './EdgePopUp.svelte';
  import HitDice from './HitDice.svelte';
  import SpeedWindow from './SpeedWindow.svelte';

  interface Props {
    fields: FieldViews;
    disabled: boolean;
    change: (steps: Step[]) => void;
    form: Companion | null;
    phone: boolean;
    /** False on a phone's other tabs: no tiles there, while a window opened from one stays. */
    shown: boolean;
    /** The AC tile's marks; null without an AC on the sheet. */
    ac: AcShown | null;
    acButton?: HTMLButtonElement;
    onac: () => void;
    doubles: DoubleMarks;
    ondouble?: (boxes: string, edge: Edge, double: boolean) => void;
    t: Texts;
  }

  let {
    fields,
    disabled,
    change,
    form,
    phone,
    shown,
    ac,
    acButton = $bindable(),
    onac,
    doubles,
    ondouble,
    t,
  }: Props = $props();

  const hp = $derived(readHitPoints(fields));
  const numbers = $derived(readNumbers(fields));
  const saveDcs = $derived(readSaveDcs(fields, (ability) => t[`short${ability}`]));
  /** "Spell save DC (Druid, Cleric)" for "23 · 20": the tooltip and screen readers say whose, the tile has no room. */
  const saveDcLabel = $derived(
    saveDcs.length > 1 ? `${t.spellSaveDc} (${saveDcs.map((dc) => dc.names.join('/')).join(', ')})` : t.spellSaveDc,
  );
  /** Up to "16 · 19", two numbers fit a tile a little smaller; "+8 · +10" and three numbers have to shrink more. */
  const TWO_NUMBERS = 7;
  /** Initiative's advantage or disadvantage (the PDF's "Init Adv" and "Init Dis" boxes). */
  const initiativeMark = $derived(readRollMarks(fields).initiative);
  const initiativeEdge = $derived(edgeOf(initiativeMark));
  /** MPMB's pair of boxes for initiative. */
  const INITIATIVE_BOXES = 'Init';
  const initiativeDouble = $derived(
    homebrew.switches.doubleEdge && isDouble(doubles, INITIATIVE_BOXES, initiativeEdge),
  );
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
      { label: t.speed, value: localMeasures(numbers.speed, t.locale), kind: 'speed' },
      { label: t.proficiency, short: t.tileProficiency, value: numbers.proficiency, kind: 'prof' },
      { label: saveDcLabel, short: t.tileSpellDc, value: saveDcs.map((dc) => dc.value).join(' · '), kind: 'dc' },
      { label: t.passivePerception, short: t.tilePassivePerception, value: numbers.passivePerception, kind: 'pp' },
    ]),
  );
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
          { label: t.speed, value: localMeasures(form.speed, t.locale), kind: 'speed' as StatKind },
          { label: t.companionSenses, value: localMeasures(form.senses, t.locale), kind: null },
        ].filter((line) => line.value !== '')
      : [],
  );

  /** AC sits in the strip on a phone, so its tile makes way for the hit dice. */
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
</script>

{#if shown}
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
        class={['tile line', { plain: line.kind === null }]}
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
            class="boxed tile"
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
            class="boxed tile"
            style:--stat={statColor(tile.kind)}
            style:--stat-soft={statSoft(tile.kind)}
            aria-haspopup="dialog"
            aria-label={ac?.name}
            {disabled}
            bind:this={acButton}
            onclick={onac}
          >
            <span class="k" title={tile.short !== tile.label ? tile.label : undefined}>
              {tile.short ?? tile.label}{#if ac?.edge}<small class="against {ac.edge}">
                  {ac.edge === 'adv' ? t.acEdgeShortAdv : t.acEdgeShortDis}
                </small>{/if}
            </span><span class="v">
              {tile.value}{#if ac?.badge}<span class="badge" aria-hidden="true">
                  {ac.badge}
                </span>{/if}{#if ac?.edge}<span class="edge against {ac.edge}" aria-hidden="true">
                  {ac.arrow}
                </span>{/if}
            </span>
          </button>
        {:else if tile.kind === 'speed'}
          <button
            type="button"
            class="boxed tile"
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
            {/if}<span
              class={['v', { two: tile.kind === 'dc' && saveDcs.length > 1, long: tile.value.length > TWO_NUMBERS }]}
            >
              {tile.value}
            </span>
          </div>
        {/if}
      {/each}
      {#if phone && hp.hitDice.length}
        <!-- On a phone the hit dice leave the hit points card: a tile with what is left, the steppers behind it. -->
        <button
          type="button"
          class="boxed tile dice-tile"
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

{#if editingSpeed}
  <SpeedWindow {fields} {change} onclose={() => void closeSpeed()} {t} />
{/if}

{#if diceOpen}
  <Modal title={t.hitDice} onescape={() => void closeDice()} closeLabel={t.close}>
    <HitDice dice={hp.hitDice} {disabled} {change} {t} />
  </Modal>
{/if}

<style>
  .tiles {
    margin-bottom: 0.625rem;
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

  /* On a laptop the tile has 75 px inside: two numbers at the full size would wrap. */
  .v.two {
    font-size: 1.1875rem;
    white-space: nowrap;
  }

  /* Three numbers ("12 · 15 · 17") fit only with their dots closer too; what is still longer takes a second line. */
  .v.two.long {
    white-space: normal;
    font-size: 0.875rem;
    word-spacing: -0.15em;
  }

  /* "8d10 · 2d8" fits the 93 px a 360 px phone leaves inside the tile at this size. */
  .dice-tile .v {
    /* Down to 14.7 px on a 320 px phone, where the tile is 12 px narrower (phones show no classic scroll bar). */
    font-size: clamp(0.875rem, 4.6vw, 1.0625rem);
    white-space: nowrap;
  }
</style>
