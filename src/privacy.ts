// Where the privacy policy for this copy of the app lives. Nothing is built in: whoever hosts a copy names their own
// policy when they build (docs/self-hosting.md), VITE_PRIVACY_URL for it and VITE_PRIVACY_URL_DE for a German
// version, if there is one. Without VITE_PRIVACY_URL the start page and the About window show no privacy link: a
// link to another site's policy would describe a service this copy doesn't use.
import type { Lang } from './i18n.ts';

const OWN = (import.meta.env.VITE_PRIVACY_URL as string | undefined) ?? '';
const OWN_DE = (import.meta.env.VITE_PRIVACY_URL_DE as string | undefined) ?? '';

/** The policy's address for the page's language, or '' when this copy names none. */
export function privacyUrl(lang: Lang, own: string = OWN, ownDe: string = OWN_DE): string {
  if (!own) return '';
  return lang === 'de' && ownDe ? ownDe : own;
}
