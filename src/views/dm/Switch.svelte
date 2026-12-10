<!-- An on/off switch for the game master's area, like the Homebrew window's: it acts at once, the label stays. -->
<script lang="ts">
  interface Props {
    label: string;
    on: boolean;
    onchange: (on: boolean) => void;
  }

  let { label, on, onchange }: Props = $props();
</script>

<button type="button" class="switch" role="switch" aria-checked={on} onclick={() => onchange(!on)}>
  <span class="track" aria-hidden="true"><span class="knob"></span></span>{label}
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

  .track {
    position: relative;
    width: 2.75rem;
    height: 1.5rem;
    border-radius: 0.75rem;
    background: var(--used);
    transition: background 0.15s;
  }

  .knob {
    position: absolute;
    top: 0.1875rem;
    left: 0.1875rem;
    width: 1.125rem;
    height: 1.125rem;
    border-radius: 50%;
    background: var(--surface);
    transition: transform 0.15s;
  }

  .switch[aria-checked='true'] .track {
    background: var(--accent);
  }

  .switch[aria-checked='true'] .knob {
    transform: translateX(1.25rem);
  }

  @media (prefers-reduced-motion: reduce) {
    .track,
    .knob {
      transition: none;
    }
  }
</style>
