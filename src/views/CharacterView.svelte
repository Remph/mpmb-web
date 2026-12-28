<!--
  The play view: the screen a player keeps open at the table. Three columns on a laptop: hit points and conditions
  left, abilities and skills right, and the middle switches between combat, inventory, features and notes. Narrower
  (the iPad in portrait), the right column becomes a tab. Every tap goes through MPMB's own fields (session.change), so
  rules and saving stay MPMB's.
-->
<script lang="ts">
  import { BREAKPOINTS } from '../breakpoints.ts';
  import type { Edge } from '../play/edge.ts';
  import { readHidden } from '../play/action-edit.ts';
  import type { Texts } from '../i18n.ts';
  import { dawn, dawnFeatures, longRest, pactSlots, shortRest } from '../play/rules.ts';
  import { readOnly } from '../session.svelte.ts';
  import type { OpenCharacter, Session, Step, StepsFrom } from '../session.svelte.ts';
  import Notes from './Notes.svelte';
  import Checks from './play/Checks.svelte';
  import CombatTab from './play/CombatTab.svelte';
  import FeaturesTab from './play/FeaturesTab.svelte';
  import InventoryTab from './play/InventoryTab.svelte';
  import NotesTab from './play/NotesTab.svelte';
  import PhoneBar, { type Place } from './play/PhoneBar.svelte';
  import ProfileTab from './play/ProfileTab.svelte';
  import SheetMenu from './play/SheetMenu.svelte';
  import SpellsTab from './play/SpellsTab.svelte';
  import TopBar from './TopBar.svelte';
  import { backTo, type Back } from '../popups/back.ts';
  import { readSpells } from '../play/spells.ts';
  import Vitals from './play/Vitals.svelte';
  import CompanionBar from './play/CompanionBar.svelte';
  import DawnWindow from './play/DawnWindow.svelte';
  import TabRow from './play/TabRow.svelte';
  import UnfoldBar from './play/UnfoldBar.svelte';
  import CompanionChecks from './play/CompanionChecks.svelte';
  import CompanionNotes from './play/CompanionNotes.svelte';
  import CompanionTab from './play/CompanionTab.svelte';
  import CompanionVitals from './play/CompanionVitals.svelte';
  import CompanionWho from './play/CompanionWho.svelte';
  import AddCompanionWindow from './play/AddCompanionWindow.svelte';
  import AddFormWindow from './play/AddFormWindow.svelte';
  import FormPanel from './play/FormPanel.svelte';
  import { formKey, formLimits, formMenu } from '../play/wild-shapes.ts';
  import { FormPages } from '../play/form-pages.svelte.ts';
  import { CompanionPages } from '../play/companion-pages.svelte.ts';
  import { isEmptyCompanion } from '../play/companions.ts';
  import type { Companion } from '../play/companions.ts';
  import { restSteps } from '../play/write.ts';
  import { marksInPlay } from '../homebrew/double-edge/marks.ts';
  import { rulesInPlay, shortRestEdits, shortRestLines } from '../homebrew/parts.ts';
  import { homebrew } from '../homebrew/switches.svelte.ts';
  import { readEffects } from '../play/effects.ts';
  import { valueOf } from '../play/read.ts';
  import { onDestroy, untrack } from 'svelte';
  import { motionOn } from '../motion.ts';
  import { dice, spokenOf } from '../play/dice.svelte.ts';
  import DiceCard from './play/DiceCard.svelte';
  import CharacterPrint from './print/CharacterPrint.svelte';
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

  let tab = $state<Place>('combat');
  let menuOpen = $state(false);
  /** The Sheet menu's entry whose window is shown, or was until the way back; null when opened with the ☰. */
  let menuEntry = $state<string | null>(null);

  function openMenu() {
    menuEntry = null;
    menuOpen = true;
  }

  /** The way back for a window that the Sheet menu opened and this page shows. */
  const backToMenu = (close: () => void): Back =>
    backTo(
      t.sheetMenu,
      () => {
        close();
        menuOpen = true;
      },
      t,
    );
  let width = $state(0);
  /** From this width the checks have their own column; below it they are a tab. */
  const wide = $derived(width >= BREAKPOINTS.threeColumns);
  /**
   * Below this width the phone layout: a one-row top bar,
   * the hit points as a strip that stays on every tab, the tabs at the bottom, the rarer places under "More".
   * 0 before the first measurement: the laptop layout, as before.
   */
  const phone = $derived(width > 0 && width < BREAKPOINTS.phone);
  /** Phones: the companions' switcher sheet, opened from the "+1 ▾" after the name. */
  let switcherOpen = $state(false);
  // Turned to a laptop width with the sheet open: the sheet isn't drawn there, so it closes rather than coming back.
  $effect(() => {
    if (!phone) switcherOpen = false;
  });
  function pickPlace(key: Place) {
    tab = key;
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
  /** Whether the engine has filled in the sheet yet: right after opening there are no fields for a moment. */
  const filledIn = $derived(Object.keys(open.fields).length > 0);
  /**
   * The Spells tab only for a character with spells. Until the sheet is filled in the saved copy says so: the tab came
   * late otherwise and pushed the others aside, just as the player reached for one.
   */
  const hasSpells = $derived(filledIn ? readSpells(open.fields).length > 0 : open.savedSpells);
  const shownTab = $derived((wide && tab === 'checks') || (tab === 'spells' && !hasSpells) ? 'combat' : tab);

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
  /** The character's own page, not a companion's or a form's. */
  const onCharacter = $derived(!companion && !(shownForm && formShape));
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
  // The extra damage switched on the card is this character's.
  const openId = $derived(open.meta.id);
  $effect(() => {
    void openId;
    return () => dice.forgetSwitches();
  });
  /** The roll card's height: the page gets that much room at the bottom, so its last rows scroll out from behind. */
  let cardHeight = $state(0);
  const cardRoom = $derived(cardHeight ? `${cardHeight}px` : undefined);

  function openFormWindow() {
    menuOpen = false;
    void forms.openWindow();
  }

  function openCompanionWindow(page: Companion | null, fromMenu = false) {
    menuOpen = false;
    menuEntry = fromMenu ? 'companion' : null;
    companions.openWindow(page);
  }

  const fields = $derived(open.fields);
  const disabled = $derived(readOnly(open.status));
  /** Open in another tab before this one loaded its sheet (see store/tab-lock.ts). */
  const elsewhereOnly = $derived(open.status === 'elsewhere' && !filledIn);
  const change = (steps: Step[] | StepsFrom) => session.change(steps);
  /** The house rules that are on and show something here, each with what it remembers for this character. */
  const rules = $derived(rulesInPlay(homebrew.switches, open.meta.homebrew));
  const effects = $derived(readEffects(open.meta.homebrew?.effects));
  const acEdge = $derived(open.meta.homebrew?.acEdge ?? '');
  /**
   * Rolls marked double, the house rule (src/play/edge.ts); kept with the character, never in the PDF. The switch is asked
   * here for all the cards: while it is off they get no double marks, and no way to make one.
   */
  const marks = $derived(marksInPlay(homebrew.switches.doubleEdge, open.meta.homebrew));
  const doubles = $derived(marks.doubles);
  const markDouble = (boxes: string, edge: Edge, double: boolean) => void session.setDoubleEdge(boxes, edge, double);
  const ondouble = $derived(homebrew.switches.doubleEdge ? markDouble : undefined);
  /**
   * A new character before its class is chosen: MPMB's sheet has 0 hit points, death saves and empty scores,
   * which looked like a dying character. A card that leads to the Build screen takes the hit point box's
   * place, and the rests go, until a class is chosen.
   */
  const noClass = $derived(open.status !== 'opening' && valueOf(fields, 'Class and Levels').trim() === '');
  const buildHref = $derived(`#/character/${encodeURIComponent(open.meta.id)}/build`);

  /** What a short rest gives back: Pact Magic slots for a warlock, and what the house rules add. */
  const shortRestText = (): string =>
    [t.shortRestText, pactSlots(open.fields) ? t.shortRestPactMagic : '', ...shortRestLines(rules, t)]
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
      change(restSteps(long ? longRest(open.fields) : shortRest(open.fields, shortRestEdits(rules, open.fields))));
    }
  }
