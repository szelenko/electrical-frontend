/** The "add element" dialog: cards per element kind, enabled/disabled behaviour, closing. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { block, content, element, id, rail } from '@/domain/__tests__/helpers'
import { t } from '@/i18n'
import { addCard, addDialog, addElement, mountEditor, openAddDialog, stubLayout } from './harness'

const GROUPS = {
  protection: ['breaker', 'rcd', 'rcbo', 'voltage-relay', 'spd'],
  switching: ['switch', 'contactor', 'impulse-relay', 'ats'],
  loads: ['socket', 'lamp'],
  terminals: ['block', 'busbar-l', 'busbar-ln', 'row-block-top', 'row-block-bottom'],
} as const

const KINDS = [
  'breaker',
  'rcd',
  'rcbo',
  'voltage-relay',
  'spd',
  'switch',
  'contactor',
  'impulse-relay',
  'ats',
  'socket',
  'lamp',
  'block',
  'busbar-l',
  'busbar-ln',
  'row-block-top',
  'row-block-bottom',
] as const

const withRail = () => content({ rails: [rail(10, 24, 150)] })
const isDisabled = (kind: string) => addCard(kind)!.getAttribute('aria-disabled') === 'true'
const widthOf = (kind: string) =>
  addCard(kind)!.querySelector('.width')?.textContent?.trim() ?? null

beforeEach(() => stubLayout())
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('AddElementDialog content', () => {
  it('is closed until the "+" button is pressed', async () => {
    await mountEditor(withRail(), { header: true })
    expect(addDialog()).toBeNull()
    await openAddDialog()
    expect(addDialog()).not.toBeNull()
    expect(document.body.textContent).toContain(t('editor.addDialog.title'))
  })

  it('shows the sixteen element cards and no cable or rail card', async () => {
    await mountEditor(withRail(), { header: true })
    await openAddDialog()
    const ids = [...addDialog()!.querySelectorAll('button[data-testid^="add-element-"]')]
      .map((e) => e.getAttribute('data-testid'))
      .filter((v) => v !== 'add-element-dialog')
    expect(ids).toEqual(KINDS.map((k) => `add-element-${k}`))
    for (const absent of ['cable', 'input-cable', 'output-cable', 'rail']) {
      expect(addCard(absent)).toBeNull()
    }
  })

  it('names every card and shows the width of the fixed-width ones', async () => {
    await mountEditor(withRail(), { header: true })
    await openAddDialog()
    expect(addCard('breaker')!.textContent).toContain(t('editor.addDialog.names.breaker'))
    expect(widthOf('breaker')).toBe(t('editor.addDialog.width', { n: 1 }))
    expect(widthOf('rcd')).toBe(t('editor.addDialog.width', { n: 2 }))
    expect(widthOf('ats')).toBe(t('editor.addDialog.width', { n: 2 }))
    expect(widthOf('busbar-l')).toBeNull()
    expect(widthOf('busbar-ln')).toBeNull()
  })

  it('draws an aria-hidden thumbnail in every card', async () => {
    await mountEditor(withRail(), { header: true })
    await openAddDialog()
    for (const k of KINDS) {
      expect(addCard(k)!.querySelector('svg')!.closest('[aria-hidden="true"]')).not.toBeNull()
    }
  })
})

describe('AddElementDialog groups and new cards', () => {
  it('has four groups with the expected titles, in order', async () => {
    await mountEditor(withRail(), { header: true })
    await openAddDialog()
    const titles = [...addDialog()!.querySelectorAll('.group-title')].map((h) =>
      h.textContent?.trim(),
    )
    expect(titles).toEqual(['Захист', 'Комутація', 'Навантаження', 'Клеми і шини'])
    expect(titles).toEqual(
      (['protection', 'switching', 'loads', 'terminals'] as const).map((g) =>
        t(`editor.addDialog.groups.${g}`),
      ),
    )
  })

  it.each(Object.entries(GROUPS))('the %s group holds exactly its cards', async (_group, kinds) => {
    await mountEditor(withRail(), { header: true })
    await openAddDialog()
    const index = Object.keys(GROUPS).indexOf(_group)
    const section = addDialog()!.querySelectorAll('section.group')[index]!
    const ids = [...section.querySelectorAll('button[data-testid^="add-element-"]')].map((b) =>
      b.getAttribute('data-testid'),
    )
    expect(ids).toEqual(kinds.map((k) => `add-element-${k}`))
  })

  it.each([
    ['rcbo', 'АВДТ', 2],
    ['switch', 'Рубильник', 2],
    ['contactor', 'Контактор', 1],
    ['impulse-relay', 'Імпульсне реле', 1],
    ['spd', 'ПЗІП', 2],
    ['socket', 'Розетка', 3],
    ['lamp', 'Сигнальна лампа', 1],
  ])('the %s card is named "%s" and shows %i modules', async (kind, name, width) => {
    await mountEditor(withRail(), { header: true })
    await openAddDialog()
    expect(addCard(kind)!.textContent).toContain(name)
    expect(widthOf(kind)).toBe(t('editor.addDialog.width', { n: width }))
    expect(isDisabled(kind)).toBe(false)
  })

  it.each([
    ['rcbo', 'device', 'style', 'rcbo', 'Додати АВДТ'],
    ['switch', 'device', 'style', 'switch', 'Додати рубильник'],
    ['contactor', 'device', 'style', 'contactor', 'Додати контактор'],
    ['impulse-relay', 'device', 'style', 'impulseRelay', 'Додати імпульсне реле'],
    ['spd', 'accessory', 'accessoryType', 'spd', 'Додати ПЗІП'],
    ['socket', 'accessory', 'accessoryType', 'socket', 'Додати розетку'],
    ['lamp', 'accessory', 'accessoryType', 'lamp', 'Додати сигнальну лампу'],
  ])(
    'the %s card adds one %s (%s %s) as one undo step "%s" and selects it',
    async (kind, elementKind, field, value, label) => {
      const { store } = await mountEditor(withRail(), { header: true })
      await addElement(kind)
      const added = store.content!.rails[0]!.elements
      expect(added).toHaveLength(1)
      expect(added[0]).toMatchObject({ kind: elementKind, [field]: value })
      expect(store.undoLabel && t(store.undoLabel)).toBe(label)
      expect(store.selection).toMatchObject({ kind: 'element', id: added[0]!.id })
      store.undo()
      expect(store.content!.rails[0]!.elements).toHaveLength(0)
    },
  )

  it('error: without a rail the new cards are disabled with the reason and add nothing', async () => {
    const { store } = await mountEditor(content(), { header: true })
    await openAddDialog()
    for (const k of ['rcbo', 'switch', 'contactor', 'impulse-relay', 'spd', 'socket', 'lamp']) {
      expect([k, isDisabled(k)]).toEqual([k, true])
      expect(addCard(k)!.getAttribute('title')).toBe(t('editor.reason.addRailFirst'))
      addCard(k)!.click()
    }
    await flushPromises()
    expect(store.canUndo).toBe(false)
    expect(document.body.querySelector('.v-overlay--active')).not.toBeNull()
  })

  it('error: a full rail disables the new cards with "no room"', async () => {
    const full = content({
      rails: [rail(10, 2, 150, [element(20, 0, 2, 2)])],
      railWidthModules: 2,
    })
    await mountEditor(full, { header: true })
    await openAddDialog()
    for (const k of ['rcbo', 'switch', 'contactor', 'impulse-relay', 'spd', 'socket', 'lamp']) {
      expect([k, isDisabled(k)]).toEqual([k, true])
      expect(addCard(k)!.getAttribute('title')).toBe(t('editor.reason.noRoom'))
    }
  })

  it('a wide card is disabled while a narrow one still fits (2 modules free: socket 3 no, lamp 1 yes)', async () => {
    const c = content({ rails: [rail(10, 5, 150, [element(20, 0, 3, 2)])], railWidthModules: 5 })
    await mountEditor(c, { header: true })
    await openAddDialog()
    expect(isDisabled('socket')).toBe(true)
    expect(isDisabled('lamp')).toBe(false)
    expect(isDisabled('rcbo')).toBe(false)
  })
})

describe('AddElementDialog actions', () => {
  it('an enabled card runs the action once and closes the dialog', async () => {
    const { store } = await mountEditor(withRail(), { header: true })
    await openAddDialog()
    addCard('breaker')!.click()
    await flushPromises()
    expect(store.content!.rails[0]!.elements).toHaveLength(1)
    expect(store.undoLabel && t(store.undoLabel)).toBe('Додати автомат')
    expect(document.body.querySelector('.v-overlay--active')).toBeNull()
  })

  it('a disabled card shows its reason as the title, ignores the click and keeps the dialog', async () => {
    const { store } = await mountEditor(content(), { header: true })
    await openAddDialog()
    expect(isDisabled('rcd')).toBe(true)
    expect(addCard('rcd')!.getAttribute('title')).toBe(t('editor.reason.addRailFirst'))
    addCard('rcd')!.click()
    await flushPromises()
    expect(store.content!.rails).toHaveLength(0)
    expect(store.canUndo).toBe(false)
    expect(document.body.querySelector('.v-overlay--active')).not.toBeNull()
  })

  it('an enabled card has no disabled marker and the title of its action', async () => {
    await mountEditor(withRail(), { header: true })
    await openAddDialog()
    expect(isDisabled('breaker')).toBe(false)
    expect(addCard('breaker')!.getAttribute('title')).toBe(t('editor.toolbar.addBreakerTitle'))
  })

  it('a full rail disables the device cards but not the terminal rows', async () => {
    const full = content({
      rails: [rail(10, 2, 150, [element(20, 0, 2, 2)])],
      railWidthModules: 2,
    })
    await mountEditor(full, { header: true })
    await openAddDialog()
    for (const k of ['breaker', 'rcd', 'voltage-relay', 'ats', 'block']) {
      expect(isDisabled(k)).toBe(true)
      expect(addCard(k)!.getAttribute('title')).toBe(t('editor.reason.noRoom'))
    }
    expect(isDisabled('row-block-top')).toBe(false)
  })

  it('a rail block on the rail does not hide the free modules from the cards', async () => {
    const c = content({ rails: [rail(10, 24, 150, [], [block(40, 0, 1, 2)])] })
    await mountEditor(c, { header: true })
    await openAddDialog()
    expect(isDisabled('rcd')).toBe(false)
  })

  it('a busbar card is disabled without a selected device and enabled once one is selected', async () => {
    const c = content({ rails: [rail(10, 24, 150, [element(20, 0, 1, 2), element(21, 1, 1, 2)])] })
    const { store } = await mountEditor(c, { header: true })
    await openAddDialog()
    expect(isDisabled('busbar-l')).toBe(true)
    expect(addCard('busbar-l')!.getAttribute('title')).toBe(t('editor.reason.busbarSelect'))
    store.select({ kind: 'element', id: id(20) })
    await flushPromises()
    expect(isDisabled('busbar-l')).toBe(false)
    expect(isDisabled('busbar-ln')).toBe(false)
  })
})

describe('AddElementDialog closing', () => {
  it('the close button closes it and adds nothing', async () => {
    const { store } = await mountEditor(withRail(), { header: true })
    await openAddDialog()
    document.body
      .querySelector<HTMLElement>(`[aria-label="${t('editor.addDialog.close')}"]`)!
      .click()
    await flushPromises()
    expect(document.body.querySelector('.v-overlay--active')).toBeNull()
    expect(store.canUndo).toBe(false)
  })

  it('Escape closes it and adds nothing', async () => {
    const { store } = await mountEditor(withRail(), { header: true })
    await openAddDialog()
    addCard('breaker')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    )
    await flushPromises()
    expect(document.body.querySelector('.v-overlay--active')).toBeNull()
    expect(store.canUndo).toBe(false)
  })

  it('can be opened again after it was closed', async () => {
    await mountEditor(withRail(), { header: true })
    await openAddDialog()
    addCard('breaker')!.click()
    await flushPromises()
    await openAddDialog()
    expect(document.body.querySelector('.v-overlay--active')).not.toBeNull()
    expect(addDialog()).not.toBeNull()
  })
})

describe('AddElementDialog accessibility and isolation', () => {
  it('shows the reason of a disabled card as visible text linked with aria-describedby', async () => {
    await mountEditor(content(), { header: true })
    await openAddDialog()
    const card = addCard('rcd')!
    const describedBy = card.getAttribute('aria-describedby')!
    expect(describedBy).toBeTruthy()
    const caption = document.getElementById(describedBy)!
    expect(card.contains(caption)).toBe(true)
    expect(caption.textContent?.trim()).toBe(t('editor.reason.addRailFirst'))
  })

  it('an enabled card has no reason caption and no aria-describedby', async () => {
    await mountEditor(withRail(), { header: true })
    await openAddDialog()
    expect(addCard('breaker')!.hasAttribute('aria-describedby')).toBe(false)
    expect(addCard('breaker')!.querySelector('.reason')).toBeNull()
  })

  it('every card has one thumbnail root; the shape test ids inside it never reach canvas counts', async () => {
    const { wrapper } = await mountEditor(withRail(), { header: true })
    await openAddDialog()
    for (const k of KINDS) {
      expect(addCard(k)!.querySelectorAll('[data-testid="add-element-thumb"]')).toHaveLength(1)
    }
    // the canvas is the scope for element counts: the dialog thumbnails do not add to it
    const canvas = wrapper.get('[data-testid="panel-canvas"]')
    expect(canvas.element.contains(addDialog())).toBe(false)
    expect(canvas.findAll('[data-testid="element"]')).toHaveLength(0)
  })

  it('Delete inside the open dialog does not delete the selected rail', async () => {
    const { store } = await mountEditor(withRail(), { header: true })
    store.select({ kind: 'rail', id: id(10) })
    await flushPromises()
    await openAddDialog()
    addCard('breaker')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }),
    )
    await flushPromises()
    expect(store.content!.rails).toHaveLength(1)
    expect(addDialog()).not.toBeNull()
  })

  it('Ctrl+Z inside the open dialog does not undo the last edit', async () => {
    const { store } = await mountEditor(withRail(), { header: true })
    await addElement('breaker')
    expect(store.canUndo).toBe(true)
    await openAddDialog()
    addCard('rcd')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }),
    )
    await flushPromises()
    expect(store.content!.rails[0]!.elements).toHaveLength(1)
  })

  it('the same Delete on the page (dialog closed) does delete the selected rail', async () => {
    const { store } = await mountEditor(withRail(), { header: true })
    store.select({ kind: 'rail', id: id(10) })
    await flushPromises()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))
    await flushPromises()
    expect(store.content!.rails).toHaveLength(0)
  })
})
