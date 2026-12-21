// The Wild Shape forms of the open character as the play view shows them: MPMB's Wild Shape pages, in the same bar as
// the companions; a form's page shows the beast with the character's own hit points. The form the character is in is
// kept next to the character (the sheet has no box for it); which page is shown belongs to the view, like a companion's.
import { fill } from '../i18n.ts';
import type { Texts } from '../i18n.ts';
import type { OpenCharacter, Session } from '../session.svelte.ts';
import type { CompanionPages } from './companion-pages.svelte.ts';
import { PAGES_LAYOUT_BOOKMARK } from './companions.ts';
import type { Companion } from './companions.ts';
import { readHitPoints, readLimitedFeatures } from './read.ts';
import {
  ADD_FIRST_WILD_SHAPE_PAGE,
  addFormAnswer,
  changeSteps,
  currentForm,
  formAsCompanion,
  formKey,
  formMenu,
  readInForm,
  readWildShapeRules,
  readWildShapes,
  removeFormStep,
  wildShapePrefixes,
  wildShapeUses,
} from './wild-shapes.ts';
import type { Beast, WildShapeForm } from './wild-shapes.ts';

export class FormPages {
  readonly all: WildShapeForm[] = $derived.by(() => readWildShapes(this.open.fields));
  readonly rules = $derived.by(() => readWildShapeRules(this.open.fields));
  private readonly limitedFeatures = $derived.by(() => readLimitedFeatures(this.open.fields));
  readonly uses = $derived.by(() => wildShapeUses(this.limitedFeatures));
  /** The bar's Wild Shape row: with the feature (its uses), or with forms on the sheet. */
  readonly any: boolean = $derived.by(() => this.uses !== null || this.all.length > 0);
  /** The form the character is in. */
  readonly current = $derived.by(() => currentForm(this.all, readInForm(this.open.meta.homebrew?.wildShape)));
  /** key null: the character, chosen by hand. Without a choice, a character in a form shows the form. */
  private showing = $state<{ id: string; key: string | null } | null>(null);
  readonly shownKey: string | null = $derived.by(() => {
    if (this.companions.shownPrefix !== null) return null;
    const key = this.showing?.id === this.open.meta.id ? this.showing.key : this.current && formKey(this.current);
    return key && this.all.some((f) => formKey(f) === key) ? key : null;
  });
  readonly shown: WildShapeForm | null = $derived.by(() => this.all.find((f) => formKey(f) === this.shownKey) ?? null);
  /** The shown form's numbers in a companion's shape, for the companion's cards. */
  readonly shape: Companion | null = $derived.by(() => this.shown && formAsCompanion(this.shown, this.t().formKind));

  // "+ Form": the beasts MPMB's menu offers, read again each time the window opens (an add-on may bring more).
  windowOpen = $state(false);
  adding = $state<string | null>(null);
  private offered = $state<{ id: string; list: Beast[] } | null>(null);
  readonly beasts: Beast[] | null = $derived.by(() =>
    this.offered?.id === this.open.meta.id ? this.offered.list : null,
  );

  constructor(
    private readonly session: () => Session,
    private readonly openNow: () => OpenCharacter,
    private readonly companions: CompanionPages,
    private readonly t: () => Texts,
  ) {}

  private get open(): OpenCharacter {
    return this.openNow();
  }

  show(key: string): void {
    this.companions.hide();
    this.showing = { id: this.open.meta.id, key };
    window.scrollTo({ top: 0 });
  }

  /** The character, picked by hand: no longer the form by default (see shownKey). */
  showCharacter(): void {
    this.showing = { id: this.open.meta.id, key: null };
  }

  /** Spends a use, gives the Temp HP, and remembers the form (2024 rules: you keep your own hit points). */
  async changeInto(form: WildShapeForm): Promise<void> {
    const { uses } = this;
    const used = this.limitedFeatures.find((f) => f.row === uses?.row)?.used ?? 0;
    const steps = changeSteps(uses, used, Number(this.rules?.tempHp) || null, readHitPoints(this.open.fields).temp);
    if (steps.length) await this.session().change(steps);
    await this.session().setInForm({ key: formKey(form), name: form.name });
    this.show(formKey(form));
  }

  async leave(): Promise<void> {
    await this.session().setInForm(null);
    this.showCharacter();
  }

  async remove(form: WildShapeForm): Promise<void> {
    const t = this.t();
    const answer = await this.session().popUps.choose({
      title: t.formRemoveTitle,
      message: fill(t.formRemoveText, { name: form.name }),
      buttons: [
        { value: 'cancel', label: t.cancel },
        { value: 'remove', label: fill(t.formRemove, { name: form.name }), primary: true },
      ],
      cancel: 'cancel',
    });
    if (answer !== 'remove') return;
    if (this.current && formKey(this.current) === formKey(form)) await this.session().setInForm(null);
    this.showCharacter();
    await this.session().change([removeFormStep(form)]);
  }

  async openWindow(): Promise<void> {
    this.windowOpen = true;
    this.offered = null;
    const id = this.open.meta.id;
    const loaded = await this.session().wildShapeOptions();
    if (this.open.meta.id === id) this.offered = { id, list: loaded ?? [] };
  }

  /** Through MPMB's own "Add Wild Shape" menu; the first page comes from its pages layout menu, like a companion's. */
  async add(beast: Beast): Promise<void> {
    this.adding = beast.name;
    try {
      if (!wildShapePrefixes(this.open.fields).length) {
        await this.session().pickBookmark(PAGES_LAYOUT_BOOKMARK, ADD_FIRST_WILD_SHAPE_PAGE);
      }
      const [prefix] = wildShapePrefixes(this.open.fields);
      if (prefix) await this.session().pick(formMenu(prefix), addFormAnswer(beast));
    } finally {
      this.adding = null;
    }
  }
}
