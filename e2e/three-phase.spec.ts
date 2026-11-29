import { expect, test, type Page } from '@playwright/test'
import {
  addCard,
  atsElement,
  busbar,
  element,
  fourWireCable,
  id,
  mockApi,
  openAddDialog,
  panelContent,
  pickOption,
  poleEnd,
  press,
  rail,
  server,
  wire,
  cableEnd,
  feedEnd,
} from './support'

async function open(page: Page, content = panelContent({ inputCables: [fourWireCable()] })) {
  const s = server(content)
  await mockApi(page, s)
  await page.goto('/panels/p1')
  await expect(page.getByRole('heading', { name: 'Щит', level: 1 })).toBeVisible()
  return s
}

/** Adds an element in the 3-phase mode of the "+" dialog (the mode is remembered for the rest of the test). */
async function addThreePhase(page: Page, kind: string) {
  await openAddDialog(page)
  const three = page.getByTestId('phase-mode-3')
  if ((await three.getAttribute('aria-pressed')) !== 'true') await three.click()
  await addCard(page, kind).click()
  await expect(page.getByTestId('add-element-dialog')).toBeHidden()
}

const cableWire = (page: Page, n: number) =>
  page.locator(`[data-ep-kind="cableWire"][data-ep-a="${id(n)}"]`)
const feed = (page: Page, busbarId: string, role: number) =>
  page.locator(`[data-ep-kind="busbar"][data-ep-a="${busbarId}"][data-ep-b="${role}"]`)
const pole = (page: Page, elementId: string, i: number, side: 'input' | 'output') =>
  page.locator(
    `[data-ep-kind="pole"][data-ep-a="${elementId}"][data-ep-b="${i}"][data-ep-side="${side}"]`,
  )
const noShort = (page: Page) => page.getByText('КЗ не виявлено.')
const shorts = (page: Page, n: number) =>
  page.getByRole('heading', { name: `Короткі замикання: ${n}` })

test('3-phase mode: three breakers and a 3P busbar show the phase labels; sources on L1 L2 L3 do not short', async ({
  page,
}) => {
  const s = await open(page)
  await page
    .getByTestId('rail')
    .first()
    .click({ position: { x: 20, y: 5 } })
  for (let i = 0; i < 3; i++) await addThreePhase(page, 'breaker')
  const canvas = page.getByTestId('panel-canvas')
  await expect(canvas.getByTestId('element')).toHaveCount(3)
  // the new cards are 3-pole, 3-module devices
  await canvas
    .getByTestId('element')
    .first()
    .click({ position: { x: 6, y: 6 }, timeout: 3000 })
  await addThreePhase(page, 'busbar-l3')

  const bar = canvas.getByTestId('busbar')
  await expect(bar).toHaveCount(1)
  const busbarId = (await bar.getAttribute('data-id')) as string
  const phases = canvas.getByTestId('busbar-phase')
  await expect(phases).toHaveCount(9)
  await expect(phases.nth(0)).toHaveText('L1')
  await expect(phases.nth(1)).toHaveText('L2')
  await expect(phases.nth(2)).toHaveText('L3')
  // three feeds (L1, L2, L3), no N
  await expect(feed(page, busbarId, 0)).toHaveCount(1)
  await expect(feed(page, busbarId, 2)).toHaveCount(1)
  await expect(feed(page, busbarId, 3)).toHaveCount(1)
  await expect(feed(page, busbarId, 1)).toHaveCount(0)

  // a wire started on a feed takes the feed role colour: L2 black, L3 grey
  await press(feed(page, busbarId, 2))
  await press(cableWire(page, 3))
  await press(feed(page, busbarId, 3))
  await press(cableWire(page, 4))
  await press(cableWire(page, 2))
  await press(feed(page, busbarId, 0))
  await expect(page.getByTestId('wire')).toHaveCount(3)
  await expect(noShort(page)).toBeVisible()

  await page.getByRole('button', { name: 'Зберегти', exact: true }).click()
  await expect(page.getByText('Збережено.', { exact: true })).toBeVisible()
  const saved = s.puts[0]!.content as {
    rails: { busbars: { type: string; count: number }[] }[]
    wires: { colour: string; start: { kind: string; feedIndex?: number } }[]
  }
  expect(saved.rails[0]?.busbars[0]).toMatchObject({ type: 'L3', count: 3 })
  expect(saved.wires.map((w) => w.colour)).toEqual(['black', 'grey', 'brown'])
  expect(saved.wires.map((w) => w.start.feedIndex)).toEqual([2, 3, undefined])
})

