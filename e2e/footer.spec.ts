import { expect, test } from '@playwright/test'

test('shows the version footer on the login page', async ({ page }) => {
  await page.route('**/api/v1/auth/refresh', (route) =>
    route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: '{"type":"token_invalid"}',
    }),
  )
  await page.route('**/api/v1/version', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{"version":"9.9.9","commit":"abc1234"}',
    }),
  )
  await page.goto('/login')
  await expect(page.getByTestId('app-version')).toContainText('Electrical v')
  await expect(page.getByTestId('api-version')).toHaveText('API v9.9.9')
})

test('omits the API version when the version request fails', async ({ page }) => {
  await page.route('**/api/v1/auth/refresh', (route) =>
    route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: '{"type":"token_invalid"}',
    }),
  )
  await page.route('**/api/v1/version', (route) => route.abort())
  await page.goto('/login')
  await expect(page.getByTestId('app-version')).toBeVisible()
  await expect(page.getByTestId('api-version')).toHaveCount(0)
})
