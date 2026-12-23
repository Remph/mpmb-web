<!--
  A handed-out item's drawing, by what its name says it is ("Cloak of Protection": a cloak), as the game master's loot
  pile shows it. The outlines are large and belong to the DM view, so they load when the first item is handed out; the
  window keeps the drawing's place free until then, and stays as it is when they can't be loaded.
-->
<script lang="ts">
  interface Props {
    name: string;
  }

  let { name }: Props = $props();
  let outline = $state('');

  $effect(() => {
    const wanted = name;
    let live = true;
    import('../../dm/icons.ts')
      .then(({ pathOf, treasureIcon }) => {
        if (live) outline = pathOf(treasureIcon(wanted, 'magic'));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  });
</script>

<svg viewBox="0 0 512 512" aria-hidden="true">
  {#if outline}<path d={outline} />{/if}
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    height: 100%;
    fill: var(--tone);
  }

  @media (prefers-reduced-motion: no-preference) {
    path {
      animation: appear 200ms ease-out;
    }

    @keyframes appear {
      from {
        opacity: 0;
      }
    }
  }
</style>
