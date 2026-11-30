/**
 * Screenshots of the user guide (docs/src/images/{uk,en}/*.png). One test per picture; the project name is the
 * language (see playwright.screenshots.config.ts). The API is mocked, dates and versions are fixed.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { press } from '../e2e/support'
import { demoContent, IDS, panelName, type Lang } from './demo'
import { listItem, mockApi, type MockOptions } from './mock'

type Messages = { [key: string]: Messages | string }

const messages: Record<Lang, Messages> = {
  uk: JSON.parse(readFileSync(join(process.cwd(), 'src/locales/uk.json'), 'utf8')) as Messages,
  en: JSON.parse(readFileSync(join(process.cwd(), 'src/locales/en.json'), 'utf8')) as Messages,
}

function message(lang: Lang, key: string, params: Record<string, string | number> = {}): string {
  let value: Messages | string | undefined = messages[lang]
  for (const part of key.split('.')) value = typeof value === 'object' ? value[part] : undefined
  if (typeof value !== 'string') throw new Error(`no message ${key}`)
  return value.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? ''))
}

interface Scene {
  page: Page
  lang: Lang
  m: (key: string, params?: Record<string, string | number>) => string
  /** Takes the picture: an element crop, a clip, or the whole viewport. */
  shot: (
    name: string,
    target?: Locator | { x: number; y: number; width: number; height: number },
  ) => Promise<void>
}

// `tag` keeps the stamp of the footer fixed: the dev build has a changing version and commit
async function fixFooter(page: Page, lang: Lang): Promise<void> {
  const footer = page.getByTestId('app-version')
  if ((await footer.count()) === 0) return
  const text = message(lang, 'footer.version', { version: '1.1.0', commit: 'a1b2c3d' })
  await footer.evaluate((el, value) => {
    el.textContent = value
    el.removeAttribute('title')
  }, text)
}

const test_ = test.extend<{ scene: Scene }>({
  scene: async ({ page }, use, testInfo) => {
    const lang = testInfo.project.name as Lang
    const scene: Scene = {
      page,
      lang,
      m: (key, params) => message(lang, key, params),
      shot: async (name, target) => {
        await fixFooter(page, lang)
        // no hover state of a button or a diagram item in the picture
        // (a wire being drawn follows the pointer: it stays where it is)
        if ((await page.locator('polyline.rubber').count()) === 0) await page.mouse.move(2, 2)
        const path = join(process.cwd(), 'docs/src/images', lang, `${name}.png`)
        const options = { path, animations: 'disabled', caret: 'hide' } as const
        if (target && 'screenshot' in target) await target.screenshot(options)
        else await page.screenshot(target ? { ...options, clip: target } : options)
      },
    }
    await use(scene)
  },
})

const NOW = '2026-11-20T09:30:00+02:00'
const panelList = (lang: Lang) => [
  listItem(1, panelName(lang), NOW),
  listItem(2, lang === 'uk' ? 'Гараж' : 'Garage', '2026-11-18T17:05:00+02:00'),
  listItem(3, lang === 'uk' ? 'Дача, 3 фази' : 'Cottage, 3 phases', '2026-11-02T12:40:00+02:00'),
]

async function openEditor(
  { page, lang }: Scene,
  options: { short?: boolean } & Pick<MockOptions, 'put'> = {},
): Promise<void> {
  await mockApi(page, {
    user: { twoFactorEnabled: false },
    panel: { name: panelName(lang), content: demoContent(lang, options.short) },
    put: options.put,
  })
  await page.goto('/panels/p1')
  await expect(page.getByRole('heading', { name: panelName(lang), level: 1 })).toBeVisible()
  await expect(page.getByTestId('rail')).toHaveCount(2)
  await expect(page.getByTestId('api-version')).toBeVisible()
}

const byId = (page: Page, testId: string, id: string) =>
  page.locator(`[data-testid="${testId}"][data-id="${id}"]`)

async function select(page: Page, testId: string, id: string): Promise<void> {
  const target = byId(page, testId, id)
  if (testId === 'element' || testId === 'block') await target.click({ position: { x: 6, y: 6 } })
  else await target.dispatchEvent('pointerdown', { button: 0 })
}

/** The bounding box of an element once an opening menu or dialog has stopped moving. */
async function stableBox(locator: Locator) {
  let previous = ''
  let box: Awaited<ReturnType<Locator['boundingBox']>> = null
  await expect
    .poll(async () => {
      box = await locator.boundingBox()
      const key = JSON.stringify(box)
      const same = box !== null && key === previous
      previous = key
      return same
    })
    .toBe(true)
  return box!
}

const properties = (page: Page) => page.locator('aside.properties')

/** The clip of the properties panel down to its last form element (the panel itself is as tall as the editor). */
async function propertiesClip(page: Page) {
  const panel = properties(page)
  // a long form scrolls inside the panel: let it overflow so that the whole form is in the picture
  await panel.evaluate((el) => (el.style.overflow = 'visible'))
  const box = (await panel.boundingBox())!
  const bottom = await panel.evaluate((el) =>
    Math.max(...[...el.querySelectorAll('*')].map((c) => c.getBoundingClientRect().bottom)),
  )
  return { x: box.x, y: box.y, width: box.width, height: bottom - box.y + 8 }
}

