<!--
  The guide's switch above the Build steps (on phones at the top of the steps sheet): on shows the guide from the
  step the player is on, off ends it. Drawn like the Homebrew window's switches: it acts at once, and the words
  say the state too.
-->
<script lang="ts">
  import type { Texts } from '../../../i18n.ts';
  import SwitchTrack from '../../SwitchTrack.svelte';

  interface Props {
    on: boolean;
    onchange: (on: boolean) => void;
    t: Texts;
  }

  let { on, onchange, t }: Props = $props();
</script>

<div class="row">
  <span class="text" id="guide-switch"><b>{t.guideSwitch}</b><small>{t.guideSwitchLine}</small></span>
  <button
    type="button"
    role="switch"
    class="switch"
    aria-checked={on}
    aria-labelledby="guide-switch"
    onclick={() => onchange(!on)}
  >
    <SwitchTrack {on} />{on ? t.switchOn : t.switchOff}
  </button>
</div>

<style>
  /* Its own box over the steps: a setting for the whole screen, not a step. */
  .row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-height: 52px;
    margin-bottom: 0.5rem;
    padding: 0.25rem 0.375rem 0.25rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
  }

  .text {
    display: grid;
    flex: 1;
    min-width: 0;
    line-height: 1.2;
  }

  small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .switch {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 0.5rem;
    min-width: 5.5rem;
    padding: 0 0.75rem;
    font-weight: 700;
  }

  .switch[aria-checked='true'] {
    --knob: var(--on-accent);
    color: var(--accent);
  }
</style>
