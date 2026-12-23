<!--
  The bar on top of a character's screens (play view, Build screen): the way back, the character's name,
  whether the last change is saved, and the screen's own buttons.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Texts } from '../i18n.ts';
  import type { OpenCharacter } from '../session.svelte.ts';
  import { typing } from '../typed.svelte.ts';

  interface Props {
    open: OpenCharacter;
    back: { href: string; label: string };
    t: Texts;
    children: Snippet;
    /** When given, a last button folds the bar away (the play view). */
    onfold?: () => void;
    /** Phones: one row, the way back as an arrow, the name cut short rather than wrapped. */
    compact?: boolean;
    /** Right after the name (phones: the companions' "+1 ▾" switcher). */
    afterName?: Snippet;
    /** With sync on: whether the last change reached the service; "Synced" instead of "Saved" then. */
    sync?: 'synced' | 'waiting' | 'offline' | null;
    /** One of MPMB's windows waits for the player's answer: the work can't go on before it. */
    asking?: boolean;
  }

  let { open, back, t, children, onfold, compact = false, afterName, sync = null, asking = false }: Props = $props();

  /** While MPMB waits for an answer nothing is being saved: the bar says who it waits for, without the spinner. */
  const waiting = $derived(asking && (open.status === 'working' || open.status === 'saving'));

  /** Text in a box that is only saved a moment after the last key: "Saved" would be wrong until then. */
  const unsaved = $derived(open.status === 'saved' && typing.unsaved);
  const savedText = $derived(
    unsaved ? t.notSavedYet : sync === 'synced' ? `✓ ${t.synced}` : sync === 'offline' ? t.savedHere : t.saved,
  );
  const statusText = $derived(
    {
      opening: t.opening,
      working: t.saving,
      saving: t.saving,
      saved: savedText,
      error: '',
      elsewhere: '',
      readonly: t.syncReadOnlyBar,
    }[open.status],
  );
</script>

