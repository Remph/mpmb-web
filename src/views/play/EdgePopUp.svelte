<!--
  Marks a roll with advantage or disadvantage: a skill, a saving throw, initiative or the attack rolls.
  The mark lives in the PDF's own pair of check boxes (src/play/edge.ts). Opened from a weapon, it can mark that
  weapon only instead, which the app keeps itself (the PDF has one pair for all attacks).
-->
<script lang="ts">
  import type { Texts, UiKey } from '../../i18n.ts';
  import Modal from '../../popups/Modal.svelte';
  import { homebrew } from '../../homebrew/switches.svelte.ts';
  import { fill } from '../../i18n.ts';
  import { arrowOf, edgeOf, markSteps } from '../../play/edge.ts';
  import type { Edge, WeaponMark } from '../../play/edge.ts';
  import type { Advantage } from '../../play/read.ts';
  import type { Step } from '../../session.svelte.ts';
  import { untrack } from 'svelte';

  interface Props {
    title: string;
    /** The roll as the sheet shows it: "DEX +4", "Save +7". */
    roll: string;
    state: Advantage;
    /** The prefix of MPMB's boxes: "Ste", "Str ST", "Init", "Att". */
    boxes: string;
    /** Instead of MPMB's boxes: a mark the app keeps itself (attacks against the character have none). */
    onmark?: (to: Edge) => void;
    /** Whether the mark is double (house rule, src/play/edge.ts). */
    double?: boolean;
    /** Keeps a double mark, or takes it away: the app keeps it with the character, the PDF has no box. */
    ondouble?: (edge: Edge, double: boolean) => void;
    /** Instead of the PDF note in the hint. */
    hint?: string;
    /** A line under the choices, when the mark means more than one roll ("every attack roll"). */
    note?: string;
    disabled: boolean;
    change: (steps: Step[]) => void;
    onclose: () => void;
    /** The weapon whose attack opened the window: it offers "Only <weapon>" beside "All attacks". */
    weapon?: string;
    /** That weapon's own mark, if it has one. */
    weaponMark?: WeaponMark | null;
    /** Sets the weapon's own mark, or takes it away (null). */
    onweaponmark?: (mark: WeaponMark | null) => void;
    t: Texts;
  }

  let {
    title,
    roll,
    // Renamed here: a local "state" would clash with the $state rune.
    state: boxState,
    boxes,
    onmark,
    double = false,
    ondouble,
    hint = '',
    note = '',
    disabled,
    change,
    onclose,
    weapon = '',
    weaponMark = null,
    onweaponmark,
    t,
  }: Props = $props();

  const forWeapon = $derived(weapon !== '' && onweaponmark !== undefined);
  /** All attacks by default; a weapon with its own mark opens on it. */
  let only = $state(untrack(() => weaponMark !== null));
  const onlyOne = $derived(forWeapon && only);

  interface Choice {
    edge: Edge;
    double: boolean;
    text: UiKey;
    line?: UiKey;
  }
  const PLAIN: Choice[] = [
    { edge: '', double: false, text: 'rollNormal' },
    { edge: 'adv', double: false, text: 'rollAdvantage' },
    { edge: 'dis', double: false, text: 'rollDisadvantage' },
  ];
  // The group's house rule, in the order and words of the hub's dice roller.
  const WITH_DOUBLE: Choice[] = [
    { edge: '', double: false, text: 'rollNormal' },
    { edge: 'adv', double: false, text: 'rollAdvantage' },
    { edge: 'adv', double: true, text: 'rollDoubleAdvantage', line: 'rollHighestOfThree' },
    { edge: 'dis', double: false, text: 'rollDisadvantage' },
    { edge: 'dis', double: true, text: 'rollDoubleDisadvantage', line: 'rollLowestOfThree' },
  ];
  const offersDouble = $derived(homebrew.switches.doubleEdge && ondouble !== undefined);
  const choices = $derived(offersDouble ? WITH_DOUBLE : PLAIN);
  const allEdge = $derived(edgeOf(boxState));
  // "Only <weapon>" shows what the weapon rolls with: its own mark, or the one for all attacks it follows.
  const ownMark = $derived(only && forWeapon ? weaponMark : null);
  const current = $derived(ownMark ? ownMark.edge : allEdge);
  const currentDouble = $derived(ownMark ? ownMark.double === true : double);
  // With the switch off a double mark shows as the plain one it is in the PDF.
  const isCurrent = (choice: Choice): boolean =>
    choice.edge === current && (!offersDouble || choice.double === (currentDouble && current !== ''));

  function mark(choice: Choice) {
    const to = choice.edge;
    if (forWeapon && onweaponmark) {
      if (only) {
        onweaponmark({ edge: to, double: offersDouble && choice.double });
        return onclose();
      }
      // A mark for all attacks counts for this weapon again.
      if (weaponMark) onweaponmark(null);
    }
    // Also from double advantage to double disadvantage: the kept mark names the kind.
    if (offersDouble && ondouble && (choice.double || double)) ondouble(to, choice.double);
    if (onmark) {
      if (to !== current) onmark(to);
      return onclose();
    }
    const steps = markSteps(boxState, boxes, to);
    if (steps.length) change(steps);
    onclose();
  }
