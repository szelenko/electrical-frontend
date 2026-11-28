import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pdfApi } from '@/api/pdf'
import { ApiError } from '@/api/problem'
import { buildWorld, content, id } from '@/domain/__tests__/helpers'
import { computeLayout, viewBounds } from '@/domain/geometry'
import { buildSummary } from '@/domain/panelSummary'
import { PDF_LIMITS } from '@/domain/pdfExport'
import { i18n, t } from '@/i18n'
import { jsonResponse, problem, routeFetch } from '@/test/http'
import { describeExportError, downloadPdf, drawingSizeMm, exportPanelPdf } from '../pdfExport'
import * as printSvg from '../printSvg'

vi.mock('../printSvg', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../printSvg')>()
  return { ...actual, renderSchematicSvg: vi.fn(actual.renderSchematicSvg) }
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const pdfResponse = (headers: Record<string, string> = {}) =>
  new Response('%PDF-1.7', {
    status: 200,
    headers: { 'Content-Type': 'application/pdf', ...headers },
  })

const input = (over: Partial<Parameters<typeof exportPanelPdf>[0]> = {}) => ({
  panelId: 'p1',
  panelName: 'Щит А',
  version: 4,
  content: buildWorld(),
  shortCircuits: [],
  paper: 'A3' as const,
  orientation: 'portrait' as const,
  ...over,
})

describe('exportPanelPdf: the request', () => {
  it('sends version, paper, orientation, timeZone, svg and table of the saved panel', async () => {
    const { calls } = routeFetch({ 'POST /panels/p1/pdf': () => pdfResponse() })
    const c = buildWorld()
    await exportPanelPdf(input({ content: c }), t)
    expect(calls).toHaveLength(1)
    const body = JSON.parse(calls[0]!.init.body as string)
    expect(Object.keys(body).sort()).toEqual(
      ['orientation', 'paper', 'svg', 'table', 'timeZone', 'version'].sort(),
    )
    expect(body.version).toBe(4)
    expect(body.paper).toBe('A3')
    expect(body.orientation).toBe('portrait')
    expect(body.timeZone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone)
    expect(body.timeZone).toMatch(/^[A-Za-z_]+(\/[A-Za-z_+\-0-9]+)*$/)
    expect(body.svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
    expect(body.svg).toBe(printSvg.renderSchematicSvg(c, []))
    expect(body.table.title).toBe(t('panels.view.showTable'))
    expect(body.table.sections.map((s: { heading: string }) => s.heading)).toEqual(
      buildSummary(c, [], t).map((s) => s.heading),
    )
  })

  it('renders the schematic and the table with the given (server) short circuits', async () => {
    const { calls } = routeFetch({ 'POST /panels/p1/pdf': () => pdfResponse() })
    const c = buildWorld()
    const shortCircuits = [
      {
        sources: [id(2), id(3)],
        wireIds: [id(30)],
        terminals: [],
      },
    ]
    await exportPanelPdf(input({ content: c, shortCircuits }), t)
    const body = JSON.parse(calls[0]!.init.body as string)
    expect(printSvg.renderSchematicSvg).toHaveBeenLastCalledWith(c, shortCircuits)
    expect(body.svg).toContain('#ff00ff')
    expect(JSON.stringify(body.table)).toContain(t('panels.summary.foundShortCircuits', { n: 1 }))
  })

  it('has no halo and no short-circuit alert when the server reports none', async () => {
    const { calls } = routeFetch({ 'POST /panels/p1/pdf': () => pdfResponse() })
    await exportPanelPdf(input(), t)
    const body = JSON.parse(calls[0]!.init.body as string)
    expect(body.svg).not.toContain('#ff00ff')
    expect(JSON.stringify(body.table)).toContain(t('panels.summary.noShortCircuits'))
  })

  it('writes the table in the current locale', async () => {
    const { calls } = routeFetch({ 'POST /panels/p1/pdf': () => pdfResponse() })
    i18n.global.locale.value = 'en'
    await exportPanelPdf(input(), t)
    const body = JSON.parse(calls[0]!.init.body as string)
    expect(body.table.title).toBe(t('panels.view.showTable'))
    expect(body.table.title).not.toBe('Таблиця вмісту')
    expect(body.table.sections[0].heading).not.toBe('Вхідні кабелі')
  })

  it('resolves with the file named by the response, else by the panel name', async () => {
    routeFetch({
      'POST /panels/p1/pdf': () =>
        pdfResponse({ 'Content-Disposition': `attachment; filename*=UTF-8''%D0%A9.pdf` }),
    })
    expect((await exportPanelPdf(input(), t)).filename).toBe('Щ.pdf')
    routeFetch({ 'POST /panels/p1/pdf': () => pdfResponse() })
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 28, 23, 54))
    expect((await exportPanelPdf(input({ panelName: 'Щит А' }), t)).filename).toBe(
      'Щит А_28-11-2026_23-54.pdf',
    )
  })

  it('does not call the server for a schematic above 5 MiB: 422 pdf.svg_too_large', async () => {
    const { mock } = routeFetch({ 'POST /panels/p1/pdf': () => pdfResponse() })
    vi.mocked(printSvg.renderSchematicSvg).mockReturnValueOnce('x'.repeat(PDF_LIMITS.svgBytes + 1))
    const error = (await exportPanelPdf(input(), t).catch((e: unknown) => e)) as ApiError
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(422)
    expect(error.violationDetails.svg?.[0]).toMatchObject({
      code: 'pdf.svg_too_large',
      parameters: { max: PDF_LIMITS.svgBytes },
    })
    expect(mock).not.toHaveBeenCalled()
    expect(describeExportError(error, t)).toBe(
      t('violations.pdf.svg_too_large', { max: PDF_LIMITS.svgBytes }),
    )
  })

  it('counts the schematic in bytes: exactly 5 MiB is still sent', async () => {
    const { mock } = routeFetch({ 'POST /panels/p1/pdf': () => pdfResponse() })
    vi.mocked(printSvg.renderSchematicSvg).mockReturnValueOnce('x'.repeat(PDF_LIMITS.svgBytes))
    await exportPanelPdf(input(), t)
    expect(mock).toHaveBeenCalledTimes(1)
  })

  it('passes a server failure on (409 keeps its current version)', async () => {
    routeFetch({
      'POST /panels/p1/pdf': () =>
        jsonResponse(409, { type: 'panel_version_conflict', currentVersion: 9 }),
    })
    await expect(exportPanelPdf(input(), t)).rejects.toMatchObject({
      status: 409,
      currentVersion: 9,
    })
  })

  it('reaches the api through pdfApi.export with the file name fallback', async () => {
    const spy = vi
      .spyOn(pdfApi, 'export')
      .mockResolvedValue({ blob: new Blob(), filename: 'x.pdf' })
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 0, 5, 7, 4))
    await exportPanelPdf(input({ panelId: 'abc', panelName: 'Name' }), t)
    expect(spy).toHaveBeenCalledWith(
      'abc',
      expect.objectContaining({ version: 4 }),
      'Name_05-01-2026_07-04.pdf',
    )
  })
})

