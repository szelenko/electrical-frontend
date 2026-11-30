import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { jsonResponse, problem, routeFetch } from '@/test/http'
import { ApiError } from '../problem'
import { IMPORT_ARCHIVE_MAX_BYTES, panelsApi, parseBulkImportResult } from '../panels'

beforeEach(() => vi.stubEnv('VITE_API_URL', 'https://api.test/api/v1'))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

const zipResponse = (headers: Record<string, string> = {}) =>
  new Response('PK-zip-bytes', {
    status: 200,
    headers: { 'Content-Type': 'application/zip', ...headers },
  })

describe('panelsApi.exportAll', () => {
  it('takes the file name from Content-Disposition and returns the blob', async () => {
    routeFetch({
      'GET /panels/export': () =>
        zipResponse({
          'Content-Disposition': 'attachment; filename="electrical-panels-2026-11-30.zip"',
          'X-Panels-Skipped': '0',
        }),
    })
    const archive = await panelsApi.exportAll()
    expect(archive.filename).toBe('electrical-panels-2026-11-30.zip')
    expect(await archive.blob.text()).toBe('PK-zip-bytes')
    expect(archive.skipped).toBe(0)
  })

  it('falls back to electrical-panels-<date>.zip without Content-Disposition', async () => {
    routeFetch({ 'GET /panels/export': () => zipResponse() })
    expect((await panelsApi.exportAll()).filename).toMatch(
      /^electrical-panels-\d{4}-\d{2}-\d{2}\.zip$/,
    )
  })

  it('uses the given fallback name', async () => {
    routeFetch({ 'GET /panels/export': () => zipResponse() })
    expect((await panelsApi.exportAll('own.zip')).filename).toBe('own.zip')
  })

  it('asks for a zip (or a problem) in the Accept header', async () => {
    const f = routeFetch({ 'GET /panels/export': () => zipResponse() })
    await panelsApi.exportAll()
    const headers = f.calls[0]!.init.headers as Record<string, string>
    expect(headers.Accept).toContain('application/zip')
    expect(headers.Accept).toContain('application/problem+json')
  })

  it.each([
    ['2', 2],
    ['17', 17],
    ['0', 0],
    [undefined, 0],
    ['', 0],
    ['abc', 0],
    ['-3', 0],
    ['2.5', 0],
  ])('reads X-Panels-Skipped %j as %i', async (value, expected) => {
    routeFetch({
      'GET /panels/export': () =>
        zipResponse(value === undefined ? {} : { 'X-Panels-Skipped': value }),
    })
    expect((await panelsApi.exportAll()).skipped).toBe(expected)
  })

  it('maps 422 export.nothing_to_export to a violation detail', async () => {
    routeFetch({
      'GET /panels/export': () =>
        jsonResponse(422, {
          violations: [{ propertyPath: '', message: 'none', code: 'export.nothing_to_export' }],
        }),
    })
    const error = (await panelsApi.exportAll().catch((e: unknown) => e)) as ApiError
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(422)
    expect(error.violationDetails['']![0]!.code).toBe('export.nothing_to_export')
  })

  it('maps 429 with Retry-After', async () => {
    routeFetch({
      'GET /panels/export': () => problem(429, 'rate_limited', { 'Retry-After': '42' }),
    })
    await expect(panelsApi.exportAll()).rejects.toMatchObject({
      status: 429,
      type: 'rate_limited',
      retryAfter: 42,
    })
  })

  it('maps 429 without Retry-After to a null delay', async () => {
    routeFetch({ 'GET /panels/export': () => problem(429, 'rate_limited') })
    await expect(panelsApi.exportAll()).rejects.toMatchObject({ status: 429, retryAfter: null })
  })
})

