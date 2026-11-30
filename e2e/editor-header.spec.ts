import { expect, test, type Page } from '@playwright/test'
import {
  addCard,
  addElement,
  addRail,
  chooseLanguage,
  chooseMenu,
  closeDialogWithEscape,
  element,
  mockApi,
  openAddDialog,
  openAppearance,
  panelContent,
  rail,
  server,
} from './support'

/** The dialog thumbnails reuse the editor shapes (same test ids): count only what is on the canvas. */
const canvas = (page: Page) => page.getByTestId('panel-canvas')

async function open(page: Page, content = panelContent()) {
  await mockApi(page, server(content))
  await page.goto('/panels/p1')
  await expect(page.getByRole('heading', { name: 'Щит', level: 1 })).toBeVisible()
}

const selectFirstRail = () => (page: Page) =>
  page
    .getByTestId('rail')
    .first()
    .click({ position: { x: 20, y: 5 } })

/** A fake Fullscreen API (headless Chromium may refuse the real one); counts the calls on `window`. */
async function fakeFullscreen(page: Page, enabled = true) {
  await page.addInitScript((isEnabled) => {
    const calls = { enter: 0, exit: 0 }
    ;(window as unknown as { __fs: typeof calls }).__fs = calls
    let current: Element | null = null
    const fire = () => document.dispatchEvent(new Event('fullscreenchange'))
    Object.defineProperty(document, 'fullscreenEnabled', { value: isEnabled, configurable: true })
    Object.defineProperty(document, 'fullscreenElement', { get: () => current, configurable: true })
    document.exitFullscreen = async () => {
      calls.exit++
      current = null
      fire()
    }
    Element.prototype.requestFullscreen = async () => {
      calls.enter++
      current = document.documentElement
      fire()
    }
  }, enabled)
}
const fsCalls = (page: Page) =>
  page.evaluate(() => (window as unknown as { __fs: { enter: number; exit: number } }).__fs)

test.describe('app bar actions', () => {
  test('the app bar holds the menu and the editor actions', async ({ page }) => {
    await open(page)
    const bar = page.locator('header')
    await expect(bar.getByTestId('menu-file')).toBeVisible()
    await expect(bar.getByTestId('menu-settings')).toBeVisible()
    await expect(bar.getByTestId('menu-help')).toBeVisible()
    await expect(bar.getByTestId('add-rail')).toBeVisible()
    await expect(bar.getByTestId('add-input-cable')).toBeVisible()
    await expect(bar.getByTestId('add-output-cable')).toBeVisible()
    await expect(bar.getByTestId('add-element-button')).toBeVisible()
    await expect(bar.getByTestId('translucent-toggle')).toBeVisible()
  })

  test('adds a rail from the app bar and undoes it', async ({ page }) => {
    await open(page)
    await addRail(page)
    await expect(page.getByTestId('rail')).toHaveCount(2)
    await page.getByRole('button', { name: /^Скасувати: / }).click()
    await expect(page.getByTestId('rail')).toHaveCount(1)
  })
})

