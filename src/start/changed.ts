// "Changed today", "Changed Dec 19", "Changed Nov 3, 2025": when a character was last changed, on the start page.
import { fill, type Texts } from '../i18n.ts';

export function changedText(iso: string, t: Texts, now = new Date()): string {
  const date = new Date(iso);
  if (date.toDateString() === now.toDateString()) return t.changedToday;
  const year = date.getFullYear() === now.getFullYear() ? {} : ({ year: 'numeric' } as const);
  return fill(t.changedOn, { date: date.toLocaleDateString(t.locale, { day: 'numeric', month: 'short', ...year }) });
}
