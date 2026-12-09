<!--
  The game master's area (M19 "DM view: encounters"): its own top bar and places, on the game master's device only.
  Nothing from the players' sheets comes in here (Nick, 2026-11-29). A script of its own, loaded the first time the
  area opens (App.svelte), with the monsters that come with the app.
  PR 1.1a: the monster list. Encounters, the fight and NPCs join as their own places in later PRs.
-->
<script lang="ts">
  import type { Lang } from '../../i18n.ts';
  import srdCreatures from '../../dm/data/srd-creatures.json';
  import type { Monster } from '../../dm/monster.ts';
  import { ownMonsters } from '../../dm/own.svelte.ts';
  import { statBlockText } from '../../dm/parse.ts';
  import { dmHref, type DmPlace } from '../../dm/route.ts';
  import { dmSettings } from '../../dm/settings.svelte.ts';
  import { dmTexts } from '../../dm/texts.ts';
  import { inUnits, type Units } from '../../dm/units.ts';
  import MonsterEditor from './MonsterEditor.svelte';
  import MonsterLibrary from './MonsterLibrary.svelte';

  interface Props {
    place: DmPlace;
    lang: Lang;
  }

  let { place, lang }: Props = $props();
  const d = $derived(dmTexts[lang]);

  /** The SRD's monsters, made into the app's own data by tools/make-srd-monsters.ts. */
  const srd = srdCreatures as Monster[];
  /** The game master's own first, then the SRD's: the list sorts by name either way. */
  const monsters = $derived([...ownMonsters.list, ...srd].sort((a, b) => a.name.localeCompare(b.name, lang)));

  // The own monsters are read when the area opens (and again when it opens another time: another tab may have
  // changed them).
  ownMonsters.load();

  /** For a new or changed monster: the monster it starts from, its text and where Cancel goes. */
  const editing = $derived.by(() => {
    if (place.place === 'monsters') return null;
    const id = place.place === 'edit' ? place.id : place.from;
    const from = id ? monsters.find((m) => m.id === id) : undefined;
    const back = dmHref({ place: 'monsters', id: id ?? null });
    // An SRD monster is written in feet: a copy starts in the units the game master reads, since it stays as typed.
    const text = from ? statBlockText(from) : '';
    const start = from?.source === 'srd' ? inUnits(text, dmSettings.current.units, lang) : text;
    return {
      key: dmHref(place),
      id: place.place === 'edit' && from?.source === 'own' ? from.id : null,
      start,
      back,
      // Until the own monsters are read, one of them can't be found yet: wait rather than start empty.
      waiting: Boolean(id) && !from && !ownMonsters.ready,
      missing: place.place === 'edit' && from?.source !== 'own',
    };
  });
  const subtitle = $derived(
    place.place === 'monsters'
      ? d.monsters
      : `${d.monsters} · ${place.place === 'edit' ? d.changeMonster : d.newMonster}`,
  );
  const unitChoices: { value: Units; label: 'metres' | 'feet' }[] = [
    { value: 'm', label: 'metres' },
    { value: 'ft', label: 'feet' },
  ];
</script>

<header class="top">
  <a class="back" href="#/">← {d.back}</a>
  <div class="who">
    <h1>{d.area}</h1>
    <p>{subtitle}</p>
  </div>
  <div class="units" role="group" aria-label={d.units}>
    <span class="units-label" aria-hidden="true">{d.units}</span>
    <div class="seg">
      {#each unitChoices as choice (choice.value)}
        <button
          type="button"
          aria-pressed={dmSettings.current.units === choice.value}
          onclick={() => dmSettings.set({ units: choice.value })}>{d[choice.label]}</button
        >
      {/each}
    </div>
  </div>
</header>

<main class="page">
  {#if editing}
    {#if editing.waiting}
      <!-- A moment while the own monsters are read. -->
    {:else if editing.missing}
      <p class="missing">{d.noneFound} <a href={editing.back}>{d.monsters}</a></p>
    {:else}
      {#key editing.key}
        <MonsterEditor id={editing.id} start={editing.start} back={editing.back} {d} locale={lang} />
      {/key}
    {/if}
  {:else}
    <MonsterLibrary {monsters} picked={place.place === 'monsters' ? place.id : null} {d} locale={lang} />
  {/if}
</main>

<style>
  /* Like a character's top bar (TopBar.svelte): the way back, where you are, the area's own controls. */
  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.75rem;
    padding: 0.375rem max(1rem, env(safe-area-inset-right), calc((100% - var(--page-max)) / 2 + 1rem)) 0.375rem
      max(1rem, env(safe-area-inset-left), calc((100% - var(--page-max)) / 2 + 1rem));
    border-bottom: var(--bar-edge, 1px solid var(--line));
    background: var(--bar, var(--surface));
    color: var(--on-bar, var(--ink));
  }

  .back {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: var(--on-bar-link, var(--accent));
    font-weight: 500;
    text-decoration: none;
  }

  .who {
    flex: 1;
    min-width: 10rem;
    line-height: 1.2;
  }

  h1 {
    margin: 0;
    font-size: 1.125rem;
    font-weight: 800;
  }

  .who p {
    margin: 0;
    color: var(--on-bar-muted, var(--ink-muted));
    font-size: 0.875rem;
  }

  .units {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .units-label {
    color: var(--on-bar-muted, var(--ink-muted));
    font-size: 0.875rem;
  }

  /* Two buttons that read as one control; the one picked carries the accent. */
  .seg {
    display: flex;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    overflow: hidden;
  }

  .seg button {
    min-width: 4.5rem;
    border: 0;
    border-left: 1px solid var(--line);
    border-radius: 0;
    padding: 0 0.75rem;
    font-weight: 600;
  }

  .seg button:first-child {
    border-left: 0;
  }

  .seg button[aria-pressed='true'] {
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 800;
  }

  .missing {
    margin: 1rem 0;
  }

  .missing a {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: var(--accent);
  }

  .page {
    max-width: var(--page-max);
    margin: 0 auto;
    padding: 0.625rem 1rem 2rem;
  }
</style>
