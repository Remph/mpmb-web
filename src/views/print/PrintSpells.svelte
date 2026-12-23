<!--
  The spells on paper, in one of two orders. "Ready today": what can be cast now stands first and large, the spells to
  tick after a long rest below in small print. Or every spell by its level, in two columns. A spell says in one line
  what a turn needs: its kind of action, range and duration.
-->
<script lang="ts">
  import { localMeasures } from '../../decimals.ts';
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import { CASTING_KINDS, castingTime, spellLevelName, spellRangeText } from '../../play/labels.ts';
  import { paperSpells, spellMarks } from '../../play/print.ts';
  import type { PaperSpells } from '../../play/print.ts';
  import { isReady } from '../../play/spells.ts';
  import type { Spell, SpellSource } from '../../play/spells.ts';

  interface Props {
    sources: SpellSource[];
    /** What can be cast today first. */
    ready: boolean;
    blank: boolean;
    /** The character's name. */
    name: string;
    t: Texts;
  }

  let { sources, ready, blank, name, t }: Props = $props();

  const lists = $derived(paperSpells(sources));
  /** With one list to choose from, its numbers stand in the title and its name isn't needed. */
  const single = $derived(lists.filter((list) => list.chosen).length === 1 ? lists[0] : undefined);
  const waiting = $derived(lists.filter((list) => list.rest.length > 0));

  const numbers = (source: SpellSource): string =>
    [
      source.dc && `${t.spellSaveDcShort} ${source.dc}`,
      source.attack && `${t.spellAttackShort} ${source.attack}`,
      source.prepareMax !== null && fill(t.printPrepareMax, { count: source.prepareMax }),
    ]
      .filter(Boolean)
      .join(', ');

  const kindOf = (spell: Spell): string =>
    spell.time in CASTING_KINDS ? CASTING_KINDS[spell.time as keyof typeof CASTING_KINDS] : '';

  /** Which rest gives a free cast back; the usual long rest goes without saying. */
  const REST = { short: 'restShort', day: 'restDay' } as const;
  const freeCast = (kind: NonNullable<Spell['mark']['free']>): string =>
    kind === 'long' ? t.printFreeOnce : fill(t.printFreeCast, { rest: t[REST[kind]] });

  const details = (spell: Spell, level: number): string =>
    [
      spellRangeText(spell.range, t),
      spell.duration === 'Instantaneous' ? t.printInstant : spell.duration,
      spell.components,
      spell.concentration ? t.printConcentration : '',
      spell.ritual ? t.printRitual : '',
      spell.mark.atWill && level > 0 ? t.spellAtWill.toLocaleLowerCase(t.locale) : '',
      spell.mark.charges === null ? '' : fill(t.spellCharges, { count: spell.mark.charges }),
    ]
      .filter(Boolean)
      // The line breaks between two facts, never inside one ("7 charges").
      .map((fact) => fact.replaceAll(' ', '\u00a0'))
      .join(', ');
</script>

