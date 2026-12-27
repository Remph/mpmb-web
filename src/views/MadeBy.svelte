<!--
  The maker's mark: the logo and the name, the last line of the credits on the start page and in the About window. The
  logo's files are the maker's own drawings and go in as they are, one for light grounds and one for dark ones.
-->
<script lang="ts">
  import type { Texts } from '../i18n.ts';
  import forDark from '../logo/logo-for-dark.svg?no-inline';
  import forLight from '../logo/remph-logo-for-light.svg?no-inline';
  import { shownMode } from '../look.ts';
  import { look } from '../look.svelte.ts';
  import { MAKER_URL } from '../version.ts';

  let { t }: { t: Texts } = $props();

  const logo = $derived(shownMode(look.current, look.deviceDark) === 'dark' ? forDark : forLight);
</script>

<p>
  <!-- No words for a screen reader: the name stands right beside it. Its size in the file, so the line never jumps. -->
  <img src={logo} width="323" height="383" alt="" />
  <span>{t.madeBy} <a href={MAKER_URL} target="_blank" rel="noopener">Remph</a></span>
</p>

<style>
  p {
    display: flex;
    align-items: center;
    gap: 0.875rem;
    margin: 0.75rem 0 0;
  }

  img {
    width: auto;
    height: 3rem;
  }

  a {
    display: inline-block;
    min-width: var(--tap);
    margin: -0.75rem 0;
    padding: 0.75rem 0;
    color: var(--accent);
    font-weight: 700;
  }
</style>
