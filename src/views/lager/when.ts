// What the Lager's top line says: when it changed last ("just now", a time today, or a date with the time), and that
// the line to the service is bad.
import { counted, type Texts } from '../../i18n.ts';

/** A change less than this long ago is "just now". */
const JUST_NOW_MS = 60_000;

export function changedWhen(updated: number, now: number, t: Pick<Texts, 'lagerChangedNow' | 'locale'>): string {
  if (now - updated < JUST_NOW_MS) return t.lagerChangedNow;
  const then = new Date(updated);
  const today = new Date(now).toDateString() === then.toDateString();
  const format = today
    ? new Intl.DateTimeFormat(t.locale, { timeStyle: 'short' })
    : new Intl.DateTimeFormat(t.locale, { dateStyle: 'medium', timeStyle: 'short' });
  return format.format(then);
}

/** That the service doesn't answer just now, and how many of the player's changes wait for it; '' while it does. */
export function weakLine(
  { weak, unsent }: { weak: boolean; unsent: number },
  t: Pick<Texts, 'lagerWeak' | 'lagerWeakOne' | 'lagerWeakMore'>,
): string {
  if (!weak) return '';
  return unsent ? counted(t.lagerWeakOne, t.lagerWeakMore, unsent) : t.lagerWeak;
}
