import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { panelsApi, type Panel } from '@/api/panels'
import { ApiError } from '@/api/problem'
import { updateInputCable } from '@/domain/commands'
import { buildWorld, content, id, inputCable, element, rail } from '@/domain/__tests__/helpers'
import type { PanelContent } from '@/domain/panelContent'
import { checkShortCircuits } from '@/domain/shortCircuit'
import { t } from '@/i18n'
import { vuetify } from '@/plugins/vuetify'
import { useAuthStore } from '@/stores/auth'
import { usePanelEditorStore } from '@/stores/panelEditor'
import { jsonResponse, routeFetch } from '@/test/http'
import ExportFileButton from '../ExportFileButton.vue'
import { provideEditorContext, type EditorContext } from '../useEditor'

const world = buildWorld()
const TRASHED = '2026-02-01T00:00:00+00:00'

const v1: PanelContent = content({
  layoutVersion: 1,
  inputCables: [inputCable(1, [2, 3])],
  rails: [rail(10, 24, 150, [element(20, 0, 2, 2)])],
})

function panelOf(c: PanelContent, over: Partial<Panel> = {}): Panel {
  return {
    id: 'p1',
    name: 'Щит А',
    version: 3,
    createdAt: '2026-01-01T10:00:00+00:00',
    updatedAt: '2026-01-02T10:00:00+00:00',
    deletedAt: null,
    content: c,
    shortCircuits: [],
    ...over,
  }
}

