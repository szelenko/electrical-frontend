import { expect, test, type Page } from '@playwright/test'
import { chooseMenu, mockApi, panelContent, server } from './support'

async function anonymous(page: Page, version: (page: Page) => Promise<unknown>) {
  await page.route('**/api/v1/auth/refresh', (route) =>
    route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: '{"type":"token_invalid"}',
    }),
  )
  await version(page)
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible()
}

test('Help > About shows the app and API versions, the licence and both repositories', async ({
  page,
}) => {
  await anonymous(page, (p) =>
    p.route('**/api/v1/version', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '{"version":"9.9.9","commit":"abc1234"}',
      }),
    ),
  )
  await chooseMenu(page, 'help', 'menu-help-about')
  const dialog = page.getByTestId('about-dialog')
  await expect(dialog).toBeVisible()
  await expect(page.getByTestId('app-version')).toContainText('Electrical v')
  await expect(page.getByTestId('api-version')).toHaveText('API v9.9.9')
  await expect(dialog.getByRole('link', { name: /PolyForm Noncommercial/ })).toHaveAttribute(
    'href',
    /polyformproject\.org/,
  )
  await expect(dialog.getByRole('link', { name: /клієнта/ })).toHaveAttribute('href', /github\.com/)
  await expect(dialog.getByRole('link', { name: /сервера/ })).toHaveAttribute('href', /github\.com/)
})

test('omits the API version when the version request fails', async ({ page }) => {
  await anonymous(page, (p) => p.route('**/api/v1/version', (route) => route.abort()))
  await chooseMenu(page, 'help', 'menu-help-about')
  await expect(page.getByTestId('app-version')).toBeVisible()
  await expect(page.getByTestId('api-version')).toHaveCount(0)
})

test('the dialog closes with its button and the page has no footer any more', async ({ page }) => {
  await mockApi(page, server(panelContent()))
  await page.goto('/panels/p1')
  await expect(page.getByRole('heading', { name: 'Щит', level: 1 })).toBeVisible()
  await expect(page.locator('footer')).toHaveCount(0)
  await chooseMenu(page, 'help', 'menu-help-about')
  const dialog = page.getByTestId('about-dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Закрити' }).click()
  await expect(dialog).toBeHidden()
})
