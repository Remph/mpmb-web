// Where the privacy policy for this copy of the app lives. remph.de's policy covers MPMB Web and its sync
// (remphs-playground, site/src/i18n/privacy.ts), in English at /privacy and in German at /de/privacy. A
// self-hosted copy points at its own policy with VITE_PRIVACY_URL (docs/self-hosting.md); that one address
// is then used for both languages.
import type { Lang } from './i18n.ts';

const OWN = (import.meta.env.VITE_PRIVACY_URL as string | undefined) || '';

/** The policy's address for the page's language. */
export function privacyUrl(lang: Lang, own: string = OWN): string {
  if (own) return own;
  return lang === 'de' ? 'https://remph.de/de/privacy' : 'https://remph.de/privacy';
}
