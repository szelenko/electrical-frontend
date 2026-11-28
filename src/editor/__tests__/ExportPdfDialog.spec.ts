import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref, nextTick, watch } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { panelsApi, type Panel } from '@/api/panels'
import { ApiError } from '@/api/problem'
import { updateInputCable } from '@/domain/commands'
import { computeLayoutV1 } from '@/domain/geometryV1'
import type { Pt } from '@/domain/geometry'
import {
  buildWorld,
  content,
  cw,
  element,
  id,
  inputCable,
  panelWire,
  pole,
  rail,
} from '@/domain/__tests__/helpers'
import type { PanelContent } from '@/domain/panelContent'
import { autoRouteFor } from '@/domain/routes'
import { checkShortCircuits } from '@/domain/shortCircuit'
import { t } from '@/i18n'
import { vuetify } from '@/plugins/vuetify'
import { useAuthStore } from '@/stores/auth'
import { usePanelEditorStore } from '@/stores/panelEditor'
import { jsonResponse, problem, routeFetch } from '@/test/http'
import ExportPdfDialog from '../ExportPdfDialog.vue'
import { provideEditorContext, type EditorContext } from '../useEditor'

const world = buildWorld()

/** A drawing far wider than 1108 mm: A4 would print below 1:4. */
const wide: PanelContent = {
  ...world,
  wires: [{ ...world.wires[0]!, bends: [{ x: 20_000, y: 3000 }] }, ...world.wires.slice(1)],
}

/** A v1 panel with a wire the conversion re-routes: it stays unsaved-as-v1 on the server. */
function v1Panel(): PanelContent {
  const base = content({
    layoutVersion: 1,
    inputCables: [inputCable(1, [2, 3])],
    rails: [rail(10, 24, 150, [element(20, 0, 2, 2)])],
  })
  const start = cw(id(2))
  const end = pole(id(20), 0, 'input')
  const bends = autoRouteFor(computeLayoutV1(base), { start, end }) as Pt[]
  return { ...base, wires: [panelWire(30, start, end, bends)] }
}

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

const pdfResponse = (headers: Record<string, string> = {}) =>
  new Response('%PDF-1.7', {
    status: 200,
    headers: { 'Content-Type': 'application/pdf', ...headers },
  })

let wrapper: VueWrapper | undefined
let ctx: EditorContext
let conflicts: (number | null)[]
let isOpen: { value: boolean }
let clicks: { href: string; download: string }[]
let fetchRoutes: ReturnType<typeof routeFetch>

async function mountDialog(c: PanelContent, over: Partial<Panel> = {}, open = true) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = useAuthStore()
  auth.user = { id: 'u1', email: 'a@b.c', emailVerified: true, twoFactorEnabled: false } as never
  auth.status = 'authenticated'
  vi.spyOn(panelsApi, 'get').mockResolvedValue(panelOf(c, over))
  const store = usePanelEditorStore()
  await store.load('p1')
  conflicts = []
  // like PanelView: mounted closed, opened by the button (the paper is suggested on opening)
  const model = ref(false)
  isOpen = model
  const Host = defineComponent({
    setup() {
      ctx = provideEditorContext()
      return () =>
        h(ExportPdfDialog, {
          modelValue: model.value,
          'onUpdate:modelValue': (v: boolean) => (model.value = v),
          onConflict: (v: number | null) => conflicts.push(v),
        })
    },
  })
  wrapper = mount(Host, { global: { plugins: [pinia, vuetify] }, attachTo: document.body })
  await flushPromises()
  model.value = open
  await flushPromises()
  await nextTick()
  return { store }
}

const body = () => document.body
const button = (name: string) =>
  [...body().querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.textContent?.trim() === name,
  )
const radio = (value: string) =>
  body().querySelector<HTMLInputElement>(`input[type="radio"][value="${value}"]`)!
const sentBody = () => {
  const call = fetchRoutes.calls.find((x) => x.key === 'POST /panels/p1/pdf')
  return call ? JSON.parse(call.init.body as string) : null
}
const pdfCalls = () => fetchRoutes.calls.filter((x) => x.key === 'POST /panels/p1/pdf').length