describe('drawingSizeMm', () => {
  it('is the view bounds in millimetres plus the print padding', () => {
    const c = buildWorld()
    const b = viewBounds(computeLayout(c), c.wires)
    expect(drawingSizeMm(c)).toEqual({ w: b.w / 10 + 10, h: b.h / 10 + 10 }) // + the 5 mm print padding on each side
  })

  it('grows with a bend outside the sheet', () => {
    const c = buildWorld()
    const far = {
      ...c,
      wires: [{ ...c.wires[0]!, bends: [{ x: -2000, y: 60_000 }] }, ...c.wires.slice(1)],
    }
    expect(drawingSizeMm(far).w).toBeGreaterThan(drawingSizeMm(c).w)
    expect(drawingSizeMm(far).h).toBeGreaterThan(drawingSizeMm(c).h)
  })

  it('has a positive size for an empty panel', () => {
    const size = drawingSizeMm(content())
    expect(size.w).toBeGreaterThan(0)
    expect(size.h).toBeGreaterThan(0)
  })
})

describe('downloadPdf', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() }),
    )
  })

  it('clicks a temporary link to the blob with the file name, then removes it and revokes the URL', () => {
    vi.useFakeTimers()
    const seen: { href: string; download: string; inDocument: boolean }[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      seen.push({ href: this.href, download: this.download, inDocument: this.isConnected })
    })
    const blob = new Blob(['%PDF'], { type: 'application/pdf' })
    downloadPdf({ blob, filename: 'Щит.pdf' })
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob)
    expect(seen).toEqual([{ href: 'blob:x', download: 'Щит.pdf', inDocument: true }])
    expect(document.body.querySelector('a[download]')).toBeNull()
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x')
  })
})

