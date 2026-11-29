/** The app bar: the "My panels" link follows the route and the session. */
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

const link = () =>
  [...document.body.querySelectorAll('header a, header button')].find(
    (e) =>
      e.getAttribute('aria-label') === t('panels.myPanels') ||
      e.textContent?.trim() === t('panels.myPanels'),
  )

afterEach(() => {
  localeNotSaved.value = false
  useAppTheme().notSaved.value = false
  document.body.innerHTML = ''
})

describe('app bar "My panels" link', () => {
  it.each(['/panels/abc', '/account', '/trash'])('is shown on %s when signed in', async (path) => {
    await mountApp(path, true)
    expect(link()).toBeDefined()
  })

  it('points home', async () => {
    await mountApp('/account', true)
    expect(link()!.getAttribute('href')).toBe('/')
  })

  it('is hidden on the home page', async () => {
    await mountApp('/', true)
    expect(link()).toBeUndefined()
  })

  it.each(['/panels/abc', '/account', '/login'])(
    'is hidden on %s when signed out',
    async (path) => {
      await mountApp(path, false)
      expect(link()).toBeUndefined()
    },
  )

  it('appears and disappears with the route and the session', async () => {
    const { router, auth } = await mountApp('/', true)
    expect(link()).toBeUndefined()
    await router.push('/account')
    await flushPromises()
    expect(link()).toBeDefined()
    auth.status = 'anonymous'
    await flushPromises()
    expect(link()).toBeUndefined()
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
