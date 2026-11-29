/** Commands with coil devices and accessories: add, style/phases cascades, rejections, copy, delete, toggle. */
import { describe, expect, it } from 'vitest'
import { addElement, copyItem, removeElement, toggleElement, updateElement } from '../commands'
import { newAccessory, newDevice } from '../deviceStyles'
import type { AccessoryPhases, Endpoint, PanelContent } from '../panelContent'
import { validateContent } from '../validateContent'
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
  rejection,
  run,
} from './helpers'

const E = id(20)
const coil = (n: 0 | 1): Endpoint => ({ kind: 'pole', elementId: E, poleIndex: n, side: 'coil' })
const el = (c: PanelContent, n = 20) => c.rails[0]!.elements.find((e) => e.id === id(n))!
const wireIds = (c: PanelContent) => c.wires.map((w) => w.id)

/** A contactor with wires on A1, A2 and pole 0 input. */
const withCoilWires = (over = {}) =>
  content({
    inputCables: [inputCable(1, [2, 3])],
    rails: [rail(10, 24, 150, [coilDevice(20, 0, 2, 2, over)])],
    wires: [
      panelWire(30, cw(id(2)), coil(0)),
      panelWire(31, cw(id(3)), coil(1)),
      panelWire(32, cw(id(2)), pole(E, 0, 'input')),
    ],
  })

describe('addElement', () => {
  it.each(['rcbo', 'switch', 'contactor', 'impulseRelay'] as const)(
    'adds a new %s with its defaults, on',
    (style) => {
      const c = content({ rails: [rail(10, 24, 150)] })
      const out = run(c, addElement(id(10), newDevice(style, E, 0))).content
      expect(el(out)).toMatchObject({ kind: 'device', style, on: true })
      expect(validateContent(out)).toEqual([])
    },
  )

  it.each([
    ['spd', 1, 2],
    ['socket', null, 3],
    ['lamp', 1, 1],
  ] as const)('adds a new %s accessory with phases %s and width %i', (type, phases, width) => {
    const c = content({ rails: [rail(10, 24, 150)] })
    const out = run(c, addElement(id(10), newAccessory(type, E, 0))).content
    expect(el(out)).toMatchObject({
      kind: 'accessory',
      accessoryType: type,
      phases,
      widthModules: width,
    })
    expect(validateContent(out)).toEqual([])
  })

  it('rejects a coil device with 4 poles on 1 module', () => {
    const c = content({ rails: [rail(10, 24, 150)] })
    expect(rejection(addElement(id(10), coilDevice(20, 0, 1, 4))(c))).toBe('tooNarrowForCoil')
    expect(rejection(addElement(id(10), coilDevice(20, 0, 1, 3))(c))).toBeNull()
  })

  it('rejects an accessory with an unknown type or inconsistent phases', () => {
    const c = content({ rails: [rail(10, 24, 150)] })
    const bad = (over: object) => ({ ...accessory(20, 0, 'lamp'), ...over }) as never
    expect(rejection(addElement(id(10), bad({ accessoryType: 'fuse' }))(c))).toBe('invalid')
    expect(rejection(addElement(id(10), bad({ phases: null }))(c))).toBe('invalid')
    expect(rejection(addElement(id(10), bad({ phases: 2 }))(c))).toBe('invalid')
    expect(rejection(addElement(id(10), { ...accessory(20, 0, 'socket'), phases: 1 })(c))).toBe(
      'invalid',
    )
  })

  it('rejects an unknown device style', () => {
    const c = content({ rails: [rail(10, 24, 150)] })
    const e = { ...element(20, 0, 1, 1), style: 'fuse' } as never
    expect(rejection(addElement(id(10), e)(c))).toBe('invalid')
  })
})

