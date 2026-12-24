<!--
  "+ Type a name" and the field it opens: characters' names for the campaign's party. Enter or Add takes what is typed
  and waits for the next one; Done takes it too and closes.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import type { DmTexts } from '../../dm/texts.ts';

  interface Props {
    /** The heading beside the button. */
    title: string;
    titleId?: string;
    level?: 'h2' | 'h3';
    d: DmTexts;
    /** The text as typed: one name or several with commas. */
    onadd: (typed: string) => void;
  }

  let { title, titleId, level = 'h2', d, onadd }: Props = $props();

  let typing = $state(false);
  let text = $state('');
  let box: HTMLInputElement | undefined = $state();
  let opener: HTMLButtonElement | undefined = $state();

  /** Also for a button elsewhere that asks for the names. */
  export async function open() {
    typing = true;
    await tick();
    box?.focus();
  }

  function add() {
    if (text.trim()) onadd(text);
    text = '';
    box?.focus();
  }

  /** Takes a name that was typed but not added yet; whether there was one. */
  export function takeTyped(): boolean {
    if (!text.trim()) return false;
    add();
    return true;
  }

  async function finish() {
    if (text.trim()) onadd(text);
    text = '';
    typing = false;
    await tick();
    opener?.focus();
  }
</script>

<div class="head">
  <svelte:element this={level} id={titleId} class="heading">{title}</svelte:element>
  {#if !typing}
    <button type="button" class="add plus" bind:this={opener} onclick={open}>{d.typeName}</button>
  {/if}
</div>
{#if typing}
  <form
    onsubmit={(event) => {
      event.preventDefault();
      add();
    }}
  >
    <label>
      <span>{d.namesField}</span>
      <input bind:this={box} bind:value={text} autocomplete="off" spellcheck="false" enterkeyhint="done" />
    </label>
    <button type="submit">{d.addNames}</button>
    <button type="button" onclick={finish}>{d.done}</button>
  </form>
{/if}

<style>
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    min-height: var(--tap);
  }

  .heading {
    min-width: 0;
    margin: 0;
    font-size: 1rem;
    font-weight: 800;
    overflow-wrap: anywhere;
  }

  .add {
    flex: none;
  }

  form {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 0.5rem;
    margin-bottom: 0.5rem;
  }

  label {
    display: grid;
    flex: 1;
    min-width: 12rem;
    gap: 0.25rem;
  }

  label span {
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 600;
  }

  input {
    width: 100%;
    min-width: 0;
    min-height: var(--tap);
    padding: 0 0.625rem;
    border: 1px solid var(--line);
    border-radius: 0.5rem;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 1rem;
  }
</style>
