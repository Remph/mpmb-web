<!--
  The Look window: the theme, light or dark, whether characters show their sheet colour, and the start page: big or
  small tiles, and whether the one played last is bigger. Like the language, it counts for this browser and acts at
  once, nothing to save. Opened from the start page and the sheet menu.
-->
<script lang="ts">
  import { fill, type Texts } from '../i18n.ts';
  import { hasOneMode, MODES, sheetColorChoice, THEMES, type Mode, type Theme } from '../look.ts';
  import { look } from '../look.svelte.ts';
  import { backTo, returnTo, type Back } from '../popups/back.ts';
  import Modal from '../popups/Modal.svelte';
  import type { Session } from '../session.svelte.ts';
  import OnOffSwitch from './OnOffSwitch.svelte';
  import SheetColorWindow from './SheetColorWindow.svelte';
  import { sheetColorName } from './sheet-color-names.ts';

  interface Props {
    onclose: () => void;
    /** The menu it was opened from, to go back to. */
    back?: Back;
    /** For the open character's sheet colour, when one is open. */
    session?: Session;
    t: Texts;
  }

  let { onclose, back, session, t }: Props = $props();

  const themeText = (theme: Theme): { title: string; line: string } =>
    ({
      purple: { title: t.lookPurple, line: t.lookPurpleLine },
      campfire: { title: t.lookCampfire, line: t.lookCampfireLine },
      oled: { title: t.lookOled, line: t.lookOledLine },
    })[theme];

  const modeText = (mode: Mode): string => ({ device: t.lookDevice, light: t.lookLight, dark: t.lookDark })[mode];

  const oneMode = $derived(hasOneMode(look.current.theme));
  const sheetOn = $derived(look.current.sheetColors);

  /** The open character's sheet colour ("purple" when the field is empty: MPMB's default); null with none open. */
  const color = $derived(session?.current ? sheetColorChoice(session.current.fields['Color.Theme']?.value) : null);
  /** The sheet colour chooser, shown in this window's place. */
  let colors = $state(false);
  const wayBack = returnTo();
  function backFromColors() {
    wayBack.from('colour');
    colors = false;
  }
</script>

