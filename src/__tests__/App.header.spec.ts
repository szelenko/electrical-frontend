/** The app bar: the title link and the menu follow the session; profile save notices. */
import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import App from '@/App.vue'
import { t } from '@/i18n'
import { vuetify } from '@/plugins/vuetify'
import { useAppTheme } from '@/composables/useAppTheme'
import { localeNotSaved } from '@/composables/localeNotice'
import { useAuthStore } from '@/stores/auth'
import { menuEl, openMenu, press } from '@/test/menu'

const Stub = { template: '<div data-testid="page" />' }
const routes = ['home:/', 'panel:/panels/:id', 'account:/account', 'trash:/trash', 'login:/login']

async function mountApp(path: string, authenticated: boolean) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  if (authenticated) {
    auth.user = { id: 'u1', email: 'a@b.c', emailVerified: true, twoFactorEnabled: false } as never
    auth.status = 'authenticated'
  }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: routes.map((r) => {
      const [name, p] = r.split(':') as [string, string]
      return { name, path: p, component: Stub }
    }),
  })
  await router.push(path)
  await router.isReady()
  const wrapper = mount(App, {
    global: { plugins: [pinia, router, vuetify] },
    attachTo: document.body,
  })
  await flushPromises()
  return { wrapper, router, auth }
}

const title = () => document.body.querySelector<HTMLAnchorElement>('header a.app-title-link')

afterEach(() => {
  localeNotSaved.value = false
  useAppTheme().notSaved.value = false
  document.body.innerHTML = ''
})

describe('app bar title and menu', () => {
  it.each(['/', '/panels/abc', '/account', '/trash', '/login'])(
    'the title is a link home on %s',
    async (path) => {
      await mountApp(path, true)
      expect(title()!.getAttribute('href')).toBe('/')
      expect(title()!.textContent).toBe(t('app.title'))
    },
  )

  it('clicking the title goes home', async () => {
    const { router } = await mountApp('/account', true)
    title()!.click()
    await flushPromises()
    await new Promise((r) => setTimeout(r, 0))
    expect(router.currentRoute.value.name).toBe('home')
  })

  it('has no separate "My panels", language, appearance or help buttons any more (menus only)', async () => {
    await mountApp('/account', true)
    const labels = [...document.body.querySelectorAll('header button, header a')]
      .map((e) => e.getAttribute('aria-label') ?? '')
      .filter(Boolean)
    expect(labels).toEqual([t('menu.compact')])
    expect(document.body.querySelector('footer')).toBeNull()
    expect(document.body.querySelector('[data-testid="help-button"]')).toBeNull()
    expect(document.body.querySelector('[data-testid="appearance-menu"]')).toBeNull()
  })

  it('offers the File menu only when signed in', async () => {
    await mountApp('/account', true)
    await openMenu('file')
    expect(menuEl('menu-file-new')).not.toBeNull()
  })

  it('has no File menu when signed out, but keeps Settings and Help', async () => {
    await mountApp('/login', false)
    expect(document.body.querySelector('[data-testid="menu-compact-file"]')).toBeNull()
    await openMenu('settings')
    expect(menuEl('menu-settings-language')).not.toBeNull()
    expect(menuEl('menu-settings-account')).toBeNull()
  })

  it('the File menu appears and disappears with the session', async () => {
    const { auth } = await mountApp('/', true)
    await press(document.body.querySelector('[data-testid="menu-compact"]'))
    expect(menuEl('menu-compact-file')).not.toBeNull()
    auth.status = 'anonymous'
    await flushPromises()
    expect(document.body.querySelector('[data-testid="menu-compact-file"]')).toBeNull()
  })

  it('provides the empty #app-header-actions slot inside the bar', async () => {
    await mountApp('/panels/abc', true)
    const slot = document.body.querySelector('header #app-header-actions')
    expect(slot).not.toBeNull()
    expect(slot!.children).toHaveLength(0)
  })
})

describe('profile save notices', () => {
  const notice = (id: string) => document.body.querySelector<HTMLElement>(`[data-testid="${id}"]`)

  it('shows none by default', async () => {
    await mountApp('/account', true)
    expect(document.body.querySelector('.save-notices')).toBeNull()
  })

  it('shows the locale notice inside the page, closable, and closing clears the flag', async () => {
    await mountApp('/account', true)
    localeNotSaved.value = true
    await flushPromises()
    const el = notice('locale-not-saved')!
    expect(el.textContent).toContain(t('app.localeNotSaved'))
    expect(el.closest('.save-notices')).not.toBeNull()
    expect(el.closest('header')).toBeNull()
    el.querySelector<HTMLElement>('button')!.click()
    await flushPromises()
    expect(localeNotSaved.value).toBe(false)
    expect(notice('locale-not-saved')).toBeNull()
  })

  it('shows the theme notice and closing clears its flag', async () => {
    await mountApp('/account', true)
    useAppTheme().notSaved.value = true
    await flushPromises()
    expect(notice('theme-not-saved')!.textContent).toContain(t('app.themeNotSaved'))
    notice('theme-not-saved')!.querySelector<HTMLElement>('button')!.click()
    await flushPromises()
    expect(useAppTheme().notSaved.value).toBe(false)
  })

  it('shows both notices together; closing one keeps the other', async () => {
    await mountApp('/account', true)
    localeNotSaved.value = true
    useAppTheme().notSaved.value = true
    await flushPromises()
    expect(notice('locale-not-saved')).not.toBeNull()
    expect(notice('theme-not-saved')).not.toBeNull()
    notice('locale-not-saved')!.querySelector<HTMLElement>('button')!.click()
    await flushPromises()
    expect(notice('locale-not-saved')).toBeNull()
    expect(notice('theme-not-saved')).not.toBeNull()
  })

  it('the close button is labelled with the current language', async () => {
    await mountApp('/account', true)
    localeNotSaved.value = true
    await flushPromises()
    expect(notice('locale-not-saved')!.querySelector('button')!.getAttribute('aria-label')).toBe(
      t('common.close'),
    )
  })

  it('the page content is pushed down, not covered: the notices come before the view in the flow', async () => {
    await mountApp('/account', true)
    localeNotSaved.value = true
    await flushPromises()
    const strip = document.body.querySelector('.save-notices')!
    const page = document.body.querySelector('[data-testid="page"]')!
    expect(strip.compareDocumentPosition(page) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
