<!--
  Where the face is in the portrait: the start page shows only a part of a photo and keeps this spot in view. The
  player taps the face, or moves the spot with the two sliders; the small slab shows what comes of it.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { Texts } from '../../i18n.ts';
  import { DEFAULT_FACE, type Face } from '../../play/pictures.ts';
  import Modal from '../../popups/Modal.svelte';
  import SlabPicture from '../start/SlabPicture.svelte';

  interface Props {
    src: string;
    face: Face | undefined;
    onsave: (face: Face) => void;
    onclose: () => void;
    t: Texts;
  }

  let { src, face, onsave, onclose, t }: Props = $props();
  // Starts from the stored spot; from here on the window's own, until Save.
  let at = $state(untrack(() => ({ ...(face ?? DEFAULT_FACE) })));

  function pick(event: MouseEvent) {
    // A key's click has no place on the picture; the sliders are there for the keyboard.
    if (event.detail === 0) return;
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const share = (value: number) => Math.min(1, Math.max(0, Math.round(value * 100) / 100));
    at = { x: share((event.clientX - box.left) / box.width), y: share((event.clientY - box.top) / box.height) };
  }

  function save() {
    onsave({ ...at });
    onclose();
  }
</script>

<Modal title={t.faceTitle} onescape={onclose} closeLabel={t.close}>
  <p>{t.faceLead}</p>
  <div class="both">
    <button type="button" class="boxed portrait" aria-label={t.facePick} onclick={pick}>
      <img {src} alt="" draggable="false" />
      <span class="spot" style:left="{at.x * 100}%" style:top="{at.y * 100}%"></span>
    </button>
    <div class="side">
      <label>
        {t.faceAcross}
        <input type="range" min="0" max="1" step="0.01" bind:value={at.x} />
      </label>
      <label>
        {t.faceDown}
        <input type="range" min="0" max="1" step="0.01" bind:value={at.y} />
      </label>
      <span class="label">{t.facePreview}</span>
      <div class="preview" aria-hidden="true"><SlabPicture {src} face={at} kind="photo" /></div>
    </div>
  </div>
  {#snippet actions()}
    <button type="button" onclick={onclose}>{t.cancel}</button>
    <button type="button" class="primary" onclick={save}>{t.faceSave}</button>
  {/snippet}
</Modal>

<style>
  p {
    margin: 0 0 0.75rem;
  }

  .both {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 1rem;
    align-items: start;
  }

  .portrait {
    position: relative;
    justify-self: center;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: none;
    cursor: crosshair;
  }

  /* It is aimed at: the press must not move it under the finger. */
  .portrait:active {
    transform: none !important;
  }

  .portrait img {
    display: block;
    max-width: 100%;
    max-height: 45svh;
  }

  .spot {
    position: absolute;
    width: 3rem;
    height: 3rem;
    border: 3px solid var(--on-fill);
    border-radius: 50%;
    box-shadow:
      0 0 0 2px rgb(0 0 0 / 0.6),
      inset 0 0 0 2px rgb(0 0 0 / 0.6);
    transform: translate(-50%, -50%);
    pointer-events: none;
  }

  .side {
    display: grid;
    gap: 0.5rem;
  }

  label,
  .label {
    display: grid;
    font-size: 0.9375rem;
  }

  input {
    width: 100%;
    min-height: var(--tap);
    margin: 0;
  }

  /* Cut like a slab on the start page, with its colour rising where the text stands. */
  .preview {
    --slant: 1.75rem;
    --scrim: linear-gradient(0deg, var(--fill) 30%, transparent 66%);
    position: relative;
    height: 10rem;
    max-width: 12rem;
    background: var(--fill);
    clip-path: polygon(var(--slant) 0, 100% 0, calc(100% - var(--slant)) 100%, 0 100%);
  }
</style>
