import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyLocale, t } from '@/i18n'
import { panelsApi, type BulkImportResult, type ImportViolation } from '@/api/panels'
import { ApiError } from '@/api/problem'
import { describeFailure, describeFileError, importFiles, type FailureReason } from '../panelFile'
import { createPinia, setActivePinia, storeToRefs } from 'pinia'
import { usePanelFileStore } from '@/stores/panelFile'

/** The export part of the panel file store, as refs plus actions (a fresh Pinia per call). */
function usePanelFileExport() {
  setActivePinia(createPinia())
  const store = usePanelFileStore()
  return {
    ...storeToRefs(store),
    exportPanel: store.exportPanel,
    exportAll: store.exportAll,
    clear: store.clear,
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  applyLocale('uk')
})

const apiError = (
  status: number,
  type: ApiError['type'] = 'unknown',
  retryAfter: number | null = null,
) => new ApiError({ status, type, message: 'm', retryAfter })
const violationError = (code: string, parameters?: Record<string, string | number>) =>
  new ApiError({
    status: 422,
    type: 'validation',
    message: 'm',
    violationDetails: { '': [{ code, message: `msg ${code}`, parameters }] },
  })
const violations = (n: number): ImportViolation[] =>
  Array.from({ length: n }, (_v, i) => ({
    code: 'import.invalid_value',
    message: 'm',
    propertyPath: `content.p${i}`,
  }))
const file = (name: string) => new File(['x'], name)
const importedItem = (name: string, id = `id-${name}`, shortCircuitCount = 0) => ({
  file: name,
  status: 'imported' as const,
  panel: { id, name: `Панель ${name}`, version: 1, shortCircuitCount },
})
const archiveResult = (results: BulkImportResult['results']): BulkImportResult => ({
  imported: results.filter((r) => r.status === 'imported').length,
  failed: results.filter((r) => r.status !== 'imported').length,
  results,
})

