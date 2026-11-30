import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { panelsApi } from '@/api/panels'
import { ApiError } from '@/api/problem'
import { t } from '@/i18n'
import { describeFileError, downloadPanelFile } from '../panelFile'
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

const violation = (
  code: string,
  path = '',
  parameters?: Record<string, string | number>,
  status = 422,
) =>
  new ApiError({
    status,
    type: 'validation',
    message: 'm',
    violationDetails: { [path]: [{ code, message: `msg ${code}`, parameters }] },
  })

describe('describeFileError', () => {
  it('413 -> too large', () => {
    expect(describeFileError(new ApiError({ status: 413, type: 'unknown', message: 'x' }))).toEqual(
      [t('panels.file.tooLarge')],
    )
  })

  it('415 -> unsupported type', () => {
    expect(describeFileError(new ApiError({ status: 415, type: 'unknown', message: 'x' }))).toEqual(
      [t('panels.file.unsupportedType')],
    )
  })

  it('422 without a path shows just the translated text', () => {
    expect(describeFileError(violation('import.invalid_json'))).toEqual([
      t('violations.import.invalid_json'),
    ])
  })

  it('422 with a path prefixes the path', () => {
    expect(describeFileError(violation('import.unknown_property', 'content.rails[0].foo'))).toEqual(
      [`content.rails[0].foo: ${t('violations.import.unknown_property')}`],
    )
  })

  it('translates by code with its parameters', () => {
    expect(
      describeFileError(violation('import.unsupported_version', '', { supported: 1 })),
    ).toEqual([t('violations.import.unsupported_version', { supported: 1 })])
  })

  it('an unknown code falls back to the backend message', () => {
    expect(describeFileError(violation('import.brand_new_rule', 'a'))).toEqual([
      'a: msg import.brand_new_rule',
    ])
  })

  it.each(['object', 'array', 'string', 'integer', 'boolean'] as const)(
    'translates the expected JSON type "%s"',
    (type) => {
      const [line] = describeFileError(violation('import.invalid_type', 'x', { expected: type }))
      expect(line).toBe(
        `x: ${t('violations.import.invalid_type', { expected: t(`domain.jsonType.${type}`) })}`,
      )
      expect(line).toContain(t(`domain.jsonType.${type}`))
    },
  )

  it('keeps an unknown expected type as it is', () => {
    const [line] = describeFileError(violation('import.invalid_type', '', { expected: 'float' }))
    expect(line).toContain('float')
  })

  it('lists every violation of a response', () => {
    const error = new ApiError({
      status: 422,
      type: 'validation',
      message: 'm',
      violationDetails: {
        a: [
          { code: 'import.invalid_value', message: '1' },
          { code: 'import.missing_property', message: '2' },
        ],
        b: [{ code: 'import.invalid_number', message: '3' }],
      },
    })
    expect(describeFileError(error)).toHaveLength(3)
  })

  it('export.layout_outdated has a trashed-specific text', () => {
    const error = violation('export.layout_outdated')
    expect(describeFileError(error, { trashed: true })).toEqual([t('panels.file.outdatedTrashed')])
    expect(describeFileError(error, { trashed: false })).toEqual([
      t('violations.export.layout_outdated'),
    ])
    expect(describeFileError(error)).toEqual([t('violations.export.layout_outdated')])
  })

  it('a 422 without violations falls back to a generic message', () => {
    const lines = describeFileError(new ApiError({ status: 422, type: 'unknown', message: 'x' }))
    expect(lines).toHaveLength(1)
    expect(lines[0]).not.toBe('')
  })

  it('a non-API error gives the default message', () => {
    expect(describeFileError(new Error('boom'))).toEqual([t('errors.api.default')])
  })

  it('a network error gives one non-empty line', () => {
    const lines = describeFileError(new ApiError({ status: 0, type: 'network', message: 'n' }))
    expect(lines).toHaveLength(1)
    expect(lines[0]).not.toBe('')
  })
})

describe('downloadPanelFile and usePanelFileExport', () => {
  let clicks: { href: string; download: string }[]

  beforeEach(() => {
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
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('downloads the blob under the server file name and returns the name', async () => {
    const spy = vi
      .spyOn(panelsApi, 'exportFile')
      .mockResolvedValue({ blob: new Blob(['{}']), filename: 'Щит.json' })
    expect(await downloadPanelFile('p1', 'Щит', 5)).toBe('Щит.json')
    expect(spy).toHaveBeenCalledWith('p1', 'Щит', 5)
    expect(clicks).toEqual([{ href: 'blob:f', download: 'Щит.json' }])
    expect(document.querySelector('a[download]')).toBeNull()
  })

  it('does not download anything when the export fails', async () => {
    vi.spyOn(panelsApi, 'exportFile').mockRejectedValue(violation('export.unrepresentable'))
    await expect(downloadPanelFile('p1', 'n')).rejects.toBeInstanceOf(ApiError)
    expect(clicks).toHaveLength(0)
  })

  it('exportPanel sets the notice, clears busy and has no errors', async () => {
    vi.spyOn(panelsApi, 'exportFile').mockResolvedValue({
      blob: new Blob(['{}']),
      filename: 'a.json',
    })
    const { busyId, notice, errors, exportPanel } = usePanelFileExport()
    await exportPanel('p1', 'a')
    expect(busyId.value).toBeNull()
    expect(notice.value).toBe(t('panels.file.exported', { name: 'a.json' }))
    expect(errors.value).toEqual([])
  })

  it('exportPanel reports failure lines (trashed refinement) and no notice', async () => {
    vi.spyOn(panelsApi, 'exportFile').mockRejectedValue(violation('export.layout_outdated'))
    const { busyId, notice, errors, exportPanel } = usePanelFileExport()
    await exportPanel('p1', 'a', true)
    expect(busyId.value).toBeNull()
    expect(notice.value).toBe('')
    expect(errors.value).toEqual([t('panels.file.exportFailed'), t('panels.file.outdatedTrashed')])
  })

  it('ignores a second export while one is running', async () => {
    let finish!: (v: { blob: Blob; filename: string }) => void
    const spy = vi
      .spyOn(panelsApi, 'exportFile')
      .mockImplementation(() => new Promise((r) => (finish = r)))
    const { busyId, exportPanel } = usePanelFileExport()
    const first = exportPanel('p1', 'a')
    expect(busyId.value).toBe('p1')
    await exportPanel('p2', 'b')
    expect(spy).toHaveBeenCalledTimes(1)
    finish({ blob: new Blob([]), filename: 'a.json' })
    await first
    expect(busyId.value).toBeNull()
  })

  it('a new export clears the previous notice and errors', async () => {
    const spy = vi
      .spyOn(panelsApi, 'exportFile')
      .mockRejectedValueOnce(violation('export.unrepresentable'))
      .mockResolvedValueOnce({ blob: new Blob([]), filename: 'a.json' })
    const { notice, errors, exportPanel } = usePanelFileExport()
    await exportPanel('p1', 'a')
    expect(errors.value.length).toBeGreaterThan(0)
    await exportPanel('p1', 'a')
    expect(errors.value).toEqual([])
    expect(notice.value).not.toBe('')
    expect(spy).toHaveBeenCalledTimes(2)
  })
})
