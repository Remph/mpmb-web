<!--
  A new version of the app is stored on this device: a strip (EdgeStrip) with "Reload". Hidden with its ✕ it stays away
  until the next version, and the Sheet menu goes on offering the reload. While "Your turn" shows, it waits.
-->
<script lang="ts">
  import type { Texts } from '../i18n.ts';
  import { newVersion } from '../offline/new-version.svelte.ts';
  import { safeReload } from '../reload.svelte.ts';
  import EdgeStrip from './EdgeStrip.svelte';

  interface Props {
    /** Another strip has the place. */
    wait: boolean;
    t: Texts;
  }

  let { wait, t }: Props = $props();
  const shown = $derived(!wait && newVersion.ready && (!newVersion.hidden || safeReload.state !== 'idle'));

  // Boxes and buttons take nothing any more once the page is going.
  $effect(() => {
    document.body.inert = safeReload.state === 'going';
  });

  function hide(): void {
    newVersion.hidden = true;
    safeReload.giveUp();
  }
</script>

<!-- screen-only: it sticks to the window, so a print would show it. -->
<div class="place screen-only" role="status">
  {#if shown}
    <EdgeStrip hideLabel={t.newVersionHide} onhide={hide}>
      <p>
        <b>{safeReload.state === 'unsaved' ? t.newVersionUnsaved : t.newVersion}</b>
        <button
          type="button"
          disabled={safeReload.state === 'saving' || safeReload.state === 'going'}
          onclick={() => void safeReload.reload(safeReload.state === 'unsaved')}
        >
          {{ idle: t.reload, saving: t.saving, going: t.saving, unsaved: t.newVersionAnyway }[safeReload.state]}
        </button>
      </p>
    </EdgeStrip>
  {/if}
</div>

<style>
  /* No box of its own: the strip then sticks for the whole length of the page, not only inside this one. */
  .place {
    display: contents;
  }

  p {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    gap: 0 0.5rem;
    min-width: 0;
    margin: 0;
  }

  button {
    flex: none;
    min-height: var(--tap);
  }

  /* Phones: "Reload" beside the ✕, in reach of the thumb. */
  @media (max-width: 699px) {
    p {
      justify-content: space-between;
    }
  }
</style>
