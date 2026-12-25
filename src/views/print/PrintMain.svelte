<!--
  The first page: everything a turn needs. The name with the portrait (or the class emblem), the numbers in the colours
  of the play view, then two columns: checks on the left, the fight on the right.
-->
<script lang="ts">
  import { hasProficiencies, moreProficiencies, readProficiencies } from '../../build/proficiencies.ts';
  import { localMeasures } from '../../decimals.ts';
  import { ruleTexts } from '../../homebrew/house-rule.ts';
  import { ultCharges } from '../../homebrew/ult-charges/rule.ts';
  import type { UltCharges } from '../../homebrew/ult-charges/ult.ts';
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import { recoveryText } from '../../play/labels.ts';
  import type { Face } from '../../play/pictures.ts';
  import { marks, poolLeft } from '../../play/print.ts';
  import {
    attacksPerAction,
    isOn,
    linesOf,
    readAbilities,
    readActions,
    readAttacks,
    readDefenses,
    readHitPoints,
    readLimitedFeatures,
    readNumbers,
    readSkills,
    readSpellSlotUse,
    readTool,
    valueOf,
    MAX_DOTS,
  } from '../../play/read.ts';
  import { readSaveDcs } from '../../play/save-dcs.ts';
  import OUTLINES from '../../start/emblems.json' with { type: 'json' };
  import { emblemOf } from '../../start/emblems.ts';
  import type { FieldViews } from '../../worker/views.ts';
  import { put } from './pictures.ts';
  import type { PrintPictures } from './pictures.ts';
  import PrintText from './PrintText.svelte';

  interface Props {
    fields: FieldViews;
    pictures: PrintPictures;
    /** Where the face is in the portrait, when the player picked the spot. */
    face: Face | undefined;
    blank: boolean;
    /** The ult charges (a house rule, app-only), or null while their homebrew switch is off. */
    ult: UltCharges | null;
    /** The character's name. */
    name: string;
    t: Texts;
  }

  let { fields, pictures, face, blank, ult, name, t }: Props = $props();

  const classes = $derived(valueOf(fields, 'Class and Levels'));
  const level = $derived(valueOf(fields, 'Character Level'));
  const xp = $derived(valueOf(fields, 'Total Experience'));
  const origin = $derived(
    [
      valueOf(fields, 'Race'),
      valueOf(fields, 'Background'),
      valueOf(fields, 'Alignment'),
      xp && fill(t.printXp, { count: xp }),
    ].filter(Boolean),
  );
  const hp = $derived(readHitPoints(fields));
  const numbers = $derived(readNumbers(fields));
  const saveDcs = $derived(readSaveDcs(fields, (ability) => t[`short${ability}`]));
  const abilities = $derived(readAbilities(fields));
  const skills = $derived(readSkills(fields));
  const tool = $derived(readTool(fields));
  const attacks = $derived(readAttacks(fields));
  const perAction = $derived(attacksPerAction(fields));
  const actions = $derived(readActions(fields));
  const limited = $derived(readLimitedFeatures(fields));
  const slots = $derived(readSpellSlotUse(fields));
  const defenses = $derived(readDefenses(fields));
  const profs = $derived(readProficiencies(fields));
  const inspiration = $derived(isOn(fields, 'Inspiration'));
  /** Every way to move on its own line: MPMB writes a flying speed below the walking one. */
  const speeds = $derived(
    linesOf(localMeasures(numbers.speed, t.locale))
      .map((line) => line.trim())
      .filter(Boolean),
  );

  const profRows = $derived(
    [
      { label: t.profArmour, items: [...profs.armour.map((k) => t[`prof_${k}`]), profs.otherArmour] },
      { label: t.profWeapons, items: [...profs.weapons.map((k) => t[`prof_${k}`]), profs.otherWeapons] },
      { label: t.profTools, items: profs.tools },
      { label: t.profLanguages, items: profs.languages },
      { label: t.profMore, items: moreProficiencies(profs) },
    ]
      .map((row) => ({ ...row, items: row.items.filter(Boolean) }))
      .filter((row) => row.items.length),
  );
  // Each kind in a colour that means the same elsewhere on the page: senses like Passive Perception, resistances like
  // the hit points they save, immunities like the armour class.
  const defenseRows = $derived(
    [
      { kind: 'sense', label: t.senses, items: defenses.senses.map((sense) => localMeasures(sense, t.locale)) },
      { kind: 'resist', label: t.resistances, items: defenses.resistances },
      ...defenses.labelled.map((card) =>
        card.title === 'Immunities'
          ? { kind: 'immune', label: t.immunities, items: card.items }
          : { kind: 'edge', label: t.advantageAgainst, items: card.items },
      ),
    ].filter((row) => row.items.length),
  );
  const turn = $derived(
    [
      { kind: 'bonus', label: t.bonusAction, items: actions.bonusAction },
      { kind: 'reaction', label: t.reaction, items: actions.reaction },
      { kind: 'action', label: t.action, items: actions.action },
    ].filter((row) => row.items.length),
  );

  const circles = (total: number, used: number): boolean[] => marks(total, used, blank);
  const shortNumber = (n: number | null): string => (n === null ? '' : String(n));
  const edge = (of: { advantage: boolean; disadvantage: boolean }): string =>
    `${of.advantage ? ' ▲' : ''}${of.disadvantage ? ' ▼' : ''}`;
  const deathSaveCircles = [0, 1, 2];
  /** A name of more letters than this doesn't fit on two lines beside the portrait. */
  const LONG_NAME = 28;
  /** More letters than this are too wide for one number in the row ("9 m; 24 m" fits). */
  const LONG_SPEED = 10;
  /** More levels of slots than this take two columns: one would send the last block of a high caster to a second sheet. */
  const MANY_SLOTS = 5;
  /** The portrait's frame, width by height. */
  const FRAME = 62 / 41;
