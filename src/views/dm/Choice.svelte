<!--
  "Units: imperial or metric", "Stat blocks: one or all": a name and two buttons that read as one control.
-->
<script lang="ts" generics="T extends string">
  interface Props {
    label: string;
    options: readonly { value: T; label: string }[];
    value: T;
    onpick: (value: T) => void;
  }

  let { label, options, value, onpick }: Props = $props();
</script>

<div class="choice" role="group" aria-label={label}>
  <span class="label" aria-hidden="true">{label}</span>
  <div class="seg">
    {#each options as option (option.value)}
      <button type="button" aria-pressed={option.value === value} onclick={() => onpick(option.value)}>
        {option.label}
      </button>
    {/each}
  </div>
</div>

<style>
  .choice {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.5rem;
  }

  .label {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .seg {
    display: flex;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    overflow: hidden;
  }

  .seg button {
    padding: 0 0.75rem;
    border: 0;
    border-radius: 0;
  }

  .seg button + button {
    border-left: 1px solid var(--line);
  }
</style>