// --- accounts -------------------------------------------------------------------------------

test_.describe('account pages', () => {
  test_('login', async ({ scene }) => {
    const { page, m } = scene
    await mockApi(page, { user: null })
    await page.goto('/login')
    await page.getByLabel(m('common.email')).fill('anna@example.com')
    await page.getByLabel(m('common.password')).fill('correct-horse-battery')
    await expect(page.getByRole('heading', { name: m('auth.login.title') })).toBeVisible()
    await scene.shot('login', page.locator('main'))
  })

  test_('register', async ({ scene }) => {
    const { page, m } = scene
    await mockApi(page, { user: null })
    await page.goto('/register')
    await page.getByLabel(m('common.email')).fill('anna@example.com')
    await page.getByLabel(m('common.password')).fill('correct-horse-battery')
    await expect(page.getByRole('heading', { name: m('auth.register.title') })).toBeVisible()
    await scene.shot('register', page.locator('main'))
  })

  test_('verify-email', async ({ scene }) => {
    const { page, m } = scene
    await mockApi(page, { user: null })
    await page.goto('/register')
    await page.getByLabel(m('common.email')).fill('anna@example.com')
    await page.getByLabel(m('common.password')).fill('correct-horse-battery')
    await page.getByRole('button', { name: m('auth.register.submit') }).click()
    await expect(page).toHaveURL(/\/verify-email/)
    await page.getByLabel(m('auth.verifyEmail.code')).fill('K7M2QX9A')
    await scene.shot('verify-email', page.locator('main'))
  })

  test_('two-factor', async ({ scene }) => {
    const { page, m } = scene
    await mockApi(page, { user: null, loginTwoFactor: true })
    await page.goto('/login')
    await page.getByLabel(m('common.email')).fill('anna@example.com')
    await page.getByLabel(m('common.password')).fill('correct-horse-battery')
    await page.getByRole('button', { name: m('auth.login.submit') }).click()
    await expect(page).toHaveURL(/\/two-factor/)
    await page.getByLabel(m('auth.twoFactor.code')).fill('K7M2QX9A')
    await scene.shot('two-factor', page.locator('main'))
  })

  test_('account', async ({ scene }) => {
    const { page, m } = scene
    await mockApi(page, { user: { twoFactorEnabled: false } })
    await page.goto('/account')
    await page.getByLabel(m('auth.account.confirmPassword')).fill('correct-horse-battery')
    await expect(page.getByRole('button', { name: m('auth.account.enable') })).toBeVisible()
    await scene.shot('account', page.locator('main'))
  })
})

test_.describe('panel lists', () => {
  test_('panel-list', async ({ scene }) => {
    const { page, lang, m } = scene
    await mockApi(page, { user: { twoFactorEnabled: false }, panels: panelList(lang) })
    await page.goto('/')
    await expect(page.getByRole('heading', { name: m('panels.myPanels') })).toBeVisible()
    await expect(page.getByText(panelName(lang))).toBeVisible()
    await scene.shot('panel-list', page.locator('main'))
  })

  test_('trash', async ({ scene }) => {
    const { page, lang, m } = scene
    await mockApi(page, {
      user: { twoFactorEnabled: false },
      trash: [
        listItem(4, lang === 'uk' ? 'Старий щит' : 'Old panel', NOW, '2026-11-19T20:15:00+02:00'),
        listItem(5, lang === 'uk' ? 'Майстерня' : 'Workshop', NOW, '2026-11-12T08:00:00+02:00'),
      ],
    })
    await page.goto('/trash')
    await expect(page.getByRole('heading', { name: m('panels.trash.title') })).toBeVisible()
    await expect(page.getByRole('button', { name: m('panels.trash.restore') })).toHaveCount(2)
    await scene.shot('trash', page.locator('main'))
  })
})

// --- the editor -----------------------------------------------------------------------------