describe('describeExportError', () => {
  const api = (status: number, extra: Partial<ConstructorParameters<typeof ApiError>[0]> = {}) =>
    new ApiError({ status, type: 'unknown', message: 'RAW', ...extra })

  it('413: the "too large" text', () => {
    expect(describeExportError(api(413), t)).toBe(t('errors.pdf.tooLarge'))
  })

  it('413 with an HTML body (the ingress page) through the real client', async () => {
    routeFetch({
      'POST /panels/p1/pdf': () =>
        new Response('<html><head><title>413</title></head><body>Too Large</body></html>', {
          status: 413,
          headers: { 'Content-Type': 'text/html' },
        }),
    })
    const error = await exportPanelPdf(input(), t).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(describeExportError(error, t)).toBe(t('errors.pdf.tooLarge'))
    expect(describeExportError(error, t)).not.toContain('<')
  })

  it('429 without Retry-After: the plain rate-limit text', () => {
    expect(describeExportError(api(429, { type: 'rate_limited' }), t)).toBe(
      t('errors.pdf.rateLimited'),
    )
  })

  it('429 with Retry-After: the text with the seconds', () => {
    const text = describeExportError(api(429, { type: 'rate_limited', retryAfter: 17 }), t)
    expect(text).toBe(t('errors.pdf.rateLimitedAfter', { seconds: 17 }))
    expect(text).toContain('17')
  })

  it('429 through the real client reads the Retry-After header', async () => {
    routeFetch({
      'POST /panels/p1/pdf': () => problem(429, 'rate_limited', { 'Retry-After': '30' }),
    })
    const error = await exportPanelPdf(input(), t).catch((e: unknown) => e)
    expect(describeExportError(error, t)).toContain('30')
    routeFetch({ 'POST /panels/p1/pdf': () => problem(429, 'rate_limited') })
    const without = await exportPanelPdf(input(), t).catch((e: unknown) => e)
    expect(describeExportError(without, t)).toBe(t('errors.pdf.rateLimited'))
  })

  it('502: the render-failed text, never the server detail', () => {
    const text = describeExportError(api(502, { message: 'secret internal detail' }), t)
    expect(text).toBe(t('errors.pdf.renderFailed'))
    expect(text).not.toContain('secret')
  })

  const violation = (code: string, parameters: Record<string, string | number> = {}) =>
    api(422, {
      type: 'validation',
      violationDetails: { svg: [{ code, message: 'RAW', parameters }] },
    })

  it('422 pdf.layout_outdated: translated, not the raw message', () => {
    const text = describeExportError(violation('pdf.layout_outdated'), t)
    expect(text).toBe(t('violations.pdf.layout_outdated'))
    expect(text).not.toBe('RAW')
  })

  it('422 pdf.svg_invalid: translated', () => {
    const text = describeExportError(violation('pdf.svg_invalid'), t)
    expect(text).toBe(t('violations.pdf.svg_invalid'))
    expect(text).not.toBe('RAW')
  })

  it('422 pdf.svg_too_large: translated with the limit', () => {
    const text = describeExportError(violation('pdf.svg_too_large', { max: 5242880 }), t)
    expect(text).toBe(t('violations.pdf.svg_too_large', { max: 5242880 }))
    expect(text).toContain('5242880')
  })

  it('422 in English translates the same codes', () => {
    i18n.global.locale.value = 'en'
    const text = describeExportError(violation('pdf.layout_outdated'), t)
    expect(text).toBe(t('violations.pdf.layout_outdated'))
    expect(text).not.toBe('RAW')
    expect(text).not.toBe(
      'Щит має старий макет: відкрийте його в редакторі та збережіть перед експортом.',
    )
  })

  it('422 with several violations joins them', () => {
    const error = api(422, {
      type: 'validation',
      violationDetails: {
        svg: [{ code: 'pdf.svg_invalid', message: 'a' }],
        'table.sections': [
          { code: 'value.out_of_range', message: 'b', parameters: { min: 0, max: 50 } },
        ],
      },
    })
    const text = describeExportError(error, t)
    expect(text).toContain(t('violations.pdf.svg_invalid'))
    expect(text).toContain(t('violations.value.out_of_range', { min: 0, max: 50 }))
  })

  it('422 with an unknown code shows the server message', () => {
    expect(describeExportError(violation('pdf.something_new'), t)).toBe('RAW')
  })

  it('422 without violations falls back to the generic validation text', () => {
    expect(describeExportError(api(422, { type: 'validation' }), t)).toBe(
      t('errors.api.validation'),
    )
  })

  it('a network failure and other statuses use the generic API texts', () => {
    expect(describeExportError(api(0, { type: 'network' }), t)).toBe(t('errors.api.network'))
    expect(describeExportError(api(500), t)).toBe(t('errors.api.default'))
  })

  it('an unexpected (non-API) error gives the default text', () => {
    expect(describeExportError(new Error('boom'), t)).toBe(t('errors.api.default'))
    expect(describeExportError('x', t)).toBe(t('errors.api.default'))
  })

  it('every pdf.* code of the shared fixture has a translation in uk and en', async () => {
    const codes = (await import('../../../../shared/fixtures/violation-codes.json'))
      .default as Record<string, string[]>
    const pdfCodes = Object.keys(codes).filter((c) => c.startsWith('pdf.'))
    expect(pdfCodes.sort()).toEqual(['pdf.layout_outdated', 'pdf.svg_invalid', 'pdf.svg_too_large'])
    for (const locale of ['uk', 'en'] as const) {
      i18n.global.locale.value = locale
      for (const code of pdfCodes) {
        const params = Object.fromEntries((codes[code] ?? []).map((p) => [p, 1]))
        expect(describeExportError(violation(code, params), t), `${locale} ${code}`).not.toBe('RAW')
      }
    }
  })
})
