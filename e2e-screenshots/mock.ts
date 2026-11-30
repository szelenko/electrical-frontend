/** A stateless mock of the API for the screenshot scenes (page.route), with fixed dates and versions. */
import type { Page, Request } from '@playwright/test'
import { shortCircuitsOf, toServer } from './demo'
import type { PanelContent } from '../src/domain/panelContent'

const STAMP = '2026-11-20T09:30:00+02:00'

export interface ListItem {
  id: string
  name: string
  updatedAt: string
  deletedAt?: string | null
}

export interface MockOptions {
  /** Signed-in user (refresh succeeds); `null` = anonymous. */
  user: { twoFactorEnabled: boolean } | null
  panels?: ListItem[]
  trash?: ListItem[]
  /** The panel served at `/panels/p1`. */
  panel?: { name: string; content: PanelContent }
  /** The answer to the content PUT; default accepts and echoes (with the short circuits). */
  put?: 'conflict'
  /** `/auth/login` answers 202 and asks for the 2FA code. */
  loginTwoFactor?: boolean
}

const item = (p: ListItem) => ({
  id: p.id,
  name: p.name,
  version: 3,
  createdAt: '2026-10-02T08:00:00+03:00',
  updatedAt: p.updatedAt,
  deletedAt: p.deletedAt ?? null,
})

export const listItem = (
  n: number,
  name: string,
  updatedAt: string,
  deletedAt?: string,
): ListItem => ({
  id: `p${n}`,
  name,
  updatedAt,
  deletedAt: deletedAt ?? null,
})

export async function mockApi(page: Page, o: MockOptions): Promise<void> {
  let version = 3
  let content: unknown = o.panel ? toServer(o.panel.content) : null
  const shortCircuits = o.panel ? shortCircuitsOf(o.panel.content) : []
  await page.route('**/api/v1/**', async (route) => {
    const req: Request = route.request()
    const path = new URL(req.url()).pathname.replace('/api/v1', '')
    const json = (status: number, body: unknown, contentType = 'application/json') =>
      route.fulfill({ status, contentType, body: JSON.stringify(body) })
    const panelJson = () => ({
      ...item({ id: 'p1', name: o.panel?.name ?? '', updatedAt: STAMP }),
      version,
      content,
      // the same groups after a save: the scenes only toggle a device that is not part of a short circuit
      shortCircuits,
    })
    if (path === '/version') return json(200, { version: '1.1.0', commit: 'a1b2c3d' })
    if (path === '/auth/refresh')
      return o.user ? json(200, { token: 't' }) : json(401, { type: 'token_invalid' })
    if (path === '/auth/login')
      return o.loginTwoFactor
        ? json(202, { twoFactorToken: 'tf', expiresIn: 600 })
        : json(200, { token: 't' })
    if (path === '/auth/register' || path === '/auth/resend-code' || path === '/auth/verify-email')
      return json(201, { id: 'u1', email: 'anna@example.com' })
    if (path === '/me' && o.user)
      return json(200, {
        id: 'u1',
        email: 'anna@example.com',
        emailVerified: true,
        twoFactorEnabled: o.user.twoFactorEnabled,
        locale: null,
        themeMode: null,
        themePalette: null,
      })
    if (path === '/panels' && req.method() === 'GET') {
      const member = (o.panels ?? []).map(item)
      return json(200, { member, totalItems: member.length })
    }
    if (path === '/panels/trash') {
      const member = (o.trash ?? []).map(item)
      return json(200, { member, totalItems: member.length })
    }
    if (path === '/panels/p1' && req.method() === 'GET') return json(200, panelJson())
    if (path === '/panels/p1/content' && req.method() === 'PUT') {
      if (o.put === 'conflict')
        return json(
          409,
          { type: 'panel_version_conflict', title: 'Conflict', currentVersion: version + 1 },
          'application/problem+json',
        )
      const body = req.postDataJSON() as { version: number; content: unknown }
      version = body.version + 1
      content = body.content
      return json(200, panelJson())
    }
    return json(404, { type: 'not_found' })
  })
}
