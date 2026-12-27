<!--
  In place of a part of the app whose script didn't load: offline before it was ever stored, say. "Reload" stores what the
  player did first.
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
  <button type="button" onclick={() => void safeReload.reload(true)}>{t.reload}</button>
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
