/** Shared helpers for the editor e2e specs: a stateful mock of the panel API (page.route) and content builders. */
import { expect, type Locator, type Page, type Request } from '@playwright/test'

export const id = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`

export interface E2eElement {
  kind: 'device'
  style: 'breaker' | 'rcd' | 'voltageRelay'
  state: null
  id: string
  offsetModules: number
  widthModules: number
  label: string
  marking: string
  on: boolean
  sidesSwapped: boolean
  poles: { transit: boolean }[]
}

export const element = (
  n: number,
  offsetModules: number,
  widthModules = 2,
  poles = 2,
  over: Partial<E2eElement> = {},
): E2eElement => ({
  kind: 'device',
  style: 'breaker',
  state: null,
  id: id(n),
  offsetModules,
  widthModules,
  label: '',
  marking: '',
  on: true,
  sidesSwapped: false,
  poles: Array.from({ length: poles }, () => ({ transit: false })),
  ...over,
})

/** A rail terminal block (1 module wide, 1..12 contacts). */
export const block = (n: number, offsetModules: number, widthModules = 1, terminalCount = 2) => ({
  id: id(n),
  offsetModules,
  widthModules,
  terminalCount,
  colour: null,
  label: '',
})

/** A terminal-row block; the width is `ceil(terminalCount / 2)`. */
export const rowBlock = (n: number, offsetModules: number, terminalCount = 2) => ({
  ...block(n, offsetModules, Math.ceil(terminalCount / 2), terminalCount),
})

export interface E2eBusbar {
  id: string
  type: 'L' | 'LN' | 'L3' | 'L3N'
  colour: string | null
  firstElementId: string
  count: number
}

export const busbar = (
  n: number,
  type: 'L' | 'LN' | 'L3' | 'L3N',
  firstElementId: string,
  count: number,
): E2eBusbar => ({ id: id(n), type, colour: null, firstElementId, count })

/** An ATS element of 1 or 3 phases (state A by default). */
export const atsElement = (
  n: number,
  offsetModules: number,
  phases: 1 | 3 = 1,
  widthModules = phases === 3 ? 4 : 2,
) => ({
  kind: 'ats' as const,
  style: null,
  state: 'A' as 'A' | 'B' | 'off',
  on: null,
  poles: null,
  id: id(n),
  offsetModules,
  widthModules,
  label: '',
  marking: '',
  sidesSwapped: false,
  phases,
})

/** An input cable with four wires (ids 2..5: brown, blue, black, grey), enough for three phases and N. */
export const fourWireCable = () => ({
  id: id(1),
  label: '',
  voltage: 230,
  frequency: 50,
  crossSection: 4,
  wires: [
    { id: id(2), colour: 'brown' },
    { id: id(3), colour: 'black' },
    { id: id(4), colour: 'grey' },
    { id: id(5), colour: 'blue' },
  ],
})

/** The rail width is a panel value (`railWidthModules`, default 20 in these specs). */
export const rail = (
  n: number,
  elements: (E2eElement | ReturnType<typeof atsElement>)[] = [],
  terminalBlocks: ReturnType<typeof block>[] = [],
  spacingMm = 150,
  busbars: E2eBusbar[] = [],
) => ({ id: id(n), spacingMm, elements, terminalBlocks, busbars })

type Json = Record<string, unknown>

export function panelContent(over: Json = {}): Json {
  return {
    layoutVersion: 2,
    railWidthModules: 20,
    inputCableSide: 'top',
    outputCableSide: 'bottom',
    inputCables: [
      {
        id: id(1),
        label: '',
        voltage: 230,
        frequency: 50,
        crossSection: 4,
        wires: [
          { id: id(2), colour: 'brown' },
          { id: id(3), colour: 'blue' },
        ],
      },
    ],
    outputCables: [],
    terminalRow: [],
    bottomTerminalRow: [],
    rails: [rail(10)],
    wires: [],
    ...over,
  }
}

export const feedEnd = (busbarId: string, feedIndex: number) => ({
  kind: 'busbar',
  busbarId,
  feedIndex,
  contactSide: null,
})
export const poleEnd = (elementId: string, poleIndex: number, side: 'input' | 'output') => ({
  kind: 'pole',
  elementId,
  poleIndex,
  side,
  contactSide: null,
})
export const cableEnd = (wireId: string) => ({
  kind: 'cableWire',
  cableWireId: wireId,
  contactSide: null,
})
export const terminalEnd = (
  blockId: string,
  terminalIndex: number,
  contactSide: 'top' | 'bottom' | 'left' | 'right' = 'left',
) => ({
  kind: 'terminal',
  terminalBlockId: blockId,
  terminalIndex,
  contactSide,
})

export function wire(n: number, start: Json, end: Json, bends: { x: number; y: number }[] = []) {
  return { id: id(n), colour: 'brown', crossSection: '2.5', start, end, bends }
}

export interface Server {
  name: string
  version: number
  content: Json
  deletedAt: string | null
  shortCircuits: unknown[]
  /** PUT /panels/p1/content handler; default: accept and echo. */
  put?: (body: { version: number; content: Json }) => {
    status: number
    body: unknown
  }
  puts: { version: number; content: Json }[]
  gets: number
}

export function server(content: Json, over: Partial<Server> = {}): Server {
  return {
    name: 'Щит',
    version: 1,
    content,
    deletedAt: null,
    shortCircuits: [],
    puts: [],
    gets: 0,
    ...over,
  }
}

const panelJson = (s: Server) => ({
  id: 'p1',
  name: s.name,
  version: s.version,
  createdAt: '2026-01-01T00:00:00+00:00',
  updatedAt: '2026-01-01T00:00:00+00:00',
  deletedAt: s.deletedAt,
  content: s.content,
  shortCircuits: s.shortCircuits,
})

export async function mockApi(page: Page, s: Server) {
  await page.route('**/api/v1/**', async (route) => {
    const req: Request = route.request()
    const path = new URL(req.url()).pathname.replace('/api/v1', '')
    const json = (status: number, body: unknown) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (path === '/auth/refresh') return json(200, { token: 't' })
    const me = {
      id: 'u1',
      email: 'a@b.c',
      emailVerified: true,
      twoFactorEnabled: false,
      locale: null,
      themeMode: null,
      themePalette: null,
    }
    if (path === '/me') return json(200, me)
    if (path === '/me/theme' && req.method() === 'PUT') {
      const body = req.postDataJSON() as { mode: string; palette: string }
      return json(200, { ...me, themeMode: body.mode, themePalette: body.palette })
    }
    if (path === '/panels' && req.method() === 'GET')
      return json(200, { member: [], totalItems: 0 })
    if (path === '/panels/p1' && req.method() === 'GET') {
      s.gets += 1
      return json(200, panelJson(s))
    }
    if (path === '/panels/p1/content' && req.method() === 'PUT') {
      const body = req.postDataJSON() as { version: number; content: Json }
      s.puts.push(body)
      if (s.put) {
        const answer = s.put(body)
        return json(answer.status, answer.body)
      }
      s.version = body.version + 1
      s.content = body.content
      return json(200, panelJson(s))
    }
    return json(404, { type: 'not_found' })
  })
}

/** Dispatches the pointerdown the editor listens to on a terminal hit area (works under the svg scale). */
export const press = (locator: import('@playwright/test').Locator) =>
  locator.dispatchEvent('pointerdown', { button: 0 })

/**
 * Picks an option of a Vuetify select: opens the field by its label, then clicks the `option` item
 * in the open overlay (the menu is teleported to the body, so it is looked up on the page).
 * `scope` is the page or a locator that contains exactly one field with that label.
 */
export async function pickOption(
  scope: Page | Locator,
  label: string | RegExp,
  optionText: string,
): Promise<void> {
  const page = 'page' in scope && typeof scope.page === 'function' ? scope.page() : (scope as Page)
  // the selected text sits above the readonly input and would intercept a plain click
  await scope.getByRole('combobox', { name: label }).click({ force: true })
  // only the open menu is exposed to the accessibility tree
  await page.getByRole('listbox').getByRole('option', { name: optionText, exact: true }).click()
  // the closing menu stays exposed for a moment and would make the next pick ambiguous
  await expect(page.getByRole('listbox')).toHaveCount(0)
}

/** The "add rail" button of the app bar. */
export const addRail = (page: Page) => page.getByTestId('add-rail').click()

/** A card of the "add element" dialog (the dialog must be open). */
export const addCard = (page: Page, kind: string) => page.getByTestId(`add-element-${kind}`)

export async function openAddDialog(page: Page) {
  await page.getByTestId('add-element-button').click()
  await expect(page.getByTestId('add-element-dialog')).toBeVisible()
}

/**
 * Adds an element through the "+" dialog: opens it, clicks the card (`breaker`, `rcd`, `voltage-relay`,
 * `ats`, `block`, `busbar-l`, `busbar-ln`, `row-block-top`, `row-block-bottom`) and waits until it closes.
 */
export async function addElement(page: Page, kind: string) {
  await openAddDialog(page)
  await addCard(page, kind).click()
  await expect(page.getByTestId('add-element-dialog')).toBeHidden()
}

/**
 * Waits until the keyboard focus has moved into the open dialog. Vuetify closes a dialog on Escape
 * only for a key pressed inside it, and the focus moves in a moment after the dialog is visible.
 */
export async function focusInDialog(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.closest('[role="dialog"]') != null))
    .toBe(true)
}

/** Closes the open dialog with Escape once the focus is inside it. */
export async function closeDialogWithEscape(page: Page) {
  await focusInDialog(page)
  await page.keyboard.press('Escape')
}

/** The three sections of the application menu in the app bar (File is shown only when signed in). */
export type MenuSection = 'file' | 'settings' | 'help'

/**
 * Opens a menu section by its button; below `md` the sections sit in the hamburger (`menu-compact`)
 * as submenus, which this opens instead.
 */
export async function openMenu(page: Page, section: MenuSection) {
  const button = page.getByTestId(`menu-${section}`)
  if ((await button.count()) > 0) {
    // a click right after another menu closed can be swallowed by its closing transition: click until it is open
    await expect(async () => {
      if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click()
      await expect(button).toHaveAttribute('aria-expanded', 'true', { timeout: 1000 })
    }).toPass({ timeout: 10_000 })
    return
  }
  const hamburger = page.getByTestId('menu-compact')
  if ((await hamburger.getAttribute('aria-expanded')) !== 'true') await hamburger.click()
  await expect(hamburger).toHaveAttribute('aria-expanded', 'true')
  await page.getByTestId(`menu-compact-${section}`).click()
}

/** Waits until the whole menu (the section button, or the hamburger) is closed again. */
export async function expectMenuClosed(page: Page, section: MenuSection) {
  const button = page.getByTestId(`menu-${section}`)
  const root = (await button.count()) > 0 ? button : page.getByTestId('menu-compact')
  await expect(root).toHaveAttribute('aria-expanded', 'false')
  // the closing transition still shows the menu: a click on the button during it would not reopen it
  const overlay = await root.getAttribute('aria-controls')
  if (overlay !== null)
    await expect(page.locator(`[id="${overlay}"].v-overlay--active`)).toHaveCount(0)
}

/**
 * Opens a section and clicks one of its items (by test id, e.g. `menu-file-save`). A click on an
 * item closes the menu and this waits for that, so the next call starts from a closed menu;
 * `keepOpen` is for items that open a submenu or keep the menu open (language, appearance, backup).
 */
export async function chooseMenu(
  page: Page,
  section: MenuSection,
  item: string,
  options: { keepOpen?: boolean } = {},
) {
  await openMenu(page, section)
  await page.getByTestId(item).click()
  if (options.keepOpen !== true) await expectMenuClosed(page, section)
}

/** File > Backup > ...: the submenu opens on click. */
export async function chooseBackup(page: Page, item: 'menu-file-export-all' | 'menu-file-restore') {
  await chooseMenu(page, 'file', 'menu-file-backup', { keepOpen: true })
  await page.getByTestId(item).click()
  await expectMenuClosed(page, 'file')
}

/** File > Save. */
export const saveFromMenu = (page: Page) => chooseMenu(page, 'file', 'menu-file-save')

/** Reads whether File > Save is enabled, leaving the menu closed again. */
export async function saveEnabled(page: Page): Promise<boolean> {
  await openMenu(page, 'file')
  // Vuetify marks a disabled list item with a class only (no aria-disabled)
  const disabled = await page
    .getByTestId('menu-file-save')
    .evaluate((el) => el.classList.contains('v-list-item--disabled'))
  await page.keyboard.press('Escape')
  await expectMenuClosed(page, 'file')
  return !disabled
}

/** Settings > Language > English / Ukrainian. */
export async function chooseLanguage(page: Page, language: 'uk' | 'en') {
  await chooseMenu(page, 'settings', 'menu-settings-language', { keepOpen: true })
  await page.getByTestId(`menu-language-${language}`).click()
  await expectMenuClosed(page, 'settings')
}

/** Settings > Appearance: leaves the submenu with the mode and palette controls open. */
export const openAppearance = (page: Page) =>
  chooseMenu(page, 'settings', 'menu-settings-appearance', { keepOpen: true })

/** Asserts which language the Settings > Language submenu marks as current. */
export async function expectLanguage(page: Page, language: 'uk' | 'en') {
  await chooseMenu(page, 'settings', 'menu-settings-language', { keepOpen: true })
  await expect(page.getByTestId(`menu-language-${language}`)).toHaveAttribute(
    'aria-current',
    'true',
  )
  // a click outside closes the menu with its submenu (Escape only closes the innermost one)
  await page.mouse.click(1, 1)
  await expectMenuClosed(page, 'settings')
}

/** Polls File > Save until it is disabled (the editor is clean / read-only). */
export const expectSaveDisabled = (page: Page) =>
  expect.poll(() => saveEnabled(page), { timeout: 15_000 }).toBe(false)

/** Polls File > Save until it is enabled (there is something to save). */
export const expectSaveEnabled = (page: Page) =>
  expect.poll(() => saveEnabled(page), { timeout: 15_000 }).toBe(true)
