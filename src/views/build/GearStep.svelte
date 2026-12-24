<!--
  Build step "Armour & weapons": the armour, the shield and the sheet's attack rows. Every choice goes into MPMB's own
  fields ("AC Armor Description", "AC Shield Bonus Description", "Attack.N.Weapon Selection"), and MPMB's scripts work
  out AC, to hit and damage as they do in Acrobat. The lists are MPMB's own drop-downs (gear.ts in the engine).
-->
<script lang="ts">
  import {
    ARMOUR_FIELD,
    PLAIN_SHIELD_AC,
    SHIELD,
    SHIELD_AC_FIELD,
    armourNamed,
    damageText,
    readShield,
    shieldBonus,
    shieldEdits,
    shieldNamed,
    takesMagic,
    trainedWith,
    weaponField,
    weaponNamed,
    weaponRows,
    weightText,
    withMagic,
  } from '../../build/gear.ts';
  import type { GearOption } from '../../build/gear.ts';
  import { readProficiencies } from '../../build/proficiencies.ts';
  import type { BuilderInfo } from '../../engine/builder.ts';
  import type { ArmourEntry, ArmourGroup, WeaponEntry, WeaponGroup } from '../../engine/gear.ts';
  import { localMeasures } from '../../decimals.ts';
  import { fill } from '../../i18n.ts';
  import type { Texts } from '../../i18n.ts';
  import { shown, valueOf } from '../../play/read.ts';
  import type { Step } from '../../session.svelte.ts';
  import type { FieldViews } from '../../worker/views.ts';
  import type { AttackSetup as AttackSetupValues } from '../../play/attack-setup.ts';
  import AttackSetup from '../play/AttackSetup.svelte';
  import GearPick from './GearPick.svelte';

  interface Props {
    info: BuilderInfo;
    fields: FieldViews;
    disabled: boolean;
    change: (steps: Step[]) => void;
    /** An attack row's proficiency or ability (the chip's window); the session remembers it. */
    onsetup: (row: number, set: Partial<AttackSetupValues>) => void;
    t: Texts;
  }

  let { info, fields, disabled, change, onsetup, t }: Props = $props();

  /** The open list: armour, the shield, or the attack row a weapon goes into. */
  let picking = $state<{ kind: 'armour' | 'shield' } | { kind: 'weapon'; row: number } | null>(null);

  const gear = $derived(info.gear);
  const prof = $derived(readProficiencies(fields));
  const armour = $derived(valueOf(fields, ARMOUR_FIELD));
  const armourEntry = $derived(armour ? armourNamed(gear, armour) : null);
  const shield = $derived(readShield(fields));
  const rows = $derived(weaponRows(fields));
  /** The filled rows and the first empty one: one way to add a weapon is enough. */
  const shownRows = $derived.by(() => {
    const free = rows.find((row) => !attackOf(row).name);
    return rows.filter((row) => row === free || attackOf(row).name);
  });

  const ARMOUR_GROUPS: ArmourGroup[] = ['own', 'none', 'light', 'medium', 'heavy', 'other'];
  const WEAPON_GROUPS: WeaponGroup[] = [
    'own',
    'simple-melee',
    'martial-melee',
    'simple-ranged',
    'martial-ranged',
    'natural',
    'spell',
    'gear',
    'other',
  ];

  const trainedText = (keys: string[]): string =>
    keys.length ? fill(t.gearTrainedIn, { list: keys.map((k) => t[`prof_${k}` as keyof Texts]).join(', ') }) : '';

  function armourLine(entry: ArmourEntry): string {
    const ac = entry.ac === null ? '' : fill(t.gearAc, { ac: entry.ac });
    const dex = { all: ` ${t.gearDexAll}`, max2: ` ${t.gearDexMax2}`, none: '' }[entry.dex];
    return [
      ac && `${ac}${dex}`,
      entry.strength ? fill(t.gearStrength, { n: entry.strength }) : '',
      weightText(entry.weight, gear.massUnit, t.locale),
      entry.stealth ? t.gearStealth : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }

  const weaponLine = (entry: WeaponEntry): string =>
    [damageText(entry.damage), localMeasures(entry.range, t.locale), entry.properties, entry.mastery]
      .filter(Boolean)
      .join(' · ');

  function groupsOf<E extends ArmourEntry | WeaponEntry>(
    entries: E[],
    order: E['group'][],
    line: (entry: E) => string,
  ): { title: string; options: GearOption[] }[] {
    return order
      .map((group) => ({
        title: t[`gearGroup_${group}` as keyof Texts],
        options: entries
          .filter((e) => e.group === group)
          .map((e) => ({
            name: e.name,
            line: line(e),
            untrained: trainedWith(e, prof) === false,
            magic: takesMagic(e),
          })),
      }))
      .filter((g) => g.options.length);
  }

  /** What a filled attack row shows: MPMB's to hit and damage, its range and notes, the mastery. */
  function attackOf(row: number) {
    const name = valueOf(fields, weaponField(row));
    const entry = name ? weaponNamed(gear, name) : null;
    const notes = [
      localMeasures(valueOf(fields, `Attack.${row}.Range`), t.locale),
      valueOf(fields, `Attack.${row}.Description`),
    ]
      .filter(Boolean)
      .join(', ');
    return {
      name,
      line: [entry?.type, notes, entry?.mastery].filter(Boolean).join(' · '),
      toHit: shown(fields, `Attack.${row}.To Hit`).trim(),
      damage: shown(fields, `Attack.${row}.Damage`).trim(),
      damageType: valueOf(fields, `Attack.${row}.Damage Type`).trim(),
    };
  }

  /** The shield that is on, as the list names it: an item's own name on the field is the shield that item brings. */
  const shieldListed = $derived(
    gear.shields.find((s) => [s.name, s.item].some((name) => name.toLowerCase() === shield.toLowerCase()))?.name ??
      shield,
  );

  /**
   * The shields to choose from: those the character's magic items bring, then a plain one with any magic bonus.
   * MPMB puts an item's shield on by itself, but only one that gives at least the AC of the shield already on.
   */
  const shieldGroups = $derived.by((): { title: string; options: GearOption[] }[] => {
    const untrained = !prof.armour.includes('shields');
    const own = gear.shields
      // Two of the same item bring the same shield twice.
      .filter((entry, i) => gear.shields.findIndex((other) => other.name === entry.name) === i)
      .map((entry) => ({
        name: entry.name,
        line: [
          fill(t.gearShieldAc, { ac: shieldBonus(entry) }),
          // The item's name when it says more than the shield's.
          entry.item.toLowerCase().includes(entry.name.toLowerCase()) ? '' : entry.item,
        ]
          .filter(Boolean)
          .join(' · '),
        untrained,
        magic: false,
      }));
    const plain = { name: SHIELD, line: fill(t.gearShieldPlain, { ac: PLAIN_SHIELD_AC }), untrained, magic: true };
    return [
      { title: t.gearGroup_own, options: own },
      { title: t.gearGroup_shield, options: [plain] },
    ].filter((g) => g.options.length);
  });

  /** The ✕ goes away with what it takes off, so the focus moves to the box beside it first. */
  function takeOff(event: MouseEvent & { currentTarget: HTMLElement }, steps: Step[]) {
    const box = event.currentTarget.previousElementSibling;
    if (box instanceof HTMLElement) box.focus();
    change(steps);
  }

  function take(name: string, bonus: number) {
    const open = picking;
    picking = null;
    if (open?.kind === 'armour') change([{ edit: ARMOUR_FIELD, text: name }]);
    else if (open?.kind === 'shield') {
      const text = withMagic(name, bonus);
      change(shieldEdits(text, shieldNamed(gear, text)));
    } else if (open?.kind === 'weapon') change([{ edit: weaponField(open.row), text: withMagic(name, bonus) }]);
  }
</script>

<section class="card" aria-labelledby="armour-title">
  <header class="head">
    <div>
      <h2 id="armour-title">{t.gearArmourTitle}</h2>
      <p class="line">{trainedText(prof.armour)}</p>
    </div>
    <span class="ac" aria-label={fill(t.gearArmourLine, { ac: shown(fields, 'AC') })}>
      <small>{t.gearAcShort}</small>{shown(fields, 'AC')}
    </span>
  </header>

  <div class="field">
    <span class="label">{t.gearArmour}</span>
    <div class="inline">
      <button type="button" class="boxed pick" {disabled} onclick={() => (picking = { kind: 'armour' })}>
        <b>{armour || t.gearNoArmour}</b>
        <small>{armourEntry ? armourLine(armourEntry) : armour ? '' : t.gearChooseArmour}</small>
      </button>
      {#if armour}
        <button
          type="button"
          class="quiet icon"
          aria-label={t.gearRemoveArmour}
          title={t.gearRemoveArmour}
          {disabled}
          onclick={(event) => takeOff(event, [{ edit: ARMOUR_FIELD, text: '' }])}
        >
          ✕
        </button>
      {/if}
    </div>
  </div>

  <div class="field">
    <span class="label">{t.gearShield}</span>
    <div class="inline">
      <button type="button" class="boxed pick" {disabled} onclick={() => (picking = { kind: 'shield' })}>
        <b>{shield || t.gearNoShield}</b>
        <small>{shield ? fill(t.gearShieldAc, { ac: valueOf(fields, SHIELD_AC_FIELD) }) : t.gearChooseShield}</small>
      </button>
      {#if shield}
        <button
          type="button"
          class="quiet icon"
          aria-label={t.gearRemoveShield}
          title={t.gearRemoveShield}
          {disabled}
          onclick={(event) => takeOff(event, shieldEdits('', null))}
        >
          ✕
        </button>
      {/if}
    </div>
  </div>
  <p class="note">{t.gearMagicNote}</p>
</section>

<section class="card" aria-labelledby="weapons-title">
  <header class="head">
    <div>
      <h2 id="weapons-title">{t.gearWeaponsTitle}</h2>
      <p class="line">{t.gearWeaponsLine}</p>
    </div>
  </header>
  <ol class="weapons">
    {#each shownRows as row (row)}
      {const attack = $derived(attackOf(row))}
      <li class={['weapon', { empty: !attack.name }]}>
        <span class="n" aria-hidden="true">{row}</span>
        {#if attack.name}
          <span class="name">
            <b>{attack.name}</b><small>{attack.line}</small><span class="setup">
              <AttackSetup {row} name={attack.name} {fields} {disabled} onset={onsetup} {change} {t} />
            </span>
          </span>
          <span class="nums">
            {#if attack.toHit}<span class="hit" title={t.gearToHit}>{attack.toHit}</span>{/if}
            {#if attack.damage}<span class="dmg" title={t.gearDamage}>
                {attack.damage}<small>{attack.damageType}</small>
              </span>{/if}
          </span>
          <span class="acts">
            <button
              type="button"
              aria-label={fill(t.gearChangeWeapon, { name: attack.name })}
              {disabled}
              onclick={() => (picking = { kind: 'weapon', row })}
            >
              {t.gearChange}
            </button>
            <button
              type="button"
              class="quiet icon"
              aria-label={fill(t.gearRemoveWeapon, { name: attack.name })}
              title={fill(t.gearRemoveWeapon, { name: attack.name })}
              {disabled}
              onclick={() => change([{ edit: weaponField(row), text: '' }])}
            >
              ✕
            </button>
          </span>
        {:else}
          <button type="button" class="add plus flush" {disabled} onclick={() => (picking = { kind: 'weapon', row })}>
            + {t.gearAddWeapon}
          </button>
        {/if}
      </li>
    {/each}
  </ol>
</section>

{#if picking?.kind === 'armour'}
  <GearPick
    title={t.gearChooseArmour}
    line={[t.gearListLine, trainedText(prof.armour)].filter(Boolean).join(' ')}
    groups={groupsOf(gear.armour, ARMOUR_GROUPS, armourLine)}
    current={armour}
    magic={false}
    placeholder={t.gearTypeArmour}
    ontake={take}
    onclose={() => (picking = null)}
    {t}
  />
{:else if picking?.kind === 'shield'}
  <GearPick
    title={t.gearChooseShield}
    line={trainedText(prof.armour)}
    groups={shieldGroups}
    current={shieldListed}
    magic={true}
    placeholder={t.gearTypeShield}
    ontake={take}
    onclose={() => (picking = null)}
    {t}
  />
{:else if picking?.kind === 'weapon'}
  <GearPick
    title={fill(t.gearWeaponFor, { n: picking.row })}
    line={[t.gearListLine, trainedText(prof.weapons)].filter(Boolean).join(' ')}
    groups={groupsOf(gear.weapons, WEAPON_GROUPS, weaponLine)}
    current={valueOf(fields, weaponField(picking.row))}
    magic={true}
    placeholder={t.gearTypeWeapon}
    ontake={take}
    onclose={() => (picking = null)}
    {t}
  />
{/if}

<style>
  .card {
    min-width: 0;
    padding: 1rem 1.25rem;
    border: 1px solid var(--line);
    border-radius: 0.75rem;
    background: var(--surface);
  }

  .head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    margin-bottom: 0.5rem;
  }

  h2 {
    margin: 0;
    font-size: 1.5rem;
    font-weight: 800;
  }

  .line {
    margin: 0.125rem 0 0;
    color: var(--ink-muted);
  }

  .ac {
    display: grid;
    flex: none;
    place-items: center;
    min-width: 4rem;
    padding: 0.25rem 0.5rem;
    border-radius: 0.75rem 0.75rem 1.5rem 1.5rem;
    /* The colours of the play view's AC tile. */
    background: var(--stat-ac-soft);
    color: var(--stat-ac);
    font-size: 1.5rem;
    font-weight: 800;
    line-height: 1.1;
  }

  .ac small {
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.05em;
  }

  .field {
    display: grid;
    grid-template-columns: 7rem minmax(0, 1fr);
    gap: 0.25rem 0.75rem;
    align-items: center;
    padding: 0.5rem 0;
    border-top: 1px solid var(--line);
  }

  .label {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 700;
  }

  .inline {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 1rem;
  }

  .pick {
    display: grid;
    flex: 1 1 16rem;
    min-width: 0;
    min-height: 56px;
    padding: 0.375rem 0.75rem;
    border-radius: 0.625rem;
    text-align: left;
    line-height: 1.25;
  }

  .pick small {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 400;
  }

  .icon {
    min-width: var(--tap);
    min-height: var(--tap);
    padding: 0;
  }

  .note {
    margin: 0.5rem 0 0;
    padding: 0.5rem 0.75rem;
    border-radius: 0.5rem;
    background: var(--accent-soft);
    font-size: 0.875rem;
  }

  .weapons {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .weapon {
    display: grid;
    grid-template-columns: 1.75rem minmax(0, 1fr) auto auto;
    gap: 0.75rem;
    align-items: center;
    min-height: 56px;
    padding: 0.25rem 0;
    border-top: 1px solid var(--line);
  }

  .weapon.empty {
    grid-template-columns: 1.75rem minmax(0, 1fr);
  }

  .n {
    display: grid;
    place-items: center;
    width: 1.75rem;
    height: 1.75rem;
    border-radius: 50%;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 0.875rem;
    font-weight: 700;
  }

  .name {
    display: grid;
    min-width: 0;
    line-height: 1.25;
  }

  .setup {
    padding: 0.375rem 0 0.25rem;
  }

  .name small {
    color: var(--ink-muted);
    font-size: 0.8125rem;
  }

  .nums {
    display: flex;
    gap: 0.375rem;
    align-items: center;
  }

  .hit,
  .dmg {
    padding: 0.125rem 0.5rem;
    border-radius: 0.5rem;
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 700;
    white-space: nowrap;
  }

  .dmg small {
    margin-left: 0.25rem;
    font-size: 0.75rem;
    font-weight: 600;
  }

  .acts {
    display: flex;
    gap: 0.25rem;
  }

  .add {
    justify-self: start;
    min-height: var(--tap);
  }

  /* The iPad upright: the numbers go under the name. */
  @media (max-width: 899px) {
    .weapon {
      grid-template-columns: 1.75rem minmax(0, 1fr) auto;
    }

    .nums {
      grid-column: 2;
      grid-row: 2;
    }

    .acts {
      grid-column: 3;
      grid-row: 1 / span 2;
    }

    .field {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  /*
   * Phones: the weapon's name and line get the row's whole width instead of one word per
   * line beside Change and ✕, which go under the numbers; the attack setup chip no longer lies over Change. The
   * armour's ✕ stays beside the armour instead of on a line of its own.
   */
  @media (max-width: 499px) {
    .weapon {
      grid-template-columns: 1.75rem minmax(0, 1fr);
      align-items: start;
      padding-block: 0.5rem;
    }

    .weapon .n {
      margin-top: 0.125rem;
    }

    .weapon.empty {
      align-items: center;
      padding-block: 0.25rem;
    }

    .acts {
      grid-column: 2;
      grid-row: 3;
      justify-content: space-between;
    }

    .pick {
      flex-basis: 10rem;
    }
  }
</style>
