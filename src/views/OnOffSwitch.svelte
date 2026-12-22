<!--
  A setting's switch at the end of its row, with the word On or Off beside it. A switch, not a check box: it acts at
  once, nothing to save. The words say the state too, not only the colour.
-->
<script lang="ts">
  import type { Texts } from '../i18n.ts';
  import SwitchTrack from './SwitchTrack.svelte';

  interface Props {
    on: boolean;
    /** The id of the text that names the setting. */
    labelledby: string;
    onchange: (on: boolean) => void;
    t: Texts;
  }

  let { on, labelledby, onchange, t }: Props = $props();
</script>

<button type="button" role="switch" aria-checked={on} aria-labelledby={labelledby} onclick={() => onchange(!on)}>
  <SwitchTrack {on} />{on ? t.switchOn : t.switchOff}
</button>

<style>
  button {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 0.5rem;
    min-width: 6rem;
    padding: 0 0.75rem;
    border-color: transparent;
    background: none;
    font-weight: 600;
  }

  button[aria-checked='true'] {
    color: var(--accent);
  }
</style>
