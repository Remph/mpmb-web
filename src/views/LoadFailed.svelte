<!--
  In place of a part of the app whose script didn't load: offline before it was ever stored, say. "Reload" stores what the
  player did first, and asks again when that can't be stored.
-->
<script lang="ts">
  import { fill } from '../i18n.ts';
  import type { Texts } from '../i18n.ts';
  import { safeReload } from '../reload.svelte.ts';

  interface Props {
    err: unknown;
    t: Texts;
  }

  let { err, t }: Props = $props();
  const reason = $derived(err instanceof Error ? err.message : String(err));
</script>

<p role="alert">
  {fill(t.unexpectedError, { reason })}
  {#if safeReload.state === 'unsaved'}<b>{t.newVersionUnsaved}</b>{/if}
  <!-- Says that it is on its way: on the bad line that kept the script away, the page needs seconds to go. -->
  <button
    type="button"
    disabled={safeReload.state === 'saving' || safeReload.state === 'going'}
    onclick={() => void safeReload.reload(safeReload.state === 'unsaved')}
  >
    {{ idle: t.reload, saving: t.saving, going: t.saving, unsaved: t.newVersionAnyway }[safeReload.state]}
  </button>
</p>

<style>
  p {
    display: grid;
    justify-items: start;
    margin: 0.5rem 0 0;
    /* The reason names the script's address, one long word. */
    overflow-wrap: anywhere;
  }

  button {
    min-height: var(--tap);
  }
</style>
