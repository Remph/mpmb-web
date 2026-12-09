<!--
  The condensed stat block (DM view mock round 2, from the game master's answers): saves up front as the big number, one box per
  kind of action with its key words marked, the rest in one muted line. Its own width decides the layout (a container
  query), so the same block fits the monster list, a fight's middle column and a card in "All" later.
  The SRD's monster texts are English in either language of the app; they carry lang="en" for screen readers.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { fill } from '../../i18n.ts';
  import { ABILITIES, DEFENCES, abilityMod, initiativeOf, saveOf, signed } from '../../dm/monster.ts';
  import type { Group, Monster } from '../../dm/monster.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import { inUnits, type Units } from '../../dm/units.ts';
  import { textLines } from '../../dm/marks.ts';
  import MarkedText from './MarkedText.svelte';

  interface Props {
    monster: Monster;
    d: DmTexts;
    locale: string;
    units: Units;
    dice: boolean;
    /** Buttons beside the name (the dice switch, later "Add to an encounter"). */
    head?: Snippet;
    /** In a fight: the creature's hit points now, with damage and healing, in place of the average (a whole row). */
    hp?: Snippet;
  }

  let { monster, d, locale, units, dice, head, hp }: Props = $props();

  /**
   * Feet shown in the units picked: the SRD's monsters, and own ones pasted in feet (a 2014 book, a website).
   * Metres typed stay metres either way.
   */
  const shown = (text: string) => inUnits(text, units, locale);
  const textLang = $derived(monster.source === 'srd' ? 'en' : undefined);
  const groupTitle = (group: Group) => (group.kind === 'other' ? (group.title ?? '') : d[group.kind]);
  const number = (n: number | null) => (n === null ? '–' : signed(n));
  const defences = $derived(
    DEFENCES.flatMap((key) => {
      const text = monster.defences[key];
      return text ? [{ key, text }] : [];
    }),
  );
  /** "9 m" as "9" and a smaller "m", like the play view's speed tile; longer speeds stay whole. */
  const speed = $derived(shown(monster.speed));
</script>

<article class="block">
  <header class="head">
    <div>
      <h2 lang={textLang}>{monster.name}</h2>
      <p class="kind">
        <span lang={textLang}>{monster.kind}</span>{#if monster.cr}{' '}· {d.crShort} {monster.cr}{/if}
      </p>
    </div>
    {#if head}<div class="acts">{@render head()}</div>{/if}
  </header>

  <div class="vitals" class:fighting={hp}>
    {#if hp}
      <div class="tile hp fight">{@render hp()}</div>
    {:else}
      <div class="tile hp">
        <span>{d.hitPoints}</span>
        <b
          >{monster.hp ?? '–'}{#if monster.hpDice}<small>{monster.hpDice}</small>{/if}</b
        >
      </div>
    {/if}
    <div class="tile ac"><span>{d.acShort}</span><b>{monster.ac ?? '–'}</b></div>
    <div class="tile init"><span>{d.initiative}</span><b>{number(initiativeOf(monster))}</b></div>
    <div class="tile speed"><span>{d.speed}</span><b class="speedtext" lang={textLang}>{speed || '–'}</b></div>
  </div>

  <div class="saves">
    <p class="saveslabel"><b>{d.saves}</b> <span>{d.savesHint}</span></p>
    <ul>
      {#each ABILITIES as ability, i (ability)}
        {@const save = saveOf(monster, i)}
        {@const check = abilityMod(monster, i)}
        {@const proficient = monster.saves[i] !== null && monster.saves[i] !== undefined}
        <li
          class:prof={proficient}
          aria-label={fill(proficient ? d.savesLabelProficient : d.savesLabel, {
            ability: d[`${ability}Name`],
            save: number(save),
            check: number(check),
          })}
        >
          <span aria-hidden="true">{d[ability]}</span>
          <b aria-hidden="true">{number(save)}</b>
          <small aria-hidden="true">{number(check)}</small>
        </li>
      {/each}
    </ul>
  </div>

  {#if defences.length}
    <p class="defences">
      {#each defences as { key, text }, i (key)}{#if i}{' · '}{/if}<span
          ><b>{d[key]}</b>{' '}<span lang={textLang}>{text}</span></span
        >{/each}
    </p>
  {/if}

  {#if monster.groups.length}
    <div class="boxes">
      {#each monster.groups as group, g (g)}
        <section class="box {group.kind}">
          <h3>
            <span>{groupTitle(group)}</span>
            {#if group.uses}<span class="uses">{fill(d.legendaryUses, { count: group.uses })}</span>{/if}
          </h3>
          {#each group.entries as entry, e (e)}
            {@const [first, ...more] = textLines(shown(entry.text))}
            <div class="entry" lang={textLang}>
              <p>
                {#if entry.name}<b>{entry.name}.</b>{' '}{/if}<MarkedText text={first?.text ?? ''} {dice} />
              </p>
              <!-- A typed entry's further lines: a die table's rows ("1  Curdle. ...") or paragraphs of their own. -->
              {#each more as line, l (l)}
                {#if line.roll !== null}
                  <p class="row"><b class="roll">{line.roll}</b><span><MarkedText text={line.text} {dice} /></span></p>
                {:else if line.text.trim()}
                  <p><MarkedText text={line.text} {dice} /></p>
                {/if}
              {/each}
            </div>
          {/each}
        </section>
      {/each}
    </div>
  {/if}

  {#if monster.notes.length}
    <p class="notes" lang={textLang}>{monster.notes.map(shown).join(' · ')}</p>
  {/if}
</article>

<style>
  .block {
    container: block / inline-size;
    font-size: 0.9375rem;
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.125rem 0.75rem;
    margin-bottom: 0.5rem;
  }

  h2 {
    margin: 0;
    font-size: 1.375rem;
    font-weight: 800;
    line-height: 1.15;
    letter-spacing: -0.01em;
    overflow-wrap: anywhere;
  }

  .kind {
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .acts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.5rem;
  }

  /* Hit points, then the three numbers in the play view's colours: AC blue, initiative amber, speed green. */
  .vitals {
    display: grid;
    grid-template-columns: minmax(0, 1.4fr) repeat(3, minmax(4.75rem, 1fr));
    gap: 0.375rem;
  }

  .tile {
    display: grid;
    align-content: center;
    min-width: 0;
    padding: 0.375rem 0.625rem;
    border-radius: 0.625rem;
    line-height: 1.15;
  }

  .tile span {
    font-size: 0.75rem;
    font-weight: 700;
  }

  .tile b {
    font-size: 1.25rem;
    font-weight: 800;
    overflow-wrap: anywhere;
  }

  .tile small {
    margin-left: 0.25rem;
    font-size: 0.8125rem;
    font-weight: 700;
    color: var(--ink-muted);
  }

  .tile.hp {
    background: var(--hp-soft);
    color: var(--hp);
  }

  .tile.hp span {
    color: var(--ink-muted);
  }

  .tile.hp b {
    font-size: 1.75rem;
    line-height: 1;
    letter-spacing: -0.02em;
  }

  .vitals.fighting {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  /* A fight's hit points take the whole row: the number, the bar and the two buttons need the room. */
  .tile.hp.fight {
    grid-column: 1 / -1;
    padding: 0.5rem 0.625rem;
  }

  .tile.ac {
    background: var(--stat-ac-soft);
    color: var(--stat-ac);
  }

  .tile.init {
    background: var(--stat-init-soft);
    color: var(--stat-init);
  }

  .tile.speed {
    background: var(--stat-speed-soft);
    color: var(--stat-speed);
  }

  /* A speed with several kinds ("12 m, Climb 9 m") is long: smaller, so the tile keeps its line. */
  .speedtext {
    font-size: 1rem !important;
  }

  /* Saves: what gets looked up most. The save is the big number; a save the monster is good at is tinted. */
  .saves {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.25rem;
    margin-top: 0.375rem;
  }

  .saveslabel {
    display: grid;
    align-content: center;
    margin: 0;
    padding-right: 0.25rem;
    color: var(--ink-muted);
    font-size: 0.75rem;
    font-weight: 700;
    line-height: 1.3;
  }

  .saveslabel b {
    color: var(--ink);
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .saves ul {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 0.25rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .saves li {
    padding: 0.25rem 0.125rem;
    border-radius: 0.5rem;
    background: var(--paper);
    line-height: 1.15;
    text-align: center;
  }

  .saves li span {
    display: block;
    color: var(--ink-muted);
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.04em;
  }

  .saves li b {
    display: block;
    font-size: 1.1875rem;
    font-weight: 800;
  }

  .saves li small {
    display: block;
    color: var(--ink-muted);
    font-size: 0.75rem;
  }

  .saves li.prof {
    background: var(--accent-soft);
  }

  .saves li.prof b {
    color: var(--accent);
  }

  .defences {
    margin: 0.375rem 0 0;
    font-size: 0.875rem;
    line-height: 1.45;
  }

  .defences b {
    font-weight: 800;
  }

  /* One box per kind of action, like a hand-made cheat sheet. The title takes the play view's colour for that kind. */
  .boxes {
    display: grid;
    gap: 0.375rem;
    margin-top: 0.5rem;
  }

  .box {
    padding: 0.125rem 0.625rem 0.25rem;
    border: 1px solid var(--line);
    border-radius: 0.625rem;
  }

  h3 {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0 0.5rem;
    min-height: 1.75rem;
    margin: 0;
    color: var(--ink-muted);
    font-family: inherit;
    font-size: 0.75rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .actions h3 {
    color: var(--stat-prof);
  }

  .bonus h3 {
    color: var(--stat-init);
  }

  .reactions h3 {
    color: var(--stat-pp);
  }

  .legendary h3,
  .other h3 {
    color: var(--ink);
  }

  .uses {
    letter-spacing: 0;
    text-transform: none;
  }

  .entry {
    margin: 0;
    padding: 0.1875rem 0;
    border-top: 1px solid var(--line);
    font-size: 0.875rem;
    line-height: 1.45;
  }

  h3 + .entry {
    border-top: 0;
    padding-top: 0;
  }

  .entry p {
    margin: 0;
  }

  .entry p + p {
    margin-top: 0.125rem;
  }

  .entry p > b:first-child {
    font-weight: 800;
  }

  /* A die table's row: the roll in its own narrow column, the text lined up beside it. */
  .row {
    display: grid;
    grid-template-columns: 2.25rem minmax(0, 1fr);
    padding-left: 0.5rem;
  }

  .roll {
    font-variant-numeric: tabular-nums;
  }

  .notes {
    margin: 0.375rem 0 0;
    color: var(--ink-muted);
    font-size: 0.8125rem;
  }

  /* Narrow (a phone, or a small column): the saves' label above the six, hit points across. */
  @container block (max-width: 30rem) {
    .vitals {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .tile.hp {
      grid-column: 1 / -1;
    }

    .saves {
      grid-template-columns: minmax(0, 1fr);
    }

    .saveslabel {
      display: flex;
      gap: 0.5rem;
      align-items: baseline;
    }
  }

  /* Wide: the boxes in two columns, each box whole. */
  @container block (min-width: 38rem) {
    .boxes {
      display: block;
      columns: 2;
      column-gap: 0.375rem;
    }

    .box {
      break-inside: avoid;
      margin-bottom: 0.375rem;
    }
  }
</style>