beforeEach(() => {
  vi.restoreAllMocks()
  clicks = []
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:pdf'), revokeObjectURL: vi.fn() }),
  )
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicks.push({ href: this.href, download: this.download })
  })
  fetchRoutes = routeFetch({ 'POST /panels/p1/pdf': () => pdfResponse() })
  vi.spyOn(panelsApi, 'saveContent').mockImplementation(async (_id, version, c) =>
    panelOf(c, { version: version + 1, shortCircuits: checkShortCircuits(c) }),
  )
})

afterEach(() => {
  vi.useRealTimers()
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

describe('paper pre-selection', () => {
  it('pre-selects A4 and the drawing orientation for a normal drawing, with the scale text', async () => {
    await mountDialog(world)
    expect(radio('A4').checked).toBe(true)
    expect(radio('A3').checked).toBe(false)
    expect(radio('landscape').checked || radio('portrait').checked).toBe(true)
    expect(body().querySelector('[data-testid="export-scale"]')!.textContent).toMatch(/A4.*1:\d/)
    expect(body().textContent).not.toContain(t('editor.export.suggestA3'))
  })

  it('pre-selects A3 with the explanation for a drawing that would print below 1:4 on A4', async () => {
    await mountDialog(wide)
    expect(radio('A3').checked).toBe(true)
    expect(radio('A4').checked).toBe(false)
    expect(radio('landscape').checked).toBe(true)
    expect(body().textContent).toContain(t('editor.export.suggestA3'))
    expect(body().querySelector('[data-testid="export-scale"]')!.textContent).toContain('A3')
  })

  it('updates the scale text when the user picks another paper', async () => {
    await mountDialog(wide)
    const before = body().querySelector('[data-testid="export-scale"]')!.textContent
    radio('A4').click()
    await nextTick()
    const after = body().querySelector('[data-testid="export-scale"]')!.textContent
    expect(after).not.toBe(before)
    expect(after).toContain('A4')
  })

  it('suggests again each time the dialog is reopened', async () => {
    await mountDialog(wide)
    radio('A4').click()
    await nextTick()
    expect(radio('A4').checked).toBe(true)
    isOpen.value = false
    await flushPromises()
    isOpen.value = true
    await flushPromises()
    expect(radio('A3').checked).toBe(true)
  })
})

describe('export of a clean panel', () => {
  it('has no unsaved warning, one primary export button and no save-and-export', async () => {
    await mountDialog(world)
    expect(body().querySelector('[data-testid="export-unsaved"]')).toBeNull()
    expect(button(t('editor.export.export'))).toBeDefined()
    expect(button(t('editor.export.saveAndExport'))).toBeUndefined()
    expect(button(t('editor.export.exportSaved'))).toBeUndefined()
  })

  it('sends version, paper, orientation, timeZone, svg and table, then downloads the blob', async () => {
    fetchRoutes = routeFetch({
      'POST /panels/p1/pdf': () =>
        pdfResponse({
          'Content-Disposition': `attachment; filename*=UTF-8''%D0%A9%D0%B8%D1%82.pdf`,
        }),
    })
    await mountDialog(world)
    radio('A3').click()
    radio('portrait').click()
    await nextTick()
    button(t('editor.export.export'))!.click()
    await flushPromises()

    const sent = sentBody()
    expect(sent).toMatchObject({
      version: 3,
      paper: 'A3',
      orientation: 'portrait',
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })
    expect(sent.svg).toMatch(/^<svg /)
    expect(sent.table.title).toBe(t('panels.view.showTable'))
    expect(sent.table.sections.length).toBeGreaterThan(3)
    expect(clicks).toEqual([{ href: 'blob:pdf', download: 'Щит.pdf' }])
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1)
    expect(vi.mocked(URL.createObjectURL).mock.calls[0]![0]).toBeInstanceOf(Blob)
  })

  it('closes the dialog and says the file was downloaded', async () => {
    await mountDialog(world)
    // the fallback name carries the export moment: <name>_<dd-mm-yyyy_HH-ii>.pdf
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 28, 23, 54))
    button(t('editor.export.export'))!.click()
    await flushPromises()
    expect(isOpen.value).toBe(false)
    expect(ctx.notice.value).toEqual({
      text: t('editor.export.done', { name: 'Щит А_28-11-2026_23-54.pdf' }),
      tone: 'info',
    })
  })

  it('shows the working state and blocks the buttons while the request runs', async () => {
    let finish!: (r: Response) => void
    fetchRoutes = routeFetch({
      'POST /panels/p1/pdf': () => new Promise<Response>((res) => (finish = res)) as never,
    })
    await mountDialog(world)
    button(t('editor.export.export'))!.click()
    await flushPromises()
    expect(body().querySelector('[role="status"]')!.textContent).toBe(t('editor.export.working'))
    expect(button(t('editor.export.export'))!.disabled).toBe(true)
    expect(button(t('common.cancel'))!.disabled).toBe(true)
    expect(clicks).toHaveLength(0)
    finish(pdfResponse())
    await flushPromises()
    expect(body().querySelector('[role="status"]')).toBeNull()
    expect(clicks).toHaveLength(1)
  })

  it('cancel closes without a request', async () => {
    await mountDialog(world)
    button(t('common.cancel'))!.click()
    await flushPromises()
    expect(isOpen.value).toBe(false)
    expect(pdfCalls()).toBe(0)
  })

  it('exports the server short circuits of the saved version (halo in the svg)', async () => {
    await mountDialog(world, {
      shortCircuits: [{ sources: [id(2), id(3)], wireIds: [id(30)], terminals: [] }],
    })
    button(t('editor.export.export'))!.click()
    await flushPromises()
    expect(sentBody().svg).toContain('#ff00ff')
    expect(JSON.stringify(sentBody().table)).toContain(
      t('panels.summary.foundShortCircuits', { n: 1 }),
    )
  })
})

