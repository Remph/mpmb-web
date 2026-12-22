<!--
  The play view (M4): the screen a player keeps open at the table. Three columns on a laptop: hit
  points and conditions left, abilities and skills right, and the middle switches between combat,
  inventory, features and notes. Narrower (the iPad in portrait), the right column becomes a tab.
  Every tap goes through MPMB's own fields (session.change), so rules and saving stay MPMB's.
-->
<script lang="ts">
  import { BREAKPOINTS } from '../breakpoints.ts';
  import type { Edge } from '../play/edge.ts';
  import { readWeaponMarks } from '../play/edge.ts';
  import { readHidden } from '../play/action-edit.ts';
  import type { Texts } from '../i18n.ts';
  import { dawn, dawnFeatures, longRest, pactSlots, shortRest } from '../play/rules.ts';
  import { readOnly } from '../session.svelte.ts';
  import type { OpenCharacter, Session, Step } from '../session.svelte.ts';
  import Notes from './Notes.svelte';
  import Checks from './play/Checks.svelte';
  import CombatTab from './play/CombatTab.svelte';
  import FeaturesTab from './play/FeaturesTab.svelte';
  import InventoryTab from './play/InventoryTab.svelte';
  import NotesTab from './play/NotesTab.svelte';
  import ProfileTab from './play/ProfileTab.svelte';
  import SheetMenu from './play/SheetMenu.svelte';
  import SpellsTab from './play/SpellsTab.svelte';
  import TopBar from './TopBar.svelte';
  import Modal from '../popups/Modal.svelte';
  import { TAB_ICONS } from './play/tab-icons.ts';
  import { readSpells } from '../play/spells.ts';
  import Vitals from './play/Vitals.svelte';
  import CompanionBar from './play/CompanionBar.svelte';
  import DawnWindow from './play/DawnWindow.svelte';
  import UnfoldBar from './play/UnfoldBar.svelte';
  import CompanionChecks from './play/CompanionChecks.svelte';
  import CompanionTab from './play/CompanionTab.svelte';
  import CompanionVitals from './play/CompanionVitals.svelte';
  import AddCompanionWindow from './play/AddCompanionWindow.svelte';
  import AddFormWindow from './play/AddFormWindow.svelte';
  import FormPanel from './play/FormPanel.svelte';
  import { formKey, formLimits, formMenu } from '../play/wild-shapes.ts';
  import { FormPages } from '../play/form-pages.svelte.ts';
  import { CompanionPages } from '../play/companion-pages.svelte.ts';
  import { isEmptyCompanion } from '../play/companions.ts';
  import type { Companion } from '../play/companions.ts';
  import { restSteps } from '../play/write.ts';
  import { homebrew } from '../homebrew/switches.svelte.ts';
  import { readUlt } from '../homebrew/ult.ts';
  import { readEffects } from '../play/effects.ts';
  import { valueOf } from '../play/read.ts';
  import { flushSync, onDestroy, tick, untrack } from 'svelte';
  import { motionOn } from '../motion.ts';
  import { tabInk } from './tab-ink.ts';
  import { dice, spokenOf } from '../play/dice.svelte.ts';
  import DiceCard from './play/DiceCard.svelte';
  import PrintSheet from './print/PrintSheet.svelte';
  import { printableParts } from '../play/print.ts';
  import type { PrintPart } from '../play/print.ts';
  import PrintWindow from './print/PrintWindow.svelte';
  import FillPdfWindow from './print/FillPdfWindow.svelte';
  import UpdateLine from './update/UpdateLine.svelte';
  import UpdateWindow from './update/UpdateWindow.svelte';
  import type { PreviousVersion } from '../store/characters.ts';

  interface Props {
    session: Session;
    open: OpenCharacter;
    toggleLanguage: () => void;
    t: Texts;
  }

  let { session, open, toggleLanguage, t }: Props = $props();

  type Tab = 'combat' | 'spells' | 'checks' | 'inventory' | 'features' | 'profile' | 'notes';
  let tab = $state<Tab>('combat');
  let menuOpen = $state(false);
  let width = $state(0);
  /** From this width the checks have their own column; below it they are a tab. */
  const wide = $derived(width >= BREAKPOINTS.threeColumns);
  /**
   * Below this width the phone layout: a one-row top bar,
   * the hit points as a strip that stays on every tab, the tabs at the bottom, the rarer places under "More".
   * 0 before the first measurement: the laptop layout, as before.
   */
  const phone = $derived(width > 0 && width < BREAKPOINTS.phone);
  /** The bottom bar's places; Features, Profile and Notes sit behind More. */
  const MORE_TABS: readonly Tab[] = ['features', 'profile', 'notes'];
  let moreOpen = $state(false);
  /** Phones: the companions' switcher sheet, opened from the "+1 ▾" after the name. */
  let switcherOpen = $state(false);
  // Turned to a laptop width with the sheet open: the sheet isn't drawn there, so it closes rather than coming back.
  $effect(() => {
    if (!phone) switcherOpen = false;
  });
  let moreButton: HTMLButtonElement | undefined = $state();
  /** Closed without picking a place: back to the More button, like the other windows. */
  async function closeMore() {
    moreOpen = false;
    await tick();
    moreButton?.focus();
  }
  function pickTab(key: Tab) {
    tab = key;
    moreOpen = false;
    // A new place starts at its top, under the strip.
    window.scrollTo({ top: 0 });
  }
  const tabs = $derived(
    (
      [
        ['combat', t.tabCombat],
        ['spells', t.tabSpells],
        ['checks', t.tabChecks],
        ['inventory', t.tabInventory],
        ['features', t.tabFeatures],
        ['profile', t.tabProfile],
        ['notes', t.tabNotes],
      ] as const
    ).filter(([key]) => !(wide && key === 'checks') && !(key === 'spells' && !hasSpells)),
  );
  /** The Spells tab only for a character with spell sheet pages. */
  const hasSpells = $derived(readSpells(open.fields).length > 0);
  const shownTab = $derived((wide && tab === 'checks') || (tab === 'spells' && !hasSpells) ? 'combat' : tab);

  const phoneTabs = $derived(tabs.filter(([key]) => !MORE_TABS.includes(key)));

  // The bar under the top bar switches all three columns to a companion or a Wild Shape form.
  const companions = new CompanionPages(
    () => session,
    () => open,
  );
  const forms = new FormPages(
    () => session,
    () => open,
    companions,
    () => t,
  );
  const companion = $derived(companions.shown);
  const shownForm = $derived(forms.shown);
  const formShape = $derived(forms.shape);
  type CompanionTabKey = 'combat' | 'checks' | 'notes';
  let companionTab = $state<CompanionTabKey>('combat');
  const companionTabs = $derived(
    (
      [
        ['combat', t.tabCombat],
        ['checks', t.tabChecks],
        ['notes', t.tabNotes],
      ] as const
    ).filter(([key]) => !(wide && key === 'checks')),
  );
  const shownCompanionTab = $derived(wide && companionTab === 'checks' ? 'combat' : companionTab);

  function showCompanion(prefix: string | null) {
    if (prefix !== null) return companions.show(prefix);
    companions.hide();
    forms.showCharacter();
    window.scrollTo({ top: 0 });
  }

  // The roll card belongs to the place it was rolled from: another tab, page or character closes it, so its
  // Mark never reaches a pop-up that is no longer there.
  // A string, so a save that hands in a new `open` object (same character) doesn't count as a new place.
  // A companion's or form's own tabs count too: their saves and skills roll from the Checks tab.
  const rollPlace = $derived(`${open.meta.id}|${shownTab}|${companions.shownPrefix}|${forms.shownKey}|${companionTab}`);
  $effect(() => {
    void rollPlace;
    dice.close();
  });
  onDestroy(() => dice.close());
  /** The roll card's height: the page gets that much room at the bottom, so its last rows scroll out from behind. */
  let cardHeight = $state(0);
  const cardRoom = $derived(cardHeight ? `${cardHeight}px` : undefined);

  function openFormWindow() {
    menuOpen = false;
    void forms.openWindow();
  }

  function openCompanionWindow(page: Companion | null) {
    menuOpen = false;
    companions.openWindow(page);
  }

  const fields = $derived(open.fields);
  const disabled = $derived(readOnly(open.status));
  /** Open in another tab before this one loaded its sheet (see store/tab-lock.ts). */
  const elsewhereOnly = $derived(open.status === 'elsewhere' && Object.keys(open.fields).length === 0);
  const change = (steps: Step[]) => void session.change(steps);
  /** The ult charges card only while its homebrew switch is on; the values stay with the character either way. */
  const ult = $derived(homebrew.switches.ultCharges ? readUlt(open.meta.homebrew?.ult) : null);
  const effects = $derived(readEffects(open.meta.homebrew?.effects));
  const acEdge = $derived(open.meta.homebrew?.acEdge ?? '');
  /** Rolls marked double, the house rule (src/play/edge.ts); kept with the character, never in the PDF. */
  const doubles = $derived(open.meta.homebrew?.doubleEdges ?? {});
  const ondouble = (boxes: string, edge: Edge, double: boolean) => void session.setDoubleEdge(boxes, edge, double);
  /**
   * A new character before its class is chosen: MPMB's sheet has 0 hit points, death saves and empty scores,
   * which looked like a dying character. A card that leads to the Build screen takes the hit point box's
   * place, and the rests go, until a class is chosen.
   */
  const noClass = $derived(open.status !== 'opening' && valueOf(fields, 'Class and Levels').trim() === '');
  const buildHref = $derived(`#/character/${encodeURIComponent(open.meta.id)}/build`);

  /** What a short rest gives back: Pact Magic slots for a warlock, half the hit points with the house rule. */
  const shortRestText = (): string =>
    [
      t.shortRestText,
      pactSlots(open.fields) ? t.shortRestPactMagic : '',
      homebrew.switches.shortRestHalfHp ? t.shortRestHalfHp : '',
    ]
      .filter(Boolean)
      .join(' ');

  // After a sheet update: the line until the player keeps or undoes it; after an undo, the line that
  // offers the update again.
  const sheetUpdate = $derived(open.meta.sheetUpdate);
  const updateLine = $derived(
    sheetUpdate && (!sheetUpdate.seen || (sheetUpdate.undone && !sheetUpdate.parked)) ? sheetUpdate : null,
  );
  /** The "What changed" window's contents once loaded; undefined while it is closed. */
  let updateDetails = $state<PreviousVersion | null | undefined>(undefined);
  async function showUpdate() {
    updateDetails = await session.updateDetails();
  }
  function keepUpdate() {
    updateDetails = undefined;
    void session.keepUpdate();
  }
  function undoUpdate() {
    updateDetails = undefined;
    void session.undoUpdate();
  }

  let printWindow = $state(false);
  let fillPdfWindow = $state(false);
  /** The parts and the pencil choice from the print window; null until it was used (Ctrl+P prints every part). */
  let printParts = $state<PrintPart[] | null>(null);
  let printBlank = $state(true);
  /** Only while the browser prints: the print sheet reads every part, too much to redo on each tap. */
  let printing = $state(false);
  /** Read only while the print window is open or the browser prints: it reads every part of the sheet. */
  const printable = $derived(printWindow || printing ? printableParts(open.fields) : []);

  function print(parts: PrintPart[], blank: boolean) {
    printParts = parts;
    printBlank = blank;
    printWindow = false;
    window.print();
  }

  // The browser's own Print (Ctrl+P) works too: the sheet is drawn just before the browser lays out the pages.
  function beforePrint() {
    flushSync(() => (printing = true));
  }

  // The top bar folds away for more room on a 13-inch laptop in a browser window. Kept per browser, like the language.
  // Only where the tab row is there to bring it back.
  const FOLD_KEY = 'mpmb-web.topBar';
  let folded = $state(readFolded());
  function readFolded(): boolean {
    try {
      return localStorage.getItem(FOLD_KEY) === 'folded';
    } catch {
      return false;
    }
  }
  function setFolded(value: boolean) {
    folded = value;
    try {
      localStorage.setItem(FOLD_KEY, value ? 'folded' : 'shown');
    } catch {
      // Storage blocked (private mode): the bar still folds until the page is closed.
    }
  }
  const canFold = $derived(!elsewhereOnly && !(companion && isEmptyCompanion(companion)));
  const formTabs = $derived(companionTabs.filter(([key]) => key !== 'notes'));
  const shownFormTab = $derived(shownCompanionTab === 'notes' ? 'combat' : shownCompanionTab);

  /*
   * Motion: a tab's page fades in only once the player has switched tabs; opening the character doesn't animate. Any
   * tab row counts (the character's, a companion's, a form's).
   */
  let tabMoved = $state(false);
  let firstTabs: string | null = null;
  $effect(() => {
    const now = `${shownTab} ${shownCompanionTab}`;
    untrack(() => {
      if (firstTabs === null) firstTabs = now;
      else if (now !== firstTabs) tabMoved = true;
    });
  });
  /** Phones always show their one-row top bar: nothing is folded there, so no unfold bar either. */
  const barFolded = $derived(folded && canFold && !phone);

  // Magic items that come back at dawn get their own button: dawn and a long rest often fall together,
  // but not always, so the player says when.
  const dawnList = $derived(open.status === 'opening' ? [] : dawnFeatures(fields));
  let dawnOpen = $state(false);
  function applyDawn(regained: Record<number, number>) {
    dawnOpen = false;
    change(restSteps(dawn(fields, regained)));
  }

  /** How long the dots of a rest fill one after another: the longest row's delays plus its pop. */
  const RESTING_MS = 1500;
  let restingTimer: ReturnType<typeof setTimeout> | undefined;

  async function rest(kind: 'short' | 'long') {
    const long = kind === 'long';
    const answer = await session.popUps.choose({
      title: long ? t.longRestTitle : t.shortRestTitle,
      message: long ? (dawnList.length ? `${t.longRestText} ${t.longRestDawn}` : t.longRestText) : shortRestText(),
      buttons: [
        { value: 'cancel', label: t.cancel },
        { value: 'rest', label: long ? t.longRest : t.shortRest, primary: true },
      ],
      cancel: 'cancel',
    });
    if (answer === 'rest') {
      // Motion: for a moment after the rest, the dots that come back fill one after another (Dots).
      // The rest writes each field on its own, so the dots can't tell a rest from single taps without this.
      if (motionOn()) {
        document.documentElement.setAttribute('data-resting', '');
        clearTimeout(restingTimer);
        restingTimer = setTimeout(() => document.documentElement.removeAttribute('data-resting'), RESTING_MS);
      }
      change(restSteps(long ? longRest(open.fields) : shortRest(open.fields, homebrew.switches.shortRestHalfHp)));
    }
  }
