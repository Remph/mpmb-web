<!--
  A healing potion's Drink button, on its gear row and in a magic item's text. It opens DrinkWindow.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';

  interface Props {
    /** The potion's name, for screen readers. */
    name: string;
    /** On phones the flask alone, in a row without room for the word. */
    short?: boolean;
    disabled: boolean;
    /** Gets the button, for the focus to come back to. */
    onclick: (button: HTMLElement) => void;
    t: Texts;
  }

  let { name, short = false, disabled, onclick, t }: Props = $props();
</script>

<button
  type="button"
  class="drink"
  class:short
  aria-haspopup="dialog"
  aria-label={fill(t.potionDrinkLabel, { name })}
  {disabled}
  onclick={(ev) => onclick(ev.currentTarget)}
>
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path
      d="M9 3h6M10 3v5.5L5.5 17a3 3 0 0 0 2.7 4h7.6a3 3 0 0 0 2.7-4L14 8.5V3"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    /><path d="M7.5 14h9" stroke="currentColor" stroke-width="2" />
  </svg>
  <span class="word">{t.potionDrink}</span>
</button>

<style>
  /* A healing potion's Drink button: outlined in the accent, the row's one action besides counting. */
  .drink {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    gap: 0.25rem;
    min-width: var(--tap);
    min-height: var(--tap);
    padding: 0 0.625rem;
    border: 1px solid var(--accent);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--accent);
    font: inherit;
    font-size: 0.9375rem;
    font-weight: 700;
  }

  .drink:disabled {
    border-color: var(--line);
    color: var(--ink-muted);
  }

  /* A phone's gear row has no room for the word: the flask alone, its name for screen readers in the label. */
  @media (max-width: 699px) {
    .drink.short {
      padding: 0;
    }

    .short .word {
      display: none;
    }
  }
</style>
