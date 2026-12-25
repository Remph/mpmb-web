<!--
  The homebrew window: house rules the app can add on top of MPMB's sheet, each with an on/off switch.
  They count for this browser and stay in the app: neither the PDF export nor printing carries them. Opened from the
  start page and the play view's sheet menu. The list is src/homebrew/rules.ts: a new rule needs nothing here.
-->
<script lang="ts">
  import type { Texts } from '../i18n.ts';
  import { ruleTexts } from '../homebrew/house-rule.ts';
  import { HOUSE_RULES } from '../homebrew/rules.ts';
  import { homebrew } from '../homebrew/switches.svelte.ts';
  import Modal from '../popups/Modal.svelte';
  import OnOffSwitch from './OnOffSwitch.svelte';

  interface Props {
    onclose: () => void;
    t: Texts;
  }

  let { onclose, t }: Props = $props();
</script>

<Modal title={t.homebrewTitle} onescape={onclose} closeLabel={t.close} wide>
  <p class="intro">{t.homebrewIntro}</p>
  <ul>
    {#each HOUSE_RULES as rule (rule.key)}
      {const key = $derived(rule.key)}
      {const texts = $derived(ruleTexts(rule, t))}
      {const on = $derived(homebrew.switches[key])}
      <li>
        <span class="text" id={`homebrew-${key}`}><b>{texts.title}</b><small>{texts.line}</small></span>
        <OnOffSwitch {on} labelledby={`homebrew-${key}`} onchange={(next) => homebrew.set(key, next)} {t} />
      </li>
    {/each}
  </ul>
  {#snippet actions()}
    <button type="button" class="primary" onclick={onclose}>{t.done}</button>
  {/snippet}
</Modal>

<style>
  .intro {
    margin: 0 0 0.75rem;
    color: var(--ink-muted);
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.625rem 0;
    border-top: 1px solid var(--line);
  }

  .text {
    display: grid;
    gap: 0.125rem;
  }

  small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }
</style>
