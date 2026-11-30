/** The Help menu of the app bar and the F1 shortcut open the user guide in the current language. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import App from '@/App.vue'
import { helpUrl } from '@/help'
import { i18n, t } from '@/i18n'
import { vuetify } from '@/plugins/vuetify'
import { menuEl, openMenu, press as pressEl, unmountMenuBars } from '@/test/menu'

const Stub = { template: '<div data-testid="page" />' }

let wrapper: VueWrapper | null = null

async function mountApp() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { name: 'login', path: '/login', component: Stub },
      { name: 'home', path: '/', component: Stub },
      { name: 'trash', path: '/trash', component: Stub },
      { name: 'account', path: '/account', component: Stub },
    ],
  })
  await router.push('/login')
  await router.isReady()
  wrapper = mount(App, { global: { plugins: [pinia, router, vuetify] }, attachTo: document.body })
  await flushPromises()
}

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
  unmountMenuBars()
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
  i18n.global.locale.value = 'uk'
  vi.restoreAllMocks()
})

/** Help > Documentation, through the (narrow-screen) hamburger of the app bar. */
async function clickDocs() {
  await openMenu('help')
  await pressEl(menuEl('menu-help-docs'))
}

describe('Help menu', () => {
  it('is in the app bar and lists the documentation with its F1 hint', async () => {
    await mountApp()
    await openMenu('help')
    const item = menuEl('menu-help-docs')!
    expect(item.closest('header')).toBeNull() // menus are teleported; the bar holds the hamburger
    expect(document.querySelector('header [data-testid="menu-compact"]')).not.toBeNull()
    expect(item.textContent).toContain(t('menu.docs'))
    expect(item.textContent).toContain('F1')
    expect(item.getAttribute('aria-keyshortcuts')).toBe('F1')
  })

  it('opens the Ukrainian guide in a new tab on click', async () => {
    await mountApp()
    await clickDocs()
    expect(open).toHaveBeenCalledTimes(1)
    expect(open).toHaveBeenCalledWith(helpUrl('uk'), '_blank', 'noopener,noreferrer')
  })

  it('opens the English guide when the language is English', async () => {
    await mountApp()
    i18n.global.locale.value = 'en'
    await flushPromises()
    await openMenu('help')
    expect(menuEl('menu-help-docs')!.textContent).toContain('Documentation')
    await pressEl(menuEl('menu-help-docs'))
    expect(open).toHaveBeenCalledWith(helpUrl('en'), '_blank', 'noopener,noreferrer')
  })

  it('opens nothing before it is clicked', async () => {
    await mountApp()
    await openMenu('help')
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