describe('unsaved changes (the dirty branch)', () => {
  const edit = (store: ReturnType<typeof usePanelEditorStore>) =>
    store.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.changeVoltage')

  it('warns and offers both "export saved" and "save and export"', async () => {
    const { store } = await mountDialog(world)
    edit(store)
    await nextTick()
    expect(body().querySelector('[data-testid="export-unsaved"]')!.textContent).toContain(
      t('editor.export.unsaved'),
    )
    expect(button(t('editor.export.exportSaved'))).toBeDefined()
    expect(button(t('editor.export.saveAndExport'))).toBeDefined()
    expect(button(t('editor.export.export'))).toBeUndefined()
  })

  it('"export the saved version" sends the saved content and version without saving', async () => {
    const { store } = await mountDialog(world)
    edit(store)
    await nextTick()
    button(t('editor.export.exportSaved'))!.click()
    await flushPromises()
    expect(panelsApi.saveContent).not.toHaveBeenCalled()
    const table = JSON.stringify(sentBody().table)
    expect(sentBody().version).toBe(3)
    expect(table).toContain('230')
    expect(table).not.toContain('400')
    expect(store.dirty).toBe(true)
    expect(clicks).toHaveLength(1)
  })

  it('"save and export" saves first, then exports the new version with the edit', async () => {
    const { store } = await mountDialog(world)
    edit(store)
    await nextTick()
    button(t('editor.export.saveAndExport'))!.click()
    await flushPromises()
    expect(panelsApi.saveContent).toHaveBeenCalledTimes(1)
    expect(vi.mocked(panelsApi.saveContent).mock.calls[0]![1]).toBe(3)
    expect(store.dirty).toBe(false)
    expect(sentBody().version).toBe(4)
    expect(JSON.stringify(sentBody().table)).toContain('400')
    expect(clicks).toHaveLength(1)
    expect(isOpen.value).toBe(false)
  })

  it('does not export when the save fails: the error is shown and the dialog stays open', async () => {
    const { store } = await mountDialog(world)
    vi.mocked(panelsApi.saveContent).mockRejectedValue(
      new ApiError({ status: 500, type: 'unknown', message: 'x' }),
    )
    edit(store)
    await nextTick()
    button(t('editor.export.saveAndExport'))!.click()
    await flushPromises()
    expect(pdfCalls()).toBe(0)
    expect(clicks).toHaveLength(0)
    expect(isOpen.value).toBe(true)
    expect(body().textContent).toContain(t('editor.export.saveFailed'))
  })

  it('closes without exporting when the save finds a conflict (the page shows its dialog)', async () => {
    const { store } = await mountDialog(world)
    vi.mocked(panelsApi.saveContent).mockRejectedValue(
      new ApiError({
        status: 409,
        type: 'panel_version_conflict',
        message: 'stale',
        currentVersion: 8,
      }),
    )
    edit(store)
    await nextTick()
    button(t('editor.export.saveAndExport'))!.click()
    await flushPromises()
    expect(store.conflict).toBe(true)
    expect(pdfCalls()).toBe(0)
    expect(isOpen.value).toBe(false)
  })

  it('has no save-and-export for a read-only (trashed) panel and exports the saved version', async () => {
    const { store } = await mountDialog(world, { deletedAt: '2026-02-01T00:00:00+00:00' })
    expect(store.readOnly).toBe(true)
    expect(body().querySelector('[data-testid="export-unsaved"]')).toBeNull()
    button(t('editor.export.export'))!.click()
    await flushPromises()
    expect(pdfCalls()).toBe(1)
    expect(clicks).toHaveLength(1)
  })
})

