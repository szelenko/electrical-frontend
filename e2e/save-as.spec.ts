import { expect, test, type Page } from '@playwright/test'
import { chooseMenu, mockApi, panelContent, server, type Server } from './support'

/** File > Save as: the current content (unsaved changes included) becomes a NEW panel; the source stays untouched. */

interface Copy {
  name: string
  content: { inputCables: { voltage: number }[]; rails: unknown[] }
}

interface Mock {
  s: Server
  copies: Copy[]
  /** What POST /panels/p1/copy answers; default: 201 with the new panel `n1`. */
  answer?: (copy: Copy) => { status: number; body: unknown }
}

async function open(page: Page, content = panelContent(), mock: Partial<Mock> = {}): Promise<Mock> {
  const s = server(content)
  const m: Mock = { s, copies: [], ...mock }
  await mockApi(page, s)
  const panel = (name: string, c: unknown) => ({
    id: 'n1',
    name,
    version: 1,
    createdAt: '2026-01-01T00:00:00+00:00',
    updatedAt: '2026-01-01T00:00:00+00:00',
    deletedAt: null,
    content: c,
    shortCircuits: [],
  })
  let created: ReturnType<typeof panel> | null = null
  await page.route('**/api/v1/panels/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname.replace('/api/v1', '')
    const json = (status: number, body: unknown) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (path === '/panels/p1/copy' && req.method() === 'POST') {
      const copy = req.postDataJSON() as Copy
      m.copies.push(copy)
      const answer = m.answer?.(copy) ?? { status: 201, body: panel(copy.name, copy.content) }
      if (answer.status === 201) created = answer.body as ReturnType<typeof panel>
      return json(answer.status, answer.body)
    }
    if (path === '/panels/n1' && req.method() === 'GET' && created) return json(200, created)
    return route.fallback()
  })
  await page.goto('/panels/p1')
  await expect(page.getByRole('heading', { name: 'Щит', level: 1 })).toBeVisible()
  return m
}

const dialog = (page: Page) => page.getByTestId('save-as-dialog')
const nameField = (page: Page) => dialog(page).getByLabel('Назва нового щита')
const submit = (page: Page) =>
  dialog(page).getByRole('button', { name: 'Зберегти як', exact: true })

test('copies the edited content under a new name and opens the copy without a leave prompt', async ({
  page,
}) => {
  const m = await open(page)
  await page.getByTestId('add-rail').click()
  await expect(page.getByTestId('rail')).toHaveCount(2)
  let asked = false
  page.on('dialog', (d) => {
    asked = true
    void d.dismiss()
  })

  await chooseMenu(page, 'file', 'menu-file-save-as')
  await expect(dialog(page)).toBeVisible()
  await expect(nameField(page)).toHaveValue('Щит (копія)')
  await nameField(page).fill('Мій дубль')
  await submit(page).click()

  await expect(page).toHaveURL(/\/panels\/n1$/)
  await expect(page.getByRole('heading', { name: 'Мій дубль', level: 1 })).toBeVisible()
  expect(asked).toBe(false)
  expect(m.copies).toHaveLength(1)
  expect(m.copies[0]!.name).toBe('Мій дубль')
  expect(m.copies[0]!.content.rails).toHaveLength(2) // the unsaved rail is in the copy
  expect(m.s.puts).toHaveLength(0) // the source was not saved
})

test('a name that is taken is reported in the dialog, which stays open', async ({ page }) => {
  const m = await open(page, panelContent(), {
    answer: () => ({ status: 409, body: { type: 'panel_name_conflict', title: 'c', detail: 'c' } }),
  })
  await chooseMenu(page, 'file', 'menu-file-save-as')
  await nameField(page).fill('Зайнято')
  await submit(page).click()
  await expect(dialog(page)).toContainText('Щит із такою назвою вже існує')
  await expect(dialog(page)).toBeVisible()
  await expect(page).toHaveURL(/\/panels\/p1$/)
  expect(m.copies).toHaveLength(1)
})

test('a 422 on the name shows under the field', async ({ page }) => {
  await open(page, panelContent(), {
    answer: () => ({
      status: 422,
      body: {
        violations: [
          {
            propertyPath: 'name',
            message: 'Занадто довга',
            code: 'name.too_long',
            parameters: { max: 100 },
          },
        ],
      },
    }),
  })
  await chooseMenu(page, 'file', 'menu-file-save-as')
  await nameField(page).fill('x')
  await submit(page).click()
  await expect(dialog(page)).toContainText('100')
  await expect(page).toHaveURL(/\/panels\/p1$/)
})

test('a 422 on the content closes the dialog and highlights the problem in the editor', async ({
  page,
}) => {
  await open(page, panelContent(), {
    answer: () => ({
      status: 422,
      body: {
        violations: [
          {
            propertyPath: 'content.inputCables[0].voltage',
            message: 'Must be greater than 0.',
            code: 'value.too_small',
            parameters: { min: 1 },
          },
        ],
      },
    }),
  })
  await chooseMenu(page, 'file', 'menu-file-save-as')
  await submit(page).click()
  await expect(dialog(page)).toBeHidden()
  await expect(page.getByText('Елементи з помилками підсвічено на схемі.')).toBeVisible()
  await expect(page).toHaveURL(/\/panels\/p1$/)
})

test('invalid content is checked locally: no dialog and no request', async ({ page }) => {
  const bad = panelContent()
  const cable = (bad.inputCables as { voltage: number }[])[0]!
  cable.voltage = 0
  const m = await open(page, bad)
  await chooseMenu(page, 'file', 'menu-file-save-as')
  await expect(page.getByText('Елементи з помилками підсвічено на схемі.')).toBeVisible()
  await expect(dialog(page)).toBeHidden()
  expect(m.copies).toHaveLength(0)
})

test('Cancel closes the dialog and sends nothing', async ({ page }) => {
  const m = await open(page)
  await chooseMenu(page, 'file', 'menu-file-save-as')
  await dialog(page).getByRole('button', { name: 'Скасувати' }).click()
  await expect(dialog(page)).toBeHidden()
  expect(m.copies).toHaveLength(0)
})

test('Ctrl+Shift+S opens the dialog', async ({ page }) => {
  await open(page)
  await page.keyboard.press('Control+Shift+S')
  await expect(dialog(page)).toBeVisible()
})

test('a trashed panel cannot be saved as', async ({ page }) => {
  const s = server(panelContent(), { deletedAt: '2026-02-01T00:00:00+00:00' })
  await mockApi(page, s)
  await page.goto('/panels/p1')
  await expect(page.getByText('Щит знаходиться в кошику. Редагування вимкнено.')).toBeVisible()
  await chooseMenuOnly(page)
  await expect(page.getByTestId('menu-file-save-as')).toHaveClass(/v-list-item--disabled/)
})

async function chooseMenuOnly(page: Page) {
  await page.getByTestId('menu-file').click()
  await expect(page.getByTestId('menu-file-save-as')).toBeVisible()
}
