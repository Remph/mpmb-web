<!-- MPMB's app.alert: a message with OK, OK/Cancel, Yes/No or Yes/No/Cancel, maybe a check box. -->
<script lang="ts">
  import type { AlertReply, AlertRequest } from '../engine/host.ts';
  import type { Texts } from '../i18n.ts';
  import { alertButtons, escapeAnswer } from './alert-buttons.ts';
  import { cancelAndBack, type Back } from './back.ts';
  import { withoutAcrobatHints } from './labels.ts';
  import Modal from './Modal.svelte';

  interface Props {
    request: AlertRequest;
    back?: Back;
    t: Texts;
    answer: (reply: AlertReply) => void;
  }

  let { request, back, t, answer }: Props = $props();
  // The check box ("don't show again") starts as the script set it.
  // svelte-ignore state_referenced_locally
  let checked = $state(request.checkbox?.value ?? false);

  const buttons = $derived(alertButtons(request.buttons, request.message, t));

  const reply = (n: number) => answer(request.checkbox ? { answer: n, checkboxValue: checked } : { answer: n });
  const cancel = () => reply(escapeAnswer(request.buttons));
</script>

<Modal title={request.title || 'MPMB'} onescape={cancel} closeLabel={t.close} back={cancelAndBack(back, cancel)}>
  <p class="message" lang="en">{withoutAcrobatHints(request.message)}</p>
  {#if request.checkbox}
    <label class="check">
      <input type="checkbox" bind:checked />
      <span lang="en">{request.checkbox.message || t.dontShowAgain}</span>
    </label>
  {/if}
  {#snippet actions()}
    {#each buttons as button (button.answer)}
      <button
        type="button"
        class={{ primary: button.primary, danger: button.danger }}
        onclick={() => reply(button.answer)}
      >
        {button.label}
      </button>
    {/each}
  {/snippet}
</Modal>

<style>
  .message {
    margin: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .check {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: var(--tap);
    margin-top: 0.75rem;
  }

  .check input {
    width: 1.25rem;
    height: 1.25rem;
  }
</style>
