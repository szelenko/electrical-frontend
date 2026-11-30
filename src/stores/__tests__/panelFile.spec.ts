import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { applyLocale, t } from '@/i18n'
import { panelsApi, type Panel } from '@/api/panels'
import { ApiError } from '@/api/problem'
import { buildWorld } from '@/domain/__tests__/helpers'
import { usePanelFileStore } from '../panelFile'

let store: ReturnType<typeof usePanelFileStore>
let clicks: string[]

beforeEach(() => {
  setActivePinia(createPinia())
  store = usePanelFileStore()
  clicks = []
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:f'), revokeObjectURL: vi.fn() }),
  )
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    clicks.push(this.download)
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  applyLocale('uk')
})

const deferred = <T>() => {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((a, b) => {
    resolve = a
    reject = b
  })
  return { promise, resolve, reject }
}
const panel = (id = 'n', shortCircuits: unknown[] = []) =>
  ({ id, name: `Щит ${id}`, shortCircuits, content: buildWorld() }) as unknown as Panel
const file = (name: string) => new File(['{}'], name)
const problem = (
  status: number,
  type: ConstructorParameters<typeof ApiError>[0]['type'] = 'unknown',
) => new ApiError({ status, type, message: 'm' })
const archive = (skipped = 0) => ({ blob: new Blob(['PK']), filename: 'all.zip', skipped })

describe('busy flags', () => {
  it('is idle initially', () => {
    expect([store.busy, store.importing, store.exportingAll, store.busyId]).toEqual([
      false,
      false,
      false,
      null,
    ])
  })

  it('a single export marks its id busy, then clears it', async () => {
    const d = deferred<{ blob: Blob; filename: string }>()
    vi.spyOn(panelsApi, 'exportFile').mockReturnValue(d.promise)
    const run = store.exportPanel('p1', 'a')
    expect(store.busyId).toBe('p1')
    expect(store.busy).toBe(true)
    d.resolve({ blob: new Blob([]), filename: 'a.json' })
    await run
    expect(store.busyId).toBeNull()
    expect(store.busy).toBe(false)
  })

  it('export all sets exportingAll while running and clears it after a failure too', async () => {
    const d = deferred<ReturnType<typeof archive>>()
    vi.spyOn(panelsApi, 'exportAll').mockReturnValue(d.promise)
    const run = store.exportAll()
    expect(store.exportingAll).toBe(true)
    expect(store.busy).toBe(true)
    d.reject(problem(500))
    await run
    expect(store.exportingAll).toBe(false)
    expect(store.busy).toBe(false)
  })

  it('an import sets importing while running', async () => {
    const d = deferred<Panel>()
    vi.spyOn(panelsApi, 'importFile').mockReturnValue(d.promise)
    const run = store.importSelected([file('a.json')], 'uk')
    expect(store.importing).toBe(true)
    expect(store.busy).toBe(true)
    d.resolve(panel())
    await run
    expect(store.importing).toBe(false)
  })

  it('while busy every other operation is ignored', async () => {
    const d = deferred<Panel>()
    const importFile = vi.spyOn(panelsApi, 'importFile').mockReturnValue(d.promise)
    const exportFile = vi.spyOn(panelsApi, 'exportFile')
    const exportAll = vi.spyOn(panelsApi, 'exportAll')
    const run = store.importSelected([file('a.json')], 'uk')
    await store.exportPanel('p', 'n')
    await store.exportAll()
    await store.importSelected([file('b.json')], 'uk')
    expect(importFile).toHaveBeenCalledTimes(1)
    expect(exportFile).not.toHaveBeenCalled()
    expect(exportAll).not.toHaveBeenCalled()
    d.resolve(panel())
    await run
  })

  it('importSelected with no files does nothing', async () => {
    const importFile = vi.spyOn(panelsApi, 'importFile')
    await store.importSelected([], 'uk')
    expect(importFile).not.toHaveBeenCalled()
    expect(store.importing).toBe(false)
  })
})

