import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import { fullPanelJson, jsonResponse, ldList, problem, routeFetch } from '@/test/http'
import { mountView } from '@/test/mountView'
import {
  menuItem,
  mountMenuBar,
  openMenu,
  press,
  settle,
  signIn,
  unmountMenuBars,
} from '@/test/menu'
import { applyLocale, t } from '@/i18n'
import HomeView from '../HomeView.vue'

let clicks: { href: string; download: string }[]

beforeEach(() => {
  vi.stubEnv('VITE_API_URL', 'https://api.test/api/v1')
  clicks = []
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:z'), revokeObjectURL: vi.fn() }),
  )
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicks.push({ href: this.href, download: this.download })
  })
})
afterEach(() => {
  unmountMenuBars()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  applyLocale('uk')
})

const p = (id: string, name = id) => fullPanelJson({ id, name })
const rowExportButtons = (w: VueWrapper) =>
  w.findAll('button').filter((b) => b.text() === t('panels.file.export'))

/** The home page with the app menu next to it; the File menu and its Backup submenu are rendered once. */
async function mountHome() {
  const m = await mountView(HomeView, '/', {}, (pinia) => signIn(pinia))
  mountMenuBar(m.pinia, m.router)
  await flushPromises()
  await openMenu('file')
  await press(document.querySelector('[data-testid="menu-file-backup"]'))
  return m
}
const exportAllButton = () => menuItem('menu-file-export-all')
const importItem = () => menuItem('menu-file-import')
const bulk = (w: VueWrapper) => w.find('[data-testid="bulk-result"]')
const lis = (w: VueWrapper) => w.findAll('[data-testid="bulk-result"] li').map((l) => l.text())

const zipResponse = (headers: Record<string, string> = {}) =>
  new Response('PK', {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="electrical-panels-2026-11-30.zip"',
      ...headers,
    },
  })
const fileResponse = () =>
  new Response('{}', {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': 'attachment; filename="a.json"',
    },
  })

async function chooseFiles(_wrapper: VueWrapper, files: File[]) {
  const input = document.querySelector<HTMLInputElement>('[data-testid="import-input"]')!
  Object.defineProperty(input, 'files', { value: files, configurable: true })
  Object.defineProperty(input, 'value', { set: vi.fn(), configurable: true })
  input.dispatchEvent(new Event('change'))
  await settle()
}
const jsonFile = (name = 'щит.json') =>
  new File(['{"formatVersion":1}'], name, { type: 'application/json' })
const zipFile = (name = 'pack.zip') => new File(['PK'], name, { type: 'application/zip' })

const okItem = (file: string, id = `id-${file}`, sc = 0) => ({
  file,
  status: 'imported',
  panel: { id, name: `Панель ${file}`, version: 1, shortCircuitCount: sc },
})
const failedItem = (
  file: string,
  violations: unknown[] = [{ code: 'import.invalid_json', message: 'm', propertyPath: '' }],
  extra = {},
) => ({
  file,
  status: 'failed',
  violations,
  ...extra,
})
const bulkBody = (results: unknown[]) => ({
  imported: results.filter((r) => (r as { status: string }).status === 'imported').length,
  failed: results.filter((r) => (r as { status: string }).status === 'failed').length,
  results,
})