describe('style change cascades', () => {
  it('contactor -> breaker drops the A1 and A2 wires and keeps the pole wire', () => {
    const c = withCoilWires()
    const out = run(c, updateElement(E, { style: 'breaker' }))
    expect(out.removedWires).toBe(2)
    expect(wireIds(out.content)).toEqual([id(32)])
    expect(el(out.content)).toMatchObject({ style: 'breaker', widthModules: 2 })
    expect(validateContent(out.content)).toEqual([])
    expect(wireIds(c)).toHaveLength(3) // the input content is untouched
  })

  it.each(['rcbo', 'switch', 'rcd', 'voltageRelay'] as const)(
    'contactor -> %s drops the coil wires',
    (style) => {
      const out = run(withCoilWires(), updateElement(E, { style }))
      expect(out.removedWires).toBe(2)
    },
  )

  it('contactor <-> impulse relay keeps the coil wires', () => {
    const out = run(withCoilWires(), updateElement(E, { style: 'impulseRelay' }))
    expect(out.removedWires).toBe(0)
    expect(wireIds(out.content)).toEqual([id(30), id(31), id(32)])
    const back = run(out.content, updateElement(E, { style: 'contactor' }))
    expect(back.removedWires).toBe(0)
  })

  it('breaker -> contactor deletes nothing', () => {
    const c = content({
      inputCables: [inputCable(1, [2])],
      rails: [rail(10, 24, 150, [element(20, 0, 2, 2)])],
      wires: [panelWire(30, cw(id(2)), pole(E, 1, 'output'))],
    })
    const out = run(c, updateElement(E, { style: 'contactor' }))
    expect(out.removedWires).toBe(0)
    expect(wireIds(out.content)).toEqual([id(30)])
  })

  it('error: breaker with 4 poles on 1 module cannot become a contactor (tooNarrowForCoil)', () => {
    const c = content({ rails: [rail(10, 24, 150, [element(20, 0, 1, 4)])] })
    expect(rejection(updateElement(E, { style: 'contactor' })(c))).toBe('tooNarrowForCoil')
    expect(rejection(updateElement(E, { style: 'impulseRelay' })(c))).toBe('tooNarrowForCoil')
  })

  it('3 poles on 1 module may become a contactor (3 + 1 = 4 slots)', () => {
    const c = content({ rails: [rail(10, 24, 150, [element(20, 0, 1, 3)])] })
    expect(rejection(updateElement(E, { style: 'contactor' })(c))).toBeNull()
  })

  it('error: a device covered by a busbar cannot become a contactor (coilUnderBusbar)', () => {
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
    expect(rejection(updateElement(E, { style: 'contactor' })(c))).toBe('coilUnderBusbar')
    expect(rejection(updateElement(id(21), { style: 'impulseRelay' })(c))).toBe('coilUnderBusbar')
    expect(rejection(updateElement(id(21), { style: 'rcbo' })(c))).toBeNull()
  })

  it('error: a pole-count increase that breaks the coil density is rejected', () => {
    const c = content({ rails: [rail(10, 24, 150, [coilDevice(20, 0, 1, 3)])] })
    expect(rejection(updateElement(E, { poleCount: 4 })(c))).toBe('tooNarrowForCoil')
  })

  it('error: narrowing a coil device below its density is rejected', () => {
    const c = content({ rails: [rail(10, 24, 150, [coilDevice(20, 0, 2, 5)])] })
    expect(rejection(updateElement(E, { widthModules: 1 })(c))).toBe('tooNarrowForCoil')
  })

  it('reducing the poles of a contactor drops the wires of the removed poles but keeps the coil wires', () => {
    const out = run(withCoilWires(), updateElement(E, { poleCount: 1 }))
    expect(out.removedWires).toBe(0) // pole 0 is kept, the wires are on A1, A2 and pole 0
    const c = content({
      inputCables: [inputCable(1, [2, 3])],
      rails: [rail(10, 24, 150, [coilDevice(20, 0, 2, 2)])],
      wires: [panelWire(30, cw(id(2)), coil(0)), panelWire(31, cw(id(3)), pole(E, 1, 'input'))],
    })
    const reduced = run(c, updateElement(E, { poleCount: 1 }))
    expect(reduced.removedWires).toBe(1)
    expect(wireIds(reduced.content)).toEqual([id(30)])
  })
})