{#if colors && session}
  <SheetColorWindow {session} {onclose} back={backTo(t.lookTitle, backFromColors, t)} {t} />
{:else}
  <Modal title={t.lookTitle} onescape={onclose} closeLabel={t.close} {back} wide>
    <h3 id="look-themes">{t.lookThemes}</h3>
    <div class="themes" role="group" aria-labelledby="look-themes">
      {#each THEMES as theme (theme)}
        <button
          type="button"
          class="theme"
          aria-pressed={look.current.theme === theme}
          onclick={() => look.set({ theme })}
        >
          <!-- A small picture of the theme, light and dark side by side; colours fixed, they show the other themes. -->
          <span class={`preview ${theme}`} aria-hidden="true">
            {#if !hasOneMode(theme)}<span class="half light"><i></i><b></b></span>{/if}
            <span class="half dark"><i></i><b></b></span>
          </span>
          <span class="text"><b>{themeText(theme).title}</b><small>{themeText(theme).line}</small></span>
        </button>
      {/each}
    </div>

    <div class="settings">
      <div class="setting">
        <span id="look-mode">{t.lookMode}<small>{oneMode ? t.lookOneMode : t.lookModeLine}</small></span>
        <span class="seg" role="group" aria-labelledby="look-mode">
          {#each MODES as mode (mode)}
            <button
              type="button"
              aria-pressed={oneMode ? mode === 'dark' : look.current.mode === mode}
              disabled={oneMode}
              onclick={() => look.set({ mode })}
            >
              {modeText(mode)}
            </button>
          {/each}
        </span>
      </div>
      <div class="setting">
        <span id="look-sheet">{t.lookSheet}<small>{t.lookSheetLine}</small></span>
        <OnOffSwitch on={sheetOn} labelledby="look-sheet" onchange={(on) => look.set({ sheetColors: on })} {t} />
        {#if color}
          <!-- A row under both, so "Change" stays out of the switch's name. -->
          <div class="current">
            <span class="now" id="look-sheet-now">
              <span class="dot" style:--dot={`var(--sheet-${color})`} aria-hidden="true"></span>{fill(t.lookSheetNow, {
                color: sheetColorName(t, color),
              })}
            </span>
            <button
              type="button"
              class="change"
              aria-describedby="look-sheet-now"
              onclick={() => (colors = true)}
              {@attach wayBack.entry('colour')}
            >
              {t.buildChange}
            </button>
          </div>
        {/if}
      </div>
      <div class="setting">
        <span id="look-tiles">{t.lookTiles}<small>{t.lookTilesLine}</small></span>
        <span class="seg two" role="group" aria-labelledby="look-tiles">
          {#each [false, true] as small (small)}
            <button
              type="button"
              aria-pressed={look.current.smallTiles === small}
              onclick={() => look.set({ smallTiles: small })}
            >
              {small ? t.lookTilesSmall : t.lookTilesBig}
            </button>
          {/each}
        </span>
      </div>
      <div class="setting">
        <span id="look-last">{t.lookLast}<small>{t.lookLastLine}</small></span>
        <OnOffSwitch
          on={look.current.lastPlayedBig}
          labelledby="look-last"
          onchange={(on) => look.set({ lastPlayedBig: on })}
          {t}
        />
      </div>
    </div>

    {#snippet actions()}
      <button type="button" class="primary" onclick={onclose}>{t.done}</button>
    {/snippet}
  </Modal>
{/if}

<style>
  h3 {
    margin: 1rem 0 0.375rem;
    color: var(--ink-muted);
    font-weight: 700;
    font-size: 0.875rem;
  }

  h3:first-child {
    margin-top: 0.25rem;
  }

  .themes {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 13rem), 1fr));
    gap: 0.5rem;
  }

  .theme {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 0.75rem;
    min-height: 72px;
    padding: 0.5rem 0.75rem;
    border-color: transparent;
    text-align: left;
  }

  /* The bold words are the names: the lines under them stay as light as on the others. */
  .theme small {
    font-weight: 400;
  }

  /* Under each other they are rows of a list, with a line between them. */
  @media (max-width: 599px) {
    .themes {
      gap: 0;
    }

    .theme:not([aria-pressed='true']) {
      border-bottom-color: var(--line);
      border-radius: 0;
      background: none;
    }
  }

  .text {
    display: grid;
    gap: 0.125rem;
  }

  small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  /* The preview: per half a bar on top (i) and an accent button (b) on the page. */
  .preview {
    display: flex;
    overflow: hidden;
    width: 4rem;
    height: 3rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
  }

  .half {
    position: relative;
    flex: 1;
    background: var(--p);
  }

  .half i {
    position: absolute;
    inset: 0 0 auto;
    height: 0.75rem;
    background: var(--bar-p);
  }

  .half b {
    position: absolute;
    right: 0.25rem;
    bottom: 0.3rem;
    left: 0.25rem;
    height: 0.6rem;
    border-radius: 0.3rem;
    background: var(--a);
  }

  .purple .light {
    --p: #f3f2f7;
    --bar-p: #ffffff;
    --a: #4b3fa0;
  }

  .purple .dark {
    --p: #15141a;
    --bar-p: #1f1d26;
    --a: #a99ff2;
  }

  .campfire .light {
    --p: #f7f0f5;
    --bar-p: linear-gradient(100deg, #48309a, #8c4a8e);
    --a: #5b3fa6;
  }

  .campfire .dark {
    --p: #0e0920;
    --bar-p: linear-gradient(100deg, #0b0720, #1f1444);
    --a: #ffb454;
  }

  .oled .dark {
    --p: #000000;
    --bar-p: #000000;
    --a: #b1a8f5;
  }

  .oled .dark i {
    border-bottom: 1px solid #2f2c38;
  }

  .settings {
    margin-top: 0.75rem;
  }

  .setting {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.75rem;
    min-height: 52px;
    padding: 0.5rem 0;
  }

  .setting + .setting {
    border-top: 1px solid var(--line);
  }

  .setting small {
    display: block;
  }

  .setting .now {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .dot {
    flex: none;
    width: 0.875rem;
    height: 0.875rem;
    border-radius: 50%;
    background: var(--dot);
  }

  /* The colour's name and its Change button on one line, whole width, at every size. */
  .current {
    display: flex;
    grid-column: 1 / -1;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .change {
    flex: none;
    padding: 0 0.75rem;
  }

  /* Three even buttons; on a narrow window a long name wraps inside its button, not to a new row. */
  .seg {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, auto));
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
  }

  .seg.two {
    grid-template-columns: repeat(2, minmax(5rem, 1fr));
  }

  .seg button {
    padding: 0 0.75rem;
    border: 0;
    border-radius: 0;
    line-height: 1.2;
    color: var(--ink-muted);
    font-weight: 600;
  }

  .seg button + button {
    border-left: 1px solid var(--line);
  }

  .seg button[aria-pressed='true'] {
    background: var(--accent-soft);
    color: var(--accent);
  }

  /* Narrow windows: the three light/dark buttons go under their name. */
  @media (max-width: 599px) {
    .setting {
      grid-template-columns: minmax(0, 1fr);
    }

    .seg:not(.two) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
</style>
