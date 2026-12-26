<!--
  The left column: hit points (the one bold place), the numbers checked every round, conditions and
  the two check boxes players tick during a fight. It stays on screen while the middle scrolls.
  In a Wild Shape form (`form`) the hit points stay the character's (2024 rules), and the numbers below them
  are the form's: shown as they are, since the form's page is MPMB's to work out.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import type { RuleInPlay } from '../../homebrew/parts.ts';
  import type { Texts } from '../../i18n.ts';
  import { readAc } from '../../play/ac.ts';
  import type { Companion } from '../../play/companions.ts';
  import { AGAINST, isDouble } from '../../play/edge.ts';
  import type { DoubleMarks, Edge } from '../../play/edge.ts';
  import { effectName } from '../../play/effect-text.ts';
  import { effectOn } from '../../play/effects.ts';
  import type { Effect } from '../../play/effects.ts';
  import { readConditions } from '../../play/read.ts';
  import type { Step } from '../../session.svelte.ts';
  import type { FieldViews } from '../../worker/views.ts';
  import Defences from './Defences.svelte';
  import EdgePopUp from './EdgePopUp.svelte';
  import HitPoints from './HitPoints.svelte';
  import NowPanel from './NowPanel.svelte';
  import StatTiles from './StatTiles.svelte';

  interface Props {
    fields: FieldViews;
    disabled: boolean;
    change: (steps: Step[]) => void;
    /** The house rules that are on: some have a card here. And how to keep what such a card changed. */
    rules?: readonly RuleInPlay[];
    onrulevalue?: (name: NonNullable<RuleInPlay['name']>, value: RuleInPlay['value']) => void;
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
    rules = [],
    onrulevalue = () => {},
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

  const conditions = $derived(readConditions(fields));
  /** What is on right now, for the phone's strip. */
  const active = $derived([
    ...effects.filter(effectOn).map((effect) => ({ name: effectName(effect, t), bad: false })),
    ...conditions.active.map((c) => ({ name: t[`condition${c}`], bad: true })),
    ...(conditions.exhaustion > 0 ? [{ name: `${t.exhaustion} ${conditions.exhaustion}`, bad: true }] : []),
  ]);

  // How enemies roll against the character: marked from the AC tile, or from the strip's AC button on a phone.
  const acDouble = $derived(isDouble(doubles, AGAINST, acEdge));
  const ac = $derived(readAc(fields, effects, acEdge, acDouble, t));
  let markingAc = $state(false);
  let acTileButton: HTMLButtonElement | undefined = $state();
  let acButton: HTMLButtonElement | undefined = $state();
  /** Focus goes back to the button once the pop-up is gone (while it is open the page is inert). */
  async function closeAcMark() {
    markingAc = false;
    await tick();
    (acTileButton ?? acButton)?.focus();
  }
</script>

<HitPoints
  {fields}
  {disabled}
  {change}
  form={form !== null}
  {phone}
  ac={form || !ac.value ? null : ac}
  bind:acButton
  onac={() => (markingAc = true)}
  {active}
  {t}
/>

<StatTiles
  {fields}
  {disabled}
  {change}
  {form}
  {phone}
  shown={rest}
  {ac}
  bind:acButton={acTileButton}
  onac={() => (markingAc = true)}
  {doubles}
  {ondouble}
  {t}
/>

{#if rest && !form}
  <Defences {fields} {t} />
  {#each rules as { key, parts: { card: Card }, name, value } (key)}
    {#if Card}
      <Card {value} {disabled} onchange={(to) => name && onrulevalue(name, to)} {t} />
    {/if}
  {/each}
{/if}

<NowPanel {fields} {disabled} {change} shown={rest} {effects} {oneffects} {acEdge} {t} />

{#if markingAc}
  <EdgePopUp
    title={t.acEdgeTitle}
    roll={`${t.acLabel} ${ac.spoken}`}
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
