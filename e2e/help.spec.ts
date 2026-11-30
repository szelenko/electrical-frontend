import { expect, test, type Page } from '@playwright/test'
import { chooseMenu, mockApi, panelContent, server } from './support'

/** The guide is a static site next to the app; the spec only checks where the tab goes, so the pages are stubbed. */
async function stubGuide(page: Page) {
  await page.route('**/help/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Guide</title>' }),
  )
}

async function anonymous(page: Page) {
  await page.route('**/api/v1/auth/refresh', (route) =>
    route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: '{"type":"token_invalid"}',
    }),
  )
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible()
}

async function signedIn(page: Page) {
  await mockApi(page, server(panelContent()))
  await page.goto('/panels/p1')
  await expect(page.getByRole('heading', { name: 'Щит', level: 1 })).toBeVisible()
}

/** Help > Documentation of the app menu. */
const openDocs = (page: Page) => chooseMenu(page, 'help', 'menu-help-docs')

test.describe('Help menu', () => {
  test('is on the login page and opens the guide in a new tab', async ({ page }) => {
    await stubGuide(page)
    await anonymous(page)
    await expect(page.getByTestId('menu-help')).toBeVisible()
    const [popup] = await Promise.all([page.waitForEvent('popup'), openDocs(page)])
    await expect(popup).toHaveURL(/\/help\/index\.html$/)
    // the app stays where it was
    await expect(page).toHaveURL(/\/login/)
  })

  test('is in the editor and opens the guide in a new tab', async ({ page }) => {
    await stubGuide(page)
    await signedIn(page)
    await expect(page.getByTestId('menu-help')).toBeVisible()
    const [popup] = await Promise.all([page.waitForEvent('popup'), openDocs(page)])
    await expect(popup).toHaveURL(/\/help\/index\.html$/)
    await expect(page.getByRole('heading', { name: 'Щит', level: 1 })).toBeVisible()
  })

  test('F1 opens the guide and the page keeps working', async ({ page }) => {
    await stubGuide(page)
    await signedIn(page)
    const [popup] = await Promise.all([page.waitForEvent('popup'), page.keyboard.press('F1')])
    await expect(popup).toHaveURL(/\/help\/index\.html$/)
    await expect(page.getByRole('heading', { name: 'Щит', level: 1 })).toBeVisible()
  })

  test('Ctrl+F1 does not open the guide', async ({ page }) => {
    await stubGuide(page)
    await anonymous(page)
    await page.keyboard.press('Control+F1')
    // a plain F1 afterwards proves the listener is alive; exactly one extra tab means Ctrl+F1 opened none
    const [popup] = await Promise.all([page.waitForEvent('popup'), page.keyboard.press('F1')])
    await expect(popup).toHaveURL(/\/help\/index\.html$/)
    expect(page.context().pages()).toHaveLength(2)
  })
})
