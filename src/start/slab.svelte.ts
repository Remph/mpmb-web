// What a big and a small slab of the start page both need to know of their character: the picture and its kind, whether
// it is opening, and where sync stands with it.
import { fill, type Texts } from '../i18n.ts';
import { pictureKind, SAFE_PICTURE, type PictureKind } from '../play/pictures.ts';
import type { Session } from '../session.svelte.ts';
import type { CharacterMeta } from '../store/characters.ts';
import { keepPicture, pictureRead } from './portrait.ts';

/** Made while a component starts: it reads the full picture in an effect. */
export class Slab {
  readonly #session: Session;
  readonly #character: () => CharacterMeta;
  readonly #t: () => Texts;
  #full = $state<{ thumb: string; src: string } | null>(null);
  #measured = $state<{ thumb: string; kind: PictureKind } | null>(null);

  constructor(session: Session, character: () => CharacterMeta, t: () => Texts) {
    this.#session = session;
    this.#character = character;
    this.#t = t;
    $effect(() => {
      const [id, small] = [character().id, this.#thumb];
      if (small) void Promise.all([this.#measure(small), this.#sharpen(id, small)]).catch(() => undefined);
    });
  }

  readonly #thumb = $derived.by(() => {
    const { portrait } = this.#character();
    return portrait && SAFE_PICTURE.test(portrait) ? portrait : '';
  });

  readonly name = $derived.by(() => this.#character().name || this.#t().unnamed);
  /** The longest word of the name: it sets the letters' size where the slab is too narrow for it. */
  readonly longest = $derived(Math.max(...this.name.split(' ').map((word) => word.length)));
  readonly opening = $derived.by(() => this.#session.opening === this.#character().id);

  /** The portrait, the small copy until the full one is read; empty without one. */
  readonly picture = $derived.by(() => {
    const thumb = this.#thumb;
    if (this.#full?.thumb === thumb) return this.#full.src;
    return (thumb && pictureRead(this.#character().id, thumb)) || thumb;
  });

  // Until it is measured, a PNG counts as a figure: the app keeps photos as JPEG.
  readonly kind: PictureKind = $derived.by(() => {
    if (this.#measured?.thumb === this.#thumb) return this.#measured.kind;
    return this.#thumb.startsWith('data:image/png') ? 'figure' : 'photo';
  });

  /** Where sync stands: `text` is empty while sync is off, `calm` when there is nothing to know about. */
  readonly sync = $derived.by(() => {
    const [t, { sync }, character] = [this.#t(), this.#session, this.#character()];
    const lease = sync.heldElsewhere(character.id);
    if (lease) return { text: fill(t.syncCardOpenOn, { device: lease.device }), calm: false };
    const mark = sync.mark(character);
    if (mark === 'synced') return { text: t.syncCardSynced, calm: true };
    if (mark === 'waiting') return { text: sync.auto ? t.syncCardWaiting : t.syncCardHereOnly, calm: false };
    return { text: '', calm: true };
  });

  async #measure(small: string) {
    this.#measured = { thumb: small, kind: await pictureKind(small) };
  }

  /** Puts the full picture in the small one's place once the browser has decoded it, so nothing blinks. */
  async #sharpen(id: string, small: string) {
    if (pictureRead(id, small)) return;
    const src = await this.#session.portraitOf(id);
    if (!src) return;
    const image = new Image();
    image.src = src;
    await image.decode();
    keepPicture(id, small, src);
    this.#full = { thumb: small, src };
  }
}

/** "Paladin (Oath of Devotion) 8, Warlock (Fiend Patron) 2" → "Paladin 8, Warlock 2" */
export const withoutSubclasses = (classes: string): string =>
  // Try it: https://regex101.com/?regex=%20%5C(%5B%5E)%5D*%5C)&flags=g&testString=Paladin%20(Oath%20of%20Devotion)%208
  classes.replace(/ \([^)]*\)/g, '');

/** A level never starts a line: "Warlock 2" breaks before "Warlock". A space before a digit, as in "Paladin 8". */
export const levelsKept = (classes: string): string =>
  // Try it: https://regex101.com/?regex=%20(%3F%3D%5Cd)&flags=g&testString=Paladin%208%2C%20Warlock%202
  classes.replace(/ (?=\d)/g, '\u00a0');
