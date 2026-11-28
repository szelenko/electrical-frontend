import { afterEach, describe, expect, it, vi } from 'vitest'
import { PDF_LIMITS } from '@/domain/pdfExport'
import { ApiError } from '../problem'
import { filenameFromDisposition, pdfApi, type PdfExportRequest } from '../pdf'
import { jsonResponse, problem, routeFetch } from '@/test/http'

afterEach(() => vi.unstubAllGlobals())

const request = (over: Partial<PdfExportRequest> = {}): PdfExportRequest => ({
  version: 3,
  paper: 'A3',
  orientation: 'landscape',
  timeZone: 'Europe/Kyiv',
  svg: '<svg xmlns="http://www.w3.org/2000/svg"/>',
  table: { title: 'Таблиця', sections: [{ heading: 'H', rows: [['a', 'b']] }] },
  ...over,
})

const pdf = (headers: Record<string, string> = {}) =>
  new Response('%PDF-1.7 test', {
    status: 200,
    headers: { 'Content-Type': 'application/pdf', ...headers },
  })

describe('filenameFromDisposition', () => {
  it.each([
    [
      'filename* (RFC 5987) with Cyrillic',
      `attachment; filename="Shchyt.pdf"; filename*=UTF-8''%D0%A9%D0%B8%D1%82%20%D0%B0.pdf`,
      'Щит а.pdf',
    ],
    ['filename* alone', `attachment; filename*=UTF-8''%D0%A9%D0%B8%D1%82.pdf`, 'Щит.pdf'],
    ['filename* upper-case parameter name', `attachment; FILENAME*=UTF-8''a%20b.pdf`, 'a b.pdf'],
    ['quoted filename', 'attachment; filename="panel 1.pdf"', 'panel 1.pdf'],
    ['quoted filename with an escaped quote', 'attachment; filename="a\\"b.pdf"', 'a"b.pdf'],
    ['bare filename', 'attachment; filename=panel.pdf', 'panel.pdf'],
    [
      'bare filename followed by a parameter',
      'attachment; filename=panel.pdf; size=3',
      'panel.pdf',
    ],
    [
      'filename* wins over filename regardless of order',
      `attachment; filename*=UTF-8''b.pdf; filename="a.pdf"`,
      'b.pdf',
    ],
  ])('%s', (_name, header, expected) => {
    expect(filenameFromDisposition(header, 'fallback.pdf')).toBe(expected)
  })

  it('falls back when the header is missing', () => {
    expect(filenameFromDisposition(null, 'Щит.pdf')).toBe('Щит.pdf')
  })

  it('falls back when the header has no file name', () => {
    expect(filenameFromDisposition('attachment', 'fallback.pdf')).toBe('fallback.pdf')
    expect(filenameFromDisposition('', 'fallback.pdf')).toBe('fallback.pdf')
  })

  it('uses the plain name when filename* has a malformed escape', () => {
    expect(
      filenameFromDisposition(
        `attachment; filename="ok.pdf"; filename*=UTF-8''%E0%A4%A.pdf`,
        'f.pdf',
      ),
    ).toBe('ok.pdf')
  })
})

