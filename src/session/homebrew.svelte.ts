// What the app keeps next to the open character and never writes into a PDF: what the house rules remember, effects, the
// Wild Shape form, marks on rolls, and the attack rows' choices that MPMB would otherwise set again.
import { readWeaponMarks, withDouble, withWeaponMark } from '../play/edge.ts';
import type { Edge, WeaponMark } from '../play/edge.ts';
import { readHidden, withHidden } from '../play/action-edit.ts';
import type { ActionKind } from '../play/action-edit.ts';
import { movedChoices, movePresses } from '../play/attack-edit.ts';
import { readChoices, setupSteps, withChoice } from '../play/attack-setup.ts';
import type { AttackSetup } from '../play/attack-setup.ts';
import { copyHomebrew } from '../store/characters.ts';
import type { RuleValues } from '../homebrew/rules.ts';
import type { CharacterHomebrew } from '../store/characters.ts';
import type { Effect } from '../play/effects.ts';
import type { Face } from '../play/pictures.ts';
import type { InForm } from '../play/wild-shapes.ts';
import { readOnly } from './types.ts';
import { SessionSheet } from './sheet.ts';

export abstract class SessionHomebrew extends SessionSheet {
  /**
   * What a house rule remembers for the open character, by the name the rule gave it (src/homebrew/rules.ts). Not a
   * sheet field, so MPMB's scripts never see it: it goes straight into the character's list entry, which backups carry
   * along.
   */
  setRuleValue<Name extends keyof RuleValues>(name: Name, value: RuleValues[Name]): Promise<void> {
    return this.setHomebrew({ [name]: value });
  }

  /** The open character's effects (src/play/effects.ts), kept like the house rules' values. */
  setEffects(effects: Effect[], acEdge?: Edge): Promise<void> {
    // With the "attacks against you" mark when an effect changed it: one write, so neither undoes the other.
    const edge = acEdge === undefined ? {} : { acEdge: acEdge || undefined };
    return this.setHomebrew({ ...copyHomebrew({ effects }), ...edge });
  }

  /** The Wild Shape form the open character is in (src/play/wild-shapes.ts); null when in none. */
  setInForm(form: InForm | null): Promise<void> {
    return this.setHomebrew({ wildShape: form ? { ...form } : undefined });
  }

  /** Advantage or disadvantage on attack rolls against the open character; '' for neither. */
  setAcEdge(edge: '' | 'adv' | 'dis'): Promise<void> {
    return this.setHomebrew({ acEdge: edge || undefined });
  }

  /** Marks or unmarks a roll's advantage or disadvantage as double (house rule, src/play/edge.ts). */
  setDoubleEdge(boxes: string, edge: Edge, double: boolean): Promise<void> {
    const marks = withDouble(this.current?.meta.homebrew?.doubleEdges ?? {}, boxes, edge, double);
    return this.setHomebrew({ doubleEdges: Object.keys(marks).length ? marks : undefined });
  }

  /** Marks one weapon's attack rolls only, or takes its own mark away (null): it follows the one for all attacks. */
  setWeaponEdge(weapon: string, mark: WeaponMark | null): Promise<void> {
    const marks = withWeaponMark(readWeaponMarks(this.current?.meta.homebrew?.weaponEdges), weapon, mark);
    return this.setHomebrew({ weaponEdges: Object.keys(marks).length ? marks : undefined });
  }

  /** Where the face is in the open character's portrait: the start page keeps that spot in view. */
  async setFace(face: Face): Promise<void> {
    // Another device can take the character over while the window with the portrait is open.
    if (this.current && readOnly(this.current.status)) return;
    await this.setHomebrew({ face: { ...face } });
  }

  /** Hides an action row MPMB filled from the Actions card, or shows it again (src/play/action-edit.ts). */
  setActionHidden(kind: ActionKind, text: string, hide: boolean): Promise<void> {
    const hidden = withHidden(readHidden(this.current?.meta.homebrew?.hiddenActions), kind, text, hide);
    return this.setHomebrew({ hiddenActions: hidden.length ? hidden : undefined });
  }

  /**
   * Sets an attack row's proficiency or ability, as the PDF's two boxes in front of the row do, and
   * remembers it: MPMB sets the boxes again when it recalculates the weapons (src/play/attack-setup.ts).
   */
  async setAttackSetup(row: number, set: Partial<AttackSetup>): Promise<void> {
    const open = this.current;
    if (!open || readOnly(open.status)) return;
    const steps = setupSteps(open.fields, row, set);
    const choices = withChoice(open.fields, readChoices(open.meta.homebrew?.attackChoices), row, set);
    await this.setHomebrew({ attackChoices: choices });
    await this.change(steps);
  }

  /**
   * Moves an attack row to another row with MPMB's own Move up/down (the Attacks card's Edit mode,
   * src/play/attack-edit.ts), one press per row passed; the player's proficiency and ability choices go along.
   */
  async moveAttack(from: number, to: number): Promise<void> {
    const open = this.current;
    if (!open || readOnly(open.status) || from === to) return;
    await this.setHomebrew({ attackChoices: movedChoices(readChoices(open.meta.homebrew?.attackChoices), from, to) });
    await Promise.all(movePresses(from, to).map((press) => this.pick(press.field, press.answer)));
  }

  /** The open character's campaign (its Lager, what is handed out to it); synced with the character. */
  async setCampaign(campaign: number | 'none'): Promise<void> {
    const open = this.current;
    if (!open || readOnly(open.status) || !this.store || !this.tabLock.holds(open.meta.id)) return;
    if (open.meta.campaign === campaign) return;
    open.meta = { ...open.meta, updated: new Date().toISOString(), campaign };
    await this.store.putMeta($state.snapshot(open.meta));
    this.sync.changed();
    void this.lager.refresh();
    await this.refresh();
  }

  private async setHomebrew(values: CharacterHomebrew): Promise<void> {
    const open = this.current;
    if (!open || !this.store || !this.tabLock.holds(open.meta.id)) return;
    // A change like any other: the list moves it up, and a backup restore's "older than here" sees it.
    const updated = new Date().toISOString();
    const homebrew = copyHomebrew({ ...open.meta.homebrew, ...values });
    open.meta = { ...open.meta, updated, homebrew };
    await this.store.putMeta($state.snapshot(open.meta));
    this.sync.changed();
    await this.refresh();
  }
}
