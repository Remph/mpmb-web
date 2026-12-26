<!--
  What a monster's spell does, for reading it out in a fight: the save DC or attack bonus it is cast with first, then how
  it is cast, then MPMB's rules text with its key words marked as in the stat block. The dice always stand beside their
  average here: a spell's damage is rolled.
-->
<script lang="ts">
  import { fill, type Texts } from '../../i18n.ts';
  import type { ListedSpell } from '../../engine/spell-text.ts';
  import { ABILITIES, signed } from '../../dm/monster.ts';
  import { isSpellAttack, spellBlocks, type Casting } from '../../dm/spells.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import { inUnits, type Units } from '../../dm/units.ts';
  import { CASTING_KINDS, castingTime, spellRangeText } from '../../play/labels.ts';
  import MarkedText from './MarkedText.svelte';

  interface Props {
    spell: ListedSpell;
    casting: Casting;
    units: Units;
    d: DmTexts;
    t: Texts;
    locale: string;
  }

  let { spell, casting, units, d, t, locale }: Props = $props();

  /** The save's ability in words; '' for one that MPMB writes as a choice ("D/S") or its own way. */
  const ability = $derived.by(() => {
    const key = ABILITIES.find((one) => one === spell.save.toLowerCase());
    return key ? d[`${key}Name`] : '';
  });
  const attack = $derived(isSpellAttack(spell) ? casting.attack : null);
  /** A length of time says which one it is: "10 min" can be both. */
  const time = $derived(spell.time in CASTING_KINDS ? castingTime(spell.time, t) : `${t.castingTime} ${spell.time}`);
  const duration = $derived(
    spell.duration === 'Instantaneous' ? t.spellInstant : `${t.spellDuration} ${spell.duration}`,
  );
  const how = $derived(
    [
      spell.time && time,
      inUnits(spellRangeText(spell.range, t), units, locale),
      spell.duration && duration,
      // Without MPMB's marks for a costly or used up material.
      (spell.components.match(/[VSM]/g) ?? []).join(', '),
    ].filter(Boolean),
  );
  const blocks = $derived(spellBlocks(inUnits(spell.text, units, locale)));
</script>

{#if (spell.save && casting.dc !== null) || attack !== null}
  <p class="numbers">
    {#if spell.save && casting.dc !== null}
      <span class="tile dc">
        <span>{ability ? fill(t.spellSave, { ability }) : t.savingThrow}</span><b>
          {fill(d.spellDc, { dc: casting.dc })}
        </b>
      </span>
    {/if}
    {#if attack !== null}
      <span class="tile attack"><span>{d.spellAttack}</span><b>{signed(attack)}</b></span>
    {/if}
  </p>
{/if}
<p class="how">
  {#if spell.concentration}<b>{t.concentration}</b>{' · '}{/if}{how.join(' · ')}
</p>
<div class="text" lang="en">
  {#each blocks as block, i (i)}
    {#if block.rows}
      <table>
        <tbody>
          {#each block.rows as row, r (r)}
            <tr>
              {#each row as cell, c (c)}<td><MarkedText text={cell} dice /></td>{/each}
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p><MarkedText text={block.text} dice /></p>
    {/if}
  {/each}
</div>
{#if t.locale !== 'en'}<p class="how">{t.spellTextLanguage}</p>{/if}

<style>
  .numbers {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    margin: 0 0 0.5rem;
  }

  /* As the stat block's tiles; the save DC and the attack in the colours they have in the players' sheet. */
  .tile {
    display: grid;
    min-width: 7rem;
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
  }

  .dc {
    background: var(--stat-dc-soft);
    color: var(--stat-dc);
  }

  .attack {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .how {
    margin: 0 0 0.5rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .how b {
    color: var(--ink);
  }

  .text {
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .text p {
    max-width: 70ch;
    margin: 0 0 0.375rem;
  }

  table {
    max-width: 70ch;
    margin: 0 0 0.5rem;
    border-collapse: collapse;
  }

  td {
    padding: 0.125rem 0.75rem 0.125rem 0;
    border-bottom: 1px solid var(--line);
    vertical-align: top;
  }
</style>
