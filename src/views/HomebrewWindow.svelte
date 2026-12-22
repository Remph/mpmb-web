<!--
  The homebrew window: house rules the app can add on top of MPMB's sheet, each with an on/off switch.
  They count for this browser and stay in the app: neither the PDF export nor printing carries them. Opened from the
  start page and the play view's sheet menu.
-->
<script lang="ts">
  import type { Texts } from '../i18n.ts';
  import { HOMEBREW_KEYS, homebrew } from '../homebrew/switches.svelte.ts';
  import type { HomebrewKey } from '../homebrew/switches.svelte.ts';
  import Modal from '../popups/Modal.svelte';
  import OnOffSwitch from './OnOffSwitch.svelte';

  interface Props {
    onclose: () => void;
    t: Texts;
  }

  let { onclose, t }: Props = $props();

  const texts = (key: HomebrewKey): { title: string; line: string } =>
    ({
      ultCharges: { title: t.homebrewUltTitle, line: t.homebrewUltLine },
      noAmmo: { title: t.homebrewNoAmmoTitle, line: t.homebrewNoAmmoLine },
      shortRestHalfHp: { title: t.homebrewHalfHpTitle, line: t.homebrewHalfHpLine },
      bgAnywhere: { title: t.homebrewBgAnywhereTitle, line: t.homebrewBgAnywhereLine },
      doubleEdge: { title: t.homebrewDoubleEdgeTitle, line: t.homebrewDoubleEdgeLine },
    })[key];
</script>

<Modal title={t.homebrewTitle} onescape={onclose} closeLabel={t.close} wide>
  <p class="intro">{t.homebrewIntro}</p>
  <ul>
    {#each HOMEBREW_KEYS as key (key)}
      {@const on = homebrew.switches[key]}
      <li>
        <span class="text" id={`homebrew-${key}`}><b>{texts(key).title}</b><small>{texts(key).line}</small></span>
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
    padding: 0.625rem 0.875rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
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
