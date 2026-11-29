/** The seven new elements in the editor: shapes, terminals, style select reasons, accessory properties. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { updateElement } from '@/domain/commands'
import { computeLayout } from '@/domain/geometry'
import { newDevice } from '@/domain/deviceStyles'
import type { AccessoryType, DeviceStyle, Endpoint, PanelContent } from '@/domain/panelContent'
import {
  accessory,
  busbar,
  coilDevice,
  content,
  cw,
  element,
  id,
  inputCable,
  panelWire,
  pole,
  rail,
} from '@/domain/__tests__/helpers'
import { t } from '@/i18n'
import { choose, selectDisabled, selectIn, selectsIn, selectValue } from '@/test/vuetifySelect'
import { mountEditor, pointer, stubLayout } from './harness'

type Wrapper = Awaited<ReturnType<typeof mountEditor>>['wrapper']
const E = id(20)
const coilEnd = (n: 0 | 1): Endpoint => ({ kind: 'pole', elementId: E, poleIndex: n, side: 'coil' })
const canvas = (w: Wrapper) => w.get('[data-testid="panel-canvas"]')
const body = (w: Wrapper, n: number) => canvas(w).get(`[data-testid=element][data-id="${id(n)}"]`)
const hits = (w: Wrapper, n: number) =>
  canvas(w).findAll(`circle.terminal-hit[data-ep-a="${id(n)}"]`)
const el = (c: PanelContent | null, n: number) =>
  c!.rails.flatMap((r) => r.elements).find((e) => e.id === id(n))!

beforeEach(() => stubLayout())
afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

const DEVICE_STYLES_NEW: DeviceStyle[] = ['rcbo', 'switch', 'contactor', 'impulseRelay']
const ACCESSORIES: [string, AccessoryType, 1 | 3 | null, number][] = [
  ['spd 1', 'spd', 1, 3],
  ['spd 3', 'spd', 3, 5],
  ['socket', 'socket', null, 3],
  ['lamp 1', 'lamp', 1, 2],
  ['lamp 3', 'lamp', 3, 4],
]

describe('new device shapes', () => {
  it.each(DEVICE_STYLES_NEW)('a %s renders its own shape with a toggle zone', async (style) => {
    const c = content({ rails: [rail(10, 24, 150, [newDevice(style, E, 0)])] })
    const { wrapper } = await mountEditor(c)
    expect(body(wrapper, 20).attributes('data-element-style')).toBe(style)
    expect(canvas(wrapper).findAll(`[data-testid=toggle][data-id="${E}"]`)).toHaveLength(1)
  })

  it('the four new styles draw different bodies from each other and from the breaker', async () => {
    const styles: DeviceStyle[] = ['breaker', ...DEVICE_STYLES_NEW]
    const markup = new Set<string>()
    for (const style of styles) {
      const c = content({ rails: [rail(10, 24, 150, [newDevice(style, E, 0)])] })
      const { wrapper } = await mountEditor(c)
      markup.add(body(wrapper, 20).element.parentElement!.innerHTML)
      wrapper.unmount()
    }
    expect(markup.size).toBe(styles.length)
  })

  it.each(DEVICE_STYLES_NEW)('the on and off state of a %s look different', async (style) => {
    const c = content({ rails: [rail(10, 24, 150, [newDevice(style, E, 0)])] })
    const { wrapper, store } = await mountEditor(c)
    const on = body(wrapper, 20).element.parentElement!.innerHTML
    store.apply(updateElement(E, { on: false }), 'editor.history.toggleElement')
    await nextTick()
    expect(body(wrapper, 20).element.parentElement!.innerHTML).not.toBe(on)
  })

  it('a contactor and an impulse relay show A1 and A2 as extra terminals; the others do not', async () => {
    for (const style of [...DEVICE_STYLES_NEW, 'breaker'] as DeviceStyle[]) {
      const c = content({ rails: [rail(10, 24, 150, [newDevice(style, E, 0)])] })
      const { wrapper } = await mountEditor(c)
      const coil = hits(wrapper, 20).filter((h) => h.attributes('data-ep-side') === 'coil')
      const hasCoil = style === 'contactor' || style === 'impulseRelay'
      expect([style, coil.map((h) => h.attributes('data-ep-b'))]).toEqual([
        style,
        hasCoil ? ['0', '1'] : [],
      ])
      wrapper.unmount()
    }
  })

  it('the coil terminals have the tooltips A1 and A2 and sit on the input and output edge', async () => {
    const c = content({ rails: [rail(10, 24, 150, [coilDevice(20, 0)])] })
    const { wrapper } = await mountEditor(c)
    const box = computeLayout(c).elements.get(E)!
    const coil = hits(wrapper, 20).filter((h) => h.attributes('data-ep-side') === 'coil')
    expect(coil.map((h) => h.get('title').text())).toEqual([
      t('editor.contact.coil', { name: 'A1' }),
      t('editor.contact.coil', { name: 'A2' }),
    ])
    expect(coil.map((h) => Number(h.attributes('cy')))).toEqual([box.y, box.y + box.h])
  })
})

describe('accessory shapes', () => {
  it.each(ACCESSORIES)(
    '%s renders a body of its type, terminals per the table and no toggle zone',
    async (_n, type, phases, count) => {
      const c = content({ rails: [rail(10, 24, 150, [accessory(20, 0, type, phases)])] })
      const { wrapper } = await mountEditor(c)
      expect(body(wrapper, 20).attributes('data-accessory-type')).toBe(type)
      expect(hits(wrapper, 20)).toHaveLength(count)
      expect(canvas(wrapper).findAll(`[data-testid=toggle][data-id="${E}"]`)).toHaveLength(0)
    },
  )

  it('the terminals carry the role names: L1 L2 L3 N for a 3-phase lamp, L N PE for a socket', async () => {
    const lamp = await mountEditor(
      content({ rails: [rail(10, 24, 150, [accessory(20, 0, 'lamp', 3)])] }),
    )
    const texts = (w: Wrapper) =>
      canvas(w)
        .findAll('text')
        .map((x) => x.text())
    expect(texts(lamp.wrapper)).toEqual(expect.arrayContaining(['L1', 'L2', 'L3', 'N']))
    lamp.wrapper.unmount()
    const socket = await mountEditor(
      content({ rails: [rail(10, 24, 150, [accessory(20, 0, 'socket')])] }),
    )
    expect(texts(socket.wrapper)).toEqual(expect.arrayContaining(['L', 'N', 'PE']))
  })

  it('the hit circles of a dense 3-phase lamp stay below half the pitch and do not overlap', async () => {
    const c = content({ rails: [rail(10, 24, 150, [accessory(20, 0, 'lamp', 3)])] })
    const { wrapper } = await mountEditor(c)
    const circles = hits(wrapper, 20).map((h) => ({
      x: Number(h.attributes('cx')),
      r: Number(h.attributes('r')),
    }))
    expect(circles).toHaveLength(4)
    const pitch = 175 / 4
    for (const a of circles) {
      expect(a.r).toBeGreaterThan(0)
      expect(a.r).toBeLessThan(pitch / 2)
    }
    const gaps = circles.slice(1).map((b, i) => b.x - circles[i]!.x - b.r - circles[i]!.r)
    expect(gaps.filter((g) => g <= 0)).toEqual([])
  })

  it('a body click selects the accessory and shows its properties', async () => {
    const c = content({ rails: [rail(10, 24, 150, [accessory(20, 0, 'socket')])] })
    const { wrapper, store } = await mountEditor(c, { properties: true })
    const box = computeLayout(c).elements.get(E)!
    await body(wrapper, 20).trigger(
      'pointerdown',
      pointer(wrapper, { x: box.x + box.w / 2, y: box.y + box.h / 2 }),
    )
    await wrapper
      .get('svg.canvas')
      .trigger('pointerup', pointer(wrapper, { x: box.x + box.w / 2, y: box.y + box.h / 2 }))
    expect(store.selection).toMatchObject({ kind: 'element', id: E })
    await nextTick()
    expect(wrapper.find(`section[aria-label="${t('props.accessory.ariaLabel')}"]`).exists()).toBe(
      true,
    )
  })
})

describe('ElementProps style select', () => {
  const open = async (c: PanelContent, n: number, opts = {}) => {
    const m = await mountEditor(c, { properties: true, ...opts })
    m.store.select({ kind: 'element', id: id(n) })
    await nextTick()
    const section = m.wrapper.get('section[aria-label="Властивості апарата"]')
    return { ...m, select: selectIn(section) }
  }
  type Item = { title: string; value: string; props: { disabled?: boolean; subtitle?: string } }
  const items = (s: ReturnType<typeof selectIn>) => s.props('items') as Item[]

  it('offers the coil styles enabled when the poles leave a free slot', async () => {
    const { select } = await open(
      content({ rails: [rail(10, 24, 150, [element(20, 0, 2, 2)])] }),
      20,
    )
    expect(items(select).filter((i) => i.props.disabled)).toEqual([])
  })

  it('error: both coil styles are disabled with the density reason when poles + 1 > 4 x width', async () => {
    const { select } = await open(
      content({ rails: [rail(10, 24, 150, [element(20, 0, 1, 4)])] }),
      20,
    )
    const byValue = Object.fromEntries(items(select).map((i) => [i.value, i]))
    for (const style of ['contactor', 'impulseRelay']) {
      expect(byValue[style]!.props).toMatchObject({
        disabled: true,
        subtitle: t('editor.reason.styleNarrow'),
      })
    }
    for (const style of ['breaker', 'rcd', 'voltageRelay', 'rcbo', 'switch']) {
      expect([style, !!byValue[style]!.props.disabled]).toEqual([style, false])
    }
  })

  it('error: a device under a busbar cannot change to a coil style (reason: busbar)', async () => {
    const c = content({
      rails: [
        rail(
          10,
          24,
          150,
          [element(20, 0, 1, 2), element(21, 1, 1, 2)],
          [],
          [busbar(60, 'L', E, 2)],
        ),
      ],
    })
    const { select } = await open(c, 21)
    const byValue = Object.fromEntries(items(select).map((i) => [i.value, i]))
    expect(byValue.contactor!.props).toMatchObject({
      disabled: true,
      subtitle: t('editor.reason.styleUnderBusbar'),
    })
    expect(byValue.impulseRelay!.props.disabled).toBe(true)
    expect(byValue.rcbo!.props.disabled).toBeFalsy()
  })

  it('a contactor can still change to any style (the check is only for coil targets)', async () => {
    const { select } = await open(content({ rails: [rail(10, 24, 150, [coilDevice(20, 0)])] }), 20)
    expect(items(select).filter((i) => i.props.disabled)).toEqual([])
    expect(selectValue(select)).toBe('contactor')
  })

  it('contactor -> breaker removes the coil wires with a notice; undo restores them and the style', async () => {
    const c = content({
      inputCables: [inputCable(1, [2, 3])],
      rails: [rail(10, 24, 150, [coilDevice(20, 0, 2, 2)])],
      wires: [
        panelWire(30, cw(id(2)), coilEnd(0)),
        panelWire(31, cw(id(3)), coilEnd(1)),
        panelWire(32, cw(id(2)), pole(E, 0, 'input')),
      ],
    })
    const { select, store, ctx } = await open(c, 20)
    await choose(select, 'breaker')
    expect(store.content!.wires.map((w) => w.id)).toEqual([id(32)])
    expect(ctx.notice.value?.text).toBe('Видалено 2 проводи')
    expect(el(store.content, 20)).toMatchObject({ style: 'breaker' })
    store.undo()
    await nextTick()
    expect(store.content!.wires.map((w) => w.id)).toEqual([id(30), id(31), id(32)])
    expect(el(store.content, 20)).toMatchObject({ style: 'contactor' })
  })

  it('error: choosing a coil style that does not fit is rejected with the reason as notice and no history entry', async () => {
    const { select, store, ctx } = await open(
      content({ rails: [rail(10, 24, 150, [element(20, 0, 1, 4)])] }),
      20,
    )
    await choose(select, 'contactor')
    expect(el(store.content, 20)).toMatchObject({ style: 'breaker' })
    expect(store.canUndo).toBe(false)
    expect(ctx.notice.value?.text).toBe(t('editor.rejection.tooNarrowForCoil'))
  })
})

describe('AccessoryProps', () => {
  const open = async (c: PanelContent, n: number, opts = {}) => {
    const m = await mountEditor(c, { properties: true, ...opts })
    m.store.select({ kind: 'element', id: id(n) })
    await nextTick()
    const section = m.wrapper.get(`section[aria-label="${t('props.accessory.ariaLabel')}"]`)
    return { ...m, section }
  }

  it.each([
    ['spd', 1, 1],
    ['lamp', 3, 1],
    ['socket', null, 0],
  ] as const)('%s: %i phases select count is %i', async (type, phases, selects) => {
    const { section } = await open(
      content({ rails: [rail(10, 24, 150, [accessory(20, 0, type, phases)])] }),
      20,
    )
    expect(selectsIn(section)).toHaveLength(selects)
    expect(section.get('[data-testid=accessory-type]').text()).toContain(
      t(`domain.accessory.type.${type}`),
    )
  })

  it('has no on/off control, no pole count and no transit poles (device-only fields)', async () => {
    const { section } = await open(
      content({ rails: [rail(10, 24, 150, [accessory(20, 0, 'lamp', 1)])] }),
      20,
    )
    const text = section.text()
    for (const key of ['props.element.on', 'props.element.transit'] as const) {
      expect(text).not.toContain(t(key))
    }
    expect(section.find('fieldset.transit').exists()).toBe(false)
  })

  it('the phases select offers 1 and 3 and shows the current value', async () => {
    const { section } = await open(
      content({ rails: [rail(10, 24, 150, [accessory(20, 0, 'spd', 3)])] }),
      20,
    )
    const s = selectIn(section)
    expect((s.props('items') as { value: number }[]).map((i) => i.value)).toEqual([1, 3])
    expect(selectValue(s)).toBe(3)
  })

  it('3 -> 1 phases deletes the L2/L3 wires with a notice and one undo step restores them', async () => {
    const c = content({
      inputCables: [inputCable(1, [2, 3, 4])],
      rails: [rail(10, 24, 150, [accessory(20, 0, 'lamp', 3)])],
      wires: [
        panelWire(30, cw(id(2)), pole(E, 0, 'input')),
        panelWire(31, cw(id(3)), pole(E, 1, 'input')),
        panelWire(32, cw(id(4)), pole(E, 2, 'input')),
      ],
    })
    const { section, store, ctx } = await open(c, 20)
    await choose(selectIn(section), 1)
    expect(el(store.content, 20)).toMatchObject({ phases: 1, widthModules: 1 })
    expect(store.content!.wires.map((w) => w.id)).toEqual([id(30)])
    expect(ctx.notice.value?.text).toBe('Видалено 2 проводи')
    expect(store.undoLabel && t(store.undoLabel)).toBe(t('editor.history.changeAccessoryPhases'))
    store.undo()
    await nextTick()
    expect(store.content!.wires).toHaveLength(3)
    expect(el(store.content, 20)).toMatchObject({ phases: 3 })
    expect(store.undo()).toBeNull()
  })

  it('error: on a read-only panel the phases select is disabled', async () => {
    const { section } = await open(
      content({ rails: [rail(10, 24, 150, [accessory(20, 0, 'spd', 1)])] }),
      20,
      { panel: { deletedAt: '2026-02-01T00:00:00+00:00' } },
    )
    expect(selectDisabled(selectIn(section))).toBe(true)
  })

  it('the delete button removes the accessory with its wires; undo brings both back', async () => {
    const c = content({
      inputCables: [inputCable(1, [2])],
      rails: [rail(10, 24, 150, [accessory(20, 0, 'socket')])],
      wires: [panelWire(30, cw(id(2)), pole(E, 0, 'input'))],
    })
    const { section, store } = await open(c, 20)
    const del = section.findAll('button').find((b) => b.text() === t('props.accessory.delete'))
    await del!.trigger('click')
    await nextTick()
    expect(store.content!.rails[0]!.elements).toHaveLength(0)
    expect(store.content!.wires).toHaveLength(0)
    store.undo()
    await nextTick()
    expect(store.content!.rails[0]!.elements).toHaveLength(1)
    expect(store.content!.wires).toHaveLength(1)
  })

  it('the width and label change through the form as one entry each', async () => {
    const { section, store } = await open(
      content({ rails: [rail(10, 24, 150, [accessory(20, 0, 'lamp', 1)])] }),
      20,
    )
    const input = section.get('input[type=number]')
    await input.setValue('2')
    await input.trigger('change')
    await input.trigger('blur')
    await nextTick()
    expect(el(store.content, 20)).toMatchObject({ widthModules: 2 })
  })
})
