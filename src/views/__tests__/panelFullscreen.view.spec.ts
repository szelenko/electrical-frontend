/** PanelView owns the fullscreen state: it survives panel-to-panel moves and ends when the page is left. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { defineComponent, h } from 'vue'
import { panelsApi } from '@/api/panels'
import { buildWorld } from '@/domain/__tests__/helpers'
import { stubLayout } from '@/editor/__tests__/harness'
import { vuetify } from '@/plugins/vuetify'
import { useAuthStore } from '@/stores/auth'
import { fakeFullscreen } from '@/test/fullscreen'
import PanelView from '../PanelView.vue'

const Stub = defineComponent({ render: () => h('div', 'stub') })
let fs: ReturnType<typeof fakeFullscreen> | null = null
let wrapper: VueWrapper | null = null

async function mountPanel() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  auth.user = { id: 'u1', email: 'a@b.c', emailVerified: true, twoFactorEnabled: false } as never
  auth.status = 'authenticated'
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: Stub },
      { path: '/panels/:id', name: 'panel', component: PanelView, props: true },
      { path: '/trash', name: 'trash', component: Stub },
    ],
  })
  await router.push('/panels/p1')
  await router.isReady()
  wrapper = mount(defineComponent({ render: () => h(RouterView) }), {
    global: { plugins: [pinia, router, vuetify] },
    attachTo: document.body,
  })
  await flushPromises()
  return { router }
}

const toggle = () =>
  document.body.querySelector<HTMLButtonElement>('[data-testid="fullscreen-toggle"]')!

beforeEach(() => {
  vi.restoreAllMocks()
  stubLayout()
  vi.spyOn(panelsApi, 'get').mockImplementation(async (panelId: string) => ({
    id: panelId,
    name: `Щит ${panelId}`,
    version: 1,
    createdAt: '2026-01-01T00:00:00+00:00',
    updatedAt: '2026-01-01T00:00:00+00:00',
    deletedAt: null,
    content: buildWorld(),
    shortCircuits: [],
  }))
  fs = fakeFullscreen()
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  fs?.restore()
  fs = null
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('PanelView fullscreen', () => {
  it('shows the fullscreen button and enters fullscreen', async () => {
    await mountPanel()
    toggle().click()
    await flushPromises()
    expect(fs!.request).toHaveBeenCalledTimes(1)
    expect(toggle().getAttribute('aria-label')).toBe('Вийти з повноекранного режиму')
  })

  it('keeps fullscreen when moving from one panel to another', async () => {
    const { router } = await mountPanel()
    toggle().click()
    await flushPromises()
    await router.push('/panels/p2')
    await flushPromises()
    expect(fs!.exit).not.toHaveBeenCalled()
    expect(toggle().getAttribute('aria-label')).toBe('Вийти з повноекранного режиму')
  })

  it('leaves fullscreen when the user leaves the panel page', async () => {
    const { router } = await mountPanel()
    toggle().click()
    await flushPromises()
    await router.push('/')
    await flushPromises()
    expect(fs!.exit).toHaveBeenCalledTimes(1)
  })

  it('does not call exit when the page is left outside fullscreen', async () => {
    const { router } = await mountPanel()
    await router.push('/')
    await flushPromises()
    expect(fs!.exit).not.toHaveBeenCalled()
  })
})