const fileResponse = (headers: Record<string, string> = {}) =>
  new Response('{"formatVersion":1}', {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename*=UTF-8''%D0%A9%D0%B8%D1%82.json`,
      ...headers,
    },
  })

let wrapper: VueWrapper | undefined
let ctx: EditorContext
let conflicts: (number | null)[]
let clicks: { href: string; download: string }[]
let routes: ReturnType<typeof routeFetch>

async function mountButton(c: PanelContent, over: Partial<Panel> = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  auth.user = { id: 'u1', email: 'a@b.c', emailVerified: true, twoFactorEnabled: false } as never
  auth.status = 'authenticated'
  vi.spyOn(panelsApi, 'get').mockResolvedValue(panelOf(c, over))
  const store = usePanelEditorStore()
  await store.load('p1')
  conflicts = []
  const Host = defineComponent({
    setup() {
      ctx = provideEditorContext()
      return () => h(ExportFileButton, { onConflict: (v: number | null) => conflicts.push(v) })
    },
  })
  wrapper = mount(Host, { global: { plugins: [pinia, vuetify] }, attachTo: document.body })
  await flushPromises()
  return { store }
}

const body = () => document.body
const button = (name: string) =>
  [...body().querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent?.trim() === name,
  )
const mainButton = () => body().querySelector<HTMLButtonElement>('button.export-file')!
const calls = () => routes.calls.filter((c) => c.key.startsWith('GET /panels/p1/export'))
const edit = (store: ReturnType<typeof usePanelEditorStore>) =>
  store.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.changeVoltage')
const dialogOpen = () => body().querySelector('.v-overlay--active') !== null

beforeEach(() => {
  vi.restoreAllMocks()
  clicks = []
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:f'), revokeObjectURL: vi.fn() }),
  )
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicks.push({ href: this.href, download: this.download })
  })
  routes = routeFetch({
    'GET /panels/p1/export?version=3': () => fileResponse(),
    'GET /panels/p1/export?version=4': () => fileResponse(),
  })
  vi.stubEnv('VITE_API_URL', 'https://api.test/api/v1')
  vi.spyOn(panelsApi, 'saveContent').mockImplementation(async (_id, version, c) =>
    panelOf(c, { version: version + 1, shortCircuits: checkShortCircuits(c) }),
  )
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('a clean panel', () => {
  it('exports directly with the base version, downloads the file and announces it', async () => {
    await mountButton(world)
    mainButton().click()
    await flushPromises()
    expect(calls().map((c) => c.key)).toEqual(['GET /panels/p1/export?version=3'])
    expect(clicks).toEqual([{ href: 'blob:f', download: 'Щит.json' }])
    expect(ctx.notice.value).toEqual({
      text: t('panels.file.exported', { name: 'Щит.json' }),
      tone: 'info',
    })
    expect(dialogOpen()).toBe(false)
  })

  it('shows the loading state and disables the button while the request runs', async () => {
    let finish!: (r: Response) => void
    routes = routeFetch({
      'GET /panels/p1/export?version=3': () => new Promise<Response>((r) => (finish = r)) as never,
    })
    await mountButton(world)
    mainButton().click()
    await flushPromises()
    expect(mainButton().disabled).toBe(true)
    expect(mainButton().classList.contains('v-btn--loading')).toBe(true)
    finish(fileResponse())
    await flushPromises()
    expect(mainButton().disabled).toBe(false)
    expect(clicks).toHaveLength(1)
  })

  it('a trashed (read-only) v2 panel exports directly too', async () => {
    await mountButton(world, { deletedAt: TRASHED })
    mainButton().click()
    await flushPromises()
    expect(calls()).toHaveLength(1)
    expect(clicks).toHaveLength(1)
  })
})

describe('errors of a direct export', () => {
  it('409 emits conflict with the current version and downloads nothing', async () => {
    routes = routeFetch({
      'GET /panels/p1/export?version=3': () =>
        jsonResponse(409, { type: 'panel_version_conflict', currentVersion: 9 }),
    })
    await mountButton(world)
    mainButton().click()
    await flushPromises()
    expect(conflicts).toEqual([9])
    expect(clicks).toHaveLength(0)
    expect(dialogOpen()).toBe(false)
  })

  it('422 export.layout_outdated opens the dialog with the translated error', async () => {
    routes = routeFetch({
      'GET /panels/p1/export?version=3': () =>
        jsonResponse(422, {
          violations: [{ propertyPath: '', message: 'old', code: 'export.layout_outdated' }],
        }),
    })
    await mountButton(world)
    mainButton().click()
    await flushPromises()
    expect(body().textContent).toContain(t('violations.export.layout_outdated'))
    expect(conflicts).toEqual([])
    expect(clicks).toHaveLength(0)
    expect(mainButton().disabled).toBe(false)
  })

  it('a network failure shows an error in the dialog and allows a retry', async () => {
    routes = routeFetch({})
    await mountButton(world)
    mainButton().click()
    await flushPromises()
    expect(dialogOpen()).toBe(true)
    expect(body().querySelector('[role="alert"], .v-alert')).not.toBeNull()
    expect(clicks).toHaveLength(0)
  })
})

describe('unsaved changes', () => {
  it('opens the dialog with the warning and no request yet', async () => {
    const { store } = await mountButton(world)
    edit(store)
    await nextTick()
    mainButton().click()
    await flushPromises()
    expect(body().querySelector('[data-testid="export-file-unsaved"]')!.textContent).toContain(
      t('editor.exportFile.unsaved'),
    )
    expect(calls()).toHaveLength(0)
    expect(button(t('editor.exportFile.exportSaved'))).toBeDefined()
    expect(button(t('editor.exportFile.saveAndExport'))).toBeDefined()
  })

  it('"export saved" sends the base version without saving and keeps the edits', async () => {
    const { store } = await mountButton(world)
    edit(store)
    await nextTick()
    mainButton().click()
    await flushPromises()
    button(t('editor.exportFile.exportSaved'))!.click()
    await flushPromises()
    expect(panelsApi.saveContent).not.toHaveBeenCalled()
    expect(calls().map((c) => c.key)).toEqual(['GET /panels/p1/export?version=3'])
    expect(store.dirty).toBe(true)
    expect(clicks).toHaveLength(1)
  })

  it('"save and export" saves, then exports the NEW version', async () => {
    const { store } = await mountButton(world)
    edit(store)
    await nextTick()
    mainButton().click()
    await flushPromises()
    button(t('editor.exportFile.saveAndExport'))!.click()
    await flushPromises()
    expect(panelsApi.saveContent).toHaveBeenCalledTimes(1)
    expect(vi.mocked(panelsApi.saveContent).mock.calls[0]![1]).toBe(3)
    expect(store.dirty).toBe(false)
    expect(calls().map((c) => c.key)).toEqual(['GET /panels/p1/export?version=4'])
    expect(clicks).toHaveLength(1)
    expect(dialogOpen()).toBe(false)
  })

  it('a failed save: no export, an error in the dialog', async () => {
    const { store } = await mountButton(world)
    vi.mocked(panelsApi.saveContent).mockRejectedValue(
      new ApiError({ status: 500, type: 'unknown', message: 'x' }),
    )
    edit(store)
    await nextTick()
    mainButton().click()
    await flushPromises()
    button(t('editor.exportFile.saveAndExport'))!.click()
    await flushPromises()
    expect(calls()).toHaveLength(0)
    expect(clicks).toHaveLength(0)
    expect(body().textContent).toContain(t('editor.exportFile.saveFailed'))
  })

  it('a conflict during the save closes the dialog and exports nothing', async () => {
    const { store } = await mountButton(world)
    vi.mocked(panelsApi.saveContent).mockRejectedValue(
      new ApiError({
        status: 409,
        type: 'panel_version_conflict',
        message: 's',
        currentVersion: 8,
      }),
    )
    edit(store)
    await nextTick()
    mainButton().click()
    await flushPromises()
    button(t('editor.exportFile.saveAndExport'))!.click()
    await flushPromises()
    expect(store.conflict).toBe(true)
    expect(calls()).toHaveLength(0)
    expect(dialogOpen()).toBe(false)
  })

  it('cancel closes the dialog without any request', async () => {
    const { store } = await mountButton(world)
    edit(store)
    await nextTick()
    mainButton().click()
    await flushPromises()
    button(t('common.cancel'))!.click()
    await flushPromises()
    expect(calls()).toHaveLength(0)
    expect(panelsApi.saveContent).not.toHaveBeenCalled()
  })

  it('409 on "export saved" emits conflict', async () => {
    routes = routeFetch({
      'GET /panels/p1/export?version=3': () =>
        jsonResponse(409, { type: 'panel_version_conflict', currentVersion: 6 }),
    })
    const { store } = await mountButton(world)
    edit(store)
    await nextTick()
    mainButton().click()
    await flushPromises()
    button(t('editor.exportFile.exportSaved'))!.click()
    await flushPromises()
    expect(conflicts).toEqual([6])
  })
})

describe('a stored v1 layout', () => {
  it('offers only "save and export" with the explanation', async () => {
    await mountButton(v1)
    mainButton().click()
    await flushPromises()
    expect(body().textContent).toContain(t('editor.exportFile.outdated'))
    expect(button(t('editor.exportFile.saveAndExport'))).toBeDefined()
    expect(button(t('editor.exportFile.exportSaved'))).toBeUndefined()
    expect(button(t('editor.exportFile.export'))).toBeUndefined()
    expect(calls()).toHaveLength(0)
  })

  it('save and export persists layout 2 and then exports the new version', async () => {
    const { store } = await mountButton(v1)
    mainButton().click()
    await flushPromises()
    button(t('editor.exportFile.saveAndExport'))!.click()
    await flushPromises()
    expect(vi.mocked(panelsApi.saveContent).mock.calls[0]![2].layoutVersion).toBe(2)
    expect(store.savedContent?.layoutVersion).toBe(2)
    expect(calls().map((c) => c.key)).toEqual(['GET /panels/p1/export?version=4'])
    expect(clicks).toHaveLength(1)
  })

  it('a trashed v1 panel shows the restore notice and sends no request', async () => {
    await mountButton(v1, { deletedAt: TRASHED })
    mainButton().click()
    await flushPromises()
    expect(
      body().querySelector('[data-testid="export-file-outdated-readonly"]')!.textContent,
    ).toContain(t('editor.exportFile.outdatedReadOnly'))
    expect(button(t('editor.exportFile.export'))).toBeUndefined()
    expect(button(t('editor.exportFile.saveAndExport'))).toBeUndefined()
    expect(calls()).toHaveLength(0)
    expect(clicks).toHaveLength(0)
  })
})
