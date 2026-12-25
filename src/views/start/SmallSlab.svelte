<!-- MOCK: one character as a small tile. variant "low": today's slab, lower; "select": a narrow tile, the picture first. -->
<script lang="ts">
  import { fill, type Texts } from '../../i18n.ts';
  import { look } from '../../look.svelte.ts';
  import { pictureKind, SAFE_PICTURE, type PictureKind } from '../../play/pictures.ts';
  import type { Session } from '../../session.svelte.ts';
  import { emblemOf } from '../../start/emblems.ts';
  import type { CharacterMeta } from '../../store/characters.ts';
  import Emblem from './Emblem.svelte';
  import SlabPicture from './SlabPicture.svelte';

  interface Props {
    session: Session;
    character: CharacterMeta;
    big: boolean;
    variant: 'low' | 'select';
    onmore: () => void;
    t: Texts;
  }
  let { session, character, big, variant, onmore, t }: Props = $props();
  const name = $derived(character.name || t.unnamed);
  const classes = $derived(character.classes.replace(/ \([^)]*\)/g, '').replace(/ (?=\d)/g, '\u00a0'));
  const thumb = $derived(character.portrait && SAFE_PICTURE.test(character.portrait) ? character.portrait : '');
  let src = $state('');
  let measured = $state<PictureKind | null>(null);
  const kind = $derived(measured ?? (thumb.startsWith('data:image/png') ? 'figure' : 'photo'));
  const longest = $derived(Math.max(...name.split(' ').map((word) => word.length)));
  const lease = $derived(session.sync.heldElsewhere(character.id));
  const waiting = $derived(session.sync.mark(character) === 'waiting');
  $effect(() => {
    if (!thumb) return;
    void pictureKind(thumb).then((k) => (measured = k));
    void session.portraitOf(character.id).then((full) => (src = full ?? ''));
  });
</script>

<div
  class={['slab', variant, { big, cut: thumb && kind !== 'photo', bust: thumb && kind === 'bust' }]}
  role="listitem"
  data-sheet={look.current.sheetColors ? character.color : undefined}
  style:--longest={longest}