describe('version conflict (409) on export', () => {
  it('emits conflict with the current version and closes the dialog', async () => {
    fetchRoutes = routeFetch({
      'POST /panels/p1/pdf': () =>
        jsonResponse(409, { type: 'panel_version_conflict', title: 'c', currentVersion: 9 }),
    })
    await mountDialog(world)
    button(t('editor.export.export'))!.click()
    await flushPromises()
    expect(conflicts).toEqual([9])
    expect(isOpen.value).toBe(false)
    expect(clicks).toHaveLength(0)
  })

  it('emits null when the current version is unknown', async () => {
    fetchRoutes = routeFetch({
      'POST /panels/p1/pdf': () => jsonResponse(409, { type: 'panel_version_conflict' }),
    })
    await mountDialog(world)
    button(t('editor.export.export'))!.click()
    await flushPromises()
    expect(conflicts).toEqual([null])
  })

  it('a plain 409 status is a conflict too', async () => {
    fetchRoutes = routeFetch({ 'POST /panels/p1/pdf': () => jsonResponse(409, { title: 'x' }) })
    await mountDialog(world)
    button(t('editor.export.export'))!.click()
    await flushPromises()
    expect(conflicts).toHaveLength(1)
  })
})

describe('a v1 layout', () => {
  it('offers only save and export and explains why', async () => {
    const { store } = await mountDialog(v1Panel())
    expect(store.savedContent?.layoutVersion).toBe(1)
    expect(body().textContent).toContain(t('editor.export.outdated'))
    expect(button(t('editor.export.exportSaved'))).toBeUndefined()
    expect(pdfCalls()).toBe(0)
  })

  it('still allows save and export: the save persists layout 2, then the export runs', async () => {
    const { store } = await mountDialog(v1Panel())
    expect(button(t('editor.export.saveAndExport'))!.disabled).toBe(false)
    button(t('editor.export.saveAndExport'))!.click()
    await flushPromises()
    expect(vi.mocked(panelsApi.saveContent).mock.calls[0]![2].layoutVersion).toBe(2)
    expect(store.savedContent?.layoutVersion).toBe(2)
    expect(pdfCalls()).toBe(1)
    expect(clicks).toHaveLength(1)
  })

  it('does not warn about v1 for a v2 panel', async () => {
    await mountDialog(world)
    expect(body().textContent).not.toContain(t('editor.export.outdated'))
  })
})

