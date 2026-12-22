<!--
  A field in the Lager's windows: its name over the text box, select or text area it holds, with a line under it where
  that needs one (`<small>`).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    label: string;
    children: Snippet;
  }

  let { label, children }: Props = $props();
</script>

<label>
  <span>{label}</span>
  {@render children()}
</label>

<style>
  label {
    display: grid;
    gap: 0.25rem;
  }

  span {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
  }

  label > :global(small) {
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.8125rem;
  }

  label > :global(:is(input, select, textarea)) {
    width: 100%;
    min-height: var(--tap);
    padding: 0 0.625rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
  }

  label > :global(textarea) {
    padding: 0.5rem 0.625rem;
    resize: vertical;
  }
</style>
