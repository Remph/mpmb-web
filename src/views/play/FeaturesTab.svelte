<!--
  The senses and proficiencies (armour, weapons, tools, languages), the saving throw notes, then MPMB's feature texts:
  class, species, feats, background.
-->
<script lang="ts">
  import { choicesHref } from '../../build/choose-link.ts';
  import { moreProficiencies, readProficiencies } from '../../build/proficiencies.ts';
  import { localMeasures } from '../../decimals.ts';
  import type { Texts } from '../../i18n.ts';
  import { readDefenses, readFeatures, textRuns } from '../../play/read.ts';
  import type { FieldViews } from '../../worker/views.ts';
  import RichText from './RichText.svelte';

  let { fields, characterId, t }: { fields: FieldViews; characterId: string; t: Texts } = $props();
  const choose = $derived({ href: (feature: string) => choicesHref(characterId, feature), label: t.featuresChoose });
  const features = $derived(readFeatures(fields));
  const defenses = $derived(readDefenses(fields));
  const profs = $derived(readProficiencies(fields));
  /**
   * The proficiency card's rows, the empty ones left out: MPMB's own texts (other weapons, tools, languages) as written.
   * Each kind in one of the stat tiles' colours, so its words are told apart from the next row's.
   */
  const rows = $derived(
    [
      { label: t.senses, color: 'pp', items: defenses.senses.map((sense) => localMeasures(sense, t.locale)) },
      {
        label: t.profArmour,
        color: 'ac',
        items: [...profs.armour.map((k) => t[`prof_${k}`]), ...(profs.otherArmour ? [profs.otherArmour] : [])],
      },
      {
        label: t.profWeapons,
        color: 'init',
        items: [...profs.weapons.map((k) => t[`prof_${k}`]), ...(profs.otherWeapons ? [profs.otherWeapons] : [])],
      },
      { label: t.profTools, color: 'speed', items: profs.tools },
      { label: t.profLanguages, color: 'prof', items: profs.languages },
      // Languages and tools past the sheet's rows (MPMB's overflow page).
      { label: t.profMore, color: 'dc', items: moreProficiencies(profs) },
    ].filter((row) => row.items.length),
  );
</script>

{#if rows.length}
  <section class="panel" aria-labelledby="profs-title">
    <h2 id="profs-title">{t.proficiencies}</h2>
    {#each rows as row (row.label)}
      <div class="prof" style:--kind="var(--stat-{row.color})">
        <span class="label" aria-hidden="true">{row.label}</span>
        <ul aria-label={row.label}>
          {#each row.items as item, j (j)}<li>{item}</li>{/each}
        </ul>
      </div>
    {/each}
  </section>
{/if}

<!--
  MPMB's other saving throw notes are sentences with its marks ("**Dex Save for Half**. *Failure:* …"). Resistances,
  immunities and advantage against sit in the play view's Defences card under AC (Defences.svelte), so they don't show
  twice.
-->
{#if defenses.other.length}
  <section class="panel" aria-labelledby="saves-other">
    <h2 id="saves-other">{t.savesOther}</h2>
    <ul class="sentences">
      {#each defenses.other as item, j (j)}
        <li>
          {#each textRuns(item) as run, k (k)}
            {#if run.bold}<b>{run.text}</b>{:else if run.italic}<i>{run.text}</i>{:else}{run.text}{/if}
          {/each}
        </li>
      {/each}
    </ul>
  </section>
{/if}

{#each features as block, i (i)}
  <section class="panel">
    {#if block.title}<h2>{block.title}</h2>{/if}
    <RichText text={block.text} {choose} />
  </section>
{/each}

<style>
  .panel {
    margin-bottom: 0.625rem;
    font-size: 0.9375rem;
  }

  h2 {
    margin: 0 0 0.5rem;
    font-size: 1rem;
    font-weight: 800;
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .sentences {
    display: grid;
    gap: 0.25rem;
  }

  /* One row per kind: its name on the left, the words beside it, each standing on its own. */
  .prof {
    display: grid;
    grid-template-columns: 6rem minmax(0, 1fr);
    gap: 0.75rem;
    align-items: baseline;
    padding: 0.1875rem 0;
  }

  .label {
    color: var(--ink-muted);
  }

  .prof ul {
    display: flex;
    flex-wrap: wrap;
    gap: 0 1.125rem;
    color: var(--kind);
    font-family: var(--font-display, var(--font));
    font-size: 1.125rem;
    font-weight: 700;
    font-variation-settings: 'CASL' 0.6;
    line-height: 1.45;
  }

  .prof li {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  @media (max-width: 599px) {
    .prof {
      grid-template-columns: 5.25rem minmax(0, 1fr);
      gap: 0.5rem;
    }

    .prof ul {
      gap: 0 0.875rem;
      font-size: 1.0625rem;
    }
  }
</style>
