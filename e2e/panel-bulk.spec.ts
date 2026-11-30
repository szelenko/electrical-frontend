import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { chooseBackup, mockApi, panelContent, server } from './support'

// Bulk export / import of panel files (the API is mocked; nothing real is stored).

const CRC_TABLE = Array.from({ length: 256 }, (_v, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(data: Buffer): number {
  let c = 0xffffffff
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** A ZIP archive with STORE entries (enough for the mock to read the entry names and bytes back). */
function buildZip(entries: { name: string; data: string }[]): Buffer {
  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8')
    const data = Buffer.from(entry.data, 'utf8')
    const crc = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6) // UTF-8 names
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)
    locals.push(local, name, data)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, name)
    offset += 30 + name.length + data.length
  }
  const centralBytes = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralBytes.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, centralBytes, end])
}

/** Reads the STORE entries of a ZIP built by `buildZip` from its local headers. */
function readZip(zip: Buffer): { name: string; data: string }[] {
  const entries: { name: string; data: string }[] = []
  let pos = 0
  while (pos + 30 <= zip.length && zip.readUInt32LE(pos) === 0x04034b50) {
    const size = zip.readUInt32LE(pos + 18)
    const nameLength = zip.readUInt16LE(pos + 26)
    const name = zip.subarray(pos + 30, pos + 30 + nameLength).toString('utf8')
    const start = pos + 30 + nameLength
    entries.push({ name, data: zip.subarray(start, start + size).toString('utf8') })
    pos = start + size
  }
  return entries
}

interface MockPanel {
  id: string
  name: string
}

async function mockBulk(page: Page, initial: string[]) {
  const panels: MockPanel[] = initial.map((name, i) => ({ id: `p${i + 1}`, name }))
  let seq = initial.length
  const requests: { exportAll: number; importContentTypes: string[] } = {
    exportAll: 0,
    importContentTypes: [],
  }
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
  await mockApi(page, server(content))
  await page.route('**/api/v1/panels**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname.replace('/api/v1', '')
    const json = (status: number, body: unknown) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (path === '/panels' && req.method() === 'GET')
      return json(200, { member: panels.map(full), totalItems: panels.length })
    if (path === '/panels/export' && req.method() === 'GET') {
      requests.exportAll++
      if (panels.length === 0)
        return json(422, {
          violations: [{ code: 'export.nothing_to_export', message: 'None', propertyPath: '' }],
        })
      const zip = buildZip(
        panels.map((p) => ({
          name: `${p.name}.json`,
          data: JSON.stringify({ formatVersion: 1, name: p.name }),
        })),
      )
      return route.fulfill({
        status: 200,
        contentType: 'application/zip',
        headers: {
          'Content-Disposition': 'attachment; filename="electrical-panels-2026-11-30.zip"',
          'X-Panels-Skipped': '1',
          'Access-Control-Expose-Headers': 'Content-Disposition, X-Panels-Skipped',
        },
        body: zip,
      })
    }
    if (path === '/panels/import' && req.method() === 'POST') {
      const type = req.headers()['content-type'] ?? ''
      requests.importContentTypes.push(type)
      if (!type.startsWith('application/zip')) return route.fallback()
      const results = readZip(req.postDataBuffer() ?? Buffer.alloc(0)).map(({ name, data }) => {
        let file: { formatVersion?: unknown; name?: unknown } | null
        try {
          file = JSON.parse(data) as { formatVersion?: unknown; name?: unknown } | null
        } catch {
          file = null
        }
        if (file === null || file.formatVersion !== 1 || typeof file.name !== 'string')
          return {
            file: name,
            status: 'failed',
            violations: [
              { code: 'import.invalid_json', message: 'Invalid JSON', propertyPath: '' },
            ],
            violationCount: 1,
          }
        let imported = file.name
        for (let n = 1; panels.some((x) => x.name.toLowerCase() === imported.toLowerCase()); n++)
          imported = n === 1 ? `${file.name} (імпорт)` : `${file.name} (імпорт) ${n}`
        const p = { id: `p${++seq}`, name: imported }
        panels.push(p)
        return {
          file: name,
          status: 'imported',
          panel: { id: p.id, name: p.name, version: 1, shortCircuitCount: 0 },
        }
      })
      const imported = results.filter((r) => r.status === 'imported').length
      return json(200, { imported, failed: results.length - imported, results })
    }
    return route.fallback()
  })
  return { panels, requests }
}

