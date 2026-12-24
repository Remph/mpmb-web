<!--
  A scene for a page with nothing on it yet: the game master's slab from the start page, dragon and all, with what to do
  first. Its colours are the slab's own, in every theme: the page's accent is too dark on it by day.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Emblem from '../start/Emblem.svelte';

  interface Props {
    title: string;
    children: Snippet;
  }

  let { title, children }: Props = $props();
</script>

<section class="slab" aria-label={title}>
  <span class="dragon"><Emblem emblem="dm" /></span>
  <div class="text">
    <h2>{title}</h2>
    {@render children()}
  </div>
</section>

<style>
  .slab {
    /* Words and the filled button take what the top bar lights its words with. */
    --lit: var(--on-bar-link, var(--on-fill));
    --button-ink: var(--lit);
    --slant: 1.375rem;

    position: relative;
    min-width: 0;
    padding: 1.625rem 2.75rem 1.625rem 2.5rem;
    background: var(--fill-dm);
    color: var(--on-fill);
    clip-path: polygon(var(--slant) 0, 100% 0, calc(100% - var(--slant)) 100%, 0 100%);
  }

  .slab :global(.primary) {
    --fill-button: var(--lit);
    --on-fill-button: var(--fill-dm);
  }

  .slab :global(:focus-visible) {
    outline-color: var(--on-fill);
  }

  .text {
    position: relative;
  }

  .text > :global(p) {
    max-width: 52ch;
    margin: 0 0 1rem;
  }

  h2 {
    margin: 0 0 0.25rem;
    font-family: var(--font-display, var(--font));
    font-size: 1.75rem;
    font-variation-settings: 'CASL' 1;
    font-weight: 900;
    line-height: 1.15;
    text-wrap: balance;
  }

  .dragon {
    --emblem-top: -3rem;
    --emblem-height: 19rem;

    position: absolute;
    inset: 0;
  }

  @media (width < 700px) {
    .slab {
      padding: 1.25rem 1.125rem;
      clip-path: none;
    }

    h2 {
      font-size: 1.5rem;
    }

    .dragon {
      --emblem-top: -1.25rem;
      --emblem-height: 12rem;
      overflow: hidden;
    }
  }
</style>
