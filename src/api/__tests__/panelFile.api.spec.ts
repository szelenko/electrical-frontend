import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fullPanelJson, jsonResponse, problem, routeFetch } from '@/test/http'
import { ApiError } from '../problem'
import { IMPORT_MAX_BYTES, panelsApi } from '../panels'

beforeEach(() => vi.stubEnv('VITE_API_URL', 'https://api.test/api/v1'))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const fileResponse = (headers: Record<string, string> = {}) =>
  new Response('{"formatVersion":1}', {
    status: 200,
    headers: { 'Content-Type': 'application/json', ...headers },
  })

describe('panelsApi.exportFile', () => {
  it('takes the name from filename* (UTF-8, Cyrillic) and returns the blob', async () => {
    routeFetch({
      'GET /panels/p1/export': () =>
        fileResponse({
          'Content-Disposition': `attachment; filename="Shchyt.json"; filename*=UTF-8''%D0%A9%D0%B8%D1%82.json`,
        }),
    })
    const file = await panelsApi.exportFile('p1', 'Запасна назва')
    expect(file.filename).toBe('Щит.json')
    expect(await file.blob.text()).toBe('{"formatVersion":1}')
  })

  it('falls back to the plain filename when filename* is absent', async () => {
    routeFetch({
      'GET /panels/p1/export': () =>
        fileResponse({ 'Content-Disposition': 'attachment; filename="panel.json"' }),
    })
    expect((await panelsApi.exportFile('p1', 'Назва')).filename).toBe('panel.json')
  })

  it.each([
    ['no Content-Disposition header', {}],
    ['a header without a file name', { 'Content-Disposition': 'attachment' }],
  ])('falls back to <name>.json with %s', async (_n, headers) => {
    routeFetch({ 'GET /panels/p1/export': () => fileResponse(headers) })
    expect((await panelsApi.exportFile('p1', 'Щит 1')).filename).toBe('Щит 1.json')
  })

  it('appends ?version= only when a version is given', async () => {
    const f = routeFetch({
      'GET /panels/p1/export': () => fileResponse(),
      'GET /panels/p1/export?version=7': () => fileResponse(),
    })
    await panelsApi.exportFile('p1', 'n')
    await panelsApi.exportFile('p1', 'n', 7)
    expect(f.calls.map((c) => c.key)).toEqual([
      'GET /panels/p1/export',
      'GET /panels/p1/export?version=7',
    ])
  })

  it('sends version 0 too (it is a value, not "absent")', async () => {
    const f = routeFetch({ 'GET /panels/p1/export?version=0': () => fileResponse() })
    await panelsApi.exportFile('p1', 'n', 0)
    expect(f.count('GET /panels/p1/export?version=0')).toBe(1)
  })

  it('maps 409 panel_version_conflict with the current version', async () => {
    routeFetch({
      'GET /panels/p1/export?version=1': () =>
        jsonResponse(409, { type: 'panel_version_conflict', currentVersion: 4 }),
    })
    await expect(panelsApi.exportFile('p1', 'n', 1)).rejects.toMatchObject({
      status: 409,
      type: 'panel_version_conflict',
      currentVersion: 4,
    })
  })

  it('maps 422 export.layout_outdated to a violation detail', async () => {
    routeFetch({
      'GET /panels/p1/export': () =>
        jsonResponse(422, {
          violations: [{ propertyPath: '', message: 'old layout', code: 'export.layout_outdated' }],
        }),
    })
    const error = await panelsApi.exportFile('p1', 'n').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).violationDetails['']![0]!.code).toBe('export.layout_outdated')
  })
})

describe('panelsApi.importFile', () => {
  const file = () => new File(['{"formatVersion":1}'], 'щит.json', { type: 'application/json' })

  it('rejects a file over 6 MiB with a 413 ApiError without any request', async () => {
    const f = routeFetch({})
    const big = file()
    Object.defineProperty(big, 'size', { value: IMPORT_MAX_BYTES + 1 })
    const error = await panelsApi.importFile(big, 'uk').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(413)
    expect(f.mock).not.toHaveBeenCalled()
  })

  it('accepts a file of exactly 6 MiB (the limit is inclusive)', async () => {
    const f = routeFetch({ 'POST /panels/import': () => jsonResponse(201, fullPanelJson()) })
    const edge = file()
    Object.defineProperty(edge, 'size', { value: IMPORT_MAX_BYTES })
    await panelsApi.importFile(edge, 'uk')
    expect(f.count('POST /panels/import')).toBe(1)
  })

  it('sends the File itself as the body with the JSON content type and the locale', async () => {
    const f = routeFetch({ 'POST /panels/import': () => jsonResponse(201, fullPanelJson()) })
    const chosen = file()
    await panelsApi.importFile(chosen, 'en')
    const init = f.calls[0]!.init
    expect(init.method).toBe('POST')
    expect(init.body).toBe(chosen)
    const headers = init.headers as Record<string, string>
    expect(headers['Content-Type']).toBe('application/json')
    expect(headers['Accept-Language']).toBe('en')
  })

  it('sends the uk locale as given', async () => {
    const f = routeFetch({ 'POST /panels/import': () => jsonResponse(201, fullPanelJson()) })
    await panelsApi.importFile(file(), 'uk')
    expect((f.calls[0]!.init.headers as Record<string, string>)['Accept-Language']).toBe('uk')
  })

  it('returns the normalised panel with its short circuits', async () => {
    routeFetch({
      'POST /panels/import': () =>
        jsonResponse(
          201,
          fullPanelJson({
            id: 'new',
            name: 'Щит (імпорт)',
            shortCircuits: [{ sources: ['a', 'b'], wireIds: ['w'], terminals: [] }],
          }),
        ),
    })
    const panel = await panelsApi.importFile(file(), 'uk')
    expect(panel.id).toBe('new')
    expect(panel.name).toBe('Щит (імпорт)')
    expect(panel.shortCircuits).toHaveLength(1)
    expect(panel.content.rails).toHaveLength(1)
  })

  it('maps 422 import.* violations with code, parameters and path', async () => {
    routeFetch({
      'POST /panels/import': () =>
        jsonResponse(422, {
          violations: [
            {
              propertyPath: 'content.rails[0].spacingTenths',
              message: 'Wrong value type',
              code: 'import.invalid_type',
              parameters: { expected: 'integer' },
            },
          ],
        }),
    })
    const error = (await panelsApi.importFile(file(), 'uk').catch((e: unknown) => e)) as ApiError
    expect(error.status).toBe(422)
    expect(error.type).toBe('validation')
    expect(error.violationDetails['content.rails[0].spacingTenths']).toEqual([
      {
        code: 'import.invalid_type',
        message: 'Wrong value type',
        parameters: { expected: 'integer' },
      },
    ])
  })

  it.each([
    [413, 'payload_too_large'],
    [415, 'unsupported_media_type'],
  ])('passes the server %i answer through as an ApiError', async (status, type) => {
    routeFetch({ 'POST /panels/import': () => problem(status, type) })
    await expect(panelsApi.importFile(file(), 'uk')).rejects.toMatchObject({ status })
  })
})