</script>

<!-- Marking one weapon, the window says so: the notes for all attacks speak of the PDF's one box. -->
<Modal title={onlyOne ? fill(t.attackRollsOf, { name: weapon }) : title} onescape={onclose} closeLabel={t.close}>
  {#if roll}<p class="roll">{roll}</p>{/if}
  {#if forWeapon}
    <div class="scope">
      <span class="label" id="mark-for">{t.markFor}</span>
      <div class="seg" role="group" aria-labelledby="mark-for">
        <button type="button" aria-pressed={only} onclick={() => (only = true)}>{fill(t.markOnly, { weapon })}</button>
        <button type="button" aria-pressed={!only} onclick={() => (only = false)}>{t.markAll}</button>
      </div>
    </div>
  {/if}
  <!-- Against the character the colours swap: enemies rolling with disadvantage is good news. -->
  <div class="choices" class:against={!!onmark}>
    {#each choices as choice (choice.text)}
      <button
        type="button"
        class="choice {choice.edge}"
        aria-pressed={isCurrent(choice)}
        {disabled}
        onclick={() => mark(choice)}
      >
        {#if choice.edge}<span aria-hidden="true">{arrowOf(choice.edge, choice.double)}</span>{/if}
        <span class="words">
          {t[choice.text]}{#if choice.line}<small>{t[choice.line]}</small>{/if}
        </span>
      </button>
    {/each}
  </div>
  {#if onlyOne}
    <p class="hint">{fill(t.markOnlyNote, { weapon })}</p>
  {:else}
    {#if note}<p class="hint">{note}</p>{/if}
    <p class="hint">{hint || t.edgeHint}</p>
  {/if}
</Modal>

<style>
  .scope {
    display: grid;
    gap: 0.375rem;
    margin-bottom: 0.75rem;
  }

  .scope .label {
    font-weight: 600;
  }

  .seg {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
  }

  .seg button {
    min-height: var(--tap);
    max-width: 100%;
    padding: 0.25rem 0.875rem;
    border-radius: 0.5rem;
    overflow-wrap: anywhere;
  }

  .seg button[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 700;
  }

  .roll {
    margin: 0 0 0.75rem;
    color: var(--ink-muted);
  }

  .choices {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .choice {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 48px;
    padding: 0 0.875rem;
    border: 1px solid var(--line);
    border-radius: 0.625rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-weight: 700;
    text-align: left;
    cursor: pointer;
  }

  .words {
    display: flex;
    flex-direction: column;
    line-height: 1.25;
  }

  /* What a double mark means, in the dice roller's words: quieter than the choice itself. */
  .words small {
    color: var(--ink-muted);
    font-size: 0.8125rem;
    font-weight: 400;
  }

  .choice.adv {
    color: var(--ok);
  }

  .choice.dis {
    color: var(--hp);
  }

  .choice[aria-pressed='true'] {
    border-color: currentColor;
    background: var(--accent-soft);
  }

  .choice.adv[aria-pressed='true'] {
    background: color-mix(in srgb, var(--ok) 14%, var(--surface));
  }

  .choice.dis[aria-pressed='true'] {
    background: var(--hp-soft);
  }

  .against .choice.adv {
    color: var(--hp);
  }

  .against .choice.dis {
    color: var(--ok);
  }

  .against .choice.adv[aria-pressed='true'] {
    background: var(--hp-soft);
  }

  .against .choice.dis[aria-pressed='true'] {
    background: color-mix(in srgb, var(--ok) 14%, var(--surface));
  }

  .choice:hover:not(:disabled, [aria-pressed='true']) {
    background: var(--hover);
  }

  .hint {
    margin: 0.75rem 0 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }
</style>
