<!-- An on/off switch for the game master's area, like the Homebrew window's: it acts at once, the label stays. -->
<script lang="ts">
  import SwitchTrack from '../SwitchTrack.svelte';

  interface Props {
    label: string;
    on: boolean;
    onchange: (on: boolean) => void;
    /** Enter sends the form around it, as from a check box, instead of turning it over. */
    enterSends?: boolean;
  }

  let { label, on, onchange, enterSends = false }: Props = $props();

  function send(event: KeyboardEvent & { currentTarget: HTMLButtonElement }) {
    if (!enterSends || event.key !== 'Enter') return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }
</script>

<button type="button" class="switch" role="switch" aria-checked={on} onclick={() => onchange(!on)} onkeydown={send}>
  <SwitchTrack {on} />{label}
</button>

<style>
  .switch {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 0.5rem;
    padding: 0 0.25rem;
    border-color: transparent;
    background: none;
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
  }

  .switch[aria-checked='true'] {
    color: var(--accent);
  }
</style>