test('two sources on the same phase of a 3P busbar short; undoing it clears the short, and a wire to another phase is fine', async ({
  page,
}) => {
  await open(
    page,
    panelContent({
      inputCables: [fourWireCable()],
      rails: [
        rail(
          10,
          [element(20, 0, 1, 1), element(21, 1, 1, 1), element(22, 2, 1, 1), element(23, 3, 1, 1)],
          [],
          150,
          [busbar(60, 'L3', id(20), 4)],
        ),
      ],
      wires: [wire(30, cableEnd(id(2)), feedEnd(id(60), 0))],
    }),
  )
  await expect(page.getByTestId('wire')).toHaveCount(1)
  // the fourth 1-pole device is on L1 again: a second source there meets feed L1
  await press(cableWire(page, 3))
  await press(pole(page, id(23), 0, 'input'))
  await expect(page.getByTestId('wire')).toHaveCount(2)
  await expect(shorts(page, 1)).toBeVisible()
  await page.getByRole('button', { name: /^Скасувати: Додати провід/ }).click()
  await expect(noShort(page)).toBeVisible()

  // the second device is on L2: a source there does not meet feed L1
  await press(cableWire(page, 3))
  await press(pole(page, id(21), 0, 'input'))
  await expect(page.getByTestId('wire')).toHaveCount(2)
  await expect(noShort(page)).toBeVisible()
})

test('a 3P busbar over 4-pole devices warns about the unjoined N; 3P+N clears the warning and takes an N wire', async ({
  page,
}) => {
  await open(page)
  await page
    .getByTestId('rail')
    .first()
    .click({ position: { x: 20, y: 5 } })
  await addThreePhase(page, 'rcd')
  await addThreePhase(page, 'breaker')
  const canvas = page.getByTestId('panel-canvas')
  await canvas
    .getByTestId('element')
    .first()
    .click({ position: { x: 6, y: 6 }, timeout: 3000 })
  await addThreePhase(page, 'busbar-l3')
  const bar = canvas.getByTestId('busbar')
  const busbarId = (await bar.getAttribute('data-id')) as string
  await expect(page.getByTestId('busbar-neutral-warning')).toBeVisible()
  await expect(canvas.getByTestId('busbar-phase').nth(3)).toHaveText('–')

  const panel = page.getByRole('region', { name: 'Властивості шини' })
  await pickOption(panel, 'Тип', '3P+N')
  await expect(page.getByTestId('busbar-neutral-warning')).toHaveCount(0)
  await expect(canvas.getByTestId('busbar-phase').nth(3)).toHaveText('N')
  await expect(feed(page, busbarId, 1)).toHaveCount(1)

  // N source on the N feed and a phase source on L1: no short circuit
  await press(cableWire(page, 5))
  await press(feed(page, busbarId, 1))
  await press(cableWire(page, 2))
  await press(feed(page, busbarId, 0))
  await expect(page.getByTestId('wire')).toHaveCount(2)
  await expect(noShort(page)).toBeVisible()

  // back to 3P deletes the wire on N, says so and undo restores it
  const barBox = (await bar.boundingBox())!
  await bar.click({ position: { x: barBox.width - 6, y: barBox.height / 2 } })
  await pickOption(panel, 'Тип', '3P')
  await expect(page.getByTestId('wire')).toHaveCount(1)
  await expect(page.getByText(/Видалено 1 провід/)).toBeVisible()
  await page.getByRole('button', { name: /^Скасувати: Змінити тип шини/ }).click()
  await expect(page.getByTestId('wire')).toHaveCount(2)
  await expect(feed(page, busbarId, 1)).toHaveCount(1)
})

