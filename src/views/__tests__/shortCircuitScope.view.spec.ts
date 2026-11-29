/** The editor says that the check covers short circuits only (non-goal of the domain). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { vuetify } from '@/plugins/vuetify'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { defineComponent, h } from 'vue'
import { panelsApi, type Panel } from '@/api/panels'
import {
  accessory,
  content,
  cw,
  id,
  inputCable,
  panelWire,
  pole,
  rail,
} from '@/domain/__tests__/helpers'
import type { PanelContent } from '@/domain/panelContent'
import { checkShortCircuits } from '@/domain/shortCircuit'
import { stubLayout } from '@/editor/__tests__/harness'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import PanelView from '../PanelView.vue'

const mounted: VueWrapper[] = []
beforeEach(() => stubLayout())
afterEach(() => {
  for (const w of mounted.splice(0)) w.unmount()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

async function mountPanel(c: PanelContent) {
  const panel: Panel = {
    id: 'p1',
    name: 'Щит А',
    version: 1,
    createdAt: '2026-01-01T00:00:00+00:00',
    updatedAt: '2026-01-01T00:00:00+00:00',
    deletedAt: null,
    content: c,
    // the server's answer for the saved content (the editor shows it while nothing is edited)
    shortCircuits: checkShortCircuits(c),
  }
  vi.spyOn(panelsApi, 'get').mockResolvedValue(panel)
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  auth.user = { id: 'u1', email: 'a@b.c', emailVerified: true, twoFactorEnabled: false } as never
  auth.status = 'authenticated'
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/panels/:id', name: 'panel', component: PanelView, props: true }],
  })
  await router.push('/panels/p1')
  await router.isReady()
  const wrapper = mount(defineComponent({ render: () => h(RouterView) }), {
    global: { plugins: [pinia, router, vuetify] },
    attachTo: document.body,
  })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

describe('short-circuit scope hint', () => {
  it('is shown when there is no short circuit', async () => {
    const w = await mountPanel(content({ rails: [rail(10, 24, 150, [accessory(20, 0, 'lamp')])] }))
    expect(w.get('[data-testid=short-circuit-scope]').text()).toBe(
      t('panels.view.shortCircuitScope'),
    )
    expect(w.text()).toContain(t('panels.view.noShortCircuits'))
  })

  it('is shown next to a reported short circuit too', async () => {
    const c = content({
      inputCables: [inputCable(1, [2, 3])],
      wires: [panelWire(30, cw(id(2)), cw(id(3)))],
    })
    const w = await mountPanel(c)
    expect(w.text()).not.toContain(t('panels.view.noShortCircuits'))
    expect(w.get('[data-testid=short-circuit-scope]').text()).toBe(
      t('panels.view.shortCircuitScope'),
    )
  })

  it('a lamp across two sources is NOT reported (non-goal: only short circuits are checked)', async () => {
    const c = content({
      inputCables: [inputCable(1, [2, 3])],
      rails: [rail(10, 24, 150, [accessory(20, 0, 'lamp', 1)])],
      wires: [
        panelWire(30, cw(id(2)), pole(id(20), 0, 'input')),
        panelWire(31, cw(id(3)), pole(id(20), 3, 'input')),
      ],
    })
    const w = await mountPanel(c)
    expect(w.text()).toContain(t('panels.view.noShortCircuits'))
  })

  it('says the same in English', async () => {
    const { i18n } = await import('@/i18n')
    i18n.global.locale.value = 'en'
    try {
      const w = await mountPanel(content())
      expect(w.get('[data-testid=short-circuit-scope]').text()).toBe(
        t('panels.view.shortCircuitScope'),
      )
      expect(t('panels.view.shortCircuitScope')).not.toBe('Перевіряються лише короткі замикання.')
    } finally {
      i18n.global.locale.value = 'uk'
    }
  })
})
