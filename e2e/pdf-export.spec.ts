import { expect, test, type Page, type Request } from '@playwright/test'
import {
  cableEnd,
  element,
  id,
  mockApi,
  panelContent,
  poleEnd,
  rail,
  server,
  wire,
} from './support'

// The request carries whatever zone the browser reports, unchanged. Chromium may report a legacy
// alias for the zone configured here (`Europe/Kyiv` as `Europe/Kiev`), so the test reads the name
// from the page itself instead of hard-coding it.
test.use({ timezoneId: 'Europe/Kyiv' })

const PDF_BYTES = '%PDF-1.7\n% mocked export\n'

/** A saved panel (version 1) with a device and one wire. */
const content = () =>
  panelContent({
    rails: [rail(10, [element(11, 0, 2, 2)])],
    wires: [wire(30, cableEnd(id(2)), poleEnd(id(11), 0, 'input'))],
  })

async function open(page: Page) {
  const s = server(content())
  await mockApi(page, s)
  await page.goto('/panels/p1')
  await expect(page.getByRole('heading', { name: 'Щит', level: 1 })).toBeVisible()
  return s
}

/** Registered after `mockApi`, so it wins over its catch-all for the pdf endpoint. */
async function mockPdf(
  page: Page,
  answer: (request: Request) => Parameters<import('@playwright/test').Route['fulfill']>[0],
) {
  const requests: Request[] = []
  await page.route('**/api/v1/panels/p1/pdf', async (route) => {
    requests.push(route.request())
    await route.fulfill(answer(route.request()))
  })
  return requests
}

const exportDialog = (page: Page) => page.getByRole('dialog', { name: 'Експорт у PDF' })

test('exports the saved panel: dialog choices go into the request and the PDF downloads', async ({
  page,
}) => {
  await open(page)
  const requests = await mockPdf(page, () => ({
    status: 200,
    contentType: 'application/pdf',
    headers: {
      'Content-Disposition': `attachment; filename*=UTF-8''%D0%A1%D1%85%D0%B5%D0%BC%D0%B0.pdf`,
      'Access-Control-Expose-Headers': 'Content-Disposition',
    },
    body: PDF_BYTES,
  }))

  await page.getByRole('button', { name: 'Експорт PDF' }).click()
  const dialog = exportDialog(page)
  await expect(dialog).toBeVisible()
  // a small drawing: A4 is pre-selected
  await expect(dialog.getByRole('radio', { name: 'A4' })).toBeChecked()
  await dialog.getByRole('radio', { name: 'A3' }).check()
  await dialog.getByRole('radio', { name: 'Книжкова' }).check()
  await expect(dialog.getByTestId('export-scale')).toContainText('A3')

  const downloadPromise = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Експортувати', exact: true }).click()
  const download = await downloadPromise

  expect(download.suggestedFilename()).toBe('Схема.pdf')
  const stream = await download.createReadStream()
  const chunks: Buffer[] = []
  for await (const chunk of stream) chunks.push(chunk as Buffer)
  expect(Buffer.concat(chunks).toString()).toBe(PDF_BYTES)

  expect(requests).toHaveLength(1)
  const request = requests[0]!
  expect(request.method()).toBe('POST')
  expect(request.headers()['content-type']).toContain('application/json')
  const body = request.postDataJSON() as {
    version: number
    paper: string
    orientation: string
    timeZone: string
    svg: string
    table: { title: string; sections: { heading: string; rows: string[][] }[] }
  }
  expect(Object.keys(body).sort()).toEqual(
    ['orientation', 'paper', 'svg', 'table', 'timeZone', 'version'].sort(),
  )
  expect(body.version).toBe(1)
  expect(body.paper).toBe('A3')
  expect(body.orientation).toBe('portrait')
  const reported = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)
  expect(['Europe/Kyiv', 'Europe/Kiev']).toContain(reported)
  expect(body.timeZone).toBe(reported)
  expect(body.svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="[-\d. ]+">/)
  expect(body.svg).not.toMatch(/\s(class|style)=|var\(|data-|aria-/)
  expect(body.svg).toContain('font-family="Noto Sans"')
  expect(body.table.title).toBe('Таблиця вмісту')
  expect(body.table.sections.map((s) => s.heading)).toContain('Вхідні кабелі')
  expect(body.table.sections.flatMap((s) => s.rows).length).toBeGreaterThan(5)

  // the dialog closes and the page says where the file went
  await expect(dialog).toBeHidden()
  await expect(page.getByText('PDF «Схема.pdf» завантажено.')).toBeVisible()
})

test('shows the rate-limit message with the wait and lets the user retry', async ({ page }) => {
  await open(page)
  let calls = 0
  const requests = await mockPdf(page, () =>
    ++calls === 1
      ? {
          status: 429,
          contentType: 'application/problem+json',
          // the API exposes both headers to the SPA (CORS expose_headers)
          headers: { 'Retry-After': '20', 'Access-Control-Expose-Headers': 'Retry-After' },
          body: JSON.stringify({ type: 'rate_limited', title: 'Too many requests' }),
        }
      : { status: 200, contentType: 'application/pdf', body: PDF_BYTES },
  )

  await page.getByRole('button', { name: 'Експорт PDF' }).click()
  const dialog = exportDialog(page)
  await dialog.getByRole('button', { name: 'Експортувати', exact: true }).click()
  await expect(dialog.getByText('Спробуйте через 20 с.', { exact: false })).toBeVisible()
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Експортувати', exact: true })).toBeEnabled()

  const downloadPromise = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Експортувати', exact: true }).click()
  expect((await downloadPromise).suggestedFilename()).toMatch(
    /^Щит_\d{2}-\d{2}-\d{4}_\d{2}-\d{2}\.pdf$/,
  )
  expect(requests).toHaveLength(2)
})

test('a stale version (409) closes the export dialog and opens the conflict dialog', async ({
  page,
}) => {
  await open(page)
  await mockPdf(page, () => ({
    status: 409,
    contentType: 'application/problem+json',
    body: JSON.stringify({ type: 'panel_version_conflict', title: 'Conflict', currentVersion: 2 }),
  }))

  await page.getByRole('button', { name: 'Експорт PDF' }).click()
  await exportDialog(page).getByRole('button', { name: 'Експортувати', exact: true }).click()
  const conflict = page.getByRole('alertdialog', { name: 'Щит змінено в іншому місці' })
  await expect(conflict).toBeVisible()
  await expect(exportDialog(page)).toBeHidden()
})
