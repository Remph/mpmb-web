<!--
  MPMB's custom dialogs (app.execDialog). The worker runs the dialog's handlers; this draws the
  description with the state it sent, keeps the player's input, and sends it back with each event.
-->
<script lang="ts">
  import type { DialogElement, DialogReply, DialogState, DialogView } from '../engine/host.ts';
  import type { Texts } from '../i18n.ts';
  import { cancelAndBack, type Back } from './back.ts';
  import { findCloser } from './closer.ts';
  import { frameDialog, takeReminders } from './frame.ts';
  import DialogItem from './DialogItem.svelte';
  import { alignTables } from './tables.ts';
  import Modal from './Modal.svelte';
  import { LateTaps, type DialogAction } from './late-taps.ts';

  interface Props {
    view: DialogView;
    /** Whether the worker waits for an answer now (not while it runs the last event's handler). */
    waiting: boolean;
    back?: Back;
    t: Texts;
    answer: (reply: DialogReply) => void;
  }

  let { view, waiting, back, t, answer }: Props = $props();

  // The player's input lives here between events; each new view from the worker replaces it.
  const radioGroups = $derived.by(() => {
    const groups: Record<string, string[]> = {};
    const walk = (elements: DialogElement[] = []) =>
      elements.forEach((e) => {
        if (e.type === 'radio' && e.item_id) (groups[String(e.group_id ?? '')] ??= []).push(e.item_id);
        walk(e.elements);
      });
    walk(view.description.elements);
    return groups;
  });

  /**
   * One radio button per group is on. MPMB sometimes loads two (the units dialog loads "dot" and
   * "comma" both on for a metric sheet with a dot) and its commit reads the first, so the first wins.
   */
  const oneRadioPerGroup = (state: DialogState): DialogState => {
    const out = structuredClone(state);
    Object.values(radioGroups).forEach((ids) => {
      const on = ids.filter((id) => out[id] === true);
      on.slice(1).forEach((id) => (out[id] = false));
    });
    return out;
  };

  /**
   * MPMB's reminders ("from Rogue") in the language question's boxes, taken out the first time they show: the box
   * starts empty with the reminder as its placeholder (frame.ts). Kept across the dialog's views.
   */
  let reminders: Record<string, string> = {};

  /** Taps while the worker still works on the last one: they go out when it waits again (late-taps.ts). */
  const late = new LateTaps();

  // The player's input lives here between events; each new view from the worker replaces it, keeping what the player
  // changed after the last tap went out.
  let input: DialogState = $state({});
  $effect.pre(() => {
    const next = oneRadioPerGroup(view.state);
    const found = takeReminders(view.description, next);
    reminders = { ...reminders, ...found };
    // A box still holding MPMB's reminder shows empty; sent back empty, MPMB keeps the reminder (as in Acrobat).
    Object.keys(reminders).forEach((id) => {
      if (next[id] === reminders[id]) next[id] = '';
    });
    input = late.overlay(next);
  });

  // The worker waits again: the oldest held tap goes out, with the state as the player sees it now.
  $effect(() => {
    if (!waiting || !late.waiting) return;
    const action = late.next(view.enabled);
    if (action) send(action);
  });

  /** MPMB's window in the app's frame, with the app's own words for the windows it knows. */
  const framed = $derived(frameDialog(view.description, input, reminders, t));
  const closer = $derived(findCloser(framed.elements));

  const set = (id: string, value: unknown) => {
    input[id] = value;
    late.edit(id, value);
  };
  const current = (): DialogState => $state.snapshot(input);
  const send = (action: DialogAction) => {
    late.sent();
    answer({ ...action, state: current() });
  };
  /** A tap goes out at once if the worker waits for one and nothing older is held, else it waits its turn. */
  const tap = (action: DialogAction) => {
    if (waiting && !late.waiting) send(action);
    else late.hold(action);
  };
  const onevent = (id: string) => tap({ type: 'event', id });
  const onclose = (result: string) => tap({ type: 'close', result });
  const cancel = () => onclose('cancel');
</script>

<Modal
  eyebrow={framed.eyebrow}
  title={framed.title}
  sub={framed.sub}
  widest={framed.kind === 'frame'}
  wide={framed.kind !== 'frame'}
  onescape={cancel}
  closeLabel={t.close}
  back={cancelAndBack(back, cancel)}
>
  <!-- MPMB's texts are English; the windows the app words itself are in the player's language. -->
  <div class="dialog" lang={framed.kind === 'frame' ? 'en' : undefined} aria-busy={!waiting} {@attach alignTables}>
    {#each framed.elements as element, i (i)}
      <DialogItem {element} state={input} {view} {radioGroups} {t} {set} {onevent} {onclose} skip={closer} />
    {/each}
  </div>
  {#snippet actions()}
    {#if closer}
      <DialogItem element={closer} state={input} {view} {radioGroups} {t} {set} {onevent} {onclose} />
    {/if}
  {/snippet}
</Modal>

<style>
  .dialog {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    /* Acrobat's dialog font is small; this keeps MPMB's wide tables closer to their intended size. */
    font-size: 0.9375rem;
  }
</style>
