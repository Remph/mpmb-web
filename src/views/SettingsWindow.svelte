<!--
  The start page's Settings on a phone: house rules, look and language behind one button, because three buttons beside
  the title need two rows at 360 px. House rules and Look open in this window's place, as in the Sheet menu.
-->
<script lang="ts">
  import { fill } from '../i18n.ts';
  import type { Texts } from '../i18n.ts';
  import { homebrew } from '../homebrew/switches.svelte.ts';
  import { look } from '../look.svelte.ts';
  import { lookLine } from '../look.ts';
  import { backTo, returnTo } from '../popups/back.ts';
  import Modal from '../popups/Modal.svelte';
  import type { Session } from '../session.svelte.ts';
  import HomebrewWindow from './HomebrewWindow.svelte';
  import LookWindow from './LookWindow.svelte';

  interface Props {
    session: Session;
    toggleLanguage: () => void;
    onclose: () => void;
    t: Texts;
  }

  let { session, toggleLanguage, onclose, t }: Props = $props();

  let rules = $state(false);
  let looks = $state(false);
  const wayBack = returnTo();
  function backFrom(entry: 'rules' | 'looks') {
    wayBack.from(entry);
    rules = false;
    looks = false;
  }
  const rulesLine = $derived.by(() => {
    if (homebrew.split) return t.homebrewPerCampaign;
    const count = Object.values(homebrew.switches).filter(Boolean).length;
    return count ? fill(t.homebrewOnCount, { count }) : t.homebrewLine;
  });
</script>

{#if rules}
  <HomebrewWindow {session} {onclose} back={backTo(t.settingsTitle, () => backFrom('rules'), t)} {t} />
{:else if looks}
  <LookWindow {onclose} back={backTo(t.settingsTitle, () => backFrom('looks'), t)} {session} {t} />
{:else}
  <Modal title={t.settingsTitle} onescape={onclose} closeLabel={t.close}>
    <div class="tiles">
      <button type="button" class="boxed tile" onclick={() => (rules = true)} {@attach wayBack.entry('rules')}>
        <b>{t.homebrewTitle}</b><small>{rulesLine}</small>
      </button>
      <button type="button" class="boxed tile" onclick={() => (looks = true)} {@attach wayBack.entry('looks')}>
        <b>{t.lookTitle}</b><small>{lookLine(look.current, t)}</small>
      </button>
      <!-- The other language's name in that language ("Deutsch"); a tap switches at once and the window stays. -->
      <button type="button" class="boxed tile" onclick={toggleLanguage} aria-label={t.switchLanguageLabel}>
        <b lang={t.switchLanguage === 'English' ? 'en' : 'de'}>{t.switchLanguage}</b><small>{t.menuLanguageLine}</small>
      </button>
    </div>
  </Modal>
{/if}

<style>
  /* One per row on a phone, the title over a muted line. */
  .tiles {
    display: grid;
    gap: 0.5rem;
  }

  .tile {
    display: grid;
    align-content: center;
    gap: 0.125rem;
    min-height: 64px;
    padding: 0.5rem 0.875rem;
    border-radius: 0.75rem;
    text-align: left;
  }

  .tile b {
    font-weight: 700;
  }

  .tile small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }
</style>
