import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildWorld } from '@/domain/__tests__/helpers'
import { fullPanelJson, jsonResponse, problem, routeFetch } from '@/test/http'
import { ApiError } from '../problem'
import { contentToPayload, panelsApi } from '../panels'

beforeEach(() => vi.stubEnv('VITE_API_URL', 'https://api.test/api/v1'))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('panelsApi.copy ("Save as")', () => {
  it('POSTs {name, content} to /panels/{id}/copy and returns the new panel', async () => {
    const world = buildWorld()
    const f = routeFetch({
      'POST /panels/src%201/copy': () =>
        jsonResponse(201, fullPanelJson({ id: 'n', name: 'Копія' })),
    })
    const copy = await panelsApi.copy('src 1', 'Копія', world)
    expect(copy.id).toBe('n')
    expect(copy.name).toBe('Копія')
    const call = f.calls[0]!
    expect(JSON.parse(call.init.body as string)).toEqual({
      name: 'Копія',
      content: contentToPayload(world),
    })
    const headers = call.init.headers as Record<string, string>
    expect(headers['Content-Type']).toContain('ld+json')
  })

  it('exposes the short circuits of the copy', async () => {
    routeFetch({
      'POST /panels/a/copy': () =>
        jsonResponse(
          201,
          fullPanelJson({
            id: 'n',
            shortCircuits: [{ sources: ['x', 'y'], wireIds: ['w'], terminals: [] }],
          }),
        ),
    })
    expect((await panelsApi.copy('a', 'n', buildWorld())).shortCircuits).toHaveLength(1)
  })

  it('409 duplicate name -> ApiError', async () => {
    routeFetch({ 'POST /panels/a/copy': () => problem(409, 'panel_name_conflict') })
    await expect(panelsApi.copy('a', 'n', buildWorld())).rejects.toMatchObject({
      status: 409,
      type: 'panel_name_conflict',
    })
  })

  it('422 keeps the violations by path (name and content)', async () => {
    routeFetch({
      'POST /panels/a/copy': () =>
        jsonResponse(422, {
          violations: [
            { propertyPath: 'name', message: 'blank', code: 'name.blank' },
            { propertyPath: 'content.railWidthModules', message: 'r', code: 'value.out_of_range' },
          ],
        }),
    })
    const error = await panelsApi.copy('a', '', buildWorld()).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(Object.keys((error as ApiError).violationDetails).sort()).toEqual([
      'content.railWidthModules',
      'name',
    ])
  })

  it('404 for a trashed or unknown source', async () => {
    routeFetch({ 'POST /panels/a/copy': () => problem(404, 'not_found') })
    await expect(panelsApi.copy('a', 'n', buildWorld())).rejects.toMatchObject({ status: 404 })
  })
})

describe('panelsApi.emptyTrash', () => {
  const answer = (deleted: number, remaining: boolean) => () =>
    jsonResponse(200, { deleted, remaining })

  function sequence(...answers: (() => Response)[]) {
    let i = 0
    return routeFetch({
      'DELETE /panels/trash': () => answers[Math.min(i++, answers.length - 1)]!(),
    })
  }

  it('one call when nothing remains', async () => {
    const f = sequence(answer(3, false))
    await expect(panelsApi.emptyTrash()).resolves.toEqual({
      deleted: 3,
      remaining: false,
      error: null,
    })
    expect(f.count('DELETE /panels/trash')).toBe(1)
  })

  it('an empty trash answers deleted 0 without remaining', async () => {
    sequence(answer(0, false))
    await expect(panelsApi.emptyTrash()).resolves.toEqual({
      deleted: 0,
      remaining: false,
      error: null,
    })
  })

  it('repeats while remaining and sums the deleted counts', async () => {
    const f = sequence(answer(10, true), answer(10, true), answer(4, false))
    await expect(panelsApi.emptyTrash()).resolves.toEqual({
      deleted: 24,
      remaining: false,
      error: null,
    })
    expect(f.count('DELETE /panels/trash')).toBe(3)
  })

  it('stops when a round deletes nothing although panels remain (no spinning)', async () => {
    const f = sequence(answer(5, true), answer(0, true), answer(9, false))
    await expect(panelsApi.emptyTrash()).resolves.toEqual({
      deleted: 5,
      remaining: true,
      error: null,
    })
    expect(f.count('DELETE /panels/trash')).toBe(2)
  })

  it('is capped at 50 rounds', async () => {
    const f = sequence(answer(1, true))
    const result = await panelsApi.emptyTrash()
    expect(f.count('DELETE /panels/trash')).toBe(50)
    expect(result).toEqual({ deleted: 50, remaining: true, error: null })
  })

  it('a failure mid-way is returned with the partial count, never thrown', async () => {
    const f = sequence(answer(7, true), () => problem(429, 'rate_limited', { 'Retry-After': '30' }))
    const result = await panelsApi.emptyTrash()
    expect(f.count('DELETE /panels/trash')).toBe(2)
    expect(result.deleted).toBe(7)
    expect(result.remaining).toBe(true)
    expect(result.error).toBeInstanceOf(ApiError)
    expect((result.error as ApiError).status).toBe(429)
  })

  it('a failure of the first call reports 0 deleted and the error', async () => {
    sequence(() => jsonResponse(500, {}))
    const result = await panelsApi.emptyTrash()
    expect(result).toMatchObject({ deleted: 0, remaining: true })
    expect((result.error as ApiError).status).toBe(500)
  })

  it('a network failure is an ApiError result too', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    const result = await panelsApi.emptyTrash()
    expect(result.deleted).toBe(0)
    expect(result.error).toBeInstanceOf(ApiError)
  })
})