</script>

<svelte:window bind:innerWidth={width} onbeforeprint={beforePrint} onafterprint={() => (printing = false)} />

{#snippet switcher()}
  <button
    type="button"
    class="switcher"
    aria-haspopup="dialog"
    aria-label={forms.any ? t.barListForms : t.companionsList}
    onclick={() => (switcherOpen = true)}
  >
    <span aria-hidden="true">+{companions.listed.length + forms.all.length || ''} ▾</span>
  </button>
{/snippet}

<div class="screen-only" class:tab-moved={tabMoved}>
  {#if !barFolded}
    <TopBar
      {open}
      back={{ href: '#/', label: t.backToList }}
      {t}
      compact={phone}
      sync={session.syncMark(open)}
      asking={session.popUps.asking}
      onfold={canFold && !phone ? () => setFolded(true) : undefined}
      afterName={phone && (companions.listed.length || forms.any) && !elsewhereOnly ? switcher : undefined}
    >
      {#if phone}
        <!-- Rests and Dawn live in More on a phone; the bar keeps only the menu. -->
        <button type="button" class="menu-icon" aria-label={t.sheetMenu} onclick={() => (menuOpen = true)}>☰</button>
      {:else}
        {#if !noClass}
          <button type="button" {disabled} onclick={() => rest('short')}>{t.shortRest}</button>
          <button type="button" {disabled} onclick={() => rest('long')}>{t.longRest}</button>
        {/if}
        {#if dawnList.length}
          <button type="button" {disabled} onclick={() => (dawnOpen = true)}>{t.dawn}</button>
        {/if}
        <button type="button" onclick={() => (menuOpen = true)}>☰ {t.sheetMenu}</button>
      {/if}
    </TopBar>
  {/if}

  {#if (companions.listed.length || forms.any) && !elsewhereOnly}
    <CompanionBar
      character={open.meta.name || t.unnamed}
      companions={companions.listed}
      shown={companions.shownPrefix}
      {disabled}
      gone={companions.gone}
      onshow={showCompanion}
      onadd={() => openCompanionWindow(null)}
      wildShape={forms.any}
      forms={forms.all}
      uses={forms.uses}
      shownForm={forms.shownKey}
      inForm={forms.current}
      onshowform={(key) => forms.show(key)}
      onaddform={openFormWindow}
      {phone}
      sheetOpen={switcherOpen}
      onclosesheet={() => (switcherOpen = false)}
      {t}
    />
  {/if}

  <div class="notes">
    <Notes notes={session.notes} />
    {#if updateLine}
      <UpdateLine
        update={updateLine}
        {t}
        onshow={showUpdate}
        onkeep={keepUpdate}
        onagain={() => void session.updateAgain()}
        onlater={() => void session.parkUpdate()}
      />
    {/if}
  </div>
  {#if updateDetails !== undefined && sheetUpdate}
    <UpdateWindow
      update={sheetUpdate}
      name={open.meta.name || t.unnamed}
      details={updateDetails}
      {t}
      onkeep={keepUpdate}
      onundo={undoUpdate}
    />
  {/if}

  <!-- Open in another tab from the start: no sheet here, only the line offering to take it over. -->
  {#if !elsewhereOnly}
    {#if companion}
      <div
        class="play"
        class:gone={companions.gone.includes(companion.prefix)}
        class:rolling={!!dice.shown}
        style:--card-room={cardRoom}
      >
        <div class="side left">
          <CompanionVitals
            {companion}
            {disabled}
            {change}
            gone={companions.goneSpell(companion)}
            oncastagain={() => companion && openCompanionWindow(companion)}
            {t}
          />
        </div>
        <!-- An empty page has nothing to show yet but the way to fill it, on the left. -->
        {#if !isEmptyCompanion(companion)}
          <div class="middle">
            <div class="tabrow">
              <div class="tabs" role="tablist" use:tabInk>
                {#each companionTabs as [key, label] (key)}
                  <button
                    type="button"
                    role="tab"
                    id={`tab-${key}`}
                    aria-selected={shownCompanionTab === key}
                    aria-controls="tab-panel"
                    onclick={() => (companionTab = key)}
                  >
                    {label}
                  </button>
                {/each}
              </div>
              {#if barFolded}
                <UnfoldBar
                  name={open.meta.name || t.unnamed}
                  busy={open.status !== 'saved'}
                  onunfold={() => setFolded(false)}
                  {t}
                />
              {/if}
            </div>
            <div id="tab-panel" role="tabpanel" aria-labelledby={`tab-${shownCompanionTab}`}>
              {#if shownCompanionTab === 'checks'}
                <CompanionChecks {companion} {t} />
              {:else}
                <CompanionTab {companion} part={shownCompanionTab} {t} />
              {/if}
            </div>
          </div>
          {#if wide}
            <div class="side right">
              <CompanionChecks {companion} {t} />
            </div>
          {/if}
        {/if}
      </div>
    {:else if shownForm && formShape}
      <div class="play" class:rolling={!!dice.shown} style:--card-room={cardRoom}>
        <div class="side left">
          <FormPanel
            form={shownForm}
            inThis={forms.current !== null && formKey(forms.current) === formKey(shownForm)}
            uses={forms.uses}
            rules={forms.rules}
            {disabled}
            onchange={() => shownForm && void forms.changeInto(shownForm)}
            onleave={() => void forms.leave()}
            onuses={(used) =>
              forms.uses &&
              change([{ edit: `Limited Feature Used ${forms.uses.row}`, text: used ? String(used) : '' }])}
            onremove={() => shownForm && void forms.remove(shownForm)}
            onoptions={() => shownForm && change([{ click: formMenu(shownForm.prefix), menuTitle: t.formOptions }])}
            {t}
          />
          <!-- Anew for each form, so stepping to another form's page doesn't count and glow as damage. -->
          {#key formKey(shownForm)}
            <Vitals
              {fields}
              {disabled}
              {change}
              {effects}
              oneffects={(list, edge) => void session.setEffects(list, edge)}
              {acEdge}
              onacedge={(edge) => void session.setAcEdge(edge)}
              {doubles}
              {ondouble}
              form={formShape}
              {t}
            />
          {/key}
        </div>
        <div class="middle">
          <div class="tabrow">
            <div class="tabs" role="tablist" use:tabInk>
              {#each formTabs as [key, label] (key)}
                <button
                  type="button"
                  role="tab"
                  id={`tab-${key}`}
                  aria-selected={shownFormTab === key}
                  aria-controls="tab-panel"
                  onclick={() => (companionTab = key)}
                >
                  {label}
                </button>
              {/each}
            </div>
            {#if barFolded}
              <UnfoldBar
                name={open.meta.name || t.unnamed}
                busy={open.status !== 'saved'}
                onunfold={() => setFolded(false)}
                {t}
              />
            {/if}
          </div>
          <div id="tab-panel" role="tabpanel" aria-labelledby={`tab-${shownFormTab}`}>
            {#if shownFormTab === 'checks'}
              <CompanionChecks companion={formShape} {t} />
            {:else}
              <CompanionTab companion={formShape} part="combat" {t} />
            {/if}
          </div>
        </div>
        {#if wide}
          <div class="side right">
            <CompanionChecks companion={formShape} {t} />
          </div>
        {/if}
      </div>
    {:else}
      <div class="play" class:phone class:rolling={!!dice.shown} style:--card-room={cardRoom}>
        <div class="side left">
          {#if noClass}
            <section class="start" aria-labelledby="no-class-title">
              <h2 id="no-class-title">{t.noClassTitle}</h2>
              <p>{t.noClassLine}</p>
              <a href={buildHref}>{t.menuBuild}</a>
            </section>
          {:else}
            <Vitals
              {fields}
              {disabled}
              {change}
              {ult}
              onult={(u) => void session.setUlt(u)}
              {effects}
              oneffects={(list, edge) => void session.setEffects(list, edge)}
              {acEdge}
              onacedge={(edge) => void session.setAcEdge(edge)}
              {doubles}
              {ondouble}
              {phone}
              rest={!phone || shownTab === 'combat'}
              {t}
            />
          {/if}
        </div>

        <div class="middle">
          {#if !phone}
            <div class="tabrow">
              <div class="tabs" role="tablist" use:tabInk>
                {#each tabs as [key, label] (key)}
                  <button
                    type="button"
                    role="tab"
                    id={`tab-${key}`}
                    aria-selected={shownTab === key}
                    aria-controls="tab-panel"
                    onclick={() => (tab = key)}
                  >
                    {label}
                  </button>
                {/each}
              </div>
              {#if barFolded}
                <UnfoldBar
                  name={open.meta.name || t.unnamed}
                  busy={open.status !== 'saved'}
                  onunfold={() => setFolded(false)}
                  {t}
                />
              {/if}
            </div>
          {/if}
          <div
            id="tab-panel"
            role="tabpanel"
            aria-labelledby={phone ? undefined : `tab-${shownTab}`}
            aria-label={phone ? tabs.find(([key]) => key === shownTab)?.[1] : undefined}
          >
            {#if shownTab === 'combat'}
              <CombatTab
                {fields}
                characterId={open.meta.id}
                {disabled}
                {change}
                {ult}
                onsetup={(row, set) => void session.setAttackSetup(row, set)}
                onmove={(from, to) => session.moveAttack(from, to)}
                {doubles}
                {ondouble}
                weaponMarks={readWeaponMarks(open.meta.homebrew?.weaponEdges)}
                onweaponmark={(weapon, mark) => void session.setWeaponEdge(weapon, mark)}
                hiddenActions={readHidden(open.meta.homebrew?.hiddenActions)}
                onhideaction={(kind, text, hide) => void session.setActionHidden(kind, text, hide)}
                pick={(field, answer) => session.pick(field, answer)}
                {t}
              />
            {:else if shownTab === 'spells'}
              <SpellsTab {fields} characterId={open.meta.id} {disabled} {change} {doubles} {t} />
            {:else if shownTab === 'checks'}
              <Checks {fields} {disabled} {change} {doubles} {ondouble} {t} />
            {:else if shownTab === 'inventory'}
              <InventoryTab
                {fields}
                characterId={open.meta.id}
                {disabled}
                {change}
                changeOn={(id, steps) => session.changeOn(id, steps)}
                load={() => session.builderInfo()}
                magicItem={(name) => session.magicItem(name)}
                lager={session.lager}
                {t}
              />
            {:else if shownTab === 'features'}
              <FeaturesTab {fields} characterId={open.meta.id} {t} />
            {:else if shownTab === 'profile'}
              <ProfileTab
                {fields}
                images={open.images}
                {disabled}
                {change}
                setImage={(slot, file) => session.setImage(slot, file)}
                {t}
              />
            {:else}
              <NotesTab {fields} {disabled} {change} pick={(field, answer) => session.pick(field, answer)} {t} />
            {/if}
          </div>
        </div>

        {#if wide}
          <div class="side right">
            <Checks {fields} {disabled} {change} {doubles} {ondouble} {t} />
          </div>
        {/if}
      </div>
      {#if phone}
        <!-- Phones: the places at the bottom, in reach of the thumb; More opens the rests and the rarer places. -->
        <nav class="tabbar" aria-label={t.phonePlaces}>
          {#each phoneTabs as [key, label] (key)}
            <button
              type="button"
              aria-current={shownTab === key ? 'page' : undefined}
              class:lit={!moreOpen && shownTab === key}
              onclick={() => pickTab(key)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">{@html TAB_ICONS[key]}</svg>{label}
            </button>
          {/each}
          <button
            type="button"
            aria-haspopup="dialog"
            aria-current={MORE_TABS.includes(shownTab) ? 'page' : undefined}
            class:lit={moreOpen || MORE_TABS.includes(shownTab)}
            bind:this={moreButton}
            onclick={() => (moreOpen = true)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">{@html TAB_ICONS.more}</svg>{t.more}
          </button>
        </nav>
      {/if}
    {/if}
    <!-- The roll card serves the character, a companion and a Wild Shape form alike. -->
    <p class="sr" aria-live="polite">
      {#key dice.count}{spokenOf(dice.shown, t)}{/key}
    </p>
    {#if dice.shown}
      <DiceCard
        shown={dice.shown}
        onTabBar={phone && !companion && !(shownForm && formShape)}
        bind:height={cardHeight}
        {t}
      />
    {/if}
  {/if}

  {#if moreOpen}
    <Modal title={t.more} onescape={() => void closeMore()} closeLabel={t.close} aboveTabBar>
      {#if !noClass || dawnList.length}
        <div class="rests">
          {#if !noClass}
            <button
              type="button"
              {disabled}
              onclick={() => {
                moreOpen = false;
                void rest('short');
              }}
            >
              {t.shortRest}
            </button>
            <button
              type="button"
              {disabled}
              onclick={() => {
                moreOpen = false;
                void rest('long');
              }}
            >
              {t.longRest}
            </button>
          {/if}
          {#if dawnList.length}
            <button
              type="button"
              {disabled}
              onclick={() => {
                moreOpen = false;
                dawnOpen = true;
              }}
            >
              {t.dawn}
            </button>
          {/if}
        </div>
      {/if}
      <div class="places">
        {#each tabs.filter(([key]) => MORE_TABS.includes(key)) as [key, label] (key)}
          <button type="button" aria-current={shownTab === key ? 'page' : undefined} onclick={() => pickTab(key)}>
            {label}<span aria-hidden="true">›</span>
          </button>
        {/each}
      </div>
    </Modal>
  {/if}

  {#if companions.window}
    <AddCompanionWindow
      templates={companions.templates}
      page={companions.window.page}
      highestSlot={companions.highestSlot}
      onsummon={(creature, level) => void companions.summon(creature, level)}
      onempty={() => void companions.addEmptyPage()}
      onclose={() => (companions.window = null)}
      {t}
    />
  {/if}

  {#if forms.windowOpen}
    <AddFormWindow
      beasts={forms.beasts}
      known={forms.all.map((f) => f.name)}
      limits={formLimits(forms.rules)}
      limitsText={forms.rules?.limitations ?? ''}
      adding={forms.adding}
      {disabled}
      onadd={(beast) => void forms.add(beast)}
      onclose={() => (forms.windowOpen = false)}
      {t}
    />
  {/if}

  {#if dawnOpen}
    <DawnWindow features={dawnList} onapply={applyDawn} onclose={() => (dawnOpen = false)} {t} />
  {/if}

  {#if menuOpen}
    <SheetMenu
      {session}
      {open}
      onclose={() => (menuOpen = false)}
      {toggleLanguage}
      onprint={() => {
        menuOpen = false;
        printWindow = true;
      }}
      onfillpdf={() => {
        menuOpen = false;
        fillPdfWindow = true;
      }}
      oncompanion={() => openCompanionWindow(null)}
      {t}
    />
  {/if}

  {#if fillPdfWindow}
    <FillPdfWindow {session} name={open.meta.name} onclose={() => (fillPdfWindow = false)} {t} />
  {/if}

  {#if printWindow}
    <PrintWindow
      available={printable}
      parts={printParts ?? printable}
      blank={printBlank}
      onprint={print}
      onclose={() => (printWindow = false)}
      {t}
    />
  {/if}
</div>

{#if printing}
  <PrintSheet
    fields={open.fields}
    images={open.images}
    parts={(printParts ?? printable).filter((part) => printable.includes(part))}
    blank={printBlank}
    {ult}
    {t}
  />
{/if}

<style>
  .notes {
    max-width: var(--page-max);
    margin-inline: auto;
    padding: 0 1rem;
  }

  .start {
    display: grid;
    gap: 0.5rem;
    padding: 0.75rem;
    border: 1px solid var(--accent);
    border-radius: 0.75rem;
    background: var(--accent-soft);
  }

  .start h2 {
    margin: 0;
    font-size: 1.125rem;
  }

  .start p {
    margin: 0;
  }

  .start a {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: var(--tap);
    padding: 0 1rem;
    border-radius: 0.5rem;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
    text-decoration: none;
  }

  /* A companion that disappeared: its numbers stay readable but step back behind the way to bring it back.
     The tab row keeps its full colour: dimmed, the tabs would look switched off but still work. */
  .play.gone #tab-panel,
  .play.gone .right {
    opacity: 0.5;
  }

  .play {
    max-width: var(--page-max);
    margin-inline: auto;
    display: grid;
    grid-template-columns: 280px minmax(0, 1fr) 380px;
    gap: 0.75rem;
    align-items: start;
    padding: 0.75rem 1rem 2rem;
  }

  /* The side columns stay in view while the middle scrolls. */
  .side {
    position: sticky;
    top: calc(0.75rem + var(--turn-top));
  }

  /* The tabs, and at their end the way back to a folded top bar. */
  .tabrow {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
    border-bottom: 1px solid var(--line);
  }

  .tabs {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    align-self: stretch;
    gap: 0.25rem;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .tabs button {
    position: relative;
    flex: none;
    /* No visible edge: the tab's text may come close to the button's side. */
    border: 0 solid transparent;
    border-radius: 0.5rem 0.5rem 0 0;
    background: none;
    color: var(--ink-muted);
    font-weight: 700;
  }

  .tabs button[aria-selected='true'] {
    color: var(--accent);
  }

  /*
   * Seven tabs (with Spells) in the middle column of a 768 px iPad (444 px), six in the three-column
   * layout of a 1180 px iPad (464 px): less padding and a slightly smaller size keep the last one whole,
   * also in German (measured: about 425 px). The column's width decides, so a container query.
   */
  .middle {
    container-type: inline-size;
  }

  @container (max-width: 560px) {
    .tabs {
      gap: 0;
    }

    .tabs button {
      padding: 0 0.25rem;
      font-size: 0.9375rem;
    }
  }

  /* With the folded bar's pill at the row's end, the tabs go compact a little earlier (at 1280 px the pill
   * pushed "Notes" out of sight). */
  @container (max-width: 720px) {
    .tabrow:has(:global(.unfold)) .tabs {
      gap: 0;
    }

    .tabrow:has(:global(.unfold)) .tabs button {
      padding: 0 0.25rem;
      font-size: 0.9375rem;
    }
  }

  /* Motion: tab-ink.ts slides its own line under the lit tab; this one stays for reduced motion. */
  .tabs {
    position: relative;
  }

  .tabs:global(.inked) button[aria-selected='true']::after {
    display: none;
  }

  /*
   * Motion: a tab's page fades up as it comes in, and on phones the bar over the lit place grows from its middle. Only
   * while it moves does the page carry a `translate` (a fixed element inside would follow it for those 180 ms).
   */
  @media (prefers-reduced-motion: no-preference) {
    .tab-moved .tabbar button.lit::before {
      animation: tab-lit 240ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }

    .tab-moved #tab-panel > :global(*) {
      animation: tab-in 180ms ease-out;
    }

    @keyframes tab-in {
      from {
        opacity: 0;
        translate: 0 0.375rem;
      }
    }

    @keyframes tab-lit {
      from {
        scale: 0 1;
      }
    }
  }

  .tabs button[aria-selected='true']::after {
    content: '';
    position: absolute;
    right: 0.5rem;
    bottom: 0;
    left: 0.5rem;
    height: 3px;
    border-radius: 2px;
    background: var(--accent);
  }

  @media (max-width: 1099px) {
    .play {
      grid-template-columns: 280px minmax(0, 1fr);
    }
  }

  /* Narrow screens stack the columns (companion and form pages, until they get the phone frame too). */
  @media (max-width: 699px) {
    .play {
      grid-template-columns: minmax(0, 1fr);
    }

    .side {
      position: static;
    }
  }

  /*
   * Phones. A block, not a grid, and the left column "display: contents": a sticky element
   * sticks only inside its parent, and a grid cell is just as tall as the strip, so Vitals' strip must sit straight
   * in the tall play box to stay at the top while every tab scrolls. Room at the bottom for the tab bar.
   */
  .play.phone {
    display: block;
    padding: 0 0.75rem calc(4.5rem + env(safe-area-inset-bottom));
  }

  .play.phone .side.left {
    display: contents;
  }

  .tabbar {
    position: fixed;
    z-index: 6;
    right: 0;
    bottom: 0;
    left: 0;
    display: grid;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;
    padding: 0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
    border-top: 1px solid var(--line);
    background: var(--surface);
  }

  .tabbar button {
    position: relative;
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 0.125rem;
    /* The More sheet sits on top of the bar: Modal.svelte adds the border and the home bar to this. */
    min-height: var(--tab-bar-height);
    padding: 0 0.125rem;
    border: 0;
    border-radius: 0;
    background: none;
    color: var(--ink-muted);
    font-size: 0.75rem;
    font-weight: 700;
    /* German "Inventar" and English "Inventory" fit 72 px; a longer word would get cut, not wrapped. */
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tabbar svg {
    width: 22px;
    height: 22px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  /* Lit: the place shown, or More while its sheet is open (it sits on the bar). aria-current stays the place. */
  .tabbar button.lit {
    color: var(--accent);
  }

  .tabbar button.lit::before {
    content: '';
    position: absolute;
    top: 0;
    right: 22%;
    left: 22%;
    height: 3px;
    border-radius: 0 0 3px 3px;
    background: var(--accent);
  }

  /* The companions' switcher after the name: a small pill inside a 44 px target. */
  .switcher {
    flex: none;
    min-width: var(--tap);
    padding: 0;
    border-color: transparent;
    background: none;
  }

  .switcher span {
    display: inline-block;
    padding: 0.125rem 0.5rem;
    border-radius: 1rem;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 0.875rem;
    font-weight: 700;
    white-space: nowrap;
  }

  .menu-icon {
    width: var(--tap);
    padding: 0;
    border-color: transparent;
    background: none;
    color: var(--accent);
    font-size: 1.375rem;
  }

  /* More: the rests side by side, then the three places as rows. */
  /*
   * Side by side while they fit; German "Morgengrauen" needs about 7.5 rem, so below that the third button takes a
   * row of its own at full width. `max-content` keeps the longest word whole: with a basis alone,
   * three buttons still shared a row at 408-420 px (Android's 412) and clipped "Morgengrauen".
   */
  .rests {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
  }

  .rests button {
    flex: 1 1 7.5rem;
    min-width: max-content;
    min-height: 3.25rem;
    font-weight: 700;
  }

  .places {
    display: grid;
  }

  .places button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 3.25rem;
    border: 0;
    border-top: 1px solid var(--line);
    border-radius: 0;
    background: none;
    font-weight: 700;
    text-align: left;
  }

  .places button:first-child {
    border-top: 0;
  }

  .places button[aria-current='page'] {
    color: var(--accent);
  }

  .places span {
    color: var(--ink-muted);
    font-size: 1.25rem;
  }

  /* Room under the page while the roll card is up, so the last rows can scroll out from behind it: the card's
     measured height (it grows with a slot level row, many dice or German buttons) plus its 1.5rem from the bottom
     and a gap. Review of #114: a fixed 13rem left the last 72 px of the Spells tab under a Fireball card. */
  .play.rolling {
    padding-bottom: calc(var(--card-room, 13rem) + 2.5rem + env(safe-area-inset-bottom));
  }

  /* A phone's card sits on the tab bar. */
  .play.phone.rolling {
    padding-bottom: calc(var(--tab-bar-height) + var(--card-room, 16rem) + 1.5rem + env(safe-area-inset-bottom));
  }

  /* The roll card's spoken result: read out, not shown. */
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
