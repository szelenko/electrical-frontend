import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { vuetify } from '@/plugins/vuetify'
import { menuItem, mountMenuBar, openMenu, unmountMenuBars } from '@/test/menu'
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { defineComponent, h, nextTick } from 'vue'
import { panelsApi, type Panel } from '@/api/panels'
import { ApiError } from '@/api/problem'
import { updateInputCable } from '@/domain/commands'
import { buildWorld, id } from '@/domain/__tests__/helpers'
import type { PanelContent } from '@/domain/panelContent'
import { t } from '@/i18n'
import { stubLayout } from '@/editor/__tests__/harness'
import { useAuthStore } from '@/stores/auth'
import { usePanelEditorStore } from '@/stores/panelEditor'
import { jsonResponse, routeFetch } from '@/test/http'
import { dialogsIn, hasDialog } from '@/test/a11y'
import PanelView from '../PanelView.vue'

const world = buildWorld()
const Stub = defineComponent({ render: () => h('div', 'stub') })

function panelOf(c: PanelContent = world, over: Partial<Panel> = {}): Panel {
  return {
    id: 'p1',
    name: 'Щит А',
    version: 3,
    createdAt: '2026-01-01T00:00:00+00:00',
    updatedAt: '2026-01-01T00:00:00+00:00',
    deletedAt: null,
    content: c,
    shortCircuits: [],
    ...over,
  }
}

const pdfResponse = () =>
  new Response('%PDF-1.7', { status: 200, headers: { 'Content-Type': 'application/pdf' } })

let get: MockInstance<typeof panelsApi.get>
let save: MockInstance<typeof panelsApi.saveContent>
let net: ReturnType<typeof routeFetch>
let downloads: string[]
const mounted: VueWrapper[] = []

