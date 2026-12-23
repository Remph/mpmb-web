<!--
  The guide's last step: what the player came for, the five numbers and the one attack, then what is still open,
  one hint for the table, and "Start playing". "Guide me again for my next character" decides whether the next New
  character starts with the guide (ticked for a first character).
-->
<script lang="ts">
  import { localMeasures } from '../../../decimals.ts';
  import { fill } from '../../../i18n.ts';
  import type { Texts } from '../../../i18n.ts';
  import { readAttacks, readHitPoints, readNumbers, valueOf } from '../../../play/read.ts';
  import type { FieldViews } from '../../../worker/views.ts';

  interface Props {
    fields: FieldViews;
    /** "Fighter 1 · Human · Soldier". */
    line: string;
    /** The steps still open, by name; empty when nothing is. */
    open: string[];
    /** Whether "Guide me again" starts ticked. */
    again: boolean;
    onstart: (again: boolean) => void;
    t: Texts;
  }

  let { fields, line, open, again, onstart, t }: Props = $props();

  // Starts as the page hands it in; the player's tick is the page's own from then on.
  let next = $state(false);
  $effect.pre(() => {
    next = again;
  });

  const name = $derived(valueOf(fields, 'PC Name'));
  const numbers = $derived(readNumbers(fields));
  const hp = $derived(readHitPoints(fields).max);
  const tiles = $derived(
    [
      { label: t.hpTitle, value: hp === null ? '' : String(hp), kind: 'hp' },
      { label: t.acLabel, value: numbers.armorClass, kind: 'ac' },
      { label: t.initiative, value: numbers.initiative, kind: 'init' },
      { label: t.speed, value: localMeasures(numbers.speed, t.locale), kind: 'speed' },
      { label: t.tileProficiency, value: numbers.proficiency, kind: 'prof' },
    ].map((tile) => ({ ...tile, value: tile.value || '–' })),
  );
  const attack = $derived(readAttacks(fields)[0]);
  const list = $derived(new Intl.ListFormat(t.locale, { type: 'conjunction' }).format(open));
</script>

<section class="ready">
  <h2 tabindex="-1">{name ? fill(t.guideReadyTitle, { name }) : t.guideReadyUnnamed}</h2>
  {#if line}<p class="line">{line}</p>{/if}
  <div class="tiles">
    {#each tiles as tile (tile.kind)}
      <div class="tile {tile.kind}"><small>{tile.label}</small><b>{tile.value}</b></div>
    {/each}
  </div>
  {#if attack}
    <div class="attack">
      <small>{t.guideAttack}</small>
      <b>{attack.name}</b>
      <span>
        {[
          attack.toHit && fill(t.guideAttackHit, { hit: attack.toHit }),
          [attack.damage, attack.damageType].filter(Boolean).join(' '),
        ]
          .filter(Boolean)
          .join(' · ')}
      </span>
    </div>
  {/if}
  <p class="open">{open.length ? fill(t.guideOpenList, { list }) : t.guideNothingOpen}</p>
  <p class="hint">{t.guideTableHint}</p>
  <div class="end">
    <label class="check"><input type="checkbox" bind:checked={next} />{t.guideAgain}</label>
    <button type="button" class="primary start" onclick={() => onstart(next)}>{t.guideStart}</button>
  </div>
</section>

<style>
  .ready {
    padding: 1rem 1.25rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
  }

  h2 {
    margin: 0;
    font-size: 1.75rem;
    font-weight: 800;
    line-height: 1.15;
    letter-spacing: -0.01em;
    overflow-wrap: anywhere;
  }

  h2:focus {
    outline: none;
  }

  .line {
    margin: 0.25rem 0 0;
    color: var(--ink-muted);
    font-size: 1.0625rem;
  }

  /* What the player came for: the five numbers, in the play view's colours for each. */
  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(7.5rem, 1fr));
    gap: 0.5rem;
    margin-top: 1rem;
  }

  .tile {
    display: grid;
    gap: 0.125rem;
    min-width: 0;
    padding: 0.625rem 0.75rem;
    border-radius: 0.75rem;
    background: var(--paper);
    line-height: 1.15;
  }

  .tile small {
    color: var(--ink-muted);
    font-size: 0.875rem;
    overflow-wrap: anywhere;
    hyphens: auto;
  }

  .tile b {
    font-size: 1.75rem;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }

  .hp b {
    color: var(--hp);
  }

  .ac b {
    color: var(--stat-ac);
  }

  .init b {
    color: var(--stat-init);
  }

  .speed b {
    color: var(--stat-speed);
  }

  .prof b {
    color: var(--stat-prof);
  }

  .attack {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.25rem 0.75rem;
    margin-top: 1rem;
    padding: 0.75rem 0;
    border-top: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
  }

  .attack small {
    flex: 1 1 100%;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .attack b {
    font-size: 1.125rem;
  }

  .attack span {
    font-variant-numeric: tabular-nums;
  }

  .open {
    margin: 0.75rem 0 0;
    line-height: 1.45;
  }

  .hint {
    margin: 0.375rem 0 0;
    color: var(--ink-muted);
    line-height: 1.45;
  }

  .end {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-top: 1.25rem;
  }

  .check {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    min-height: var(--tap);
    font-size: 0.9375rem;
  }

  .check input {
    width: 1.375rem;
    height: 1.375rem;
    margin: 0;
  }

  .start {
    min-width: 14rem;
    min-height: 52px;
    font-size: 1.0625rem;
    font-weight: 800;
  }

  @media (max-width: 699px) {
    .start {
      flex: 1 1 100%;
    }
  }
</style>
