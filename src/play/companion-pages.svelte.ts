// The companion pages of the open character as the play view shows them: which page is on screen, which companions
// are gone at 0 HP, and adding or casting one again through MPMB's own menus. Which page is shown belongs to the view
// and the character on it; it isn't saved.
import type { CompanionCreature, CompanionTemplate } from '../engine/companion-options.ts';
import type { OpenCharacter, Session } from '../session.svelte.ts';
import {
  ADD_COMPANION_PAGE,
  ADD_FIRST_COMPANION_PAGE,
  addedPage,
  companionMenu,
  goneSpell,
  isEmptyCompanion,
  PAGES_LAYOUT_BOOKMARK,
  readCompanions,
  stillShown,
  summonEdits,
} from './companions.ts';
import type { Companion } from './companions.ts';
import { readSpellSlots } from './read.ts';
import { typing } from '../typed.svelte.ts';

export class CompanionPages {
  private readonly all: Companion[] = $derived.by(() => readCompanions(this.open.fields));
  private showing = $state<{ id: string; prefix: string } | null>(null);
  readonly shownPrefix: string | null = $derived.by(() =>
    this.showing?.id === this.open.meta.id
      ? stillShown(
          this.all.map((c) => c.prefix),
          this.showing.prefix,
        )
      : null,
  );
  /** The companion on screen, or null for the character (or a Wild Shape form). */
  readonly shown: Companion | null = $derived.by(() => this.all.find((c) => c.prefix === this.shownPrefix) ?? null);
  /** MPMB starts every sheet with an empty companion page: the bar lists empty pages only while one is shown. */
  readonly listed: Companion[] = $derived.by(() =>
    this.all.filter((c) => !isEmptyCompanion(c) || c.prefix === this.shownPrefix),
  );

  // "+ Companion" and "Cast … again" open one window. What it offers comes from the sheet's
  // lists, so it is read again each time it opens: an add-on script added since may bring new creatures. The
  // templates also tell which companions come from a spell, and so are gone at 0 HP.
  private options = $state<{ id: string; templates: CompanionTemplate[] } | null>(null);
  private loading = false;
  window = $state<{ page: Companion | null } | null>(null);
  readonly templates: CompanionTemplate[] | null = $derived.by(() =>
    this.options?.id === this.open.meta.id ? this.options.templates : null,
  );
  private readonly spells: Map<string, string> = $derived.by(
    () => new Map((this.templates ?? []).flatMap((tpl) => (tpl.spell === null ? [] : [[tpl.key, tpl.spell] as const]))),
  );
  /** The pages of companions that are gone. */
  readonly gone: string[] = $derived.by(() =>
    this.all.filter((c) => goneSpell(c, this.spells) !== null).map((c) => c.prefix),
  );
  readonly highestSlot: number = $derived.by(() =>
    Math.max(0, ...readSpellSlots(this.open.fields).map((slots) => slots.level)),
  );

  constructor(
    private readonly session: () => Session,
    private readonly openNow: () => OpenCharacter,
  ) {
    // A page made from a template needs them to show whether it is gone, before any window opens.
    $effect(() => {
      if (this.open.status === 'opening' || this.templates !== null || this.loading) return;
      if (this.all.some((c) => c.template !== '')) void this.load();
    });
  }

  private get open(): OpenCharacter {
    return this.openNow();
  }

  show(prefix: string): void {
    this.leave();
    this.showing = { id: this.open.meta.id, prefix };
    window.scrollTo({ top: 0 });
  }

  /** Back to the character's own page (or a form's). */
  hide(): void {
    this.leave();
    this.showing = null;
  }

  /** A name or note typed last belongs to the page still shown: on an iPad a tap on a button doesn't leave its box. */
  private leave(): void {
    typing.flush();
  }

  /** The spell that brings a companion back when it disappeared at 0 HP; null while it is there. */
  goneSpell(companion: Companion): string | null {
    return goneSpell(companion, this.spells);
  }

  private async load(): Promise<void> {
    const id = this.open.meta.id;
    this.loading = true;
    try {
      const loaded = await this.session().companionOptions();
      if (this.open.meta.id === id) this.options = { id, templates: loaded ?? [] };
    } finally {
      this.loading = false;
    }
  }

  openWindow(page: Companion | null): void {
    this.window = { page };
    void this.load();
  }

  /**
   * A page for a new companion: an empty one if the sheet has one (MPMB makes one with every new sheet), else
   * MPMB's "Add extra companion page" on the last page's menu (or MPMB's pages layout menu, with no page left).
   */
  private async addPage(): Promise<string | null> {
    const empty = this.all.find(isEmptyCompanion);
    if (empty) return empty.prefix;
    const before = this.all.map((c) => c.prefix);
    const last = before[before.length - 1];
    await (last
      ? this.session().pick(companionMenu(last), ADD_COMPANION_PAGE)
      : this.session().pickBookmark(PAGES_LAYOUT_BOOKMARK, ADD_FIRST_COMPANION_PAGE));
    return addedPage(
      before,
      readCompanions(this.open.fields).map((c) => c.prefix),
    );
  }

  async addEmptyPage(): Promise<void> {
    this.window = null;
    const prefix = await this.addPage();
    if (prefix) this.show(prefix);
  }

  /**
   * The window's pick through MPMB's own Companion Options menu, as the player would pick it there; casting
   * again first empties the page (see summonEdits). MPMB then asks what it asks, like the creature type.
   */
  async summon(creature: CompanionCreature, level: number | null): Promise<void> {
    const page = this.window?.page ?? null;
    this.window = null;
    const prefix = page?.prefix ?? (await this.addPage());
    if (!prefix) return;
    this.show(prefix);
    const edits = summonEdits(prefix, level, page !== null && !isEmptyCompanion(page));
    if (edits.length) await this.session().change(edits);
    await this.session().pick(companionMenu(prefix), creature.answer);
  }
}
