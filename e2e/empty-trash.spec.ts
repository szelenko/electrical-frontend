import { expect, test, type Page } from '@playwright/test'
import { mockApi, panelContent, server } from './support'

/** The trash page: "Empty trash" removes every trashed panel after a confirmation. */

type Round = { status: number; body: unknown }

async function openTrash(page: Page, total: number, rounds: Round[]) {
  let left = total
  let n = 0
  const calls = { deletes: 0 }
  await mockApi(page, server(panelContent()))
  await page.route('**/api/v1/panels/trash**', async (route) => {
    const req = route.request()
    const json = (status: number, body: unknown) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (req.method() === 'DELETE') {
      calls.deletes++
      const round = rounds[Math.min(n++, rounds.length - 1)]!
      if (round.status === 200) {
        const body = round.body as { deleted: number }
        left = Math.max(0, left - body.deleted)
      }
      return json(round.status, round.body)
    }
    const items = Array.from({ length: Math.min(left, 3) }, (_, k) => ({
      id: `t${k}`,
      name: `Старий ${k + 1}`,
      version: 1,
      createdAt: '2026-01-01T00:00:00+00:00',
      updatedAt: '2026-01-01T00:00:00+00:00',
      deletedAt: '2026-02-01T00:00:00+00:00',
    }))
    return json(200, { member: items, totalItems: left })
  })
  await page.goto('/trash')
  return calls
}

const ok = (deleted: number, remaining: boolean): Round => ({
  status: 200,
  body: { deleted, remaining },
})
const dialog = (page: Page) => page.getByTestId('empty-trash-dialog')
const result = (page: Page) => page.getByTestId('empty-trash-result')

test('is not offered for an empty trash', async ({ page }) => {
  await openTrash(page, 0, [])
  await expect(page.getByText('Кошик порожній.')).toBeVisible()
  await expect(page.getByTestId('empty-trash')).toHaveCount(0)
})

test('asks with the count and the safe button focused; Cancel deletes nothing', async ({
  page,
}) => {
  const calls = await openTrash(page, 5, [ok(5, false)])
  await page.getByTestId('empty-trash').click()
  await expect(dialog(page)).toContainText('Назавжди видалити 5 щитів')
  await expect(page.getByTestId('empty-trash-cancel')).toBeFocused()
  await page.getByTestId('empty-trash-cancel').click()
  await expect(dialog(page)).toBeHidden()
  expect(calls.deletes).toBe(0)
  await expect(page.getByText('Старий 1')).toBeVisible()
})

test('confirming empties the trash, reports the count and shows the empty state', async ({
  page,
}) => {
  const calls = await openTrash(page, 3, [ok(3, false)])
  await page.getByTestId('empty-trash').click()
  await page.getByTestId('empty-trash-confirm').click()
  await expect(result(page)).toContainText('Кошик очищено: видалено 3 щити')
  await expect(page.getByText('Кошик порожній.')).toBeVisible()
  await expect(page.getByTestId('empty-trash')).toHaveCount(0)
  expect(calls.deletes).toBe(1)
})

test('repeats while the server has more and adds the counts up', async ({ page }) => {
  const calls = await openTrash(page, 25, [ok(10, true), ok(10, true), ok(5, false)])
  await page.getByTestId('empty-trash').click()
  await page.getByTestId('empty-trash-confirm').click()
  await expect(result(page)).toContainText('видалено 25 щитів')
  expect(calls.deletes).toBe(3)
})

test('an error mid-way shows the error, the partial count and what is left', async ({ page }) => {
  const calls = await openTrash(page, 30, [
    ok(10, true),
    { status: 429, body: { type: 'rate_limited', title: 'r', detail: 'r' } },
  ])
  await page.getByTestId('empty-trash').click()
  await page.getByTestId('empty-trash-confirm').click()
  await expect(page.getByTestId('empty-trash-error')).toContainText('Забагато спроб')
  await expect(result(page)).toContainText('частково: видалено 10 щитів')
  await expect(page.getByText('Старий 1')).toBeVisible()
  expect(calls.deletes).toBe(2)
})

test('stops when a round deletes nothing', async ({ page }) => {
  const calls = await openTrash(page, 9, [ok(4, true), ok(0, true)])
  await page.getByTestId('empty-trash').click()
  await page.getByTestId('empty-trash-confirm').click()
  await expect(result(page)).toContainText('частково')
  expect(calls.deletes).toBe(2)
})
