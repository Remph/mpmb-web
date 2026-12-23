<!--
  "Which one?" in a window: a list of radio buttons, each a whole row to tap (.option-row in app.css) with a name and
  a line under it. Text wrapping comes from around it, as it is inherited.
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
    <label class="option-row">
      <input type="radio" {name} checked={value === option.value} {disabled} onchange={() => onpick(option.value)} />
      <span><b>{option.title}</b><small>{option.line}</small></span>
    </label>
  {/each}
</fieldset>

<style>
  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: 0.25rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 700;
  }

  /* Names are typed by people: one long word must not run past the window. */
  b {
    overflow-wrap: anywhere;
  }
</style>