<header class="top" class:compact>
  <div class="plate">
    {#if compact}
      <a class="back" href={back.href} aria-label={back.label}><span aria-hidden="true">‹</span></a>
    {:else}
      <a class="back" href={back.href}>← {back.label}</a>
    {/if}
    <div class="who">
      {#if afterName}
        <div class="name-line">
          <h1>{open.meta.name || t.unnamed}</h1>
          {@render afterName()}
        </div>
      {:else}
        <h1>{open.meta.name || t.unnamed}</h1>
      {/if}
      <p>{[open.meta.classes, open.meta.species].filter(Boolean).join(' · ')}</p>
    </div>
  </div>
  {#if waiting}
    <span class="status waiting" aria-live="polite">{compact ? t.waitingShort : t.waitingAnswer}</span>
  {:else if statusText}
    <span
      class="status"
      class:busy={open.status !== 'saved' && open.status !== 'readonly'}
      class:synced={open.status === 'saved' && !unsaved && sync === 'synced'}
      aria-live={unsaved ? 'off' : 'polite'}
    >
      {statusText}
    </span>
  {/if}
  <div class="actions">
    {@render children()}
    {#if onfold}
      <button type="button" class="fold" aria-label={t.foldBar} title={t.foldBar} onclick={onfold}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 15l6-6 6 6" /></svg>
      </button>
    {/if}
  </div>
</header>

<style>
  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.75rem;
    /* The bar spans the screen; its contents line up with the page below, which stops at --page-max. */
    padding: 0.375rem max(1rem, env(safe-area-inset-right), calc((100% - var(--page-max)) / 2 + 1rem)) 0.375rem
      max(1rem, env(safe-area-inset-left), calc((100% - var(--page-max)) / 2 + 1rem));
    border-bottom: 1px solid var(--line);
    /* A theme may paint the bar (Campfire's sky, with its own letter colours); Purple keeps the card colour. */
    background: var(--bar, var(--surface));
    color: var(--on-bar, var(--ink));
  }

  .plate {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 0.75rem;
    min-width: min-content;
  }

  /*
   * With sheet colours, the way back and the name stand on a slab in the character's colour, like theirs on the start
   * page. It comes in from the window's edge; what sticks out there is cut off by #app (app.css).
   */
  :global([data-sheet]) .top:not(.compact) {
    /* Where the buttons need a second row, it starts below the slab. */
    row-gap: 0.625rem;
  }

  :global([data-sheet]) .top:not(.compact) .plate {
    --slab-lean: 1.25rem;
    position: relative;
    isolation: isolate;
    align-self: stretch;
    max-width: 46rem;
    margin-right: auto;
    padding-right: calc(var(--slab-lean) + 0.5rem);
    color: var(--on-fill);
  }

  :global([data-sheet]) .top:not(.compact) .plate::before {
    content: '';
    position: absolute;
    z-index: -1;
    inset: -0.375rem 0 -0.375rem -100vmax;
    background: var(--fill);
    clip-path: polygon(0 0, 100% 0, calc(100% - var(--slab-lean)) 100%, 0 100%);
  }

  /* On a phone the bar is one row with hardly any room beside the name: all of it in the colour. */
  :global([data-sheet]) .top.compact {
    --bar-icon: var(--on-fill);
    --hover: color-mix(in srgb, var(--on-fill) 18%, transparent);
    background: var(--fill);
  }

  :global([data-sheet]) .top.compact,
  :global([data-sheet]) .plate {
    --on-bar: var(--on-fill);
    --on-bar-muted: var(--on-fill-muted);
    --on-bar-link: var(--on-fill);
  }

  .back {
    display: inline-flex;
    align-items: center;
    min-height: var(--tap);
    white-space: nowrap;
    color: var(--on-bar-link, var(--accent));
    font-weight: 500;
    text-decoration: none;
  }

  .who {
    flex: 1 1 auto;
    /* From 0 up, so a long line of classes doesn't count as the least it needs. */
    width: 0;
    min-width: 12rem;
    line-height: 1.2;
  }

  h1 {
    margin: 0;
    font-size: 1.125rem;
    font-weight: 800;
  }

  .who p {
    margin: 0;
    overflow: hidden;
    color: var(--on-bar-muted, var(--ink-muted));
    font-size: 0.875rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .status {
    color: var(--on-bar-muted, var(--ink-muted));
    font-size: 0.875rem;
  }

  /* On a tablet the bar is just wide enough for one row. The words about saving change with every tap and every pause
     in typing, so they get a place of a fixed size, in two short lines: a longer one once pushed the buttons into a
     second row, and the page below jumped. */
  @media (max-width: 1099px) {
    .top:not(.compact) .status {
      width: 6.75rem;
      font-size: 0.8125rem;
      line-height: 1.2;
      text-align: end;
    }

    .top:not(.compact) .who {
      min-width: 8.5rem;
    }

    .top:not(.compact) h1 {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  /* MPMB waits for the player: the "where you are" colour and a dot, no spinner (nothing is being saved). */
  .status.waiting {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    color: var(--on-bar, var(--accent));
    font-weight: 700;
  }

  .status.waiting::before {
    content: '';
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: currentcolor;
  }

  .status.synced {
    /* A painted bar (Campfire) keeps its own letter colour: green on its sky would be hard to read. */
    color: var(--on-bar, var(--ok));
    font-weight: 700;
  }

  .status.busy::before {
    content: '';
    display: inline-block;
    width: 0.75rem;
    height: 0.75rem;
    margin-right: 0.375rem;
    border: 2px solid var(--line);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
    vertical-align: -0.1rem;
  }

  @keyframes spin {
    to {
      transform: rotate(1turn);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .status.busy::before {
      animation: none;
    }
  }

  .actions {
    display: flex;
    gap: 0.5rem;
  }

  /* Round and quiet: it moves the bar, it isn't one of the screen's actions. */
  .fold {
    display: inline-grid;
    place-items: center;
    padding: 0;
    border-radius: 50%;
    color: var(--accent);
  }

  .fold svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 2.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  /* Phones: one row of 56 px; the name and the classes cut short with an ellipsis instead of wrapping. */
  .compact {
    flex-wrap: nowrap;
    gap: 0.25rem;
    padding: 0.25rem max(0.25rem, env(safe-area-inset-right)) 0.25rem max(0.25rem, env(safe-area-inset-left));
  }

  .compact .plate {
    gap: 0.25rem;
    min-width: 0;
  }

  .compact .back {
    justify-content: center;
    width: var(--tap);
    flex: none;
    font-size: 1.75rem;
    line-height: 1;
  }

  .compact .who {
    min-width: 0;
  }

  /* The name gives way to what follows it: the name is cut short, the switcher stays whole. */
  .name-line {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    min-width: 0;
  }

  .name-line h1 {
    min-width: 0;
  }

  .compact h1 {
    overflow: hidden;
    font-size: 1rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .compact .who p {
    font-size: 0.8125rem;
  }

  .compact .status {
    flex: none;
    /* Two short lines rather than one long one: offline, "Auf diesem Gerät gespeichert" left the name three
       letters on a 320 px phone. */
    max-width: 6.75rem;
    font-size: 0.8125rem;
    line-height: 1.2;
    text-align: end;
  }

  .compact .actions {
    flex: none;
  }
</style>