test_.describe('editor', () => {
  test_('editor and panel properties', async ({ scene }) => {
    await openEditor(scene)
    await expect(scene.page.getByText(scene.m('panels.view.noShortCircuits'))).toBeVisible()
    await scene.shot('editor')
    await scene.shot('props-panel', await propertiesClip(scene.page))
  })

  test_('add-element', async ({ scene }) => {
    const { page } = scene
    await openEditor(scene)
    await page.getByTestId('add-element-button').click()
    const dialog = page.getByTestId('add-element-dialog')
    await expect(dialog).toBeVisible()
    // the card is taller than the window and scrolls: the picture is its visible part
    const box = await stableBox(dialog)
    await scene.shot('add-element', {
      x: box.x,
      y: box.y,
      width: box.width,
      height: Math.min(box.height, 900 - box.y - 24),
    })
  })

  test_('item properties', async ({ scene }) => {
    const { page } = scene
    await openEditor(scene)
    const panel = properties(page)
    const picks: [string, string, string][] = [
      ['props-rail', 'rail', IDS.rail],
      ['props-device', 'element', IDS.rcd],
      ['props-ats', 'element', IDS.ats],
      ['props-block-rail', 'block', IDS.railBlock],
      ['props-block-row', 'block', IDS.rowBlock],
      ['props-busbar', 'busbar', IDS.busbar],
      ['props-cable-input', 'input-cable', IDS.inputCable],
      ['props-wire', 'wire', IDS.bendWire],
    ]
    for (const [name, testId, id] of picks) {
      await select(page, testId, id)
      await expect(panel.locator('h3').first()).toBeVisible()
      await scene.shot(name, await propertiesClip(page))
    }
  })

  test_('wire-drawing', async ({ scene }) => {
    const { page } = scene
    await openEditor(scene)
    const contact = page.locator(`[data-ep-kind="terminal"][data-ep-a="${IDS.freeContact}"]`).nth(4)
    const at = (await contact.boundingBox())!
    const x = at.x + at.width / 2
    const y = at.y + at.height / 2
    await press(contact)
    await expect(page.getByText(scene.m('editor.canvas.drawingHint'))).toBeVisible()
    await page.mouse.click(x + 90, y)
    await page.mouse.move(x + 90, y + 90, { steps: 4 })
    await expect(page.locator('polyline.rubber')).toHaveCount(1)
    await scene.shot('wire-drawing')
  })

  test_('canvas-translucent', async ({ scene }) => {
    const { page } = scene
    await openEditor(scene)
    await page.getByTestId('translucent-toggle').click()
    await expect(page.getByTestId('translucent-toggle')).toHaveAttribute('aria-pressed', 'true')
    await scene.shot('canvas-translucent')
  })

  test_('summary', async ({ scene }) => {
    const { page, m } = scene
    await openEditor(scene)
    await page.getByRole('button', { name: m('panels.view.showTable') }).click()
    const toggle = page.getByRole('button', { name: m('panels.view.hideTable') })
    await expect(toggle).toBeVisible()
    // the table is long: the picture starts at the button, just under the app bar
    await toggle.evaluate((el) => {
      el.style.scrollMarginTop = '80px'
      el.scrollIntoView({ block: 'start' })
    })
    await scene.shot('summary')
  })

  test_('appearance-menu', async ({ scene }) => {
    const { page } = scene
    await openEditor(scene)
    await page.getByTestId('appearance-menu').click()
    const card = page.locator('.v-overlay--active .v-card')
    await expect(card).toBeVisible()
    await expect(page.getByTestId('mode-light')).toBeVisible()
    const button = await stableBox(page.getByTestId('appearance-menu'))
    const menu = await stableBox(card)
    const x = Math.min(button.x, menu.x) - 12
    const y = button.y - 8
    await scene.shot('appearance-menu', {
      x,
      y,
      width: Math.max(button.x + button.width, menu.x + menu.width) + 12 - x,
      height: menu.y + menu.height + 12 - y,
    })
  })

  test_('footer', async ({ scene }) => {
    const { page } = scene
    await openEditor(scene)
    await fixFooter(page, scene.lang)
    const bar = (await page.getByTestId('app-version').boundingBox())!
    const api = (await page.getByTestId('api-version').boundingBox())!
    const left = bar.x - 120
    const width = api.x + api.width + 120 - left
    await scene.shot('footer', { x: left, y: bar.y - 24, width, height: 56 })
  })
})

// --- short circuits, saving and export ------------------------------------------------------

test_.describe('short circuits and saving', () => {
  test_('short-circuit', async ({ scene }) => {
    const { page, m } = scene
    await openEditor(scene, { short: true })
    await expect(
      page.getByRole('heading', { name: m('panels.view.shortCircuitsHeading', { n: 1 }) }),
    ).toBeVisible()
    await page.getByRole('button', { name: m('panels.view.showOnDiagram') }).click()
    await scene.shot('short-circuit')
  })

  test_('save-short-circuit', async ({ scene }) => {
    const { page, m } = scene
    await openEditor(scene, { short: true })
    await page.getByTestId('toggle').last().click()
    await page.getByRole('button', { name: m('common.save'), exact: true }).click()
    await expect(page.getByText(m('panels.view.savedWithShortCircuits', { n: 1 }))).toBeVisible()
    await scene.shot('save-short-circuit')
  })

  test_('save-conflict', async ({ scene }) => {
    const { page, m } = scene
    await openEditor(scene, { put: 'conflict' })
    await page.getByTestId('toggle').last().click()
    await page.getByRole('button', { name: m('common.save'), exact: true }).click()
    const dialog = page.getByRole('alertdialog', { name: m('panels.view.conflictTitle') })
    await expect(dialog).toBeVisible()
    await scene.shot('save-conflict', dialog.locator('.v-card').first())
  })

  test_('export-dialog', async ({ scene }) => {
    const { page, m } = scene
    await openEditor(scene)
    await page.getByTestId('toggle').last().click()
    await page.getByRole('button', { name: m('editor.export.button') }).click()
    const dialog = page.getByRole('dialog', { name: m('editor.export.title') })
    await expect(dialog).toBeVisible()
    await expect(page.getByTestId('export-unsaved')).toBeVisible()
    await scene.shot('export-dialog', dialog.locator('.v-card').first())
  })
})