describe('export errors', () => {
  const failWith = async (response: () => Response) => {
    fetchRoutes = routeFetch({ 'POST /panels/p1/pdf': response })
    await mountDialog(world)
    button(t('editor.export.export'))!.click()
    await flushPromises()
  }

  it('429 with Retry-After: shows the wait, keeps the dialog open and re-enables export', async () => {
    await failWith(() => problem(429, 'rate_limited', { 'Retry-After': '20' }))
    expect(body().textContent).toContain(t('errors.pdf.rateLimitedAfter', { seconds: 20 }))
    expect(isOpen.value).toBe(true)
    expect(button(t('editor.export.export'))!.disabled).toBe(false)
    expect(clicks).toHaveLength(0)
  })

  it('502: shows the render-failed text', async () => {
    await failWith(() => jsonResponse(502, { title: 'pdf.render_failed' }))
    expect(body().textContent).toContain(t('errors.pdf.renderFailed'))
  })

  it('413 with an HTML body: shows the too-large text', async () => {
    await failWith(
      () =>
        new Response('<html>413</html>', { status: 413, headers: { 'Content-Type': 'text/html' } }),
    )
    expect(body().textContent).toContain(t('errors.pdf.tooLarge'))
  })

  it('422 pdf.layout_outdated: shows the translated violation', async () => {
    await failWith(() =>
      jsonResponse(422, {
        type: 'validation_error',
        violations: [
          { propertyPath: 'panel', message: 'RAW', code: 'pdf.layout_outdated', parameters: {} },
        ],
      }),
    )
    expect(body().textContent).toContain(t('violations.pdf.layout_outdated'))
    expect(body().textContent).not.toContain('RAW')
  })

  it('a network failure shows the generic text', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    await mountDialog(world)
    button(t('editor.export.export'))!.click()
    await flushPromises()
    expect(body().textContent).toContain(t('errors.api.network'))
  })

  it('a retry after an error clears the message and downloads', async () => {
    let calls = 0
    fetchRoutes = routeFetch({
      'POST /panels/p1/pdf': () => (calls++ === 0 ? jsonResponse(502, {}) : pdfResponse()),
    })
    await mountDialog(world)
    button(t('editor.export.export'))!.click()
    await flushPromises()
    expect(body().textContent).toContain(t('errors.pdf.renderFailed'))
    button(t('editor.export.export'))!.click()
    await flushPromises()
    expect(clicks).toHaveLength(1)
    expect(isOpen.value).toBe(false)
  })

  it('clears the previous error when the dialog is reopened', async () => {
    await failWith(() => jsonResponse(502, {}))
    isOpen.value = false
    await flushPromises()
    isOpen.value = true
    await flushPromises()
    expect(body().textContent).not.toContain(t('errors.pdf.renderFailed'))
  })
})

describe('a stored v1 panel in the dialog', () => {
  it('offers only "save and export": no plain export, no "export saved"', async () => {
    await mountDialog(v1Panel())
    expect(button(t('editor.export.saveAndExport'))).toBeDefined()
    expect(button(t('editor.export.saveAndExport'))!.disabled).toBe(false)
    expect(button(t('editor.export.export'))).toBeUndefined()
    expect(button(t('editor.export.exportSaved'))).toBeUndefined()
    expect(body().textContent).toContain(t('editor.export.outdated'))
    expect(body().textContent).not.toContain(t('editor.export.outdatedReadOnly'))
  })

  it('a stored v1 panel with no re-routed wire is outdated too', async () => {
    await mountDialog(content({ layoutVersion: 1, inputCables: [inputCable(1, [2, 3])] }))
    expect(button(t('editor.export.saveAndExport'))).toBeDefined()
    expect(button(t('editor.export.export'))).toBeUndefined()
  })

  it('a trashed v1 panel has a disabled export button and the read-only text, no save', async () => {
    const { store } = await mountDialog(v1Panel(), { deletedAt: '2026-02-01T00:00:00+00:00' })
    expect(store.readOnly).toBe(true)
    const exportButton = button(t('editor.export.export'))
    expect(exportButton).toBeDefined()
    expect(exportButton!.disabled).toBe(true)
    expect(body().textContent).toContain(t('editor.export.outdatedReadOnly'))
    expect(body().textContent).not.toContain(t('editor.export.outdated'))
    expect(button(t('editor.export.saveAndExport'))).toBeUndefined()
    exportButton!.click()
    await flushPromises()
    expect(pdfCalls()).toBe(0)
    expect(clicks).toHaveLength(0)
  })

  it('a trashed v2 panel keeps an enabled export button', async () => {
    await mountDialog(world, { deletedAt: '2026-02-01T00:00:00+00:00' })
    expect(button(t('editor.export.export'))!.disabled).toBe(false)
  })
})

