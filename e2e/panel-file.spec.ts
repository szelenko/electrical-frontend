import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { mockApi, panelContent, server } from './support'

// Stateful mock of the panel list and the exchange endpoints (the API is never real in e2e).
interface MockPanel {
  id: string
  name: string
}

const SHARED_FULL = '/var/www/shared/fixtures/panel-exchange/valid/full.json'

async function mockPanelFiles(page: Page) {
  const panels: MockPanel[] = []
  let seq = 0
  const content = panelContent()
  const full = (p: MockPanel) => ({
    id: p.id,
    name: p.name,
    version: 1,
    createdAt: '2026-01-01T00:00:00+00:00',
    updatedAt: '2026-01-01T00:00:00+00:00',
    deletedAt: null,
    content,
    shortCircuits: [],
  })
  // the generic mock answers /auth/refresh and /me; the routes below are registered later and win
  await mockApi(page, server(content))
  await page.route('**/api/v1/panels**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname.replace('/api/v1', '')
    const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers,
        body: JSON.stringify(body),
      })
    if (path === '/panels' && req.method() === 'GET')
      return json(200, { member: panels.map(full), totalItems: panels.length })
    if (path === '/panels' && req.method() === 'POST') {
      const p = { id: `p${++seq}`, name: (req.postDataJSON() as { name: string }).name }
      panels.push(p)
      return json(201, full(p))
    }
    const one = /^\/panels\/([^/]+)$/.exec(path)
    const known = one && panels.find((x) => x.id === one[1])
    if (known && req.method() === 'GET') return json(200, full(known))
    const exportMatch = /^\/panels\/([^/]+)\/export$/.exec(path)
    if (exportMatch && req.method() === 'GET') {
      const p = panels.find((x) => x.id === exportMatch[1])!
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: {
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(p.name)}.json`,
          'Access-Control-Expose-Headers': 'Content-Disposition',
        },
        body: JSON.stringify({
          formatVersion: 1,
          id: p.id,
          name: p.name,
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
          content: {},
        }),
      })
    }
    if (path === '/panels/import' && req.method() === 'POST') {
      let file: { formatVersion?: unknown; name?: unknown }
      try {
        file = JSON.parse(req.postData() ?? '') as typeof file
      } catch {
        return json(422, {
          violations: [{ propertyPath: '', message: 'Invalid JSON', code: 'import.invalid_json' }],
        })
      }
      if (file.formatVersion !== 1 || typeof file.name !== 'string')
        return json(422, {
          violations: [
            {
              propertyPath: 'formatVersion',
              message: 'Unsupported',
              code: 'import.unsupported_version',
              parameters: { supported: 1 },
            },
          ],
        })
      const taken = (n: string) => panels.some((x) => x.name.toLowerCase() === n.toLowerCase())
      let name = file.name
      for (let n = 1; taken(name); n++)
        name = n === 1 ? `${file.name} (імпорт)` : `${file.name} (імпорт) ${n}`
      const p = { id: `p${++seq}`, name }
      panels.push(p)
      return json(201, full(p))
    }
    return route.fallback()
  })
  return panels
}

test('exports a panel to a JSON file and imports it back as a second panel', async ({ page }) => {
  const panels = await mockPanelFiles(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Створити щит' }).click()
  await page.getByLabel('Назва щита').fill('Мій щит')
  await page.getByRole('button', { name: 'Створити', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Мій щит', level: 1 })).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Мій щит', exact: true })).toBeVisible()

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Експорт', exact: true }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toBe('Мій щит.json')
  const path = await download.path()
  const file = JSON.parse(await readFile(path, 'utf8')) as { formatVersion: number; name: string }
  expect(file.formatVersion).toBe(1)
  expect(file.name).toBe('Мій щит')
  await expect(page.getByText('Файл «Мій щит.json» збережено.')).toBeVisible()

  // the import dispatches on the file name (.json / .zip), so keep the downloaded name (the temp path has none)
  await page.getByTestId('import-input').setInputFiles({
    name: download.suggestedFilename(),
    mimeType: 'application/json',
    buffer: await readFile(path),
  })
  await expect(page.getByText('Щит «Мій щит (імпорт)» імпортовано.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Мій щит (імпорт)', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Мій щит', exact: true })).toBeVisible()
  expect(panels.map((p) => p.name)).toEqual(['Мій щит', 'Мій щит (імпорт)'])
})

test('shows the error list when the imported file is not valid', async ({ page }) => {
  const panels = await mockPanelFiles(page)
  await page.goto('/')
  await page.getByTestId('import-input').setInputFiles({
    name: 'broken.json',
    mimeType: 'application/json',
    buffer: Buffer.from('this is not json'),
  })
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('Не вдалося імпортувати файл:')
  await expect(alert).toContainText('Файл не є коректним JSON.')
  expect(panels).toHaveLength(0)
  await expect(page.getByText('імпортовано')).toHaveCount(0)
})

test('shows a violation with its path for a file of an unsupported version', async ({ page }) => {
  await mockPanelFiles(page)
  await page.goto('/')
  await page.getByTestId('import-input').setInputFiles({
    name: 'old.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ formatVersion: 0, name: 'x' })),
  })
  await expect(page.getByRole('alert')).toContainText('formatVersion: Непідтримувана версія файлу')
})

test('imports the shared full fixture when it exists', async ({ page }) => {
  test.skip(!existsSync(SHARED_FULL), 'shared panel-exchange fixture is not mounted here')
  const panels = await mockPanelFiles(page)
  await page.goto('/')
  await page.getByTestId('import-input').setInputFiles(SHARED_FULL)
  await expect(page.getByText(/імпортовано\./)).toBeVisible()
  expect(panels).toHaveLength(1)
})
