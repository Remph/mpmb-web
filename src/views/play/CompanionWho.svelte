<!--
  Who a companion is: its name, which can be changed in place, its creature, and MPMB's own Companion Options menu, which
  adds a creature, changes it, resets the page or removes it. Without a name the creature's stands there, here and in the
  lists, so emptying the box gives that one back. A page without a creature keeps its last name.
-->
<script lang="ts">
  import { tick, untrack } from 'svelte';
  import type { Texts } from '../../i18n.ts';
  import { companionFields, companionLabel, companionMenu, isEmptyCompanion } from '../../play/companions.ts';
  import type { Companion } from '../../play/companions.ts';
  import type { Step } from '../../session.svelte.ts';
  import { savesTyped, typing } from '../../typed.svelte.ts';

  interface Props {
    /** One companion for as long as this is on the page: another one gets its own (a {#key} around it). */
    companion: Companion;
    disabled: boolean;
    change: (steps: Step[]) => void;
    t: Texts;
  }

  let { companion, disabled, change, t }: Props = $props();

  // Kept from the start: `companion` can already be the next one while this one's box goes away.
  const prefix = untrack(() => companion.prefix);

  const empty = $derived(isEmptyCompanion(companion));
  /** Under the name: "Sprite · Familiar · Tiny Fey". */
  const subtitle = $derived(
    [
      companion.name ? companion.creature : '',
      companion.kind,
      [companion.size, companion.creatureType].filter(Boolean).join(' '),
    ]
      .filter(Boolean)
      .join(' · '),
  );

  let naming = $state(false);
  let box: HTMLInputElement | undefined = $state();
  let button: HTMLButtonElement | undefined = $state();

  async function rename() {
    naming = true;
    await tick();
    box?.select();
  }

  async function done() {
    naming = false;
    await tick();
    button?.focus();
  }

  function save(text: string) {
    const name = text.trim();
    // A page typed in by hand can have no creature. Without its name too it counts as an empty page: it left the lists,
    // and the next new companion was written over it. So it keeps the name it has.
    if (companion.prefix !== prefix || name === companion.name || (!name && !companion.creature)) return;
    change([{ edit: companionFields(prefix).name, text: name }]);
  }

  function options() {
    // The menu can empty the page: a name typed last goes in before it, not after. On an iPad this tap doesn't leave the box.
    typing.flush();
    naming = false;
    change([{ click: companionMenu(prefix), menuTitle: t.companionMenuTitle }]);
  }
</script>

<section class="panel" aria-labelledby="companion-name">
  {#if naming}
    <form
      onsubmit={(event) => {
        event.preventDefault();
        void done();
      }}
    >
      <label id="companion-name" for="companion-name-box">{t.companionName}</label>
      <input
        id="companion-name-box"
        type="text"
        autocomplete="off"
        placeholder={companion.creature || companion.name}
        {disabled}
        bind:this={box}
        {@attach savesTyped(() => companion.name, save)}
      />
      <button type="submit" class="primary">{t.notesDone}</button>
    </form>
  {:else}
    <h2 id="companion-name">{companionLabel(companion) || t.companionEmptyPage}</h2>
  {/if}
  {#if subtitle}<p class="muted">{subtitle}</p>{/if}
  {#if companion.alignment}<p class="muted">{companion.alignment}</p>{/if}
  {#if empty}<p>{t.companionEmpty}</p>{/if}
  <div class="buttons">
    <button type="button" class={[{ primary: empty }]} {disabled} onclick={options}>{t.companionOptions}</button>
    {#if !empty && !naming}
      <button type="button" {disabled} bind:this={button} onclick={rename}>
        {companion.name ? t.companionRename : t.companionGiveName}
      </button>
    {/if}
  </div>
</section>

<style>
  section {
    margin-bottom: 0.625rem;
  }

  h2 {
    margin: 0;
    font-size: 1.375rem;
    font-weight: 800;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }

  p {
    margin: 0.25rem 0 0;
  }

  .muted {
    color: var(--ink-muted);
  }

  form {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 0.25rem 0.5rem;
    margin-bottom: 0.5rem;
  }

  label {
    grid-column: 1 / -1;
    font-weight: 700;
  }

  input {
    min-width: 0;
    min-height: var(--tap);
    padding: 0.5rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--paper);
    color: var(--ink);
    font: inherit;
    font-weight: 700;
  }

  .buttons {
    display: flex;
    flex-wrap: wrap;
    margin-top: 0.75rem;
  }

  .buttons button {
    flex: 1 1 auto;
    padding: 0 0.5rem;
  }
</style>
