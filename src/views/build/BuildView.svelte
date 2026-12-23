<!--
  The Build screen: the steps on the left, each with what the character has, the chosen step on the right. Opened from
  the sheet menu (Build character, Level up) and for a new character. Every change goes through MPMB's own fields, as
  in the play view.
-->
<script lang="ts">
  import { BREAKPOINTS } from '../../breakpoints.ts';
  import { onMount, tick, untrack } from 'svelte';
  import { guide } from '../../guide/guide.svelte.ts';
  import { guideSteps, mainAbilities, placeIn, suggestScores } from '../../guide/guide.ts';
  import type { Books, GuideStep } from '../../guide/guide.ts';
  import { backgroundAbilities, scoresDone, stepDone } from '../../guide/progress.ts';
  import type { Facts } from '../../guide/progress.ts';
  import type { ChangeKind } from '../../engine/guided.ts';
  import { homebrew } from '../../homebrew/switches.svelte.ts';
  import BooksStep from './guide/BooksStep.svelte';
  import GuideCard from './guide/GuideCard.svelte';
  import GuideSwitch from './guide/GuideSwitch.svelte';
  import GuideWay from './guide/GuideWay.svelte';
  import ReadyStep from './guide/ReadyStep.svelte';
  import StartingKit from './guide/StartingKit.svelte';
  import { BACKGROUND_GOLD } from '../../engine/kits.ts';
  import { takenFor } from '../../guide/guide.ts';
  import type { TakenKits } from '../../guide/guide.ts';
  import { setCount } from '../../build/modifiers.ts';
  import { ARMOUR_FIELD, weaponField, weaponRows } from '../../build/gear.ts';
  import {
    openLangToolPicks,
    openSkillPicks,
    readLangTools,
    readSkillSources,
    skillChoices,
  } from '../../build/proficiencies.ts';
  import type { BuilderInfo } from '../../engine/builder.ts';
  import { counted, fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import { ABILITIES, shown, valueOf } from '../../play/read.ts';
  import { readSpells } from '../../play/spells.ts';
  import { unsentFor } from '../../build/spell-drafts.svelte.ts';
  import { readOnly } from '../../session.svelte.ts';
  import type { OpenCharacter, Session, Step } from '../../session.svelte.ts';
  import Modal from '../../popups/Modal.svelte';
  import Notes from '../Notes.svelte';
  import AddOnsWindow from '../play/AddOnsWindow.svelte';
  import SheetMenu from '../play/SheetMenu.svelte';
  import TopBar from '../TopBar.svelte';
  import AbilitiesStep from './AbilitiesStep.svelte';
  import BackgroundStep from './BackgroundStep.svelte';
  import ClassStep from './ClassStep.svelte';
  import FeatsStep from './FeatsStep.svelte';
  import GearStep from './GearStep.svelte';
  import ChoicesStep from './ChoicesStep.svelte';
  import ModifiersStep from './ModifiersStep.svelte';
  import SkillsStep from './SkillsStep.svelte';
  import SpeciesStep from './SpeciesStep.svelte';
  import SpellsStep from './SpellsStep.svelte';
  import { ownSpellsChanges, ownSpellsFile, parseOwnSpells } from '../../build/own-spells.ts';
  import LevelUp from './LevelUp.svelte';
  import ListsLine from './ListsLine.svelte';
  import { BUILD_STEPS } from './steps.ts';
  import type { BuildStep } from './steps.ts';

  interface Props {
    session: Session;
    open: OpenCharacter;
    /** A feature's name from the play view: the screen opens on the Choices step, at that feature's choice. */
    choice: string | null;
    /** Another step the address names: the Combat tab's "Change weapons" opens "Armour & weapons". */
    at: BuildStep | null;
    toggleLanguage: () => void;
    t: Texts;
  }

  let { session, open, choice, at, toggleLanguage, t }: Props = $props();

  // A restore point before the Build screen changes anything; none when nothing
  // changed since the last one.
  onMount(() => {
    void session.takePoint('build');
    // What MPMB filled in before this visit isn't news on this step.
    session.filled = [];
  });

  let step = $state<BuildStep>('class');
  $effect(() => {
    if (choice !== null) step = 'choices';
    else if (at !== null) step = at;
    // With the guide on, the play view's way in (a feature's choice, "Change weapons") moves the guide there too.
    const want = choice !== null ? 'choices' : at;
    // Only `choice` and `at` may re-run this: guide.update reads and writes the guide's store, and open.meta is a new
    // object after every save, so tracked they pulled the guide back to `want` on each Next (and looped for ever).
    untrack(() => {
      if (want !== null && want !== 'modifiers' && guided) guide.update(open.meta.id, { step: want });
    });
  });
  let menuOpen = $state(false);
  /**
   * Phones: below this width the ten steps fold into one picker
   * above the step, with the way on under the step.
   * 0 before the first measurement: the laptop layout, as before.
   */
  let width = $state(0);
  const phone = $derived(width > 0 && width < BREAKPOINTS.phone);
  let stepsOpen = $state(false);
  const index = $derived(BUILD_STEPS.indexOf(step));
  const prev = $derived(BUILD_STEPS[index - 1]);
  const next = $derived(BUILD_STEPS[index + 1]);
  /** A step picked on a phone starts at its top: the old step's scroll position would land mid-step. */
  function go(key: BuildStep) {
    step = key;
    stepsOpen = false;
    if (phone) window.scrollTo({ top: 0 });
  }
  let scriptsOpen = $state(false);
  let levelUpOpen = $state(false);
  let info = $state<BuilderInfo | null>(null);

  const fields = $derived(open.fields);
  const disabled = $derived(readOnly(open.status));
  const playHref = $derived(`#/character/${encodeURIComponent(open.meta.id)}`);
  const change = (steps: Step[]) => void session.change(steps);

  /**
   * A pick on the Choices step, with MPMB's choices read again right after: the step shows the new
   * state even where the pick changed nothing to save (MPMB no longer offered it).
   */
  async function pick(field: string, answer: string) {
    await session.pick(field, answer);
    const fresh = await session.builderInfo();
    if (fresh) info = fresh;
  }

  /**
   * MPMB's class data again after every saved change (a new level brings new features), and once the
   * sheet is open. `updated` changes with each save.
   */
  $effect(() => {
    void open.meta.updated;
    if (open.status === 'opening') return;
    void session.builderInfo().then((fresh) => {
      if (fresh) info = fresh;
    });
  });

  // The sheet menu's "Level up" opens the Build screen with the level-up question.
  $effect(() => {
    if (info && session.levelUpNext) {
      session.levelUpNext = false;
      step = 'class';
      levelUpOpen = true;
    }
  });

  /** Steps that offer MPMB's lists (classes, species, spells …), which sources and add-on scripts fill. */
  const LIST_STEPS: BuildStep[] = ['class', 'species', 'background', 'feats', 'gear', 'spells'];
  const scripts = $derived(open.meta.addOns.files.length + (open.meta.addOns.manual ? 1 : 0));

  const openChoices = $derived(info?.choices.filter((c) => c.open).length ?? 0);
  const modifiersSet = $derived(setCount(fields));
  // Skills to tick, and languages or tools still under MPMB's stand-in name ("from Rogue").
  const skillsOpen = $derived(
    openSkillPicks(skillChoices(fields, readSkillSources(fields))) + openLangToolPicks(fields),
  );
  const filled = (names: string[]) => names.map((n) => valueOf(fields, n)).filter(Boolean);
  /** Spells step picks not on the spell sheet yet: the player left the step before "Update spell sheet". */
  const unsent = $derived(unsentFor(open.meta.id, open.meta.updated)?.changes ?? 0);
  const summaries = $derived<Record<BuildStep, string>>({
    class: info?.known.length
      ? info.known
          .map((k) => `${info?.classes.filter((c) => c.key === k.key)[0]?.name ?? k.key} ${k.level}`)
          .join(' · ')
      : t.buildNotChosen,
    species: valueOf(fields, 'Race') || t.buildNotChosen,
    background: valueOf(fields, 'Background') || t.buildNotChosen,
    abilities: ABILITIES.some((a) => shown(fields, a))
      ? ABILITIES.map((a) => shown(fields, a) || '–').join(' · ')
      : t.buildNotChosen,
    skills: skillsOpen
      ? counted(t.buildSkillsOpenOne, t.buildSkillsOpen, skillsOpen)
      : readLangTools(fields, 'Language')
          .map((row) => row.name)
          .join(', ') || t.buildNone,
    feats: filled(Array.from({ length: 9 }, (_, i) => `Feat Name ${i + 1}`)).join(', ') || t.buildNone,
    gear: filled([ARMOUR_FIELD, ...weaponRows(fields).map(weaponField)]).join(' · ') || t.buildNone,
    choices: !info?.choices.length
      ? t.buildNone
      : openChoices
        ? fill(t.buildChoicesOpen, { n: String(openChoices) })
        : t.buildChoicesDone,
    // The sources on the spell sheet ("Wizard · Magic Initiate"); the step itself reads MPMB's dialogs.
    // A trailing " Spells" goes: https://regex101.com/?regex=%5Cs%2BSpells%24&testString=Wizard%20Spells
    spells: unsent
      ? counted(t.buildSpellsUnsentOne, t.buildSpellsUnsent, unsent)
      : readSpells(fields)
          .map((source) => source.title.replace(/\s+Spells$/, ''))
          .join(' · ') || t.buildNone,
    modifiers: modifiersSet ? fill(t.buildModSetCount, { n: String(modifiersSet) }) : t.buildNone,
  });
  /** What still waits for the player: the step's line is red, and says it. */
  const badges = $derived<Partial<Record<BuildStep, number>>>({
    skills: skillsOpen,
    choices: openChoices,
    spells: unsent,
  });
  /** What a step's station on the trail says. */
  type Station = 'full' | 'open' | 'empty';
  const waiting = (key: string) => Object.entries(badges).some(([step, count]) => step === key && count > 0);
  const stepTitles = $derived<Record<BuildStep, string>>({
    class: t.buildClassTitle,
    species: t.buildSpecies,
    background: t.buildBackground,
    abilities: t.buildAbilities,
    skills: t.buildSkillsStep,
    feats: t.buildFeats,
    gear: t.buildGearStep,
    choices: t.buildChoices,
    spells: t.buildSpellsStep,
    modifiers: t.buildModifiers,
  });

  // ---- The guide for new players ----

  /** The guide for this character (its step, the first step's answer), or null while it is off. */
  const guided = $derived(guide.of(open.meta.id));
  const gSteps = $derived(
    guideSteps({
      classChosen: !!info?.known.length,
      spells: (info?.spellSources ?? 0) > 0,
      choices: (info?.choices.length ?? 0) > 0,
      feats: info?.known.some((k) => k.feats > 0) ?? false,
    }),
  );
  const gStep = $derived<GuideStep>(placeIn(gSteps, guided?.step));
  const gIndex = $derived(gSteps.indexOf(gStep));
  const gPrev = $derived<GuideStep | undefined>(gSteps[gIndex - 1]);
  const gNext = $derived<GuideStep | undefined>(gSteps[gIndex + 1]);
  /** What the screen shows: the guide's step while it is on (two of them are the guide's own), else the Build step. */
  const place = $derived<BuildStep | 'scripts' | 'ready'>(guided ? gStep : step);

  /** Steps that offer MPMB's lists name their sources under them; the guide asks about books on its first step instead. */
  const showLists = $derived(!guided && LIST_STEPS.includes(step));

  const books = $derived<Books | null>(guided?.books ?? (scripts > 0 ? 'scripts' : null));
  const anywhere = $derived(homebrew.switches.bgAnywhere);
  const facts = $derived<Facts | null>(
    info && {
      books,
      scripts,
      classChosen: info.known.length > 0,
      species: !!valueOf(fields, 'Race'),
      background: !!valueOf(fields, 'Background'),
      scores: scoresDone(info, anywhere),
      skillsOpen,
      choicesOpen: openChoices,
      gear: filled([ARMOUR_FIELD, ...weaponRows(fields).map(weaponField)]).length > 0,
      spells: readSpells(fields).length > 0 && unsent === 0,
    },
  );
  const isDone = (key: GuideStep): boolean => (facts ? stepDone(key, facts) : false);

  const guideTitles = $derived<Record<GuideStep, string>>({
    ...stepTitles,
    scripts: t.guideStepScripts,
    class: t.guideStepClass,
    ready: t.guideStepReady,
  });
  const notChosen = (text: string) => (text === t.buildNotChosen || text === t.buildNone ? '' : text);
  const guideSummaries = $derived<Record<GuideStep, string>>({
    ...summaries,
    scripts:
      books === 'free'
        ? t.guideBooksFree
        : scripts
          ? counted(t.addOnCountOne, t.addOnCount, scripts)
          : t.buildNotChosen,
    class: [valueOf(fields, 'PC Name'), notChosen(summaries.class)].filter(Boolean).join(' · ') || t.buildNotChosen,
    ready: '',
  });
  const stillOpen = (what: string) => fill(t.guideStillOpen, { what });
  const stateLines = $derived<Record<GuideStep, string>>({
    scripts:
      books === 'free'
        ? t.guideBooksFreeDone
        : scripts
          ? counted(t.guideScriptsOne, t.guideScripts, scripts)
          : books === 'scripts'
            ? stillOpen(t.guideOpenScripts)
            : '',
    class: facts?.classChosen ? fill(t.guideChosen, { what: summaries.class }) : stillOpen(t.guideOpenClass),
    species: facts?.species ? fill(t.guideChosen, { what: summaries.species }) : stillOpen(t.guideOpenSpecies),
    background: facts?.background
      ? fill(t.guideChosen, { what: summaries.background })
      : stillOpen(t.guideOpenBackground),
    abilities: facts?.scores ? t.guideScoresDone : stillOpen(t.guideOpenScores),
    // Before the class nothing is open, but nothing is done either: the class brings the picks.
    skills: !facts?.classChosen ? stillOpen(t.guideOpenClass) : skillsOpen ? summaries.skills : t.guideSkillsDone,
    feats: summaries.feats,
    choices: !facts?.classChosen ? stillOpen(t.guideOpenClass) : openChoices ? summaries.choices : t.guideChoicesDone,
    gear: facts?.gear ? `✓ ${summaries.gear}` : stillOpen(t.guideOpenGear),
    spells: isDone('spells') ? t.guideSpellsDone : stillOpen(t.guideOpenSpells),
    ready: '',
  });

  const listOf = (items: string[]) => new Intl.ListFormat(t.locale, { type: 'conjunction' }).format(items);
  const abilityNames = $derived([t.abilityStr, t.abilityDex, t.abilityCon, t.abilityInt, t.abilityWis, t.abilityCha]);
  const firstClass = $derived(info?.classes.filter((c) => c.key === info?.known[0]?.key)[0]);
  const abilitiesTip = $derived.by(() => {
    if (!firstClass) return t.guideAbilitiesTipNoClass;
    const main = mainAbilities(firstClass.primary).map((i) => abilityNames[i] ?? '');
    const background = valueOf(fields, 'Background');
    return [
      main.length
        ? fill(t.guideAbilitiesTip, { class: firstClass.name, main: listOf(main) })
        : t.guideAbilitiesTipPlain,
      background ? fill(t.guideAbilitiesTipBackground, { background }) : '',
    ]
      .filter(Boolean)
      .join(' ');
  });
  // "for a Fighter", "for an Artificer" (an add-on class); German needs no article.
  // A vowel at the start: matches "Artificer", not "Fighter". Try it: https://regex101.com/?regex=%5E%5BAEIOU%5D&flags=i&testString=Artificer
  const suggestLabel = $derived(
    firstClass
      ? fill(/^[aeiou]/i.test(firstClass.name) ? t.guideSuggestAn : t.guideSuggest, { class: firstClass.name })
      : '',
  );
  const cards = $derived<Record<GuideStep, { title: string; body?: string; tipHead?: string; tip?: string }>>({
    scripts: { title: t.guideStepScripts },
    class: { title: t.guideClassTitle, body: t.guideClassBody, tipHead: t.guideClassTipHead, tip: t.guideClassTip },
    species: {
      title: t.buildSpecies,
      body: t.guideSpeciesBody,
      tipHead: t.guideSpeciesTipHead,
      tip: t.guideSpeciesTip,
    },
    background: {
      title: t.buildBackground,
      body: t.guideBackgroundBody,
      tipHead: t.guideBackgroundTipHead,
      tip: t.guideBackgroundTip,
    },
    abilities: {
      title: t.buildAbilities,
      body: t.guideAbilitiesBody,
      tipHead: t.guideAbilitiesTipHead,
      tip: abilitiesTip,
    },
    skills: { title: t.buildSkillsStep, body: t.guideSkillsBody, tipHead: t.guideSkillsTipHead, tip: t.guideSkillsTip },
    feats: { title: t.buildFeats, body: t.guideFeatsBody, tipHead: t.guideFeatsTipHead, tip: t.guideFeatsTip },
    choices: {
      title: t.buildChoices,
      body: t.guideChoicesBody,
      tipHead: t.guideChoicesTipHead,
      tip: t.guideChoicesTip,
    },
    gear: {
      title: t.buildGearStep,
      body: t.guideGearBody,
      tipHead: t.guideGearTipHead,
      tip: info?.kits.classKits ? t.guideGearTipKits : t.guideGearTip,
    },
    spells: { title: t.buildSpellsStep, body: t.guideSpellsBody, tipHead: t.guideSpellsTipHead, tip: t.guideSpellsTip },
    ready: { title: t.guideStepReady },
  });

  const KIND_KEYS: Record<ChangeKind, keyof Texts> = {
    chXP: 'guideKindXP',
    chAS: 'guideKindAS',
    chHP: 'guideKindHP',
    chSP: 'guideKindSP',
    chSK: 'guideKindSK',
    chAT: 'guideKindAT',
    chNO: 'guideKindNO',
    chCO: 'guideKindCO',
    chWS: 'guideKindWS',
  };
  /**
   * In the guide, MPMB's Changes reminder doesn't pop up: one muted line under the step says what MPMB filled in,
   * and how many skills that left to pick in the Skills step.
   */
  const filledLine = $derived.by(() => {
    const said =
      gStep === 'class' && facts?.classChosen
        ? t.guideClassFilled
        : session.filled.length
          ? fill(t.guideFilled, { list: listOf(session.filled.map((kind) => t[KIND_KEYS[kind]])) })
          : '';
    const skillsAt = gSteps.indexOf('skills');
    const wait =
      said && skillsOpen && gIndex < skillsAt
        ? counted(t.guideSkillsWaitOne, t.guideSkillsWait, skillsOpen, { step: guideTitles.skills })
        : '';
    return [said, wait].filter(Boolean).join(' ');
  });

  /** The guide's Back and Next, the rail's steps: to that step's top, with the focus on the card's title. */
  async function goGuide(key: GuideStep) {
    guide.update(open.meta.id, { step: key });
    session.filled = [];
    stepsOpen = false;
    window.scrollTo({ top: 0 });
    await tick();
    document.querySelector<HTMLElement>('.build .main h2[tabindex]')?.focus({ preventScroll: true });
  }

  /** The switch: on starts the guide from the step the player is on, off leaves them on that step without it. */
  function switchGuide(on: boolean) {
    if (on) {
      guide.set(open.meta.id, true, placeIn(gSteps, step === 'modifiers' ? 'spells' : step));
    } else {
      if (gStep !== 'scripts' && gStep !== 'ready') step = gStep;
      guide.set(open.meta.id, false);
    }
    session.setGuide(on);
  }

  /**
   * The guide's starting equipment: a kit through MPMB's own item of the Inventory tab's equipment menu
   * (`answer`), or the background's 50 GP, which MPMB has no item for, straight into the gold. Kept in the guide, so
   * the card shows the pick and doesn't take it twice.
   */
  async function takeKit(which: TakenKits, answer: string | null) {
    const taken = { ...(guided?.kits ?? {}), ...which };
    guide.update(open.meta.id, { kits: taken });
    if (answer) {
      await pick('Equipment.menu', answer);
    } else {
      const gold = Number(valueOf(fields, 'Gold Pieces')) || 0;
      change([{ edit: 'Gold Pieces', text: String(gold + BACKGROUND_GOLD) }]);
    }
  }

  /** "Leave the guide" and "Start playing": the guide ends for this character; the play view opens. */
  function endGuide(next?: boolean) {
    guide.finish(open.meta.id, next);
    session.setGuide(false);
    location.hash = playHref;
  }

  /**
   * "Use the suggestion for a Fighter": the standard array and the background's +2/+1, straight into MPMB's columns.
   * Read from a fresh look at the sheet: a tap right after taking a background comes while MPMB still works on it,
   * and the information on screen doesn't know the background yet.
   */
  async function suggest() {
    const fresh = (await session.builderInfo()) ?? info;
    if (!fresh) return;
    info = fresh;
    const primary = fresh.classes.filter((c) => c.key === fresh.known[0]?.key)[0]?.primary ?? '';
    const { base, background } = suggestScores(primary, backgroundAbilities(fresh, anywhere));
    const hasBackground = !!fresh.origins.background.key;
    const changes = fresh.scores.columns.flatMap((c, column) => {
      if (c.type === 'base') return [{ column, scores: base }];
      return c.type === 'background' && hasBackground ? [{ column, scores: background }] : [];
    });
    await session.setScores(changes);
  }

  const readyLine = $derived(
    [summaries.class, summaries.species, summaries.background].map(notChosen).filter(Boolean).join(' · '),
  );
  const stillOpenSteps = $derived(
    gSteps.filter((key) => key !== 'ready' && !isDone(key)).map((key) => guideTitles[key]),
  );

  // The phone's step picker shows the guide's steps while it is on.
  const pickTitle = $derived(guided ? guideTitles[gStep] : stepTitles[step]);
  const pickIndex = $derived(guided ? gIndex : index);
  const pickTotal = $derived(guided ? gSteps.length : BUILD_STEPS.length);
  const pickPrev = $derived(guided ? gPrev && guideTitles[gPrev] : prev && stepTitles[prev]);
  const pickNext = $derived(guided ? gNext && guideTitles[gNext] : next && stepTitles[next]);
  const pickBadge = $derived(guided ? 0 : (badges[step] ?? 0));
  const pickSegments = $derived(
    guided
      ? gSteps.map((key) => ({ key: key as string, on: key === gStep, open: false }))
      : BUILD_STEPS.map((key) => ({ key: key as string, on: key === step, open: !!badges[key] })),
  );
  function pickGo(delta: -1 | 1) {
    if (guided) {
      const to = delta < 0 ? gPrev : gNext;
      if (to) void goGuide(to);
    } else {
      const to = delta < 0 ? prev : next;
      if (to) go(to);
    }
  }
</script>

<svelte:window bind:innerWidth={width} />

<TopBar
  {open}
  back={{ href: playHref, label: t.buildBackToPlay }}
  {t}
  compact={phone}
  sync={session.syncMark(open)}
  asking={session.popUps.asking}
>
  {#if phone}
    <button type="button" class="menu-icon" aria-label={t.sheetMenu} onclick={() => (menuOpen = true)}>☰</button>
  {:else}
    <button type="button" onclick={() => (menuOpen = true)}>☰ {t.sheetMenu}</button>
  {/if}
</TopBar>

<!--
  One step: what it holds large under its small name, and a station of the trail that says done, open or nothing yet.
  A step that holds nothing has it the other way round: on a new character "Not chosen yet" ten times would drown the
  names. So has a done one ("Feats: None", which is a fine answer): its station is full, its name stays large.
-->
{#snippet station(name: string, holds: string, state: Station, on: boolean, pick: () => void)}
  <li>
    <button type="button" class="step" class:on aria-current={on ? 'step' : undefined} onclick={pick}>
      <span class="dot {state}" aria-hidden="true"></span>
      <span class="t">
        {#if state === 'empty' || !notChosen(holds)}
          <b>{name}</b>{#if holds}<small>{holds}</small>{/if}
        {:else}
          <small>{name}</small><b class={state}>{holds}</b>
        {/if}
      </span>
      {#if guided && state === 'full'}<span class="sr">✓</span>{/if}
    </button>
  </li>
{/snippet}

{#snippet stepList()}
  <ol class="stations">
    {#each BUILD_STEPS as key (key)}
      {@const state = waiting(key) ? 'open' : notChosen(summaries[key]) ? 'full' : 'empty'}
      {@render station(stepTitles[key], summaries[key], state, step === key, () => go(key))}
    {/each}
  </ol>
{/snippet}

{#snippet guideList()}
  <ol class="stations" aria-label={t.guideSteps}>
    {#each gSteps as key (key)}
      {@const state = waiting(key) ? 'open' : key !== 'ready' && isDone(key) ? 'full' : 'empty'}
      {@render station(guideTitles[key], guideSummaries[key], state, gStep === key, () => void goGuide(key))}
    {/each}
  </ol>
{/snippet}

{#snippet steps()}
  <GuideSwitch on={!!guided} onchange={switchGuide} {t} />
  {#if guided}{@render guideList()}{:else}{@render stepList()}{/if}
{/snippet}

{#if phone}
  <!--
    Phones: one line for the steps (the guide's while it is on), sticky while the step scrolls by. The arrows go one
    step at a time; the middle opens the whole list as a sheet, with the guide's switch on top. A step with open
    picks gets its red count here too.
  -->
  <nav class="picker" aria-label={t.buildSteps}>
    <button
      type="button"
      class="arrow"
      disabled={!pickPrev}
      aria-label={pickPrev ? fill(t.buildStepPrev, { step: pickPrev }) : t.buildStepFirst}
      onclick={() => pickGo(-1)}
    >
      <span aria-hidden="true">‹</span>
    </button>
    <button type="button" class="current" aria-haspopup="dialog" onclick={() => (stepsOpen = true)}>
      <span class="lines">
        <b>{pickTitle}</b>
        <small>
          {guided
            ? fill(t.guideStepOf, { n: String(pickIndex + 1), total: String(pickTotal) })
            : fill(t.buildStepOf, { n: String(pickIndex + 1), total: String(pickTotal) })}
          {#if pickBadge}
            ·
            <span class="open">{fill(t.buildStepOpen, { count: String(pickBadge) })}</span>
          {/if}
        </small>
      </span>
      <span class="caret" aria-hidden="true">▾</span>
    </button>
    <button
      type="button"
      class="arrow"
      disabled={!pickNext}
      aria-label={pickNext ? fill(t.buildStepNext, { step: pickNext }) : t.buildStepLast}
      onclick={() => pickGo(1)}
    >
      <span aria-hidden="true">›</span>
    </button>
    <!-- Where you are among the steps; a step with open picks shows red. -->
    <ol class="progress" aria-hidden="true">
      {#each pickSegments as segment (segment.key)}
        <li class:on={segment.on} class:open={segment.open}></li>
      {/each}
    </ol>
  </nav>
{/if}

<div class="notes"><Notes notes={session.notes} /></div>

<div class="build" class:phone>
  {#if !phone}
    <nav class="rail" aria-label={t.buildSteps}>
      {@render steps()}
      {#if guided}
        <a class="leave" href={playHref} onclick={() => endGuide()}>{t.guideLeave}</a>
      {:else}
        <a class="done" href={playHref}>{t.buildDone}</a>
      {/if}
    </nav>
  {/if}

  <div class="main">
    {#if guided && info && gStep !== 'ready'}
      {@const card = cards[gStep]}
      <GuideCard
        eyebrow={fill(t.guideStepOf, { n: String(gIndex + 1), total: String(gSteps.length) })}
        title={card.title}
        body={card.body}
        tipHead={card.tipHead}
        tip={card.tip}
        action={gStep === 'abilities' && firstClass ? suggestButton : undefined}
      />
    {/if}
    {#if !info && open.status === 'elsewhere'}
      <!-- Open in another tab: the line above offers to take it over. -->
    {:else if !info}
      <p class="loading">{t.opening}</p>
    {:else if place === 'scripts'}
      <BooksStep
        {session}
        {open}
        {books}
        onbooks={(answer) => guide.update(open.meta.id, { books: answer })}
        {disabled}
        {t}
      />
    {:else if place === 'ready'}
      <ReadyStep
        {fields}
        line={readyLine}
        open={stillOpenSteps}
        again={session.characters.length <= 1 || guide.store.next}
        onstart={(again) => endGuide(again)}
        {t}
      />
    {:else if place === 'class'}
      <ClassStep
        {info}
        {fields}
        {disabled}
        {change}
        onlevelup={() => (levelUpOpen = true)}
        confirmRemove={(name, first) => session.confirmRemoveClass(name, first)}
        guided={!!guided}
        {t}
      />
    {:else if place === 'species'}
      <SpeciesStep {info} {disabled} {change} guided={!!guided} {t} />
    {:else if place === 'background'}
      <BackgroundStep {info} {disabled} {change} guided={!!guided} {t} />
    {:else if place === 'abilities'}
      <AbilitiesStep
        {info}
        {disabled}
        {change}
        setScores={(changes) => session.setScores(changes)}
        {t}
        guided={!!guided}
      />
    {:else if place === 'skills'}
      <SkillsStep {info} {fields} {disabled} {change} {t} />
    {:else if place === 'feats'}
      <FeatsStep {info} {fields} {disabled} {change} guided={!!guided} {t} />
    {:else if place === 'gear'}
      {#if guided}
        <StartingKit
          kits={info.kits}
          taken={takenFor(guided.kits, info.kits.classKits?.name ?? null, info.kits.backgroundKit?.name ?? null)}
          disabled={disabled || open.status === 'working'}
          onclass={(option, kit) =>
            void takeKit({ classOption: option, className: info?.kits.classKits?.name ?? '' }, kit.answer)}
          onbackground={(choice, kit) =>
            void takeKit(
              { background: choice, backgroundName: info?.kits.backgroundKit?.name ?? '' },
              kit?.answer ?? null,
            )}
          {t}
        />
      {/if}
      <GearStep {info} {fields} {disabled} {change} onsetup={(row, set) => void session.setAttackSetup(row, set)} {t} />
    {:else if place === 'choices'}
      <ChoicesStep {info} wanted={choice} {disabled} {pick} guided={!!guided} {t} />
    {:else if place === 'spells'}
      <SpellsStep
        load={() => session.spellsInfo()}
        apply={(picks, sheet) => session.setSpells(picks, sheet)}
        loadOwn={async () => parseOwnSpells(ownSpellsFile((await session.scriptFiles())?.files ?? [])?.text ?? '')}
        writeOwn={async (spells) =>
          session.setScripts(ownSpellsChanges(ownSpellsFile((await session.scriptFiles())?.files ?? []), spells), true)}
        {fields}
        characterId={open.meta.id}
        updated={open.meta.updated}
        {disabled}
        guided={!!guided}
        {t}
      />
    {:else}
      <ModifiersStep {fields} {disabled} {change} {t} />
    {/if}
    {#if info && showLists}
      <ListsLine
        sources={info.sources}
        {scripts}
        disabled={disabled || open.status === 'working'}
        onscripts={() => (scriptsOpen = true)}
        onsources={() => void session.runMenu(['Functions', 'Source Material'])}
        {t}
      />
    {/if}
    {#if guided && info && gStep !== 'ready'}
      <GuideWay
        filled={filledLine}
        state={stateLines[gStep]}
        done={isDone(gStep)}
        next={gNext ? fill(t.buildNext, { step: guideTitles[gNext] }) : ''}
        onback={gPrev ? () => gPrev && void goGuide(gPrev) : null}
        onnext={() => gNext && void goGuide(gNext)}
        {t}
      />
    {:else if phone && !guided}
      <!-- The way on, at the end of the step: not sticky, so it never sits on top of the Spells step's own bar. -->
      <div class="way">
        {#if next}
          <a class="quiet-link" href={playHref}>{t.buildToPlay}</a>
          <button type="button" class="next" onclick={() => next && go(next)}>
            {fill(t.buildNext, { step: stepTitles[next] })} ›
          </button>
        {:else}
          <a class="done" href={playHref}>{t.buildDone}</a>
        {/if}
      </div>
    {/if}
  </div>
</div>

{#snippet suggestButton()}
  <button type="button" class="suggest" disabled={disabled || open.status === 'working'} onclick={() => void suggest()}>
    {suggestLabel}
  </button>
{/snippet}

{#if stepsOpen}
  <Modal title={t.buildSteps} onescape={() => (stepsOpen = false)} closeLabel={t.close}>
    <!-- No second "Steps" navigation: the window is titled so, and the picker is the page's one. -->
    <div class="sheet-steps">
      {@render steps()}
      {#if guided}<a class="leave" href={playHref} onclick={() => endGuide()}>{t.guideLeave}</a>{/if}
    </div>
  </Modal>
{/if}

{#if levelUpOpen && info}
  <LevelUp {info} {fields} {change} onclose={() => (levelUpOpen = false)} {t} />
{/if}

{#if scriptsOpen}
  <AddOnsWindow {session} {open} onclose={() => (scriptsOpen = false)} {t} />
{/if}

{#if menuOpen}
  <SheetMenu {session} {open} onclose={() => (menuOpen = false)} {toggleLanguage} {t} />
{/if}

<style>
  .notes {
    max-width: var(--page-max);
    margin-inline: auto;
    padding: 0 1rem;
  }

  .build {
    max-width: var(--page-max);
    margin-inline: auto;
    display: grid;
    grid-template-columns: 280px minmax(0, 1fr);
    gap: 0.75rem;
    align-items: start;
    padding: 0.75rem 1rem 2rem;
  }

  .rail {
    position: sticky;
    top: calc(0.75rem + var(--turn-top));
  }

  ol {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* The trail: a line through the stations, from the first one's middle to the last one's. */
  .stations li {
    position: relative;
  }

  .stations li::before {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: calc(1rem - 1px);
    width: 2px;
    background: color-mix(in srgb, var(--accent) 45%, var(--line));
    pointer-events: none;
  }

  .stations li:first-child::before {
    top: 50%;
  }

  .stations li:last-child::before {
    bottom: 50%;
  }

  /* The character so far: what was chosen is large, the step's name stands small above it. */
  .step {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    width: 100%;
    min-height: 56px;
    padding: 0.375rem 0.75rem 0.375rem 0.5625rem;
    border: 0;
    border-radius: 0.5rem;
    background: none;
    text-align: left;
  }

  .step.on,
  .step.on:hover {
    background: var(--accent-soft);
  }

  /* Full is done, an empty ring still waits: red for picks to make. In front of the line, so the ring stays empty. */
  .dot {
    position: relative;
    z-index: 1;
    flex: none;
    width: 0.875rem;
    height: 0.875rem;
    border: 2px solid var(--accent);
    border-radius: 50%;
    background: var(--ground, var(--paper));
  }

  .dot.full {
    background: var(--accent);
  }

  .dot.open {
    border-color: var(--danger);
  }

  .dot.empty {
    border-color: var(--ink-muted);
  }

  /* Where you are: a second ring around the station. */
  .step.on .dot {
    box-shadow:
      0 0 0 3px var(--accent-soft),
      0 0 0 5px var(--accent);
  }

  .t {
    display: grid;
    flex: 1;
    min-width: 0;
    line-height: 1.25;
  }

  .t small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  /* Two lines tell what a step holds; a fighter's five weapons would push the last steps off the screen. */
  .t b {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    font-size: 1.0625rem;
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .step.on .t > * {
    color: var(--accent);
  }

  .t b.open,
  .step.on .t b.open {
    color: var(--danger);
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  /* "Done" is the screen's main way out: a link that looks like the primary button. */
  /* Outlined, not filled: each step has its own main button ("Choose a class"), and only one may be filled. */
  .done {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: var(--tap);
    margin-top: 0.75rem;
    border: 1px solid var(--accent);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--accent);
    font-weight: 600;
    text-decoration: none;
  }

  .done:hover {
    background: var(--accent-soft);
  }

  /* In the guide: leaving it is a way out, not the screen's main action (Next is). */
  .leave {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: var(--tap);
    margin-top: 0.5rem;
    color: var(--ink-muted);
    font-weight: 600;
    text-decoration: none;
  }

  .leave:hover {
    color: var(--accent);
  }

  /* The suggestion next to the tip: a second choice, outlined; the step's own buttons stay the filled ones. */
  .suggest {
    border-color: var(--accent);
    background: var(--surface);
    color: var(--accent);
    font-weight: 700;
  }

  .main {
    display: grid;
    gap: 0.75rem;
    min-width: 0;
  }

  .loading {
    color: var(--ink-muted);
  }

  @media (max-width: 1099px) {
    .build {
      grid-template-columns: 220px minmax(0, 1fr);
    }
  }

  /* Phones: one column; the steps live in the picker above and its sheet. */
  .build.phone {
    grid-template-columns: minmax(0, 1fr);
    padding: 0.75rem 0.75rem 2rem;
  }

  /* Like the play view's ☰ on a phone: the bar's one button, quiet. */
  .menu-icon {
    width: var(--tap);
    padding: 0;
    border-color: transparent;
    background: none;
    color: var(--accent);
    font-size: 1.375rem;
  }

  /*
   * The step picker: it floats over the step while it scrolls by, so it gets its own
   * surface. The top bar above it scrolls away, as in the play view.
   */
  .picker {
    position: sticky;
    top: 0;
    z-index: 5;
    display: grid;
    grid-template-columns: var(--tap) minmax(0, 1fr) var(--tap);
    align-items: center;
    gap: 0.25rem;
    padding: 0.375rem max(0.25rem, env(safe-area-inset-right)) 0 max(0.25rem, env(safe-area-inset-left));
    border-bottom: 1px solid var(--line);
    background: var(--surface);
  }

  .arrow {
    padding: 0;
    border-color: transparent;
    background: none;
    color: var(--accent);
    font-size: 1.75rem;
    line-height: 1;
  }

  .arrow:disabled {
    color: var(--line);
  }

  /*
   * What you came for: the step's name, on a line of its own so German's long names ("Fertigkeiten & Sprachen")
   * fit at 360 px; under it "5 of 10" and what still waits, in the badges' red. ▾ says the list opens.
   */
  .current {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
    min-height: 48px;
    padding: 0.25rem 0.75rem;
    border-radius: 0.75rem;
    background: var(--paper);
    text-align: left;
  }

  .lines {
    display: grid;
    flex: 1;
    min-width: 0;
    line-height: 1.2;
  }

  /* One line from 360 px; at 320 German "Fertigkeiten & Sprachen" takes two rather than being cut. */
  .lines b {
    font-size: 1rem;
    font-weight: 800;
    overflow-wrap: anywhere;
  }

  .lines small {
    color: var(--ink-muted);
    font-size: 0.8125rem;
    font-variant-numeric: tabular-nums;
  }

  .lines .open {
    color: var(--danger);
    font-weight: 700;
  }

  .caret {
    flex: none;
    color: var(--ink-muted);
  }

  /* Ten short segments under the picker: the lit one is the step you are on, red ones still wait for picks. */
  .progress {
    display: flex;
    grid-column: 1 / -1;
    gap: 0.25rem;
    margin: 0.375rem 0.5rem 0.375rem;
  }

  .progress li {
    flex: 1;
    height: 0.25rem;
    border-radius: 0.125rem;
    background: var(--line);
  }

  .progress li.open {
    background: var(--danger);
  }

  .progress li.on {
    height: 0.375rem;
    margin-top: -0.0625rem;
    background: var(--accent);
  }

  /* The empty stations are as light as the window they stand in. */
  .sheet-steps {
    --ground: var(--surface);
  }

  /* The way on: back to playing on the left, the next step on the right, both a full thumb wide. */
  .way {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 0.25rem;
  }

  .way > * {
    flex: 1 1 8rem;
    min-width: auto;
  }

  .way .done {
    margin-top: 0;
  }

  .quiet-link {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: var(--tap);
    padding: 0 0.75rem;
    color: var(--accent);
    font-weight: 600;
    text-align: center;
    text-decoration: none;
  }

  /* Outlined like the laptop's Done: the step's own main button (Choose, Update spell sheet) stays the filled one. */
  .next {
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 700;
  }
</style>