describe('save and export announces the save', () => {
  /** Every notice the editor context shows, in order. */
  function recordNotices() {
    const seen: { text: string; tone: string }[] = []
    watch(
      ctx.notice,
      (n) => {
        if (n) seen.push({ text: n.text, tone: n.tone })
      },
      { flush: 'sync' },
    )
    return seen
  }
  const edit = (store: ReturnType<typeof usePanelEditorStore>) =>
    store.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.changeVoltage')

  it('says panels.view.saved (info), then that the file was downloaded', async () => {
    const { store } = await mountDialog(world)
    const seen = recordNotices()
    edit(store)
    await nextTick()
    button(t('editor.export.saveAndExport'))!.click()
    await flushPromises()
    expect(seen).toHaveLength(2)
    expect(seen[0]).toEqual({ text: t('panels.view.saved'), tone: 'info' })
    expect(seen[1]!.text).toContain('.pdf')
    expect(seen[1]!.tone).toBe('info')
  })

  it('says panels.view.savedWithShortCircuits (error tone) when the saved panel has short circuits', async () => {
    const { store } = await mountDialog(world)
    vi.mocked(panelsApi.saveContent).mockImplementation(async (_id, version, c) =>
      panelOf(c, {
        version: version + 1,
        shortCircuits: [{ sources: [id(2), id(3)], wireIds: [id(30)], terminals: [] }],
      }),
    )
    const seen = recordNotices()
    edit(store)
    await nextTick()
    button(t('editor.export.saveAndExport'))!.click()
    await flushPromises()
    expect(seen[0]).toEqual({
      text: t('panels.view.savedWithShortCircuits', { n: 1 }),
      tone: 'error',
    })
    expect(seen[0]!.text).not.toBe(t('panels.view.saved'))
    expect(clicks).toHaveLength(1)
  })

  it('says nothing about a save that failed', async () => {
    const { store } = await mountDialog(world)
    vi.mocked(panelsApi.saveContent).mockRejectedValue(
      new ApiError({ status: 500, type: 'unknown', message: 'x' }),
    )
    const seen = recordNotices()
    edit(store)
    await nextTick()
    button(t('editor.export.saveAndExport'))!.click()
    await flushPromises()
    expect(seen.map((n) => n.text)).not.toContain(t('panels.view.saved'))
  })
})

