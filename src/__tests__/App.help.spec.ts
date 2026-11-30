/** The help button of the app bar and the F1 shortcut open the user guide in the current language. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import App from '@/App.vue'
import { helpUrl } from '@/help'
import { i18n, t } from '@/i18n'
import { vuetify } from '@/plugins/vuetify'

const Stub = { template: '<div data-testid="page" />' }

let wrapper: VueWrapper | null = null

async function mountApp() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ name: 'login', path: '/login', component: Stub }],
  })
  await router.push('/login')
  await router.isReady()
  wrapper = mount(App, { global: { plugins: [pinia, router, vuetify] }, attachTo: document.body })
  await flushPromises()
}

const button = () => document.body.querySelector<HTMLElement>('[data-testid="help-button"]')

/** Dispatches a keydown on the document and returns the event (to read `defaultPrevented`). */
function press(init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  document.body.dispatchEvent(event)
  return event
}

let open: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  open = vi.spyOn(window, 'open').mockReturnValue(null)
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
  i18n.global.locale.value = 'uk'
  vi.restoreAllMocks()
})

describe('help button', () => {
  it('is in the app bar with a localised label and title', async () => {
    await mountApp()
    const el = button()!
    expect(el.closest('header')).not.toBeNull()
    expect(el.getAttribute('aria-label')).toBe(t('help.open'))
    expect(el.getAttribute('title')).toBe(t('help.open'))
  })

  it('opens the Ukrainian guide in a new tab on click', async () => {
    await mountApp()
    button()!.click()
    expect(open).toHaveBeenCalledTimes(1)
    expect(open).toHaveBeenCalledWith(helpUrl('uk'), '_blank', 'noopener,noreferrer')
  })

  it('opens the English guide when the language is English', async () => {
    await mountApp()
    i18n.global.locale.value = 'en'
    await flushPromises()
    expect(button()!.getAttribute('aria-label')).toBe('Help (F1)')
    button()!.click()
    expect(open).toHaveBeenCalledWith(helpUrl('en'), '_blank', 'noopener,noreferrer')
  })

  it('opens nothing before it is clicked', async () => {
    await mountApp()
    expect(open).not.toHaveBeenCalled()
  })
})

describe('F1 shortcut', () => {
  it('opens the guide and replaces the browser help', async () => {
    await mountApp()
    const event = press({ key: 'F1' })
    expect(event.defaultPrevented).toBe(true)
    expect(open).toHaveBeenCalledTimes(1)
    expect(open).toHaveBeenCalledWith(helpUrl('uk'), '_blank', 'noopener,noreferrer')
  })

  it('follows the current language', async () => {
    await mountApp()
    i18n.global.locale.value = 'en'
    press({ key: 'F1' })
    expect(open).toHaveBeenCalledWith(helpUrl('en'), '_blank', 'noopener,noreferrer')
  })

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Cmd', { metaKey: true }],
    ['Alt', { altKey: true }],
    ['Shift', { shiftKey: true }],
  ])('ignores %s+F1 and leaves it to the browser', async (_name, modifier) => {
    await mountApp()
    const event = press({ key: 'F1', ...modifier })
    expect(event.defaultPrevented).toBe(false)
    expect(open).not.toHaveBeenCalled()
  })

  it('does not open a second tab while the key is held, but still blocks the browser help', async () => {
    await mountApp()
    const event = press({ key: 'F1', repeat: true })
    expect(event.defaultPrevented).toBe(true)
    expect(open).not.toHaveBeenCalled()
  })

  it('ignores other keys', async () => {
    await mountApp()
    const event = press({ key: 'F2' })
    expect(event.defaultPrevented).toBe(false)
    expect(open).not.toHaveBeenCalled()
  })

  it('stops listening once the app is unmounted', async () => {
    await mountApp()
    wrapper!.unmount()
    wrapper = null
    const event = press({ key: 'F1' })
    expect(event.defaultPrevented).toBe(false)
    expect(open).not.toHaveBeenCalled()
  })
})
