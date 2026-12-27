<!--
  Initiative when a fight starts: the players' numbers typed in round the table, Enter jumps to the next; the monsters
  rolled already, one roll per kind unless the switch asks for one each, and changeable. The order beside it sorts
  itself as the numbers come in. Nothing comes from the players' sheets.
-->
<script lang="ts">
  import { fill } from '../../i18n.ts';
  import {
    combatantsFor,
    rollMonsters,
    rollsHp,
    sortOrder,
    startFight,
    withInitiative,
    withStartHp,
    type Combatant,
    type Encounter,
    type Fight,
  } from '../../dm/encounter.ts';
  import type { Monster } from '../../dm/monster.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import Modal from '../../popups/Modal.svelte';
  import Switch from './Switch.svelte';

  interface Props {
    encounter: Encounter;
    /** The characters who are in it. */
    party: string[];
    find: (id: string) => Monster | undefined;
    d: DmTexts;
    onbegin: (fight: Fight) => void;
    onclose: () => void;
  }

  let { encounter, party, find, d, onbegin, onclose }: Props = $props();

  const roll = (list: readonly Combatant[]) => rollMonsters(list, find, dmSettings.current.rollEach);
  // svelte-ignore state_referenced_locally
  let combatants: Combatant[] = $state(
    withStartHp(roll(combatantsFor(encounter, find, party)), find, dmSettings.current.rollHp),
  );
  let fields: HTMLElement | undefined = $state();

  const players = $derived(combatants.filter((c) => c.kind === 'player'));
  /**
   * With the switch on, the monsters' hit points, one after another, and whether they were rolled: a number typed over the
   * dice counts as it is. Null while all have the number of their block.
   */
  const hpOf = (list: readonly Combatant[]) => {
    const [first] = list;
    if (!dmSettings.current.rollHp || first?.kind !== 'monster') return null;
    const monster = find(first.monsterId ?? '');
    return {
      text: `${list.map((c) => c.hp ?? '–').join(', ')} ${d.hpUnit}`,
      rolled: Boolean(monster && rollsHp(monster)),
    };
  };
  /** The monsters' fields: one per kind while they share a roll, one per creature otherwise; one per NPC. */
  const monsterFields = $derived.by(() => {
    const one = (c: Combatant) => ({ keys: [c.key], name: c.name, value: c.initiative, hp: hpOf([c]) });
    // NPCs that fight roll on their own, like a monster rolled alone.
    const npcs = combatants.filter((c) => c.kind === 'npc').map(one);
    const monsters = combatants.filter((c) => c.kind === 'monster');
    if (dmSettings.current.rollEach) return [...npcs, ...monsters.map(one)];
    const kinds = [...new Set(monsters.map((c) => c.monsterId))];
    return [
      ...npcs,
      ...kinds.map((id) => {
        const all = monsters.filter((c) => c.monsterId === id);
        const name = find(id ?? '')?.name ?? all[0]?.name ?? '';
        return {
          keys: all.map((c) => c.key),
          name: all.length > 1 ? `${name} × ${all.length}` : name,
          value: all[0]?.initiative ?? null,
          hp: hpOf(all),
        };
      }),
    ];
  });

  /** The order as it will start; the creatures of a kind that share a roll show as one line. */
  const preview = $derived.by(() => {
    const sorted = sortOrder(combatants);
    const shared = !dmSettings.current.rollEach;
    return sorted.reduce<{ key: string; c: Combatant; count: number }[]>((lines, c) => {
      const last = lines.at(-1);
      const together = last && c.kind === 'monster' && last.c.kind === 'monster' && last.c.monsterId === c.monsterId;
      if (shared && together && last.c.initiative === c.initiative) {
        return [...lines.slice(0, -1), { ...last, count: last.count + 1 }];
      }
      return [...lines, { key: c.key, c, count: 1 }];
    }, []);
  });
  const lineName = (line: { c: Combatant; count: number }) =>
    line.count > 1 ? `${find(line.c.monsterId ?? '')?.name ?? line.c.name} × ${line.count}` : line.c.name;

  function typed(keys: string[], text: string) {
    // The start of "-1": taken as no number, the box would be emptied under the cursor and the minus lost.
    if (text.trim() === '-') return;
    const number = text.trim() === '' ? null : Number.parseInt(text, 10);
    const value = number === null || Number.isNaN(number) ? null : number;
    combatants = keys.reduce((list, key) => withInitiative(list, key, value), combatants);
  }

  /** A minus left alone is no number: the box shows again what counts. */
  function left(event: FocusEvent & { currentTarget: HTMLInputElement }, value: number | null) {
    if (event.currentTarget.value.trim() === '-') event.currentTarget.value = String(value ?? '');
  }

  /** Enter goes to the next field, round the table, instead of sending anything. */
  function onkeydown(event: KeyboardEvent) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const inputs = [...(fields?.querySelectorAll('input') ?? [])];
    const next = inputs[inputs.indexOf(event.currentTarget as HTMLInputElement) + 1];
    next?.focus();
    next?.select();
  }

  function rollEach(each: boolean) {
    dmSettings.set({ rollEach: each });
    combatants = roll(combatants);
  }

  function rollHp(rolled: boolean) {
    dmSettings.set({ rollHp: rolled });
    combatants = withStartHp(combatants, find, rolled);
  }

  function again() {
    combatants = withStartHp(roll(combatants), find, dmSettings.current.rollHp);
  }

  /** Whose number was forgotten, or can't be known yet. */
  const missing = $derived(
    [...players.map((c) => ({ name: c.name, value: c.initiative })), ...monsterFields]
      .filter((field) => field.value === null)
      .map((field) => field.name),
  );
  /** Named once "Begin round 1" was tapped, until every number is there. */
  let asked = $state(false);
  let askedAt = 0;
  const asking = $derived(asked && missing.length > 0);
  const listed = $derived(new Intl.ListFormat(d.locale, { type: 'conjunction' }).format(missing));
  /** The button that begins anyway stands where the one that asks was: a double tap mustn't answer the question. */
  const DOUBLE_TAP_MS = 600;

  function begin() {
    if (missing.length && !asking) {
      asked = true;
      askedAt = performance.now();
      return;
    }
    if (asking && performance.now() - askedAt < DOUBLE_TAP_MS) return;
    onbegin(startFight(`fight:${crypto.randomUUID()}`, encounter, combatants, find));
  }
