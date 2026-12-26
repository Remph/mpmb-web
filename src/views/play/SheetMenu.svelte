<!--
  The sheet menu: what isn't needed at the table. What the player does stands in large words on the left, what this sheet
  is set to on the right with its value, and what counts for every sheet in a line below. Nothing hides behind a second
  tap: each entry says what it does or how it is set. MPMB's own full menu stays at the bottom, folded, for anything
  else. Opened from the top bar of the play view and the Build screen.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { MAX_LEVEL } from '../../build/classes.ts';
  import type { UnitSystem } from '../../engine/builder.ts';
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import { valueOf } from '../../play/read.ts';
  import type { OpenCharacter, Session } from '../../session.svelte.ts';
  import { backTo, returnTo } from '../../popups/back.ts';
  import Modal from '../../popups/Modal.svelte';
  import MenuTree, { menuPathId } from '../MenuTree.svelte';
  import AddOnsWindow from './AddOnsWindow.svelte';
  import HomebrewWindow from '../HomebrewWindow.svelte';
  import LookWindow from '../LookWindow.svelte';
  import AboutWindow from '../AboutWindow.svelte';
  import { newVersion } from '../../offline/new-version.svelte.ts';
  import { safeReload } from '../../reload.svelte.ts';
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
    /** Back from a window that the page behind shows (Print) or from one of MPMB's: the entry that opened it. */
    from?: string | null;
    /** The way back from one of MPMB's windows: the page opens this menu again, with this `from`. */
    onreturn: (from: string) => void;
    /** Opens the print window (the play view only; the Build screen has nothing to print from). */
    onprint?: () => void;
    /** Opens "Fill MPMB PDF"; left out where the menu doesn't offer it. */
    onfillpdf?: () => void;
    /** Shows a companion page to fill in, or adds one (the play view only). */
    oncompanion?: () => void;
    t: Texts;
  }

  let {
    session,
    open,
    onclose,
    toggleLanguage,
    from = null,
    onreturn,
    onprint,
    onfillpdf,
    oncompanion,
    t,
  }: Props = $props();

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
  /** The window shown in this one's place, by the id of the entry that opened it. */
  type Inner = 'scripts' | 'homebrew' | 'earlier' | 'look' | 'colour' | 'campaign' | 'about';
  let inner = $state<Inner | null>(null);
  const wayBack = returnTo(untrack(() => from));
  const back = $derived(
    backTo(
      t.sheetMenu,
      () => {
        if (inner) wayBack.from(inner);
        inner = null;
      },
      t,
    ),
  );
  /** The open character's restore points, newest first; null while they are read. */
  let points = $state<RestorePoint[] | null>(null);
  $effect(() => {
    // A read that fails (the database closed for a newer tab) shows "no points" instead of a tile that stays off.
    void session.points().then(
      (found) => (points = found),
      () => (points = []),
    );
  });
  const newestPoint = $derived.by(() => {
    if (points === null) return '…';
    return points[0] ? pointWhen(points[0].at, new Date(), t.locale, t.pointTodayInline) : t.menuRollbackNone;
  });
  const color = $derived(sheetColorChoice(valueOf(open.fields, 'Color.Theme')));
  /** The campaigns are the service's, so their window comes only with a sync code. */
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

  /** An entry (`from`) runs MPMB's scripts, which may open their own pop-ups: this window steps aside. */
  function run(from: string, path: string[], menuTitle?: string) {
    onclose();
    void session.runMenu(
      path,
      menuTitle,
      backTo(t.sheetMenu, () => onreturn(from), t),
    );
  }
  /** The same for an entry of MPMB's full menu, whose name is the title of a menu it opens. */
  const runFull = (path: string[]) => run(menuPathId(path), path, path.at(-1)?.trim());
  // Only the full menu's entries have a path for an id.
  const fromFull = untrack(() => from?.startsWith(`${MENU_ROOT} > `) ?? false);

  function build(levelUp: boolean) {
    session.levelUpNext = levelUp;
    onclose();
    location.hash = buildHref;
  }

  function updateSheet() {
    onclose();
    void session.updateAgain();
  }
  /** The strip along the edge shows how the reload goes, also after its ✕. */
  function reload() {
    onclose();
    void safeReload.reload();
  }
  function setUnits(system: UnitSystem) {
    if (system === units) return;
    onclose();
    void session.setUnits(system);
  }

  /** An entry: what it is called, and what it does (a hint) or how it is set (a value). */
  interface Entry {
    /** Stays the same in every language, so a switch keeps the buttons, and the focus on the one just pressed. */
    id: string;
    name: string;
    line: string;
    /** `line` says what the entry does; the app can't show its value, or it has none. */
    hint?: boolean;
    /** The sheet colour's dot before the value. */
    dot?: string;
    danger?: boolean;
    off?: boolean;
    go: () => void;
  }

  /** The sheet is still being read: its values aren't known yet, and the blank sheet's would be wrong. */
  const unread = $derived(open.status === 'opening');
  const levelLine = $derived.by(() => {
    if (unread) return '…';
    if (level === 0) return t.menuLevelNone;
    return level >= MAX_LEVEL ? t.menuLevelMax : fill(t.menuLevelStep, { from: level, to: level + 1 });
  });
  /** After an undo the sheet's update waits here too; the line under the top bar can be closed. */
  const update = $derived(open.meta.sheetUpdate?.undone ? open.meta.sheetUpdate : null);

  /** Rules that count for every sheet stand with what else does; split by campaign, under this sheet's campaign. */
  const homebrewEntry = $derived<Entry>({
    id: 'homebrew',
    name: t.homebrewTitle,
    line: rulesOn ? fill(t.homebrewOnCount, { count: rulesOn }) : t.menuHomebrewNone,
    go: () => (inner = 'homebrew'),
  });

  /** What the player does. */
  const actions = $derived<Entry[]>([
    ...(newVersion.ready ? [{ id: 'version', name: t.reload, line: t.newVersion, go: reload }] : []),
    { id: 'build', name: t.menuBuild, line: t.menuBuildLine, go: () => build(false) },
    {
      id: 'level',
      name: t.levelUp,
      line: levelLine,
      off: busy || level === 0 || level >= MAX_LEVEL,
      go: () => build(true),
    },
    ...(oncompanion
      ? [{ id: 'companion', name: t.menuCompanion, line: t.menuCompanionLine, off: busy, go: oncompanion }]
      : []),
    ...(onprint ? [{ id: 'print', name: t.printTitle, line: t.menuPrintLine, off: busy, go: onprint }] : []),
    ...(onfillpdf ? [{ id: 'pdf', name: t.fillPdfTitle, line: t.menuFillPdfLine, off: busy, go: onfillpdf }] : []),
    { id: 'backup', name: t.backUp, line: t.menuBackUpLine, go: () => void session.backUp([open.meta.id]) },
    ...(update
      ? [
          {
            id: 'update',
            name: fill(t.menuUpdateSheet, { to: update.to }),
            line: fill(t.menuUpdateSheetLine, { from: update.from }),
            off: busy,
            go: updateSheet,
          },
        ]
      : []),
  ]);

  /** What this sheet is set to, before and after the Units switch. */
  const books = $derived<Entry[]>([
    {
      id: 'sources',
      name: t.menuSources,
      line: t.menuSourcesLine,
      hint: true,
      off: busy,
      go: () => run('sources', [MENU_ROOT, 'Source Material']),
    },
    {
      id: 'scripts',
      name: t.addOnsTitle,
      line: addOnNames.length ? fill(t.menuAddOnsLoaded, { count: addOnNames.length }) : t.menuAddOnsNone,
      off: busy,
      go: () => (inner = 'scripts'),
    },
  ]);
  const settings = $derived<Entry[]>([
    {
      id: 'weight',
      name: t.menuWeight,
      line: t.menuWeightLine,
      hint: true,
      off: busy,
      go: () => run('weight', [MENU_ROOT, 'Weight']),
    },
    {
      id: 'spells',
      name: t.menuSpells,
      line: t.menuSpellsLine,
      hint: true,
      off: busy,
      go: () => run('spells', [MENU_ROOT, 'Spells Options'], t.menuSpells),
    },
    {
      id: 'colour',
      name: t.sheetColorTitle,
      line: unread ? '…' : sheetColorName(t, color),
      dot: unread ? undefined : `var(--sheet-${color})`,
      off: busy,
      go: () => (inner = 'colour'),
    },
    ...(synced
      ? [{ id: 'campaign', name: t.campaignSetting, line: campaignNow, off: busy, go: () => (inner = 'campaign') }]
      : []),
    ...(homebrew.split ? [homebrewEntry] : []),
    {
      id: 'earlier',
      name: t.menuEarlier,
      line: newestPoint,
      off: busy || points === null,
      go: () => (inner = 'earlier'),
    },
    {
      id: 'reset',
      name: t.menuReset,
      line: t.menuResetLine,
      hint: true,
      danger: true,
      off: busy,
      go: () => run('reset', [MENU_ROOT, 'Reset']),
    },
  ]);

  /** What counts for every sheet in this browser. */
  const everySheet = $derived<Entry[]>([
    { id: 'look', name: t.lookTitle, line: lookShown, go: () => (inner = 'look') },
    { id: 'language', name: t.menuLanguage, line: t.menuLanguageNow, go: toggleLanguage },
    ...(homebrew.split ? [] : [homebrewEntry]),
    { id: 'about', name: t.aboutTitle, line: t.aboutMenuLine, hint: true, go: () => (inner = 'about') },
  ]);
