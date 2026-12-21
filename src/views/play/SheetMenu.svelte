<!--
  The sheet menu (redesigned in M6 as Remph picked it, 2026-10-31): what isn't needed at the table, grouped
  by what the player wants to do. Building the character first, then this character's settings with their
  state, then what belongs to this browser. MPMB's own full menu stays at the bottom, folded, for anything
  else. Opened from the top bar of the play view and the Build screen.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { MAX_LEVEL } from '../../build/classes.ts';
  import type { UnitSystem } from '../../engine/builder.ts';
  import { counted, fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import { valueOf } from '../../play/read.ts';
  import type { OpenCharacter, Session } from '../../session.svelte.ts';
  import Modal from '../../popups/Modal.svelte';
  import MenuTree from '../MenuTree.svelte';
  import AddOnsWindow from './AddOnsWindow.svelte';
  import HomebrewWindow from '../HomebrewWindow.svelte';
  import LookWindow from '../LookWindow.svelte';
  import AboutWindow from '../AboutWindow.svelte';
  import { look } from '../../look.svelte.ts';
  import { lookLine, sheetColorChoice } from '../../look.ts';
  import SheetColorWindow from '../SheetColorWindow.svelte';
  import CampaignWindow from '../sync/CampaignWindow.svelte';
  import { sheetColorName } from '../sheet-color-names.ts';
  import { homebrew } from '../../homebrew/switches.svelte.ts';
  import { pointWhen } from '../../store/restore-points.ts';
  import type { RestorePoint } from '../../store/restore-points.ts';
  import RollbackWindow from './RollbackWindow.svelte';

  interface Props {
    session: Session;
    open: OpenCharacter;
    onclose: () => void;
    toggleLanguage: () => void;
    /** Opens the print window (the play view only; the Build screen has nothing to print from). */
    onprint?: () => void;
    /** Opens "Fill MPMB PDF"; left out where the menu doesn't offer it. */
    onfillpdf?: () => void;
    /** Shows a companion page to fill in, or adds one (the play view only). */
    oncompanion?: () => void;
    t: Texts;
  }

  let { session, open, onclose, toggleLanguage, onprint, onfillpdf, oncompanion, t }: Props = $props();

  // MPMB's bookmarks: "Functions" is its menu; the page jumps under "Navigation" mean nothing here.
  const MENU_ROOT = 'Functions';
  /**
   * Entries that only change the PDF itself (pages, colours, fonts, printing, flattening), duplicate
   * what the app does its own way (importing), or belong to pages the app doesn't show yet (the
   * Adventurers League logsheet). "Modifiers" shows or hides the PDF's blue modifier fields, which
   * the play view doesn't show (yet), so it seemed to do nothing.
   * Hidden here; MPMB's scripts keep them.
   */
  const PDF_ONLY = [
    'Set Pages Layout',
    'Import/Export',
    'Text Options',
    'Adventurers League',
    'Print',
    'Flatten',
    'Set Color Theme',
    'Modifiers',
  ];
  const menu = $derived(
    (open.menu.filter((node) => node.name === MENU_ROOT)[0]?.children ?? []).filter(
      (node) => !PDF_ONLY.includes(node.name.trim()),
    ),
  );
  const busy = $derived(open.status === 'opening' || open.status === 'working');
  const addOnNames = $derived([
    // MPMB names imported files "2026/10/29 - name.js"; the date says when it was imported.
    ...open.meta.addOns.files,
    ...(open.meta.addOns.manual ? [t.pastedScript] : []),
  ]);
  const level = $derived(Number(valueOf(open.fields, 'Character Level')) || 0);
  const units = $derived<UnitSystem>(valueOf(open.fields, 'Unit System') === 'metric' ? 'metric' : 'imperial');
  /** The "Add-on scripts" window, shown in this window's place. */
  let scripts = $state(false);
  /** The homebrew window, shown in this window's place too. */
  let rules = $state(false);
  /** The rollback window, the same. */
  let rollback = $state(false);
  /** The open character's restore points, newest first; null while they are read. */
  let points = $state<RestorePoint[] | null>(null);
  $effect(() => {
    // A read that fails (the database closed for a newer tab) shows "no points" instead of a tile that stays off.
    void session.points().then(
      (found) => (points = found),
      () => (points = []),
    );
  });
  const pointsLine = $derived(
    points?.[0]
      ? fill(t.menuRollbackLine, {
          points: counted(t.rollbackCountOne, t.rollbackCount, points.length),
          when: pointWhen(points[0].at, new Date(), t.locale, t.pointTodayInline),
        })
      : t.menuRollbackNone,
  );
  /** The Look window, in this window's place as well. */
  let looks = $state(false);
  /** The sheet colour chooser, the same. */
  let colors = $state(false);
  const color = $derived(sheetColorChoice(valueOf(open.fields, 'Color.Theme')));
  /** The About window, the same. */
  let about = $state(false);
  /** The Campaign window, the same; only with a sync code, since the campaigns are the service's. */
  let campaign = $state(false);
  const synced = $derived(session.sync.account !== null);
  $effect(() => {
    // Only `synced` may start a read: refresh() reads the list it then replaces, and an effect tracking that read
    // asked the service again after every answer, hundreds of times a second.
    if (synced) untrack(() => void session.campaigns.refresh());
  });
  const campaignNow = $derived.by(() => {
    const chosen = open.meta.campaign;
    if (chosen === 'none') return t.campaignNone;
    if (chosen === undefined) return t.campaignUnset;
    return session.campaigns.named(chosen)?.name ?? '…';
  });
  const lookShown = $derived(lookLine(look.current, t));
  const rulesOn = $derived(Object.values(homebrew.switches).filter(Boolean).length);
  const buildHref = $derived(`#/character/${encodeURIComponent(open.meta.id)}/build`);

  /** A menu item runs MPMB's scripts, which may open their own pop-ups: this window steps aside. */
  function run(path: string[], menuTitle?: string) {
    onclose();
    void session.runMenu(path, menuTitle);
  }

  function build(levelUp: boolean) {
    session.levelUpNext = levelUp;
    onclose();
    location.hash = buildHref;
  }

  function updateSheet() {
    onclose();
    void session.updateAgain();
  }
  function setUnits(system: UnitSystem) {
    if (system === units) return;
    onclose();
    void session.setUnits(system);
  }
</script>

{#if rollback && points}
  <RollbackWindow {session} {points} {onclose} {t} />
{:else if scripts}
  <AddOnsWindow {session} {open} {onclose} {t} />
{:else if rules}
  <HomebrewWindow {onclose} {t} />
{:else if looks}
  <LookWindow {onclose} {session} {t} />
{:else if colors}
  <SheetColorWindow {session} {onclose} {t} />
{:else if campaign}
  <CampaignWindow {session} {onclose} {t} />
{:else if about}
  <AboutWindow {onclose} {t} />
{:else}
  <Modal title={t.sheetMenu} onescape={onclose} closeLabel={t.close} wide>
    {#if !session.client.answersPopUps}
      <p class="warning">{t.notIsolated}</p>
    {/if}

    <h3>{t.menuCharacter}</h3>
    <div class="tiles">
      <button type="button" class="tile main" onclick={() => build(false)}>
        <b>{t.menuBuild}</b><small>{t.menuBuildLine}</small>
      </button>
      <button
        type="button"
        class="tile"
        disabled={busy || level === 0 || level >= MAX_LEVEL}
        onclick={() => build(true)}
      >
        <b>{t.levelUp}</b><small>
          {level >= MAX_LEVEL ? t.menuLevelMax : level ? fill(t.menuLevelNow, { level }) : t.menuLevelNone}
        </small>
      </button>
      <button type="button" class="tile" disabled={busy} onclick={() => (scripts = true)}>
        <b>{t.addOnsTitle}</b>
        <small class="names">
          {addOnNames.length
            ? `${counted(t.addOnCountOne, t.addOnCount, addOnNames.length)}: ${addOnNames.join(', ')}`
            : t.menuAddOnsNone}
        </small>
      </button>
      <button type="button" class="tile" disabled={busy} onclick={() => run([MENU_ROOT, 'Source Material'])}>
        <b>{t.menuSources}</b><small>{t.menuSourcesLine}</small>
      </button>
      {#if oncompanion}
        <button type="button" class="tile" disabled={busy} onclick={oncompanion}>
          <b>{t.menuCompanion}</b><small>{t.menuCompanionLine}</small>
        </button>
      {/if}
      {#if onprint}
        <button type="button" class="tile" disabled={busy} onclick={onprint}>
          <b>{t.printTitle}</b><small>{t.menuPrintLine}</small>
        </button>
      {/if}
      {#if onfillpdf}
        <button type="button" class="tile" disabled={busy} onclick={onfillpdf}>
          <b>{t.fillPdfTitle}</b><small>{t.menuFillPdfLine}</small>
        </button>
      {/if}
      {#if open.meta.sheetUpdate?.undone}
        <!-- After an undo the update waits here too; the line under the top bar can be closed. -->
        {@const update = open.meta.sheetUpdate}
        <button type="button" class="tile" disabled={busy} onclick={updateSheet}>
          <b>{fill(t.menuUpdateSheet, { to: update.to })}</b><small>
            {fill(t.menuUpdateSheetLine, { from: update.from })}
          </small>
        </button>
      {/if}
    </div>

    <h3>{t.menuSettings}</h3>
    <div class="settings">
      <div class="setting">
        <span id="units-label">{t.menuUnits}<small>{t.menuUnitsLine}</small></span>
        <span class="seg" role="group" aria-labelledby="units-label">
          <button
            type="button"
            aria-pressed={units === 'imperial'}
            disabled={busy}
            onclick={() => setUnits('imperial')}
          >
            {t.menuImperial}
          </button>
          <button type="button" aria-pressed={units === 'metric'} disabled={busy} onclick={() => setUnits('metric')}>
            {t.menuMetric}
          </button>
        </span>
      </div>
      <div class="setting">
        <span>{t.menuWeight}<small>{t.menuWeightLine}</small></span>
        <button type="button" disabled={busy} onclick={() => run([MENU_ROOT, 'Weight'])}>{t.buildChange}</button>
      </div>
      <div class="setting">
        <span>{t.menuSpells}<small>{t.menuSpellsLine}</small></span>
        <button type="button" disabled={busy} onclick={() => run([MENU_ROOT, 'Spells Options'], t.menuSpells)}>
          {t.buildChange}
        </button>
      </div>
      <div class="setting">
        <span id="sheet-color-label">
          {t.sheetColorTitle}<small>{t.sheetColorLine}</small>
          <small class="now">
            <span class="dot" style:--dot={`var(--sheet-${color})`} aria-hidden="true"></span>{sheetColorName(t, color)}
          </small>
        </span>
        <button type="button" aria-describedby="sheet-color-label" disabled={busy} onclick={() => (colors = true)}>
          {t.buildChange}
        </button>
      </div>
      {#if synced}
        <div class="setting">
          <span id="campaign-label">
            {t.campaignSetting}<small>{t.campaignSettingLine}</small>
            <small class="now">{campaignNow}</small>
          </span>
          <button type="button" aria-describedby="campaign-label" disabled={busy} onclick={() => (campaign = true)}>
            {t.buildChange}
          </button>
        </div>
      {/if}
    </div>

    <h3>{t.menuBrowser}</h3>
    <div class="tiles">
      <button type="button" class="tile" onclick={() => session.backUp([open.meta.id])}>
        <b>{t.backUp}</b><small>{t.menuBackUpLine}</small>
      </button>
      <button type="button" class="tile" disabled={busy || points === null} onclick={() => (rollback = true)}>
        <b>{t.menuRollback}</b><small>{pointsLine}</small>
      </button>
      <button type="button" class="tile" onclick={() => (rules = true)}>
        <b>{t.homebrewTitle}</b><small>{rulesOn ? fill(t.homebrewOnCount, { count: rulesOn }) : t.homebrewLine}</small>
      </button>
      <button type="button" class="tile" onclick={() => (looks = true)}>
        <b>{t.lookTitle}</b><small>{lookShown}</small>
      </button>
      <button type="button" class="tile" onclick={toggleLanguage}>
        <b lang={t.switchLanguage === 'English' ? 'en' : 'de'}>{t.switchLanguage}</b><small>{t.menuLanguageLine}</small>
      </button>
      <button type="button" class="tile" onclick={() => (about = true)}>
        <b>{t.aboutTitle}</b><small>{t.aboutMenuLine}</small>
      </button>
      <button type="button" class="tile warn" disabled={busy} onclick={() => run([MENU_ROOT, 'Reset'])}>
        <b>{t.menuReset}</b><small>{t.menuResetLine}</small>
      </button>
    </div>

    <details class="full">
      <summary>{t.menuFull}</summary>
      <div class="menu" lang="en">
        <MenuTree nodes={menu} path={[MENU_ROOT]} disabled={busy} {run} />
      </div>
    </details>
  </Modal>
{/if}

<style>
  h3 {
    margin: 1rem 0 0.375rem;
    color: var(--ink-muted);
    font-size: 0.8125rem;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  h3:first-of-type {
    margin-top: 0.25rem;
  }

  .warning {
    margin: 0 0 0.75rem;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--danger);
    border-radius: 0.5rem;
  }

  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 14rem), 1fr));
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

  .tile small,
  .setting small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .tile.main {
    border-color: var(--accent);
    background: var(--accent-soft);
  }

  .tile.main b {
    color: var(--accent);
  }

  .tile.warn b {
    color: var(--danger);
  }

  /* Add-on file names can be long: two lines at most. */
  .names {
    display: -webkit-box;
    overflow: hidden;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  .settings {
    padding: 0.25rem 1rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
  }

  .setting {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.75rem;
    min-height: 52px;
    padding: 0.25rem 0;
    border-top: 1px solid var(--line);
  }

  .setting:first-child {
    border-top: 0;
  }

  .setting small {
    display: block;
  }

  .setting .now {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    margin-top: 0.125rem;
  }

  .dot {
    flex: none;
    width: 0.875rem;
    height: 0.875rem;
    border-radius: 50%;
    background: var(--dot);
  }

  .seg {
    display: inline-flex;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
  }

  .seg button {
    border: 0;
    border-radius: 0;
    color: var(--ink-muted);
    font-weight: 600;
  }

  /*
   * Narrow windows: the Units switch goes under its name, the two parts sharing the
   * width, instead of squeezing "Lengths and weights" onto three lines.
   */
  @media (max-width: 499px) {
    .setting:has(.seg) {
      grid-template-columns: minmax(0, 1fr);
      gap: 0.375rem;
      padding: 0.5rem 0;
    }

    .seg {
      display: grid;
      grid-template-columns: 1fr 1fr;
    }
  }

  .seg button + button {
    border-left: 1px solid var(--line);
  }

  .seg button[aria-pressed='true'] {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .full {
    margin-top: 1rem;
    padding: 0 0.875rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
  }

  .full summary {
    display: flex;
    align-items: center;
    min-height: 48px;
    color: var(--accent);
    font-weight: 600;
    cursor: pointer;
  }

  .menu {
    padding: 0 0 0.5rem;
  }
</style>