describe('describeFailure: "…and N more" with violationCount', () => {
  it('shows 10 lines and "…and 25 more" when the server listed 20 of 35', () => {
    const lines = describeFailure({ type: 'violations', violations: violations(20), total: 35 })
    expect(lines).toHaveLength(11)
    expect(lines[0]).toBe(`content.p0: ${t('violations.import.invalid_value')}`)
    expect(lines[9]).toBe(`content.p9: ${t('violations.import.invalid_value')}`)
    expect(lines[10]).toBe(t('panels.file.moreViolations', { n: 25 }))
    expect(lines[10]).toBe('…і ще 25 помилок')
  })

  it('counts from the listed violations when there is no total', () => {
    const lines = describeFailure({ type: 'violations', violations: violations(12) })
    expect(lines).toHaveLength(11)
    expect(lines[10]).toBe(t('panels.file.moreViolations', { n: 2 }))
  })

  it.each([
    [1, '…і ще 1 помилка'],
    [2, '…і ще 2 помилки'],
    [5, '…і ще 5 помилок'],
  ])('uses the uk plural form for %i more', (more, text) => {
    const lines = describeFailure({ type: 'violations', violations: violations(10 + more) })
    expect(lines[10]).toBe(text)
  })

  it('uses the en plural form after a language switch', () => {
    applyLocale('en')
    expect(describeFailure({ type: 'violations', violations: violations(11) })[10]).toBe(
      '…and 1 more error',
    )
    expect(describeFailure({ type: 'violations', violations: violations(20), total: 35 })[10]).toBe(
      '…and 25 more errors',
    )
  })

  it('shows every line without a summary when there are exactly 10', () => {
    const lines = describeFailure({ type: 'violations', violations: violations(10), total: 10 })
    expect(lines).toHaveLength(10)
  })

  it('shows all when the total equals a short list', () => {
    expect(
      describeFailure({ type: 'violations', violations: violations(3), total: 3 }),
    ).toHaveLength(3)
  })

  it('omits the path prefix for a violation without a path', () => {
    const [line] = describeFailure({
      type: 'violations',
      violations: [{ code: 'import.invalid_json', message: 'm', propertyPath: '' }],
    })
    expect(line).toBe(t('violations.import.invalid_json'))
  })

  it('a key reason gives the translated key', () => {
    expect(describeFailure({ type: 'key', key: 'panels.file.unsupportedName' })).toEqual([
      t('panels.file.unsupportedName'),
    ])
  })

  it('an archive-level 409 adds the "interrupted" line', () => {
    const lines = describeFailure({
      type: 'error',
      error: apiError(409, 'panel_name_conflict'),
      archive: true,
    })
    expect(lines).toHaveLength(2)
    expect(lines[1]).toBe(t('panels.file.archiveInterrupted'))
  })

  it('a single-file 409 has no "interrupted" line', () => {
    const lines = describeFailure({
      type: 'error',
      error: apiError(409, 'panel_name_conflict'),
      archive: false,
    })
    expect(lines).toEqual([t('errors.api.panel_name_conflict')])
  })

  it('a non-409 archive error has no "interrupted" line', () => {
    expect(describeFailure({ type: 'error', error: apiError(500), archive: true })).toEqual([
      t('errors.api.default'),
    ])
  })

  it('an archive 413 is the 50 MiB text, a file 413 the 6 MiB text', () => {
    expect(describeFailure({ type: 'error', error: apiError(413), archive: true })).toEqual([
      t('panels.file.tooLargeBulk'),
    ])
    expect(describeFailure({ type: 'error', error: apiError(413), archive: false })).toEqual([
      t('panels.file.tooLarge'),
    ])
  })

  it('429 shows the retry delay', () => {
    expect(
      describeFailure({ type: 'error', error: apiError(429, 'rate_limited', 30), archive: true }),
    ).toEqual([t('errors.api.rate_limited_after', { seconds: 30 })])
  })

  it('translates the archive-level codes with the size formatted in MiB', () => {
    expect(
      describeFileError(violationError('import.archive_too_large', { max: 209715200 })),
    ).toEqual([
      t('violations.import.archive_too_large', { max: t('panels.file.sizeMiB', { size: 200 }) }),
    ])
    expect(describeFileError(violationError('import.too_many_files', { max: 500 }))).toEqual([
      t('violations.import.too_many_files', { max: 500 }),
    ])
    expect(describeFileError(violationError('import.empty_archive'))).toEqual([
      t('violations.import.empty_archive'),
    ])
  })

  it('caps a 422 with more than 10 violations', () => {
    const error = new ApiError({
      status: 422,
      type: 'validation',
      message: 'm',
      violationDetails: {
        a: Array.from({ length: 12 }, () => ({ code: 'import.invalid_value', message: 'm' })),
      },
    })
    const lines = describeFileError(error)
    expect(lines).toHaveLength(11)
    expect(lines[10]).toBe(t('panels.file.moreViolations', { n: 2 }))
  })
})

describe('new codes import.name_conflict / import.not_processed', () => {
  it.each([
    [
      'import.name_conflict',
      'A panel with this name was created at the same time; import the file again.',
    ],
    [
      'import.not_processed',
      'Not imported: the archive took too long to process; import this file again.',
    ],
  ])('%s has an English text', (code, text) => {
    applyLocale('en')
    expect(t(`violations.${code}` as never)).toBe(text)
    expect(
      describeFailure({
        type: 'violations',
        violations: [{ code, message: 'raw', propertyPath: '' }],
      }),
    ).toEqual([text])
  })

  it.each([
    ['import.name_conflict', 'одночасно'],
    ['import.not_processed', 'Не імпортовано'],
  ])('%s has a Ukrainian text (not the raw message)', (code, part) => {
    const [line] = describeFailure({
      type: 'violations',
      violations: [{ code, message: 'raw message', propertyPath: '' }],
    })
    expect(line).toContain(part)
    expect(line).not.toBe('raw message')
  })
})

