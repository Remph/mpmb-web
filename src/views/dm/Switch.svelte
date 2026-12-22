<!-- An on/off switch for the game master's area, like the Homebrew window's: it acts at once, the label stays. -->
<script lang="ts">
  import SwitchTrack from '../SwitchTrack.svelte';

  interface Props {
    label: string;
    on: boolean;
    onchange: (on: boolean) => void;
  }

  let { label, on, onchange }: Props = $props();
</script>

<button type="button" class="switch" role="switch" aria-checked={on} onclick={() => onchange(!on)}>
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
