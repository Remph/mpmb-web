<!--
  One character on the start page, as a small tile: narrow and upright like in a game's character select, the portrait
  first and the name at its foot. It leaves out the subclass, the species and the last change, and names sync only when
  there is something to know. All of it opens the character; "•••" opens the window with the backup and Delete.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { fill, type Texts } from '../../i18n.ts';
  import { LINE_ICONS } from '../../line-icons.ts';
  import { look } from '../../look.svelte.ts';
  import type { Session } from '../../session.svelte.ts';
  import { emblemOf } from '../../start/emblems.ts';
  import { levelsKept, Slab, withoutSubclasses } from '../../start/slab.svelte.ts';
  import type { CharacterMeta } from '../../store/characters.ts';
  import Emblem from './Emblem.svelte';
  import SlabPicture from './SlabPicture.svelte';

  interface Props {
    session: Session;
    character: CharacterMeta;
    /** The one played last, as wide as two. */
    big: boolean;
    /** The tile's width in px while no tile is hovered: the letters' size comes from it. */
    width: number;
    onmore: () => void;
    t: Texts;
  }

  let { session, character, big, width, onmore, t }: Props = $props();

  /** From this width on the picture keeps to the right: filling the tile, it would only show a strip of the face. */
  const WIDE_FROM = 300;

  const slab = new Slab(
    untrack(() => session),
    () => character,
    () => t,
  );
</script>

<div
  class={[
    'slab',
    {
      big,
      wide: width >= WIDE_FROM,
      cut: slab.picture && slab.kind !== 'photo',
      bust: slab.picture && slab.kind === 'bust',
    },
  ]}
  role="listitem"
  data-sheet={look.current.sheetColors ? character.color : undefined}
  style:--slab-width="{width}px"
  style:--longest={slab.longest}
