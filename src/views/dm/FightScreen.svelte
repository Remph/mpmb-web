<!--
  The fight: the round, the turn and "Next turn: <name>" with the order under it on the left; the stat block of
  whoever has the turn beside it. A tap on anyone in the order shows their block without moving the turn. On a player's
  turn the block is the next monster to act; a monster just slain stays until a tap or the next turn. "All" (under the
  loot) shows one block per kind of monster side by side. The right column: the party with its NPCs (one that fights is
  in the order too; an escorted one only here), the encounter's notes and the loot pile. Below 1000 px it goes under the
  order. Foundry stays the map: nothing here draws one. While no fight runs: what the last ones left in their loot piles.
-->
<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { fill, type Texts } from '../../i18n.ts';
  import {
    combatantIn,
    isDown,
    nextMonster,
    nextTurn,
    nextUp,
    previousTurn,
    roundsLeft,
    withCondition,
    withFallen,
    withHarm,
    withoutCondition,
    withoutReminder,
    withUsed,
    type Combatant,
    type ConditionKey,
    type Fight,
  } from '../../dm/encounter.ts';
  import { encounters } from '../../dm/encounters.svelte.ts';
  import { joined, withNumber, type Newcomer } from '../../dm/joining.ts';
  import { monsterIcon } from '../../dm/icons.ts';
  import type { Monster } from '../../dm/monster.ts';
  import { monsterPictures } from '../../dm/monster-pictures.svelte.ts';
  import { ownMonsters } from '../../dm/own.svelte.ts';
  import { blockAt, blockOf, blocksIn, phaseAt, withoutPhase, withPhase } from '../../dm/phases.ts';
  import { dmHref } from '../../dm/route.ts';
  import { hasNoOwner, isFree } from '../../dm/loot.ts';
  import { turnsOnFor } from '../../dm/settings.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import { syncPlaceOf } from '../../dm/sync-campaign.ts';
  import { syncParty } from '../../dm/sync-party.svelte.ts';
  import { linesAt, stillComes, type Terrain } from '../../dm/terrain.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import { inUnits } from '../../dm/units.ts';
  import type { LagerStore } from '../../lager/lager.svelte.ts';
  import type { OfferStore } from '../../offers/offers.svelte.ts';
  import type { CampaignList } from '../../sync/campaigns.svelte.ts';
  import type { TurnStore } from '../../turns/turns.svelte.ts';
  import { appliesOnLeaving, typing } from '../../typed.svelte.ts';
  import { castFor, turnToSend } from '../../turns/turns.ts';
  import AddToFight from './AddToFight.svelte';
  import Choice from './Choice.svelte';
  import CastWindow from './CastWindow.svelte';
  import Conditions from './Conditions.svelte';
  import DragonSlab from './DragonSlab.svelte';
  import FightNotes from './FightNotes.svelte';
  import HitPoints from './HitPoints.svelte';
  import LeftLoot from './LeftLoot.svelte';
  import { lootText } from './loot-text.ts';
  import LootPile from './LootPile.svelte';
  import PhaseBar from './PhaseBar.svelte';
  import Picture from './Picture.svelte';
  import StatBlock from './StatBlock.svelte';
  import Switch from './Switch.svelte';
  import TerrainReminder from './TerrainReminder.svelte';
  import { whenText } from './terrain-text.ts';

  interface Props {
    /** Everything that can join a fight. */
    monsters: Monster[];
    find: (id: string) => Monster | undefined;
    /** The group's Lager, for the loot pile; null where the app has none (tests). */
    lager: LagerStore | null;
    /** Hand-outs to the players, for the loot pile; null where the app has none (tests). */
    offers?: OfferStore | null;
    campaigns?: CampaignList | null;
    /** "Your turn" on the players' devices; null where the app has none (tests). */
    turns?: TurnStore | null;
    d: DmTexts;
    t: Texts;
    locale: string;
  }

  let { monsters, find, lager, offers = null, campaigns = null, turns = null, d, t, locale }: Props = $props();

  /** Someone tapped in the order to look at; null follows the turn. */
  let looking: string | null = $state(null);

  const fight = $derived(encounters.fight);
  const current = $derived(fight?.order[fight.turn]);
  /** The block that shows by itself: whoever has the turn, or on a player's turn the next monster. */
  const usual = $derived(fight && current?.kind === 'player' ? (nextMonster(fight) ?? current) : current);
  /** The turn this is, also after another tab went on. */
  const turnNow = $derived(fight ? `${fight.id} ${fight.round} ${fight.turn}` : '');
  /**
   * The one whose block was open as it fell, in which turn. It stays open: with the next monster in its place, a second
   * tap on Damage would hurt that one, and a wrong number would have to be looked for in the order.
   */
  let slain: { key: string; turn: string } | null = $state(null);
  const shown = $derived.by(() => {
    if (!fight || !current) return undefined;
    const key = looking ?? (slain?.turn === turnNow ? slain.key : null);
    return (key ? combatantIn(fight, key) : undefined) ?? usual;
  });
  const eyebrow = $derived.by(() => {
    if (!current || !shown) return '';
    if (shown.key === current.key)
      return current.kind === 'player' ? fill(d.playersTurn, { name: current.name }) : d.itsTurn;
    if (slain?.key === shown.key && slain.turn === turnNow && isDown(shown)) return d.slainNow;
    return shown.key === usual?.key ? fill(d.upNext, { name: current.name }) : d.lookingAt;
  });
  /** Opens someone's block; the usual one follows the turn again. */
  function show(key: string | undefined) {
    looking = key === undefined || key === usual?.key ? null : key;
    slain = null;
  }
  /** In "All": the other kinds of monster (one in another phase counts as one), with how many of them still stand. */
  const others = $derived.by(() => {
    if (!fight) return [];
    const own = shown?.monsterId ? find(shown.monsterId) : undefined;
    const here = own && shown ? phaseAt(own, shown) : null;
    return blocksIn(fight, find)
      .filter(({ monsterId, phase }) => monsterId !== own?.id || phase !== here)
      .flatMap(({ monsterId, phase, standing }) => {
        const monster = find(monsterId);
        return monster ? [{ key: `${monsterId} ${phase}`, monster: blockAt(monster, phase), standing }] : [];
      });
  });
  const upNext = $derived(fight ? nextUp(fight) : undefined);
  const players = $derived(fight ? fight.order.filter((c) => c.kind === 'player').map((c) => c.name) : []);
  /** The NPCs: those that fight (also in the order), then the escorted ones. */
  const npcs = $derived(fight ? [...fight.order.filter((c) => c.kind === 'npc'), ...fight.escorted] : []);
  const npcSub = (c: Combatant) => {
    if (c.kind === 'npc' && fight?.order.includes(c)) return d.roleFights;
    const monster = c.monsterId ? find(c.monsterId) : undefined;
    const ac = monster ? blockOf(monster, c).ac : null;
    return `${d.roleEscorted} · ${d.acShort} ${ac ?? '–'}`;
  };

  /** What the fight's campaign says about its campaign on Sync, where the loot, the hand-outs and "Your turn" go. */
  const place = $derived(
    syncPlaceOf(fight?.campaignId ?? null, encounters.campaigns, dmSettings.current, campaigns?.list ?? null),
  );
  const led = $derived(fight ? place.led : null);

  // "Your turn": after each turn (and when the fight opens), whose turn it is goes to the players' devices of the
  // fight's campaign, if that is switched on under "Who plays whom". The store sends only a turn the service doesn't
  // have yet.
  const turnSettings = $derived(dmSettings.current.turns);
  /** Where the turns are meant to go, also while the service hasn't said yet that this player leads it. */
  const turnTarget = $derived(typeof led === 'number' && turnsOnFor(turnSettings, led) ? led : null);
  const turnCampaign = $derived(turnTarget !== null && campaigns?.named(turnTarget)?.leads ? turnTarget : null);
  /** The campaign the last turn went to: switched off or moved to another, its players' bars go. */
  let sentTo: number | null = null;
  $effect(() => {
    if (turns && sentTo !== null && sentTo !== turnCampaign) void untrack(() => turns.end(sentTo!));
    sentTo = turnCampaign;
    if (!turns || !fight || turnCampaign === null || encounters.fightFromElsewhere) return;
    // As the window shows it: a new party name that is a player's name counts, a player who left the campaign doesn't
    // (the service would refuse the whole turn).
    const seated = campaigns?.named(turnCampaign)?.players ?? [];
    const turn = turnToSend(
      fight,
      castFor(players, seated, turnSettings.cast[String(turnCampaign)] ?? {}, syncParty.players(turnCampaign)),
    );
    const store = turns;
    const campaign = turnCampaign;
    const { id } = fight;
    void untrack(() => store.send(campaign, id, turn));
  });
  let casting = $state(false);
  /** Why the players don't see this turn though they should; null while all is well, or it is switched off. */
  const turnProblem = $derived.by(() => {
    if (led === 'ask') return turnSettings.on ? d.turnsAsk : null;
    if (turnTarget === null && !(turnSettings.on && campaigns?.list === null)) return null;
    const unread = campaigns?.list === null && (campaigns.status === 'offline' || campaigns.status === 'error');
    if (unread || (turnCampaign !== null && turns?.sent === 'offline')) return d.turnsOffline;
    return turnCampaign !== null && turns?.sent === 'refused' ? d.turnsRefused : null;
  });
  const turnLine = $derived.by(() => {
    if (turnProblem !== null) return turnProblem;
    if (turnCampaign === null) return d.turnsOff;
    return fill(d.turnsOn, { campaign: campaigns?.named(turnCampaign)?.name ?? '' });
  });

  const change = (next: Fight) => encounters.setFight(next);
  function next() {
    // On an iPad a tap on the button leaves the cursor in the box: its number counts before the turn goes on.
    typing.flush();
    if (!fight) return;
    show(undefined);
    change(nextTurn(fight));
  }
  function back() {
    typing.flush();
    if (!fight) return;
    show(undefined);
    change(previousTurn(fight));
  }
  /** A change to someone's hit points, who may fall by it. */
  function hit(key: string, next: Fight) {
    const before = fight && combatantIn(fight, key);
    const after = combatantIn(next, key);
    if (before && after && !isDown(before) && isDown(after)) slain = { key, turn: turnNow };
    change(next);
  }
  const harm = (key: string, amount: number) => fight && hit(key, withHarm(fight, key, amount));
  const fallen = (key: string, down: boolean) => fight && hit(key, withFallen(fight, key, down));
  const addCondition = (key: string, condition: ConditionKey, rounds: number | null) =>
    fight && change(withCondition(fight, key, condition, rounds));
  const removeCondition = (key: string, condition: ConditionKey) =>
    fight && change(withoutCondition(fight, key, condition));

  const conditionText = (c: Combatant) =>
    c.conditions
      .map((x) => {
        const left = fight ? roundsLeft(x, fight.round) : null;
        const name = d[`cond_${x.key}`];
        if (left === null) return name;
        return `${name} · ${left === 1 ? d.roundOne : fill(d.roundMany, { count: left })}`;
      })
      .join(', ');
  const use = (key: string, ability: string, used: number) => fight && change(withUsed(fight, key, ability, used));

  /** The terrain that is up, the first to come first. */
  const reminders = $derived(
    fight ? fight.reminders.flatMap((id) => fight.terrain.find((terrain) => terrain.id === id) ?? []) : [],
  );
  /** The terrain's lines before a row of the order (after the last for its length), without what is over for good. */
  const terrainAt = (index: number): Terrain[] =>
    fight
      ? linesAt(fight.terrain, fight.order, index).filter(
          (terrain) => stillComes(terrain, fight.round) || fight.reminders.includes(terrain.id),
        )
      : [];
  let screen: HTMLElement | undefined = $state();
  async function doneWith(id: string) {
    if (!fight) return;
    change(withoutReminder(fight, id));
    // The button goes with its reminder: on to the next one, or to "Next turn".
    await tick();
    const left = screen?.querySelector<HTMLElement>('.reminders button');
    (left ?? screen?.querySelector<HTMLElement>('.turn .primary'))?.focus({ preventScroll: true });
  }

  /** Whose number in the order is being changed. */
  let numbering: string | null = $state(null);
  /**
   * The number typed for someone. It counts, and moves their row, only once the box is left (appliesOnLeaving): a row that
   * moved with every digit would run away from the finger. An emptied box is no number, as before one was typed; what
   * isn't a number changes nothing.
   */
  function takeNumber(key: string, text: string): boolean {
    const empty = text.trim() === '';
    const number = Number.parseInt(text, 10);
    if (!fight || (!empty && Number.isNaN(number))) return false;
    change(withNumber(fight, key, empty ? null : number));
    return true;
  }
  async function numberKey(event: KeyboardEvent & { currentTarget: HTMLInputElement }, key: string) {
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    event.preventDefault();
    if (event.key === 'Enter') typing.flush();
    else typing.dropLeaving(event.currentTarget);
    numbering = null;
    // The box is gone, and its row may stand elsewhere: the focus goes along.
    await tick();
    screen?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"] .init`)?.focus();
  }
  function leaveNumber(key: string) {
    if (numbering === key) numbering = null;
  }
  /**
   * With a number being typed, a press on another row leaves the cursor where it is, as on an iPad. Leaving the box moves
   * its row, and under a mouse button still held down the rows would shift: the click went to nobody or to a neighbour.
   */
  function stayInBox(event: MouseEvent) {
    if (numbering !== null) event.preventDefault();
  }
  function changeNumber(key: string) {
    typing.flush();
    numbering = key;
  }
  /** Tapped in the order. The number being typed counts now, and its box closes. */
  async function look(key: string, row: HTMLElement) {
    show(key);
    if (numbering === null) return;
    typing.flush();
    numbering = null;
    await tick();
    row.focus({ preventScroll: true });
  }

  /** The fight that someone is being added to: a window left open doesn't add to the next one. */
  let adding: string | null = $state(null);
  function letIn(newcomers: Newcomer[]) {
    adding = null;
    // The fight as it is by now: another tab may have gone on since the window opened.
    if (fight) change(joined(fight, newcomers, dmSettings.current.rollHp));
  }
  const fightCampaign = $derived(encounters.campaigns.find((one) => one.id === fight?.campaignId));

  let ending = $state(false);
  const loot = $derived(fight ? fight.loot.map((row) => ({ ...row, fight: fight.id })) : []);
  /** The loot the question at the end names: neither in a Lager nor handed out. */
  const unsent = $derived(loot.filter((row) => isFree(row, offers)));
  /** The fight's encounter, which keeps that loot; none once it was deleted. */
  const encounter = $derived(encounters.list.find((e) => e.id === fight?.encounterId));
  /** While no fight runs: the open campaign's encounters whose fights left loot. */
  const left = $derived(
    fight || !encounters.campaign ? [] : encounters.of(encounters.campaign.id).filter((e) => e.left.length),
  );
  let noFight: HTMLElement | undefined = $state();
  /** What was pressed is gone with what it was in. */
  async function focusNoFight() {
    await tick();
    noFight?.querySelector('a')?.focus({ preventScroll: true });
  }
  async function endFight() {
    ending = false;
    // The players' bars go with the fight.
    if (turns && turnTarget !== null) void turns.end(turnTarget);
    const ended = encounters.endFight((row) => hasNoOwner(row, offers));
    await focusNoFight();
    await ended;
  }

  const PERCENT = 100;
  const filled = (c: Combatant) => (c.hp !== null && c.maxHp ? Math.round((c.hp / c.maxHp) * PERCENT) : 0);