describe('importFiles', () => {
  let importFile: ReturnType<typeof vi.spyOn>
  let importArchive: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    importFile = vi.spyOn(panelsApi, 'importFile').mockImplementation((f: File) =>
      Promise.resolve({
        id: `id-${f.name}`,
        name: `Панель ${f.name}`,
        shortCircuits: [],
      } as never),
    )
    importArchive = vi.spyOn(panelsApi, 'importArchive')
  })

  it('imports a mixed list: json through the single import, zip through the bulk one', async () => {
    importArchive.mockResolvedValue(
      archiveResult([
        importedItem('x.json', 'zx', 2),
        { file: 'y.json', status: 'failed', violations: violations(1), violationCount: 1 },
      ]),
    )
    const entries = await importFiles([file('a.json'), file('pack.zip')], 'en')
    expect(importFile).toHaveBeenCalledWith(expect.objectContaining({ name: 'a.json' }), 'en')
    expect(importArchive).toHaveBeenCalledWith(expect.objectContaining({ name: 'pack.zip' }), 'en')
    expect(entries).toEqual([
      {
        file: 'a.json',
        status: 'imported',
        panelId: 'id-a.json',
        name: 'Панель a.json',
        shortCircuits: 0,
      },
      {
        file: 'pack.zip / x.json',
        status: 'imported',
        panelId: 'zx',
        name: 'Панель x.json',
        shortCircuits: 2,
      },
      {
        file: 'pack.zip / y.json',
        status: 'failed',
        reason: { type: 'violations', violations: violations(1), total: 1 },
      },
    ])
  })

  it('treats the extension case-insensitively', async () => {
    importArchive.mockResolvedValue(archiveResult([]))
    await importFiles([file('A.JSON'), file('B.ZIP')], 'uk')
    expect(importFile).toHaveBeenCalledTimes(1)
    expect(importArchive).toHaveBeenCalledTimes(1)
  })

  it('counts the short circuits of a single json import', async () => {
    importFile.mockResolvedValue({ id: 'i', name: 'N', shortCircuits: [{}, {}] } as never)
    const [entry] = await importFiles([file('a.json')], 'uk')
    expect(entry).toMatchObject({ status: 'imported', shortCircuits: 2 })
  })

  it('marks an unsupported extension failed without any request', async () => {
    const entries = await importFiles([file('notes.txt'), file('noext')], 'uk')
    expect(importFile).not.toHaveBeenCalled()
    expect(importArchive).not.toHaveBeenCalled()
    expect(entries).toEqual([
      {
        file: 'notes.txt',
        status: 'failed',
        reason: { type: 'key', key: 'panels.file.unsupportedName' },
      },
      {
        file: 'noext',
        status: 'failed',
        reason: { type: 'key', key: 'panels.file.unsupportedName' },
      },
    ])
  })

  it('reports a malformed archive item with the generic message', async () => {
    importArchive.mockResolvedValue(archiveResult([{ file: 'q.json', status: 'malformed' }]))
    const [entry] = await importFiles([file('p.zip')], 'uk')
    expect(entry).toEqual({
      file: 'p.zip / q.json',
      status: 'failed',
      reason: { type: 'key', key: 'errors.api.default' },
    })
  })

  it('labels an item without a file name with the archive name only', async () => {
    importArchive.mockResolvedValue(archiveResult([{ ...importedItem(''), file: '' }]))
    const [entry] = await importFiles([file('p.zip')], 'uk')
    expect(entry!.file).toBe('p.zip')
  })

  it('an archive-level error becomes a failed entry with the raw error (archive flag set)', async () => {
    const error = violationError('import.invalid_archive')
    importArchive.mockRejectedValue(error)
    const [entry] = await importFiles([file('p.zip')], 'uk')
    expect(entry).toEqual({
      file: 'p.zip',
      status: 'failed',
      reason: { type: 'error', error, archive: true },
    })
  })

  it('a failing file does not stop the next ones', async () => {
    importFile.mockRejectedValueOnce(apiError(415))
    const entries = await importFiles([file('a.json'), file('b.json')], 'uk')
    expect(importFile).toHaveBeenCalledTimes(2)
    expect(entries.map((e) => e.status)).toEqual(['failed', 'imported'])
  })

  it('reports progress after every file, also for failures and skipped ones', async () => {
    importFile.mockRejectedValueOnce(apiError(500))
    const progress = vi.fn()
    await importFiles([file('a.json'), file('b.txt'), file('c.json')], 'uk', progress)
    expect(progress.mock.calls).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ])
  })

  it('works without a progress callback and with no files', async () => {
    expect(await importFiles([], 'uk')).toEqual([])
    expect(await importFiles([file('a.json')], 'uk')).toHaveLength(1)
  })

  it('stops sending after the first 429 and marks the rest with the same error', async () => {
    const limited = apiError(429, 'rate_limited', 120)
    importFile.mockRejectedValueOnce(limited)
    const progress = vi.fn()
    const entries = await importFiles(
      [file('a.json'), file('b.json'), file('c.zip'), file('d.txt')],
      'uk',
      progress,
    )
    expect(importFile).toHaveBeenCalledTimes(1)
    expect(importArchive).not.toHaveBeenCalled()
    expect(entries.map((e) => e.status)).toEqual(['failed', 'failed', 'failed', 'failed'])
    expect(entries[1]).toMatchObject({ reason: { type: 'error', error: limited, archive: false } })
    expect(entries[2]).toMatchObject({ reason: { type: 'error', error: limited, archive: true } })
    expect(progress).toHaveBeenCalledTimes(4)
    expect(describeFailure((entries[2] as unknown as { reason: FailureReason }).reason)).toEqual([
      t('errors.api.rate_limited_after', { seconds: 120 }),
    ])
  })

  it('a 429 on a zip stops the later files too', async () => {
    importArchive.mockRejectedValue(apiError(429, 'rate_limited'))
    const entries = await importFiles([file('p.zip'), file('b.json')], 'uk')
    expect(importFile).not.toHaveBeenCalled()
    expect(entries).toHaveLength(2)
    expect(entries[1]).toMatchObject({ file: 'b.json', status: 'failed' })
  })

  it('files before the 429 keep their success', async () => {
    importFile.mockResolvedValueOnce({ id: 'i', name: 'N', shortCircuits: [] } as never)
    importFile.mockRejectedValueOnce(apiError(429, 'rate_limited'))
    const entries = await importFiles([file('a.json'), file('b.json'), file('c.json')], 'uk')
    expect(entries.map((e) => e.status)).toEqual(['imported', 'failed', 'failed'])
    expect(importFile).toHaveBeenCalledTimes(2)
  })

  it('a 409 on a zip yields the "interrupted" line while the entries before stay', async () => {
    importArchive.mockRejectedValue(apiError(409, 'panel_name_conflict'))
    const [entry] = await importFiles([file('p.zip')], 'uk')
    expect(describeFailure((entry as unknown as { reason: FailureReason }).reason)).toEqual([
      t('errors.api.panel_name_conflict'),
      t('panels.file.archiveInterrupted'),
    ])
  })

  it('a 409 on a json has no "interrupted" line', async () => {
    importFile.mockRejectedValue(apiError(409, 'panel_name_conflict'))
    const [entry] = await importFiles([file('a.json')], 'uk')
    expect(describeFailure((entry as unknown as { reason: FailureReason }).reason)).toEqual([
      t('errors.api.panel_name_conflict'),
    ])
  })
})