</script>

<Modal title={d.initiative} onescape={onclose} closeLabel={d.close} wide>
  <div class="columns">
    <div class="fields" bind:this={fields}>
      <h3>{d.typeIn}</h3>
      {#each players as player (player.key)}
        <label class="row">
          <span>{player.name}</span>
          <input
            inputmode="numeric"
            enterkeyhint="next"
            aria-label={fill(d.initiativeOf, { name: player.name })}
            value={player.initiative ?? ''}
            oninput={(event) => typed([player.key], event.currentTarget.value)}
            onblur={(event) => left(event, player.initiative)}
            {onkeydown}
          />
        </label>
      {:else}
        <p class="hint">{d.castNoParty}</p>
      {/each}
      <h3>{combatants.some((c) => c.kind === 'npc') ? d.monstersNpcsRolled : d.monstersRolled}</h3>
      {#each monsterFields as field (field.keys.join())}
        <label class="row">
          <span>
            {field.name}{#if field.hp}<small class={['hp', { rolled: field.hp.rolled }]}>{field.hp.text}</small>{/if}
          </span>
          <input
            inputmode="numeric"
            enterkeyhint="next"
            aria-label={fill(d.initiativeOf, { name: field.name })}
            value={field.value ?? ''}
            oninput={(event) => typed(field.keys, event.currentTarget.value)}
            onblur={(event) => left(event, field.value)}
            {onkeydown}
          />
        </label>
      {/each}
      <p class="hint">{d.initiativeHint}</p>
    </div>

    <div class="order">
      <h3>{d.sortedOrder}</h3>
      <ol>
        {#each preview as line (line.key)}
          <li class={{ waiting: line.c.initiative === null }}>
            <b class="init">{line.c.initiative ?? '–'}</b>
            <span class="who">
              <span class="name">{lineName(line)}</span>
              <small>
                {#if line.c.initiative === null}{d.notTyped}{:else if line.c.kind === 'player'}{d.player}{:else if line.c.kind === 'npc'}{d.npcFights}{:else if line.count > 1}{fill(
                    d.oneRoll,
                    { count: line.count },
                  )}{:else}{d.rolled}{/if}
              </small>
            </span>
          </li>
        {/each}
      </ol>
    </div>
  </div>
  {#snippet actions()}
    <!-- Always there, so a screen reader hears what comes into it. -->
    <p class="missing" role="status">
      {asking ? fill(missing.length === 1 ? d.noNumberOne : d.noNumberMany, { names: listed }) : ''}
    </p>
    <Switch label={d.rollEach} on={dmSettings.current.rollEach} onchange={rollEach} />
    <Switch label={d.rollHp} on={dmSettings.current.rollHp} onchange={rollHp} />
    <button type="button" onclick={again}>{d.rollAgain}</button>
    <button type="button" class="primary" onclick={begin}>{asking ? d.beginAnyway : d.beginRound}</button>
  {/snippet}
</Modal>

<style>
  .columns {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 1.5rem;
  }

  @media (width < 700px) {
    .columns {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  h3 {
    margin: 0.75rem 0 0.25rem;
    color: var(--ink-muted);
    font-size: 0.8125rem;
    font-weight: 700;
  }

  h3:first-child {
    margin-top: 0;
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.25rem 0;
    border-top: 1px solid var(--line);
    font-weight: 700;
  }

  .row span {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  input {
    flex: none;
    width: 5rem;
    min-height: var(--tap);
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--stat-init);
    font: inherit;
    font-size: 1.25rem;
    font-weight: 800;
    text-align: center;
  }

  .hint {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-height: 3rem;
    padding: 0.25rem 0.5rem;
    border-top: 1px solid var(--line);
  }

  .init {
    min-width: 2ch;
    color: var(--stat-init);
    font-size: 1.25rem;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .who {
    display: grid;
    min-width: 0;
  }

  .name {
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .hp {
    display: block;
    font-weight: 400;
    font-variant-numeric: tabular-nums;
  }

  .hp.rolled {
    color: var(--hp);
    font-weight: 600;
  }

  /* Over the buttons, in a row of its own; no room of it while nothing is said. */
  .missing {
    flex: 1 1 100%;
    margin: 0;
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .missing:empty {
    position: absolute;
  }

  .waiting .init,
  .waiting .name {
    color: var(--ink-muted);
  }
</style>