test.describe('add-element dialog', () => {
  test('+ then the breaker card puts a breaker on the canvas and closes the dialog', async ({
    page,
  }) => {
    await open(page)
    await expect(canvas(page).getByTestId('element')).toHaveCount(0)
    await selectFirstRail()(page)
    await openAddDialog(page)
    await addCard(page, 'breaker').click()
    await expect(page.getByTestId('add-element-dialog')).toBeHidden()
    await expect(
      canvas(page).locator('[data-testid="element"][data-element-style="breaker"]'),
    ).toHaveCount(1)
    await expect(page.getByText('● Є незбережені зміни')).toBeVisible()
  })

  test('offers the sixteen element cards in four groups and no cable or rail card', async ({
    page,
  }) => {
    await open(page)
    await openAddDialog(page)
    const dialog = page.getByTestId('add-element-dialog')
    await expect(dialog.locator('button[data-testid^="add-element-"]')).toHaveCount(16)
    await expect(dialog.locator('.group-title')).toHaveText([
      'Захист',
      'Комутація',
      'Навантаження',
      'Клеми і шини',
    ])
    await expect(addCard(page, 'cable')).toHaveCount(0)
    await expect(addCard(page, 'rail')).toHaveCount(0)
  })

  test('the cards are disabled without a rail and a click adds nothing', async ({ page }) => {
    await open(page, panelContent({ rails: [] }))
    await openAddDialog(page)
    for (const kind of ['breaker', 'rcd', 'voltage-relay', 'ats', 'block']) {
      await expect(addCard(page, kind)).toHaveAttribute('aria-disabled', 'true')
    }
    await expect(addCard(page, 'breaker')).toHaveAttribute('title', /рейк/i)
    // the terminal rows do not need a rail
    await expect(addCard(page, 'row-block-top')).toHaveAttribute('aria-disabled', 'false')
    await addCard(page, 'breaker').click({ force: true })
    await expect(page.getByTestId('add-element-dialog')).toBeVisible()
    await expect(canvas(page).getByTestId('element')).toHaveCount(0)
  })

  test('a disabled card shows its reason as visible text', async ({ page }) => {
    await open(page, panelContent({ rails: [] }))
    await openAddDialog(page)
    await expect(addCard(page, 'breaker')).toContainText('рейк')
    await expect(addCard(page, 'row-block-top')).not.toContainText('рейк')
  })

  test('Delete with a selected rail while the dialog is open does not delete the rail', async ({
    page,
  }) => {
    await open(page)
    await selectFirstRail()(page)
    await openAddDialog(page)
    await addCard(page, 'breaker').focus()
    await page.keyboard.press('Delete')
    await expect(page.getByTestId('rail')).toHaveCount(1)
    await expect(page.getByTestId('add-element-dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('add-element-dialog')).toBeHidden()
    await expect(page.getByTestId('add-element-button')).toBeFocused()
    // with the dialog closed the same key deletes the selected rail
    await page.keyboard.press('Delete')
    await expect(page.getByTestId('rail')).toHaveCount(0)
  })

  test('a row card works without a rail', async ({ page }) => {
    await open(page, panelContent({ rails: [] }))
    await addElement(page, 'row-block-top')
    await expect(canvas(page).locator('[data-testid="block"][data-block-zone="row"]')).toHaveCount(
      1,
    )
  })

  test('Escape closes the dialog without adding anything', async ({ page }) => {
    await open(page, panelContent({ rails: [rail(10, [element(20, 0, 1, 1)])] }))
    await openAddDialog(page)
    await closeDialogWithEscape(page)
    await expect(page.getByTestId('add-element-dialog')).toBeHidden()
    await expect(canvas(page).getByTestId('element')).toHaveCount(1)
  })
})

test.describe('fullscreen toggle', () => {
  test('enters and leaves fullscreen and the icon label flips', async ({ page }) => {
    await fakeFullscreen(page)
    await open(page)
    const toggle = page.getByTestId('fullscreen-toggle')
    await expect(toggle).toHaveAttribute('aria-label', 'Повноекранний режим')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-label', 'Вийти з повноекранного режиму')
    expect(await fsCalls(page)).toEqual({ enter: 1, exit: 0 })
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-label', 'Повноекранний режим')
    expect(await fsCalls(page)).toEqual({ enter: 1, exit: 1 })
  })

  test('follows the browser leaving fullscreen on its own (Esc)', async ({ page }) => {
    await fakeFullscreen(page)
    await open(page)
    const toggle = page.getByTestId('fullscreen-toggle')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-label', 'Вийти з повноекранного режиму')
    await page.evaluate(() => {
      Object.defineProperty(document, 'fullscreenElement', { get: () => null, configurable: true })
      document.dispatchEvent(new Event('fullscreenchange'))
    })
    await expect(toggle).toHaveAttribute('aria-label', 'Повноекранний режим')
  })

  test('leaves fullscreen when the user goes back to the panel list', async ({ page }) => {
    await fakeFullscreen(page)
    await open(page)
    await page.getByTestId('fullscreen-toggle').click()
    await expect.poll(async () => (await fsCalls(page)).enter).toBe(1)
    await chooseMenu(page, 'file', 'menu-file-panels')
    await expect(page).toHaveURL(/\/$/)
    await expect.poll(async () => (await fsCalls(page)).exit).toBe(1)
  })

  test('is hidden when the browser does not allow fullscreen', async ({ page }) => {
    await fakeFullscreen(page, false)
    await open(page)
    await expect(page.getByTestId('translucent-toggle')).toBeVisible()
    await expect(page.getByTestId('fullscreen-toggle')).toHaveCount(0)
  })
})

test.describe('app bar layout', () => {
  test('wide: cables are added from the app bar, in order, right-aligned, not from the toolbar', async ({
    page,
  }) => {
    await open(page)
    const bar = page.locator('header')
    const order = [
      'add-rail',
      'add-input-cable',
      'add-output-cable',
      'add-element-button',
      'translucent-toggle',
    ]
    const xs: number[] = []
    for (const id of order) xs.push((await bar.getByTestId(id).boundingBox())!.x)
    expect(xs).toEqual([...xs].sort((a, b) => a - b))
    // the menu sits on the left, before the actions
    const link = (await bar.getByTestId('menu-help').boundingBox())!
    expect(link.x + link.width).toBeLessThanOrEqual(xs[0]!)
    // the action group is in the right half of the bar
    const width = page.viewportSize()!.width
    expect(xs[0]!).toBeGreaterThan(width / 3)
    // the toolbar no longer holds the cable buttons
    const toolbar = page.getByRole('toolbar')
    await expect(toolbar.getByRole('button', { name: /кабель/ })).toHaveCount(0)
    await expect(page.locator('main').getByTestId('add-input-cable')).toHaveCount(0)
  })

  test('the cable buttons add cables', async ({ page }) => {
    await open(page)
    const boxes = page.locator('svg.canvas rect.cable-box')
    const before = await boxes.count()
    await page.getByTestId('add-input-cable').click()
    await page.getByTestId('add-output-cable').click()
    await expect(boxes).toHaveCount(before + 2)
  })

  test('the translucent toggle keeps its label and flips aria-pressed', async ({ page }) => {
    await open(page)
    const toggle = page.getByTestId('translucent-toggle')
    await expect(toggle).toHaveAccessibleName('Прозорий режим')
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await expect(toggle).toHaveAccessibleName('Прозорий режим')
  })

  test.describe('360 px', () => {
    test.use({ viewport: { width: 360, height: 740 } })

    test('no horizontal overflow and the app bar stays one 64 px row', async ({ page }) => {
      await open(page)
      const scrollWidth = await page.evaluate(() => document.scrollingElement!.scrollWidth)
      expect(scrollWidth).toBeLessThanOrEqual(360)
      const bar = (await page.locator('header').boundingBox())!
      // 64 px plus the 1 px bottom border
      expect(bar.height).toBeGreaterThanOrEqual(64)
      expect(bar.height).toBeLessThanOrEqual(65)
      // + and translucent stay outside the overflow menu
      await expect(page.getByTestId('add-element-button')).toBeVisible()
      await expect(page.getByTestId('translucent-toggle')).toBeVisible()
      await expect(page.getByTestId('add-rail')).toHaveCount(0)
    })

    test('the overflow menu adds a rail and a cable', async ({ page }) => {
      await open(page)
      await page.getByTestId('header-overflow-button').click()
      await page.getByTestId('add-rail').click()
      await expect(page.getByTestId('rail')).toHaveCount(2)
      await page.getByTestId('header-overflow-button').click()
      await expect(page.getByTestId('add-input-cable')).toBeVisible()
      await expect(page.getByTestId('add-output-cable')).toBeVisible()
    })
  })
})

test.describe('toolbar placement', () => {
  test.describe('1280 px (lg)', () => {
    test.use({ viewport: { width: 1280, height: 720 } })

    test('the toolbar sits in the app bar between the left and right groups, not in the page', async ({
      page,
    }) => {
      await open(page)
      const bar = page.locator('header')
      const toolbar = bar.getByRole('toolbar')
      await expect(toolbar).toBeVisible()
      await expect(page.locator('main').getByRole('toolbar')).toHaveCount(0)
      const left = (await bar.getByTestId('menu-help').boundingBox())!
      const tb = (await toolbar.boundingBox())!
      const right = (await bar.getByTestId('add-rail').boundingBox())!
      expect(tb.x).toBeGreaterThanOrEqual(left.x + left.width)
      expect(tb.x + tb.width).toBeLessThanOrEqual(right.x)
      const barBox = (await bar.boundingBox())!
      expect(tb.y).toBeGreaterThanOrEqual(barBox.y)
      expect(tb.y + tb.height).toBeLessThanOrEqual(barBox.y + barBox.height)
    })

    test('delete is icon-only and removes the selected element', async ({ page }) => {
      await open(page, panelContent({ rails: [rail(10, [element(20, 0, 2, 2)])] }))
      const del = page.locator('header').getByRole('button', { name: 'Видалити вибране' })
      await expect(del).toBeDisabled()
      await expect(del).toHaveText('')
      await canvas(page)
        .getByTestId('element')
        .click({ position: { x: 6, y: 6 } })
      await expect(del).toBeEnabled()
      await del.click()
      await expect(canvas(page).getByTestId('element')).toHaveCount(0)
    })
  })

  test.describe('1100 px (below lg)', () => {
    test.use({ viewport: { width: 1100, height: 800 } })

    test('the toolbar is a row in the page, not in the app bar', async ({ page }) => {
      await open(page)
      await expect(page.locator('main').getByRole('toolbar')).toBeVisible()
      await expect(page.locator('header').getByRole('toolbar')).toHaveCount(0)
    })
  })
})

test.describe('keyboard shortcuts behind an open overlay', () => {
  test('Delete with the PDF export dialog open does not delete the selection', async ({ page }) => {
    await open(page, panelContent({ rails: [rail(10, [element(20, 0, 2, 2)])] }))
    await canvas(page)
      .getByTestId('element')
      .click({ position: { x: 6, y: 6 } })
    await page.getByRole('button', { name: 'Експорт PDF' }).click()
    const dialog = page.getByRole('dialog', { name: 'Експорт у PDF' })
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Delete')
    await expect(canvas(page).getByTestId('element')).toHaveCount(1)
    await closeDialogWithEscape(page)
    await expect(dialog).toBeHidden()
    await canvas(page)
      .getByTestId('element')
      .click({ position: { x: 6, y: 6 } })
    await page.keyboard.press('Delete')
    await expect(canvas(page).getByTestId('element')).toHaveCount(0)
  })
})

test.describe('profile save notices', () => {
  test('both notices show together and the page content stays clickable below them', async ({
    page,
  }) => {
    await mockApi(page, server(panelContent()))
    for (const url of ['**/api/v1/me/locale', '**/api/v1/me/theme']) {
      await page.route(url, (route) =>
        route.fulfill({ status: 500, contentType: 'application/json', body: '{"type":"unknown"}' }),
      )
    }
    await page.goto('/panels/p1')
    await expect(page.getByRole('heading', { name: 'Щит', level: 1 })).toBeVisible()
    await chooseLanguage(page, 'en')
    await openAppearance(page)
    await page.getByTestId('palette-orange').click()
    await page.keyboard.press('Escape')
    const locale = page.getByTestId('locale-not-saved')
    const theme = page.getByTestId('theme-not-saved')
    await expect(locale).toBeVisible()
    await expect(theme).toBeVisible()
    // they push the content down instead of covering it
    const heading = (await page.getByRole('heading', { level: 1 }).boundingBox())!
    const lb = (await locale.boundingBox())!
    const tb = (await theme.boundingBox())!
    expect(heading.y).toBeGreaterThanOrEqual(Math.max(lb.y + lb.height, tb.y + tb.height) - 1)
    await page.getByRole('button', { name: 'Rename' }).click({ timeout: 3000 })
    await expect(page.getByRole('textbox')).toBeVisible()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await locale.getByRole('button', { name: 'Close' }).click()
    await expect(locale).toBeHidden()
    await expect(theme).toBeVisible()
  })
})