</script>

<!-- An NPC's own picture, else its monster's; the icon speaks of the monster, not of the name it goes by here. -->
{#snippet picture(c: Combatant)}
  {const monster = $derived(c.monsterId ? find(c.monsterId) : undefined)}
  <Picture
    picture={c.picture ?? monsterPictures.of(c.monsterId)}
    icon={monsterIcon(monster?.name ?? c.name, monster?.kind ?? '')}
    player={c.kind === 'player' ? c.name : undefined}
    down={isDown(c)}
  />
{/snippet}

{#snippet terrainLines(index: number)}
  {#each terrainAt(index) as terrain (terrain.id)}
    <li class={['terrain', { up: fight?.reminders.includes(terrain.id) }]}>
      <b class="count">{terrain.at}</b>
      <span>
        <span class="sr">{d.terrain}: </span>{terrain.name}
        {#if terrain.when !== 'every'}<small>{whenText(terrain, d)}</small>{/if}
      </span>
    </li>
  {/each}
{/snippet}

{#if !encounters.ready}
  <!-- A moment while the fight is read. -->
{:else if !fight || !current || !shown}
  <div class="empty" bind:this={noFight}>
    <DragonSlab title={d.noFight}>
      <p>{d.noFightHow}</p>
      <a class="button primary" href={dmHref({ place: 'encounters', id: fight?.encounterId ?? null })}>
        {d.toEncounters}
      </a>
    </DragonSlab>
  </div>
  {#if left.length}
    <div class="left-loot">
      {#each left as one (one.id)}
        <LeftLoot encounter={one} {lager} {offers} {campaigns} oncleared={() => void focusNoFight()} {d} {t} />
      {/each}
    </div>
  {/if}
{:else}
  <div class={['fight', { all: dmSettings.current.blocks === 'all' }]} bind:this={screen}>
    <div class="side">
      <section class="panel turn" aria-label={d.round}>
        <div class="numbers">
          <p class="round"><span>{d.round}</span><b aria-live="polite">{fight.round}</b></p>
          <p class="turnof">
            <span>{d.turn}</span><b>{fill(d.turnOf, { turn: fight.turn + 1, count: fight.order.length })}</b>
          </p>
        </div>
        <div class="buttons">
          <button type="button" disabled={!fight.history.length} onclick={back}>{d.previousTurn}</button>
          <button type="button" class="primary" onclick={next}>{fill(d.nextTurn, { name: upNext?.name ?? '' })}</button>
        </div>
      </section>

      <section class="panel line-up" aria-label={d.order}>
        <ol class="order">
          {#each fight.order as c, i (c.key)}
            {const down = $derived(isDown(c))}
            {@render terrainLines(i)}
            <li
              class={['place', { now: i === fight.turn, shown: c.key === shown.key && i !== fight.turn, down }]}
              data-key={c.key}
            >
              {#if numbering === c.key}
                <!-- svelte-ignore a11y_autofocus -->
                <input
                  class="init"
                  inputmode="numeric"
                  enterkeyhint="done"
                  autocomplete="off"
                  autofocus
                  aria-label={fill(d.initiativeOf, { name: c.name })}
                  onfocus={(event) => event.currentTarget.select()}
                  onblur={() => leaveNumber(c.key)}
                  onkeydown={(event) => numberKey(event, c.key)}
                  {@attach appliesOnLeaving(
                    () => String(c.initiative ?? ''),
                    (text) => takeNumber(c.key, text),
                  )}
                />
              {:else}
                <button
                  type="button"
                  class="init"
                  aria-label={fill(d.changeInitiative, { name: c.name, number: c.initiative ?? d.notTyped })}
                  onmousedown={stayInBox}
                  onclick={() => changeNumber(c.key)}
                >
                  {c.initiative ?? '–'}
                </button>
              {/if}
              <button
                type="button"
                class="row"
                aria-current={i === fight.turn ? 'step' : undefined}
                aria-pressed={c.key === shown.key}
                onmousedown={stayInBox}
                onclick={(event) => look(c.key, event.currentTarget)}
              >
                {@render picture(c)}
                <span class="who">
                  <span class="name">{c.name}</span>
                  {#if down}
                    <small>{d.slain}</small>
                  {:else if c.kind === 'player'}
                    <small>{d.player}</small>
                  {:else if c.kind === 'npc'}
                    <small>{d.npcFights}</small>
                  {/if}
                  {#if c.conditions.length}<small class="cond">{conditionText(c)}</small>{/if}
                </span>
                {#if c.hp !== null && c.maxHp !== null}
                  <span class="hp">
                    <span class="sr">{fill(d.hpOf, { hp: c.hp, max: c.maxHp })}</span>
                    <span aria-hidden="true"><b>{c.hp}</b>/{c.maxHp}</span>
                    <span class="bar" aria-hidden="true"><span style:width="{filled(c)}%"></span></span>
                  </span>
                {/if}
              </button>
            </li>
          {/each}
          {@render terrainLines(fight.order.length)}
        </ol>
        <button type="button" class="flush add" onclick={() => (adding = fight.id)}>{d.addToFight}</button>
      </section>
    </div>

    <div class="blocks">
      <!-- Always there, so a screen reader hears what comes into it. -->
      <div class="reminders" role="status">
        {#each reminders as terrain (terrain.id)}
          <TerrainReminder
            {terrain}
            text={inUnits(terrain.text, dmSettings.current.units, locale)}
            dice={dmSettings.current.dice}
            ondone={() => doneWith(terrain.id)}
            {d}
          />
        {/each}
      </div>
      <section class={['panel main', { 'turn-now': shown.key === current.key }]}>
        <div class="eyebrow">
          <p>{eyebrow}</p>
          {#if usual && shown.key !== usual.key}
            <button type="button" onclick={() => show(undefined)}>
              {fill(usual.key === current.key ? d.backTo : d.toNext, { name: usual.name })}
            </button>
          {/if}
        </div>
        {#if shown.kind !== 'player' && shown.monsterId && find(shown.monsterId)}
          {const monster = $derived(find(shown.monsterId)!)}
          {const phase = $derived(phaseAt(monster, shown))}
          <StatBlock
            monster={{ ...blockAt(monster, phase), name: shown.name }}
            before={phase === -1 ? null : blockAt(monster, phase - 1)}
            {d}
            {t}
            {locale}
            units={dmSettings.current.units}
            dice={dmSettings.current.dice}
            uses={{
              counts: shown.used,
              onuse: (ability, used) => use(shown.key, ability, used),
              turn: `${shown.key} ${fight.round} ${fight.turn} ${phase}`,
            }}
          >
            {#snippet face()}{@render picture(shown)}{/snippet}
            {#snippet head()}
              <Switch label={d.diceSwitch} on={dmSettings.current.dice} onchange={(dice) => dmSettings.set({ dice })} />
            {/snippet}
            {#snippet hp()}
              <!-- Keyed: a damage or condition field left open must close when another creature shows, or the
                   number typed for one would land on the next. -->
              {#key shown.key}
                <HitPoints
                  combatant={shown}
                  {d}
                  onharm={(amount) => harm(shown.key, amount)}
                  onfallen={(down) => fallen(shown.key, down)}
                />
                <div class="conds">
                  <Conditions
                    combatant={shown}
                    round={fight.round}
                    {d}
                    onadd={(x, rounds) => addCondition(shown.key, x, rounds)}
                    onremove={(x) => removeCondition(shown.key, x)}
                  />
                </div>
                {#if monster.phases?.length}
                  <PhaseBar
                    {monster}
                    combatant={shown}
                    onstart={(next) => fight && change(withPhase(fight, shown.key, monster, next, encounters.underway))}
                    onback={() => fight && change(withoutPhase(fight, shown.key, monster))}
                    {d}
                  />
                {/if}
              {/key}
            {/snippet}
          </StatBlock>
        {:else}
          <h2 class="player">{shown.name}</h2>
          {#if shown.kind === 'player'}
            <p class="note">{d.playerNote}</p>
          {:else if ownMonsters.read}
            <p class="note">{d.blockGone}</p>
          {/if}
          {#key shown.key}
            {#if shown.kind !== 'player'}
              <HitPoints
                combatant={shown}
                {d}
                onharm={(amount) => harm(shown.key, amount)}
                onfallen={(down) => fallen(shown.key, down)}
              />
            {/if}
            <Conditions
              combatant={shown}
              round={fight.round}
              {d}
              onadd={(x, rounds) => addCondition(shown.key, x, rounds)}
              onremove={(x) => removeCondition(shown.key, x)}
            />
          {/key}
        {/if}
      </section>

      {#if dmSettings.current.blocks === 'all'}
        {#each others as { key, monster, standing } (key)}
          <section class="panel">
            <StatBlock
              monster={{ ...monster, name: standing > 1 ? `${monster.name} × ${standing}` : monster.name }}
              {d}
              {t}
              {locale}
              units={dmSettings.current.units}
              dice={dmSettings.current.dice}
            >
              {#snippet face()}
                {const kind = $derived(find(monster.id) ?? monster)}
                <Picture picture={monsterPictures.of(kind.id)} icon={monsterIcon(kind.name, kind.kind)} />
              {/snippet}
            </StatBlock>
          </section>
        {/each}
      {/if}
    </div>

    <aside class="party">
      <section class="panel" aria-labelledby="party-title">
        <h2 id="party-title">{d.withParty}</h2>
        <h3>{d.players}</h3>
        <p class="players">{players.join(', ') || d.castNoParty}</p>
        {#if turns && campaigns && turns.player() !== null}
          <div class="turns">
            <p class={{ problem: turnProblem !== null }}>{turnLine}</p>
            <button type="button" class="flush" onclick={() => (casting = true)}>{d.castButton}</button>
          </div>
        {/if}
        {#if npcs.length}
          <ul class="npcs">
            {#each npcs as c (c.key)}
              <li>
                <button
                  type="button"
                  class={['row npc', { shown: c.key === shown.key, down: isDown(c) }]}
                  aria-pressed={c.key === shown.key}
                  onclick={() => show(c.key)}
                >
                  {@render picture(c)}
                  <span class="who">
                    <span class="name">{c.name}</span>
                    <small>{npcSub(c)}</small>
                    {#if c.conditions.length}<small class="cond">{conditionText(c)}</small>{/if}
                  </span>
                  {#if c.hp !== null && c.maxHp !== null}
                    <span class="hp">
                      <span class="sr">{fill(d.hpOf, { hp: c.hp, max: c.maxHp })}</span>
                      <span aria-hidden="true"><b>{c.hp}</b>/{c.maxHp}</span>
                      <span class="bar" aria-hidden="true"><span style:width="{filled(c)}%"></span></span>
                    </span>
                  {/if}
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      </section>
      {#if encounter?.notes.trim()}<FightNotes text={encounter.notes} {d} />{/if}
      <LootPile
        rows={loot}
        name={fight.name}
        campaignId={fight.campaignId}
        party={players}
        {place}
        {lager}
        {offers}
        {campaigns}
        {d}
        {t}
      />
      <!-- What is set once an evening or tapped once a fight: out of the way of the turns. -->
      <div class="settings">
        <Choice
          label={d.blocks}
          options={[
            { value: 'one', label: d.blocksOne },
            { value: 'all', label: d.blocksAll },
          ]}
          value={dmSettings.current.blocks}
          onpick={(blocks) => dmSettings.set({ blocks })}
        />
        {#if ending}
          <div class="ask" role="alert">
            <p>{d.endAsk}</p>
            {#if unsent.length}
              <p class="left">
                {fill(encounter ? d.endLoot : d.endLootGone, {
                  items: unsent.map((row) => lootText(row, d)).join(', '),
                })}
              </p>
            {/if}
            <button type="button" class="danger" onclick={endFight}>{d.endYes}</button>
            <button type="button" onclick={() => (ending = false)}>{d.keep}</button>
          </div>
        {:else}
          <button type="button" class="quiet" onclick={() => (ending = true)}>{d.endFight}</button>
        {/if}
      </div>
    </aside>
  </div>
  {#if adding === fight.id}
    <AddToFight
      {fight}
      campaign={fightCampaign}
      {monsters}
      onadd={letIn}
      onclose={() => (adding = null)}
      {d}
      {locale}
    />
  {/if}
  {#if casting && campaigns}
    <CastWindow
      party={players}
      campaignId={fight?.campaignId ?? ''}
      {led}
      linked={place.linked}
      {campaigns}
      onclose={() => (casting = false)}
      {d}
    />
  {/if}
{/if}

<style>
  /* Layout A: the order, the block, the party and the loot. The outer columns grow with the window (25vw) instead
     of taking their full 20rem first: a grid fills fixed tracks before a 1fr one, which left the stat block, the
     column read most, the narrowest of the three on a 1024 px laptop. */
  .fight {
    display: grid;
    grid-template-columns: minmax(15rem, min(20rem, 25vw)) minmax(0, 1fr) minmax(15rem, min(20rem, 25vw));
    grid-template-areas: 'side blocks party';
    gap: 0.625rem;
    align-items: start;
  }

  .side {
    grid-area: side;
  }

  .blocks {
    grid-area: blocks;
  }

  .party {
    grid-area: party;
    display: grid;
    gap: 0.625rem;
  }

  /* Upright iPads: two columns, the party and the loot under the order. */
  @media (width < 1000px) {
    .fight {
      grid-template-columns: minmax(15rem, 17rem) minmax(0, 1fr);
      grid-template-areas: 'side blocks' 'party blocks';
    }
  }

  .side {
    display: grid;
    gap: 0.625rem;
  }

  /* On a laptop the order stays in the window while the block beside it is read. */
  @media (width >= 1000px) {
    .side {
      position: sticky;
      top: calc(0.625rem + var(--turn-top));
    }
  }

  .panel {
    min-width: 0;
    margin: 0;
  }

  .left-loot {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 24rem), 1fr));
    gap: 0.625rem;
    align-items: start;
    margin-top: 0.625rem;
  }

  .numbers {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .numbers p {
    display: grid;
    margin: 0;
  }

  .numbers span {
    color: var(--ink-muted);
    font-size: 0.8125rem;
    font-weight: 700;
  }

  .round b {
    font-size: 2.75rem;
    font-weight: 800;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }

  .turnof {
    text-align: right;
  }

  .turnof b {
    font-size: 1.125rem;
    font-variant-numeric: tabular-nums;
  }

  .buttons {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.375rem;
    margin-top: 0.5rem;
  }

  .buttons .primary {
    min-height: 3.25rem;
    overflow-wrap: anywhere;
    font-size: 1.0625rem;
  }

  .order {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .order li + li {
    border-top: 1px solid var(--line);
  }

  /* The number to change and the row to look at, side by side on one ground. */
  .place {
    display: grid;
    grid-template-columns: 2.75rem minmax(0, 1fr);
    border-radius: 0.5rem;
  }

  .row {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    min-height: 3.25rem;
    padding: 0.25rem 0.5rem;
    border: 0;
    border-radius: 0.5rem;
    background: none;
    color: var(--ink);
    /* Only names and numbers are bold, on the picked row too. */
    font-weight: 400;
    text-align: left;
  }

  /* Whoever has the turn: the chosen one's ground and colour. The one looked at: a grey ground only. */
  .place.now {
    background: var(--accent-soft);
  }

  .place.now .name {
    color: var(--accent);
    font-weight: 800;
  }

  .place.shown,
  .row.npc.shown {
    background: color-mix(in srgb, var(--ink) 7%, transparent);
  }

  /* Terrain between two turns: a thin line, never as strong as someone's turn. */
  .terrain {
    display: grid;
    grid-template-columns: 2.25rem minmax(0, 1fr);
    align-items: center;
    gap: 0.5rem;
    min-height: 2.25rem;
    padding: 0.125rem 0.5rem;
    background: var(--stat-pp-soft);
    color: var(--stat-pp);
    font-size: 0.875rem;
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .terrain.up {
    box-shadow: inset 0 0 0 2px var(--stat-pp);
  }

  .terrain .count {
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .terrain small {
    font-size: 0.8125rem;
    font-weight: 400;
  }

  .reminders {
    display: grid;
    grid-column: 1 / -1;
    gap: 0.625rem;
  }

  /* Out of the grid while nothing is up, or its gap would show. */
  .reminders:empty {
    position: absolute;
  }

  .init {
    color: var(--stat-init);
    font-size: 1.25rem;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  button.init {
    padding: 0;
  }

  input.init {
    align-self: center;
    width: 100%;
    min-width: 0;
    min-height: var(--tap);
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    font-family: inherit;
    text-align: center;
  }

  .add {
    margin-top: 0.375rem;
  }

  .who {
    display: grid;
    min-width: 0;
  }

  .name {
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .who small {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .who .cond {
    color: var(--stat-dc);
    font-weight: 700;
  }

  .down .name {
    color: var(--ink-muted);
    text-decoration: line-through;
  }

  .down .init {
    color: var(--ink-muted);
  }

  .hp {
    display: grid;
    justify-items: end;
    gap: 0.125rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
  }

  .hp b {
    color: var(--hp);
    font-size: 1.0625rem;
  }

  .bar {
    width: 4rem;
    height: 0.25rem;
    border-radius: 0.125rem;
    background: var(--hp-soft);
    overflow: hidden;
  }

  .bar span {
    display: block;
    height: 100%;
    background: var(--hp);
  }

  .blocks {
    display: grid;
    gap: 0.625rem;
    align-items: start;
  }

  /* "All": the blocks side by side as far as the screen allows, the one with the turn first. */
  .all .blocks {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 28rem), 1fr));
  }

  .main.turn-now {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }

  .eyebrow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0 0.75rem;
  }

  .eyebrow p {
    margin: 0;
    color: var(--accent);
    font-size: 0.8125rem;
    font-weight: 800;
  }

  /* A long name breaks into two lines on a phone. */
  .eyebrow button {
    text-align: start;
  }

  .main :global(.face) {
    margin-top: 0.25rem;
  }

  /* The conditions under the hit points: what the creature is like right now, in one place. */
  .conds {
    margin-top: 0.5rem;
    color: var(--ink);
  }

  .party h2 {
    margin: 0;
    font-size: 1rem;
    font-weight: 800;
  }

  .settings {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.25rem 0.5rem;
    padding: 0 0.25rem;
  }

  .ask {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem 0.5rem;
    width: 100%;
  }

  .ask p {
    width: 100%;
    margin: 0.25rem 0 0;
    font-weight: 600;
  }

  .ask .left {
    margin: 0;
    font-weight: 400;
    overflow-wrap: anywhere;
  }

  .turns {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 0.75rem;
    margin: 0.5rem 0 0.75rem;
  }

  .turns p {
    flex: 1 1 12rem;
    margin: 0;
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .turns p.problem {
    color: var(--danger);
    font-weight: 700;
  }

  .turns button {
    min-height: 44px;
  }

  .party h3 {
    margin: 0.5rem 0 0;
    color: var(--ink-muted);
    font-size: 0.8125rem;
    font-weight: 700;
  }

  .players {
    margin: 0.125rem 0 0;
    overflow-wrap: anywhere;
  }

  .npcs {
    margin: 0.375rem 0 0;
    padding: 0;
    list-style: none;
  }

  .npcs li {
    border-top: 1px solid var(--line);
  }

  .order,
  .npcs {
    container: rows / inline-size;
  }

  /* A narrow order (small laptops, iPads): the hit points go under the name, which needs the room more. */
  @container rows (width < 17rem) {
    .row {
      --pic: 2rem;

      grid-template-columns: auto minmax(0, 1fr);
      gap: 0 0.5rem;
    }

    .row > :global(:not(.who, .hp)) {
      grid-row: 1 / span 2;
    }

    .row .hp {
      display: flex;
      grid-column: -2;
      align-items: center;
      gap: 0.5rem;
    }
  }

  .player {
    margin: 0.25rem 0 0;
    font-size: 1.375rem;
    font-weight: 800;
  }

  .note {
    color: var(--ink-muted);
  }
  /* Read aloud, not shown: the numbers say "of" in words for a screen reader. */
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* Phones: one column, the block after the order. Down here because it takes the columns' own grids away again. */
  @media (width < 760px) {
    .fight {
      grid-template-columns: minmax(0, 1fr);
      grid-template-areas: none;
    }

    /* A reminder comes up right under "Next turn", not below the whole order, where nobody would see it come. */
    .side,
    .blocks,
    .all .blocks {
      display: contents;
    }

    .party {
      grid-area: auto;
      order: 3;
    }

    .line-up {
      order: 1;
    }

    .blocks > .panel {
      order: 2;
    }
  }
</style>
