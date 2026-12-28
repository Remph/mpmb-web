<!--
  What the character resists, is immune to and has advantage against, right under AC, initiative and speed,
  where a player looks when a hit or a spell comes in. MPMB's own lists (the resistance fields and the
  "Immunities" and "Adv vs" lines of the saving throw notes); no card while all three are empty.
-->
<script lang="ts">
  import type { Texts } from '../../i18n.ts';
  import { lessDamage, word } from '../../play/mock/extras.svelte.ts';
  import { readDefenses } from '../../play/read.ts';
  import type { FieldViews } from '../../worker/views.ts';

  let { fields, t }: { fields: FieldViews; t: Texts } = $props();

  const defenses = $derived(readDefenses(fields));
  const listed = (title: 'Immunities' | 'Adv vs'): string[] =>
    defenses.labelled.filter((card) => card.title === title).flatMap((card) => card.items);
  const less = $derived(lessDamage(fields));
  const rows = $derived(
    [
      {
        kind: 'less',
        label: word('Reduced', 'Abzug'),
        long: word('Damage reduction', 'Schadensreduktion'),
        items: less
          ? [word(`−${less} bludgeoning, piercing, slashing from attacks`, `−${less} Wucht, Stich, Hieb aus Angriffen`)]
          : [],
      },
      { kind: 'res', label: t.defResistant, long: t.resistances, items: defenses.resistances },
      { kind: 'imm', label: t.defImmune, long: t.immunities, items: listed('Immunities') },
      { kind: 'adv', label: t.defAdvVs, long: t.advantageAgainst, items: listed('Adv vs') },
    ].filter((row) => row.items.length),
  );
</script>

{#if rows.length}
  <section class="defences" aria-labelledby="defences-title">
    <h2 id="defences-title">{t.defences}</h2>
    {#each rows as row (row.kind)}
      <div class="row">
        <!-- The short label for the eye, the full one for screen readers ("Adv. vs" reads badly). -->
        <span class="label">
          <span aria-hidden="true" title={row.long}>{row.label}</span><span class="sr">{row.long}</span>
        </span>
        <ul aria-label={row.long}>
          {#each row.items as item, j (j)}<li class={row.kind}>{item}</li>{/each}
        </ul>
      </div>
    {/each}
  </section>
{/if}

<style>
  /* One row per kind: a small label column as wide as its longest label, the chips beside it. */
  .defences {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    column-gap: 0.625rem;
    margin-bottom: 0.625rem;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
    font-size: 0.9375rem;
  }

  h2 {
    grid-column: 1 / -1;
    margin: 0 0 0.125rem;
    font-size: 1rem;
    font-weight: 800;
  }

  .row {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    align-items: baseline;
    padding: 0.3125rem 0;
    border-top: 1px solid var(--line);
  }

  .row:first-of-type {
    border-top: 0;
  }

  .label {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 700;
    white-space: nowrap;
  }

  ul {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    min-width: 0;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    padding: 0.125rem 0.625rem;
    border-radius: 0.375rem;
    background: var(--accent-soft);
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  li.less {
    background: var(--accent-soft);
  }

  li.res {
    background: var(--hp-soft);
  }
</style>
