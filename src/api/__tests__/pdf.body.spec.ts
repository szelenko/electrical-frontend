import { afterEach, describe, expect, it, vi } from 'vitest'
import { PDF_LIMITS } from '@/domain/pdfExport'
import { routeFetch } from '@/test/http'
import { pdfApi, type PdfExportRequest } from '../pdf'

afterEach(() => vi.unstubAllGlobals())

const request = (svg: string): PdfExportRequest => ({
  version: 3,
  paper: 'A4',
  orientation: 'landscape',
  timeZone: 'Europe/Kyiv',
  svg,
  table: { title: 'Таблиця ї', sections: [{ heading: 'H', rows: [['a', 'ї']] }] },
})
const pdf = () =>
  new Response('%PDF', { status: 200, headers: { 'Content-Type': 'application/pdf' } })

describe('pdfApi.export body', () => {
  it('sends exactly the string it measured: one JSON.stringify, passed as the raw body', async () => {
    const { calls } = routeFetch({ 'POST /panels/p1/pdf': pdf })
    const req = request('<svg xmlns="http://www.w3.org/2000/svg"/>')
    const stringify = vi.spyOn(JSON, 'stringify')
    await pdfApi.export('p1', req, 'f.pdf')
    const sent = calls[0]!.init.body
    expect(typeof sent).toBe('string')
    const results = stringify.mock.results.map((r) => r.value as unknown)
    // the request was serialised once and that very string went out (no second pass over it)
    expect(stringify.mock.calls.filter(([v]) => v === req)).toHaveLength(1)
    expect(results).toContain(sent)
    expect(sent).toBe(JSON.stringify(req))
  })

  it('the bytes sent are the bytes counted: a body at the limit goes out whole, one byte more does not', async () => {
    const { mock, calls } = routeFetch({ 'POST /panels/p1/pdf': pdf })
    const overhead = new TextEncoder().encode(JSON.stringify(request(''))).length
    const room = PDF_LIMITS.bodyBytes - overhead
    const fill = (extra: string) => 'ї'.repeat(Math.floor(room / 2)) + 'x'.repeat(room % 2) + extra
    const atLimit = request(fill(''))
    await pdfApi.export('p1', atLimit, 'f.pdf')
    expect(new TextEncoder().encode(calls[0]!.init.body as string).length).toBe(
      PDF_LIMITS.bodyBytes,
    )
    const over = request(fill('x'))
    await expect(pdfApi.export('p1', over, 'f.pdf')).rejects.toMatchObject({ status: 413 })
    expect(mock).toHaveBeenCalledTimes(1)
  })
})
