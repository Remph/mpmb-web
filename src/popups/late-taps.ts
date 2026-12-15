// Taps in one of MPMB's dialogs while the worker still works on the last one.
//
// Each element event goes to the worker, which runs MPMB's handler and sends the dialog again. Until that new view
// arrives, the dialog can't be answered (the worker isn't waiting). A player who taps a choice and then OK quickly,
// on a slow iPad, used to lose the OK: the old dialog took it, nothing was sent, and the new one waited forever
// (found by slow mode, companions.spec). Now such taps wait here and go out in order, each as soon as the worker
// waits again, the way Acrobat runs a click after the handler before it has finished.
import type { DialogState } from '../engine/host.ts';

export type DialogAction = { type: 'event'; id: string } | { type: 'close'; result: string };

interface Held {
  action: DialogAction;
  /** What the player changed before this tap and after the one before it. */
  edits: DialogState;
}

export class LateTaps {
  /** The player's changes since the last tap (sent or held). */
  private loose: DialogState = {};
  private held: Held[] = [];

  /** The player changed a value of the dialog (a box, a check, a list). */
  edit(id: string, value: unknown): void {
    this.loose[id] = value;
  }

  /** A tap went out now: what the player changed before it is in its state. */
  sent(): void {
    this.loose = {};
  }

  /** A tap while the worker is busy. After a closing tap nothing more is kept: the dialog is done then. */
  hold(action: DialogAction): void {
    if (this.held.some((h) => h.action.type === 'close')) return;
    this.held.push({ action, edits: this.loose });
    this.loose = {};
  }

  get waiting(): boolean {
    return this.held.length > 0;
  }

  /**
   * The worker's new state with every change the player made since the last tap that went out on top. The worker
   * hasn't seen those yet; without this the new view would wipe them.
   */
  overlay(state: DialogState): DialogState {
    return Object.assign({}, state, ...this.held.map((h) => h.edits), this.loose) as DialogState;
  }

  /**
   * The next held tap to send now that the worker waits again. Taps on elements the new view turned off are
   * dropped, as a tap on a greyed-out button would be; their changes stay in the state.
   */
  next(enabled: Record<string, boolean>): DialogAction | undefined {
    const at = this.held.findIndex((h) => h.action.type === 'close' || enabled[h.action.id] !== false);
    const taken = at === -1 ? this.held : this.held.slice(0, at + 1);
    this.held = at === -1 ? [] : this.held.slice(at + 1);
    // The sent tap's changes (and those of dropped ones) go out in its state; the overlay keeps the later ones.
    this.loose = { ...taken.reduce<DialogState>((all, h) => ({ ...all, ...h.edits }), {}), ...this.loose };
    return at === -1 ? undefined : taken[taken.length - 1]!.action;
  }
}