describe('HomeView: Export all', () => {
  it('is enabled even for an empty list; the server answer is shown as an error', async () => {
    routeFetch({
      'GET /panels?page=1': () => ldList([]),
      'GET /panels/export': () =>
        jsonResponse(422, {
          violations: [{ propertyPath: '', message: 'none', code: 'export.nothing_to_export' }],
        }),
    })
    const { wrapper } = await mountHome()
    expect(exportAllButton().attributes('disabled')).toBeUndefined()
    await exportAllButton().trigger('click')
    expect(wrapper.findAll('.v-alert li').map((l) => l.text())).toEqual([
      t('panels.file.exportAllFailed'),
      t('violations.export.nothing_to_export'),
    ])
    expect(clicks).toHaveLength(0)
  })

  it('downloads the archive under the server name and shows the notice', async () => {
    const f = routeFetch({
      'GET /panels?page=1': () => ldList([p('a')]),
      'GET /panels/export': () => zipResponse({ 'X-Panels-Skipped': '0' }),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await exportAllButton().trigger('click')
    await flushPromises()
    expect(f.count('GET /panels/export')).toBe(1)
    expect(clicks).toEqual([{ href: 'blob:z', download: 'electrical-panels-2026-11-30.zip' }])
    expect(wrapper.get('[role="status"]').text()).toBe(
      t('panels.file.exportedAll', { name: 'electrical-panels-2026-11-30.zip' }),
    )
    expect(
      wrapper
        .findAll('.v-alert')
        .map((a) => a.text())
        .join(' '),
    ).not.toContain('Не експортовано')
  })

  it('shows an info alert about skipped panels next to the success notice', async () => {
    routeFetch({
      'GET /panels?page=1': () => ldList([p('a')]),
      'GET /panels/export': () => zipResponse({ 'X-Panels-Skipped': '2' }),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await exportAllButton().trigger('click')
    await flushPromises()
    const statuses = wrapper.findAll('[role="status"]').map((s) => s.text())
    expect(statuses).toEqual([
      t('panels.file.exportedAll', { name: 'electrical-panels-2026-11-30.zip' }),
      t('panels.file.skipped', { n: 2 }),
    ])
    expect(
      wrapper.find('.v-alert--variant-tonal.text-info, .bg-info, [class*="info"]').exists(),
    ).toBe(true)
  })

  it('disables Export all, Import and every per-row Export while it runs', async () => {
    let finish!: (r: Response) => void
    routeFetch({
      'GET /panels?page=1': () => ldList([p('a'), p('b')]),
      'GET /panels/export': () => new Promise<Response>((r) => (finish = r)) as never,
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await exportAllButton().trigger('click')
    await flushPromises()
    expect(exportAllButton().attributes('disabled')).toBeDefined()
    expect(importItem().attributes('disabled')).toBeDefined()
    expect(rowExportButtons(wrapper)).toHaveLength(2)
    expect(rowExportButtons(wrapper).every((b) => b.attributes('disabled') !== undefined)).toBe(
      true,
    )
    finish(zipResponse())
    await flushPromises()
    expect(exportAllButton().attributes('disabled')).toBeUndefined()
    expect(importItem().attributes('disabled')).toBeUndefined()
    expect(rowExportButtons(wrapper).every((b) => b.attributes('disabled') === undefined)).toBe(
      true,
    )
  })

  it('disables Export all while a per-row export runs', async () => {
    let finish!: (r: Response) => void
    routeFetch({
      'GET /panels?page=1': () => ldList([p('a')]),
      'GET /panels/a/export': () => new Promise<Response>((r) => (finish = r)) as never,
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await rowExportButtons(wrapper)[0]!.trigger('click')
    await flushPromises()
    expect(exportAllButton().attributes('disabled')).toBeDefined()
    finish(fileResponse())
    await flushPromises()
    expect(exportAllButton().attributes('disabled')).toBeUndefined()
  })

  it('disables Export all while importing', async () => {
    let finish!: (r: Response) => void
    routeFetch({
      'GET /panels?page=1': () => ldList([p('a')]),
      'POST /panels/import': () => new Promise<Response>((r) => (finish = r)) as never,
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await chooseFiles(wrapper, [zipFile()])
    await flushPromises()
    expect(exportAllButton().attributes('disabled')).toBeDefined()
    finish(jsonResponse(200, bulkBody([])))
    await flushPromises()
    expect(exportAllButton().attributes('disabled')).toBeUndefined()
  })

  it('shows the nothing_to_export error', async () => {
    routeFetch({
      'GET /panels?page=1': () => ldList([p('a')]),
      'GET /panels/export': () =>
        jsonResponse(422, {
          violations: [{ propertyPath: '', message: 'none', code: 'export.nothing_to_export' }],
        }),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await exportAllButton().trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.v-alert li').map((l) => l.text())).toEqual([
      t('panels.file.exportAllFailed'),
      t('violations.export.nothing_to_export'),
    ])
    expect(clicks).toHaveLength(0)
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    expect(exportAllButton().attributes('disabled')).toBeUndefined()
  })

  it('shows the 429 retry delay', async () => {
    routeFetch({
      'GET /panels?page=1': () => ldList([p('a')]),
      'GET /panels/export': () => problem(429, 'rate_limited', { 'Retry-After': '30' }),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await exportAllButton().trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.v-alert li').map((l) => l.text())).toEqual([
      t('panels.file.exportAllFailed'),
      t('errors.api.rate_limited_after', { seconds: 30 }),
    ])
  })
})

describe('HomeView: bulk import result', () => {
  it('imports several files (json + zip) and reports the aggregated summary', async () => {
    let posts = 0
    const f = routeFetch({
      'GET /panels?page=1': () => ldList(posts > 0 ? [p('a'), p('n1', 'Один'), p('n2')] : [p('a')]),
      'POST /panels/import': () =>
        ++posts === 1
          ? jsonResponse(201, p('n1', 'Один'))
          : jsonResponse(200, bulkBody([okItem('x.json', 'n2'), failedItem('y.json')])),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await chooseFiles(wrapper, [jsonFile('one.json'), zipFile('pack.zip')])
    await flushPromises()
    const types = f.calls
      .filter((c) => c.key === 'POST /panels/import')
      .map((c) => (c.init.headers as Record<string, string>)['Content-Type'])
    expect(types).toEqual(['application/json', 'application/zip'])
    expect(f.count('GET /panels?page=1')).toBe(2)
    expect(wrapper.findAll('.panel-list a').map((l) => l.text())).toContain('Один')
    expect(wrapper.get('[data-testid="bulk-result"] [role="status"]').text()).toBe(
      t('panels.file.summary', { imported: 2, failed: 1 }),
    )
    expect(lis(wrapper).some((x) => x.includes('one.json'))).toBe(true)
    expect(lis(wrapper).some((x) => x.includes('pack.zip / y.json'))).toBe(true)
  })

  it('lists failed entries first, then imported ones', async () => {
    routeFetch({
      'GET /panels?page=1': () => ldList([]),
      'POST /panels/import': () =>
        jsonResponse(200, bulkBody([okItem('a.json'), failedItem('b.json'), okItem('c.json')])),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await chooseFiles(wrapper, [zipFile()])
    await flushPromises()
    const items = lis(wrapper)
    const iFailed = items.findIndex((x) => x.includes('pack.zip / b.json'))
    const iA = items.findIndex((x) => x.includes('pack.zip / a.json'))
    const iC = items.findIndex((x) => x.includes('pack.zip / c.json'))
    expect(iFailed).toBeGreaterThanOrEqual(0)
    expect(iFailed).toBeLessThan(iA)
    expect(iA).toBeLessThan(iC)
    expect(items.join('\n')).toContain(t('violations.import.invalid_json'))
  })

  it('puts role=status on the summary only, not on the alert', async () => {
    routeFetch({
      'GET /panels?page=1': () => ldList([]),
      'POST /panels/import': () =>
        jsonResponse(200, bulkBody([okItem('a.json'), failedItem('b.json')])),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await chooseFiles(wrapper, [zipFile()])
    await flushPromises()
    const alert = wrapper.get('[data-testid="bulk-result"]')
    expect(alert.attributes('role')).not.toBe('status')
    const statuses = alert.findAll('[role="status"]')
    expect(statuses).toHaveLength(1)
    expect(statuses[0]!.element.tagName).toBe('P')
    expect(wrapper.findAll('[role="status"]')).toHaveLength(1)
  })

  it('shows "…and 25 more" for a failed entry whose violationCount exceeds the listed ones', async () => {
    const listed = Array.from({ length: 20 }, (_v, i) => ({
      code: 'import.invalid_value',
      message: 'm',
      propertyPath: `content.p${i}`,
    }))
    routeFetch({
      'GET /panels?page=1': () => ldList([]),
      'POST /panels/import': () =>
        jsonResponse(200, bulkBody([failedItem('big.json', listed, { violationCount: 35 })])),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await chooseFiles(wrapper, [zipFile()])
    await flushPromises()
    const items = lis(wrapper)
    expect(items).toContain(t('panels.file.moreViolations', { n: 25 }))
    expect(items.filter((x) => x.startsWith('content.p'))).toHaveLength(10)
  })

  it('shows the import.name_conflict and import.not_processed texts', async () => {
    routeFetch({
      'GET /panels?page=1': () => ldList([]),
      'POST /panels/import': () =>
        jsonResponse(
          200,
          bulkBody([
            failedItem('a.json', [
              { code: 'import.name_conflict', message: 'raw', propertyPath: '' },
            ]),
            failedItem('b.json', [
              { code: 'import.not_processed', message: 'raw', propertyPath: '' },
            ]),
          ]),
        ),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await chooseFiles(wrapper, [zipFile()])
    await flushPromises()
    const items = lis(wrapper)
    expect(items).toContain(t('violations.import.name_conflict'))
    expect(items).toContain(t('violations.import.not_processed'))
    expect(items).not.toContain('raw')
  })

  it('marks an imported entry with short circuits', async () => {
    routeFetch({
      'GET /panels?page=1': () => ldList([]),
      'POST /panels/import': () => jsonResponse(200, bulkBody([okItem('a.json', 'n1', 3)])),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await chooseFiles(wrapper, [zipFile()])
    await flushPromises()
    expect(lis(wrapper)[0]).toContain(
      t('panels.file.importedEntryShortCircuits', {
        file: 'pack.zip / a.json',
        name: 'Панель a.json',
        n: 3,
      }),
    )
    expect(wrapper.get('[data-testid="bulk-result"] a').attributes('href')).toBe('/panels/n1')
  })

  describe('collapse of the imported list', () => {
    const many = (n: number) => bulkBody(Array.from({ length: n }, (_v, i) => okItem(`f${i}.json`)))

    it('shows 20 imported entries without a toggle', async () => {
      routeFetch({
        'GET /panels?page=1': () => ldList([]),
        'POST /panels/import': () => jsonResponse(200, many(20)),
      })
      const { wrapper } = await mountHome()
      await flushPromises()
      await chooseFiles(wrapper, [zipFile()])
      await flushPromises()
      expect(wrapper.find('[data-testid="bulk-toggle-imported"]').exists()).toBe(false)
      expect(lis(wrapper)).toHaveLength(20)
    })

    it('collapses 21 imported entries behind a toggle that expands and collapses them', async () => {
      routeFetch({
        'GET /panels?page=1': () => ldList([]),
        'POST /panels/import': () => jsonResponse(200, many(21)),
      })
      const { wrapper } = await mountHome()
      await flushPromises()
      await chooseFiles(wrapper, [zipFile()])
      await flushPromises()
      const toggle = wrapper.get('[data-testid="bulk-toggle-imported"]')
      expect(toggle.text()).toBe(t('panels.file.showImported', { n: 21 }))
      expect(toggle.attributes('aria-expanded')).toBe('false')
      expect(lis(wrapper)).toHaveLength(0)
      expect(wrapper.get('[data-testid="bulk-result"] [role="status"]').text()).toBe(
        t('panels.file.summary', { imported: 21, failed: 0 }),
      )
      await toggle.trigger('click')
      expect(toggle.attributes('aria-expanded')).toBe('true')
      expect(lis(wrapper)).toHaveLength(21)
      await toggle.trigger('click')
      expect(lis(wrapper)).toHaveLength(0)
    })

    it('keeps failed entries visible while the imported ones are collapsed', async () => {
      const results = [
        ...Array.from({ length: 21 }, (_v, i) => okItem(`f${i}.json`)),
        failedItem('bad.json'),
      ]
      routeFetch({
        'GET /panels?page=1': () => ldList([]),
        'POST /panels/import': () => jsonResponse(200, bulkBody(results)),
      })
      const { wrapper } = await mountHome()
      await flushPromises()
      await chooseFiles(wrapper, [zipFile()])
      await flushPromises()
      expect(lis(wrapper).some((x) => x.includes('bad.json'))).toBe(true)
      expect(lis(wrapper).some((x) => x.includes('f0.json'))).toBe(false)
    })

    it('a new import collapses the list again', async () => {
      routeFetch({
        'GET /panels?page=1': () => ldList([]),
        'POST /panels/import': () => jsonResponse(200, many(21)),
      })
      const { wrapper } = await mountHome()
      await flushPromises()
      await chooseFiles(wrapper, [zipFile()])
      await flushPromises()
      await wrapper.get('[data-testid="bulk-toggle-imported"]').trigger('click')
      expect(lis(wrapper)).toHaveLength(21)
      await chooseFiles(wrapper, [zipFile('again.zip')])
      await flushPromises()
      expect(lis(wrapper)).toHaveLength(0)
    })
  })

  it('closes the alert with its close button', async () => {
    routeFetch({
      'GET /panels?page=1': () => ldList([]),
      'POST /panels/import': () => jsonResponse(200, bulkBody([okItem('a.json')])),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await chooseFiles(wrapper, [zipFile()])
    await flushPromises()
    expect(bulk(wrapper).exists()).toBe(true)
    await wrapper.get('[data-testid="bulk-result"] .v-alert__close button').trigger('click')
    await flushPromises()
    expect(bulk(wrapper).exists()).toBe(false)
  })

  it('shows an archive-level 422 as a failed entry with the archive name', async () => {
    routeFetch({
      'GET /panels?page=1': () => ldList([]),
      'POST /panels/import': () =>
        jsonResponse(422, {
          violations: [{ propertyPath: '', message: 'bad', code: 'import.invalid_archive' }],
        }),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await chooseFiles(wrapper, [zipFile('bad.zip')])
    await flushPromises()
    expect(wrapper.get('[data-testid="bulk-result"] [role="status"]').text()).toBe(
      t('panels.file.summary', { imported: 0, failed: 1 }),
    )
    const items = lis(wrapper)
    expect(items[0]).toContain(t('panels.file.failedEntry', { file: 'bad.zip' }))
    expect(items).toContain(t('violations.import.invalid_archive'))
  })

  it('rejects an archive over 50 MiB without uploading it', async () => {
    const f = routeFetch({ 'GET /panels?page=1': () => ldList([]) })
    const { wrapper } = await mountHome()
    await flushPromises()
    const big = zipFile('big.zip')
    Object.defineProperty(big, 'size', { value: 50 * 1024 * 1024 + 1 })
    await chooseFiles(wrapper, [big])
    await flushPromises()
    expect(f.count('POST /panels/import')).toBe(0)
    expect(lis(wrapper)).toContain(t('panels.file.tooLargeBulk'))
  })

  it('reports an unsupported extension without any upload', async () => {
    const f = routeFetch({ 'GET /panels?page=1': () => ldList([]) })
    const { wrapper } = await mountHome()
    await flushPromises()
    await chooseFiles(wrapper, [new File(['x'], 'notes.txt')])
    await flushPromises()
    expect(f.count('POST /panels/import')).toBe(0)
    expect(lis(wrapper)).toContain(t('panels.file.unsupportedName'))
  })

  it('stops after the first 429: later files are not sent and show the retry delay', async () => {
    const f = routeFetch({
      'GET /panels?page=1': () => ldList([]),
      'POST /panels/import': () => problem(429, 'rate_limited', { 'Retry-After': '90' }),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await chooseFiles(wrapper, [zipFile('a.zip'), zipFile('b.zip'), jsonFile('c.json')])
    await flushPromises()
    expect(f.count('POST /panels/import')).toBe(1)
    expect(
      lis(wrapper).filter((x) => x === t('errors.api.rate_limited_after', { seconds: 90 })),
    ).toHaveLength(3)
    expect(wrapper.get('[data-testid="bulk-result"] [role="status"]').text()).toBe(
      t('panels.file.summary', { imported: 0, failed: 3 }),
    )
  })

  it('shows the progress on the page while several files are processed', async () => {
    let finishSecond!: (r: Response) => void
    let n = 0
    routeFetch({
      'GET /panels?page=1': () => ldList([]),
      'POST /panels/import': () =>
        ++n === 1
          ? jsonResponse(201, p('n1'))
          : (new Promise<Response>((r) => (finishSecond = r)) as never),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await chooseFiles(wrapper, [jsonFile('a.json'), jsonFile('b.json')])
    await flushPromises()
    expect(wrapper.get('[role="status"]').text()).toBe(
      t('panels.file.importing', { done: 1, total: 2 }),
    )
    finishSecond(jsonResponse(201, p('n2')))
    await settle()
    expect(wrapper.text()).not.toContain(t('panels.file.importing', { done: 1, total: 2 }))
    expect(importItem().attributes('disabled')).toBeUndefined()
  })

  it('a single .json keeps the old flow (success alert with role=status, no bulk alert)', async () => {
    routeFetch({
      'GET /panels?page=1': () => ldList([]),
      'POST /panels/import': () => jsonResponse(201, p('n', 'Щит (імпорт)')),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await chooseFiles(wrapper, [jsonFile()])
    await flushPromises()
    expect(bulk(wrapper).exists()).toBe(false)
    expect(wrapper.get('[role="status"]').text()).toContain(
      t('panels.file.imported', { name: 'Щит (імпорт)' }),
    )
  })

  it('a single unsupported file is a bulk failure, not the single-file error', async () => {
    routeFetch({ 'GET /panels?page=1': () => ldList([]) })
    const { wrapper } = await mountHome()
    await flushPromises()
    await chooseFiles(wrapper, [new File(['x'], 'a.txt')])
    await flushPromises()
    expect(bulk(wrapper).exists()).toBe(true)
  })
})

describe('HomeView: notices are cleared across operations', () => {
  async function withBulkResult() {
    const f = routeFetch({
      'GET /panels?page=1': () => ldList([p('a')]),
      'POST /panels/import': () =>
        jsonResponse(200, bulkBody([okItem('x.json'), failedItem('y.json')])),
      'GET /panels/a/export': () => fileResponse(),
      'GET /panels/export': () => zipResponse({ 'X-Panels-Skipped': '1' }),
    })
    const m = await mountHome()
    await flushPromises()
    await chooseFiles(m.wrapper, [zipFile()])
    await flushPromises()
    return { ...m, f }
  }

  it('starting a per-row export clears the bulk result', async () => {
    const { wrapper } = await withBulkResult()
    expect(bulk(wrapper).exists()).toBe(true)
    await rowExportButtons(wrapper)[0]!.trigger('click')
    await flushPromises()
    expect(bulk(wrapper).exists()).toBe(false)
    expect(wrapper.get('[role="status"]').text()).toContain('a.json')
  })

  it('starting Export all clears the bulk result and a previous export notice', async () => {
    const { wrapper } = await withBulkResult()
    await exportAllButton().trigger('click')
    await flushPromises()
    expect(bulk(wrapper).exists()).toBe(false)
    expect(wrapper.findAll('[role="status"]').map((s) => s.text())).toEqual([
      t('panels.file.exportedAll', { name: 'electrical-panels-2026-11-30.zip' }),
      t('panels.file.skipped', { n: 1 }),
    ])
  })

  it('a following import clears the export notice and the skipped info', async () => {
    const { wrapper } = await withBulkResult()
    await exportAllButton().trigger('click')
    await flushPromises()
    expect(wrapper.findAll('[role="status"]')).toHaveLength(2)
    await chooseFiles(wrapper, [zipFile('second.zip')])
    await flushPromises()
    const text = wrapper
      .findAll('.v-alert')
      .map((a) => a.text())
      .join(' ')
    expect(text).not.toContain(
      t('panels.file.exportedAll', { name: 'electrical-panels-2026-11-30.zip' }),
    )
    expect(text).not.toContain(t('panels.file.skipped', { n: 1 }))
    expect(bulk(wrapper).exists()).toBe(true)
  })

  it('a following import clears an export error', async () => {
    const f = routeFetch({
      'GET /panels?page=1': () => ldList([p('a')]),
      'GET /panels/export': () => problem(429, 'rate_limited'),
      'POST /panels/import': () => jsonResponse(200, bulkBody([okItem('x.json')])),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await exportAllButton().trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain(t('panels.file.exportAllFailed'))
    await chooseFiles(wrapper, [zipFile()])
    await flushPromises()
    expect(wrapper.text()).not.toContain(t('panels.file.exportAllFailed'))
    expect(f.count('POST /panels/import')).toBe(1)
  })

  it('a single-file import result is cleared by Export all', async () => {
    routeFetch({
      'GET /panels?page=1': () => ldList([p('a')]),
      'POST /panels/import': () => jsonResponse(201, p('n', 'Щит')),
      'GET /panels/export': () => zipResponse(),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await chooseFiles(wrapper, [jsonFile()])
    await flushPromises()
    expect(wrapper.get('[role="status"]').text()).toContain('Щит')
    await exportAllButton().trigger('click')
    await flushPromises()
    expect(wrapper.findAll('[role="status"]')).toHaveLength(1)
    expect(wrapper.get('[role="status"]').text()).toContain(
      t('panels.file.exportedAll', { name: 'electrical-panels-2026-11-30.zip' }),
    )
  })
})

describe('HomeView: language switch re-translates the notices', () => {
  it('re-translates the bulk result (summary, failed headline, violation lines)', async () => {
    routeFetch({
      'GET /panels?page=1': () => ldList([]),
      'POST /panels/import': () =>
        jsonResponse(200, bulkBody([okItem('a.json'), failedItem('b.json')])),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await chooseFiles(wrapper, [zipFile()])
    await flushPromises()
    expect(wrapper.get('[data-testid="bulk-result"] [role="status"]').text()).toBe(
      'Імпортовано: 1, з помилками: 1',
    )
    applyLocale('en')
    await nextTick()
    expect(wrapper.get('[data-testid="bulk-result"] [role="status"]').text()).toBe(
      'Imported: 1, failed: 1',
    )
    expect(lis(wrapper)).toContain('The file is not valid JSON.')
    expect(wrapper.get('[data-testid="bulk-result"]').text()).not.toContain('Імпортовано')
  })

  it('re-translates the export-all notice and skipped info', async () => {
    routeFetch({
      'GET /panels?page=1': () => ldList([p('a')]),
      'GET /panels/export': () => zipResponse({ 'X-Panels-Skipped': '2' }),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await exportAllButton().trigger('click')
    await flushPromises()
    applyLocale('en')
    await nextTick()
    expect(wrapper.findAll('[role="status"]').map((s) => s.text())).toEqual([
      'Archive "electrical-panels-2026-11-30.zip" saved.',
      '2 panels were not exported: they use the old layout — open and save them.',
    ])
  })

  it('re-translates an export error', async () => {
    routeFetch({
      'GET /panels?page=1': () => ldList([p('a')]),
      'GET /panels/export': () =>
        jsonResponse(422, {
          violations: [{ propertyPath: '', message: 'none', code: 'export.nothing_to_export' }],
        }),
    })
    const { wrapper } = await mountHome()
    await flushPromises()
    await exportAllButton().trigger('click')
    await flushPromises()
    applyLocale('en')
    await nextTick()
    expect(wrapper.findAll('.v-alert li').map((l) => l.text())).toEqual([
      'The panels could not be exported:',
      'There are no panels to export.',
    ])
  })
})