</script>

<svelte:window bind:innerWidth={width} />

{#snippet switcher()}
  <button
    type="button"
    class="boxed switcher"
    aria-haspopup="dialog"
    aria-label={forms.any ? t.barListForms : t.companionsList}
    onclick={() => (switcherOpen = true)}
  >
    <span aria-hidden="true">+{companions.listed.length + forms.all.length || ''} ▾</span>
  </button>
{/snippet}

{#snippet unfold()}
  {#if barFolded}
    <UnfoldBar
      name={open.meta.name || t.unnamed}
      busy={open.status !== 'saved'}
      onunfold={() => setFolded(false)}
      {t}
    />
  {/if}
{/snippet}

<div class={['screen-only', { 'tab-moved': tabMoved }]}>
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
        <button type="button" class="boxed menu-icon" aria-label={t.sheetMenu} onclick={openMenu}> ☰ </button>
      {:else}
        {#if !noClass}
          <button type="button" {disabled} onclick={() => rest('short')}>{t.shortRest}</button>
          <button type="button" {disabled} onclick={() => rest('long')}>{t.longRest}</button>
        {/if}
        {#if dawnList.length}
          <button type="button" {disabled} onclick={() => (dawnOpen = true)}>{t.dawn}</button>
        {/if}
        <button type="button" onclick={openMenu}>☰ {t.sheetMenu}</button>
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
        class={['play', { gone: companions.gone.includes(companion.prefix), rolling: !!dice.shown }]}
        style:--card-room={cardRoom}
      >
        <div class="side left">
          {#key companion.prefix}
            <CompanionWho {companion} {disabled} {change} {t} />
          {/key}
          <!--
            Anew for each creature on a page too: another one's hit points are no damage or healing. Not who it is: its
            menu changes the creature, and its button keeps the focus then.
          -->
          {#key `${companion.prefix} ${companion.creature}`}
            <CompanionVitals
              {companion}
              {disabled}
              {change}
              gone={companions.goneSpell(companion)}
              oncastagain={() => companion && openCompanionWindow(companion)}
              {t}
            />
          {/key}
        </div>
        <!-- An empty page has nothing to show yet but the way to fill it, on the left. -->
        {#if !isEmptyCompanion(companion)}
          <div class="middle">
            <TabRow
              tabs={companionTabs}
              shown={shownCompanionTab}
              onpick={(key) => (companionTab = key)}
              end={unfold}
            />
            <div id="tab-panel" role="tabpanel" aria-labelledby={`tab-${shownCompanionTab}`}>
              {#if shownCompanionTab === 'checks'}
                <CompanionChecks {companion} {t} />
              {:else if shownCompanionTab === 'notes'}
                {#key companion.prefix}
                  <CompanionNotes {companion} {disabled} {change} {t} />
                {/key}
              {:else}
                <CompanionTab {companion} {t} />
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
      <div class={['play', { rolling: !!dice.shown }]} style:--card-room={cardRoom}>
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
          <TabRow tabs={formTabs} shown={shownFormTab} onpick={(key) => (companionTab = key)} end={unfold} />
          <div id="tab-panel" role="tabpanel" aria-labelledby={`tab-${shownFormTab}`}>
            {#if shownFormTab === 'checks'}
              <CompanionChecks companion={formShape} {t} />
            {:else}
              <CompanionTab companion={formShape} {t} />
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
      <div class={['play', { phone, rolling: !!dice.shown }]} style:--card-room={cardRoom}>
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
              {rules}
              onrulevalue={(name, value) => void session.setRuleValue(name, value)}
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
            <TabRow {tabs} shown={shownTab} onpick={(key) => (tab = key)} end={unfold} />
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
                {effects}
                {rules}
                onsetup={(row, set) => void session.setAttackSetup(row, set)}
                onmove={(from, to) => session.moveAttack(from, to)}
                {doubles}
                {ondouble}
                weaponMarks={marks.weapons}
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
                similarMagicItem={(name) => session.similarMagicItem(name)}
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
                face={open.meta.homebrew?.face}
                setFace={(face) => void session.setFace(face)}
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
    {/if}
    <!-- Also where its bar isn't: a phone turned to a laptop's width keeps an open "More". -->
    <PhoneBar
      bar={phone && onCharacter}
      places={tabs}
      shown={shownTab}
      onpick={pickPlace}
      {disabled}
      onrest={noClass ? undefined : (kind) => void rest(kind)}
      ondawn={dawnList.length ? () => (dawnOpen = true) : undefined}
      {t}
    />
    <!-- The roll card serves the character, a companion and a Wild Shape form alike. -->
    <p class="sr" aria-live="polite">
      {#key dice.count}{spokenOf(dice.shown, t)}{/key}
    </p>
    {#if dice.shown}
      <DiceCard shown={dice.shown} onTabBar={phone && onCharacter} bind:height={cardHeight} {t} />
    {/if}
  {/if}

  {#if companions.window}
    <AddCompanionWindow
      templates={companions.templates}
      page={companions.window.page}
      highestSlot={companions.highestSlot}
      onsummon={(creature, level) => void companions.summon(creature, level)}
      onempty={() => void companions.addEmptyPage()}
      onclose={() => (companions.window = null)}
      back={menuEntry === 'companion' ? backToMenu(() => (companions.window = null)) : undefined}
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
      from={menuEntry}
      onreturn={(from) => {
        menuEntry = from;
        menuOpen = true;
      }}
      onprint={() => {
        menuOpen = false;
        menuEntry = 'print';
        printWindow = true;
      }}
      onfillpdf={() => {
        menuOpen = false;
        menuEntry = 'pdf';
        fillPdfWindow = true;
      }}
      oncompanion={() => openCompanionWindow(null, true)}
      {t}
    />
  {/if}

  {#if fillPdfWindow}
    <FillPdfWindow
      {session}
      name={open.meta.name}
      onclose={() => (fillPdfWindow = false)}
      back={backToMenu(() => (fillPdfWindow = false))}
      {t}
    />
  {/if}
</div>

<CharacterPrint {open} {rules} bind:asking={printWindow} back={backToMenu(() => (printWindow = false))} {t} />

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

  /* The width the tab row goes by (TabRow.svelte). */
  .middle {
    container-type: inline-size;
  }

  /*
   * Motion: a tab's page fades up as it comes in (on phones the bar moves along, PhoneBar.svelte). Only while it moves
   * does the page carry a `translate` (a fixed element inside would follow it for those 180 ms).
   * Not the windows a tab holds (the Lager, a potion, a spell's text): this rule would win over their own movement, so
   * the Lager faded in on the spot instead of coming in from the right.
   */
  @media (prefers-reduced-motion: no-preference) {
    .tab-moved #tab-panel > :global(:not(dialog)) {
      animation: tab-in 180ms ease-out;
    }

    @keyframes tab-in {
      from {
        opacity: 0;
        translate: 0 0.375rem;
      }
    }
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
    border-radius: 0.375rem;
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
    color: var(--on-bar, var(--ink));
    font-size: 1.375rem;
  }

  /* Room under the page while the roll card is up, so the last rows can scroll out from behind it: the card's
     measured height (it grows with a slot level row, many dice or German buttons) plus its 1.5rem from the bottom
     and a gap. A fixed height once left the last rows of the Spells tab under a Fireball card. */
  .play.rolling {
    padding-bottom: calc(var(--card-room, 13rem) + 2.5rem + env(safe-area-inset-bottom));
  }

  /* A phone's card sits on the tab bar. */
  .play.phone.rolling {
    padding-bottom: calc(var(--tab-bar-height) + var(--card-room, 16rem) + 1.5rem + env(safe-area-inset-bottom));
  }
</style>
