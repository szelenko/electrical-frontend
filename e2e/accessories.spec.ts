/** The seven newer elements: adding them, short-circuit semantics (coil / accessory) and the style cascade. */
import { expect, test, type Page } from '@playwright/test'
import {
  addElement,
  cableEnd,
  element,
  id,
  mockApi,
  panelContent,
  pickOption,
  poleEnd,
  press,
  rail,
  server,
  wire,
  type Server,
} from './support'

async function open(page: Page, s: Server) {
  await mockApi(page, s)
  await page.goto('/panels/p1')
  await expect(page.getByRole('heading', { name: s.name, level: 1 })).toBeVisible()
}

const canvas = (page: Page) => page.getByTestId('panel-canvas')
const noShort = (page: Page) => page.getByText('КЗ не виявлено.')
const halo = (page: Page) => page.locator('path[stroke="#ff00ff"]')
const pole = (page: Page, n: number, index: number, side: 'input' | 'output' | 'coil') =>
  page.locator(
    `[data-ep-kind="pole"][data-ep-a="${id(n)}"][data-ep-b="${index}"][data-ep-side="${side}"]`,
  )
const cable = (page: Page, n: number) =>
  page.locator(`[data-ep-kind="cableWire"][data-ep-a="${id(n)}"]`)

/** A contactor (coil device, 1 module, 2 poles) as the payload carries it. */
const contactor = (n: number, offsetModules: number, over = {}) => ({
  ...element(n, offsetModules, 1, 2, { style: 'contactor' as never }),
  accessoryType: null,
  phases: null,
  ...over,
})
const lamp = (n: number, offsetModules: number, phases: 1 | 3 = 1) => ({
  kind: 'accessory',
  accessoryType: 'lamp',
  phases,
  style: null,
  state: null,
  on: null,
  poles: null,
  id: id(n),
  offsetModules,
  widthModules: 1,
  label: '',
  marking: '',
  sidesSwapped: false,
})
const withElements = (elements: unknown[], wires: unknown[] = []) =>
  panelContent({ rails: [{ ...rail(10), elements }], wires })

const KINDS = [
  ['rcbo', 'device', 'data-element-style', 'rcbo'],
  ['switch', 'device', 'data-element-style', 'switch'],
  ['contactor', 'device', 'data-element-style', 'contactor'],
  ['impulse-relay', 'device', 'data-element-style', 'impulseRelay'],
  ['spd', 'accessory', 'data-accessory-type', 'spd'],
  ['socket', 'accessory', 'data-accessory-type', 'socket'],
  ['lamp', 'accessory', 'data-accessory-type', 'lamp'],
] as const

test.describe('adding the new elements through the "+" dialog', () => {
  for (const [card, , attribute, value] of KINDS) {
    test(`${card} appears on the canvas and is saved with its type`, async ({ page }) => {
      const s = server(panelContent())
      await open(page, s)
      await expect(canvas(page).getByTestId('element')).toHaveCount(0)
      await page
        .getByTestId('rail')
        .first()
        .click({ position: { x: 20, y: 5 } })
      await addElement(page, card)
      await expect(canvas(page).getByTestId('element')).toHaveCount(1)
      await expect(
        canvas(page).locator(`[data-testid="element"][${attribute}="${value}"]`),
      ).toHaveCount(1)
      await page.getByRole('button', { name: 'Зберегти' }).first().click()
      await expect.poll(() => s.puts.length).toBe(1)
      const saved = (s.puts[0]!.content as { rails: { elements: Record<string, unknown>[] }[] })
        .rails[0]!.elements[0]!
      expect(saved[attribute === 'data-element-style' ? 'style' : 'accessoryType']).toBe(value)
    })
  }

  test('error: without a rail the new cards are disabled and nothing is added', async ({
    page,
  }) => {
    await open(page, server(panelContent({ rails: [] })))
    await page.getByTestId('add-element-button').click()
    for (const [card] of KINDS) {
      await expect(page.getByTestId(`add-element-${card}`)).toHaveAttribute('aria-disabled', 'true')
    }
    await expect(canvas(page).getByTestId('element')).toHaveCount(0)
  })
})

