import type { Locale } from '@/i18n'

/** The user guide is a static site next to the app: Ukrainian at the root, English under `en/`. */
export function helpUrl(locale: Locale, base: string = import.meta.env.BASE_URL): string {
  const root = base.endsWith('/') ? base : `${base}/`
  return locale === 'en' ? `${root}help/en/index.html` : `${root}help/index.html`
}

/** Opens the guide for the given UI language in a new tab. */
export function openHelp(locale: Locale): void {
  window.open(helpUrl(locale), '_blank', 'noopener,noreferrer')
}