describe('accessory phases', () => {
  const lamp3 = (phases: AccessoryPhases = 3) =>
    content({
      inputCables: [inputCable(1, [2, 3, 4, 5])],
      rails: [rail(10, 24, 150, [accessory(20, 0, 'lamp', phases)])],
      wires: [
        panelWire(30, cw(id(2)), pole(E, 0, 'input')),
        panelWire(31, cw(id(3)), pole(E, 1, 'input')),
        panelWire(32, cw(id(4)), pole(E, 2, 'input')),
        panelWire(33, cw(id(5)), pole(E, 3, 'input')),
      ],
    })

  it('3 -> 1 drops the L2 and L3 wires, keeps L and N, keeps the width', () => {
    const out = run(lamp3(), updateElement(E, { phases: 1 }))
    expect(out.removedWires).toBe(2)
    expect(wireIds(out.content)).toEqual([id(30), id(33)])
    expect(el(out.content)).toMatchObject({ phases: 1, widthModules: 1 })
    expect(validateContent(out.content)).toEqual([])
  })

  it('1 -> 3 deletes nothing', () => {
    const c = content({
      inputCables: [inputCable(1, [2])],
      rails: [rail(10, 24, 150, [accessory(20, 0, 'lamp', 1)])],
      wires: [panelWire(30, cw(id(2)), pole(E, 3, 'input'))],
    })
    const out = run(c, updateElement(E, { phases: 3 }))
    expect(out.removedWires).toBe(0)
    expect(el(out.content)).toMatchObject({ phases: 3 })
  })

  it('a 3-phase SPD on 2 modules stays 2 modules; 3 -> 1 keeps the PE wire on the output', () => {
    const c = content({
      inputCables: [inputCable(1, [2, 3])],
      rails: [rail(10, 24, 150, [accessory(20, 0, 'spd', 3, 2)])],
      wires: [
        panelWire(30, cw(id(2)), pole(E, 4, 'output')),
        panelWire(31, cw(id(3)), pole(E, 2, 'input')),
      ],
    })
    const out = run(c, updateElement(E, { phases: 1 }))
    expect(out.removedWires).toBe(1)
    expect(wireIds(out.content)).toEqual([id(30)])
    expect(el(out.content).widthModules).toBe(2)
  })

  it('error: a socket has no phases; 2 is not a valid phase count', () => {
    const socket = content({ rails: [rail(10, 24, 150, [accessory(20, 0, 'socket')])] })
    expect(rejection(updateElement(E, { phases: 1 })(socket))).toBe('invalid')
    expect(rejection(updateElement(E, { phases: 2 as never })(lamp3()))).toBe('invalid')
  })

  it('error: device-only fields on an accessory are rejected', () => {
    const c = lamp3()
    for (const patch of [
      { on: false },
      { style: 'breaker' as const },
      { poleCount: 2 },
      { state: 'A' as const },
    ]) {
      expect(rejection(updateElement(E, patch)(c))).toBe('invalid')
    }
  })

  it('error: accessory-only phases on a device or an ATS are rejected', () => {
    const c = content({ rails: [rail(10, 24, 150, [element(20, 0, 1, 1)])] })
    expect(rejection(updateElement(E, { phases: 1 })(c))).toBe('invalid')
  })

  it('label, marking, width and sidesSwapped change; sidesSwapped keeps the wires', () => {
    const c = lamp3()
    const out = run(
      c,
      updateElement(E, { label: 'HL1', marking: 'H1', widthModules: 2, sidesSwapped: true }),
    )
    expect(el(out.content)).toMatchObject({
      label: 'HL1',
      marking: 'H1',
      widthModules: 2,
      sidesSwapped: true,
    })
    expect(out.removedWires).toBe(0)
  })

  it('error: a width that overlaps the neighbour is rejected', () => {
    const c = content({
      rails: [rail(10, 24, 150, [accessory(20, 0, 'lamp', 1), element(21, 1, 1, 1)])],
    })
    expect(rejection(updateElement(E, { widthModules: 2 })(c))).toBe('overlap')
  })
})

describe('copy, delete, toggle of an accessory', () => {
  const world = () =>
    content({
      inputCables: [inputCable(1, [2])],
      rails: [rail(10, 24, 150, [accessory(20, 0, 'spd', 3, 4, { label: 'SPD', marking: 'F1' })])],
      wires: [panelWire(30, cw(id(2)), pole(E, 0, 'input'))],
    })

  it('copy keeps type, phases and settings, takes a new id and carries no wires', () => {
    const out = run(world(), copyItem(E, id(70), { railId: id(10) }, 6))
    const copy = el(out.content, 70)
    expect(copy).toMatchObject({
      kind: 'accessory',
      accessoryType: 'spd',
      phases: 3,
      widthModules: 4,
      label: 'SPD',
      marking: 'F1',
      offsetModules: 6,
    })
    expect(out.content.wires).toHaveLength(1)
  })

  it('error: a copy onto an occupied place does nothing', () => {
    expect(rejection(copyItem(E, id(70), { railId: id(10) }, 2)(world()))).toBe('overlap')
  })

  it('copy of a contactor keeps the style and no coil wires', () => {
    const c = withCoilWires()
    const out = run(c, copyItem(E, id(70), { railId: id(10) }, 4))
    expect(el(out.content, 70)).toMatchObject({ style: 'contactor', on: true })
    expect(out.content.wires).toHaveLength(3)
  })

  it('delete removes the accessory with all its wires and leaves the input content intact', () => {
    const c = world()
    const out = run(c, removeElement(E))
    expect(out.removedWires).toBe(1)
    expect(out.content.rails[0]!.elements).toEqual([])
    expect(out.content.wires).toEqual([])
    expect(c.wires).toHaveLength(1)
  })

  it('deleting a contactor removes its coil wires too', () => {
    const out = run(withCoilWires(), removeElement(E))
    expect(out.removedWires).toBe(3)
  })

  it('error: toggling an accessory is rejected', () => {
    expect(rejection(toggleElement(E)(world()))).toBe('invalid')
  })

  it('toggling a contactor switches it like any device', () => {
    const out = run(withCoilWires(), toggleElement(E)).content
    expect(el(out)).toMatchObject({ on: false })
  })
})
