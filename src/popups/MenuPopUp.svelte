<!--
  MPMB's pop-up menus (app.popUpMenuEx). Acrobat shows them as a context menu with fly-out submenus;
  on touch screens that needs hovering, so here a submenu opens in place, with a way back to the menu above it.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import type { MenuItem } from '../engine/host.ts';
  import type { Texts } from '../i18n.ts';
  import { backTo, cancelAndBack, type Back } from './back.ts';
  import Modal from './Modal.svelte';

  interface Props {
    items: MenuItem[];
    /** What the menu is about; MPMB's menus have no title of their own. */
    title?: string | null;
    /** The arrow to the menu this one was opened from. A submenu's then leads one step up, instead of its Back button. */
    back?: Back;
    t: Texts;
    answer: (picked: string | null) => void;
  }

  let { items, title = null, back, t, answer }: Props = $props();
  /** The submenus opened so far. Raw: the way up looks for the very item in the menu above. */
  let path: MenuItem[] = $state.raw([]);

  const shown = $derived.by(() => {
    const at = path[path.length - 1];
    return at ? [at.oSubMenu ?? []].flat() : items;
  });
  const titleAt = (depth: number): string => (depth ? (path[depth - 1]?.cName ?? '') : title || t.menuTitle);
  const cancel = () => answer(null);
  let list: HTMLUListElement | undefined = $state();

  /** Acrobat's separator line is an item named "-". */
  const isSeparator = (item: MenuItem) => item.cName === '-';

  function pick(item: MenuItem) {
    if (item.oSubMenu) path = [...path, item];
    else answer(item.cReturn ?? item.cName);
  }

  /** Back in the menu above, the submenu's entry has the focus and is on screen. */
  async function up() {
    const from = path.at(-1);
    path = path.slice(0, -1);
    await tick();
    const at = from ? shown.indexOf(from) : -1;
    list?.children[at]?.querySelector('button')?.focus();
  }

  const arrow = $derived.by(() => {
    if (!back || !path.length) return cancelAndBack(back, cancel);
    return backTo(titleAt(path.length - 1), () => void up(), t);
  });
</script>

<!-- No Cancel button: the X in the corner answers "nothing picked", as Escape does. -->
{#snippet oneUp()}
  <button type="button" onclick={up}>{t.back}</button>
{/snippet}

<Modal
  title={titleAt(path.length)}
  onescape={cancel}
  closeLabel={t.close}
  back={arrow}
  actions={path.length && !back ? oneUp : undefined}
>
  <ul role="menu" bind:this={list}>
    {#each shown as item, i (i)}
      {#if isSeparator(item)}
        <li role="separator"></li>
      {:else}
        <li role="none">
          <button type="button" role="menuitem" disabled={item.bEnabled === false} onclick={() => pick(item)}>
            <span class="mark">{item.bMarked ? '✓' : ''}</span>
            <span class="name" lang="en">{item.cName}</span>
            {#if item.oSubMenu}<span class="more" aria-hidden="true">›</span>{/if}
          </button>
        </li>
      {/if}
    {/each}
  </ul>
</Modal>

<style>
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  li[role='separator'] {
    border-top: 1px solid var(--line);
    margin: 0.25rem 0;
  }

  button[role='menuitem'] {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    min-height: var(--tap);
    padding: 0.25rem 0.5rem;
    border: 0;
    border-radius: 0.375rem;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  button[role='menuitem']:not(:disabled):hover,
  button[role='menuitem']:focus-visible {
    background: var(--hover);
  }

  button[role='menuitem']:disabled {
    color: var(--ink-muted);
    cursor: default;
  }

  .mark {
    width: 1rem;
    flex: none;
  }

  .name {
    flex: 1;
  }

  .more {
    font-size: 1.25rem;
    color: var(--ink-muted);
  }
</style>