</script>

<section class="part main">
  <header>
    <div class="who">
      <h1 class={{ long: name.length > LONG_NAME }}>{name}</h1>
      <p>
        {level ? fill(t.printLevelLine, { classes, level }) : classes}<br />{origin.join(', ')}
      </p>
    </div>
    {#if pictures.face}<div class="picture face" {@attach put(pictures.face, FRAME, face)}></div>
    {:else}<svg class="emblem" viewBox="0 0 512 512"><path d={OUTLINES[emblemOf(classes)]} /></svg>{/if}
  </header>

  <dl class="strip numbers">
    <div class="ac">
      <dt>{t.acLabel}</dt>
      <dd>{numbers.armorClass}</dd>
    </div>
    <div class="init">
      <dt>{t.initiative}</dt>
      <dd>{numbers.initiative}</dd>
    </div>
    <div class="speed">
      <dt>{t.speed}</dt>
      <dd class={{ long: speeds.join().length > LONG_SPEED }}>{speeds.join('\n')}</dd>
    </div>
    <div class="prof">
      <dt>{t.proficiency}</dt>
      <dd>{numbers.proficiency}</dd>
    </div>
    {#each saveDcs as dc (dc.value)}<div class="dc">
        <dt>
          {saveDcs.length > 1 && dc.names.length ? fill(t.classSaveDc, { name: dc.names.join('/') }) : t.spellSaveDc}
        </dt>
        <dd>{dc.value}</dd>
      </div>{/each}
    <div class="perception">
      <dt>{t.passivePerception}</dt>
      <dd>{numbers.passivePerception}</dd>
    </div>
    <div class="tick">
      <dt>{t.heroicInspiration}</dt>
      <dd><span class={['box', { on: !blank && inspiration }]}></span></dd>
    </div>
  </dl>

  <div>
    <div class="checks">
      <div class="abilities">
        {#each abilities as ability (ability.key)}
          <div>
            <span>{t[`ability${ability.key}`]}</span>
            <b>{ability.modifier}</b>
            <span>
              {fill(t.printSave, { score: ability.score })}
              <strong>{ability.save}</strong>{edge(ability)}
              {#if ability.saveProficient}<i class="dot on"></i>{/if}
            </span>
          </div>
        {/each}
      </div>

      <h2>{t.skills}</h2>
      <ul class="skills">
        {#each skills as skill (skill.key)}
          <li class={{ proficient: skill.proficient || skill.expertise }}>
            <i class={['dot', { on: skill.proficient, double: skill.expertise }]}></i>
            <span class="skill">{t[`skill${skill.key}`]} <small>{t[`short${skill.ability}`]}</small></span>
            <i class="lead"></i>
            <b>{skill.bonus}{edge(skill)}</b>
          </li>
        {/each}
        {#if tool}<li><span class="skill">{tool.name}</span><i class="lead"></i><b>{tool.bonus}</b></li>{/if}
      </ul>

      {#if defenseRows.length || defenses.other.length}
        <h2>{t.sensesDefenses}</h2>
        <dl class="rows defenses">
          {#each defenseRows as row (row.label)}
            <div>
              <dt class={row.kind}>{row.label}</dt>
              <dd>{row.items.join(', ')}</dd>
            </div>
          {/each}
        </dl>
        {#each defenses.other as entry, i (i)}<p><PrintText text={entry} /></p>{/each}
      {/if}

      {#if hasProficiencies(profs)}
        <h2>{t.proficiencies}</h2>
        <dl class="rows">
          {#each profRows as row (row.label)}
            <div>
              <dt>{row.label}</dt>
              <dd>{row.items.join(', ')}</dd>
            </div>
          {/each}
        </dl>
      {/if}
    </div>

    <div class="fight">
      <div class="hp">
        <div class="max"><b>{shortNumber(hp.max)}</b>{t.hpTitle}</div>
        <div class="write">{t.hpCurrent}<b>{blank ? '' : shortNumber(hp.current ?? hp.max)}</b></div>
        <div class="write temp">{t.printTempHp}<b>{blank ? '' : shortNumber(hp.temp)}</b></div>
        <div class="more">
          <span>
            {t.hitDice}
            {#each hp.hitDice as dice (dice.row)}
              <span class="dice">
                {dice.die}
                {#each circles(dice.total, dice.used) as on, i (i)}<span class={['circle', { on }]}></span>{/each}
              </span>
            {/each}
          </span>
          <span>
            {t.deathSaves}
            <span class="dice">
              ✓ {#each deathSaveCircles as i (i)}<span class="circle"></span>{/each}
            </span>
            <span class="dice">
              ✗ {#each deathSaveCircles as i (i)}<span class="circle"></span>{/each}
            </span>
          </span>
        </div>
      </div>

      <h2>
        {t.attacks}
        {#if Number(perAction) > 1}<small>{fill(t.attacksPerAction, { count: perAction })}</small>{/if}
      </h2>
      <div class="attacks">
        {#each attacks as attack (attack.row)}
          <div>
            <b>{attack.name}</b>
            <span class="to-hit">{attack.toHit}</span>
            <span>
              <strong>{attack.damage}</strong>
              {attack.damageType}
              <small>{[localMeasures(attack.range, t.locale), attack.description].filter(Boolean).join('; ')}</small>
            </span>
          </div>
        {:else}
          <!-- No attacks yet: room to write one down. -->
          <div class="lines"><span></span></div>
        {/each}
      </div>

      <h2>{t.printOnTurn}</h2>
      <dl class="rows turn">
        {#each turn as row (row.kind)}
          <div>
            <dt class={row.kind}>{row.label}</dt>
            <dd>{row.items.join(', ').replaceAll(' / ', ', ')}</dd>
          </div>
        {/each}
      </dl>

      {#if limited.length || ult}
        <h2>{t.limitedFeatures}</h2>
        <ul class="uses limited">
          {#if ult}
            <!-- The ult as a count to write down, like a pool: its charges fill over a fight, too many for circles. -->
            <li>
              <span>
                <b>{ult.name || ruleTexts(ultCharges, t).ultTitle}</b>
                {#if ult.name}<small>{ruleTexts(ultCharges, t).ultTitle}</small>{/if}
              </span>
              <i class="lead"></i>
              <span class="pool"><span class="write-on">{blank ? '' : ult.charges}</span> / {ult.max}</span>
            </li>
          {/if}
          {#each limited as feature (feature.row)}
            <li>
              <span><b>{feature.name}</b> <small>{recoveryText(feature.recovery, t)}</small></span>
              <i class="lead"></i>
              {#if feature.pool || feature.max === null || feature.max > MAX_DOTS}
                <span class="pool">
                  <span class="write-on">{poolLeft(feature.max, feature.used, blank)}</span> / {feature.maxText}
                </span>
              {:else}
                <span class="pool">
                  {#each circles(feature.max, feature.used) as on, i (i)}<span class={['circle', { on }]}></span>{/each}
                </span>
              {/if}
            </li>
          {/each}
        </ul>
      {/if}

      <div class={['two', { many: slots.length > MANY_SLOTS }]}>
        {#if slots.length}
          <div>
            <h2>{t.spellSlots}</h2>
            <ul class="uses">
              {#each slots as slot (slot.level)}
                <li>
                  <span>{fill(t.slotLevel, { count: slot.level })}</span>
                  <i class="lead"></i>
                  <span class="pool">
                    {#each circles(slot.total, slot.used) as on, i (i)}<span class={['circle', { on }]}></span>{/each}
                  </span>
                </li>
              {/each}
            </ul>
          </div>
        {/if}
        <div>
          <h2>{t.conditions}</h2>
          <div class="lines"><span></span><span></span></div>
        </div>
      </div>
    </div>
  </div>
</section>

<style>
  header {
    display: flex;
    gap: 4mm;
    justify-content: space-between;
    min-height: 41mm;
  }

  .who {
    display: flex;
    flex: 1;
    flex-direction: column;
    justify-content: flex-end;
    padding-bottom: 3mm;
  }

  h1 {
    font-size: 33pt;
    line-height: 1.02;
    overflow-wrap: anywhere;
  }

  h1.long {
    font-size: 22pt;
  }

  .who p {
    margin-top: 1.2mm;
    font-size: 10.5pt;
  }

  .face {
    flex: none;
    width: 62mm;
    height: 41mm;
  }

  /* The class emblem of the start page, as an outline: filled it would take more ink than the rest of the page. */
  .emblem {
    flex: none;
    height: 39mm;
    margin-right: 6mm;
    fill: none;
    stroke: var(--p-accent);
    stroke-width: 3;
  }

  .numbers {
    margin: 2.5mm 0 3.5mm;
  }

  .ac {
    --k: var(--p-ac);
  }

  .init {
    --k: var(--p-init);
  }

  .speed {
    --k: var(--p-speed);
  }

  /* A character who also flies, climbs and swims: small lines, or the numbers after it leave the paper. */
  .speed .long {
    font-size: 10pt;
    white-space: pre-line;
  }

  .prof {
    --k: var(--p-prof);
  }

  .dc {
    --k: var(--p-dc);
  }

  .perception {
    --k: var(--p-pp);
  }

  .tick .box {
    width: 5mm;
    height: 5mm;
    vertical-align: baseline;
  }

  /* A float, not a grid: a character with more than fits on the page goes on on the next one. Browsers move a grid's
     row there in one piece and leave the first page empty below the numbers. */
  .checks {
    float: left;
    width: 62mm;
  }

  .fight {
    margin-left: 68mm;
  }

  .main::after {
    content: '';
    display: block;
    clear: both;
  }

  h2 {
    margin-top: 3mm;
  }

  .abilities {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 2mm 1mm;
  }

  .abilities span {
    display: block;
    font-size: 7.5pt;
  }

  .abilities b {
    display: block;
    color: var(--p-accent);
    font-size: 21pt;
    font-weight: 800;
    line-height: 1.05;
  }

  .dot {
    display: inline-block;
    flex: none;
    width: 2.1mm;
    height: 2.1mm;
    border: 0.6pt solid var(--p-line);
    border-radius: 50%;
  }

  .dot.on {
    border-color: var(--p-accent);
    background: var(--p-accent);
  }

  .dot.double {
    box-shadow:
      0 0 0 0.5mm var(--p-paper),
      0 0 0 0.8mm var(--p-accent);
  }

  .skills li,
  .uses li {
    display: flex;
    gap: 1mm;
    align-items: center;
    padding: 0.2mm 0;
  }

  .uses li {
    padding: 0.5mm 0;
  }

  .skills .dot {
    margin-right: 1.4mm;
  }

  .skills b {
    font-size: 9.5pt;
    font-weight: 800;
  }

  .proficient {
    font-weight: 700;
  }

  .proficient small {
    font-weight: 400;
  }

  .rows div {
    display: grid;
    grid-template-columns: 20mm 1fr;
    gap: 2mm;
    padding: 0.25mm 0;
  }

  .rows dt {
    font-weight: 700;
  }

  .defenses dt,
  .turn dt {
    font-family: var(--p-letters);
    font-size: 9pt;
    font-weight: 800;
    font-variation-settings: 'CASL' 1;
    line-height: 1.25;
  }

  .turn div {
    grid-template-columns: 22mm 1fr;
    padding: 0.6mm 0;
  }

  .turn dt {
    font-size: 9.5pt;
  }

  .sense {
    color: var(--p-pp);
  }

  .resist {
    color: var(--p-hp);
  }

  .immune {
    color: var(--p-ac);
  }

  .edge {
    color: var(--p-prof);
  }

  .hp {
    display: grid;
    grid-template-columns: auto 1fr 1fr;
    gap: 1mm 4mm;
    padding: 2.5mm 3.5mm;
    border: 1.1pt solid var(--p-hp);
    border-radius: 3mm;
    color: var(--p-hp);
    font-size: 7.5pt;
    font-weight: 700;
  }

  .max b {
    display: block;
    font-size: 30pt;
    font-weight: 800;
    line-height: 0.95;
  }

  .write {
    display: flex;
    gap: 2mm;
    height: 13.5mm;
    padding: 1mm 2mm;
    border: 0.75pt solid currentcolor;
    border-radius: 2mm;
  }

  .write b {
    align-self: center;
    font-size: 17pt;
    font-weight: 800;
    line-height: 1;
  }

  .temp {
    color: var(--p-temp);
  }

  .more {
    display: flex;
    grid-column: 1 / -1;
    flex-wrap: wrap;
    gap: 0.5mm 3mm;
    justify-content: space-between;
    color: var(--p-ink);
    font-size: 8pt;
    font-weight: 400;
  }

  .dice {
    margin-right: 1.5mm;
    white-space: nowrap;
  }

  .dice:last-child {
    margin-right: 0;
  }

  .attacks > div:not(.lines) {
    display: grid;
    grid-template-columns: 32mm 17mm 1fr;
    gap: 2mm;
    padding: 0.8mm 0;
    break-inside: avoid;
  }

  .attacks b {
    font-size: 10pt;
  }

  /* What a player looks for: it never breaks ("DC 16"). */
  .to-hit {
    color: var(--p-accent);
    font-size: 13pt;
    font-weight: 800;
    line-height: 1;
    white-space: nowrap;
  }

  .attacks small {
    display: block;
  }

  .pool {
    white-space: nowrap;
  }

  .write-on {
    display: inline-block;
    min-width: 12mm;
    border-bottom: 0.75pt solid var(--p-ink);
    text-align: center;
  }

  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 5mm;
  }

  .many {
    grid-template-columns: 2fr 1fr;
  }

  .many ul {
    columns: 2;
    column-gap: 5mm;
  }

  .many li {
    break-inside: avoid;
  }

  .lines span {
    display: block;
    height: 6.5mm;
    border-bottom: 0.6pt solid var(--p-line);
  }
</style>
