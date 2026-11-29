import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { jsonResponse, problem } from '@/test/http'

const API = 'https://api.test/api/v1'
let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.stubEnv('VITE_API_URL', API)
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('fetchApiVersion', () => {
  it('GETs /version anonymously and returns the payload', async () => {
    const { configureApi } = await import('../client')
    configureApi({ getToken: () => 'tok', setToken: () => {}, onSessionLost: () => {} })
    const { fetchApiVersion } = await import('../version')
    fetchMock.mockResolvedValue(jsonResponse(200, { version: '1.2.3', commit: 'abc1234' }))

    await expect(fetchApiVersion()).resolves.toEqual({ version: '1.2.3', commit: 'abc1234' })

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`${API}/version`)
    expect(init.method).toBe('GET')
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined()
  })

  it('rejects on a server error', async () => {
    const { fetchApiVersion } = await import('../version')
    fetchMock.mockResolvedValue(problem(500, 'server_error'))
    await expect(fetchApiVersion()).rejects.toMatchObject({ status: 500 })
  })

  it('rejects on a network failure', async () => {
    const { fetchApiVersion } = await import('../version')
    fetchMock.mockRejectedValue(new TypeError('offline'))
    await expect(fetchApiVersion()).rejects.toBeInstanceOf(Error)
  })
})
