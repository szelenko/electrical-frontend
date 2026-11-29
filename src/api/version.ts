import { apiRequest } from './client'
import type { components } from './schema'

export type ApiVersion = components['schemas']['Version']

/** Public endpoint: no bearer, no refresh, no re-login on failure. */
export async function fetchApiVersion(): Promise<ApiVersion> {
  const { data } = await apiRequest<ApiVersion>('/version', { anonymous: true })
  return data
}
