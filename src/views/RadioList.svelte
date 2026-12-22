<!--
  "Which one?" in a window: a list of radio buttons, each a whole row to tap with a name and a line under it. The
  chosen row is lit. Text wrapping and the dots' colour come from around it, as both are inherited.
-->
<script lang="ts" generics="T">
  interface Props {
    legend: string;
    /** The radio buttons' shared name, one per list on the page. */
    name: string;
    options: readonly { value: T; title: string; line: string }[];
    /** The chosen one's value; undefined while none is. */
    value: T | undefined;
    disabled?: boolean;
    onpick: (value: T) => void;
  }

  let { legend, name, options, value, disabled = false, onpick }: Props = $props();
</script>

<fieldset>
  <legend>{legend}</legend>
  {#each options as option (option.value)}
    <label>
      <input type="radio" {name} checked={value === option.value} {disabled} onchange={() => onpick(option.value)} />
      <span><b>{option.title}</b><small>{option.line}</small></span>
    </label>
  {/each}
</fieldset>

<style>
  fieldset {
    display: grid;
    gap: 0.5rem;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: 0.5rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 700;
  }

  label {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-height: 44px;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: 0.625rem;
    cursor: pointer;
  }

  label:has(input:checked) {
    border-color: var(--accent);
    background: var(--accent-soft);
  }

  input {
    flex: none;
    width: 1.25rem;
    height: 1.25rem;
    margin: 0;
  }

  span {
    display: grid;
    min-width: 0;
  }

  /* Names are typed by people: one long word must not run past the window. */
  b {
    overflow-wrap: anywhere;
  }

  small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }
</style>