beforeEach(() => {
  vi.restoreAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 28, 23, 54))
  stubLayout()
  get = vi.spyOn(panelsApi, 'get').mockResolvedValue(panelOf())
  save = vi
    .spyOn(panelsApi, 'saveContent')
    .mockImplementation(async (_i, v, c) => panelOf(c, { version: v + 1 }))
  net = routeFetch({ 'POST /panels/p1/pdf': pdfResponse })
  downloads = []
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:pdf'), revokeObjectURL: vi.fn() }),
  )
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push(this.download)
  })
})
afterEach(() => {
  unmountMenuBars()
  vi.useRealTimers()
  for (const w of mounted.splice(0)) w.unmount()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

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
  const wrapper = mount(defineComponent({ render: () => h(RouterView) }), {
    global: { plugins: [pinia, router, vuetify] },
    attachTo: document.body,
  })
  mounted.push(wrapper)
  mountMenuBar(pinia, router)
  await flushPromises()
  await openMenu('file')
  return { wrapper, editor: usePanelEditorStore() }
}

const body = () => new DOMWrapper(document.body)
const button = (w: VueWrapper | DOMWrapper<Element>, name: string | RegExp) =>
  w
    .findAll('button')
    .find((b) => (typeof name === 'string' ? b.text() === name : name.test(b.text())))!
const exportButton = (m: { wrapper: VueWrapper }) => button(m.wrapper, t('editor.export.button'))
const pdfCalls = () => net.calls.filter((c) => c.key === 'POST /panels/p1/pdf')
const apiError = (init: ConstructorParameters<typeof ApiError>[0]) => new ApiError(init)

describe('PanelView: PDF export button', () => {
  it('has an "Експорт PDF" button that opens the export dialog', async () => {
    const m = await mountPanel()
    expect(exportButton(m).exists()).toBe(true)
    expect(exportButton(m).text()).toBe('Експорт PDF')
    expect(body().text()).not.toContain(t('editor.export.title'))
    await exportButton(m).trigger('click')
    await flushPromises()
    expect(body().text()).toContain(t('editor.export.title'))
    expect(body().find('input[type=radio][value=A4], input[type=radio][value=A3]').exists()).toBe(
      true,
    )
  })

  it('is available for a panel in the trash too', async () => {
    get.mockResolvedValue(panelOf(world, { deletedAt: '2026-02-01T00:00:00+00:00' }))
    const m = await mountPanel()
    expect(m.editor.readOnly).toBe(true)
    await exportButton(m).trigger('click')
    await flushPromises()
    await button(body(), t('editor.export.export')).trigger('click')
    await flushPromises()
    expect(pdfCalls()).toHaveLength(1)
    expect(downloads).toEqual(['Щит А_28-11-2026_23-54.pdf'])
  })

  it('is not offered before the panel has loaded', async () => {
    get.mockReturnValue(new Promise(() => {}))
    const m = await mountPanel()
    expect(exportButton(m)?.exists() ?? false).toBe(false)
  })

  it('exports the saved panel and shows the done notice on the page', async () => {
    const m = await mountPanel()
    await exportButton(m).trigger('click')
    await flushPromises()
    await button(body(), t('editor.export.export')).trigger('click')
    await flushPromises()
    expect(pdfCalls()).toHaveLength(1)
    expect(JSON.parse(pdfCalls()[0]!.init.body as string).version).toBe(3)
    expect(downloads).toEqual(['Щит А_28-11-2026_23-54.pdf'])
    expect(m.wrapper.text()).toContain(
      t('editor.export.done', { name: 'Щит А_28-11-2026_23-54.pdf' }),
    )
  })

  it('"save and export" on a dirty panel saves, then exports version + 1', async () => {
    const m = await mountPanel()
    m.editor.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.changeVoltage')
    await nextTick()
    await exportButton(m).trigger('click')
    await flushPromises()
    await button(body(), t('editor.export.saveAndExport')).trigger('click')
    await flushPromises()
    expect(save).toHaveBeenCalledTimes(1)
    expect(JSON.parse(pdfCalls()[0]!.init.body as string).version).toBe(4)
    expect(m.editor.dirty).toBe(false)
  })
})

describe('PanelView: 409 on export opens the conflict dialog', () => {
  const stale = () =>
    (net = routeFetch({
      'POST /panels/p1/pdf': () =>
        jsonResponse(409, { type: 'panel_version_conflict', title: 'c', currentVersion: 9 }),
    }))

  it('closes the export dialog and shows the conflict dialog, keeping local edits', async () => {
    const m = await mountPanel()
    m.editor.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.changeVoltage')
    await nextTick()
    stale()
    await exportButton(m).trigger('click')
    await flushPromises()
    await button(body(), t('editor.export.exportSaved')).trigger('click')
    await flushPromises()
    expect(m.editor.conflict).toBe(true)
    expect(m.editor.saveError).toEqual({ kind: 'conflict', currentVersion: 9 })
    const dialog = body().get('[role=alertdialog]')
    expect(dialog.text()).toContain(t('panels.view.conflictTitle'))
    // only the conflict dialog is open; the export dialog closed itself
    expect(dialogsIn(body()).map((d) => d.attributes('aria-labelledby'))).toEqual([
      'conflict-title',
    ])
    expect(m.editor.content?.inputCables[0]?.voltage).toBe(400)
    expect(downloads).toHaveLength(0)
  })

  it('reload & discard from that dialog loads the server version', async () => {
    const m = await mountPanel()
    stale()
    await exportButton(m).trigger('click')
    await flushPromises()
    await button(body(), t('editor.export.export')).trigger('click')
    await flushPromises()
    get.mockResolvedValueOnce(panelOf(world, { version: 9, name: 'Нова версія' }))
    await button(body(), /^Завантажити останню версію/).trigger('click')
    await flushPromises()
    expect(m.editor.baseVersion).toBe(9)
    expect(m.editor.conflict).toBe(false)
    expect(hasDialog(body())).toBe(false)
  })

  it('shows the dialog again when the user had dismissed an earlier conflict', async () => {
    const m = await mountPanel()
    m.editor.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.changeVoltage')
    await nextTick()
    save.mockRejectedValueOnce(
      apiError({ status: 409, type: 'panel_version_conflict', message: 's', currentVersion: 5 }),
    )
    await menuItem('menu-file-save').trigger('click')
    await flushPromises()
    await button(body(), t('panels.view.continueEditing')).trigger('click')
    await flushPromises()
    expect(hasDialog(body())).toBe(false)
    stale()
    await exportButton(m).trigger('click')
    await flushPromises()
    await button(body(), t('editor.export.exportSaved')).trigger('click')
    await flushPromises()
    expect(body().find('[role=alertdialog]').exists()).toBe(true)
    expect(m.editor.saveError).toEqual({ kind: 'conflict', currentVersion: 9 })
  })

  it('a non-conflict failure keeps the export dialog and the page without a conflict', async () => {
    const m = await mountPanel()
    net = routeFetch({ 'POST /panels/p1/pdf': () => jsonResponse(502, {}) })
    await exportButton(m).trigger('click')
    await flushPromises()
    await button(body(), t('editor.export.export')).trigger('click')
    await flushPromises()
    expect(m.editor.conflict).toBe(false)
    expect(body().text()).toContain(t('errors.pdf.renderFailed'))
    expect(body().find('[role=alertdialog]').exists()).toBe(false)
  })
})