describe('usePanelFileExport.exportAll', () => {
  let clicks: { href: string; download: string }[]

  beforeEach(() => {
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

  const archive = (skipped = 0) => ({
    blob: new Blob(['PK']),
    filename: 'electrical-panels-2026-11-30.zip',
    skipped,
  })

  it('downloads under the server name, sets the notice and clears the busy flag', async () => {
    vi.spyOn(panelsApi, 'exportAll').mockResolvedValue(archive())
    const { exportingAll, notice, skippedNotice, errors, exportAll } = usePanelFileExport()
    const run = exportAll()
    expect(exportingAll.value).toBe(true)
    await run
    expect(exportingAll.value).toBe(false)
    expect(clicks).toEqual([{ href: 'blob:z', download: 'electrical-panels-2026-11-30.zip' }])
    expect(notice.value).toBe(
      t('panels.file.exportedAll', { name: 'electrical-panels-2026-11-30.zip' }),
    )
    expect(skippedNotice.value).toBe('')
    expect(errors.value).toEqual([])
  })

  it.each([
    [1, 'Не експортовано 1 щит:'],
    [2, 'Не експортовано 2 щити:'],
    [5, 'Не експортовано 5 щитів:'],
  ])('shows the skipped notice for %i panel(s)', async (n, start) => {
    vi.spyOn(panelsApi, 'exportAll').mockResolvedValue(archive(n))
    const { skippedNotice, exportAll } = usePanelFileExport()
    await exportAll()
    expect(skippedNotice.value.startsWith(start)).toBe(true)
  })

  it('reports nothing_to_export as an error with the headline and no download', async () => {
    vi.spyOn(panelsApi, 'exportAll').mockRejectedValue(violationError('export.nothing_to_export'))
    const { notice, errors, exportingAll, exportAll } = usePanelFileExport()
    await exportAll()
    expect(clicks).toHaveLength(0)
    expect(notice.value).toBe('')
    expect(exportingAll.value).toBe(false)
    expect(errors.value).toEqual([
      t('panels.file.exportAllFailed'),
      t('violations.export.nothing_to_export'),
    ])
  })

  it('reports 429 with the retry delay', async () => {
    vi.spyOn(panelsApi, 'exportAll').mockRejectedValue(apiError(429, 'rate_limited', 60))
    const { errors, exportAll } = usePanelFileExport()
    await exportAll()
    expect(errors.value).toEqual([
      t('panels.file.exportAllFailed'),
      t('errors.api.rate_limited_after', { seconds: 60 }),
    ])
  })

  it('ignores a second call while exporting, and a per-panel export meanwhile', async () => {
    let finish!: (a: ReturnType<typeof archive>) => void
    const spy = vi
      .spyOn(panelsApi, 'exportAll')
      .mockImplementation(() => new Promise((r) => (finish = r)))
    const single = vi.spyOn(panelsApi, 'exportFile')
    const { exportAll, exportPanel } = usePanelFileExport()
    const first = exportAll()
    await exportAll()
    await exportPanel('p1', 'a')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(single).not.toHaveBeenCalled()
    finish(archive())
    await first
  })

  it('ignores exportAll while a single export runs', async () => {
    let finish!: (a: { blob: Blob; filename: string }) => void
    vi.spyOn(panelsApi, 'exportFile').mockImplementation(() => new Promise((r) => (finish = r)))
    const spy = vi.spyOn(panelsApi, 'exportAll')
    const { exportAll, exportPanel } = usePanelFileExport()
    const first = exportPanel('p1', 'a')
    await exportAll()
    expect(spy).not.toHaveBeenCalled()
    finish({ blob: new Blob([]), filename: 'a.json' })
    await first
  })

  it('a new exportAll clears the previous notice, skipped info and errors', async () => {
    vi.spyOn(panelsApi, 'exportAll')
      .mockResolvedValueOnce(archive(3))
      .mockRejectedValueOnce(violationError('export.nothing_to_export'))
    const { notice, skippedNotice, errors, exportAll } = usePanelFileExport()
    await exportAll()
    expect(skippedNotice.value).not.toBe('')
    await exportAll()
    expect(notice.value).toBe('')
    expect(skippedNotice.value).toBe('')
    expect(errors.value).not.toEqual([])
  })

  it('clear() drops notice, skipped info and errors', async () => {
    vi.spyOn(panelsApi, 'exportAll').mockResolvedValue(archive(2))
    const { notice, skippedNotice, errors, exportAll, clear } = usePanelFileExport()
    await exportAll()
    clear()
    expect([notice.value, skippedNotice.value, errors.value]).toEqual(['', '', []])
  })

  it('the notices and errors follow a language switch', async () => {
    vi.spyOn(panelsApi, 'exportAll').mockResolvedValueOnce(archive(2))
    const { notice, skippedNotice, errors, exportAll } = usePanelFileExport()
    await exportAll()
    const ukNotice = notice.value
    applyLocale('en')
    expect(notice.value).toBe('Archive "electrical-panels-2026-11-30.zip" saved.')
    expect(notice.value).not.toBe(ukNotice)
    expect(skippedNotice.value).toBe(
      '2 panels were not exported: they use the old layout — open and save them.',
    )
    vi.spyOn(panelsApi, 'exportAll').mockRejectedValueOnce(
      violationError('export.nothing_to_export'),
    )
    await exportAll()
    expect(errors.value).toEqual([
      'The panels could not be exported:',
      'There are no panels to export.',
    ])
    applyLocale('uk')
    expect(errors.value[0]).toBe(t('panels.file.exportAllFailed'))
  })
})