</script>

{#if inner === 'earlier' && points}
  <RollbackWindow {session} {points} {onclose} {back} {t} />
{:else if inner === 'scripts'}
  <AddOnsWindow {session} {open} {onclose} {back} {t} />
{:else if inner === 'homebrew'}
  <HomebrewWindow {session} {onclose} {back} {t} />
{:else if inner === 'look'}
  <LookWindow {onclose} {session} {back} {t} />
{:else if inner === 'colour'}
  <SheetColorWindow {session} {onclose} {back} {t} />
{:else if inner === 'campaign'}
  <CampaignWindow {session} {onclose} {back} {t} />
{:else if inner === 'about'}
  <AboutWindow {onclose} {back} {t} />
{:else}
  <Modal title={open.meta.name || t.unnamed} spoken={t.sheetMenu} onescape={onclose} closeLabel={t.close} wide glow>
    {#if !session.client.answersPopUps}
      <p class="warning">{t.notIsolated}</p>
    {/if}

    <div class="page">
      <div class="actions" role="group" aria-label={t.menuCharacter}>
        {#each actions as entry (entry.id)}
          <button type="button" class="boxed" disabled={entry.off} onclick={entry.go} {@attach wayBack.entry(entry.id)}>
            <b>{entry.name}</b><small>{entry.line}</small>
          </button>
        {/each}
      </div>

      <div class="settings" role="group" aria-label={t.menuSettings}>
        {@render rows(books)}
        <div class="row">
          <span class="name" id="units-label">{t.menuUnits}</span>
          <span class="seg" role="group" aria-labelledby="units-label">
            <button
              type="button"
              aria-pressed={!unread && units === 'imperial'}
              disabled={busy}
              onclick={() => setUnits('imperial')}
            >
              {t.menuImperial}
            </button>
            <button
              type="button"
              aria-pressed={!unread && units === 'metric'}
              disabled={busy}
              onclick={() => setUnits('metric')}
            >
              {t.menuMetric}
            </button>
          </span>
        </div>
        {@render rows(settings)}
      </div>

      <section class="every" aria-labelledby="every-title">
        <h3 id="every-title">{t.menuEverySheet}</h3>
        <div>
          {#each everySheet as entry (entry.id)}
            <button type="button" onclick={entry.go} {@attach wayBack.entry(entry.id)}>
              <span class="name">{entry.name}</span><span class={['value', { hint: entry.hint }]}>{entry.line}</span>
            </button>
          {/each}
        </div>
      </section>
    </div>

    <details class="full" open={fromFull}>
      <summary>{t.menuFull}</summary>
      <div class="menu" lang="en">
        <MenuTree nodes={menu} path={[MENU_ROOT]} disabled={busy} run={runFull} {wayBack} {from} />
      </div>
    </details>
  </Modal>
{/if}

{#snippet rows(entries: Entry[])}
  {#each entries as entry (entry.id)}
    <button type="button" class="boxed row" disabled={entry.off} onclick={entry.go} {@attach wayBack.entry(entry.id)}>
      <span class={['name', { danger: entry.danger }]}>{entry.name}</span>
      <span class={['value', { hint: entry.hint }]}>
        {#if entry.dot}<span class="dot" style:--dot={entry.dot} aria-hidden="true"></span>{/if}{entry.line}
      </span>
    </button>
  {/each}
{/snippet}

<style>
  .warning {
    margin: 0 0 0.75rem;
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--danger);
    border-radius: 0.5rem;
  }

  .page {
    display: grid;
    grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
    gap: 0.5rem 2.5rem;
  }

  .page button:not(.seg *) {
    border: 0 solid var(--line);
    border-radius: 0.5rem;
    background: none;
    line-height: 1.25;
    text-align: left;
  }

  .page button:not(.seg *):hover:enabled {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }

  /* The words line up with the title: the room around them for the hover and the finger hangs over. */
  .actions {
    display: grid;
    align-content: start;
    gap: 0.25rem;
    margin: 0 -0.75rem;
  }

  .actions button {
    display: grid;
    align-content: start;
    gap: 0.125rem;
    min-height: 56px;
    padding: 0.375rem 0.75rem;
  }

  .actions b {
    color: var(--accent);
    font-weight: 800;
    font-size: 1.5rem;
    font-family: var(--font-display, var(--font));
    line-height: 1.15;
  }

  /* Darker than the usual small text: it stands on the glow. */
  .actions small {
    color: color-mix(in srgb, var(--ink) 50%, var(--ink-muted));
    font-size: 0.9375rem;
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    width: 100%;
    min-height: var(--tap);
    padding: 0.125rem 0.5rem;
  }

  .settings > .row + .row {
    border-top: 1px solid var(--line);
    border-radius: 0;
  }

  .name {
    flex: none;
    color: var(--ink-muted);
    font-weight: 400;
  }

  .name.danger {
    color: var(--danger);
    font-weight: 700;
  }

  .value {
    min-width: 0;
    color: var(--ink);
    font-weight: 700;
  }

  .value.hint {
    color: var(--ink-muted);
    font-weight: 400;
  }

  /* A long value (a campaign's name) wraps under itself, at the right edge, clear of the lines between the rows. */
  .row .value {
    padding: 0.125rem 0;
    overflow-wrap: anywhere;
    text-align: right;
  }

  .dot {
    display: inline-block;
    width: 0.875rem;
    height: 0.875rem;
    margin-right: 0.375rem;
    border-radius: 50%;
    background: var(--dot);
    vertical-align: -0.0625rem;
  }

  .seg {
    display: inline-flex;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
  }

  .seg button {
    border: 0;
    border-radius: 0;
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

  .every {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 0 1.5rem;
    padding-top: 0.5rem;
    border-top: 1px solid var(--line);
  }

  h3 {
    margin: 0;
    font-size: 1.125rem;
    font-family: var(--font-display, var(--font));
  }

  .every > div {
    display: grid;
    grid-template-columns: repeat(4, auto);
    justify-content: space-between;
  }

  .every button {
    display: grid;
    align-content: center;
    min-height: 52px;
    padding: 0.25rem 0.5rem;
  }

  .every .name {
    font-size: 0.875rem;
  }

  /* Phones: one column, the large words two by two, so the settings start on the first screen. */
  @media (max-width: 599px) {
    .page,
    .every {
      grid-template-columns: minmax(0, 1fr);
    }

    .actions {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      margin: 0 -0.5rem;
    }

    .actions button {
      padding: 0.375rem 0.5rem;
    }

    /* Not under 19 px: bold letters of that size may stand on the glow in the accent. */
    .actions b {
      font-size: clamp(1.1875rem, 5vw, 1.375rem);
      /* Only a word too long for the narrowest phones breaks (Stufenaufstieg), not one that fits on the next line. */
      hyphens: auto;
      hyphenate-limit-chars: 12;
    }

    .every > div {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      justify-content: stretch;
      margin: 0 -0.5rem;
    }
  }

  .full summary {
    display: flex;
    align-items: center;
    min-height: 48px;
    color: var(--ink-muted);
    cursor: pointer;
  }

  .full summary::before {
    content: '▸';
    width: 1.25rem;
  }

  .full[open] > summary::before {
    content: '▾';
  }
</style>
