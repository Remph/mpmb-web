<!--
  The guide's starting equipment (finding 10 of UI review 5, Nick picked B on 2026-12-11): at the top of the
  Armour & weapons step, the first class's kits or gold (A, B …) and the background's kit or 50 GP. A tap takes one,
  through MPMB's own item of the Inventory tab's "+ Pack or starting equipment" menu, so MPMB fills in the gear, the
  gold and the page-1 armour and weapons. One pick per group: the other options wait, greyed, and the line under the
  card says where to undo a pick (the Inventory tab).
-->
<script lang="ts">
  import { BACKGROUND_GOLD, kitLine } from '../../../engine/kits.ts';
  import type { KitOption, Kits } from '../../../engine/kits.ts';
  import type { TakenKits } from '../../../guide/guide.ts';
  import { fill } from '../../../i18n.ts';
  import type { Texts } from '../../../i18n.ts';

  interface Props {
    kits: Kits;
    taken: TakenKits;
    disabled: boolean;
    onclass: (option: number, kit: KitOption) => void;
    onbackground: (choice: 'kit' | 'gold', kit: KitOption | null) => void;
    t: Texts;
  }

  let { kits, taken, disabled, onclass, onbackground, t }: Props = $props();

  /** "A", "B" … as MPMB and the rules name the options. */
  const letter = (i: number): string => String.fromCharCode('A'.charCodeAt(0) + i);
  /** An option with things in it is a kit; one with gold only is the gold. */
  const label = (kit: KitOption, i: number): string =>
    fill(kit.items.length ? t.kitsKit : t.kitsGold, { letter: letter(i) });
  const line = (kit: KitOption): string =>
    kit.items.length ? kitLine(kit, t.kitsGP) : fill(t.kitsGoldOnly, { gold: String(kit.gold), gp: t.kitsGP });

  const classTaken = $derived(taken.classOption);
  const backgroundTaken = $derived(taken.background);
</script>

{#if kits.classKits || kits.backgroundKit}
  <section class="card" aria-labelledby="kits-title">
    <h2 id="kits-title">{t.kitsTitle}</h2>
    <p class="line">{t.kitsLine}</p>
    {#if kits.classKits}
      {@const classKits = kits.classKits}
      <div class="group" role="group" aria-labelledby="kits-class">
        <b id="kits-class" lang="en">{classKits.name}</b>
        <div class="options">
          {#each classKits.options as kit, i (kit.answer)}
            <button
              type="button"
              class="option"
              class:on={classTaken === i}
              aria-pressed={classTaken === i}
              disabled={disabled || (classTaken !== undefined && classTaken !== i)}
              onclick={() => classTaken === undefined && onclass(i, kit)}
            >
              <b>{label(kit, i)}</b>
              <small lang="en">{line(kit)}</small>
            </button>
          {/each}
        </div>
      </div>
    {/if}
    {#if kits.backgroundKit}
      {@const background = kits.backgroundKit}
      <div class="group" role="group" aria-labelledby="kits-background">
        <b id="kits-background" lang="en">{background.name}</b>
        <div class="options">
          <button
            type="button"
            class="option"
            class:on={backgroundTaken === 'kit'}
            aria-pressed={backgroundTaken === 'kit'}
            disabled={disabled || backgroundTaken === 'gold'}
            onclick={() => backgroundTaken === undefined && onbackground('kit', background.kit)}
          >
            <b>{label(background.kit, 0)}</b>
            <small lang="en">{line(background.kit)}</small>
          </button>
          <button
            type="button"
            class="option"
            class:on={backgroundTaken === 'gold'}
            aria-pressed={backgroundTaken === 'gold'}
            disabled={disabled || backgroundTaken === 'kit'}
            onclick={() => backgroundTaken === undefined && onbackground('gold', null)}
          >
            <b>{fill(t.kitsGold, { letter: letter(1) })}</b>
            <small>{fill(t.kitsGoldOnly, { gold: String(BACKGROUND_GOLD), gp: t.kitsGP })}</small>
          </button>
        </div>
      </div>
    {/if}
    <p class="foot">{t.kitsFoot}</p>
  </section>
{/if}

<style>
  .card {
    display: grid;
    gap: 0.875rem;
    min-width: 0;
    margin-bottom: 0.75rem;
    padding: 1rem 1.25rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
  }

  h2 {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 800;
  }

  .line {
    margin: -0.625rem 0 0;
    color: var(--ink-muted);
  }

  .group {
    display: grid;
    gap: 0.5rem;
  }

  .options {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(15rem, 100%), 1fr));
    gap: 0.5rem;
  }

  /* A tap takes it (the rule for picking, finding 11): no second button to confirm. */
  .option {
    display: grid;
    align-content: start;
    gap: 0.25rem;
    min-height: 44px;
    padding: 0.75rem 1rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    text-align: left;
  }

  .option small {
    color: var(--ink-muted);
    font-size: 0.875rem;
    line-height: 1.35;
  }

  .option.on {
    border: 2px solid var(--accent);
    background: var(--accent-soft);
  }

  .option.on b::before {
    content: '✓ ';
    color: var(--accent);
  }

  /* The other option of a group once one is taken: still readable (muted text, not opacity, keeps its contrast),
     clearly not the pick: dashed, no fill. */
  .option:disabled:not(.on) {
    /* app.css fades every disabled button (opacity 0.55): muted text then read about 2.4:1 on Campfire light. */
    opacity: 1;
    border-style: dashed;
    background: transparent;
    color: var(--ink-muted);
  }

  .foot {
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }
</style>
