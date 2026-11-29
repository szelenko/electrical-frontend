import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { jsonResponse, problem } from '@/test/http'

type Client = typeof import('../client')

const API = 'https://api.test/api/v1'
let fetchMock: ReturnType<typeof vi.fn>
let client: Client
let onSessionLost: Mock<() => void>

function headersOf(call: number): Record<string, string> {
  return (fetchMock.mock.calls[call]![1] as RequestInit).headers as Record<string, string>
}

beforeEach(async () => {
  vi.resetModules()
  vi.stubEnv('VITE_API_URL', API)
  onSessionLost = vi.fn<() => void>()
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  client = await import('../client')
  client.configureApi({ getToken: () => 'live-token', setToken: () => {}, onSessionLost })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('anonymous requests', () => {
  it('sends no Authorization even when a token is set', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true }))
    const res = await client.apiRequest('/version', { anonymous: true })
    expect(headersOf(0).Authorization).toBeUndefined()
    expect(res.data).toEqual({ ok: true })
  })

  it('still sends the Bearer token when not anonymous', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, {}))
    await client.apiRequest('/version')
    expect(headersOf(0).Authorization).toBe('Bearer live-token')
  })

  it('does not refresh nor lose the session on a 401 token_invalid', async () => {
    fetchMock.mockResolvedValue(problem(401, 'token_invalid'))
    await expect(client.apiRequest('/version', { anonymous: true })).rejects.toMatchObject({
      status: 401,
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(onSessionLost).not.toHaveBeenCalled()
  })

  it('refreshes on a 401 token_invalid for a non-anonymous call (contrast)', async () => {
    fetchMock
      .mockResolvedValueOnce(problem(401, 'token_invalid'))
      .mockResolvedValueOnce(jsonResponse(200, { token: 'new' }))
      .mockResolvedValueOnce(jsonResponse(200, {}))
    await client.apiRequest('/version')
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('propagates a network failure', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'))
    await expect(client.apiRequest('/version', { anonymous: true })).rejects.toBeInstanceOf(Error)
    expect(onSessionLost).not.toHaveBeenCalled()
  })

  it('keeps /version anonymous (public path)', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, {}))
    await client.apiRequest('/version', { anonymous: true })
    expect(headersOf(0).Authorization).toBeUndefined()
  })

  it('throws in dev for anonymous on a non-public path without calling the API', async () => {
    vi.stubEnv('DEV', true)
    await expect(client.apiRequest('/panels', { anonymous: true })).rejects.toThrow(
      /not a public API path/,
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('falls back to a normal authenticated request outside dev', async () => {
    vi.stubEnv('DEV', false)
    fetchMock.mockResolvedValue(jsonResponse(200, { ok: true }))
    const res = await client.apiRequest('/panels', { anonymous: true })
    expect(headersOf(0).Authorization).toBe('Bearer live-token')
    expect(res.data).toEqual({ ok: true })
  })

  it('refreshes on token_invalid after the fallback (it is a normal request)', async () => {
    vi.stubEnv('DEV', false)
    fetchMock
      .mockResolvedValueOnce(problem(401, 'token_invalid'))
      .mockResolvedValueOnce(jsonResponse(200, { token: 'new' }))
      .mockResolvedValueOnce(jsonResponse(200, {}))
    await client.apiRequest('/panels', { anonymous: true })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })
})