describe('panelsApi.importArchive', () => {
  const zip = () => new File(['PK'], 'щити.zip', { type: 'application/zip' })
  const okBody = {
    imported: 1,
    failed: 0,
    results: [
      {
        file: 'a.json',
        status: 'imported',
        panel: { id: 'n1', name: 'A', version: 1, shortCircuitCount: 0 },
      },
    ],
  }

  it('rejects an archive over 50 MiB with a 413 ApiError without any request', async () => {
    const f = routeFetch({})
    const big = zip()
    Object.defineProperty(big, 'size', { value: IMPORT_ARCHIVE_MAX_BYTES + 1 })
    const error = await panelsApi.importArchive(big, 'uk').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(413)
    expect(f.mock).not.toHaveBeenCalled()
  })

  it('accepts an archive of exactly 50 MiB (inclusive limit)', async () => {
    const f = routeFetch({ 'POST /panels/import': () => jsonResponse(200, okBody) })
    const edge = zip()
    Object.defineProperty(edge, 'size', { value: IMPORT_ARCHIVE_MAX_BYTES })
    await panelsApi.importArchive(edge, 'uk')
    expect(f.count('POST /panels/import')).toBe(1)
  })

  it('sends the File with an explicit application/zip type and the locale', async () => {
    const f = routeFetch({ 'POST /panels/import': () => jsonResponse(200, okBody) })
    const chosen = zip()
    await panelsApi.importArchive(chosen, 'en')
    const init = f.calls[0]!.init
    expect(init.method).toBe('POST')
    expect(init.body).toBe(chosen)
    const headers = init.headers as Record<string, string>
    expect(headers['Content-Type']).toBe('application/zip')
    expect(headers['Accept-Language']).toBe('en')
  })

  it('does not take the Content-Type from the file (an empty or foreign File type)', async () => {
    const f = routeFetch({ 'POST /panels/import': () => jsonResponse(200, okBody) })
    await panelsApi.importArchive(new File(['PK'], 'x.zip', { type: '' }), 'uk')
    expect((f.calls[0]!.init.headers as Record<string, string>)['Content-Type']).toBe(
      'application/zip',
    )
  })

  it('returns the parsed result', async () => {
    routeFetch({
      'POST /panels/import': () =>
        jsonResponse(200, {
          imported: 1,
          failed: 1,
          results: [
            ...okBody.results,
            {
              file: 'b.json',
              status: 'failed',
              violations: [{ code: 'import.invalid_json', message: 'bad', propertyPath: '' }],
              violationCount: 1,
            },
          ],
        }),
    })
    const result = await panelsApi.importArchive(zip(), 'uk')
    expect(result.imported).toBe(1)
    expect(result.failed).toBe(1)
    expect(result.results.map((r) => r.status)).toEqual(['imported', 'failed'])
  })

  it('an invalid body is an error, not a result', async () => {
    routeFetch({ 'POST /panels/import': () => jsonResponse(200, { imported: 1 }) })
    await expect(panelsApi.importArchive(zip(), 'uk')).rejects.toBeInstanceOf(Error)
  })

  it.each([
    ['import.invalid_archive', {}],
    ['import.too_many_files', { max: 500 }],
    ['import.archive_too_large', { max: 209715200 }],
    ['import.empty_archive', {}],
  ])('maps the archive-level 422 %s with its parameters', async (code, parameters) => {
    routeFetch({
      'POST /panels/import': () =>
        jsonResponse(422, { violations: [{ propertyPath: '', message: 'm', code, parameters }] }),
    })
    const error = (await panelsApi.importArchive(zip(), 'uk').catch((e: unknown) => e)) as ApiError
    expect(error.status).toBe(422)
    expect(error.violationDetails['']).toEqual([{ code, message: 'm', parameters }])
  })

  it('maps 429 with Retry-After', async () => {
    routeFetch({
      'POST /panels/import': () => problem(429, 'rate_limited', { 'Retry-After': '600' }),
    })
    await expect(panelsApi.importArchive(zip(), 'uk')).rejects.toMatchObject({
      status: 429,
      retryAfter: 600,
    })
  })

  it('passes a server 413 through', async () => {
    routeFetch({ 'POST /panels/import': () => problem(413, 'payload_too_large') })
    await expect(panelsApi.importArchive(zip(), 'uk')).rejects.toMatchObject({ status: 413 })
  })
})

describe('parseBulkImportResult', () => {
  const imported = (file = 'a.json') => ({
    file,
    status: 'imported',
    panel: { id: 'n1', name: 'A', version: 1, shortCircuitCount: 2 },
  })
  const failed = (extra: Record<string, unknown> = {}) => ({
    file: 'b.json',
    status: 'failed',
    violations: [
      {
        code: 'import.invalid_type',
        message: 'm',
        propertyPath: 'x',
        parameters: { expected: 'integer' },
      },
    ],
    ...extra,
  })

  it('reads imported and failed items and counts them itself', () => {
    const result = parseBulkImportResult({
      imported: 99,
      failed: 99,
      results: [imported(), failed()],
    })
    expect(result.imported).toBe(1)
    expect(result.failed).toBe(1)
    expect(result.results[0]).toEqual({
      file: 'a.json',
      status: 'imported',
      panel: { id: 'n1', name: 'A', version: 1, shortCircuitCount: 2 },
    })
    expect(result.results[1]).toMatchObject({
      file: 'b.json',
      status: 'failed',
      violationCount: 1,
      violations: [
        { code: 'import.invalid_type', propertyPath: 'x', parameters: { expected: 'integer' } },
      ],
    })
  })

  it('takes violationCount from the server (more than the listed violations)', () => {
    const [item] = parseBulkImportResult({ results: [failed({ violationCount: 35 })] }).results
    expect(item).toMatchObject({ violationCount: 35 })
  })

  it('never reports a total below the listed violations', () => {
    const [item] = parseBulkImportResult({ results: [failed({ violationCount: 0 })] }).results
    expect(item).toMatchObject({ violationCount: 1 })
  })

  it('an empty result list is valid', () => {
    expect(parseBulkImportResult({ results: [] })).toEqual({ imported: 0, failed: 0, results: [] })
  })

  it.each([
    ['not an object', 'x'],
    ['a null', null],
    ['an item list', []],
    ['an object without results', { imported: 1 }],
    ['results that is not an array', { results: {} }],
  ])('throws for a malformed body: %s', (_n, body) => {
    expect(() => parseBulkImportResult(body)).toThrow()
  })

  it.each([
    ['not an object', 'x'],
    ['without a file name', { status: 'imported', panel: imported().panel }],
    ['an empty file name', { ...imported(''), file: '' }],
    ['an unknown status', { file: 'a.json', status: 'weird' }],
    ['imported without a panel', { file: 'a.json', status: 'imported' }],
    [
      'imported with a panel of wrong types',
      { file: 'a.json', status: 'imported', panel: { id: 1 } },
    ],
    ['failed without violations', { file: 'a.json', status: 'failed' }],
    [
      'failed with a malformed violation',
      { file: 'a.json', status: 'failed', violations: [{ code: 1 }] },
    ],
  ])('marks a malformed item (%s) as failed instead of throwing', (_n, item) => {
    const result = parseBulkImportResult({ results: [imported('ok.json'), item] })
    expect(result.results[1]!.status).toBe('malformed')
    expect(result.imported).toBe(1)
    expect(result.failed).toBe(1)
  })

  it('keeps the file name of a malformed item', () => {
    const [item] = parseBulkImportResult({ results: [{ file: 'q.json', status: 'weird' }] }).results
    expect(item).toEqual({ file: 'q.json', status: 'malformed' })
  })
})
