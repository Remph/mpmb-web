<!--
  A tile of the "Right now" card and the conditions window: a tap switches it. In the shape of the stat tiles, with the
  colour only while it is on, so what counts at the moment stands out: red for a condition, green for an effect, gold
  for Inspiration, blue for the reaction.
-->
<script lang="ts">
  interface Props {
    tone: 'bad' | 'good' | 'gold' | 'reaction';
    name: string;
    on: boolean;
    /** The small second line: what an effect changes, or the state in a word. */
    note?: string;
    /** A state in a word repeats what `pressed` says: seen, not read aloud. */
    quietNote?: boolean;
    /** The switch's state for a screen reader; left out for a tile that opens or removes something. */
    pressed?: boolean;
    /** Another spoken name than the visible one ("Remove Poisoned"). */
    label?: string;
    /** A tap takes it away: the × says so. */
    removes?: boolean;
    /** At the right, large: the level of exhaustion. */
    value?: number;
    opens?: boolean;
    disabled: boolean;
    onclick: () => void;
  }

  let {
    tone,
    name,
    on,
    note,
    quietNote = false,
    pressed,
    label,
    removes = false,
    value,
    opens = false,
    disabled,
    onclick,
  }: Props = $props();
</script>

<button
  type="button"
  class="now-tile {tone}"
  class:on
  aria-pressed={pressed}
  aria-label={label}
  aria-haspopup={opens ? 'dialog' : undefined}
  {disabled}
  {onclick}
>
  <span class="words">
    <span class="name">{name}</span>
    {#if note}<small aria-hidden={quietNote || undefined}>{note}</small>{/if}
  </span>
  {#if value !== undefined}<b>{value}</b>{/if}
  {#if removes}<span class="x" aria-hidden="true">✕</span>{/if}
</button>

<style>
  .now-tile {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.25rem;
    min-width: 0;
    padding: 0.125rem 0.5rem;
    /* Off is off, pressed or not: a used reaction counts as pressed and must not light up like something chosen. */
    border-color: var(--line);
    background: var(--surface);
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
    line-height: 1.15;
    text-align: left;
  }

  .now-tile:not(:disabled):hover {
    background: var(--hover);
  }

  .bad {
    --tone: var(--hp);
    --wash: var(--hp-soft);
  }

  .good {
    --tone: var(--stat-speed);
    --wash: var(--stat-speed-soft);
  }

  .gold {
    --tone: var(--gp);
    --wash: var(--gp-soft);
  }

  .reaction {
    --tone: var(--stat-ac);
    --wash: var(--stat-ac-soft);
  }

  /* The wash stays under the pointer, as on the stat tiles: the shared hover grey would hide the colour. */
  .on,
  .on:not(:disabled):hover {
    border-color: color-mix(in srgb, var(--tone) 35%, transparent);
    background: var(--wash);
    color: var(--tone);
    font-weight: 700;
  }

  .on:not(:disabled):hover {
    border-color: var(--tone);
  }

  .words {
    display: grid;
    min-width: 0;
  }

  /* A long name in one word ("Kampfunfähig") breaks with a hyphen instead of running out of a narrow tile. */
  .name {
    hyphens: auto;
    overflow-wrap: break-word;
  }

  /* An effect's name is typed, often in English: the page's German hyphens would cut "Wea-pon". */
  .good .name {
    hyphens: manual;
  }

  small {
    font-size: 0.75rem;
    overflow-wrap: break-word;
  }

  b {
    font-size: 1.125rem;
  }

  .x {
    flex: none;
    font-size: 0.75rem;
  }
</style>