test('Export all downloads electrical-panels-*.zip with every panel file', async ({ page }) => {
  const { requests } = await mockBulk(page, ['Щит А', 'Щит Б'])
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Щит А', exact: true })).toBeVisible()

  const downloadPromise = page.waitForEvent('download')
  await chooseBackup(page, 'menu-file-export-all')
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/^electrical-panels-.+\.zip$/)
  const entries = readZip(await readFile(await download.path()))
  expect(entries.map((e) => e.name)).toEqual(['Щит А.json', 'Щит Б.json'])
  expect(requests.exportAll).toBe(1)
  await expect(page.getByText(/Архів «electrical-panels-.+\.zip» збережено\./)).toBeVisible()
  await expect(page.getByText('Не експортовано 1 щит')).toBeVisible()
})

test('Export all with no panels shows the "nothing to export" answer and downloads nothing', async ({
  page,
}) => {
  const { requests } = await mockBulk(page, [])
  await page.goto('/')
  await expect(page.getByText('У вас ще немає щитів')).toBeVisible()
  await chooseBackup(page, 'menu-file-export-all')
  await expect(page.getByText('Немає щитів для експорту.')).toBeVisible()
  expect(requests.exportAll).toBe(1)
})

test('Export all is offered from another page: it goes to the panel list first', async ({
  page,
}) => {
  const { requests } = await mockBulk(page, ['Щит А'])
  await page.goto('/account')
  const downloadPromise = page.waitForEvent('download')
  await chooseBackup(page, 'menu-file-export-all')
  await downloadPromise
  await expect(page).toHaveURL(/\/$/)
  expect(requests.exportAll).toBe(1)
})

test('imports a zip with one invalid entry: summary and refreshed list', async ({ page }) => {
  const { panels, requests } = await mockBulk(page, ['Існуючий'])
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Існуючий', exact: true })).toBeVisible()

  const zip = buildZip([
    { name: 'Один.json', data: JSON.stringify({ formatVersion: 1, name: 'Один' }) },
    { name: 'Існуючий.json', data: JSON.stringify({ formatVersion: 1, name: 'Існуючий' }) },
    { name: 'зламаний.json', data: 'this is not json' },
  ])
  await page.getByTestId('restore-input').setInputFiles({
    name: 'щити.zip',
    mimeType: 'application/zip',
    buffer: zip,
  })

  await expect(
    page.getByRole('status').filter({ hasText: 'Імпортовано: 2, з помилками: 1' }),
  ).toBeVisible()
  const result = page.getByTestId('bulk-result')
  await expect(result).toContainText('щити.zip / зламаний.json')
  await expect(result).toContainText('Файл не є коректним JSON.')
  await expect(result).toContainText('щити.zip / Один.json → «Один»')
  await expect(page.getByRole('link', { name: 'Один', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Існуючий (імпорт)', exact: true })).toBeVisible()
  expect(panels.map((p) => p.name)).toEqual(['Існуючий', 'Один', 'Існуючий (імпорт)'])
  expect(requests.importContentTypes).toEqual(['application/zip'])

  await result.getByRole('button', { name: /закрити|close/i }).click()
  await expect(result).toHaveCount(0)
})

test('Restore from backup takes an archive; a file of another type is reported, not uploaded', async ({
  page,
}) => {
  const { requests } = await mockBulk(page, [])
  await page.goto('/')
  const zip = buildZip([{ name: 'a.json', data: JSON.stringify({ formatVersion: 1, name: 'А' }) }])
  await page.getByTestId('restore-input').setInputFiles({
    name: 'pack.zip',
    mimeType: 'application/zip',
    buffer: zip,
  })
  await expect(
    page.getByRole('status').filter({ hasText: 'Імпортовано: 1, з помилками: 0' }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'А', exact: true })).toBeVisible()
  await page.getByTestId('restore-input').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('x'),
  })
  await expect(
    page.getByRole('status').filter({ hasText: 'Імпортовано: 0, з помилками: 1' }),
  ).toBeVisible()
  await expect(page.getByTestId('bulk-result')).toContainText(
    'Непідтримуваний тип файлу: потрібен .json або .zip.',
  )
  expect(requests.importContentTypes).toEqual(['application/zip'])
})
