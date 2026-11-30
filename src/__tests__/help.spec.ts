/** The user guide link: the URL per language and the new-tab opener. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { helpUrl, openHelp } from '@/help'
import type { Locale } from '@/i18n'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('helpUrl', () => {
  it.each([
    ['uk', '/help/index.html'],
    ['en', '/help/en/index.html'],
  ])('points %s to the guide in its language', (locale, url) => {
    expect(helpUrl(locale as Locale, '/')).toBe(url)
  })

  it('falls back to the Ukrainian guide for an unknown locale', () => {
    expect(helpUrl('de' as Locale, '/')).toBe('/help/index.html')
    expect(helpUrl('' as Locale, '/')).toBe('/help/index.html')
  })

  it('does not treat a regional tag as English', () => {
    expect(helpUrl('en-US' as Locale, '/')).toBe('/help/index.html')
  })

  it.each([
    ['/', '/help/index.html'],
    ['/app/', '/app/help/index.html'],
    ['/app', '/app/help/index.html'],
    ['', '/help/index.html'],
  ])('joins the base %j without doubling or dropping the slash', (base, url) => {
    expect(helpUrl('uk', base)).toBe(url)
  })

  it('applies the base to the English guide too', () => {
    expect(helpUrl('en', '/app')).toBe('/app/help/en/index.html')
  })

  it('uses the Vite base URL by default', () => {
    expect(helpUrl('uk')).toBe(`${import.meta.env.BASE_URL.replace(/\/?$/, '/')}help/index.html`)
  })
})

describe('openHelp', () => {
  it('opens the guide in a new tab without opener or referrer', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    openHelp('uk')
    expect(open).toHaveBeenCalledTimes(1)
    expect(open).toHaveBeenCalledWith(helpUrl('uk'), '_blank', 'noopener,noreferrer')
  })

  it('opens the English guide for en', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    openHelp('en')
    expect(open).toHaveBeenCalledWith(helpUrl('en'), '_blank', 'noopener,noreferrer')
    expect(String(open.mock.calls[0]?.[0])).toMatch(/help\/en\/index\.html$/)
  })

  it('does not open anything until it is called', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    helpUrl('uk')
    expect(open).not.toHaveBeenCalled()
  })
})
