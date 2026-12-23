<!--
  The guide's card on top of a step: where the player is, what the step is about, and one tip. The accent ground says
  "the guide speaks"; it has no surface of its own beyond that. Phones leave out the eyebrow (the step picker above
  says "Step 2 of 9" already).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    /** "Step 2 of 9". */
    eyebrow: string;
    title: string;
    body?: string;
    tipHead?: string;
    tip?: string;
    /** A button next to the tip (the ability scores' suggestion). */
    action?: Snippet;
  }

  let { eyebrow, title, body = '', tipHead = '', tip = '', action }: Props = $props();
</script>

<section class="card" aria-labelledby="guide-card-title">
  <span class="eyebrow">{eyebrow}</span>
  <h2 id="guide-card-title" tabindex="-1">{title}</h2>
  {#if body}<p>{body}</p>{/if}
  {#if tip || action}
    <div class="tip">
      {#if tip}<p><b>{tipHead}</b>{' '}{tip}</p>{/if}
      {@render action?.()}
    </div>
  {/if}
</section>

<style>
  /* The step's title page: large on the bare ground, over the step's own card. */
  .card {
    padding: 0.5rem 0.25rem 0.75rem 1.25rem;
  }

  .eyebrow {
    display: block;
    color: var(--accent);
    font-size: 0.875rem;
    font-weight: 700;
  }

  h2 {
    margin: 0.125rem 0 0;
    font-size: 2.25rem;
    font-weight: 800;
    line-height: 1.1;
    overflow-wrap: anywhere;
  }

  /* The step's title gets the focus after Back or Next; the ring would only flash over the card. */
  h2:focus {
    outline: none;
  }

  p {
    max-width: 44rem;
    margin: 0.375rem 0 0;
    line-height: 1.45;
  }

  .tip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
    margin-top: 0.625rem;
  }

  .tip p {
    flex: 1 1 22rem;
    margin: 0;
  }

  .tip b {
    color: var(--accent);
  }

  @media (max-width: 699px) {
    .card {
      padding: 0.25rem 0.25rem 0.5rem;
    }

    h2 {
      font-size: 1.75rem;
    }

    .eyebrow {
      display: none;
    }

    .tip :global(button) {
      flex: 1 1 100%;
    }
  }
</style>
