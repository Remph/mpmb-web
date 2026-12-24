<!--
  The game master's add-on scripts: the files whose magic items bring their text when they are handed out. A file counts
  as soon as it is added; under the files stands what MPMB found in them. Scripts the characters in this browser carry
  can be taken over with one tap.
-->
<script lang="ts">
  import { fileTitle, sameScript, scriptName } from '../../build/add-ons.ts';
  import { dmItems } from '../../dm/items.svelte.ts';
  import type { DmTexts } from '../../dm/texts.ts';
  import { counted, fill, type Texts } from '../../i18n.ts';
  import Modal from '../../popups/Modal.svelte';
  import type { OtherScript } from '../../session/types.ts';

  interface Props {
    onclose: () => void;
    d: DmTexts;
    t: Texts;
  }

  let { onclose, d, t }: Props = $props();
  let elsewhere: OtherScript[] = $state.raw([]);
  let problem = $state('');
  let input: HTMLInputElement | undefined = $state();

  void dmItems.need();
  void dmItems
    .elsewhere()
    .then((scripts) => (elsewhere = scripts))
    .catch(() => undefined);

  const offered = $derived(
    elsewhere.filter(
      (other) => !dmItems.scripts.some((one) => one.text === other.text || sameScript(one.text, other.text)),
    ),
  );
  /** What MPMB found in all of them together. */
  const foundLine = $derived.by(() => {
    if (!dmItems.items || !dmItems.scripts.length) return '';
    const names = dmItems.items.filter((item) => item.added).map((item) => item.name);
    if (!names.length) return d.scriptsFoundNone;
    return counted(d.scriptsFoundOne, d.scriptsFoundMany, names.length, { names: names.join(', ') });
  });

  async function add(files: readonly { name: string; text: string }[]): Promise<void> {
    problem = '';
    if (!(await dmItems.add(files))) problem = d.saveFailed;
  }

  async function remove(id: string): Promise<void> {
    problem = '';
    if (!(await dmItems.remove(id))) problem = d.saveFailed;
  }

  async function picked(): Promise<void> {
    const files = [...(input?.files ?? [])];
    const read = await Promise.all(
      files.map(async (file) => ({ name: file.name, text: await file.text().catch(() => null) })),
    );
    // Emptied, or picking the same file again would change nothing.
    if (input) input.value = '';
    const good = read.flatMap(({ name, text }) => (text === null ? [] : [{ name, text }]));
    if (good.length) await add(good);
    const unread = read.filter(({ text }) => text === null);
    if (unread.length) problem = unread.map(({ name }) => fill(d.scriptUnread, { name })).join(' ');
  }
</script>

<Modal title={d.scripts} onescape={onclose} closeLabel={d.close}>
  <p>{d.scriptsIntro}</p>
  <ul>
    {#each dmItems.scripts as script (script.id)}
      <li>
        <span class="what">
          <b>{script.name}</b>
          {#if dmItems.broken.includes(script.id)}<small class="bad">{d.scriptBroken}</small>{/if}
        </span>
        <button
          type="button"
          class="boxed out"
          aria-label={fill(d.removeNamed, { name: script.name })}
          onclick={() => void remove(script.id)}
        >
          ×
        </button>
      </li>
    {:else}
      <li class="hint">{d.scriptsEmpty}</li>
    {/each}
  </ul>
  <button type="button" class="flush" onclick={() => input?.click()}>{d.scriptAdd}</button>
  <input
    bind:this={input}
    class="hidden"
    type="file"
    multiple
    accept=".js,text/javascript"
    tabindex="-1"
    aria-hidden="true"
    onchange={() => void picked()}
  />
  <p class="hint" role="status">
    {#if dmItems.reading}{d.itemsReading}{:else if dmItems.failed}{d.itemsFailed}{:else}{foundLine}{/if}
  </p>
  {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
  {#if offered.length}
    <h3>{d.scriptsElsewhere}</h3>
    <ul>
      {#each offered as other (other.owner + other.key)}
        {const name = $derived(scriptName(other.text) ?? fileTitle(other.key))}
        <li>
          <span class="what">
            <b>{name}</b>
            <small>{fill(d.scriptIn, { name: other.owner })}</small>
          </span>
          <button type="button" onclick={() => void add([{ name, text: other.text }])}>{d.scriptTake}</button>
        </li>
      {/each}
    </ul>
  {/if}
  <p class="hint">{d.scriptsTrust} {d.scriptsKept}</p>
</Modal>

<style>
  p {
    margin: 0 0 0.75rem;
  }

  ul {
    margin: 0 0 0.25rem;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    min-height: 3.25rem;
    border-top: 1px solid var(--line);
  }

  li button {
    flex: none;
  }

  .what {
    display: grid;
    min-width: 0;
    padding: 0.25rem 0;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  small,
  .hint {
    color: var(--ink-muted);
    font-size: 0.875rem;
  }

  .bad,
  .problem {
    color: var(--danger);
    font-weight: 700;
  }

  .out {
    border-color: transparent;
    background: none;
    color: var(--ink-muted);
    font-size: 1.25rem;
  }

  h3 {
    margin: 1rem 0 0.25rem;
    color: var(--ink-muted);
    font-size: 0.875rem;
    font-weight: 700;
  }

  .hint:empty {
    margin: 0;
  }

  .hidden {
    display: none;
  }
</style>
