import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { h } from 'vue'
import { VApp } from 'vuetify/components'
import AppFooter from '../AppFooter.vue'
import { mountPlugins } from '@/test/mountWithPlugins'
import * as versionApi from '@/api/version'
import { applyLocale } from '@/i18n'

const BUILD_DATE = '2026-03-04T15:30:00.000Z'
const formatDate = (locale: string) =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(BUILD_DATE),
  )

function mountFooter() {
  return mountPlugins(
    { render: () => h(VApp, null, () => h(AppFooter)) },
    { attachTo: document.body },
  )
}

beforeEach(() => {
  vi.stubGlobal('__APP_VERSION__', '9.8.7')
  vi.stubGlobal('__APP_BUILD_DATE__', BUILD_DATE)
  applyLocale('uk')
})

afterEach(() => {
  applyLocale('uk')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('AppFooter', () => {
  it('shows the app version with the commit and the API version after a successful fetch', async () => {
    vi.stubGlobal('__APP_COMMIT__', 'abc1234')
    vi.spyOn(versionApi, 'fetchApiVersion').mockResolvedValue({ version: '2.0.1', commit: 'x' })
    const wrapper = mountFooter()
    await flushPromises()

    expect(wrapper.get('[data-testid="app-version"]').text()).toBe('Electrical v9.8.7 (abc1234)')
    expect(wrapper.get('[data-testid="api-version"]').text()).toBe('API v2.0.1')
  })

  it('omits the commit when it is empty', async () => {
    vi.stubGlobal('__APP_COMMIT__', '')
    vi.spyOn(versionApi, 'fetchApiVersion').mockResolvedValue({ version: '2.0.1', commit: '' })
    const wrapper = mountFooter()
    await flushPromises()

    expect(wrapper.get('[data-testid="app-version"]').text()).toBe('Electrical v9.8.7')
  })

  it('puts the localised build date in the title of the app version', async () => {
    vi.spyOn(versionApi, 'fetchApiVersion').mockResolvedValue({ version: '2.0.1', commit: '' })
    const wrapper = mountFooter()
    await flushPromises()

    expect(wrapper.get('[data-testid="app-version"]').attributes('title')).toBe(formatDate('uk'))
  })

  it('changes the title when the locale is switched to en', async () => {
    vi.spyOn(versionApi, 'fetchApiVersion').mockResolvedValue({ version: '2.0.1', commit: '' })
    const wrapper = mountFooter()
    await flushPromises()
    const ukTitle = wrapper.get('[data-testid="app-version"]').attributes('title')

    applyLocale('en')
    await flushPromises()

    const enTitle = wrapper.get('[data-testid="app-version"]').attributes('title')
    expect(enTitle).toBe(formatDate('en'))
    expect(enTitle).not.toBe(ukTitle)
  })

  it('omits the API part when the response has no version', async () => {
    vi.spyOn(versionApi, 'fetchApiVersion').mockResolvedValue({ commit: 'x' })
    const wrapper = mountFooter()
    await flushPromises()

    expect(wrapper.find('[data-testid="api-version"]').exists()).toBe(false)
  })

  it('silently omits the API part when the fetch fails', async () => {
    vi.spyOn(versionApi, 'fetchApiVersion').mockRejectedValue(new Error('offline'))
    const wrapper = mountFooter()
    await flushPromises()

    expect(wrapper.find('[data-testid="api-version"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="app-version"]').text()).toContain('Electrical v9.8.7')
  })

  it('does not show the API part before the fetch resolves', () => {
    vi.spyOn(versionApi, 'fetchApiVersion').mockReturnValue(new Promise(() => {}))
    const wrapper = mountFooter()
    expect(wrapper.find('[data-testid="api-version"]').exists()).toBe(false)
  })
})