test.describe('short circuits with accessories', () => {
  test('a lamp wired L and N to two input cable wires is not a short circuit', async ({ page }) => {
    await open(page, server(withElements([lamp(20, 2)])))
    await press(cable(page, 2))
    await press(pole(page, 20, 0, 'input'))
    await press(cable(page, 3))
    await press(pole(page, 20, 3, 'input'))
    await expect(page.getByTestId('wire')).toHaveCount(2)
    await expect(noShort(page)).toBeVisible()
    await expect(halo(page)).toHaveCount(0)
    await expect(page.getByText('Перевіряються лише короткі замикання.')).toBeVisible()
  })

  test('error: a direct bridge between two input wires is still a short circuit next to a lamp', async ({
    page,
  }) => {
    await open(page, server(withElements([lamp(20, 2)])))
    await press(cable(page, 2))
    await press(cable(page, 3))
    await expect(page.getByRole('heading', { name: 'Короткі замикання: 1' })).toBeVisible()
  })
})

test.describe('contactor power contacts', () => {
  const wired = () =>
    withElements(
      [contactor(20, 2)],
      [
        wire(30, cableEnd(id(2)), poleEnd(id(20), 0, 'input')),
        wire(31, poleEnd(id(20), 0, 'output'), cableEnd(id(3))),
      ],
    )
  const reported = (): Partial<Server> => ({
    shortCircuits: [{ sources: [id(2), id(3)], wireIds: [id(30), id(31)], terminals: [] }],
  })

  test('on between two sources is a short circuit; off removes it and on brings it back', async ({
    page,
  }) => {
    await open(page, server(wired(), reported()))
    await expect(page.getByRole('heading', { name: 'Короткі замикання: 1' })).toBeVisible()
    await expect(halo(page)).toHaveCount(2)
    await page.getByTestId('toggle').click()
    await expect(page.getByLabel('Перемкнути контактор (зараз: вимкнено)')).toHaveCount(1)
    await expect(noShort(page)).toBeVisible()
    await expect(halo(page)).toHaveCount(0)
    await page.getByTestId('toggle').click()
    await expect(page.getByRole('heading', { name: 'Короткі замикання: 1' })).toBeVisible()
    await expect(halo(page)).toHaveCount(2)
  })

  test('a wire from a source to the coil A1 and another to A2 is not a short circuit', async ({
    page,
  }) => {
    await open(page, server(withElements([contactor(20, 2)])))
    await press(cable(page, 2))
    await press(pole(page, 20, 0, 'coil'))
    await press(cable(page, 3))
    await press(pole(page, 20, 1, 'coil'))
    await expect(page.getByTestId('wire')).toHaveCount(2)
    await expect(noShort(page)).toBeVisible()
    await expect(halo(page)).toHaveCount(0)
  })
})

test.describe('changing the style of a coil device', () => {
  const coilWired = () =>
    withElements(
      [contactor(20, 2)],
      [
        wire(30, cableEnd(id(2)), poleEnd(id(20), 0, 'input')),
        wire(31, cableEnd(id(3)), {
          kind: 'pole',
          elementId: id(20),
          poleIndex: 0,
          side: 'coil',
          contactSide: null,
        }),
      ],
    )

  test('contactor -> breaker removes the coil wire with a notice and undo restores it', async ({
    page,
  }) => {
    await open(page, server(coilWired()))
    await expect(page.getByTestId('wire')).toHaveCount(2)
    await page.getByTestId('element').click({ position: { x: 6, y: 6 } })
    const region = page.getByRole('region', { name: 'Властивості апарата' })
    await pickOption(region, 'Стиль', 'Автомат')
    await expect(page.getByText('Видалено 1 провід')).toBeVisible()
    await expect(page.getByTestId('wire')).toHaveCount(1)
    await expect(
      canvas(page).locator('[data-testid="element"][data-element-style="breaker"]'),
    ).toHaveCount(1)
    await expect(pole(page, 20, 0, 'coil')).toHaveCount(0)
    await page.getByRole('button', { name: /^Скасувати: Змінити стиль апарата/ }).click()
    await expect(page.getByTestId('wire')).toHaveCount(2)
    await expect(pole(page, 20, 0, 'coil')).toHaveCount(1)
    await expect(
      canvas(page).locator('[data-testid="element"][data-element-style="contactor"]'),
    ).toHaveCount(1)
  })

  test('contactor -> impulse relay keeps the coil wire', async ({ page }) => {
    await open(page, server(coilWired()))
    await page.getByTestId('element').click({ position: { x: 6, y: 6 } })
    await pickOption(
      page.getByRole('region', { name: 'Властивості апарата' }),
      'Стиль',
      'Імпульсне реле',
    )
    await expect(page.getByTestId('wire')).toHaveCount(2)
    await expect(page.getByText(/^Видалено/)).toHaveCount(0)
  })
})
