import { vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { Pinia } from 'pinia'
import type { Router } from 'vue-router'
import { h } from 'vue'
import { VApp } from 'vuetify/components'
import AppMenuBar from '@/components/AppMenuBar.vue'
import { vuetify } from '@/plugins/vuetify'
import { useAuthStore } from '@/stores/auth'

/**
 * The application menu bar mounted next to a view that was mounted on its own (the views no
 * longer carry the menu's buttons). It shares the Pinia and router of the view, so the editor
 * bridge, the panel file store and navigation work as in the real app.
 */
const mountedBars: VueWrapper[] = []

export function mountMenuBar(pinia: Pinia, router: Router): VueWrapper {
  const bar = mount(
    { render: () => h(VApp, null, () => h(AppMenuBar)) },
    { global: { plugins: [pinia, router, vuetify] }, attachTo: document.body },
  )
  mountedBars.push(bar)
  return bar
}

/** Unmounts every menu bar mounted by `mountMenuBar` (call in `afterEach`). */
export function unmountMenuBars() {
  for (const bar of mountedBars.splice(0)) bar.unmount()
}

/** Marks the session as signed in (the File menu is only shown then). */
export function signIn(pinia?: Pinia) {
  const auth = useAuthStore(pinia)
  auth.user = { id: 'u1', email: 'a@b.c', emailVerified: true, twoFactorEnabled: false } as never
  auth.status = 'authenticated'
  return auth
}

const hiddenEl = (el: Element) => {
  for (let n: Element | null = el; n; n = n.parentElement)
    if ((n as HTMLElement).style?.display === 'none') return true
  return false
}

/** The menu element with this test id when it is rendered and not hidden, otherwise null. */
export function menuEl(testid: string): HTMLElement | null {
  const el = document.querySelector<HTMLElement>(`[data-testid="${testid}"]`)
  return el && !hiddenEl(el) ? el : null
}

/** Lets promises and the next macrotasks run (router navigation takes a few turns). */
export async function settle() {
  await flushPromises()
  await new Promise((r) => setTimeout(r, 0))
  await flushPromises()
}

/** Clicks an element and lets the UI settle. */
export async function press(el: Element | null) {
  if (!el) throw new Error('nothing to press')
  ;(el as HTMLElement).click()
  await settle()
}

/**
 * Opens a menu section: its button on a wide screen, or the hamburger and then the section's
 * submenu on a narrow one (the test environment starts narrow, see `setViewport`). Does nothing
 * when the section is already open.
 */
export async function openMenu(section: 'file' | 'settings' | 'help') {
  const probe = {
    file: 'menu-file-new',
    settings: 'menu-settings-language',
    help: 'menu-help-docs',
  }[section]
  const activator = document.querySelector(`[data-testid="menu-${section}"]`)
  if (activator ? activator.getAttribute('aria-expanded') === 'true' : menuEl(probe)) return
  const compact = document.querySelector('[data-testid="menu-compact"]')
  if (compact) {
    if (!menuEl(`menu-compact-${section}`)) await press(compact)
    await press(menuEl(`menu-compact-${section}`))
  } else {
    await press(document.querySelector(`[data-testid="menu-${section}"]`))
  }
}

/** Opens the File menu and clicks the item; returns the item (it is disabled when the click had no effect). */
export async function chooseFileItem(testid: string) {
  await openMenu('file')
  await vi.waitFor(() => {
    if (!menuEl(testid)) throw new Error(`menu item ${testid} is not shown`)
  })
  const item = menuEl(testid)
  await press(item)
  return item
}

export const isDisabled = (el: Element | null) =>
  el?.getAttribute('aria-disabled') === 'true' || el?.classList.contains('v-list-item--disabled')

/**
 * A rendered menu item as a button-like handle (`attributes('disabled')`, `text()`, `trigger`).
 * Menu items stay in the DOM once their menu was opened, so open the menu once before use.
 */
export function menuItem(testid: string) {
  const el = () => document.querySelector<HTMLElement>(`[data-testid="${testid}"]`)
  return {
    exists: () => el() !== null,
    text: () => el()?.textContent?.trim() ?? '',
    attributes: (name: string) => (name === 'disabled' && isDisabled(el()) ? '' : undefined),
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- mirrors wrapper.trigger('click')
    trigger: async (_event: 'click') => {
      await press(el())
    },
  }
}