describe('pdfApi.export', () => {
  it('POSTs the request as JSON to /panels/{id}/pdf asking for application/pdf', async () => {
    const { calls } = routeFetch({ 'POST /panels/p1/pdf': () => pdf() })
    await pdfApi.export('p1', request(), 'fallback.pdf')
    expect(calls).toHaveLength(1)
    const init = calls[0]!.init
    expect(init.method).toBe('POST')
    const headers = init.headers as Record<string, string>
    expect(headers.Accept).toBe('application/pdf')
    expect(headers['Content-Type']).toBe('application/json')
    expect(JSON.parse(init.body as string)).toEqual(request())
  })

  it('encodes the panel id in the path', async () => {
    const { calls } = routeFetch({ 'POST /panels/a%2Fb/pdf': () => pdf() })
    await pdfApi.export('a/b', request(), 'f.pdf')
    expect(calls[0]!.key).toBe('POST /panels/a%2Fb/pdf')
  })

  it('returns the blob and the file name of Content-Disposition', async () => {
    routeFetch({
      'POST /panels/p1/pdf': () =>
        pdf({ 'Content-Disposition': `attachment; filename*=UTF-8''%D0%A9%D0%B8%D1%82.pdf` }),
    })
    const file = await pdfApi.export('p1', request(), 'fallback.pdf')
    expect(file.filename).toBe('Щит.pdf')
    expect(file.blob.size).toBe('%PDF-1.7 test'.length)
    expect(file.blob.type).toBe('application/pdf')
  })

  it('uses the fallback name when the response has no Content-Disposition (hidden by CORS)', async () => {
    routeFetch({ 'POST /panels/p1/pdf': () => pdf() })
    const file = await pdfApi.export('p1', request(), 'Щит А.pdf')
    expect(file.filename).toBe('Щит А.pdf')
  })

  it('rejects a body above 6 MiB with a 413 ApiError without calling the server', async () => {
    const { mock } = routeFetch({ 'POST /panels/p1/pdf': () => pdf() })
    const big = request({ svg: 'x'.repeat(PDF_LIMITS.bodyBytes) })
    const error = await pdfApi.export('p1', big, 'f.pdf').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(413)
    expect(mock).not.toHaveBeenCalled()
  })

  it('counts bytes, not characters, for the body limit', async () => {
    const { mock } = routeFetch({ 'POST /panels/p1/pdf': () => pdf() })
    // Cyrillic letters are 2 bytes each: fewer than 6 Mi characters but more than 6 MiB
    const svg = 'ї'.repeat(PDF_LIMITS.bodyBytes / 2 + 10)
    await expect(pdfApi.export('p1', request({ svg }), 'f.pdf')).rejects.toMatchObject({
      status: 413,
    })
    expect(mock).not.toHaveBeenCalled()
  })

  it('sends a body just under the limit', async () => {
    const { mock } = routeFetch({ 'POST /panels/p1/pdf': () => pdf() })
    const overhead = new TextEncoder().encode(JSON.stringify(request({ svg: '' }))).length
    const svg = 'x'.repeat(PDF_LIMITS.bodyBytes - overhead)
    await pdfApi.export('p1', request({ svg }), 'f.pdf')
    expect(mock).toHaveBeenCalledTimes(1)
  })

  it('maps 409 panel_version_conflict with the current version', async () => {
    routeFetch({
      'POST /panels/p1/pdf': () =>
        jsonResponse(409, { type: 'panel_version_conflict', title: 'c', currentVersion: 7 }),
    })
    await expect(pdfApi.export('p1', request(), 'f.pdf')).rejects.toMatchObject({
      status: 409,
      type: 'panel_version_conflict',
      currentVersion: 7,
    })
  })

  it('maps a 422 pdf.* violation with its code and parameters', async () => {
    routeFetch({
      'POST /panels/p1/pdf': () =>
        jsonResponse(422, {
          type: 'validation_error',
          violations: [
            {
              propertyPath: 'svg',
              message: 'too large',
              code: 'pdf.svg_too_large',
              parameters: { max: 5242880 },
            },
          ],
        }),
    })
    const error = (await pdfApi
      .export('p1', request(), 'f.pdf')
      .catch((e: unknown) => e)) as ApiError
    expect(error.status).toBe(422)
    expect(error.violationDetails.svg).toEqual([
      expect.objectContaining({ code: 'pdf.svg_too_large', parameters: { max: 5242880 } }),
    ])
  })

  it('maps 429 with Retry-After seconds', async () => {
    routeFetch({
      'POST /panels/p1/pdf': () => problem(429, 'rate_limited', { 'Retry-After': '12' }),
    })
    await expect(pdfApi.export('p1', request(), 'f.pdf')).rejects.toMatchObject({
      status: 429,
      retryAfter: 12,
    })
  })

  it('maps a 502 problem and a network failure', async () => {
    routeFetch({ 'POST /panels/p1/pdf': () => jsonResponse(502, { title: 'pdf.render_failed' }) })
    await expect(pdfApi.export('p1', request(), 'f.pdf')).rejects.toMatchObject({ status: 502 })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    await expect(pdfApi.export('p1', request(), 'f.pdf')).rejects.toMatchObject({
      status: 0,
      type: 'network',
    })
  })

  it('survives a non-JSON error body (an HTML 413 page of the ingress)', async () => {
    routeFetch({
      'POST /panels/p1/pdf': () =>
        new Response('<html><body>413 Request Entity Too Large</body></html>', {
          status: 413,
          headers: { 'Content-Type': 'text/html' },
        }),
    })
    await expect(pdfApi.export('p1', request(), 'f.pdf')).rejects.toMatchObject({ status: 413 })
  })
})