describe('export', () => {
  it('a single export downloads, sets the localised notice and clears earlier reports', async () => {
    vi.spyOn(panelsApi, 'exportFile').mockResolvedValue({ blob: new Blob([]), filename: 'a.json' })
    store.imported = { id: 'x', name: 'старий', shortCircuits: 0 }
    await store.exportPanel('p1', 'a')
    expect(clicks).toEqual(['a.json'])
    expect(store.notice).toBe(t('panels.file.exported', { name: 'a.json' }))
    expect(store.imported).toBeNull()
    applyLocale('en')
    expect(store.notice).toBe('File "a.json" saved.')
  })

  it('a failed export has the headline and the refusal lines, no notice', async () => {
    vi.spyOn(panelsApi, 'exportFile').mockRejectedValue(problem(500))
    await store.exportPanel('p1', 'a')
    expect(store.notice).toBe('')
    expect(store.errors[0]).toBe(t('panels.file.exportFailed'))
    expect(store.errors.length).toBeGreaterThan(1)
    expect(clicks).toEqual([])
  })

  it('export all: notice and skipped info, then failure replaces them', async () => {
    const spy = vi.spyOn(panelsApi, 'exportAll').mockResolvedValueOnce(archive(2))
    await store.exportAll()
    expect(clicks).toEqual(['all.zip'])
    expect(store.notice).toBe(t('panels.file.exportedAll', { name: 'all.zip' }))
    expect(store.skippedNotice).toContain('2')
    spy.mockRejectedValueOnce(problem(500))
    await store.exportAll()
    expect(store.notice).toBe('')
    expect(store.skippedNotice).toBe('')
    expect(store.errors[0]).toBe(t('panels.file.exportAllFailed'))
  })

  it('a trashed export of an outdated layout shows the restore hint', async () => {
    vi.spyOn(panelsApi, 'exportFile').mockRejectedValue(
      new ApiError({
        status: 422,
        type: 'validation',
        message: 'm',
        violations: { '': ['old'] },
        violationDetails: {
          '': [{ code: 'export.layout_outdated', message: 'old', parameters: {} }],
        },
      }),
    )
    await store.exportPanel('t', 'a', true)
    expect(store.errors).toEqual([t('panels.file.exportFailed'), t('panels.file.outdatedTrashed')])
  })
})

describe('import', () => {
  it('a single .json goes through the single import with the UI language', async () => {
    const spy = vi.spyOn(panelsApi, 'importFile').mockResolvedValue(panel('n'))
    const f = file('щит.json')
    await store.importSelected([f], 'en')
    expect(spy).toHaveBeenCalledWith(f, 'en')
    expect(store.imported).toEqual({ id: 'n', name: 'Щит n', shortCircuits: 0 })
    expect(store.bulkResult).toBeNull()
    expect(store.importErrors).toEqual([])
  })

  it('counts the short circuits of the imported panel', async () => {
    vi.spyOn(panelsApi, 'importFile').mockResolvedValue(panel('n', [{}, {}]))
    await store.importSelected([file('a.json')], 'uk')
    expect(store.imported?.shortCircuits).toBe(2)
  })

  it('a failing single import keeps lines and no result', async () => {
    vi.spyOn(panelsApi, 'importFile').mockRejectedValue(problem(415, 'unknown'))
    await store.importSelected([file('a.json')], 'uk')
    expect(store.imported).toBeNull()
    expect(store.importErrors).toEqual([t('panels.file.unsupportedType')])
    expect(store.importing).toBe(false)
  })

  it('several files go through the bulk import and report progress', async () => {
    const seen: ({ done: number; total: number } | null)[] = []
    vi.spyOn(panelsApi, 'importFile').mockImplementation(async () => {
      seen.push(store.progress && { ...store.progress })
      return panel()
    })
    await store.importSelected([file('a.json'), file('b.json')], 'uk')
    expect(seen).toEqual([null, { done: 1, total: 2 }])
    expect(store.bulkResult).toHaveLength(2)
    expect(store.imported).toBeNull()
    expect(store.progress).toBeNull()
  })

  it('an archive goes through the bulk import', async () => {
    const spy = vi.spyOn(panelsApi, 'importArchive').mockResolvedValue({
      imported: 0,
      failed: 0,
      results: [],
    })
    await store.importSelected([file('a.zip')], 'uk')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(store.bulkResult).toEqual([])
  })

  it('a single unsupported file is a bulk failure', async () => {
    await store.importSelected([file('a.txt')], 'uk')
    expect(store.bulkResult?.[0]).toMatchObject({ file: 'a.txt', status: 'failed' })
  })

  it('a new import clears the previous result and the export notice', async () => {
    vi.spyOn(panelsApi, 'exportAll').mockResolvedValue(archive())
    await store.exportAll()
    vi.spyOn(panelsApi, 'importFile').mockResolvedValue(panel())
    await store.importSelected([file('a.json')], 'uk')
    expect(store.notice).toBe('')
    expect(store.imported).not.toBeNull()
  })
})

describe('clearing', () => {
  it('clearAll drops every report', async () => {
    vi.spyOn(panelsApi, 'exportAll').mockResolvedValue(archive(1))
    await store.exportAll()
    store.bulkResult = []
    store.clearAll()
    expect([store.notice, store.skippedNotice, store.errors, store.bulkResult]).toEqual([
      '',
      '',
      [],
      null,
    ])
  })

  it('clearAll does nothing while an operation is in flight (its result must still arrive)', async () => {
    store.bulkResult = []
    const d = deferred<Panel>()
    vi.spyOn(panelsApi, 'importFile').mockReturnValue(d.promise)
    const run = store.importSelected([file('a.json')], 'uk')
    store.imported = { id: 'x', name: 'n', shortCircuits: 0 }
    store.clearAll()
    expect(store.imported).not.toBeNull()
    d.resolve(panel())
    await run
  })

  it('clearImport drops only the import report', async () => {
    vi.spyOn(panelsApi, 'exportAll').mockResolvedValue(archive())
    await store.exportAll()
    store.bulkResult = []
    store.clearImport()
    expect(store.bulkResult).toBeNull()
    expect(store.notice).not.toBe('')
  })
})