describe('the panel changes while an export is running', () => {
  /** A fetch that answers only when told to. */
  function deferredPdf() {
    let finish!: (r: Response) => void
    fetchRoutes = routeFetch({
      'POST /panels/p1/pdf': () => new Promise<Response>((res) => (finish = res)) as never,
    })
    return (r: Response) => finish(r)
  }
  const noOutcome = (seen: unknown[]) => {
    expect(clicks).toHaveLength(0)
    expect(conflicts).toEqual([])
    expect(URL.createObjectURL).not.toHaveBeenCalled()
    expect(seen).toEqual([])
  }
  function recordNotices() {
    const seen: string[] = []
    watch(ctx.notice, (n) => n && seen.push(n.text), { flush: 'sync' })
    return seen
  }

  it('export: a finished PDF of the previous panel is not downloaded or announced', async () => {
    const answer = deferredPdf()
    const { store } = await mountDialog(world)
    const seen = recordNotices()
    button(t('editor.export.export'))!.click()
    await flushPromises()
    store.panelId = 'p2'
    answer(pdfResponse())
    await flushPromises()
    noOutcome(seen)
    expect(isOpen.value).toBe(true)
    expect(body().querySelector('[role="status"]')).toBeNull() // the working state is cleared
  })

  it('export: a 409 of the previous panel emits no conflict and does not close the dialog', async () => {
    const answer = deferredPdf()
    const { store } = await mountDialog(world)
    const seen = recordNotices()
    button(t('editor.export.export'))!.click()
    await flushPromises()
    store.panelId = 'p2'
    answer(jsonResponse(409, { type: 'panel_version_conflict', currentVersion: 9 }))
    await flushPromises()
    noOutcome(seen)
    expect(isOpen.value).toBe(true)
  })

  it('export: an error of the previous panel is not shown', async () => {
    const answer = deferredPdf()
    const { store } = await mountDialog(world)
    button(t('editor.export.export'))!.click()
    await flushPromises()
    store.panelId = 'p2'
    answer(jsonResponse(502, {}))
    await flushPromises()
    expect(body().textContent).not.toContain(t('errors.pdf.renderFailed'))
  })

  it('export: the same panel still downloads (control)', async () => {
    const answer = deferredPdf()
    await mountDialog(world)
    button(t('editor.export.export'))!.click()
    await flushPromises()
    answer(pdfResponse())
    await flushPromises()
    expect(clicks).toHaveLength(1)
  })

  describe('save and export', () => {
    const edit = (store: ReturnType<typeof usePanelEditorStore>) =>
      store.apply(updateInputCable(id(1), { voltage: 400 }), 'editor.history.changeVoltage')

    it('during the save: no export, no announcement, no conflict', async () => {
      const { store } = await mountDialog(world)
      let finishSave!: (p: Panel) => void
      vi.mocked(panelsApi.saveContent).mockImplementation(
        (_id, version, c) =>
          new Promise<Panel>(
            (res) => (finishSave = () => res(panelOf(c, { version: version + 1 }))),
          ),
      )
      const seen = recordNotices()
      edit(store)
      await nextTick()
      button(t('editor.export.saveAndExport'))!.click()
      await flushPromises()
      store.panelId = 'p2'
      finishSave(panelOf(world))
      await flushPromises()
      noOutcome(seen)
      expect(pdfCalls()).toBe(0)
    })

    it('during the save, a 409 emits no conflict and does not close the dialog', async () => {
      const { store } = await mountDialog(world)
      let failSave!: () => void
      vi.mocked(panelsApi.saveContent).mockImplementation(
        () =>
          new Promise<Panel>((_res, rej) => {
            failSave = () =>
              rej(
                new ApiError({
                  status: 409,
                  type: 'panel_version_conflict',
                  message: 's',
                  currentVersion: 8,
                }),
              )
          }),
      )
      const seen = recordNotices()
      edit(store)
      await nextTick()
      button(t('editor.export.saveAndExport'))!.click()
      await flushPromises()
      store.panelId = 'p2'
      failSave()
      await flushPromises()
      noOutcome(seen)
      expect(isOpen.value).toBe(true)
    })

    it('during the export that follows the save: no download, no "downloaded" notice, no conflict on 409', async () => {
      const answer = deferredPdf()
      const { store } = await mountDialog(world)
      edit(store)
      await nextTick()
      button(t('editor.export.saveAndExport'))!.click()
      await flushPromises() // the save is done, the export request is pending
      expect(pdfCalls()).toBe(1)
      const seen = recordNotices()
      store.panelId = 'p2'
      answer(jsonResponse(409, { type: 'panel_version_conflict', currentVersion: 9 }))
      await flushPromises()
      noOutcome(seen)
      expect(isOpen.value).toBe(true)
    })

    it('during the export that follows the save: a finished PDF is not downloaded', async () => {
      const answer = deferredPdf()
      const { store } = await mountDialog(world)
      edit(store)
      await nextTick()
      button(t('editor.export.saveAndExport'))!.click()
      await flushPromises()
      const seen = recordNotices()
      store.panelId = 'p2'
      answer(pdfResponse())
      await flushPromises()
      expect(clicks).toHaveLength(0)
      noOutcome(seen)
    })
  })
})