>
  <a class="card" href={`#/character/${character.id}`}>
    <span class="ground">
      {#if thumb}
        <span class="picture"><SlabPicture src={src || thumb} face={character.homebrew?.face} {kind} /></span>
      {:else}
        <Emblem emblem={emblemOf(character.classes)} />
      {/if}
    </span>
    <span class="text">
      <span class="name">{name}</span>
      {#if classes}<span class="line">{classes}</span>{/if}
      {#if lease}<span class="line strong">{fill(t.syncCardOpenOn, { device: lease.device })}</span>
      {:else if waiting}<span class="line strong">{t.syncCardWaiting}</span>{/if}
    </span>
  </a>
  <button type="button" class="boxed more" aria-label={fill(t.cardMore, { name })} onclick={onmore}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="4.5" cy="12" r="2.25" /><circle cx="12" cy="12" r="2.25" /><circle cx="19.5" cy="12" r="2.25" />
    </svg>
  </button>
</div>

<style>
  .slab {
    --over: 0px;
    container-type: inline-size;
    position: relative;
    flex: 1 1 0;
    min-width: 0;
    height: 100%;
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
  .slab.big { flex-grow: 2; }
  .slab.cut { --over: 12px; z-index: 1; }
  .slab:not(:first-child) { margin-left: calc(var(--slab-gap) - var(--slant)); }
  .card { isolation: isolate; display: block; height: 100%; color: inherit; text-decoration: none; }
  .ground, .ground::before { position: absolute; inset: 0; }
  .ground { z-index: -2; }
  .ground::before {
    content: '';
    background: var(--fill);
    clip-path: polygon(var(--slant) 0, 100% 0, calc(100% - var(--slant)) 100%, 0 100%);
  }
  .picture { position: absolute; inset: 0; }
  .text { position: absolute; display: grid; gap: 0.125rem; }
  .name {
    font-family: var(--font-display, var(--font));
    font-variation-settings: 'CASL' 1;
    font-weight: 900;
    line-height: 1.06;
    text-wrap: balance;
  }
  .line { font-size: 0.875rem; line-height: 1.25; }
  .strong { font-weight: 700; }
  .card:hover .name { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 3px; }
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
  .more svg { position: relative; width: 1.125rem; fill: currentColor; }
  /* A small dark disc inside the 44 px target, so the dots read on a white photo and hide little of it. */
  .slab:has(.picture):not(.cut) .more::before { content: ''; position: absolute; inset: 8px; border-radius: 50%; background: rgb(0 0 0 / 0.55); }

  /* low: words on the left, the face at the right */
  .low .text {
    top: 0;
    bottom: 0;
    left: calc(var(--slant) + 0.875rem);
    align-content: center;
    width: calc(100% - var(--slant) - 0.875rem - min(38%, 9rem));
  }
  .low .name { font-size: min(1.375rem, calc((100cqw - var(--slant) - 0.875rem - min(38cqw, 9rem)) / var(--longest) / 0.6)); }
  .low.big .name { font-size: 1.875rem; }
  .low .picture {
    --scrim: linear-gradient(90deg, var(--fill), transparent 50%), linear-gradient(0deg, transparent 60%, rgb(0 0 0 / 0.4));
    left: auto;
    width: min(60%, 15rem);
  }
  .low.big .picture { width: min(60%, 22rem); }
  .low.cut .picture { inset: calc(-1 * var(--over)) 2.75rem 0 auto; width: 9rem; }
  .low.cut { --hang: auto; --stand: 0px; --bust-fade: none; }
  .low :global(svg) { --emblem-top: -10%; }

  /* select: the picture fills the tile, the name stands at its foot */
  .select .text {
    right: calc(var(--slant) + 0.25rem);
    bottom: 0.75rem;
    left: 1.125rem;
  }
  .select .name { font-size: max(1rem, min(1.25rem, calc((100cqw - var(--slant) - 1.375rem) / var(--longest) / 0.6))); overflow-wrap: anywhere; }
  .select.big .name { font-size: 1.75rem; }
  .select .picture { --face-at: 32cqh; --scrim: linear-gradient(0deg, transparent 72%, rgb(0 0 0 / 0.5)); }
  .select:not(.cut) .text::before {
    content: '';
    position: absolute;
    z-index: -1;
    inset: -2.5rem -100vw -1rem;
    background: linear-gradient(180deg, transparent, color-mix(in srgb, var(--fill) 88%, transparent) 2.5rem, var(--fill) 4rem);
  }
  .select.cut .picture { inset: calc(-1 * var(--over)) 6% auto; height: 74%; }
  .select.cut .text { text-shadow: 0 0 3px var(--fill), 0 0 8px var(--fill), 0 0 16px var(--fill); }

  @media (max-width: 699px) {
    .slab.low {
      height: 92px;
      clip-path: polygon(0 calc(var(--rise) - var(--over)), 100% calc(-1 * var(--over)), 100% calc(100% - var(--rise)), 0 100%);
    }
    .slab.low.big { height: 128px; }
    .slab.low:not(:first-child) { margin: calc(var(--slab-gap) - var(--rise)) 0 0; }
    .low .ground::before { clip-path: polygon(0 var(--rise), 100% 0, 100% calc(100% - var(--rise)), 0 100%); }
    .low .text { left: 1.25rem; width: calc(100% - 1.25rem - 9rem); }
    .low.cut { --over: 6px; }
    .low .name { font-size: 1.25rem; }
    .low.big .name { font-size: min(1.625rem, calc((100cqw - 10.75rem) / var(--longest) / 0.6)); }
    .low .more { top: 0.875rem; }
    .select.cut .picture { right: 2.75rem; }
    .select.cut:not(.big) .picture { right: 1.5rem; }
    .low.cut .picture { width: 6.5rem; right: 2.75rem; }
    .low.big .text { width: calc(100% - 1.25rem - 9.5rem); }
  }
</style>
