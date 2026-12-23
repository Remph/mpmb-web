<!--
  What an item does, in a box that scrolls on its own: rules text can run to several paragraphs and a table, and the
  window's buttons stay in view. It fades at its lower end while there is more below, because the box may well end
  between two paragraphs and look complete.
-->
<script lang="ts">
  interface Props {
    text: string;
    /** Its name for a screen reader. */
    label: string;
    /** Less high, for a window with more to show below it. */
    low?: boolean;
  }

  let { text, label, low = false }: Props = $props();
  let more = $state(false);

  /** Rounded heights may leave a pixel over at the very end. */
  const SLACK = 2;

  function watchEnd(box: HTMLElement) {
    const look = () => (more = box.scrollHeight - box.scrollTop - box.clientHeight > SLACK);
    const resized = new ResizeObserver(look);
    resized.observe(box);
    box.addEventListener('scroll', look, { passive: true });
    // Another text may be longer in a box of the same height.
    $effect(() => {
      void text;
      look();
    });
    return () => {
      resized.disconnect();
      box.removeEventListener('scroll', look);
    };
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class="rules" class:low class:more tabindex="0" role="region" aria-label={label} {@attach watchEnd}>{text}</div>

<style>
  .rules {
    max-height: min(16rem, 40dvh);
    margin: 0 0 0.75rem;
    overflow-y: auto;
    line-height: 1.5;
    overflow-wrap: anywhere;
    white-space: pre-line;
  }

  .low {
    max-height: min(12.75rem, 30dvh);
  }

  .more {
    mask-image: linear-gradient(0deg, transparent, black 3rem);
  }

  /* Beside the drawing, a rules text would have half a phone's width, down to its last line. */
  @media (max-width: 499px) {
    .rules:not(.low) {
      clear: both;
    }
  }
</style>
