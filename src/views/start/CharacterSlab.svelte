<!--
  One character on the start page: a slanted slab in the colour of their sheet, with the portrait or the class emblem.
  All of it opens the character; "•••" in its corner opens the window with the backup and Delete.
-->
<script lang="ts">
  import { fill, type Texts } from '../../i18n.ts';
  import { look } from '../../look.svelte.ts';
  import { pictureKind, SAFE_PICTURE, type PictureKind } from '../../play/pictures.ts';
  import type { Session } from '../../session.svelte.ts';
  import { changedText } from '../../start/changed.ts';
  import { emblemOf } from '../../start/emblems.ts';
  import { keepPicture, pictureRead } from '../../start/portrait.ts';
  import type { CharacterMeta } from '../../store/characters.ts';
  import Emblem from './Emblem.svelte';
  import { mock } from '../../start/mock.svelte.ts';
  import SlabPicture from './SlabPicture.svelte';

  interface Props {
    session: Session;
    character: CharacterMeta;
    /** The one played last, bigger than the others. */
    big: boolean;
    /** The slab's width in px while no slab is hovered: the name's size and the text's lines come from it. */
    width: number;
    /** On phones: the slabs lie below each other, and the styles for that say where the text goes. */
    stacked: boolean;
    onmore: () => void;
    t: Texts;
  }

  let { session, character, big, width, stacked, onmore, t }: Props = $props();

  /** From this width on the text stands beside the picture instead of under it. */
  const WIDE_FROM = 400;
  /** Below it only the class and the level: "Paladin (Oath of Devotion) 8" would push the name into the picture. */
  const LONG_FROM = 330;

  const name = $derived(character.name || t.unnamed);
  // "Paladin (Oath of Devotion) 8, Warlock (Fiend Patron) 2" → "Paladin 8, Warlock 2"
  // Try it: https://regex101.com/?regex=%20%5C(%5B%5E)%5D*%5C)&flags=g&testString=Paladin%20(Oath%20of%20Devotion)%208
  const short = $derived(width < LONG_FROM ? character.classes.replace(/ \([^)]*\)/g, '') : character.classes);
  // A level never starts a line: "Warlock 2" breaks before "Warlock". A space before a digit, as in "Paladin 8".
  // Try it: https://regex101.com/?regex=%20(%3F%3D%5Cd)&flags=g&testString=Paladin%208%2C%20Warlock%202
  const classes = $derived(short.replace(/ (?=\d)/g, '\u00a0'));
  /** The longest word of the name: it sets the letters' size where the slab is too narrow for it. */
  const longest = $derived(Math.max(...name.split(' ').map((word) => word.length)));
  const thumb = $derived(character.portrait && SAFE_PICTURE.test(character.portrait) ? character.portrait : '');
  const opening = $derived(session.opening === character.id);
  const lease = $derived(session.sync.heldElsewhere(character.id));
  const mark = $derived(session.sync.mark(character));
  const synced = $derived(
    lease
      ? fill(t.syncCardOpenOn, { device: lease.device })
      : mark === 'synced'
        ? t.syncCardSynced
        : mark === 'waiting'
          ? session.sync.auto
            ? t.syncCardWaiting
            : t.syncCardHereOnly
          : '',
  );

  let full = $state<{ thumb: string; src: string } | null>(null);
  let measured = $state<{ thumb: string; kind: PictureKind } | null>(null);
  const picture = $derived(full?.thumb === thumb ? full.src : (thumb && pictureRead(character.id, thumb)) || thumb);
  // Until it is measured, a PNG counts as a figure: the app keeps photos as JPEG.
  const kind = $derived(
    measured?.thumb === thumb ? measured.kind : thumb.startsWith('data:image/png') ? 'figure' : 'photo',
  );

  $effect(() => {
    const [id, small] = [character.id, thumb];
    if (small) void Promise.all([measure(small), sharpen(id, small)]).catch(() => undefined);
  });

  async function measure(small: string) {
    measured = { thumb: small, kind: await pictureKind(small) };
  }

  /** Puts the full picture in the small one's place once the browser has decoded it, so nothing blinks. */
  async function sharpen(id: string, small: string) {
    if (pictureRead(id, small)) return;
    const src = await session.portraitOf(id);
    if (!src) return;
    const image = new Image();
    image.src = src;
    await image.decode();
    keepPicture(id, small, src);
    full = { thumb: small, src };
  }