>
  <a class="card" aria-busy={slab.opening} href={`#/character/${character.id}`}>
    <span class="ground">
      {#if slab.picture}
        <span class="picture">
          <SlabPicture src={slab.picture} face={character.homebrew?.face} kind={slab.kind} />
        </span>
      {:else}
        <Emblem emblem={emblemOf(character.classes)} />
      {/if}
    </span>
    <span class="text">
      <span class="name">{slab.name}</span>
      <!-- "Opening …" lies over the classes, which keep their room: nothing moves under a finger. -->
      <span class={['classes', { opening: slab.opening }]}>
        <span class="was">{levelsKept(withoutSubclasses(character.classes))}</span>
        {#if slab.opening}<span class="strong">{t.cardOpening}</span>{/if}
      </span>
      {#if !slab.sync.calm}<span class="strong">{slab.sync.text}</span>{/if}
      {#if character.sheetUpdate && !character.sheetUpdate.seen}
        <span class="strong">{fill(t.updListMark, { to: character.sheetUpdate.to })}</span>
      {/if}
    </span>
  </a>
  <button
    type="button"
    class="boxed more"
    aria-haspopup="dialog"
    aria-label={fill(t.cardMore, { name: slab.name })}
    onclick={onmore}
  >
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={LINE_ICONS.more} />
    </svg>
  </button>
</div>

<style>
  /* The slant is cut out of the whole tile, as in CharacterSlab: a figure without a background stands --over higher. */
  .slab {
    --over: 0px;
    --text-left: 1.125rem;
    --text-width: calc(var(--slab-width) - var(--text-left) - var(--slant) - 0.25rem);
    --name-size: 1.25rem;
    position: relative;
    display: grid;
    flex: 1 1 0;
    min-width: 0;
    color: var(--on-fill);
    clip-path: polygon(
      var(--slant) calc(-1 * var(--over)),
      100% calc(-1 * var(--over)),
      100% 0,
      calc(100% - var(--slant)) 100%,
      0 100%,
      var(--slant) 0
    );
  }

  .slab.big {
    flex-grow: 2;
    --name-size: 1.75rem;
  }

  .slab.cut {
    --over: 12px;
    z-index: 1;
  }

  .slab:not(:first-child) {
    margin-left: calc(var(--slab-gap) - var(--slant));
  }

  /*
   * The text stays in the lower part, where the slanted left edge has come out as far as the letters: further up it
   * would cut them off. The two parts keep their ratio, so a lot of text makes the row taller. In the ratio, 14 is
   * --slant less --text-left and 18 is --text-left, in px. The upper part also keeps the text clear of "•••".
   */
  .card {
    isolation: isolate;
    display: grid;
    grid-template-rows: 14fr 18fr;
    align-items: end;
    color: inherit;
    text-decoration: none;
  }

  .ground,
  .ground::before {
    position: absolute;
    inset: 0;
  }

  .ground {
    z-index: -2;
  }

  .ground::before {
    content: '';
    background: var(--fill);
    clip-path: polygon(var(--slant) 0, 100% 0, calc(100% - var(--slant)) 100%, 0 100%);
  }

  .picture {
    --face-at: 32cqh;
    position: absolute;
    inset: 0;
  }

  .wide .picture {
    --scrim: linear-gradient(90deg, var(--fill), transparent 45%);
    left: auto;
    width: min(100%, 22rem);
  }

  .cut .picture {
    inset: calc(-1 * var(--over)) 6% auto;
    height: 74%;
  }

  /* Beside "•••", which would lie on the figure otherwise. */
  .cut.wide .picture {
    right: 2.75rem;
    left: auto;
    width: 60%;
  }

  .text {
    position: relative;
    display: grid;
    grid-row: 2;
    gap: 0.125rem;
    width: max-content;
    max-width: var(--text-width);
    margin: 0 0 0.75rem var(--text-left);
    font-size: 0.875rem;
    line-height: 1.25;
    overflow-wrap: anywhere;
  }

  .cut .text {
    text-shadow:
      0 0 3px var(--fill),
      0 0 8px var(--fill),
      0 0 16px var(--fill);
  }

  /* The tile's colour under the text, however many lines it has, fading out over the picture. */
  .slab:not(.cut) .text::before {
    content: '';
    position: absolute;
    z-index: -1;
    inset: -2.5rem -100vw -1rem;
    background: linear-gradient(
      180deg,
      transparent,
      color-mix(in srgb, var(--fill) 88%, transparent) 2.5rem,
      var(--fill) 4rem
    );
  }

  .name {
    font-family: var(--font-display, var(--font));
    /* The widest letters, as in CharacterSlab. The least size still holds 13 of them on a line ("Thunderhammer"). */
    font-size: max(0.8125rem, min(var(--name-size), calc(var(--text-width) / var(--longest) / 0.62)));
    font-variation-settings: 'CASL' 1;
    font-weight: 900;
    line-height: 1.06;
    text-wrap: balance;
  }

  .classes {
    display: grid;
    /* A line's room without a class too, for "Opening …". */
    min-height: 1.25em;
  }

  .classes > * {
    grid-area: 1 / 1;
  }

  .classes.opening .was {
    visibility: hidden;
  }

  .strong {
    font-weight: 700;
  }

  /* On the big tiles these words stand in the middle of a line. */
  .strong::first-letter {
    text-transform: uppercase;
  }

  /* The tile's cut would cut an outline off: the ring goes around the text instead. */
  .card:focus-visible {
    outline: none;
  }

  .card:focus-visible .text {
    outline: 3px solid var(--on-fill);
    outline-offset: 3px;
  }

  .card:hover .name,
  .card:focus-visible .name {
    text-decoration: underline;
    text-decoration-thickness: 2px;
    text-underline-offset: 3px;
  }

  .more {
    position: absolute;
    top: 0.125rem;
    right: 0.25rem;
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--on-fill);
  }

  /* A small disc inside the touch target: the dots read on a white photo, and little of the picture is lost. */
  .more::before {
    content: '';
    position: absolute;
    inset: 8px;
    border-radius: 50%;
  }

  .slab:has(.picture):not(.cut) .more::before {
    background: rgb(0 0 0 / 0.5);
  }

  .more:not(:disabled):hover {
    background: none;
  }

  .more:not(:disabled):hover::before {
    background: rgb(0 0 0 / 0.65);
  }

  .more:focus-visible {
    outline-color: var(--on-fill);
    outline-offset: -5px;
  }

  .more svg {
    position: relative;
    width: 1.125rem;
    fill: currentColor;
    /* Feather's dots are small circles with a line around them. */
    stroke: currentColor;
    stroke-width: 2.5;
  }

  @media (max-width: 699px) {
    .slab {
      --text-left: 0.875rem;
    }

    /* The same with this --slant and --text-left. */
    .card {
      grid-template-rows: 8fr 14fr;
    }
  }

  @media (hover: hover) and (min-width: 700px) and (prefers-reduced-motion: no-preference) {
    .slab {
      transition: flex-grow 0.3s cubic-bezier(0.2, 0.8, 0.2, 1);
    }

    .slab:hover {
      flex-grow: 1.15;
    }

    .slab.big:hover {
      flex-grow: 2.15;
    }
  }
</style>
