import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import { VApp } from 'vuetify/components'
import AboutDialog from '../AboutDialog.vue'
import { REPO_BACKEND, REPO_FRONTEND } from '@/appLinks'
import { mountPlugins } from '@/test/mountWithPlugins'
import * as versionApi from '@/api/version'
import { applyLocale, t } from '@/i18n'

const BUILD_DATE = '2026-03-04T15:30:00.000Z'
const formatDate = (locale: string) =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(BUILD_DATE),
  )

let open = ref(true)
const wrappers: { unmount: () => void }[] = []
/** The dialog is teleported to the body: query `document`. */
function mountAbout(initial = true) {
  open = ref(false)
  const wrapper = mountPlugins(
    defineComponent({
      render: () =>
        h(VApp, null, () =>
          h(AboutDialog, {
            modelValue: open.value,
            'onUpdate:modelValue': (v: boolean) => (open.value = v),
          }),
        ),
    }),
    { attachTo: document.body },
  )
  wrappers.push(wrapper)
  if (initial) open.value = true // like the menu: mounted closed, then opened
  return wrapper
}
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const text = (id: string) => q(id)?.textContent?.trim()

beforeEach(() => {
  vi.stubGlobal('__APP_VERSION__', '9.8.7')
  vi.stubGlobal('__APP_BUILD_DATE__', BUILD_DATE)
  vi.stubGlobal('__APP_COMMIT__', '')
  applyLocale('uk')
})
afterEach(() => {
  for (const w of wrappers.splice(0)) w.unmount()
  applyLocale('uk')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('AboutDialog', () => {
  it('shows the app version with the commit and the API version after a successful fetch', async () => {
    vi.stubGlobal('__APP_COMMIT__', 'abc1234')
    vi.spyOn(versionApi, 'fetchApiVersion').mockResolvedValue({ version: '2.0.1', commit: 'x' })
    mountAbout()
    await flushPromises()
    expect(text('app-version')).toBe('Electrical v9.8.7 (abc1234)')
    expect(text('api-version')).toBe('API v2.0.1')
  })

  it('omits the commit when it is empty', async () => {
    vi.spyOn(versionApi, 'fetchApiVersion').mockResolvedValue({ version: '2.0.1', commit: '' })
    mountAbout()
    await flushPromises()
    expect(text('app-version')).toBe('Electrical v9.8.7')
  })

  it('shows the localised build date and follows the language', async () => {
    vi.spyOn(versionApi, 'fetchApiVersion').mockResolvedValue({ version: '2.0.1', commit: '' })
    mountAbout()
    await flushPromises()
    expect(text('build-date')).toBe(t('about.buildDate', { date: formatDate('uk') }))
    applyLocale('en')
    await flushPromises()
    expect(text('build-date')).toBe(`Build: ${formatDate('en')}`)
    expect(formatDate('en')).not.toBe(formatDate('uk'))
  })

  it('links to both repositories and the licence, opening safely in a new tab', async () => {
    vi.spyOn(versionApi, 'fetchApiVersion').mockResolvedValue({ version: '2', commit: '' })
    mountAbout()
    await flushPromises()
    const links = [...q('about-dialog')!.querySelectorAll('a')]
    const hrefs = links.map((a) => a.getAttribute('href'))
    expect(hrefs).toContain(REPO_FRONTEND)
    expect(hrefs).toContain(REPO_BACKEND)
    expect(hrefs.some((h) => h?.includes('polyformproject.org'))).toBe(true)
    for (const a of links) {
      expect(a.getAttribute('target')).toBe('_blank')
      expect(a.getAttribute('rel')).toBe('noopener noreferrer')
    }
  })

  it('omits the API part when the response has no version', async () => {
    vi.spyOn(versionApi, 'fetchApiVersion').mockResolvedValue({ commit: 'x' })
    mountAbout()
    await flushPromises()
    expect(q('api-version')).toBeNull()
  })

  it('silently omits the API part when the fetch fails', async () => {
    vi.spyOn(versionApi, 'fetchApiVersion').mockRejectedValue(new Error('offline'))
    mountAbout()
    await flushPromises()
    expect(q('api-version')).toBeNull()
    expect(text('app-version')).toContain('Electrical v9.8.7')
  })

  it('does not show the API part before the fetch resolves', async () => {
    vi.spyOn(versionApi, 'fetchApiVersion').mockReturnValue(new Promise(() => {}))
    mountAbout()
    await flushPromises()
    expect(q('api-version')).toBeNull()
  })

  it('does not fetch while closed, and fetches each time it opens', async () => {
    const spy = vi
      .spyOn(versionApi, 'fetchApiVersion')
      .mockResolvedValue({ version: '2.0.1', commit: '' })
    mountAbout(false)
    await flushPromises()
    expect(spy).not.toHaveBeenCalled()
    open.value = true
    await flushPromises()
    expect(spy).toHaveBeenCalledTimes(1)
    open.value = false
    await flushPromises()
    open.value = true
    await flushPromises()
    expect(spy).toHaveBeenCalledTimes(2)
  })

  it('a stale API response of an earlier opening does not overwrite the newer one', async () => {
    const resolvers: ((v: { version: string; commit: string }) => void)[] = []
    vi.spyOn(versionApi, 'fetchApiVersion').mockImplementation(
      () => new Promise((r) => resolvers.push(r)),
    )
    mountAbout(false)
    open.value = true
    await flushPromises()
    open.value = false
    await flushPromises()
    open.value = true
    await flushPromises()
    expect(resolvers).toHaveLength(2)
    resolvers[1]!({ version: '2.0.2', commit: '' })
    await flushPromises()
    expect(text('api-version')).toBe('API v2.0.2')
    resolvers[0]!({ version: '1.0.0', commit: '' }) // the slow first answer arrives last
    await flushPromises()
    expect(text('api-version')).toBe('API v2.0.2')
  })

  it('a stale answer does not show on the next opening before its own answer', async () => {
    vi.spyOn(versionApi, 'fetchApiVersion')
      .mockResolvedValueOnce({ version: '1.0.0', commit: '' })
      .mockReturnValueOnce(new Promise(() => {}))
    mountAbout()
    await flushPromises()
    expect(text('api-version')).toBe('API v1.0.0')
    open.value = false
    await flushPromises()
    open.value = true
    await flushPromises()
    expect(q('api-version')).toBeNull()
  })

  it('the Close button closes it', async () => {
    vi.spyOn(versionApi, 'fetchApiVersion').mockResolvedValue({ version: '2', commit: '' })
    mountAbout()
    await flushPromises()
    const close = [...q('about-dialog')!.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === t('common.close'),
    )!
    close.click()
    await flushPromises()
    expect(open.value).toBe(false)
  })
})
