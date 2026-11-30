import { expect, test, type Page } from '@playwright/test'
import { chooseMenu, element, mockApi, openMenu, panelContent, rail, server } from './support'

/** The application menu in the app bar: File (signed in only), Settings, Help; a hamburger when narrow. */

async function signedIn(page: Page, path = '/') {
  const s = server(panelContent({ rails: [rail(10, [element(20, 0, 2, 2)])] }))
  await mockApi(page, s)
  // later routes win: the trash list and the account data for the navigation tests
  await page.route('**/api/v1/panels/trash**', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ member: [], totalItems: 0 }),
        })
      : route.fallback(),
  )
  await page.goto(path)
  return s
}

async function signedOut(page: Page) {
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

test.describe('wide screen', () => {
  test('signed out: no File menu, Settings and Help are there, Settings has no Account', async ({
    page,
  }) => {
    await signedOut(page)
    await expect(page.getByTestId('menu-file')).toHaveCount(0)
    await expect(page.getByTestId('menu-settings')).toBeVisible()
    await expect(page.getByTestId('menu-help')).toBeVisible()
    await openMenu(page, 'settings')
    await expect(page.getByTestId('menu-settings-language')).toBeVisible()
    await expect(page.getByTestId('menu-settings-account')).toHaveCount(0)
  })

  test('home: File lists New, Import, Backup and Trash, but neither My panels nor Save', async ({
    page,
  }) => {
    await signedIn(page)
    await expect(page.getByRole('heading', { name: 'Мої щити' })).toBeVisible()
    await openMenu(page, 'file')
    await expect(page.getByTestId('menu-file-new')).toBeVisible()
    await expect(page.getByTestId('menu-file-import')).toBeVisible()
    await expect(page.getByTestId('menu-file-backup')).toBeVisible()
    await expect(page.getByTestId('menu-file-trash')).toBeVisible()
    await expect(page.getByTestId('menu-file-panels')).toHaveCount(0)
    await expect(page.getByTestId('menu-file-save')).toHaveCount(0)
    await expect(page.getByTestId('menu-file-save-as')).toHaveCount(0)
  })

  test('the editor adds Save and Save as, with their shortcuts', async ({ page }) => {
    await signedIn(page, '/panels/p1')
    await expect(page.getByRole('heading', { name: 'Щит', level: 1 })).toBeVisible()
    await openMenu(page, 'file')
    await expect(page.getByTestId('menu-file-save')).toContainText('Ctrl+S')
    await expect(page.getByTestId('menu-file-save-as')).toContainText('Ctrl+Shift+S')
    await expect(page.getByTestId('menu-file-import')).toContainText('Ctrl+O')
    await expect(page.getByTestId('menu-file-panels')).toBeVisible()
  })

  test('File > Trash and File > My panels navigate; the title goes home', async ({ page }) => {
    await signedIn(page)
    await chooseMenu(page, 'file', 'menu-file-trash')
    await expect(page).toHaveURL(/\/trash$/)
    await expect(page.getByRole('heading', { name: 'Кошик' })).toBeVisible()
    await expect(page.getByTestId('menu-file-trash')).toHaveCount(0)
    await chooseMenu(page, 'file', 'menu-file-panels')
    await expect(page).toHaveURL(/\/$/)
    await chooseMenu(page, 'file', 'menu-file-trash')
    await expect(page).toHaveURL(/\/trash$/)
    await page.locator('header').getByRole('link', { name: 'Конструктор електрощитів' }).click()
    await expect(page).toHaveURL(/\/$/)
  })

  test('Settings > Account opens the account page', async ({ page }) => {
    await signedIn(page)
    await chooseMenu(page, 'settings', 'menu-settings-account')
    await expect(page).toHaveURL(/\/account$/)
  })

  test('the app bar has no separate language, appearance, help or panels buttons', async ({
    page,
  }) => {
    await signedIn(page, '/panels/p1')
    await expect(page.getByRole('heading', { name: 'Щит', level: 1 })).toBeVisible()
    const bar = page.locator('header')
    await expect(bar.getByTestId('appearance-menu')).toHaveCount(0)
    await expect(bar.getByTestId('help-button')).toHaveCount(0)
    await expect(bar.getByRole('combobox', { name: /^(Мова|Language)/ })).toHaveCount(0)
    await expect(bar.getByRole('link', { name: 'Мої щити' })).toHaveCount(0)
    await expect(page.locator('footer')).toHaveCount(0)
  })
})

test.describe('narrow screen (360 px)', () => {
  test.use({ viewport: { width: 360, height: 740 } })

  test('one hamburger holds File, Settings and Help', async ({ page }) => {
    await signedIn(page)
    await expect(page.getByTestId('menu-compact')).toBeVisible()
    await expect(page.getByTestId('menu-file')).toHaveCount(0)
    await page.getByTestId('menu-compact').click()
    await expect(page.getByTestId('menu-compact-file')).toBeVisible()
    await expect(page.getByTestId('menu-compact-settings')).toBeVisible()
    await expect(page.getByTestId('menu-compact-help')).toBeVisible()
  })

  test('File > Trash works from the hamburger', async ({ page }) => {
    await signedIn(page)
    await chooseMenu(page, 'file', 'menu-file-trash')
    await expect(page).toHaveURL(/\/trash$/)
  })

  test('signed out: the hamburger has no File', async ({ page }) => {
    await signedOut(page)
    await page.getByTestId('menu-compact').click()
    await expect(page.getByTestId('menu-compact-file')).toHaveCount(0)
    await expect(page.getByTestId('menu-compact-settings')).toBeVisible()
  })
})

test.describe('shortcuts', () => {
  test('Ctrl+S saves the edited panel', async ({ page }) => {
    const s = await signedIn(page, '/panels/p1')
    await expect(page.getByRole('heading', { name: 'Щит', level: 1 })).toBeVisible()
    await page.getByTestId('add-rail').click()
    await expect(page.getByTestId('rail')).toHaveCount(2)
    await page.keyboard.press('Control+S')
    await expect.poll(() => s.puts.length).toBe(1)
  })

  test('Ctrl+Shift+S opens the Save as dialog', async ({ page }) => {
    await signedIn(page, '/panels/p1')
    await expect(page.getByRole('heading', { name: 'Щит', level: 1 })).toBeVisible()
    await page.keyboard.press('Control+Shift+S')
    await expect(page.getByTestId('save-as-dialog')).toBeVisible()
  })

  test('Ctrl+S outside the editor does nothing', async ({ page }) => {
    const s = await signedIn(page)
    await expect(page.getByRole('heading', { name: 'Мої щити' })).toBeVisible()
    await page.keyboard.press('Control+S')
    await expect(page.getByTestId('save-as-dialog')).toHaveCount(0)
    expect(s.puts).toHaveLength(0)
  })

  test('Ctrl+O opens the import file picker', async ({ page }) => {
    await signedIn(page)
    await expect(page.getByRole('heading', { name: 'Мої щити' })).toBeVisible()
    const chooser = page.waitForEvent('filechooser')
    await page.keyboard.press('Control+O')
    expect((await chooser).isMultiple()).toBe(false)
  })
})