</script>

<div
  class={[
    'slab',
    { big, wide: !stacked && width >= WIDE_FROM, cut: thumb && kind !== 'photo', bust: thumb && kind === 'bust' },
  ]}
  role="listitem"
  data-sheet={look.current.sheetColors ? character.color : undefined}
  style:--slab-width="{width}px"
  style:--longest={longest}
>
  <a class="card" aria-busy={opening} href={`#/character/${character.id}`}>
    <span class="ground">
      {#if picture}
        <span class="picture"><SlabPicture src={picture} face={character.homebrew?.face} {kind} /></span>
      {:else}
        <Emblem emblem={emblemOf(character.classes)} />
      {/if}
    </span>
    <span class="text">
      <span class="name">{name}</span>
      {#if classes}<span class="line">{classes}</span>{/if}
      {#if character.species}<span class="line">{character.species}</span>{/if}
      {#if mock.numbers && mock.values[name]}
        <span class="numbers">
          <span><b>{mock.values[name][0]}</b>{t.locale.startsWith('de') ? 'TP' : 'HP'}</span><span><b>{mock.values[name][1]}</b>{t.locale.startsWith('de') ? 'RK' : 'AC'}</span>
        </span>
      {/if}
      <!-- "Opening …" lies over the line, which keeps its room: nothing moves under a finger, also where the line
           needs two rows. -->
      <span class={['state', { opening }]}>
        <span class="was">
          {changedText(character.updated, t)}{#if synced}, <span class={{ strong: mark !== 'synced' || lease }}>
              {synced}
            </span>{/if}
        </span>
        {#if opening}<span class="opening-mark">{t.cardOpening}</span>{/if}
      </span>
      {#if character.sheetUpdate && !character.sheetUpdate.seen}
        <span class="state strong">{fill(t.updListMark, { to: character.sheetUpdate.to })}</span>
      {/if}
    </span>
  </a>
  <button
    type="button"
    class="boxed more"
    aria-haspopup="dialog"
    aria-label={fill(t.cardMore, { name })}
    onclick={onmore}
  >
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="4.5" cy="12" r="2.25" /><circle cx="12" cy="12" r="2.25" /><circle cx="19.5" cy="12" r="2.25" />
    </svg>
  </button>
</div>

<style>
  /*
   * The slant is cut out of the whole slab, so taps on a cut-off corner go to the neighbour that lies there. A figure
   * without a background stands over the top edge: for it the cut starts --over higher, and only the ground below
   * (the colour) keeps the slab's own edge.
   */
  .slab {
    --over: 0px;
    --text-left: 2.25rem;
    --text-width: calc(var(--slab-width) - var(--text-left) - var(--slant) - 0.5rem);
    --name-size: clamp(1.4rem, calc(var(--slab-width) * 0.08), 2.75rem);
    position: relative;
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
    --name-size: clamp(1.75rem, calc(var(--slab-width) * 0.075), 3.75rem);
  }

  .slab.wide {
    --text-left: 3rem;
  }

  .slab.cut {
    --over: 20px;
    z-index: 1;
  }

  /* Side by side the slabs' boxes overlap by the slant, less the gap one sees between them. */
  .slab:not(:first-child) {
    margin-left: calc(var(--slab-gap) - var(--slant));
  }

  .card {
    /* Its own layers: the ground, the text's colour above it, the text. */
    isolation: isolate;
    display: block;
    height: 100%;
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

  /* A little shade on top for "•••"; the colour behind the text comes with the text (.text::before). */
  .picture {
    --shade: linear-gradient(0deg, transparent 72%, rgb(0 0 0 / 0.5));
    --scrim: var(--shade);
    position: absolute;
    inset: 0;
  }

  /* A wide slab: the picture at the right, about as wide as it is tall, the text beside it. */
  .wide .picture {
    --scrim: linear-gradient(90deg, var(--fill), transparent 55%), var(--shade);
    left: auto;
    width: min(100%, 36rem);
  }

  .cut .picture {
    inset: calc(-1 * var(--over)) 7% auto auto;
    width: 88%;
    height: 66%;
  }

  .cut.wide .picture {
    right: 9%;
    width: 70%;
    height: 88%;
  }

  /* One that ends at the chest or the coat stands on the slab's lower edge, where there is room beside the text. */
  .cut.bust.wide .picture {
    --hang: auto;
    --stand: 0px;
    --bust-fade: none;
    width: 64%;
    height: calc(100% + var(--over));
  }

  /* Where a long line still reaches the figure, the colour glows around the letters. */
  .cut .text {
    text-shadow:
      0 0 3px var(--fill),
      0 0 8px var(--fill),
      0 0 16px var(--fill);
  }

  /* At most as wide as the slab is at rest: a neighbour that grows under the pointer breaks no line anew. */
  .text {
    position: absolute;
    bottom: 1.375rem;
    left: var(--text-left);
    display: grid;
    gap: 0.125rem;
    width: max-content;
    max-width: var(--text-width);
    overflow-wrap: anywhere;
  }

  /*
   * The slab's colour under the text, however many lines it has: full up to the name, then fading out over the picture.
   * A white photo would swallow the letters otherwise.
   */
  .slab:not(.cut) .text::before {
    content: '';
    position: absolute;
    z-index: -1;
    inset: -4rem -100vw -2rem;
    background: linear-gradient(
      180deg,
      transparent,
      color-mix(in srgb, var(--fill) 85%, transparent) 4.25rem,
      var(--fill) 6rem
    );
  }

  /* Beside the text the picture stays free: the colour fades out to that side too. */
  .slab.wide:not(.cut) .text::before {
    right: -9rem;
    mask-image: linear-gradient(90deg, black calc(100% - 9rem), transparent);
  }

  .name {
    margin-bottom: 0.375rem;
    font-family: var(--font-display, var(--font));
    /* A letter of the widest title face is up to 0.62 em wide in names with many wide ones ("Thunderhammer"). */
    font-size: max(1rem, min(var(--name-size), calc(var(--text-width) / var(--longest) / 0.62)));
    font-variation-settings: 'CASL' 1;
    font-weight: 900;
    line-height: 1.04;
    text-wrap: balance;
  }

  .line {
    line-height: 1.3;
  }

  .numbers { display: flex; gap: 1.25rem; margin-top: 0.25rem; font-weight: 700; font-size: 0.875rem; }
  .numbers span { display: flex; align-items: baseline; gap: 0.3rem; }
  .numbers b { font-family: var(--font-display, var(--font)); font-weight: 900; font-size: 1.5rem; line-height: 1.1; }
  .big .numbers b { font-size: 2rem; }

  .state {
    display: grid;
    margin-top: 0.25rem;
    font-size: 0.875rem;
    line-height: 1.3;
  }

  .state > * {
    grid-area: 1 / 1;
  }

  .state.opening .was {
    visibility: hidden;
  }

  .strong,
  .opening-mark {
    font-weight: 700;
  }

  .opening-mark::before {
    content: '';
    display: inline-block;
    width: 0.75rem;
    height: 0.75rem;
    margin-right: 0.375rem;
    border: 2px solid color-mix(in srgb, var(--on-fill) 40%, transparent);
    border-top-color: var(--on-fill);
    border-radius: 50%;
    animation: turn 0.8s linear infinite;
    vertical-align: -0.1rem;
  }

  @keyframes turn {
    to {
      transform: rotate(360deg);
    }
  }

  /* The slab's cut would cut an outline off: the ring goes around the text instead. */
  .card:focus-visible {
    outline: none;
  }

  .card:focus-visible .text {
    outline: 3px solid var(--on-fill);
    outline-offset: 6px;
  }

  .card:hover .name,
  .card:focus-visible .name {
    text-decoration: underline;
    text-decoration-thickness: 2px;
    text-underline-offset: 3px;
  }

  .more {
    position: absolute;
    top: 0.625rem;
    right: 0.875rem;
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--on-fill);
  }

  .slab:has(.picture):not(.cut) .more {
    background: rgb(0 0 0 / 0.5);
  }

  .more:not(:disabled):hover {
    background: rgb(0 0 0 / 0.65);
  }

  .more:focus-visible {
    outline-color: var(--on-fill);
    outline-offset: -3px;
  }

  .more svg {
    width: 1.375rem;
    fill: currentColor;
  }

  /* On phones the slabs lie on top of each other, slanted along their long sides. */
  @media (max-width: 699px) {
    .slab,
    .slab.big {
      --text-left: 1.25rem;
      --text-width: calc(var(--slab-width) - 2.5rem);
      --name-size: 1.75rem;
      display: grid;
      flex: none;
      min-height: 178px;
      clip-path: polygon(
        0 calc(var(--rise) - var(--over)),
        100% calc(-1 * var(--over)),
        100% calc(100% - var(--rise)),
        0 100%
      );
    }

    .slab.big {
      min-height: 280px;
    }

    /* In the slab's flow, so that a long name with several classes makes the slab taller instead of being cut off. */
    .card {
      display: grid;
      align-items: end;
      height: auto;
      padding: calc(var(--rise) + 0.5rem) 0 1.625rem;
    }

    .slab:not(.big) {
      --text-width: calc(var(--slab-width) * 0.66 - 1.25rem);
      --name-size: 1.625rem;
    }

    .slab.cut {
      --over: 6px;
    }

    .slab:not(:first-child) {
      margin: calc(var(--slab-gap) - var(--rise)) 0 0;
    }

    .ground::before {
      clip-path: polygon(0 var(--rise), 100% 0, 100% calc(100% - var(--rise)), 0 100%);
    }

    .slab:not(.big) .picture {
      --scrim: linear-gradient(90deg, var(--fill), transparent 70%), var(--shade);
      left: auto;
      width: 58%;
    }

    .big .picture {
      --face-at: 27cqh;
      --scrim: var(--shade);
      width: 100%;
    }

    .slab.big:not(.cut) .text::before {
      right: -100vw;
      mask-image: none;
    }

    /* The low slabs have the picture beside the text: the colour runs the slab's full height and fades to the right. */
    .slab:not(.big, .cut) .text::before {
      inset: -100vh -4rem -100vh -100vw;
      background: linear-gradient(
        270deg,
        transparent,
        color-mix(in srgb, var(--fill) 85%, transparent) 4rem,
        var(--fill) 7rem
      );
      mask-image: none;
    }

    .slab.cut:not(.big) .picture {
      right: 3rem;
      width: 50%;
      height: 86%;
    }

    .slab.cut.big .picture {
      right: 3.25rem;
      width: 70%;
      height: 66%;
    }

    .text {
      position: relative;
      bottom: auto;
    }

    .slab:not(.big) .name {
      margin-bottom: 0.25rem;
    }

    .slab:not(.big) .line {
      font-size: 0.9375rem;
      line-height: 1.25;
    }

    .more {
      top: 1.375rem;
      right: 0.5rem;
    }
  }

  @media (hover: hover) and (min-width: 700px) and (prefers-reduced-motion: no-preference) {
    .slab {
      transition: flex-grow 0.3s cubic-bezier(0.2, 0.8, 0.2, 1);
    }

    .slab:hover {
      flex-grow: 1.1;
    }

    .slab.big:hover {
      flex-grow: 2.15;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .opening-mark::before {
      animation: none;
    }
  }
</style>
