import { ApiError, networkError, parseProblem } from './problem'

/** Callbacks wired by the auth store; keeps this module free of store imports. */
export interface AuthHooks {
  getToken(): string | null
  setToken(token: string | null): void
  /** Refresh was rejected while serving a protected call: the user must log in again. */
  onSessionLost(): void
}

const AUTH_PREFIX = '/auth/'
/** Only these endpoints may receive/set the refresh cookie (CORS allows credentials only there). */
const CREDENTIAL_PATHS: readonly string[] = [
  '/auth/login',
  '/auth/2fa',
  '/auth/refresh',
  '/auth/logout',
]

/** Only these endpoints may be called with `anonymous: true`. */
const PUBLIC_PATHS: readonly string[] = ['/version']

let hooks: AuthHooks = { getToken: () => null, setToken: () => {}, onSessionLost: () => {} }

export function configureApi(value: AuthHooks): void {
  hooks = value
}

export interface ApiResponse<T> {
  status: number
  data: T
  /** Only for `responseType: 'blob'` (the file name travels in `Content-Disposition`). */
  headers?: Headers
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  /** An already serialised JSON body (a string or the raw bytes of a file, sent as is; takes the place of `body`). */
  rawBody?: string | Blob
  contentType?: string
  /** Value of the `Accept` header; defaults to `application/json`. */
  accept?: string
  /** Value of the `Accept-Language` header (the server localises some generated texts). */
  acceptLanguage?: string
  /** `blob`: a successful body is returned as a `Blob` (file download); errors are still problems. */
  responseType?: 'json' | 'blob'
  /** Public endpoint: never sends the bearer token and never triggers a refresh. */
  anonymous?: boolean
}

export function isAuthPath(path: string): boolean {
  return path.startsWith(AUTH_PREFIX)
}

/** `anonymous` only counts on public paths; a misuse throws in dev and is a normal request in production. */
function normalizeOptions(path: string, options: RequestOptions): RequestOptions {
  if (options.anonymous && !PUBLIC_PATHS.includes(path)) {
    if (import.meta.env.DEV) throw new Error(`"${path}" is not a public API path`)
    return { ...options, anonymous: false }
  }
  return options
}

async function send<T>(path: string, options: RequestOptions): Promise<ApiResponse<T>> {
  const auth = isAuthPath(path)
  const headers: Record<string, string> = { Accept: options.accept ?? 'application/json' }
  if (options.acceptLanguage !== undefined) headers['Accept-Language'] = options.acceptLanguage
  if (options.body !== undefined || options.rawBody !== undefined)
    headers['Content-Type'] = options.contentType ?? 'application/json'
  const token = hooks.getToken()
  if (!auth && !options.anonymous && token !== null) headers.Authorization = `Bearer ${token}`

  const init: RequestInit = { method: options.method ?? 'GET', headers }
  if (options.rawBody !== undefined) init.body = options.rawBody
  else if (options.body !== undefined) init.body = JSON.stringify(options.body)
  if (CREDENTIAL_PATHS.includes(path)) init.credentials = 'include'

  let response: Response
  try {
    response = await fetch(`${import.meta.env.VITE_API_URL}${path}`, init)
  } catch {
    throw networkError()
  }

  if (response.ok && options.responseType === 'blob') {
    return {
      status: response.status,
      data: (await response.blob()) as T,
      headers: response.headers,
    }
  }
  const text = await response.text()
  let data: unknown
  if (text !== '') {
    try {
      data = JSON.parse(text)
    } catch {
      data = undefined
    }
  }
  if (!response.ok) {
    throw parseProblem(response.status, data, response.headers.get('Retry-After'))
  }
  return { status: response.status, data: data as T }
}

let inflightRefresh: Promise<string> | null = null

function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  return locks ? locks.request('auth-refresh', fn) : fn()
}

/**
 * Refreshes the access token. One in-flight call per tab; across tabs the Web Lock serialises
 * refreshes. The refresh endpoint is always called inside the lock (rotating single-use cookie).
 */
export function refreshSession(): Promise<string> {
  inflightRefresh ??= withLock(async () => {
    const { data } = await send<{ token: string }>('/auth/refresh', { method: 'POST' })
    hooks.setToken(data.token)
    return data.token
  }).finally(() => {
    inflightRefresh = null
  })
  return inflightRefresh
}

/** Typed API call: Bearer on non-auth paths, 401 token_invalid -> refresh -> one retry. */
export async function apiRequest<T>(
  path: string,
  requested: RequestOptions = {},
): Promise<ApiResponse<T>> {
  const options = normalizeOptions(path, requested)
  try {
    return await send<T>(path, options)
  } catch (error) {
    if (
      isAuthPath(path) ||
      options.anonymous ||
      !(error instanceof ApiError) ||
      error.type !== 'token_invalid'
    ) {
      throw error
    }
  }
  try {
    await refreshSession()
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) hooks.onSessionLost()
    throw error
  }
  return send<T>(path, options)
}
