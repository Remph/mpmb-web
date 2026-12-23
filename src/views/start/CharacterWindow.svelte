<!--
  What the start page's "•••" opens: one character's backup and Delete, away from the slab, where a tap means "play".
  It also names the add-on scripts the character carries.
-->
<script lang="ts">
  import { counted, type Texts } from '../../i18n.ts';
  import Modal from '../../popups/Modal.svelte';
  import type { Session } from '../../session.svelte.ts';
  import { changedText } from '../../start/changed.ts';
  import type { CharacterMeta } from '../../store/characters.ts';

  interface Props {
    session: Session;
    character: CharacterMeta;
    onclose: () => void;
    t: Texts;
  }

  let { session, character, onclose, t }: Props = $props();
  const addOns = $derived(character.addOns.files.length + Number(character.addOns.manual));

  // Closing takes `character` away from this window at once, so both read it first.
  function backUp() {
    const { id } = character;
    onclose();
    void session.backUp([id]);
  }

  function remove() {
    const leaving = character;
    onclose();
    void session.remove(leaving);
  }
</script>

<Modal title={character.name || t.unnamed} onescape={onclose} closeLabel={t.close}>
  {#if character.classes}<p>{character.classes}</p>{/if}
  {#if character.species}<p>{character.species}</p>{/if}
  <p class="small">{changedText(character.updated, t)}</p>
  {#if addOns}<p class="small">{counted(t.addOnCountOne, t.addOnCount, addOns)}</p>{/if}
  {#snippet actions()}
    <button type="button" class="quiet danger" onclick={remove}>{t.delete}</button>
    <button type="button" class="primary" onclick={backUp}>{t.backUp}</button>
  {/snippet}
</Modal>

<style>
  p {
    margin: 0 0 0.25rem;
    overflow-wrap: anywhere;
  }

  .small {
    color: var(--ink-muted);
    font-size: 0.9375rem;
  }
</style>
