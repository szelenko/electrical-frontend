/** Stage 3: ATS and terminal-block properties sections and the new toolbar actions. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import type { PanelContent } from '@/domain/panelContent'
import {
  ats,
  block,
  content,
  cw,
  element,
  id,
  inputCable,
  pole,
  rail,
  rowBlock,
  term,
} from '@/domain/__tests__/helpers'
import { addCard, addDialog, addElement, mountEditor, openAddDialog, stubLayout } from './harness'
import { t } from '@/i18n'
import { choose, selectDisabled, selectIn, selectValue } from '@/test/vuetifySelect'

const base: PanelContent = content({
  inputCables: [inputCable(1, [2, 3], ['brown', 'blue'])],
  terminalRow: [rowBlock(50, 0, 3), rowBlock(51, 4, 2)],
  rails: [
    rail(10, 24, 150, [ats(21, 0, 2), element(20, 4, 2, 2)], [block(40, 10, 1, 3)]),
    rail(11, 24, 100),
  ],
})

type Wrapper = Awaited<ReturnType<typeof mountEditor>>['wrapper']
beforeEach(() => stubLayout())
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

const section = (w: Wrapper, name: string) => w.get(`section[aria-label="${name}"]`)
const field = (w: Wrapper, name: string, label: string) =>
  section(w, name)
    .findAll('.field')
    .find((f) => f.find('label').exists() && f.get('label').text() === label)!
const input = (w: Wrapper, name: string, label: string) => field(w, name, label).get('input')

async function open(c: PanelContent, kind: 'element' | 'block', itemId: string) {
  const m = await mountEditor(c, { properties: true, toolbar: true })
  m.store.select({ kind, id: itemId })
  await nextTick()
  return m
}

describe('ATS properties', () => {
  const S = 'Властивості АВР'

  it('shows the ATS section (and not the device one) with the current values', async () => {
    const { wrapper } = await open(base, 'element', id(21))
    expect(wrapper.find('section[aria-label="Властивості апарата"]').exists()).toBe(false)
    expect((input(wrapper, S, 'Ширина, модулів').element as HTMLInputElement).value).toBe('2')
    expect(selectValue(selectIn(section(wrapper, S)))).toBe('A')
    expect(
      (section(wrapper, S).get('input[type=checkbox]').element as HTMLInputElement).checked,
    ).toBe(false)
    expect(section(wrapper, S).text()).toContain('Входи знизу, виходи зверху')
  })

  it('a device selection shows the device section (no state select)', async () => {
    const { wrapper } = await open(base, 'element', id(20))
    expect(wrapper.find(`section[aria-label="${S}"]`).exists()).toBe(false)
    expect(wrapper.find('section[aria-label="Властивості апарата"]').exists()).toBe(true)
  })

  it.each([
    ['A', 'A'],
    ['B', 'B'],
    ['off', 'off'],
  ])('the state select writes %s as one history entry', async (value, expected) => {
    const start = value === 'A' ? 'B' : 'A'
    const c = {
      ...base,
      rails: base.rails.map((r, i) =>
        i === 0
          ? {
              ...r,
              elements: r.elements.map((e) =>
                e.kind === 'ats' ? { ...e, state: start as 'A' | 'B' } : e,
              ),
            }
          : r,
      ),
    }
    const { wrapper, store } = await open(c, 'element', id(21))
    await choose(selectIn(section(wrapper, S)), value)
    expect(store.content?.rails[0]?.elements[0]).toMatchObject({ state: expected })
    expect(store.undoLabel && t(store.undoLabel)).toBe('Змінити стан АВР')
  })

  it('the swap checkbox turns the sides', async () => {
    const { wrapper, store } = await open(base, 'element', id(21))
    await section(wrapper, S).get('input[type=checkbox]').setValue(true)
    expect(store.content?.rails[0]?.elements[0]).toMatchObject({ sidesSwapped: true })
    expect(store.undoLabel && t(store.undoLabel)).toBe('Поміняти входи і виходи')
  })

  it('label and marking commit on blur', async () => {
    const { wrapper, store } = await open(base, 'element', id(21))
    const label = input(wrapper, S, 'Назва')
    await label.setValue('QA1')
    await label.trigger('blur')
    const marking = input(wrapper, S, 'Маркування')
    await marking.setValue('AVR')
    await marking.trigger('blur')
    expect(store.content?.rails[0]?.elements[0]).toMatchObject({ label: 'QA1', marking: 'AVR' })
  })

  it('a width of 1 is rejected with a message and the width stays', async () => {
    const { wrapper, store, ctx } = await open(base, 'element', id(21))
    const w = input(wrapper, S, 'Ширина, модулів')
    await w.setValue('1')
    await w.trigger('blur')
    await nextTick()
    expect(store.content?.rails[0]?.elements[0]?.widthModules).toBe(2)
    expect(store.canUndo).toBe(false)
    expect(ctx.notice.value?.tone).toBe('error')
  })

  it('a width of 4 into free space is stored', async () => {
    const { wrapper, store } = await open(base, 'element', id(21))
    const w = input(wrapper, S, 'Ширина, модулів')
    await w.setValue('4')
    await w.trigger('blur')
    expect(store.content?.rails[0]?.elements[0]?.widthModules).toBe(4)
  })

  it('a width that runs into the neighbour is rejected', async () => {
    const { wrapper, store, ctx } = await open(base, 'element', id(21))
    const w = input(wrapper, S, 'Ширина, модулів')
    await w.setValue('5')
    await w.trigger('blur')
    await nextTick()
    expect(store.content?.rails[0]?.elements[0]?.widthModules).toBe(2)
    expect(ctx.notice.value?.tone).toBe('error')
  })

  it('a read-only panel disables every control', async () => {
    const m = await mountEditor(base, {
      properties: true,
      panel: { deletedAt: '2026-02-01T00:00:00+00:00' },
    })
    m.store.select({ kind: 'element', id: id(21) })
    await nextTick()
    const s = section(m.wrapper, S)
    expect(selectDisabled(selectIn(s))).toBe(true)
    expect(s.get('input[type=checkbox]').attributes('disabled')).toBeDefined()
    expect(
      s
        .findAll('input:not([type=checkbox]):not([type=hidden])')
        .every((i) => i.attributes('disabled') !== undefined),
    ).toBe(true)
  })
})

describe('terminal block properties', () => {
  it('a row block has its own section and shows the width hint', async () => {
    const { wrapper } = await open(base, 'block', id(50))
    const s = section(wrapper, 'Властивості клемника в ряду')
    expect(s.text()).toContain('Клемник у ряду')
    expect(s.text()).toContain('Ширина: 2 мод.')
    expect(wrapper.find('section[aria-label="Властивості клемного блока"]').exists()).toBe(false)
  })

  it('a rail block has its own section and says it always takes 1 module', async () => {
    const { wrapper } = await open(base, 'block', id(40))
    const s = section(wrapper, 'Властивості клемного блока')
    expect(s.text()).toContain('1 модуль')
  })

  it('the colour select offers grey plus the five wire colours', async () => {
    const { wrapper } = await open(base, 'block', id(50))
    const items = selectIn(section(wrapper, 'Властивості клемника в ряду')).props('items') as {
      title: string
    }[]
    const options = items.map((i) => i.title)
    expect(options).toEqual([
      'сірий (типовий)',
      'чорний',
      'коричневий',
      'червоний',
      'синій',
      'сірий',
      'жовто-зелений',
    ])
  })

  it('choosing a colour and going back to grey', async () => {
    const { wrapper, store } = await open(base, 'block', id(50))
    const select = selectIn(section(wrapper, 'Властивості клемника в ряду'))
    await choose(select, 'red')
    expect(store.content?.terminalRow[0]?.colour).toBe('red')
    expect(store.undoLabel && t(store.undoLabel)).toBe('Змінити колір клемника')
    await choose(select, '')
    expect(store.content?.terminalRow[0]?.colour).toBeNull()
  })

  it('a rail block takes a colour too', async () => {
    const { wrapper, store } = await open(base, 'block', id(40))
    await choose(selectIn(section(wrapper, 'Властивості клемного блока')), 'blue')
    expect(store.content?.rails[0]?.terminalBlocks[0]?.colour).toBe('blue')
  })

  it('the label commits on blur', async () => {
    const { wrapper, store } = await open(base, 'block', id(50))
    const label = input(wrapper, 'Властивості клемника в ряду', 'Назва')
    await label.setValue('PE')
    await label.trigger('blur')
    expect(store.content?.terminalRow[0]?.label).toBe('PE')
  })

  it('growing a row block to 5 contacts makes it 3 modules wide (hint updates)', async () => {
    const { wrapper, store } = await open(base, 'block', id(50))
    const count = input(wrapper, 'Властивості клемника в ряду', 'Кількість клем')
    await count.setValue('5')
    await count.trigger('blur')
    await nextTick()
    expect(store.content?.terminalRow[0]).toMatchObject({ terminalCount: 5, widthModules: 3 })
    expect(wrapper.text()).toContain('Ширина: 3 мод.')
  })

  it('growing into the neighbour is rejected with a message and nothing changes', async () => {
    const { wrapper, store, ctx } = await open(base, 'block', id(50))
    const count = input(wrapper, 'Властивості клемника в ряду', 'Кількість клем')
    await count.setValue('9') // 5 modules: [0,5) hits the block at 4
    await count.trigger('blur')
    await nextTick()
    expect(store.content?.terminalRow[0]).toMatchObject({ terminalCount: 3, widthModules: 2 })
    expect(store.canUndo).toBe(false)
    expect(ctx.notice.value?.tone).toBe('error')
  })

  it('a rail block rejects 13 contacts and accepts 12', async () => {
    const { wrapper, store, ctx } = await open(base, 'block', id(40))
    const count = input(wrapper, 'Властивості клемного блока', 'Кількість клем')
    await count.setValue('13')
    await count.trigger('blur')
    await nextTick()
    expect(store.content?.rails[0]?.terminalBlocks[0]?.terminalCount).toBe(3)
    expect(ctx.notice.value?.tone).toBe('error')
    await count.setValue('12')
    await count.trigger('blur')
    await nextTick()
    expect(store.content?.rails[0]?.terminalBlocks[0]?.terminalCount).toBe(12)
  })

  it('shrinking removes the wires of the cut contacts and tells how many', async () => {
    const wired: PanelContent = {
      ...base,
      wires: [
        {
          id: id(30),
          colour: 'brown',
          crossSection: '2.5',
          start: term(id(50), 2, 'top'),
          end: cw(id(2)),
          bends: [],
        },
        {
          id: id(31),
          colour: 'brown',
          crossSection: '2.5',
          start: term(id(50), 0, 'top'),
          end: pole(id(21), 0, 'input'),
          bends: [],
        },
      ],
    }
    const { wrapper, store, ctx } = await open(wired, 'block', id(50))
    const count = input(wrapper, 'Властивості клемника в ряду', 'Кількість клем')
    await count.setValue('2')
    await count.trigger('blur')
    await nextTick()
    expect(store.content?.wires.map((w) => w.id)).toEqual([id(31)])
    expect(ctx.notice.value?.tone).toBe('info')
  })
})

describe('add-element dialog: ATS and terminal blocks', () => {
  const isDisabled = (kind: string) => addCard(kind)!.getAttribute('aria-disabled') === 'true'

  it('the ATS card adds a 2-module ATS in state A on the first free place and selects it', async () => {
    const { store } = await mountEditor(base, { header: true })
    await addElement('ats')
    const added = store.content!.rails[0]!.elements.find(
      (e) => e.kind === 'ats' && e.id !== id(21),
    )!
    expect(added).toMatchObject({ kind: 'ats', widthModules: 2, state: 'A', on: null, poles: null })
    expect(added.offsetModules).toBe(2)
    expect(store.selection).toEqual({ kind: 'element', id: added.id })
    expect(store.undoLabel && t(store.undoLabel)).toBe('Додати АВР')
  })

  it('the ATS card is disabled without a rail', async () => {
    const { store } = await mountEditor(content(), { header: true })
    await openAddDialog()
    expect(isDisabled('ats')).toBe(true)
    expect(addCard('ats')!.getAttribute('title')).toBe(t('editor.reason.addRailFirst'))
    addCard('ats')!.click()
    await nextTick()
    expect(store.content!.rails).toHaveLength(0)
  })

  it.each([
    ['top', 'terminalRow', 'верхній', 2],
    ['bottom', 'bottomTerminalRow', 'нижній', 0],
  ] as const)(
    'the %s row card adds a 1-module, 2-contact grey block at the first free offset of that row',
    async (row, key, word, offset) => {
      const { store } = await mountEditor(base, { header: true })
      const other = row === 'top' ? 'bottomTerminalRow' : 'terminalRow'
      const otherBefore = store.content![other]
      await addElement(`row-block-${row}`)
      expect(store.content![key]).toHaveLength(row === 'top' ? 3 : 1)
      expect(store.content![other]).toBe(otherBefore)
      const added = store.content![key].find((b) => b.id !== id(50) && b.id !== id(51))!
      expect(added).toMatchObject({
        offsetModules: offset,
        widthModules: 1,
        terminalCount: 2,
        colour: null,
        label: '',
      })
      expect(store.selection).toEqual({ kind: 'block', id: added.id })
      expect(store.undoLabel && t(store.undoLabel)).toBe(`Додати клемник у ${word} ряд`)
    },
  )

  it.each(['top', 'bottom'] as const)(
    'the %s row card works without any rail (both rows are always there)',
    async (row) => {
      const { store } = await mountEditor(content(), { header: true })
      await addElement(`row-block-${row}`)
      expect(store.content?.[row === 'top' ? 'terminalRow' : 'bottomTerminalRow']).toHaveLength(1)
    },
  )

  it('shows exactly two row buttons, one per row', async () => {
    await mountEditor(base, { header: true })
    await openAddDialog()
    expect(addCard('row-block-top')!.textContent).toContain('Клемник у верхньому ряді')
    expect(addCard('row-block-bottom')!.textContent).toContain('Клемник у нижньому ряді')
    expect(addDialog()!.querySelectorAll('[data-testid^=add-element-row-block-]')).toHaveLength(2)
  })

  it.each([
    ['top', 'terminalRow', 'верхньому'],
    ['bottom', 'bottomTerminalRow', 'нижньому'],
  ] as const)(
    'a full %s row disables only its own card with the reason and adds nothing',
    async (row, key, word) => {
      const full = content({ [key]: [rowBlock(50, 0, 48)] }) // 24 modules = the default rail width
      const { store } = await mountEditor(full, { header: true })
      await openAddDialog()
      const b = addCard(`row-block-${row}`)!
      expect(isDisabled(`row-block-${row}`)).toBe(true)
      expect(b.getAttribute('title')).toBe(`У ${word} ряду немає вільного місця`)
      const otherRow = row === 'top' ? 'bottom' : 'top'
      expect(isDisabled(`row-block-${otherRow}`)).toBe(false)
      b.click()
      await nextTick()
      expect(store.content?.[key]).toHaveLength(1)
      expect(addDialog()).not.toBeNull() // a refused card keeps the dialog open
    },
  )

  it.each([
    ['top', 'terminalRow', 'верхньому'],
    ['bottom', 'bottomTerminalRow', 'нижньому'],
  ] as const)(
    '60 blocks in the %s row disable its card with the limit text',
    async (row, key, word) => {
      const sixty = content({
        railWidthModules: 60,
        [key]: Array.from({ length: 60 }, (_, i) => rowBlock(100 + i, i, 1)),
      })
      await mountEditor(sixty, { header: true })
      await openAddDialog()
      expect(isDisabled(`row-block-${row}`)).toBe(true)
      expect(addCard(`row-block-${row}`)!.getAttribute('title')).toBe(
        `Досягнуто ліміт: 60 клемників у ${word} ряду`,
      )
    },
  )

  it('the add-element button is disabled on a read-only panel, so no row card can be reached', async () => {
    await mountEditor(base, {
      header: true,
      panel: { deletedAt: '2026-02-01T00:00:00+00:00' },
    })
    expect(
      document.body.querySelector('[data-testid="add-element-button"]')!.hasAttribute('disabled'),
    ).toBe(true)
  })

  it('the terminal-block card adds a 1-module rail block with 2 contacts, undo removes it', async () => {
    const { store } = await mountEditor(base, { header: true })
    await addElement('block')
    const blocks = store.content!.rails[0]!.terminalBlocks
    expect(blocks).toHaveLength(2)
    expect(blocks.find((b) => b.id !== id(40))).toMatchObject({ widthModules: 1, terminalCount: 2 })
    store.undo()
    expect(store.content?.rails[0]?.terminalBlocks).toHaveLength(1)
  })
})
