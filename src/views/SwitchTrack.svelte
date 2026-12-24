<!--
  The sliding part of an on/off switch, inside the button that is the switch (`role="switch"`). `--knob` on that button
  changes the knob's colour.
-->
<script lang="ts">
  interface Props {
    on: boolean;
  }

  let { on }: Props = $props();
</script>

<span class={['track', { on }]} aria-hidden="true"><span class="knob"></span></span>

<style>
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
    background: var(--knob, var(--surface));
    transition: transform 0.15s;
  }

  .track.on {
    background: var(--accent);
  }

  .track.on .knob {
    transform: translateX(1.25rem);
  }

  @media (prefers-reduced-motion: reduce) {
    .track,
    .knob {
      transition: none;
    }
  }
</style>