test('3-phase ATS: sources on A L2 and B L2 do not meet; the output wire shorts in A and B, not when off', async ({
  page,
}) => {
  await open(page)
  await page
    .getByTestId('rail')
    .first()
    .click({ position: { x: 20, y: 5 } })
  await addThreePhase(page, 'ats')
  const ats = page.locator('[data-testid="element"][data-element-kind="ats"]')
  await expect(ats).toHaveCount(1)
  const atsId = (await ats.getAttribute('data-id')) as string
  // 8 inputs and 4 outputs
  await expect(page.locator(`[data-ep-kind="pole"][data-ep-a="${atsId}"]`)).toHaveCount(12)

  await press(cableWire(page, 2))
  await press(pole(page, atsId, 4, 'input')) // A L2
  await press(cableWire(page, 3))
  await press(pole(page, atsId, 6, 'input')) // B L2
  await expect(noShort(page)).toBeVisible()

  // an external source on the output L2: state A joins it with source A, B with source B, off with none
  await press(pole(page, atsId, 2, 'output'))
  await press(cableWire(page, 4))
  await expect(page.getByTestId('wire')).toHaveCount(3)
  const state = page.getByTestId('ats-state')
  await expect(state).toHaveAttribute('data-state', 'A')
  await expect(shorts(page, 1)).toBeVisible()
  await page.getByTestId('toggle').click()
  await expect(state).toHaveAttribute('data-state', 'off')
  await expect(noShort(page)).toBeVisible()
  await page.getByTestId('toggle').click()
  await expect(state).toHaveAttribute('data-state', 'B')
  await expect(shorts(page, 1)).toBeVisible()
})

test('3-phase ATS to 1 phase deletes the wires on L2 / L3 with a notice; undo restores them', async ({
  page,
}) => {
  await open(
    page,
    panelContent({
      inputCables: [fourWireCable()],
      rails: [rail(10, [atsElement(23, 2, 3)])],
      wires: [
        wire(30, cableEnd(id(2)), poleEnd(id(23), 0, 'input')),
        wire(31, cableEnd(id(3)), poleEnd(id(23), 4, 'input')),
        wire(32, cableEnd(id(4)), poleEnd(id(23), 2, 'output')),
      ],
    }),
  )
  await expect(page.getByTestId('wire')).toHaveCount(3)
  await page
    .locator('[data-testid="element"][data-element-kind="ats"]')
    .click({ position: { x: 6, y: 6 } })
  const panel = page.getByRole('region', { name: 'Властивості АВР' })
  await pickOption(panel, 'Кількість фаз', '1')
  await expect(page.getByTestId('wire')).toHaveCount(1)
  await expect(page.getByText(/Видалено 2 проводи/)).toBeVisible()
  await expect(page.locator(`[data-ep-kind="pole"][data-ep-a="${id(23)}"]`)).toHaveCount(6)

  await page.getByRole('button', { name: /^Скасувати: Змінити кількість фаз АВР/ }).click()
  await expect(page.getByTestId('wire')).toHaveCount(3)
  await expect(page.locator(`[data-ep-kind="pole"][data-ep-a="${id(23)}"]`)).toHaveCount(12)
})

test('1 phase to 3 phases on an ATS deletes nothing', async ({ page }) => {
  await open(
    page,
    panelContent({
      inputCables: [fourWireCable()],
      rails: [rail(10, [atsElement(23, 2, 1)])],
      wires: [wire(30, cableEnd(id(2)), poleEnd(id(23), 0, 'input'))],
    }),
  )
  await page
    .locator('[data-testid="element"][data-element-kind="ats"]')
    .click({ position: { x: 6, y: 6 } })
  await pickOption(page.getByRole('region', { name: 'Властивості АВР' }), 'Кількість фаз', '3')
  await expect(page.getByTestId('wire')).toHaveCount(1)
  await expect(page.locator(`[data-ep-kind="pole"][data-ep-a="${id(23)}"]`)).toHaveCount(12)
})
