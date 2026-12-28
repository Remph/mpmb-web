<!--
  The middle column's first tab: what a turn needs. Attacks (a tap on a to-hit number or a damage rolls it; the roll
  card's Mark opens the advantage pop-up for every attack roll, the PDF's "Att Adv"/"Att Dis"), ammunition, spell
  slots, limited features, actions.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { slide } from 'svelte/transition';
  import { arrowOf, edgeOf, edgeWord, isAttackRoll, isDouble, weaponMarkOf } from '../../play/edge.ts';
  import type { DoubleMarks, Edge, WeaponMark, WeaponMarks } from '../../play/edge.ts';
  import { gearHref } from '../../build/choose-link.ts';
  import { localMeasures } from '../../decimals.ts';
  import { counted, fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import { motionMs } from '../../motion.ts';
  import type { Step, StepsFrom } from '../../session.svelte.ts';
  import type { AttackSetup as AttackSetupValues } from '../../play/attack-setup.ts';
  import { featureRule, readActionList, ruleFor, ruleIndex } from '../../play/actions.ts';
  import type { ActionItem, ActionRule } from '../../play/actions.ts';
  import { isHidden } from '../../play/action-edit.ts';
  import type { ActionKind, HiddenAction } from '../../play/action-edit.ts';
  import {
    attacksPerAction,
    readAttacks,
    readLimitedFeatures,
    readRollMarks,
    readSpellSlotUse,
    textRuns,
  } from '../../play/read.ts';
  import type { Attack, LimitedFeature } from '../../play/read.ts';
  import { recoveryText } from '../../play/labels.ts';
  import { slotClicks, usedText } from '../../play/rules.ts';
  import type { FieldViews } from '../../worker/views.ts';
  import { ruleTiles } from '../../homebrew/parts.ts';
  import type { RuleInPlay } from '../../homebrew/parts.ts';
  import type { RuleTile } from '../../homebrew/rule-parts.ts';
  import { homebrew } from '../../homebrew/switches.svelte.ts';
  import AmmoPanel from './AmmoPanel.svelte';
  import Dots from './Dots.svelte';
  import EdgePopUp from './EdgePopUp.svelte';
  import { bonusOf, modeOf } from '../../dice/dice.ts';
  import { damageText, dice } from '../../play/dice.svelte.ts';
  import type { DamageAsk } from '../../play/dice.svelte.ts';
  import { readDamage } from '../../play/attack-damage.ts';
  import type { DamagePart } from '../../play/attack-damage.ts';
  import type { Effect } from '../../play/effects.ts';
  import AttackSetup from './AttackSetup.svelte';
  import ActionsEditor from './ActionsEditor.svelte';
  import AttacksEditor from './AttacksEditor.svelte';
  import NumberPad from './NumberPad.svelte';
  import Stepper from './Stepper.svelte';

  interface Props {
    fields: FieldViews;
    /** For the "Change weapons" link to the Build screen's "Armour & weapons" step. */
    characterId: string;
    disabled: boolean;
    change: (steps: Step[] | StepsFrom) => Promise<void>;
    /** The house rules that are on: some have a tile among the actions. */
    rules?: readonly RuleInPlay[];
    /** The character's effects: some add to the damage. */
    effects?: readonly Effect[];
    /** An attack row's proficiency or ability (the chip's window); the session remembers it. */
    onsetup: (row: number, set: Partial<AttackSetupValues>) => void;
    /** Moves an attack row to another row (the Edit mode's arrows); resolves once the sheet shows it. */
    onmove: (from: number, to: number) => Promise<void>;
    /** Rolls marked double (house rule, src/play/edge.ts) and how to change that. */
    doubles?: DoubleMarks;
    ondouble?: (boxes: string, edge: Edge, double: boolean) => void;
    /** Attack marks for one weapon only (app only) and how to change one. */
    weaponMarks?: WeaponMarks;
    onweaponmark?: (weapon: string, mark: WeaponMark | null) => void;
    /** Action rows MPMB filled that the player hid from the Actions card, and how to change that (app only). */
    hiddenActions?: HiddenAction[];
    onhideaction?: (kind: ActionKind, text: string, hide: boolean) => void;
    /** Picks an item of the menu that a button of MPMB's shows (an action row's "Clear item"). */
    pick?: (field: string, answer: string) => Promise<void>;
    t: Texts;
  }

  let {
    fields,
    characterId,
    disabled,
    change,
    rules: houseRules = [],
    effects = [],
    onsetup,
    onmove,
    doubles = {},
    ondouble,
    weaponMarks = {},
    onweaponmark,
    hiddenActions = [],
    onhideaction,
    pick,
    t,
  }: Props = $props();

  /** The Attacks card's Edit mode (AttacksEditor): order, names, to hit and damage by hand. */
  let editing = $state(false);
  let editButton: HTMLButtonElement | undefined = $state();
  async function stopEditing() {
    editing = false;
    await tick();
    editButton?.focus();
  }

  /** The Actions card's Edit mode (ActionsEditor): remove or rename typed rows, hide MPMB's, add your own. */
  let editingActions = $state(false);
  let actionsEditButton: HTMLButtonElement | undefined = $state();
  async function stopEditingActions() {
    editingActions = false;
    await tick();
    actionsEditButton?.focus();
  }

  const attacks = $derived(readAttacks(fields));
  const perAction = $derived(attacksPerAction(fields));
  const slots = $derived(readSpellSlotUse(fields));
  const features = $derived(readLimitedFeatures(fields));
  const actions = $derived(readActionList(fields));
  const rules = $derived(ruleIndex(fields));
  const attackMark = $derived(readRollMarks(fields).attacks);
  const attackEdge = $derived(edgeOf(attackMark));
  /** MPMB's pair of boxes for every attack roll. */
  const ATTACK_BOXES = 'Att';
  const attackDouble = $derived(isDouble(doubles, ATTACK_BOXES, attackEdge));
  /** What a weapon rolls with: its own mark if it has one (it wins), else the one for all attacks. */
  function markOf(attack: Attack): { edge: Edge; double: boolean } {
    const own = weaponMarkOf(weaponMarks, attack.name);
    if (!own) return { edge: attackEdge, double: attackDouble };
    return { edge: own.edge, double: own.double === true };
  }

  /** The to-hit button that opened the advantage pop-up: focus goes back there when it closes. */
  let markFrom: HTMLButtonElement | null = $state(null);
  /** The weapon whose roll opened the pop-up: it can be marked on its own. */
  let markWeapon = $state('');
  let marking = $state(false);
  function openMark(button: HTMLButtonElement, weapon: string) {
    markFrom = button;
    markWeapon = weapon;
    marking = true;
  }
  /** An attack's damage as the dice card rolls it: one part, two for a cantrip that hurts a second creature too. */
  const damageOf = (attack: Attack): DamagePart[] => readDamage(attack, { fields, row: attack.row, effects });
  /** "2d6+7" as MPMB wrote it, or with the extra damage that counts: "4d6+7". */
  const rolledText = (part: DamagePart, ask: DamageAsk): string => (ask.extras ? damageText(ask, false) : part.text);

  /** A tap on the to-hit rolls it with the attack mark; damage comes next from the card. */
  function rollAttack(attack: Attack, button: HTMLButtonElement) {
    const bonus = bonusOf(attack.toHit);
    if (bonus === null) return openMark(button, attack.name);
    const { edge, double } = markOf(attack);
    const [damage, second] = damageOf(attack).map(({ ask }) => ask ?? undefined);
    dice.d20(
      {
        title: fill(t.attackRollsOf, { name: attack.name }),
        bonus,
        mode: modeOf(edge, double),
        mark: () => openMark(button, attack.name),
        damage,
        second,
      },
      { from: button },
    );
  }

  async function closeMark() {
    marking = false;
    await tick();
    markFrom?.focus();
    markFrom = null;
  }

  // A tap on a limited feature's name opens its text under the row; the rows
  // stay rows with their dots, not tiles. One open at a time.
  const featureRules = $derived(new Map(features.map((f) => [f.row, featureRule(rules, f)])));
  const anyFeatureRule = $derived([...featureRules.values()].some(Boolean));
  let featureOpen: number | null = $state(null);
  /** "6d8 · Long rest" for a feature counted in dice, else just when it comes back. */
  const usesLine = (feature: LimitedFeature): string =>
    [feature.die ? feature.maxText : '', recoveryText(feature.recovery, t)].filter(Boolean).join(' · ');

  const setUsed = (feature: LimitedFeature, used: number) =>
    change([{ edit: `Limited Feature Used ${feature.row}`, text: usedText(used) }]);

  /** The pool whose number pad is open: Lay on Hands heals 5 or 10 points at a time, too many taps on −. */
  let padFor: LimitedFeature | null = $state(null);
  function usePool(amount: number) {
    const feature = padFor;
    padFor = null;
    if (feature?.max != null) setUsed(feature, Math.min(feature.max, feature.used + amount));
  }

  function setSlots(boxes: string[], used: number) {
    change(slotClicks(fields, boxes, used).map((click) => ({ click })));
  }

  // The Actions card: chips by kind, the basic actions folded away, and a tap
  // on an action opens its rule text under its row. One rule open at a time.
  interface ActionGroup {
    kind: 'action' | 'bonus' | 'reaction';
    label: string;
    /**
     * key: which tile's rule is open; a house rule's tile has its own, so its coming or going doesn't open another's.
     * tile: only on a house rule's.
     */
    items: { item: ActionItem; rule: ActionRule | null; key: string; tile?: RuleTile }[];
    basic: string[];
  }
  /** The house rules' tiles, first in their row: the ult is the one action the player waits a whole fight for. */
  const houseTiles = $derived(
    ruleTiles(houseRules, t).map((tile) => ({
      item: { name: tile.name, note: tile.note, from: [] },
      rule: tile.lines.length ? { title: tile.name, source: t.homebrewSource, lines: tile.lines } : null,
      key: tile.key,
      tile,
    })),
  );
  const groups = $derived(
    (
      [
        ['action', t.action, actions.action, actions.basic.filter((b) => b !== 'Opportunity Attack')],
        ['bonus', t.bonusAction, actions.bonusAction, []],
        ['reaction', t.reaction, actions.reaction, actions.basic.filter((b) => b === 'Opportunity Attack')],
      ] as const
    )
      .map(([kind, label, items, basic]): ActionGroup => ({
        kind,
        label,
        items: [
          ...houseTiles.filter(({ tile }) => tile.kind === kind),
          ...items
            .map((item, i) => ({ item, rule: ruleFor(rules, item), key: String(i) }))
            // Only a row MPMB filled can be hidden: a typed row of the same name stays, as the Edit mode lists it with Remove.
            .filter(({ item }) => !(item.from.length && isHidden(hiddenActions, kind, item))),
        ],
        basic: [...basic],
      }))
      .filter((group) => group.items.length || group.basic.length),
  );
  const anyRule = $derived(groups.some((g) => g.items.some((i) => i.rule)));
  let ruleOpen: string | null = $state(null);
  /** How long a rule's text takes to open or close under its name. */
  const SLIDE_MS = 240;
  let basicOpen = $state(false);
  const ruleKey = (group: ActionGroup, i: number): string => `${group.kind}-${group.items[i]?.key ?? i}`;
  const POOL_STEP = 1;
</script>

<section class="panel" aria-labelledby="attacks-title">
  <div class="head">
    <h2 id="attacks-title">{t.attacks}</h2>
    {#if Number(perAction) > 1}<span class="muted">{fill(t.attacksPerAction, { count: perAction })}</span>{/if}
    {#if editing}
      <span class="editing">{t.attackEditLabel}</span>
    {:else}
      <span class="actions">
        {#if attacks.length}
          <button
            type="button"
            class="change"
            bind:this={editButton}
            aria-label={t.attackEditLabel}
            {disabled}
            onclick={() => (editing = true)}
          >
            ✎ {t.attackEdit}
          </button>
        {/if}
        <a class="button change" href={gearHref(characterId)}>{t.combatChangeWeapons}</a>
      </span>
    {/if}
  </div>
  {#if editing}
    <AttacksEditor {attacks} {fields} {disabled} {change} {onmove} {onsetup} ondone={() => void stopEditing()} {t} />
  {:else}
    {#each attacks as attack (attack.row)}
      <div class="attack">
        <span class="title">
          <span class="name">{attack.name}</span>
          <AttackSetup row={attack.row} name={attack.name} {fields} {disabled} onset={onsetup} {change} {t} />
        </span>
        <span class="hit">
          {#if isAttackRoll(attack.toHit)}
            {const mark = $derived(markOf(attack))}
            <button
              type="button"
              class="boxed badge"
              aria-label={`${fill(t.attackRollsOf, { name: attack.name })} ${attack.toHit}${mark.edge ? `, ${edgeWord(t, mark.edge, mark.double)}` : ''}`}
              onclick={(ev) => rollAttack(attack, ev.currentTarget)}
            >
              {attack.toHit}
              {#if mark.edge}<small class="edge {mark.edge}" aria-hidden="true">
                  {arrowOf(mark.edge, mark.double)}
                  {edgeWord(t, mark.edge, mark.double)}
                </small>{/if}
            </button>
          {:else if attack.toHit}
            <!-- A saving throw DC ("DC 14"): no attack roll, so no advantage mark and no pop-up. -->
            <span class="badge">{attack.toHit}</span>
          {/if}
          {const parts = $derived(damageOf(attack))}
          {#each parts as part, i (i)}
            {const ask = $derived(part.ask)}
            {#if ask}
              {const text = $derived(rolledText(part, ask))}
              <button
                type="button"
                class={['boxed badge damage', { half: parts.length > 1 }]}
                aria-label={`${fill(t.diceDamageTitle, { name: attack.name })} ${text} ${attack.damageType}`}
                onclick={(ev) => dice.damage(ask, { from: ev.currentTarget })}
              >
                {text} <small>{attack.damageType}</small>
              </button>
            {:else}
              <span class={['badge damage', { half: parts.length > 1 }]}>
                {part.text} <small>{attack.damageType}</small>
              </span>
            {/if}
          {/each}
        </span>
        <span class="muted">
          {[localMeasures(attack.range, t.locale), attack.description].filter(Boolean).join(', ')}
        </span>
      </div>
    {:else}
      <p class="muted">{t.noAttacks}</p>
    {/each}
  {/if}
</section>

{#if marking}
  <EdgePopUp
    title={t.attackRolls}
    roll=""
    state={attackMark}
    boxes={ATTACK_BOXES}
    double={attackDouble}
    ondouble={ondouble && ((edge, double) => ondouble(ATTACK_BOXES, edge, double))}
    note={t.attackRollsNote}
    weapon={markWeapon}
    weaponMark={weaponMarkOf(weaponMarks, markWeapon)}
    onweaponmark={onweaponmark && ((mark) => onweaponmark(markWeapon, mark))}
    {disabled}
    {change}
    onclose={() => void closeMark()}
    {t}
  />
{/if}

<!-- Hidden for tables that don't count ammunition (homebrew switch); MPMB's counters stay as they are. -->
{#if !homebrew.switches.noAmmo}
  <AmmoPanel {fields} {disabled} {change} {t} />
{/if}

{#if slots.length}
  <section class="panel" aria-labelledby="slots-title">
    <h2 id="slots-title">{t.spellSlots}</h2>
    {#each slots as level (level.level)}
      <div class="uses">
        <span class="name">
          {fill(t.slotLevel, { count: level.level })}
          <small>{fill(t.slotsLeft, { left: level.total - level.used, total: level.total })}</small>
        </span>
        <Dots
          total={Math.min(level.total, level.boxes.length)}
          used={level.used}
          name={`${t.spellSlots} ${fill(t.slotLevel, { count: level.level })}`}
          {disabled}
          onchange={(used) => setSlots(level.boxes, used)}
          {t}
        />
      </div>
    {/each}
  </section>
{/if}

{#if features.length}
  <section class="panel" aria-labelledby="features-title">
    <div class="head">
      <h2 id="features-title">{t.limitedFeatures}</h2>
      <span class="muted">{anyFeatureRule ? t.featuresTapToRead : t.tapToUse}</span>
    </div>
    {#each features as feature (feature.row)}
      {const rule = $derived(featureRules.get(feature.row))}
      <div class="uses">
        {#if rule}
          <button
            type="button"
            class="boxed name read"
            aria-expanded={featureOpen === feature.row}
            aria-controls={`feature-rule-${feature.row}`}
            aria-label={fill(t.actionRuleOf, { name: feature.name })}
            onclick={() => (featureOpen = featureOpen === feature.row ? null : feature.row)}
          >
            {feature.name}{' '}<small>{usesLine(feature)}</small>
          </button>
        {:else}
          <span class="name">{feature.name}{' '}<small>{usesLine(feature)}</small></span>
        {/if}
        {#if feature.max === null}
          <span class="muted">{feature.maxText}</span>
        {:else if feature.pool}
          <Stepper
            text={fill(t.poolLeft, { left: feature.max - feature.used, total: feature.max })}
            name={feature.name}
            canLess={feature.used < feature.max}
            canMore={feature.used > 0}
            {disabled}
            onless={() => setUsed(feature, feature.used + POOL_STEP)}
            onmore={() => setUsed(feature, feature.used - POOL_STEP)}
            onpick={() => (padFor = feature)}
            pickLabel={fill(t.poolUseTitle, { name: feature.name })}
            {t}
          />
        {:else}
          <Dots
            total={feature.max}
            used={feature.used}
            name={feature.name}
            {disabled}
            onchange={(used) => setUsed(feature, used)}
            {t}
          />
        {/if}
      </div>
      {#if rule && featureOpen === feature.row}
        {@render ruleText(rule, `feature-rule-${feature.row}`, true)}
      {/if}
    {/each}
  </section>
{/if}

{#if padFor?.max != null}
  <NumberPad
    title={fill(t.poolUseTitle, { name: padFor.name })}
    hint={fill(t.poolUseHint, { left: padFor.max - padFor.used, total: padFor.max })}
    applyLabel={t.poolUse}
    onapply={usePool}
    onclose={() => (padFor = null)}
    {t}
  />
{/if}

{#if groups.length}
  <section class="panel" aria-labelledby="actions-title">
    <div class="head">
      <h2 id="actions-title">{t.actions}</h2>
      {#if editingActions}
        <span class="editing">{t.actionEditLabel}</span>
      {:else}
        {#if anyRule}<span class="muted">{t.actionsTapToRead}</span>{/if}
        {#if onhideaction && pick}
          <span class="actions">
            <button
              type="button"
              class="change"
              bind:this={actionsEditButton}
              aria-label={t.actionEditLabel}
              {disabled}
              onclick={() => (editingActions = true)}
            >
              ✎ {t.actionEdit}
            </button>
          </span>
        {/if}
      {/if}
    </div>
    {#if editingActions && onhideaction && pick}
      <ActionsEditor
        {fields}
        hidden={hiddenActions}
        {disabled}
        {change}
        {pick}
        onhide={onhideaction}
        ondone={() => void stopEditingActions()}
        {t}
      />
    {:else}
      {#each groups as group (group.kind)}
        {const shown = $derived(group.items.findIndex((_, i) => ruleOpen === ruleKey(group, i)))}
        {const rule = $derived(shown >= 0 ? group.items[shown]?.rule : null)}
        <div class="group {group.kind}">
          <span class="kind">{group.label}</span>
          <div class="chips">
            {#each group.items as { item, rule: itemRule, tile }, i (i)}
              {#if itemRule}
                <button
                  type="button"
                  class={['boxed chip', { 'house-rule': tile, ready: tile?.ready }]}
                  aria-expanded={ruleOpen === ruleKey(group, i)}
                  aria-controls={`rule-${group.kind}`}
                  aria-label={fill(t.actionRuleOf, {
                    // A note that the rule's own card reads out is left out here; the name is what it is.
                    name: item.note && !tile?.noteOnCard ? `${item.name} (${item.note})` : item.name,
                  })}
                  onclick={() => (ruleOpen = ruleOpen === ruleKey(group, i) ? null : ruleKey(group, i))}
                >
                  {item.name}{#if item.note}<small>{item.note}</small>{/if}
                </button>
              {:else}
                <span class={['chip', { 'house-rule': tile, ready: tile?.ready }]}>
                  {item.name}{#if item.note}<small>{item.note}</small>{/if}
                </span>
              {/if}
            {/each}
            {#if group.kind === 'action' && group.basic.length}
              {#if basicOpen}
                {#each group.basic as name (name)}<span class="chip basic">{name}</span>{/each}
              {/if}
              <button
                type="button"
                class="boxed chip more"
                aria-expanded={basicOpen}
                onclick={() => (basicOpen = !basicOpen)}
              >
                {basicOpen
                  ? t.basicActionsHide
                  : counted(t.basicActionsShowOne, t.basicActionsShow, group.basic.length)}
              </button>
            {:else}
              {#each group.basic as name (name)}<span class="chip basic">{name}</span>{/each}
            {/if}
          </div>
          <!--
            Anew for each rule: from one tile to the next, one text closes while the other opens. A list of none or one,
            not a {#key} inside an {#if}: the text would then only slide from tile to tile, and jump open and shut.
          -->
          {#each rule ? [rule] : [] as open (ruleOpen)}{@render ruleText(open, `rule-${group.kind}`)}{/each}
        </div>
      {/each}
    {/if}
  </section>
{/if}

<!-- A rule's text, opened under its name. -->
{#snippet ruleText(rule: ActionRule, id: string, ofFeature = false)}
  <div class="room" {id} transition:slide={{ duration: motionMs(SLIDE_MS) }}>
    <div class={['rule', { 'feature-rule': ofFeature }]}>
      <b>
        {rule.title}{#if rule.source}{' '}<small>· {rule.source}</small>{/if}
      </b>
      {#each rule.lines as line, i (i)}{@render ruleLine(line)}{/each}
    </div>
  </div>
{/snippet}

<!-- A line of rule text with MPMB's bold and italic, as the Features tab shows it. -->
{#snippet ruleLine(line: string)}
  <p>
    {#each textRuns(line) as run, k (k)}{#if run.bold && run.italic}<b><i>{run.text}</i></b>{:else if run.bold}<b>
          {run.text}
        </b>{:else if run.italic}<i>{run.text}</i>{:else}{run.text}{/if}{/each}
  </p>
{/snippet}

<style>
  .panel {
    margin-bottom: 0.625rem;
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }

  /* A quiet way to the Build step: the tab's main actions are the uses below. */
  .change {
    margin-left: auto;
  }

  /* Edit and Change weapons, side by side at the head's end. */
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-left: auto;
  }

  /* Where you are, not a button: plain ink. */
  .editing {
    margin-left: auto;
    color: var(--ink-muted);
    font-weight: 600;
  }

  h2 {
    margin: 0 0 0.5rem;
    font-size: 1rem;
    font-weight: 800;
  }

  .muted,
  small {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 400;
  }

  p {
    margin: 0;
  }

  .attack {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 0.125rem 0.75rem;
    padding: 0.5rem 0;
    border-top: 1px solid var(--line);
  }

  .attack:first-of-type {
    padding-top: 0;
    border-top: 0;
  }

  .title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.5rem;
    min-width: 0;
  }

  .attack .name {
    font-size: 1.0625rem;
    font-weight: 800;
  }

  .hit {
    grid-row: span 2;
    align-self: center;
    display: flex;
    gap: 0.375rem;
  }

  .badge {
    display: inline-grid;
    place-items: center;
    min-width: 3.5rem;
    min-height: var(--tap);
    padding: 0 0.5rem;
    border-radius: 0.5rem;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 1.125rem;
    font-weight: 800;
    line-height: 1.1;
    text-align: center;
  }

  /* The to-hit number and the damage are buttons (they roll) that keep the badge's look. */
  button.badge {
    border: 0;
    font: inherit;
    font-size: 1.125rem;
    font-weight: 800;
    line-height: 1.1;
    color: var(--accent);
  }

  button.badge:not(:disabled):hover,
  button.badge:focus-visible {
    background: var(--accent-soft);
    filter: brightness(0.95);
  }

  /* Under the number, like the damage type under the damage. */
  .badge .edge {
    color: var(--ok);
    font-weight: 700;
  }

  .badge .edge.dis {
    color: var(--hp);
  }

  /* "▼▼ doppelter Nachteil" on one line widened the to-hit column on a phone until the name column was
     narrower than the attack's setup chip, which then lay over the button (at 360 px, in German). */
  .badge small.edge {
    max-width: 5.5rem;
  }

  .badge.damage {
    min-width: 6rem;
    background: var(--paper);
    color: var(--ink);
  }

  /* Two damage rolls beside each other leave a phone's name column its room. */
  .badge.half {
    min-width: 3.5rem;
  }

  .badge small {
    display: block;
    font-size: 0.6875rem;
    font-weight: 500;
  }

  .uses {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.125rem 0;
    border-top: 1px solid var(--line);
  }

  .uses:first-of-type {
    border-top: 0;
  }

  .uses .name {
    min-width: 0;
    font-weight: 700;
    line-height: 1.2;
  }

  .uses small {
    display: block;
    font-size: 0.8125rem;
  }

  /*
   * Phones: the dots never squeeze. The name keeps at least 8 rem beside them; when
   * that doesn't fit (six slot dots on a 360 px phone), the dots take the next line, right-aligned, in one row. The
   * same for a pool's stepper (Lay on Hands): every row has one control after its name, and it always sits right.
   */
  @media (max-width: 699px) {
    .uses {
      flex-wrap: wrap;
      column-gap: 0.25rem;
    }

    .uses .name {
      flex: 1 1 8rem;
    }

    .uses > :global(:not(.name)) {
      flex: none;
      max-width: 100%;
      margin-left: auto;
    }
  }

  /* A name that opens its text: still a plain row, only a ▸ says it opens (no tile). */
  button.name.read {
    min-height: var(--tap);
    padding: 0.25rem 0;
    border: 0;
    background: none;
    color: var(--ink);
    font: inherit;
    font-weight: 700;
    text-align: left;
  }

  button.name.read::before {
    content: '▸ ';
    color: var(--ink-muted);
  }

  button.name.read[aria-expanded='true']::before {
    content: '▾ ';
  }

  /*
   * Motion: one arrow that turns down as the text opens, instead of two characters swapped. The rows below slide
   * down and uncover the text (ruleText above).
   */
  @media (prefers-reduced-motion: no-preference) {
    /* The same "▸ " as without motion, so the names stay where they were; it turns about the arrow's middle. */
    button.name.read::before,
    button.name.read[aria-expanded='true']::before {
      content: '▸ ';
      display: inline-block;
      white-space: pre;
      transform-origin: 0.25em 55%;
      transition: transform 240ms ease-out;
    }

    button.name.read[aria-expanded='true']::before {
      transform: rotate(90deg);
    }
  }

  button.name.read small {
    padding-left: 0.875rem;
    color: var(--ink-muted);
    font-weight: 400;
  }

  button.name.read:not(:disabled):hover {
    background: none;
    color: var(--accent);
  }

  .feature-rule {
    margin-bottom: 0.375rem;
  }

  /*
   * Actions: one row per kind, the kind's name above, its actions as even tiles tinted in the kind's colour.
   * Action purple, bonus action amber, reaction teal: the stat cards'
   * own colours (app.css), so every theme has them and every name and note keeps 4.5:1 on its tint.
   */
  .group {
    --k: var(--stat-prof);
    --ks: var(--stat-prof-soft);
    display: grid;
    grid-template-columns: 6.5rem minmax(0, 1fr);
    /* No gap between the rows: it would come and go with a rule's text in one step, beside the text's slide. */
    gap: 0 0.5rem;
    align-items: start;
    padding: 0.375rem 0;
    border-top: 1px solid var(--line);
  }

  .group.bonus {
    --k: var(--stat-init);
    --ks: var(--stat-init-soft);
  }

  .group.reaction {
    --k: var(--stat-pp);
    --ks: var(--stat-pp-soft);
  }

  .head + .group {
    padding-top: 0;
    border-top: 0;
  }

  /* Beside the tiles, level with the first row; above them in a narrow column (below). */
  .kind {
    padding-top: 0.8125rem;
    color: var(--k);
    font-size: 0.8125rem;
    font-weight: 700;
  }

  .chips {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr));
    gap: 0.25rem;
  }

  /* Compact: one 44 px line, the note right after the name, wrapping only when long. */
  .chip {
    display: flex;
    flex-wrap: wrap;
    align-content: center;
    align-items: baseline;
    gap: 0 0.25rem;
    min-height: var(--tap);
    padding: 0.375rem 0.625rem;
    border: 1px solid transparent;
    border-radius: 0.5rem;
    background: var(--ks);
    color: var(--ink);
    font: inherit;
    font-size: 0.9375rem;
    font-weight: 700;
    line-height: 1.2;
    text-align: left;
  }

  .chip small {
    color: var(--k);
    font-size: 0.75rem;
    font-weight: 500;
  }

  button.chip:not(:disabled):hover {
    background: var(--ks);
    border-color: var(--k);
  }

  /* The open one: filled in the kind's colour, its rule right under the row. */
  button.chip:not(.more)[aria-expanded='true'],
  button.chip:not(.more)[aria-expanded='true']:not(:disabled):hover {
    background: var(--k);
    color: var(--surface);
  }

  button.chip:not(.more)[aria-expanded='true'] small {
    color: var(--surface);
  }

  /*
   * A house rule's tile: a ring in the kind's colour sets it apart from the sheet's actions, and a count (the ult's
   * charges) rides along as the note. Ready, the ring turns the app's accent and the note a pill, as on the ult card, so
   * it shows from across the table. A shadow, not a wider border: the tile keeps its size.
   */
  .chip.house-rule {
    border-color: var(--k);
  }

  .chip.house-rule.ready:not([aria-expanded='true']) {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }

  .chip.house-rule.ready:not([aria-expanded='true']) small {
    padding: 0 0.375rem;
    border-radius: 0.375rem;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 700;
  }

  /* What every creature can do: quieter than the character's own. */
  .chip.basic {
    border-color: var(--line);
    background: none;
    color: var(--ink-muted);
    font-weight: 500;
  }

  .chip.more,
  .chip.more:not(:disabled):hover {
    border-color: transparent;
    background: none;
    color: var(--accent);
  }

  /* The rule with the space around it: the slide only knows the space inside, the rest would come in one step. */
  .room {
    display: flow-root;
    grid-column: 1 / -1;
  }

  .group > .room > .rule {
    margin-top: 0.25rem;
  }

  .rule {
    padding: 0.625rem 0.75rem;
    border-radius: 0.5rem;
    background: var(--paper);
    font-size: 0.9375rem;
    line-height: 1.4;
  }

  .rule p {
    margin: 0.25rem 0 0;
  }

  @container (max-width: 520px) {
    .group {
      grid-template-columns: minmax(0, 1fr);
    }

    .kind {
      padding: 0 0 0.25rem;
    }
  }
</style>