<!-- `level`: named in the line where no heading says it. -->
{#snippet spellItem(spell: Spell, level: number, named: boolean)}
  <div class="spell" class:ready={isReady(spell)}>
    <span class="marks">
      {#each spellMarks(spell.mark, blank).filter((mark) => mark.kind !== 'circle') as mark, k (k)}{#if mark.kind === 'star'}<span
            class="star"
          >
            ★
          </span>{:else}<span class="box" class:on={mark.on}></span>{/if}{/each}
    </span>
    <div>
      <b class="spell-name">{spell.fullName || spell.name}</b>
      <span class="line">
        {#if named && level > 0}{spellLevelName(level, t)},{/if}
        {#if spell.time}<b class={kindOf(spell)}>{castingTime(spell.time, t)}</b>,{/if}
        {details(spell, level)}
        {#each spellMarks(spell.mark, blank).filter((mark) => mark.kind === 'circle') as mark, k (k)}<span class="free">
            <span class="circle" class:on={mark.on}></span>
            {spell.mark.free ? freeCast(spell.mark.free) : ''}
          </span>{/each}
      </span>
      <p>{localMeasures(spell.summary, t.locale)}</p>
      {#if spell.options.length}<p>
          {spell.options.map((option) => option.fullName || option.name).join(', ')}
        </p>{/if}
    </div>
  </div>
{/snippet}

<!-- A heading holds together with the first spell under it. -->
{#snippet byLevel(levels: SpellSource['levels'], title: SpellSource | null)}
  {#each levels as group, i (group.level)}
    {#each group.spells as spell, k (`${spell.page}${spell.row}`)}
      {#if k === 0}
        <div class="keep">
          {#if title && i === 0}<h2>{title.title} <small>{numbers(title)}</small></h2>{/if}
          <h3>{spellLevelName(group.level, t)}</h3>
          {@render spellItem(spell, group.level, false)}
        </div>
      {:else}{@render spellItem(spell, group.level, false)}{/if}
    {/each}
  {/each}
{/snippet}

{#snippet list(paper: PaperSpells, levels: SpellSource['levels'])}
  {#if paper.chosen || lists.length === 1}
    {@render byLevel(levels, paper === single ? null : paper.source)}
  {:else}
    {#each levels as group, i (group.level)}
      {#each group.spells as spell, k (`${spell.page}${spell.row}`)}
        {#if i === 0 && k === 0}
          <div class="keep">
            <h2>{paper.source.title} <small>{numbers(paper.source)}</small></h2>
            {@render spellItem(spell, group.level, true)}
          </div>
        {:else}{@render spellItem(spell, group.level, true)}{/if}
      {/each}
    {/each}
  {/if}
{/snippet}

<section class="part spells" class:today={ready}>
  <h2 class="part-title">
    {ready ? t.printReady : t.spells}
    <small>{single ? numbers(single.source) : name}</small>
  </h2>
  {#if ready}
    <div class="columns large">
      {#each lists as paper (paper.source.key)}{@render list(paper, paper.ready)}{/each}
    </div>
    {#if waiting.length}
      <div class="waiting">
        <h2>{t.printTick} <small>{t.printReadyLegend}</small></h2>
        <div class="columns small">
          {#each waiting as paper (paper.source.key)}
            {@render byLevel(paper.rest, paper === single ? null : paper.source)}
          {/each}
        </div>
      </div>
    {/if}
  {:else}
    {#if waiting.length}<p class="legend">{t.printLegend}</p>{/if}
    <div class="columns">
      {#each lists as paper (paper.source.key)}{@render list(paper, paper.source.levels)}{/each}
    </div>
  {/if}
</section>

<style>
  .columns {
    columns: 2;
    column-gap: 7mm;
  }

  .legend {
    margin-bottom: 1.5mm;
    font-size: 7.8pt;
  }

  h2 {
    margin-top: 1.8mm;
  }

  h3 {
    margin: 1.4mm 0 0.4mm;
    font-size: 12pt;
    line-height: 1.1;
  }

  .part-title,
  .keep:first-child > :first-child {
    margin-top: 0;
  }

  .spell {
    display: grid;
    grid-template-columns: 5mm 1fr;
    padding: 0.2mm 0 0.4mm;
    break-inside: avoid;
  }

  /* The name and the small line after it share lines: the small one sets their height, or a wrapped one stands apart. */
  .spell > div {
    font-size: 7.1pt;
    line-height: 1.2;
  }

  .spell p {
    font-size: 7.5pt;
    line-height: 1.16;
  }

  .star {
    color: var(--p-accent);
    font-size: 9pt;
    line-height: 1;
  }

  .spell-name {
    font-size: 9pt;
    font-weight: 400;
  }

  .ready .spell-name {
    font-weight: 800;
  }

  .line {
    color: var(--p-muted);
    font-size: 7.1pt;
    line-height: 1.2;
  }

  .free {
    white-space: nowrap;
  }

  /* Ready today: the names in the headings' letters, the kind of action in its colour. */
  .large .spell {
    padding: 0 0 0.95mm;
  }

  .large .spell-name {
    font-family: var(--p-letters);
    font-size: 11pt;
    font-weight: 900;
    font-variation-settings: 'CASL' 1;
    line-height: 1.1;
  }

  .large .line {
    font-size: 7.3pt;
    line-height: 1.15;
  }

  .large p {
    font-size: 7.9pt;
    line-height: 1.2;
  }

  .waiting {
    margin-top: 1.5mm;
    padding-top: 2mm;
    border-top: 0.75pt solid var(--p-accent);
  }

  .waiting > h2 {
    margin-top: 0;
  }

  .small {
    columns: 3;
    column-gap: 5mm;
  }

  .small h3 {
    font-size: 10.5pt;
  }

  .small .spell-name {
    font-size: 8.4pt;
    font-weight: 700;
  }

  .small .line {
    font-size: 6.9pt;
    line-height: 1.1;
  }

  .small p {
    font-size: 7.1pt;
  }

  /* Only what can be cast now shows its kind in colour; in the lists to pick from it would be noise. */
  .columns:not(.large) .line b {
    color: inherit;
    font-weight: 400;
  }
</style>
